import zlib from 'node:zlib';

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

export function decodePng(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 24) {
    throw new Error('Invalid PNG buffer');
  }
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('Buffer does not start with PNG signature');
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idatChunks = [];

  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buffer.length) break;

    if (type === 'IHDR') {
      width = buffer.readUInt32BE(dataStart);
      height = buffer.readUInt32BE(dataStart + 4);
      bitDepth = buffer.readUInt8(dataStart + 8);
      colorType = buffer.readUInt8(dataStart + 9);
      interlace = buffer.readUInt8(dataStart + 12);
    } else if (type === 'IDAT') {
      idatChunks.push(buffer.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4;
  }

  if (width <= 0 || height <= 0) {
    throw new Error(`Invalid PNG dimensions: ${width}x${height}`);
  }
  if (bitDepth !== 8 || interlace !== 0) {
    throw new Error(`Unsupported PNG format: bitDepth=${bitDepth}, interlace=${interlace}`);
  }

  let srcChannels = 4;
  if (colorType === 2) srcChannels = 3;
  else if (colorType === 6) srcChannels = 4;
  else if (colorType === 0) srcChannels = 1;
  else if (colorType === 4) srcChannels = 2;
  else throw new Error(`Unsupported PNG colorType=${colorType}`);

  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * srcChannels;
  const expectedLen = height * (1 + stride);
  if (raw.length < expectedLen) {
    throw new Error(`Decompressed PNG data too short: ${raw.length} < ${expectedLen}`);
  }

  const unfiltered = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const rowIn = y * (1 + stride);
    const filterType = raw[rowIn];
    const rowOut = y * stride;
    const prevRowOut = (y - 1) * stride;

    for (let x = 0; x < stride; x++) {
      const val = raw[rowIn + 1 + x];
      const left = x >= srcChannels ? unfiltered[rowOut + x - srcChannels] : 0;
      const up = y > 0 ? unfiltered[prevRowOut + x] : 0;
      const upLeft = y > 0 && x >= srcChannels ? unfiltered[prevRowOut + x - srcChannels] : 0;

      let recon;
      if (filterType === 0) recon = val;
      else if (filterType === 1) recon = (val + left) & 0xff;
      else if (filterType === 2) recon = (val + up) & 0xff;
      else if (filterType === 3) recon = (val + ((left + up) >> 1)) & 0xff;
      else if (filterType === 4) recon = (val + paethPredictor(left, up, upLeft)) & 0xff;
      else throw new Error(`Unsupported PNG filterType=${filterType}`);

      unfiltered[rowOut + x] = recon;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    if (srcChannels === 4) {
      rgba[o] = unfiltered[o];
      rgba[o + 1] = unfiltered[o + 1];
      rgba[o + 2] = unfiltered[o + 2];
      rgba[o + 3] = unfiltered[o + 3];
    } else if (srcChannels === 3) {
      const s = i * 3;
      rgba[o] = unfiltered[s];
      rgba[o + 1] = unfiltered[s + 1];
      rgba[o + 2] = unfiltered[s + 2];
      rgba[o + 3] = 255;
    } else if (srcChannels === 2) {
      const s = i * 2;
      rgba[o] = unfiltered[s];
      rgba[o + 1] = unfiltered[s];
      rgba[o + 2] = unfiltered[s];
      rgba[o + 3] = unfiltered[s + 1];
    } else {
      const v = unfiltered[i];
      rgba[o] = v;
      rgba[o + 1] = v;
      rgba[o + 2] = v;
      rgba[o + 3] = 255;
    }
  }

  return { width, height, channels: 4, data: rgba };
}

export function sampleGridStats(decoded, cols = 32, rows = 18, region = null) {
  const { width, height, data } = decoded;
  const x0 = region ? Math.max(0, Math.floor(region.x0 * width)) : 0;
  const y0 = region ? Math.max(0, Math.floor(region.y0 * height)) : 0;
  const x1 = region ? Math.min(width, Math.ceil(region.x1 * width)) : width;
  const y1 = region ? Math.min(height, Math.ceil(region.y1 * height)) : height;
  const rw = Math.max(1, x1 - x0);
  const rh = Math.max(1, y1 - y0);

  const lums = [];
  const buckets = new Set();
  let opaqueCount = 0;
  let warmStoneCount = 0;
  let goldCorkCount = 0;
  let redOrangeAccentCount = 0;
  let coolSkyCount = 0;
  let total = 0;

  for (let r = 0; r < rows; r++) {
    const py = Math.min(height - 1, y0 + Math.floor(((r + 0.5) / rows) * rh));
    for (let c = 0; c < cols; c++) {
      const px = Math.min(width - 1, x0 + Math.floor(((c + 0.5) / cols) * rw));
      const idx = (py * width + px) * 4;
      const R = data[idx];
      const G = data[idx + 1];
      const B = data[idx + 2];
      const A = data[idx + 3];
      total++;

      if (A > 16) opaqueCount++;
      const lum = 0.2126 * R + 0.7152 * G + 0.0722 * B;
      lums.push(lum);
      buckets.add(`${R >> 5}-${G >> 5}-${B >> 5}`);

      // Warm stone / terracotta / sunlit concrete
      if (R > B + 12 && R >= 80 && G >= 55) warmStoneCount++;
      // Golden cork / sunlit highlight
      if (R > 165 && G > 125 && B < 120) goldCorkCount++;
      // Pigeon sneaker red / orange beak
      if (R > 155 && R > G + 45 && R > B + 55) redOrangeAccentCount++;
      // Sky / sunlit atmosphere upper band
      if (B >= G && lum > 110) coolSkyCount++;
    }
  }

  const meanLum = lums.reduce((a, b) => a + b, 0) / Math.max(1, lums.length);
  const variance = lums.reduce((a, b) => a + (b - meanLum) ** 2, 0) / Math.max(1, lums.length);
  const luminanceStdDev = Math.sqrt(variance);

  return {
    samples: total,
    meanLuminance: meanLum,
    luminanceStdDev,
    distinctColorBuckets: buckets.size,
    nonTransparentRatio: opaqueCount / Math.max(1, total),
    warmStoneRatio: warmStoneCount / Math.max(1, total),
    goldCorkRatio: goldCorkCount / Math.max(1, total),
    redOrangeAccentCount,
    coolSkyCount,
  };
}

export function diffPngBuffers(bufA, bufB, region = null, cols = 48, rows = 27) {
  const a = decodePng(bufA);
  const b = decodePng(bufB);
  if (a.width !== b.width || a.height !== b.height) {
    return { pixelDiffRatio: 1, meanAbsDiff: 255, sizeMismatch: true };
  }

  const x0 = region ? Math.max(0, Math.floor(region.x0 * a.width)) : 0;
  const y0 = region ? Math.max(0, Math.floor(region.y0 * a.height)) : 0;
  const x1 = region ? Math.min(a.width, Math.ceil(region.x1 * a.width)) : a.width;
  const y1 = region ? Math.min(a.height, Math.ceil(region.y1 * a.height)) : a.height;
  const rw = Math.max(1, x1 - x0);
  const rh = Math.max(1, y1 - y0);

  let diffCount = 0;
  let totalDiff = 0;
  let total = 0;

  for (let r = 0; r < rows; r++) {
    const py = Math.min(a.height - 1, y0 + Math.floor(((r + 0.5) / rows) * rh));
    for (let c = 0; c < cols; c++) {
      const px = Math.min(a.width - 1, x0 + Math.floor(((c + 0.5) / cols) * rw));
      const idx = (py * a.width + px) * 4;
      const dr = Math.abs(a.data[idx] - b.data[idx]);
      const dg = Math.abs(a.data[idx + 1] - b.data[idx + 1]);
      const db = Math.abs(a.data[idx + 2] - b.data[idx + 2]);
      const maxCh = Math.max(dr, dg, db);
      totalDiff += (dr + dg + db) / 3;
      if (maxCh > 12) diffCount++;
      total++;
    }
  }

  return {
    pixelDiffRatio: diffCount / Math.max(1, total),
    meanAbsDiff: totalDiff / Math.max(1, total),
    sizeMismatch: false,
  };
}

export function computeContrastMetrics(buffer) {
  const decoded = decodePng(buffer);
  const full = sampleGridStats(decoded, 32, 18);
  const skyBand = sampleGridStats(decoded, 24, 6, { x0: 0, y0: 0, x1: 1, y1: 0.25 });
  const corridorBand = sampleGridStats(decoded, 24, 10, { x0: 0.1, y0: 0.25, x1: 0.9, y1: 0.78 });
  const centerBand = sampleGridStats(decoded, 16, 12, { x0: 0.3, y0: 0.3, x1: 0.7, y1: 0.7 });

  return {
    full,
    skyBand,
    corridorBand,
    centerBand,
    skyToCorridorLumDelta: Math.abs(skyBand.meanLuminance - corridorBand.meanLuminance),
  };
}
