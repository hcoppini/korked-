import * as THREE from 'three';

export interface AlleyTextureSet {
  cobblestone: THREE.CanvasTexture | null;
  cobblestoneVista: THREE.CanvasTexture | null;
  wallSandstone: THREE.CanvasTexture | null;
  wallSandstoneNarrow: THREE.CanvasTexture | null;
  wallSandstonePerimeter: THREE.CanvasTexture | null;
  wallSandstoneTall: THREE.CanvasTexture | null;
  wallTerracotta: THREE.CanvasTexture | null;
  wallTerracottaNarrow: THREE.CanvasTexture | null;
  wallTerracottaTall: THREE.CanvasTexture | null;
  wallOchre: THREE.CanvasTexture | null;
  wallOchreTall: THREE.CanvasTexture | null;
  wallCream: THREE.CanvasTexture | null;
  wallCreamTall: THREE.CanvasTexture | null;
  roofTile: THREE.CanvasTexture | null;
  archTravertine: THREE.CanvasTexture | null;
  awningTerracotta: THREE.CanvasTexture | null;
  awningOlive: THREE.CanvasTexture | null;
  awningGelato: THREE.CanvasTexture | null;
  woodCrate: THREE.CanvasTexture | null;
  shutterOlive: THREE.CanvasTexture | null;
  copperMirror: THREE.CanvasTexture | null;
  bankBoard: THREE.CanvasTexture | null;
  bankBoardMarked: THREE.CanvasTexture | null;
  signCorked: THREE.CanvasTexture | null;
  signTrattoria: THREE.CanvasTexture | null;
  bistroBoard: THREE.CanvasTexture | null;
  sidewalkStone: THREE.CanvasTexture | null;
  masegniStone: THREE.Texture | THREE.CanvasTexture | null;
  istrianTrim: THREE.Texture | THREE.CanvasTexture | null;
  herringboneBrick: THREE.Texture | THREE.CanvasTexture | null;
  venetianPlaster: THREE.Texture | THREE.CanvasTexture | null;
  venetianTerracotta: THREE.Texture | THREE.CanvasTexture | null;
  canalEmeraldWater: THREE.Texture | THREE.CanvasTexture | null;
  muranoGlass: THREE.Texture | THREE.CanvasTexture | null;
  haussmannLimestone: THREE.Texture | THREE.CanvasTexture | null;
  haussmannRoseSand: THREE.Texture | THREE.CanvasTexture | null;
  haussmannArcade: THREE.Texture | THREE.CanvasTexture | null;
  parisLimestoneTrim: THREE.Texture | THREE.CanvasTexture | null;
  parisPlazaLimestone: THREE.Texture | THREE.CanvasTexture | null;
  zincMansard: THREE.Texture | THREE.CanvasTexture | null;
  parisBistroAwningRed: THREE.Texture | THREE.CanvasTexture | null;
  parisBistroAwningGreen: THREE.Texture | THREE.CanvasTexture | null;
  smoothRampStep: THREE.Texture | THREE.CanvasTexture | null;
  parisCobblestone: THREE.Texture | THREE.CanvasTexture | null;
  marbleCheckerboard: THREE.Texture | THREE.CanvasTexture | null;
  venetianRose: THREE.Texture | THREE.CanvasTexture | null;
  venetianCream: THREE.Texture | THREE.CanvasTexture | null;
  venetianOchre: THREE.Texture | THREE.CanvasTexture | null;
  piazzaInlay: THREE.Texture | THREE.CanvasTexture | null;
  canalBed: THREE.Texture | THREE.CanvasTexture | null;
  nyRooftopBasalt: THREE.Texture | THREE.CanvasTexture | null;
  nyDecoParapet: THREE.Texture | THREE.CanvasTexture | null;
  nyDecoFacade: THREE.Texture | THREE.CanvasTexture | null;
  nyLimestoneFacade: THREE.Texture | THREE.CanvasTexture | null;
  nyBrickFacade: THREE.Texture | THREE.CanvasTexture | null;
  nySteamGrate: THREE.Texture | THREE.CanvasTexture | null;
  nySkybridgeDeck: THREE.Texture | THREE.CanvasTexture | null;
  nyDecoAwning: THREE.CanvasTexture | null;
  stuccoBump: THREE.Texture | THREE.CanvasTexture | null;
  stoneBump: THREE.Texture | THREE.CanvasTexture | null;
  roofBump: THREE.Texture | THREE.CanvasTexture | null;
  woodBump: THREE.Texture | THREE.CanvasTexture | null;
  dispose: () => void;
}

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function configureTexture(
  texture: THREE.CanvasTexture,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
  colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace
): THREE.CanvasTexture {
  texture.colorSpace = colorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = Math.min(Math.max(1, maxAnisotropy), 8);
  texture.needsUpdate = true;
  return texture;
}

function cloneWithRepeat(
  source: THREE.CanvasTexture,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
  tracked: THREE.CanvasTexture[]
): THREE.CanvasTexture {
  const cloned = source.clone();
  configureTexture(cloned, repeatX, repeatY, maxAnisotropy);
  tracked.push(cloned);
  return cloned;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D context for procedural alley texture');
  }
  return [canvas, ctx];
}

function buildCobblestoneCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(104729);

  // Calm warm stone mortar base so pigeons and golden cork trails pop cleanly
  ctx.fillStyle = '#685e53';
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;
  const gap = 2;
  const tones = ['#7d7367', '#847a6e', '#776d62', '#81776b', '#7a7065'];

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 1 ? colW * 0.5 : 0;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset + gap * 0.5;
      const y = r * rowH + gap * 0.5;
      const w = colW - gap;
      const h = rowH - gap;

      const tone = tones[Math.floor(rand() * tones.length)] ?? '#7d7367';
      ctx.fillStyle = tone;
      ctx.fillRect(x, y, w, h);

      // Gentle bevel highlight & soft lower shadow (low-frequency, zero shimmer)
      ctx.fillStyle = 'rgba(255, 244, 226, 0.07)';
      ctx.fillRect(x + 1, y + 1, w - 2, 2);
      ctx.fillStyle = 'rgba(34, 26, 20, 0.10)';
      ctx.fillRect(x + 1, y + h - 2, w - 2, 2);
    }
  }

  return canvas;
}

function buildStuccoWallCanvas(
  upperBase: string,
  upperDark: string,
  upperLight: string,
  topBand: string,
  seed: number
): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(seed);

  // UV v=0 is canvas bottom (y=256), v=1 is canvas top (y=0).
  // Bottom 24% (~0..1.08m of 4.5m wall) is pale Roman travertine dado for figure-ground pop.
  const dadoTop = Math.round(size * 0.76); // y = 195
  const corniceH = 8;

  // Upper stucco (76%)
  ctx.fillStyle = upperBase;
  ctx.fillRect(0, 0, size, dadoTop);

  // Subtle top cornice trim
  ctx.fillStyle = topBand;
  ctx.fillRect(0, 0, size, 10);
  ctx.fillStyle = 'rgba(40, 26, 16, 0.10)';
  ctx.fillRect(0, 10, size, 2);

  // Soft broad lime-plaster trowel washes (low-noise for crisp silhouette readability)
  for (let i = 0; i < 140; i++) {
    const px = rand() * size;
    const py = 14 + rand() * (dadoTop - 20);
    const pw = 8 + rand() * 18;
    const ph = 4 + rand() * 9;
    ctx.fillStyle = rand() > 0.5 ? upperDark : upperLight;
    ctx.globalAlpha = 0.09;
    ctx.fillRect(px, py, pw, ph);
  }
  ctx.globalAlpha = 1.0;

  // Mid cornice molding
  ctx.fillStyle = '#cbb799';
  ctx.fillRect(0, dadoTop - corniceH, size, corniceH);
  ctx.fillStyle = '#a99375';
  ctx.fillRect(0, dadoTop, size, 3);

  // Pale travertine lower dado (0..1.08m)
  ctx.fillStyle = '#e0d0b4';
  ctx.fillRect(0, dadoTop + 3, size, size - (dadoTop + 3));

  // Faint ashlar stone joints in dado
  ctx.fillStyle = '#cbb799';
  const blockW = 64;
  for (let x = 0; x < size; x += blockW) {
    ctx.fillRect(x, dadoTop + 3, 2, size - (dadoTop + 3));
  }
  ctx.fillRect(0, dadoTop + Math.floor((size - dadoTop) * 0.5), size, 2);

  // Subtle base plinth line
  ctx.fillStyle = '#b4a083';
  ctx.fillRect(0, size - 6, size, 6);

  return canvas;
}

function buildArchTravertineCanvas(): HTMLCanvasElement {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(99371);

  ctx.fillStyle = '#b5a284';
  ctx.fillRect(0, 0, size, size);

  const rows = 4;
  const cols = 2;
  const rowH = size / rows;
  const colW = size / cols;
  const gap = 2;
  const stones = ['#e6d5b8', '#dfd0b4', '#d6c3a1', '#eadcc3'];

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 1 ? colW * 0.5 : 0;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset + gap * 0.5;
      const y = r * rowH + gap * 0.5;
      ctx.fillStyle = stones[Math.floor(rand() * stones.length)] ?? '#e6d5b8';
      ctx.fillRect(x, y, colW - gap, rowH - gap);

      ctx.fillStyle = 'rgba(255, 250, 240, 0.22)';
      ctx.fillRect(x + 1, y + 1, colW - gap - 2, 2);
    }
  }

  return canvas;
}

function buildAwningCanvas(stripeColor: string): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);

  const stripes = 4;
  const stripeW = size / stripes;
  for (let i = 0; i < stripes; i++) {
    const x = i * stripeW;
    ctx.fillStyle = i % 2 === 0 ? stripeColor : '#f6ecd9';
    ctx.fillRect(x, 0, stripeW, size);

    // Subtle convex awning rib shading across each stripe
    const ribGrad = ctx.createLinearGradient(x, 0, x + stripeW, 0);
    ribGrad.addColorStop(0, 'rgba(24, 16, 12, 0.14)');
    ribGrad.addColorStop(0.5, 'rgba(255, 250, 240, 0.08)');
    ribGrad.addColorStop(1, 'rgba(24, 16, 12, 0.14)');
    ctx.fillStyle = ribGrad;
    ctx.fillRect(x, 0, stripeW, size);
  }

  // Deep woven linen cross-hatch texture
  ctx.fillStyle = 'rgba(28, 20, 14, 0.08)';
  for (let y = 0; y < size; y += 4) {
    ctx.fillRect(0, y, size, 1);
  }
  ctx.fillStyle = 'rgba(255, 248, 232, 0.06)';
  for (let x = 0; x < size; x += 6) {
    ctx.fillRect(x, 0, 1, size);
  }

  // Braided trim border & deep scalloped valance shadow
  ctx.fillStyle = 'rgba(18, 12, 8, 0.36)';
  ctx.fillRect(0, size - 34, size, 10);
  ctx.fillStyle = '#e7d7b8';
  ctx.fillRect(0, size - 36, size, 3);

  const scallopStep = 32;
  for (let x = 0; x < size; x += scallopStep) {
    const cx = x + scallopStep * 0.5;
    const isAccent = Math.floor(x / stripeW) % 2 === 0;
    ctx.fillStyle = 'rgba(18, 12, 8, 0.34)';
    ctx.beginPath();
    ctx.arc(cx, size - 24, scallopStep * 0.46, 0, Math.PI);
    ctx.fill();

    ctx.fillStyle = isAccent ? stripeColor : '#f6ecd9';
    ctx.beginPath();
    ctx.arc(cx, size - 26, scallopStep * 0.44, 0, Math.PI);
    ctx.fill();
  }

  return canvas;
}

function buildWoodCrateCanvas(): HTMLCanvasElement {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);

  // Horizontal planks
  const plankCount = 4;
  const plankH = size / plankCount;
  const plankColors = ['#8b5a2b', '#7f5025', '#966434', '#855529'];
  for (let i = 0; i < plankCount; i++) {
    ctx.fillStyle = plankColors[i % plankColors.length] ?? '#8b5a2b';
    ctx.fillRect(0, i * plankH, size, plankH - 2);
    ctx.fillStyle = '#4f3014';
    ctx.fillRect(0, (i + 1) * plankH - 2, size, 2);
  }

  // Diagonal cross-brace
  ctx.save();
  ctx.strokeStyle = '#754920';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(10, 10);
  ctx.lineTo(size - 10, size - 10);
  ctx.stroke();
  ctx.strokeStyle = '#4f3014';
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, size - 24, size - 24);
  ctx.restore();

  // Outer frame border
  const frame = 14;
  ctx.fillStyle = '#9c6a38';
  ctx.fillRect(0, 0, size, frame);
  ctx.fillRect(0, size - frame, size, frame);
  ctx.fillRect(0, 0, frame, size);
  ctx.fillRect(size - frame, 0, frame, size);

  ctx.strokeStyle = '#4f3014';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);
  ctx.strokeRect(frame, frame, size - frame * 2, size - frame * 2);

  // Corner iron nails
  ctx.fillStyle = '#2e2a26';
  const nailCoords = [7, size - 9];
  for (const nx of nailCoords) {
    for (const ny of nailCoords) {
      ctx.fillRect(nx, ny, 3, 3);
    }
  }

  return canvas;
}

function buildShutterOliveCanvas(): HTMLCanvasElement {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);

  // Outer Roman olive frame
  ctx.fillStyle = '#3d5a45';
  ctx.fillRect(0, 0, size, size);

  // Recessed inner slat bay
  const pad = 12;
  ctx.fillStyle = '#283d2e';
  ctx.fillRect(pad, pad, size - pad * 2, size - pad * 2);

  // Louvered horizontal slats
  for (let y = pad + 4; y < size - pad - 4; y += 9) {
    ctx.fillStyle = '#4d6e56';
    ctx.fillRect(pad + 2, y, size - (pad + 2) * 2, 5);
    ctx.fillStyle = '#223427';
    ctx.fillRect(pad + 2, y + 5, size - (pad + 2) * 2, 2);
  }

  // Center divider rail
  ctx.fillStyle = '#3d5a45';
  ctx.fillRect(pad, Math.floor(size * 0.5) - 4, size - pad * 2, 8);

  ctx.strokeStyle = '#25382a';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  return canvas;
}

function buildRoofTileCanvas(): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(67891);

  // Deep terracotta valley mortar base
  ctx.fillStyle = '#5e2315';
  ctx.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 4;
  const colW = size / cols;
  const rowH = size / rows;
  const tones = ['#a94830', '#b8563b', '#983d27', '#c46346', '#a1432c'];

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    for (let c = 0; c < cols; c++) {
      const x = c * colW;
      const baseTone = tones[Math.floor(rand() * tones.length)] ?? '#a94830';

      // Base terracotta barrel tile body
      ctx.fillStyle = baseTone;
      ctx.fillRect(x + 2, y + 1, colW - 4, rowH - 3);

      // 3D cylindrical coppo shading: left sun-lit ridge crest -> deep right trough
      const barrelGrad = ctx.createLinearGradient(x, 0, x + colW, 0);
      barrelGrad.addColorStop(0, 'rgba(32, 10, 5, 0.44)');
      barrelGrad.addColorStop(0.24, 'rgba(255, 222, 188, 0.22)');
      barrelGrad.addColorStop(0.45, 'rgba(255, 232, 204, 0.14)');
      barrelGrad.addColorStop(0.78, 'rgba(42, 14, 8, 0.24)');
      barrelGrad.addColorStop(1, 'rgba(24, 8, 4, 0.48)');
      ctx.fillStyle = barrelGrad;
      ctx.fillRect(x, y, colW, rowH - 2);

      // Subtle sun-baked clay mottling & lichen speck
      for (let s = 0; s < 10; s++) {
        const sx = x + 6 + rand() * (colW - 14);
        const sy = y + 6 + rand() * (rowH - 16);
        ctx.fillStyle =
          rand() > 0.72
            ? 'rgba(182, 168, 112, 0.16)'
            : rand() > 0.45
              ? 'rgba(255, 218, 178, 0.12)'
              : 'rgba(54, 18, 10, 0.18)';
        ctx.fillRect(sx, sy, 3 + rand() * 5, 3 + rand() * 6);
      }

      // Overlapping course lip highlight & shadow underneath
      ctx.fillStyle = 'rgba(255, 218, 185, 0.2)';
      ctx.fillRect(x + 3, y + rowH - 8, colW - 6, 3);
      ctx.fillStyle = 'rgba(28, 9, 4, 0.56)';
      ctx.fillRect(x, y + rowH - 5, colW, 5);
    }
  }

  return canvas;
}

function buildCopperMirrorCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);

  // Outer burnished bronze & Venetian gilt frame
  ctx.fillStyle = '#4e2712';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#d99b38';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, size - 16, size - 16);

  // Inner polished rose-copper mirror surface with multi-stop metallic sheen
  const pad = 20;
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#f8c99a');
  grad.addColorStop(0.28, '#d47f47');
  grad.addColorStop(0.52, '#fbe0be');
  grad.addColorStop(0.76, '#b05c2b');
  grad.addColorStop(1, '#e3965e');
  ctx.fillStyle = grad;
  ctx.fillRect(pad, pad, size - pad * 2, size - pad * 2);

  // Crisp angled specular reflection bands
  ctx.save();
  ctx.beginPath();
  ctx.rect(pad, pad, size - pad * 2, size - pad * 2);
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 250, 236, 0.38)';
  ctx.beginPath();
  ctx.moveTo(28, size);
  ctx.lineTo(84, size);
  ctx.lineTo(size, 56);
  ctx.lineTo(size, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 250, 236, 0.22)';
  ctx.beginPath();
  ctx.moveTo(104, size);
  ctx.lineTo(126, size);
  ctx.lineTo(size, 98);
  ctx.lineTo(size, 76);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Beveled inner bronze & gold filigree trim
  ctx.strokeStyle = '#733b1c';
  ctx.lineWidth = 5;
  ctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);
  ctx.strokeStyle = 'rgba(255, 235, 180, 0.65)';
  ctx.lineWidth = 2;
  ctx.strokeRect(pad + 6, pad + 6, size - (pad + 6) * 2, size - (pad + 6) * 2);

  // Ornate Venetian quatrefoil + diamond medallion engraving
  const cx = size * 0.5;
  const cy = size * 0.5;
  ctx.strokeStyle = 'rgba(255, 246, 220, 0.78)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 40);
  ctx.lineTo(cx + 40, cy);
  ctx.lineTo(cx, cy + 40);
  ctx.lineTo(cx - 40, cy);
  ctx.closePath();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(124, 66, 33, 0.55)';
  ctx.lineWidth = 2.5;
  for (const [ox, oy] of [
    [0, -24],
    [24, 0],
    [0, 24],
    [-24, 0],
  ]) {
    ctx.beginPath();
    ctx.arc(cx + ox, cy + oy, 16, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Corner gilt rosettes & brass rivets
  ctx.fillStyle = '#fbbf24';
  for (const rx of [10, size - 16]) {
    for (const ry of [10, size - 16]) {
      ctx.fillRect(rx, ry, 6, 6);
    }
  }

  return canvas;
}

function buildBankBoardCanvas(markedForWarmup: boolean): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);

  // Clean travertine stone face
  ctx.fillStyle = markedForWarmup ? '#efe1c6' : '#e6d5b8';
  ctx.fillRect(0, 0, size, size);

  // Subtle ashlar stone seam
  ctx.fillStyle = 'rgba(169, 147, 117, 0.35)';
  ctx.fillRect(0, Math.floor(size * 0.5), size, 2);
  ctx.fillRect(Math.floor(size * 0.5), 0, 2, size);

  // Top & bottom terracotta/gold accent trim bands
  const bandH = markedForWarmup ? 20 : 14;
  ctx.fillStyle = '#c26a4a';
  ctx.fillRect(0, 0, size, bandH);
  ctx.fillRect(0, size - bandH, size, bandH);

  ctx.fillStyle = '#d99b38';
  ctx.fillRect(0, bandH, size, 4);
  ctx.fillRect(0, size - bandH - 4, size, 4);

  // Side copper-bronze border rails
  ctx.fillStyle = '#8b5a2b';
  ctx.fillRect(0, 0, 8, size);
  ctx.fillRect(size - 8, 0, 8, size);

  const cx = size * 0.5;
  const cy = size * 0.5;

  if (markedForWarmup) {
    // Subtle painted target stripes flanking the center chevron
    ctx.fillStyle = 'rgba(194, 106, 74, 0.26)';
    for (let sx = 28; sx <= 64; sx += 18) {
      ctx.fillRect(sx, bandH + 14, 8, size - (bandH + 14) * 2);
      ctx.fillRect(size - sx - 8, bandH + 14, 8, size - (bandH + 14) * 2);
    }

    // Crisp painted double-chevron + vertical center guide stripe
    ctx.fillStyle = 'rgba(217, 155, 56, 0.35)';
    ctx.fillRect(cx - 4, bandH + 14, 8, size - (bandH + 14) * 2);

    ctx.strokeStyle = '#c26a4a';
    ctx.lineWidth = 10;
    ctx.lineCap = 'square';
    for (const offset of [-18, 16]) {
      ctx.beginPath();
      ctx.moveTo(cx - 32, cy - 38 + offset);
      ctx.lineTo(cx, cy + offset);
      ctx.lineTo(cx + 32, cy - 38 + offset);
      ctx.stroke();
    }

    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 34, 0, Math.PI * 2);
    ctx.stroke();

    // Crisp popping-cork & CORKED watermark crest
    ctx.fillStyle = '#3b2416';
    ctx.font = 'bold 18px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CORKED', cx, bandH + 30);
  } else {
    // Clean geometric bank-guide diamond & subtle corner chevrons
    ctx.strokeStyle = 'rgba(194, 106, 74, 0.55)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 38);
    ctx.lineTo(cx + 38, cy);
    ctx.lineTo(cx, cy + 38);
    ctx.lineTo(cx - 38, cy);
    ctx.closePath();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(217, 155, 56, 0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 56, cy - 16);
    ctx.lineTo(cx - 72, cy);
    ctx.lineTo(cx - 56, cy + 16);
    ctx.moveTo(cx + 56, cy - 16);
    ctx.lineTo(cx + 72, cy);
    ctx.lineTo(cx + 56, cy + 16);
    ctx.stroke();

    // Subtle CORKED bottle-neck & fizz crest
    ctx.fillStyle = 'rgba(139, 90, 43, 0.72)';
    ctx.fillRect(cx - 6, cy - 10, 12, 22);
    ctx.fillStyle = '#d99b38';
    ctx.fillRect(cx - 5, cy - 22, 10, 8);
    ctx.fillStyle = 'rgba(251, 191, 36, 0.85)';
    ctx.beginPath();
    ctx.arc(cx - 12, cy - 26, 3, 0, Math.PI * 2);
    ctx.arc(cx + 12, cy - 28, 2.5, 0, Math.PI * 2);
    ctx.arc(cx, cy - 32, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  return canvas;
}

function drawPoppingCorkGraphic(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // Tilted champagne bottle body
  ctx.save();
  ctx.rotate(-0.35);
  ctx.fillStyle = '#1e5631';
  ctx.fillRect(-10, -4, 20, 32);
  ctx.fillRect(-5, -20, 10, 18);
  // Gold foil collar & CORKED label band
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(-6, -12, 12, 5);
  ctx.fillStyle = '#f6ebd4';
  ctx.fillRect(-9, 4, 18, 12);
  ctx.fillStyle = '#9a3412';
  ctx.fillRect(-7, 8, 14, 4);
  ctx.restore();

  // Popping cork mid-air
  ctx.save();
  ctx.translate(15, -24);
  ctx.rotate(0.45);
  ctx.fillStyle = '#d99b38';
  ctx.fillRect(-5, -7, 10, 13);
  ctx.fillStyle = '#b45309';
  ctx.fillRect(-6, -7, 12, 4);
  ctx.restore();

  // Golden fizz burst & bubbles
  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 2.5;
  const rays: Array<[number, number, number, number]> = [
    [6, -24, 10, -34],
    [13, -15, 24, -18],
    [-2, -22, -6, -32],
  ];
  for (const [x1, y1, x2, y2] of rays) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.fillStyle = '#fef08a';
  for (const [bx, by, r] of [
    [18, -36, 3],
    [28, -24, 2.5],
    [4, -36, 2.2],
    [22, -10, 2.2],
  ]) {
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function buildCorkedSignCanvas(): HTMLCanvasElement {
  const w = 256;
  const h = 160;
  const [canvas, ctx] = makeCanvas(w, h);

  // Rich espresso-green wrought-iron enamel plaque
  ctx.fillStyle = '#1b3426';
  ctx.fillRect(0, 0, w, h);

  // Brass double border
  ctx.strokeStyle = '#d99b38';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, w - 12, h - 12);
  ctx.strokeStyle = '#fef3c7';
  ctx.lineWidth = 2;
  ctx.strokeRect(13, 13, w - 26, h - 26);

  // Vintage bottle crest & popping cork on left
  drawPoppingCorkGraphic(ctx, 48, 86, 1.05);

  // Typography
  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CORKED', 156, 64);

  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(92, 86, 128, 3);

  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 14px Georgia, serif';
  ctx.fillText('CORKED // FRIZZANTE', 156, 108);

  return canvas;
}

function buildTrattoriaSignCanvas(): HTMLCanvasElement {
  const w = 256;
  const h = 160;
  const [canvas, ctx] = makeCanvas(w, h);

  // Warm sunlit parchment & terracotta banner
  ctx.fillStyle = '#f5ead4';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#b44c30';
  ctx.fillRect(0, 0, w, 24);
  ctx.fillRect(0, h - 24, w, 24);

  ctx.strokeStyle = '#8b5a2b';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  // Header & Footer text
  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 13px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PIAZZA CORKED', w * 0.5, 13);
  ctx.fillText('BOTTEGA & SPRITZ', w * 0.5, h - 12);

  // Main Trattoria title + popping cork crest
  drawPoppingCorkGraphic(ctx, 42, 84, 0.92);

  ctx.fillStyle = '#3b2416';
  ctx.font = 'bold 21px Georgia, serif';
  ctx.fillText('TRATTORIA', 156, 64);
  ctx.fillStyle = '#b44c30';
  ctx.font = 'bold 28px Georgia, serif';
  ctx.fillText('CORKED', 156, 94);

  return canvas;
}

function buildBistroBoardCanvas(): HTMLCanvasElement {
  const w = 192;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);

  // Burnished brass frame
  ctx.fillStyle = '#a16207';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#d99b38';
  ctx.fillRect(5, 5, w - 10, h - 10);

  // Warm slate/chalkboard interior for high street contrast
  ctx.fillStyle = '#1f2933';
  ctx.fillRect(14, 14, w - 28, h - 28);

  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, w - 40, h - 40);

  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 24px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CORKED', w * 0.5, 48);

  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 12px Georgia, serif';
  ctx.fillText('FRIZZANTE', w * 0.5, 70);

  drawPoppingCorkGraphic(ctx, w * 0.5 - 6, 132, 1.15);

  // Crisp gold bank-chevron indicator at bottom
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(46, 192);
  ctx.lineTo(w * 0.5, 214);
  ctx.lineTo(w - 46, 192);
  ctx.stroke();

  return canvas;
}

function buildSidewalkStoneCanvas(): HTMLCanvasElement {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(44109);

  ctx.fillStyle = '#bba88d';
  ctx.fillRect(0, 0, size, size);

  const rows = 4;
  const cols = 2;
  const rowH = size / rows;
  const colW = size / cols;
  const tones = ['#e4d6be', '#ddd0b7', '#e9dcc6', '#d6c6aa'];

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 1 ? colW * 0.5 : 0;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset + 1;
      const y = r * rowH + 1;
      ctx.fillStyle = tones[Math.floor(rand() * tones.length)] ?? '#e4d6be';
      ctx.fillRect(x, y, colW - 2, rowH - 2);
      ctx.fillStyle = 'rgba(255, 248, 232, 0.24)';
      ctx.fillRect(x + 1, y + 1, colW - 4, 2);
    }
  }

  return canvas;
}

export function upgradeCanvasToWebP(
  _canvas: HTMLCanvasElement,
  _targetTexture: THREE.Texture,
  _isDisposed?: () => boolean
): void {
  // Lossy WebP re-encoding removed so procedural textures remain crisp at full lossless fidelity.
}

function buildMasegniStoneCanvas(): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(81041);

  // Calm weathered trachyte mortar seams (reduced contrast to avoid floor noise)
  ctx.fillStyle = '#4c4945';
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;
  const gap = 3;
  const tones = ['#625e58', '#68645e', '#5d5953', '#6b6760', '#64605a'];

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 1 ? colW * 0.5 : 0;
    for (let c = -1; c <= cols; c++) {
      const jitterW = (rand() - 0.5) * 4;
      const x = c * colW + offset + gap * 0.5;
      const y = r * rowH + gap * 0.5;
      const w = colW - gap + jitterW;
      const h = rowH - gap;

      ctx.fillStyle = tones[Math.floor(rand() * tones.length)] ?? '#625e58';
      ctx.fillRect(x, y, w, h);

      // Subtle warm center polish from centuries of footsteps
      const sheen = ctx.createRadialGradient(
        x + w * 0.5,
        y + h * 0.5,
        4,
        x + w * 0.5,
        y + h * 0.5,
        w * 0.65
      );
      sheen.addColorStop(0, 'rgba(235, 226, 212, 0.06)');
      sheen.addColorStop(1, 'rgba(20, 18, 16, 0.04)');
      ctx.fillStyle = sheen;
      ctx.fillRect(x, y, w, h);

      // Soft chiseled bevels (calm readability against pigeons & cork trails)
      ctx.fillStyle = 'rgba(235, 232, 226, 0.08)';
      ctx.fillRect(x + 2, y + 2, w - 4, 3);
      ctx.fillRect(x + 2, y + 2, 2, h - 4);
      ctx.fillStyle = 'rgba(18, 18, 20, 0.14)';
      ctx.fillRect(x + 2, y + h - 4, w - 4, 3);
      ctx.fillRect(x + w - 3, y + 2, 2, h - 4);

      // Very subtle broad mineral variation (no high-frequency pixel noise)
      for (let s = 0; s < 3; s++) {
        const sx = x + 8 + rand() * Math.max(4, w - 20);
        const sy = y + 8 + rand() * Math.max(4, h - 20);
        ctx.fillStyle = rand() > 0.5 ? 'rgba(236, 232, 224, 0.04)' : 'rgba(24, 24, 28, 0.06)';
        ctx.fillRect(sx, sy, 6 + rand() * 8, 4 + rand() * 4);
      }
    }
  }

  return canvas;
}

function buildIstrianTrimCanvas(): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(91207);

  // Crisp bright Istrian limestone mortar
  ctx.fillStyle = '#cfc7b8';
  ctx.fillRect(0, 0, size, size);

  const rows = 4;
  const cols = 2;
  const rowH = size / rows;
  const colW = size / cols;
  const gap = 4;
  const stones = ['#f6f2e9', '#efeae0', '#faf8f3', '#eae4d8'];

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 1 ? colW * 0.5 : 0;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset + gap * 0.5;
      const y = r * rowH + gap * 0.5;
      const w = colW - gap;
      const h = rowH - gap;

      ctx.fillStyle = stones[Math.floor(rand() * stones.length)] ?? '#f6f2e9';
      ctx.fillRect(x, y, w, h);

      // Soft sunlit Venetian Istrian marble veining
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 2, y + 2, w - 4, h - 4);
      ctx.clip();
      ctx.strokeStyle = 'rgba(176, 166, 148, 0.22)';
      ctx.lineWidth = 1.4;
      for (let v = 0; v < 2; v++) {
        ctx.beginPath();
        const vy = y + 18 + rand() * (h - 36);
        ctx.moveTo(x, vy);
        ctx.bezierCurveTo(
          x + w * 0.35,
          vy + (rand() - 0.5) * 26,
          x + w * 0.68,
          vy + (rand() - 0.5) * 26,
          x + w,
          vy + (rand() - 0.5) * 18
        );
        ctx.stroke();
      }
      ctx.restore();

      // Crisp dressed-stone edge highlight & bevel shadow
      ctx.fillStyle = 'rgba(255, 255, 255, 0.56)';
      ctx.fillRect(x + 2, y + 2, w - 4, 4);
      ctx.fillRect(x + 2, y + 2, 3, h - 5);
      ctx.fillStyle = 'rgba(130, 120, 102, 0.24)';
      ctx.fillRect(x + 2, y + h - 4, w - 4, 3);

      // Fine limestone salt & fossil speckles
      for (let s = 0; s < 18; s++) {
        const sx = x + 6 + rand() * (w - 14);
        const sy = y + 6 + rand() * (h - 14);
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 255, 255, 0.28)' : 'rgba(148, 138, 120, 0.13)';
        ctx.fillRect(sx, sy, 3 + rand() * 5, 2);
      }
    }
  }

  return canvas;
}

function buildHerringboneBrickCanvas(): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(55213);

  // Warm sunlit sandy-ivory lime mortar bed
  ctx.fillStyle = '#dfd0b8';
  ctx.fillRect(0, 0, size, size);

  const unit = 32;
  const grid = size / unit; // 16 (divisible by 4 for seamless periodic herringbone)
  const gap = 4;
  const brickLen = unit * 2 - gap;
  const brickWid = unit - gap;
  // Warm sunlit Venetian terracotta-rose brick palette for +12m roof terraces & bistro patios
  const tones = ['#d47a63', '#c86c56', '#de8870', '#bf644f', '#d9816a', '#cf735c'];

  const drawBrick = (x: number, y: number, w: number, h: number, tone: string, speckleSeed: number): void => {
    const bRand = createRng(speckleSeed);
    ctx.fillStyle = tone;
    ctx.fillRect(x, y, w, h);

    // Sunlit top/left edge highlight & soft lower shadow
    ctx.fillStyle = 'rgba(255, 238, 224, 0.24)';
    ctx.fillRect(x + 1, y + 1, w - 2, 3);
    ctx.fillRect(x + 1, y + 1, 2, h - 2);
    ctx.fillStyle = 'rgba(92, 38, 26, 0.18)';
    ctx.fillRect(x + 1, y + h - 3, w - 2, 2);

    // Subtle fired-clay mineral mottling
    for (let s = 0; s < 5; s++) {
      const sx = x + 4 + bRand() * Math.max(4, w - 10);
      const sy = y + 4 + bRand() * Math.max(4, h - 10);
      ctx.fillStyle = bRand() > 0.5 ? 'rgba(255, 232, 214, 0.14)' : 'rgba(110, 44, 30, 0.12)';
      ctx.fillRect(sx, sy, 3 + bRand() * 4, 2 + bRand() * 3);
    }
  };

  for (let gy = 0; gy < grid; gy++) {
    for (let gx = 0; gx < grid; gx++) {
      const phase = (gx + gy) % 4;
      if (phase !== 0 && phase !== 2) {
        continue;
      }
      const horizontal = phase === 0;
      const bx = gx * unit + gap * 0.5;
      const by = gy * unit + gap * 0.5;
      const bw = horizontal ? brickLen : brickWid;
      const bh = horizontal ? brickWid : brickLen;
      const tone = tones[Math.floor(rand() * tones.length)] ?? '#d47a63';
      const seed = 55213 + gy * 97 + gx * 31;

      drawBrick(bx, by, bw, bh, tone, seed);
      // Wrap across periodic tile boundaries for zero-seam tiling
      if (bx + bw > size) {
        drawBrick(bx - size, by, bw, bh, tone, seed);
      }
      if (by + bh > size) {
        drawBrick(bx, by - size, bw, bh, tone, seed);
      }
      if (bx + bw > size && by + bh > size) {
        drawBrick(bx - size, by - size, bw, bh, tone, seed);
      }
    }
  }

  // Subtle sunlit lime-dust patina across terrace bricks
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = rand() > 0.45 ? 'rgba(250, 238, 218, 0.10)' : 'rgba(118, 52, 36, 0.07)';
    ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 5, 2 + rand() * 4);
  }

  return canvas;
}

interface VenetianWallOptions {
  brickPatches?: number;
  hairlinePatina?: boolean;
  dadoBase?: string;
}

function buildVenetianWallCanvas(
  stuccoBase: string,
  stuccoDark: string,
  stuccoLight: string,
  seed: number,
  options?: VenetianWallOptions
): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(seed);

  const dadoTop = Math.round(size * 0.78);
  ctx.fillStyle = stuccoBase;
  ctx.fillRect(0, 0, size, dadoTop);

  // Top Istrian stone cornice
  ctx.fillStyle = '#ede7db';
  ctx.fillRect(0, 0, size, 18);
  ctx.fillStyle = 'rgba(64, 46, 28, 0.11)';
  ctx.fillRect(0, 18, size, 4);

  // Broad, calm lime-plaster washes (de-noised so foreground gameplay pops)
  for (let i = 0; i < 240; i++) {
    const px = rand() * size;
    const py = 24 + rand() * (dadoTop - 34);
    ctx.fillStyle = rand() > 0.5 ? stuccoDark : stuccoLight;
    ctx.globalAlpha = 0.08;
    ctx.fillRect(px, py, 14 + rand() * 30, 8 + rand() * 14);
  }
  ctx.globalAlpha = 1.0;

  // Faint hairline plaster patina (kept ultra-subtle)
  if (options?.hairlinePatina) {
    ctx.strokeStyle = 'rgba(78, 52, 36, 0.06)';
    ctx.lineWidth = 1.0;
    for (let h = 0; h < 6; h++) {
      let x = 20 + rand() * (size - 40);
      let y = 32 + rand() * (dadoTop - 90);
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let seg = 0; seg < 3; seg++) {
        x += (rand() - 0.5) * 24;
        y += 12 + rand() * 18;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  // Sparse, soft weathered plaster accent (max 1 subtle patch so walls stay clean)
  const brickPatches = Math.min(options?.brickPatches ?? 1, 1);
  for (let p = 0; p < brickPatches; p++) {
    const cx = 64 + rand() * (size - 140);
    const cy = 80 + rand() * (dadoTop - 160);
    const pw = 36 + rand() * 34;
    const ph = 22 + rand() * 24;

    ctx.globalAlpha = 0.45;
    ctx.fillStyle = '#c8b89e';
    ctx.fillRect(cx - 2, cy - 2, pw + 4, ph + 4);
    ctx.fillStyle = '#9c5642';
    ctx.fillRect(cx, cy, pw, ph);

    const bRows = 3;
    const bH = ph / bRows;
    for (let br = 0; br < bRows; br++) {
      const y = cy + br * bH;
      ctx.fillStyle = 'rgba(224, 206, 178, 0.40)';
      ctx.fillRect(cx, y + bH - 2, pw, 2);
      const step = 18;
      const off = br % 2 === 1 ? 9 : 0;
      for (let bx = cx + off; bx < cx + pw - 2; bx += step) {
        ctx.fillRect(bx, y, 2, bH);
      }
    }
    ctx.globalAlpha = 1.0;
  }

  // Istrian limestone / travertine mid-belt & clean base dado
  ctx.fillStyle = '#ddd6c7';
  ctx.fillRect(0, dadoTop - 12, size, 12);
  ctx.fillStyle = '#b0a695';
  ctx.fillRect(0, dadoTop, size, 3);

  ctx.fillStyle = options?.dadoBase ?? '#eae4d7';
  ctx.fillRect(0, dadoTop + 3, size, size - (dadoTop + 3));
  ctx.fillStyle = '#d5cdbd';
  for (let x = 0; x < size; x += 128) {
    ctx.fillRect(x, dadoTop + 3, 2, size - (dadoTop + 3));
  }
  ctx.fillRect(0, dadoTop + Math.round((size - dadoTop) * 0.5), size, 2);

  // Subtle canal waterline tint at very bottom
  const mossGrad = ctx.createLinearGradient(0, size - 22, 0, size);
  mossGrad.addColorStop(0, 'rgba(42, 82, 64, 0)');
  mossGrad.addColorStop(1, 'rgba(34, 72, 54, 0.18)');
  ctx.fillStyle = mossGrad;
  ctx.fillRect(0, size - 22, size, 22);

  return canvas;
}

function buildCanalEmeraldWaterCanvas(): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(70717);

  const baseGrad = ctx.createLinearGradient(0, 0, size, size);
  baseGrad.addColorStop(0, '#0f5751');
  baseGrad.addColorStop(0.5, '#146d63');
  baseGrad.addColorStop(1, '#0d4e49');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Soft overlapping emerald caustic pools
  for (let i = 0; i < 95; i++) {
    const rx = rand() * size;
    const ry = rand() * size;
    const rw = 26 + rand() * 68;
    const rh = 8 + rand() * 16;
    ctx.fillStyle = rand() > 0.4 ? 'rgba(45, 168, 146, 0.16)' : 'rgba(7, 46, 44, 0.22)';
    ctx.beginPath();
    ctx.ellipse(rx, ry, rw, rh, (rand() - 0.5) * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  // Shimmering horizontal Venetian lagoon wave crests
  for (let w = 0; w < 64; w++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 24 + rand() * 54;
    ctx.strokeStyle = rand() > 0.65 ? 'rgba(186, 247, 232, 0.32)' : 'rgba(94, 212, 188, 0.22)';
    ctx.lineWidth = 1.5 + rand() * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + len * 0.5, y - 4 + rand() * 8, x + len, y);
    ctx.stroke();
  }

  return canvas;
}

function buildMuranoGlassCanvas(): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(314159);

  // Luminous amber-gold & Venetian jewel-tone leaded glass mosaic
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(0, 0, size, size);

  const cells = 8;
  const step = size / cells;
  const palette = ['#fbbf24', '#38bdf8', '#2dd4bf', '#f59e0b', '#e11d48', '#fef08a'];

  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const x = c * step + 3;
      const y = r * step + 3;
      const w = step - 6;
      const h = step - 6;
      const base = palette[(r * 3 + c * 5 + Math.floor(rand() * 2)) % palette.length] ?? '#fbbf24';

      const g = ctx.createRadialGradient(x + w * 0.35, y + h * 0.35, 4, x + w * 0.5, y + h * 0.5, w * 0.8);
      g.addColorStop(0, '#fffbeb');
      g.addColorStop(0.35, base);
      g.addColorStop(1, 'rgba(30, 27, 46, 0.65)');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w, h);

      // Gold filigree highlight
      ctx.strokeStyle = 'rgba(255, 251, 235, 0.5)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
    }
  }

  return canvas;
}

function buildHaussmannLimestoneCanvas(): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(62401);

  ctx.fillStyle = '#f5f1e8';
  ctx.fillRect(0, 0, size, size);

  // Clean neutral-bright Parisian ashlar courses so per-building color tints pop cleanly
  const courses = 8;
  const courseH = size / courses;
  const tones = ['#faf7f0', '#f0ebe0', '#f7f3ea', '#ebe5d8'];

  for (let r = 0; r < courses; r++) {
    const y = r * courseH;
    const cols = 4;
    const colW = size / cols;
    const offset = r % 2 === 1 ? colW * 0.5 : 0;

    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      ctx.fillStyle = tones[Math.floor(rand() * tones.length)] ?? '#ede2ce';
      ctx.fillRect(x + 2, y + 3, colW - 4, courseH - 6);

      ctx.fillStyle = 'rgba(255, 252, 245, 0.36)';
      ctx.fillRect(x + 2, y + 3, colW - 4, 3);
      ctx.fillStyle = 'rgba(138, 122, 98, 0.26)';
      ctx.fillRect(x, y + courseH - 3, colW, 3);
      ctx.fillRect(x, y, 2, courseH);
    }
  }

  // Carved classical cornice band & dentil trim along top
  ctx.fillStyle = '#d6c7ad';
  ctx.fillRect(0, 0, size, 16);
  ctx.fillStyle = '#baa88a';
  ctx.fillRect(0, 16, size, 4);
  ctx.fillStyle = '#efe6d4';
  for (let dx = 6; dx < size; dx += 18) {
    ctx.fillRect(dx, 10, 10, 6);
  }

  // Tall Haussmann French shuttered windows (2 elegant bays)
  const winW = 92;
  const winH = 212;
  const winY = 66;
  const shutterW = 30;
  const bayCenters = [size * 0.27, size * 0.73];

  for (const cx of bayCenters) {
    const wx = Math.round(cx - winW * 0.5);

    // Carved limestone architrave & keystone lintel
    ctx.fillStyle = '#d2c2a7';
    ctx.fillRect(wx - 10, winY - 14, winW + 20, winH + 22);
    ctx.fillStyle = '#f2ead9';
    ctx.fillRect(wx - 14, winY - 22, winW + 28, 10);
    ctx.fillStyle = 'rgba(92, 78, 58, 0.24)';
    ctx.fillRect(wx - 14, winY - 12, winW + 28, 3);

    // Recessed French glass panes with bright sunlit sky reflection
    const glassGrad = ctx.createLinearGradient(wx, winY, wx, winY + winH);
    glassGrad.addColorStop(0, '#5a7896');
    glassGrad.addColorStop(0.55, '#86a5c2');
    glassGrad.addColorStop(1, '#4c6782');
    ctx.fillStyle = glassGrad;
    ctx.fillRect(wx, winY, winW, winH);

    // Subtle warm indoor glow glint on lower panes
    ctx.fillStyle = 'rgba(255, 232, 185, 0.24)';
    ctx.fillRect(wx + 6, winY + winH * 0.48, winW - 12, winH * 0.46);

    // Crisp cream French window mullions
    ctx.fillStyle = '#f3ece0';
    ctx.fillRect(wx, winY, winW, 5);
    ctx.fillRect(wx, winY + winH - 5, winW, 5);
    ctx.fillRect(wx, winY, 5, winH);
    ctx.fillRect(wx + winW - 5, winY, 5, winH);
    ctx.fillRect(Math.round(cx - 2.5), winY, 5, winH);
    ctx.fillRect(wx, winY + Math.round(winH * 0.34), winW, 4);
    ctx.fillRect(wx, winY + Math.round(winH * 0.67), winW, 4);

    // Louvered Parisian sage-gray shutters flanking each window
    for (const sx of [wx - shutterW - 4, wx + winW + 4]) {
      ctx.fillStyle = '#8b9694';
      ctx.fillRect(sx, winY, shutterW, winH);
      ctx.fillStyle = '#6f7a78';
      for (let ly = winY + 8; ly < winY + winH - 8; ly += 10) {
        ctx.fillRect(sx + 4, ly, shutterW - 8, 4);
      }
      ctx.strokeStyle = '#5c6664';
      ctx.lineWidth = 2;
      ctx.strokeRect(sx + 1, winY + 1, shutterW - 2, winH - 2);
    }
  }

  // Continuous Haussmann stone balcony ledge & crisp wrought-iron balustrade
  const railTop = 212;
  const railBottom = 290;
  ctx.fillStyle = '#d4c5aa';
  ctx.fillRect(0, railBottom, size, 16);
  ctx.fillStyle = '#b4a285';
  ctx.fillRect(0, railBottom + 16, size, 6);
  ctx.fillStyle = 'rgba(42, 34, 24, 0.22)';
  ctx.fillRect(0, railBottom + 22, size, 8);

  // Wrought-iron top & bottom rails
  ctx.fillStyle = '#1e242b';
  ctx.fillRect(0, railTop, size, 6);
  ctx.fillRect(0, railTop + 14, size, 3);
  ctx.fillRect(0, railBottom - 5, size, 5);

  // Vertical iron balusters & decorative Haussmann scroll rings
  for (let bx = 8; bx < size; bx += 16) {
    ctx.fillStyle = '#1e242b';
    ctx.fillRect(bx, railTop + 4, 3, railBottom - railTop - 6);
  }
  ctx.strokeStyle = '#252c35';
  ctx.lineWidth = 2.5;
  for (let rx = 24; rx < size; rx += 48) {
    ctx.beginPath();
    ctx.arc(rx, railTop + 46, 13, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Ground-floor stone stringcourse & plinth molding
  ctx.fillStyle = '#cbbba0';
  ctx.fillRect(0, size - 18, size, 18);
  ctx.fillStyle = '#a89679';
  ctx.fillRect(0, size - 20, size, 3);

  return canvas;
}

function buildZincMansardCanvas(): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(88421);

  // Bright, clean sunlit Parisian blue-grey zinc slate (no dark creepy repeating dormer eyes)
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#9cb2c6');
  grad.addColorStop(0.5, '#879eb4');
  grad.addColorStop(1, '#758da3');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Crisp overlapping Parisian slate shingle courses
  const rowH = 36;
  for (let y = 0; y < size; y += rowH) {
    ctx.fillStyle = 'rgba(54, 70, 86, 0.22)';
    ctx.fillRect(0, y + rowH - 3, size, 3);
    ctx.fillStyle = 'rgba(235, 244, 252, 0.18)';
    ctx.fillRect(0, y, size, 2);
  }

  // Clean vertical standing-seam zinc ribs
  const seamStep = 64;
  for (let x = 0; x < size; x += seamStep) {
    ctx.fillStyle = '#5c7288';
    ctx.fillRect(x, 0, 4, size);
    ctx.fillStyle = '#b4c7d8';
    ctx.fillRect(x + 4, 0, 4, size);
    ctx.fillStyle = 'rgba(240, 248, 255, 0.16)';
    ctx.fillRect(x + 8, 0, 5, size);
  }

  // Gentle sunlit zinc patina variation
  for (let i = 0; i < 140; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(235, 245, 255, 0.08)' : 'rgba(65, 82, 98, 0.08)';
    ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 4, 18 + rand() * 34);
  }

  return canvas;
}

function buildParisBistroAwningCanvas(stripeColor: string, label: string): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);

  // Classic Parisian cafe bistro stripes (deep burgundy-red or forest green + warm cream)
  const stripes = 6;
  const stripeW = size / stripes;
  for (let i = 0; i < stripes; i++) {
    const x = i * stripeW;
    ctx.fillStyle = i % 2 === 0 ? stripeColor : '#f7eedb';
    ctx.fillRect(x, 0, stripeW, size - 48);

    const ribGrad = ctx.createLinearGradient(x, 0, x + stripeW, 0);
    ribGrad.addColorStop(0, 'rgba(18, 12, 10, 0.16)');
    ribGrad.addColorStop(0.5, 'rgba(255, 250, 240, 0.08)');
    ribGrad.addColorStop(1, 'rgba(18, 12, 10, 0.16)');
    ctx.fillStyle = ribGrad;
    ctx.fillRect(x, 0, stripeW, size - 48);
  }

  // Fine woven canvas texture
  ctx.fillStyle = 'rgba(24, 18, 14, 0.07)';
  for (let y = 0; y < size - 48; y += 4) {
    ctx.fillRect(0, y, size, 1);
  }

  // Solid bistro valance band with double gold pinstripe & gold bistro lettering
  const valY = size - 48;
  ctx.fillStyle = stripeColor;
  ctx.fillRect(0, valY, size, 48);
  ctx.fillStyle = '#e5b95c';
  ctx.fillRect(0, valY, size, 3);
  ctx.fillRect(0, size - 7, size, 3);

  ctx.fillStyle = '#f5d27a';
  ctx.font = 'bold 20px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, size * 0.5, valY + 23);

  return canvas;
}

function buildSmoothRampStepCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(74129);

  // Warm dressed Parisian limestone base
  ctx.fillStyle = '#d9ccb4';
  ctx.fillRect(0, 0, size, size);

  // Subtle painted/beveled step-line bands on a flat UV plane so smooth ramps read cleanly as steps
  const steps = 8;
  const stepH = size / steps;
  for (let s = 0; s < steps; s++) {
    const y = s * stepH;
    const tone = s % 2 === 0 ? '#dfd3bc' : '#d6c8af';
    ctx.fillStyle = tone;
    ctx.fillRect(0, y, size, stepH);

    // Subtle stone grain
    for (let g = 0; g < 16; g++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 250, 240, 0.10)' : 'rgba(92, 78, 60, 0.08)';
      ctx.fillRect(rand() * size, y + 3 + rand() * (stepH - 8), 8 + rand() * 14, 2);
    }

    // Crisp beveled step nosing highlight & soft riser shadow
    ctx.fillStyle = 'rgba(255, 252, 244, 0.42)';
    ctx.fillRect(0, y + 1, size, 3);
    ctx.fillStyle = 'rgba(72, 60, 46, 0.28)';
    ctx.fillRect(0, y + stepH - 3, size, 3);
  }

  // Subtle side curb runner lines
  ctx.fillStyle = 'rgba(132, 114, 88, 0.25)';
  ctx.fillRect(0, 0, 8, size);
  ctx.fillRect(size - 8, 0, 8, size);

  return canvas;
}

function buildHaussmannRoseSandCanvas(): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(62483);

  ctx.fillStyle = '#dec9b4';
  ctx.fillRect(0, 0, size, size);

  // Warm Parisian sand / rose-beige ashlar courses
  const courses = 8;
  const courseH = size / courses;
  const tones = ['#e4d2bf', '#d9c3ad', '#e9d9c8', '#d2bba4'];

  for (let r = 0; r < courses; r++) {
    const y = r * courseH;
    const cols = 4;
    const colW = size / cols;
    const offset = r % 2 === 1 ? colW * 0.5 : 0;

    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      ctx.fillStyle = tones[Math.floor(rand() * tones.length)] ?? '#e4d2bf';
      ctx.fillRect(x + 2, y + 3, colW - 4, courseH - 6);

      ctx.fillStyle = 'rgba(255, 248, 240, 0.30)';
      ctx.fillRect(x + 2, y + 3, colW - 4, 3);
      ctx.fillStyle = 'rgba(116, 94, 78, 0.24)';
      ctx.fillRect(x, y + courseH - 3, colW, 3);
      ctx.fillRect(x, y, 2, courseH);
    }
  }

  // Carved stone cornice band & dentils
  ctx.fillStyle = '#cdb8a2';
  ctx.fillRect(0, 0, size, 18);
  ctx.fillStyle = '#af9882';
  ctx.fillRect(0, 18, size, 4);

  // Tall Parisian arched-transom French windows with dark sage/slate shutters
  const winW = 90;
  const winH = 204;
  const winY = 74;
  const shutterW = 28;
  const bayCenters = [size * 0.27, size * 0.73];

  for (const cx of bayCenters) {
    const wx = Math.round(cx - winW * 0.5);

    // Dressed stone frame & arched lintel
    ctx.fillStyle = '#cbb6a0';
    ctx.fillRect(wx - 10, winY - 12, winW + 20, winH + 20);
    ctx.fillStyle = '#ede0d2';
    ctx.fillRect(wx - 14, winY - 22, winW + 28, 12);

    // Slate-blue twilight window glass with warm interior glint
    const glassGrad = ctx.createLinearGradient(wx, winY, wx, winY + winH);
    glassGrad.addColorStop(0, '#222d3b');
    glassGrad.addColorStop(0.55, '#314054');
    glassGrad.addColorStop(1, '#1e2733');
    ctx.fillStyle = glassGrad;
    ctx.fillRect(wx, winY, winW, winH);

    ctx.fillStyle = 'rgba(255, 210, 145, 0.16)';
    ctx.fillRect(wx + 6, winY + winH * 0.45, winW - 12, winH * 0.48);

    // Crisp off-white French mullions
    ctx.fillStyle = '#efe7dc';
    ctx.fillRect(wx, winY, winW, 5);
    ctx.fillRect(wx, winY + winH - 5, winW, 5);
    ctx.fillRect(wx, winY, 5, winH);
    ctx.fillRect(wx + winW - 5, winY, 5, winH);
    ctx.fillRect(Math.round(cx - 2.5), winY, 5, winH);
    ctx.fillRect(wx, winY + Math.round(winH * 0.32), winW, 4);
    ctx.fillRect(wx, winY + Math.round(winH * 0.66), winW, 4);

    // Dark sage/slate louvered shutters
    for (const sx of [wx - shutterW - 4, wx + winW + 4]) {
      ctx.fillStyle = '#334442';
      ctx.fillRect(sx, winY, shutterW, winH);
      ctx.fillStyle = '#24312f';
      for (let ly = winY + 8; ly < winY + winH - 8; ly += 10) {
        ctx.fillRect(sx + 4, ly, shutterW - 8, 4);
      }
      ctx.strokeStyle = '#1c2625';
      ctx.lineWidth = 2;
      ctx.strokeRect(sx + 1, winY + 1, shutterW - 2, winH - 2);
    }

    // Individual wrought-iron Juliet balcony per window bay
    const balTop = winY + winH - 58;
    const balBot = winY + winH + 4;
    ctx.fillStyle = '#1b2127';
    ctx.fillRect(wx - 12, balTop, winW + 24, 5);
    ctx.fillRect(wx - 12, balBot - 4, winW + 24, 5);
    for (let bx = wx - 8; bx <= wx + winW + 8; bx += 12) {
      ctx.fillRect(bx, balTop + 4, 3, balBot - balTop - 6);
    }
  }

  // Stone belt molding & plinth
  ctx.fillStyle = '#cbb69e';
  ctx.fillRect(0, 316, size, 12);
  ctx.fillStyle = '#a8927c';
  ctx.fillRect(0, 328, size, 4);
  ctx.fillStyle = '#c4af98';
  ctx.fillRect(0, size - 20, size, 20);

  return canvas;
}

function buildHaussmannArcadeCanvas(): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(73109);

  // Grand limestone arcade masonry base
  ctx.fillStyle = '#e5dccb';
  ctx.fillRect(0, 0, size, size);

  const courses = 8;
  const courseH = size / courses;
  const tones = ['#eae2d2', '#dfd5c2', '#efe8da', '#d7ccb8'];
  for (let r = 0; r < courses; r++) {
    const y = r * courseH;
    const cols = 4;
    const colW = size / cols;
    const offset = r % 2 === 1 ? colW * 0.5 : 0;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      ctx.fillStyle = tones[Math.floor(rand() * tones.length)] ?? '#eae2d2';
      ctx.fillRect(x + 2, y + 3, colW - 4, courseH - 6);
      ctx.fillStyle = 'rgba(128, 114, 92, 0.24)';
      ctx.fillRect(x, y + courseH - 3, colW, 3);
      ctx.fillRect(x, y, 2, courseH);
    }
  }

  // Classical entablature & mezzanine transom windows (upper 36%)
  ctx.fillStyle = '#d0c3ab';
  ctx.fillRect(0, 0, size, 16);
  ctx.fillStyle = '#d3c6ae';
  ctx.fillRect(0, 178, size, 16);
  ctx.fillStyle = '#a89a80';
  ctx.fillRect(0, 194, size, 4);

  const upperCenters = [size * 0.25, size * 0.75];
  for (const cx of upperCenters) {
    const ux = Math.round(cx - 56);
    const uy = 48;
    const uw = 112;
    const uh = 96;
    ctx.fillStyle = '#c8baa0';
    ctx.fillRect(ux - 8, uy - 8, uw + 16, uh + 16);
    ctx.fillStyle = '#293545';
    ctx.fillRect(ux, uy, uw, uh);
    ctx.fillStyle = 'rgba(255, 224, 168, 0.18)';
    ctx.fillRect(ux + 6, uy + 10, uw - 12, uh - 16);
    ctx.fillStyle = '#efe8da';
    ctx.fillRect(ux, uy, uw, 4);
    ctx.fillRect(ux, uy + uh - 4, uw, 4);
    ctx.fillRect(Math.round(cx - 2), uy, 4, uh);
    ctx.fillRect(ux, uy + Math.round(uh * 0.48), uw, 4);
  }

  // Grand arched ground-floor storefront bays (lower 58%)
  for (const cx of upperCenters) {
    const bayW = 166;
    const bayX = Math.round(cx - bayW * 0.5);
    const springY = 294;
    const archR = bayW * 0.5;
    const baseBottom = size - 16;

    // Carved limestone arch voussoir ring
    ctx.fillStyle = '#cfc2aa';
    ctx.beginPath();
    ctx.arc(cx, springY, archR + 12, Math.PI, 0);
    ctx.lineTo(bayX + bayW + 12, baseBottom);
    ctx.lineTo(bayX - 12, baseBottom);
    ctx.closePath();
    ctx.fill();

    // Dark forest-green Parisian storefront wood & wrought-iron paneling
    ctx.fillStyle = '#1b362b';
    ctx.beginPath();
    ctx.arc(cx, springY, archR, Math.PI, 0);
    ctx.lineTo(bayX + bayW, baseBottom);
    ctx.lineTo(bayX, baseBottom);
    ctx.closePath();
    ctx.fill();

    // Warm glowing Parisian cafe/boutique storefront glass
    const winPad = 14;
    const gX = bayX + winPad;
    const gW = bayW - winPad * 2;
    const gR = archR - winPad;
    const shopGrad = ctx.createLinearGradient(gX, springY - gR, gX, baseBottom - 26);
    shopGrad.addColorStop(0, '#364656');
    shopGrad.addColorStop(0.42, '#b98548');
    shopGrad.addColorStop(1, '#e0ac63');
    ctx.fillStyle = shopGrad;
    ctx.beginPath();
    ctx.arc(cx, springY, gR, Math.PI, 0);
    ctx.lineTo(gX + gW, baseBottom - 26);
    ctx.lineTo(gX, baseBottom - 26);
    ctx.closePath();
    ctx.fill();

    // Gold bistro transom crossbar & brass door mullions
    ctx.fillStyle = '#d4af5a';
    ctx.fillRect(gX, springY - 2, gW, 5);
    ctx.fillStyle = '#1b362b';
    ctx.fillRect(Math.round(cx - 4), springY, 8, baseBottom - 26 - springY);
    ctx.fillRect(gX, baseBottom - 30, gW, 6);
  }

  // Ground stone plinth
  ctx.fillStyle = '#bfb198';
  ctx.fillRect(0, size - 16, size, 16);

  return canvas;
}

function buildParisLimestoneTrimCanvas(): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(82147);

  // Clean carved cream Lutetian limestone mortar (ZERO windows — for cover blocks, terraces & columns)
  ctx.fillStyle = '#ccc1ad';
  ctx.fillRect(0, 0, size, size);

  const rows = 6;
  const cols = 3;
  const rowH = size / rows;
  const colW = size / cols;
  const gap = 4;
  const stones = ['#ece4d5', '#e4dac8', '#f1eadc', '#ded3bf'];

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 1 ? colW * 0.5 : 0;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset + gap * 0.5;
      const y = r * rowH + gap * 0.5;
      const w = colW - gap;
      const h = rowH - gap;

      ctx.fillStyle = stones[Math.floor(rand() * stones.length)] ?? '#ece4d5';
      ctx.fillRect(x, y, w, h);

      ctx.fillStyle = 'rgba(255, 252, 245, 0.42)';
      ctx.fillRect(x + 2, y + 2, w - 4, 3);
      ctx.fillStyle = 'rgba(118, 106, 88, 0.20)';
      ctx.fillRect(x + 2, y + h - 3, w - 4, 2);

      for (let s = 0; s < 10; s++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 250, 242, 0.22)' : 'rgba(136, 122, 102, 0.10)';
        ctx.fillRect(x + 6 + rand() * (w - 14), y + 6 + rand() * (h - 14), 4 + rand() * 6, 2);
      }
    }
  }

  return canvas;
}

function buildParisPlazaLimestoneCanvas(): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(66419);

  // Clean cream Lutetian limestone plaza & terrace paving mortar
  ctx.fillStyle = '#c4b8a2';
  ctx.fillRect(0, 0, size, size);

  const tiles = 4;
  const tileSize = size / tiles;
  const gap = 4;
  const slabs = ['#ece4d3', '#e5dcc9', '#f1eadc', '#dfd5c0'];

  for (let r = 0; r < tiles; r++) {
    for (let c = 0; c < tiles; c++) {
      const x = c * tileSize + gap * 0.5;
      const y = r * tileSize + gap * 0.5;
      const w = tileSize - gap;
      const h = tileSize - gap;

      ctx.fillStyle = slabs[(r * 3 + c * 5 + Math.floor(rand() * 2)) % slabs.length] ?? '#ece4d3';
      ctx.fillRect(x, y, w, h);

      // Subtle inner dressed limestone border band
      ctx.strokeStyle = 'rgba(176, 164, 142, 0.26)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 8, y + 8, w - 16, h - 16);

      ctx.fillStyle = 'rgba(255, 252, 245, 0.36)';
      ctx.fillRect(x + 2, y + 2, w - 4, 3);
      ctx.fillStyle = 'rgba(110, 98, 82, 0.16)';
      ctx.fillRect(x + 2, y + h - 3, w - 4, 2);

      for (let s = 0; s < 14; s++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 252, 244, 0.18)' : 'rgba(130, 118, 98, 0.09)';
        ctx.fillRect(x + 8 + rand() * (w - 18), y + 8 + rand() * (h - 18), 3 + rand() * 6, 2);
      }
    }
  }

  return canvas;
}

function buildParisCobblestoneCanvas(): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(51903);

  // Cool Parisian slate-grey granite mortar base (no monotone orange/taupe!)
  ctx.fillStyle = '#3f444c';
  ctx.fillRect(0, 0, size, size);

  // Parisian granite paves arranged in gentle fan-arc / staggered stone courses
  const rows = 12;
  const cols = 8;
  const rowH = size / rows;
  const colW = size / cols;
  const gap = 3;
  const tones = ['#6d737d', '#787e89', '#626872', '#828894', '#686e78', '#727984'];

  for (let r = 0; r < rows; r++) {
    const stagger = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const waveY = Math.sin(((c * colW + stagger) / size) * Math.PI * 2) * 4;
      const x = c * colW + stagger + gap * 0.5;
      const y = r * rowH + waveY + gap * 0.5;
      const w = colW - gap;
      const h = rowH - gap;

      ctx.fillStyle = tones[Math.floor(rand() * tones.length)] ?? '#6d737d';
      ctx.fillRect(x, y, w, h);

      // Cool mineral crown highlight & crisp slate mortar shadow
      ctx.fillStyle = 'rgba(225, 232, 242, 0.13)';
      ctx.fillRect(x + 2, y + 2, w - 4, 3);
      ctx.fillStyle = 'rgba(22, 26, 32, 0.22)';
      ctx.fillRect(x + 2, y + h - 3, w - 4, 3);
    }
  }

  return canvas;
}

function buildMarbleCheckerboardCanvas(): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(99001);

  const tiles = 4;
  const tileSize = size / tiles;

  for (let r = 0; r < tiles; r++) {
    for (let c = 0; c < tiles; c++) {
      const isLight = (r + c) % 2 === 0;
      const x = c * tileSize;
      const y = r * tileSize;

      ctx.fillStyle = isLight ? '#f3efe6' : '#242930';
      ctx.fillRect(x, y, tileSize, tileSize);

      // Subtle marble veins
      ctx.strokeStyle = isLight ? 'rgba(165, 155, 140, 0.28)' : 'rgba(228, 224, 214, 0.18)';
      ctx.lineWidth = 1.5;
      for (let v = 0; v < 3; v++) {
        ctx.beginPath();
        const startY = y + rand() * tileSize;
        ctx.moveTo(x + 4, startY);
        ctx.bezierCurveTo(
          x + tileSize * 0.33,
          y + rand() * tileSize,
          x + tileSize * 0.66,
          y + rand() * tileSize,
          x + tileSize - 4,
          y + rand() * tileSize
        );
        ctx.stroke();
      }

      // Crisp bevel & brass-toned grout seam
      ctx.strokeStyle = '#9b865c';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, tileSize - 2, tileSize - 2);
    }
  }

  return canvas;
}

function drawIstrianInlayBand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  // Subtle weathered mortar seam flanking warm-ivory Istrian stone
  ctx.fillStyle = '#9e9586';
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = '#dfd6c5';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(252, 248, 238, 0.26)';
  ctx.fillRect(x + 1, y + 1, Math.max(2, w - 2), Math.min(3, Math.max(1, h - 2)));
  ctx.fillStyle = 'rgba(98, 90, 78, 0.20)';
  ctx.fillRect(x + 1, y + h - 2, Math.max(2, w - 2), 1.5);
}

function buildPiazzaInlayCanvas(): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(94117);

  // Calm warm-taupe mortar bed (low-contrast for clean piazza floor readability)
  ctx.fillStyle = '#5e5850';
  ctx.fillRect(0, 0, size, size);

  // Warm sunlit Venetian trachyte stone flagstones (calm, even value range)
  const rows = 8;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;
  const gap = 2;
  const trachyte = ['#6f6961', '#746e66', '#6a645c', '#787269'];

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 1 ? colW * 0.5 : 0;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset + gap * 0.5;
      const y = r * rowH + gap * 0.5;
      const w = colW - gap;
      const h = rowH - gap;

      ctx.fillStyle = trachyte[Math.floor(rand() * trachyte.length)] ?? '#6f6961';
      ctx.fillRect(x, y, w, h);

      // Gentle foot-polished sunlit sheen
      const sheen = ctx.createRadialGradient(
        x + w * 0.5,
        y + h * 0.5,
        3,
        x + w * 0.5,
        y + h * 0.5,
        w * 0.65
      );
      sheen.addColorStop(0, 'rgba(242, 234, 220, 0.05)');
      sheen.addColorStop(1, 'rgba(46, 42, 36, 0.03)');
      ctx.fillStyle = sheen;
      ctx.fillRect(x, y, w, h);

      ctx.fillStyle = 'rgba(246, 240, 228, 0.07)';
      ctx.fillRect(x + 2, y + 2, w - 4, 2);
      ctx.fillStyle = 'rgba(44, 40, 35, 0.08)';
      ctx.fillRect(x + 2, y + h - 3, w - 4, 2);

      for (let s = 0; s < 2; s++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(240, 232, 218, 0.04)' : 'rgba(56, 51, 45, 0.05)';
        ctx.fillRect(x + 8 + rand() * (w - 18), y + 8 + rand() * (h - 18), 5 + rand() * 6, 3);
      }
    }
  }

  // Refined 14px warm-ivory Istrian stone geometric outer border bands (Piazza San Marco motif)
  const bandW = 14;
  drawIstrianInlayBand(ctx, 0, 0, size, bandW);
  drawIstrianInlayBand(ctx, 0, size - bandW, size, bandW);
  drawIstrianInlayBand(ctx, 0, 0, bandW, size);
  drawIstrianInlayBand(ctx, size - bandW, 0, bandW, size);

  // Subtle ashlar mortar seams along the 14px warm-ivory Istrian border bands
  ctx.fillStyle = '#9e9586';
  for (let p = 64; p < size; p += 64) {
    ctx.fillRect(p, 0, 2, bandW);
    ctx.fillRect(p, size - bandW, 2, bandW);
    ctx.fillRect(0, p, bandW, 2);
    ctx.fillRect(size - bandW, p, bandW, 2);
  }

  // Subtle inner Istrian diamond medallion (understated, never stark white)
  const cx = size * 0.5;
  const cy = size * 0.5;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.PI * 0.25);
  drawIstrianInlayBand(ctx, -38, -38, 76, 76);
  ctx.fillStyle = '#6c665d';
  ctx.fillRect(-28, -28, 56, 56);
  ctx.strokeStyle = '#9e9586';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-28, -28, 56, 56);
  ctx.strokeStyle = '#dfd6c5';
  ctx.lineWidth = 3;
  ctx.strokeRect(-14, -14, 28, 28);
  ctx.restore();

  return canvas;
}

function buildCanalBedCanvas(): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(73319);

  // Submerged lagoon sand & teal-olive silt bed
  const bg = ctx.createLinearGradient(0, 0, size, size);
  bg.addColorStop(0, '#305953');
  bg.addColorStop(0.5, '#3b685f');
  bg.addColorStop(1, '#2a504b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Soft sandy lagoon patches
  for (let i = 0; i < 60; i++) {
    const sx = rand() * size;
    const sy = rand() * size;
    const r = 24 + rand() * 52;
    const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, r);
    g.addColorStop(0, rand() > 0.45 ? 'rgba(132, 136, 102, 0.24)' : 'rgba(22, 62, 58, 0.28)');
    g.addColorStop(1, 'rgba(48, 89, 83, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mossy Venetian river cobblestones & warm/teal lagoon pebbles
  const pebbleTones = ['#466556', '#58715f', '#6b7964', '#395248', '#7d7a64', '#4d6f67'];
  for (let i = 0; i < 340; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const rx = 7 + rand() * 14;
    const ry = 5 + rand() * 11;
    const rot = rand() * Math.PI;
    const tone = pebbleTones[Math.floor(rand() * pebbleTones.length)] ?? '#466556';

    // Submerged shadow + mossy rim
    ctx.fillStyle = 'rgba(14, 34, 32, 0.36)';
    ctx.beginPath();
    ctx.ellipse(px + 2, py + 2, rx + 1, ry + 1, rot, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = tone;
    ctx.beginPath();
    ctx.ellipse(px, py, rx, ry, rot, 0, Math.PI * 2);
    ctx.fill();

    // Soft caustic/mineral highlight on stone crown
    ctx.fillStyle = 'rgba(176, 224, 206, 0.16)';
    ctx.beginPath();
    ctx.ellipse(px - rx * 0.22, py - ry * 0.22, rx * 0.48, ry * 0.42, rot, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine sand grains & shell flecks
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(205, 200, 164, 0.20)' : 'rgba(16, 40, 38, 0.22)';
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  return canvas;
}

function buildStuccoBumpCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(11801);

  const dadoTop = Math.round(size * 0.78);
  ctx.fillStyle = 'rgb(142, 142, 142)';
  ctx.fillRect(0, 0, size, size);

  // Top cornice relief
  ctx.fillStyle = 'rgb(204, 204, 204)';
  ctx.fillRect(0, 0, size, 9);
  ctx.fillStyle = 'rgb(82, 82, 82)';
  ctx.fillRect(0, 9, size, 3);

  // Gentle broad trowel relief (de-noised to prevent wall specular sparkle)
  for (let i = 0; i < 180; i++) {
    const px = rand() * size;
    const py = 12 + rand() * (dadoTop - 20);
    const v = rand() > 0.5 ? 148 + Math.floor(rand() * 12) : 128 + Math.floor(rand() * 12);
    ctx.fillStyle = `rgba(${v}, ${v}, ${v}, 0.14)`;
    ctx.fillRect(px, py, 10 + rand() * 20, 5 + rand() * 10);
  }

  // Mid-belt molding & soft horizontal/vertical dado joint lines
  ctx.fillStyle = 'rgb(176, 176, 176)';
  ctx.fillRect(0, dadoTop - 6, size, 6);
  ctx.fillStyle = 'rgb(104, 104, 104)';
  ctx.fillRect(0, dadoTop, size, 3);

  ctx.fillStyle = 'rgb(152, 152, 152)';
  ctx.fillRect(0, dadoTop + 3, size, size - (dadoTop + 3));

  ctx.fillStyle = 'rgb(112, 112, 112)';
  for (let x = 0; x < size; x += 64) {
    ctx.fillRect(x, dadoTop + 3, 2, size - (dadoTop + 3));
  }
  ctx.fillRect(0, dadoTop + Math.round((size - dadoTop) * 0.5), size, 2);

  return canvas;
}

function buildStoneBumpCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(22907);

  // Soft mortar grooves (reduced bump depth to eliminate floor specular aliasing)
  ctx.fillStyle = 'rgb(108, 108, 108)';
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;
  const gap = 2;

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 1 ? colW * 0.5 : 0;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset + gap * 0.5;
      const y = r * rowH + gap * 0.5;
      const w = colW - gap;
      const h = rowH - gap;

      const baseV = 152 + Math.floor(rand() * 14);
      ctx.fillStyle = `rgb(${baseV}, ${baseV}, ${baseV})`;
      ctx.fillRect(x, y, w, h);

      // Subtle bevel relief
      ctx.fillStyle = 'rgb(176, 176, 176)';
      ctx.fillRect(x + 1, y + 1, w - 2, 2);
      ctx.fillRect(x + 1, y + 1, 2, h - 2);
      ctx.fillStyle = 'rgb(132, 132, 132)';
      ctx.fillRect(x + 1, y + h - 3, w - 2, 2);
      ctx.fillRect(x + w - 3, y + 1, 2, h - 2);
    }
  }

  return canvas;
}

function buildRoofBumpCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);

  const cols = 8;
  const rows = 4;
  const colW = size / cols;
  const rowH = size / rows;

  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let py = 0; py < size; py++) {
    const rowLocal = (py % rowH) / rowH;
    // Course overlap shadow step at the bottom of each terracotta barrel course
    const courseStep = rowLocal > 0.88 ? 0.42 : 0.92 + 0.08 * (1.0 - rowLocal);

    for (let px = 0; px < size; px++) {
      const colLocal = (px % colW) / colW;
      // Strong vertical fluted half-cylinder profile for coppi veneziani barrel tiles
      const flute = Math.sin(colLocal * Math.PI);
      const val = Math.round(Math.max(24, Math.min(248, (46 + 198 * flute) * courseStep)));

      const idx = (py * size + px) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}

function buildWoodBumpCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(33409);

  ctx.fillStyle = 'rgb(148, 148, 148)';
  ctx.fillRect(0, 0, size, size);

  const plankCount = 4;
  const plankH = size / plankCount;

  for (let i = 0; i < plankCount; i++) {
    const py = i * plankH;
    const baseV = 142 + Math.floor(rand() * 20);
    ctx.fillStyle = `rgb(${baseV}, ${baseV}, ${baseV})`;
    ctx.fillRect(0, py, size, plankH - 3);

    // Horizontal woodgrain streaks
    for (let g = 0; g < 22; g++) {
      const gy = py + 4 + rand() * (plankH - 10);
      const v = rand() > 0.5 ? 178 : 114;
      ctx.strokeStyle = `rgba(${v}, ${v}, ${v}, 0.45)`;
      ctx.lineWidth = 1 + rand() * 1.4;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(
        size * 0.33,
        gy + (rand() - 0.5) * 6,
        size * 0.66,
        gy + (rand() - 0.5) * 6,
        size,
        gy
      );
      ctx.stroke();
    }

    // Plank bevel + deep dark horizontal plank seam
    ctx.fillStyle = 'rgb(196, 196, 196)';
    ctx.fillRect(0, py + 1, size, 2);
    ctx.fillStyle = 'rgb(96, 96, 96)';
    ctx.fillRect(0, py + plankH - 5, size, 2);
    ctx.fillStyle = 'rgb(34, 34, 34)';
    ctx.fillRect(0, py + plankH - 3, size, 3);
  }

  return canvas;
}

function buildNyRooftopBasaltCanvas(): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(91309);

  // Deep obsidian-slate tar & basalt mortar base
  ctx.fillStyle = '#0f1218';
  ctx.fillRect(0, 0, size, size);

  const cells = 4;
  const cellSize = size / cells;
  const tones = ['#1a1f28', '#1e242e', '#171b23', '#202631', '#151921'];

  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const x = c * cellSize + 3;
      const y = r * cellSize + 3;
      const s = cellSize - 6;

      ctx.fillStyle = tones[Math.floor(rand() * tones.length)] ?? '#1a1f28';
      ctx.fillRect(x, y, s, s);

      // Subtle tar-slate mineral fleck (low-contrast so gameplay silhouettes stay crisp)
      for (let i = 0; i < 24; i++) {
        const sx = x + 4 + rand() * (s - 10);
        const sy = y + 4 + rand() * (s - 10);
        ctx.fillStyle = rand() > 0.5 ? 'rgba(203, 213, 225, 0.04)' : 'rgba(6, 8, 12, 0.16)';
        ctx.fillRect(sx, sy, 4 + rand() * 8, 3 + rand() * 6);
      }

      // Crisp pale-silver highlight bevel on top/left slab edges & dark shadow on bottom/right
      ctx.fillStyle = 'rgba(226, 232, 240, 0.08)';
      ctx.fillRect(x, y, s, 2);
      ctx.fillRect(x, y, 2, s);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.fillRect(x, y + s - 2, s, 2);
      ctx.fillRect(x + s - 2, y, 2, s);

      // Subtle Art Deco inner border seam
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 12, y + 12, s - 24, s - 24);
    }
  }

  return canvas;
}

function buildNyDecoParapetCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);

  // Pale alabaster white-marble base
  ctx.fillStyle = '#e8edf3';
  ctx.fillRect(0, 0, size, size);

  // Brushed silver upper & lower bands
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, size, 32);
  ctx.fillRect(0, size - 32, size, 32);

  // Crisp obsidian-black Art Deco horizontal pinstripes
  ctx.fillStyle = '#141820';
  ctx.fillRect(0, 32, size, 6);
  ctx.fillRect(0, size - 38, size, 6);

  // Geometric Art Deco chevron frieze along center band
  const step = 32;
  ctx.strokeStyle = '#1a1f29';
  ctx.lineWidth = 7;
  ctx.lineCap = 'square';
  for (let x = -step; x <= size + step; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, size * 0.5 + 22);
    ctx.lineTo(x + step * 0.5, size * 0.5 - 22);
    ctx.lineTo(x + step, size * 0.5 + 22);
    ctx.stroke();
  }

  // Fine white-marble specular highlight along chevron ridge
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  for (let x = -step; x <= size + step; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, size * 0.5 + 14);
    ctx.lineTo(x + step * 0.5, size * 0.5 - 30);
    ctx.lineTo(x + step, size * 0.5 + 14);
    ctx.stroke();
  }

  return canvas;
}

function buildNyDecoFacadeCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);

  // Deep obsidian-charcoal Art Deco architectural panel
  ctx.fillStyle = '#181c24';
  ctx.fillRect(0, 0, size, size);

  // Brushed-chrome top stepped parapet crown & chevron frieze
  ctx.fillStyle = '#dce3ec';
  ctx.fillRect(0, 0, size, 24);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(0, 24, size, 8);

  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 4;
  for (let x = 0; x < size; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 58);
    ctx.lineTo(x + 16, 40);
    ctx.lineTo(x + 32, 58);
    ctx.stroke();
  }

  // Vertical Art Deco fluted chrome ribs & riveted charcoal bays
  const cols = 4;
  const colW = size / cols;
  for (let c = 0; c < cols; c++) {
    const x = c * colW;
    const ribGrad = ctx.createLinearGradient(x, 0, x + 12, 0);
    ribGrad.addColorStop(0, '#475569');
    ribGrad.addColorStop(0.5, '#e2e8f0');
    ribGrad.addColorStop(1, '#334155');
    ctx.fillStyle = ribGrad;
    ctx.fillRect(x, 66, 12, size - 96);

    // Recessed charcoal panel with subtle silver pinstripe
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 18, 76, colW - 24, size - 114);
  }

  // Pale alabaster marble base plinth
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, size - 26, size, 26);
  ctx.fillStyle = '#0f1218';
  ctx.fillRect(0, size - 30, size, 4);

  return canvas;
}

function buildNyLimestoneFacadeCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(91207);

  ctx.fillStyle = '#ddd6ca';
  ctx.fillRect(0, 0, size, size);

  // Subtle ashlar stone masonry courses
  const rows = 8;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const cols = 4;
    const colW = size / cols;
    const offset = r % 2 === 0 ? 0 : colW * 0.5;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      const shade = 212 + Math.floor((rand() - 0.5) * 14);
      ctx.fillStyle = `rgb(${shade}, ${shade - 5}, ${shade - 14})`;
      ctx.fillRect(x + 1, y + 1, colW - 2, rowH - 2);
    }
    ctx.fillStyle = 'rgba(72, 68, 62, 0.28)';
    ctx.fillRect(0, y, size, 1.5);
  }

  // Vertical Art Deco limestone pilasters & recessed steel-frame sash windows
  const bays = 2;
  const bayW = size / bays;
  for (let b = 0; b < bays; b++) {
    const bx = b * bayW;
    ctx.fillStyle = '#e8e2d6';
    ctx.fillRect(bx, 0, 14, size);
    ctx.fillStyle = '#cfc6b8';
    ctx.fillRect(bx + 14, 0, 4, size);

    for (let row = 0; row < 2; row++) {
      const wx = bx + 28;
      const wy = 24 + row * 124;
      const ww = bayW - 44;
      const wh = 82;

      ctx.fillStyle = '#252b34';
      ctx.fillRect(wx, wy, ww, wh);
      ctx.fillStyle = '#475569';
      ctx.fillRect(wx + 4, wy + 4, ww - 8, wh - 8);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(wx + 7, wy + 7, ww - 14, (wh - 18) * 0.5);
      ctx.fillRect(wx + 7, wy + 11 + (wh - 18) * 0.5, ww - 14, (wh - 18) * 0.5);
      // Steel center mullion + stone sill
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(wx + ww * 0.5 - 2, wy + 4, 4, wh - 8);
      ctx.fillStyle = '#ede8de';
      ctx.fillRect(wx - 4, wy + wh, ww + 8, 8);
    }
  }

  return canvas;
}

function buildNyBrickFacadeCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(94321);

  // Mortar base
  ctx.fillStyle = '#9e9286';
  ctx.fillRect(0, 0, size, size);

  const rows = 16;
  const cols = 8;
  const brickH = size / rows;
  const brickW = size / cols;
  for (let r = 0; r < rows; r++) {
    const y = r * brickH;
    const offset = r % 2 === 0 ? 0 : brickW * 0.5;
    for (let c = -1; c <= cols; c++) {
      const x = c * brickW + offset;
      const tone = 198 + Math.floor((rand() - 0.5) * 32);
      ctx.fillStyle = `rgb(${tone}, ${Math.floor(tone * 0.86)}, ${Math.floor(tone * 0.78)})`;
      ctx.fillRect(x + 1.5, y + 1.5, brickW - 3, brickH - 3);
    }
  }

  // Manhattan cast-stone lintels & recessed double-hung steel windows (no shutters)
  const bays = 2;
  const bayW = size / bays;
  for (let b = 0; b < bays; b++) {
    const bx = b * bayW;
    for (let row = 0; row < 2; row++) {
      const wx = bx + 24;
      const wy = 24 + row * 124;
      const ww = bayW - 48;
      const wh = 80;

      ctx.fillStyle = '#e2d8c8';
      ctx.fillRect(wx - 4, wy - 10, ww + 8, 10);
      ctx.fillStyle = '#1f242c';
      ctx.fillRect(wx, wy, ww, wh);
      ctx.fillStyle = '#475569';
      ctx.fillRect(wx + 5, wy + 5, ww - 10, wh - 10);
      ctx.fillStyle = '#1f242c';
      ctx.fillRect(wx + 4, wy + wh * 0.5 - 2, ww - 8, 4);
      ctx.fillRect(wx + ww * 0.5 - 2, wy + 4, 4, wh - 8);
      ctx.fillStyle = '#d6cbb8';
      ctx.fillRect(wx - 4, wy + wh, ww + 8, 8);
    }
  }

  return canvas;
}

function buildNySteamGrateCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);

  // Deep gunmetal pit background
  ctx.fillStyle = '#0c0f14';
  ctx.fillRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;

  // Radial steampunk turbine fan blades
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    const bladeGrad = ctx.createLinearGradient(0, -14, 0, 14);
    bladeGrad.addColorStop(0, '#e2e8f0');
    bladeGrad.addColorStop(0.5, '#64748b');
    bladeGrad.addColorStop(1, '#1e293b');
    ctx.fillStyle = bladeGrad;
    ctx.fillRect(22, -10, 86, 18);
    ctx.restore();
  }

  // Concentric brushed-chrome turbine rings
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, 106, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 72, 0, Math.PI * 2);
  ctx.stroke();

  // Center riveted chrome turbine hub
  ctx.fillStyle = '#94a3b8';
  ctx.beginPath();
  ctx.arc(cx, cy, 32, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Outer gunmetal plate border with chrome corner rivets
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, size - 14, size - 14);
  ctx.fillStyle = '#f1f5f9';
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(ang) * 106, cy + Math.sin(ang) * 106, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  return canvas;
}

function buildNySkybridgeDeckCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);

  // Riveted black-iron steel catwalk deck
  ctx.fillStyle = '#141820';
  ctx.fillRect(0, 0, size, size);

  // Subtle steel diamond-plate cross-ribs
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.14)';
  ctx.lineWidth = 2;
  for (let y = 0; y < size; y += 32) {
    for (let x = 0; x < size; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x + 8, y + 16);
      ctx.lineTo(x + 16, y + 8);
      ctx.lineTo(x + 24, y + 16);
      ctx.lineTo(x + 16, y + 24);
      ctx.closePath();
      ctx.stroke();
    }
  }

  // Brushed silver Art Deco border rails & rivets
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, size, 14);
  ctx.fillRect(0, size - 14, size, 14);
  ctx.fillStyle = '#ffffff';
  for (let x = 16; x < size; x += 32) {
    ctx.fillRect(x - 2, 5, 4, 4);
    ctx.fillRect(x - 2, size - 9, 4, 4);
  }

  return canvas;
}

function buildNyDecoAwningCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);

  const stripes = 6;
  const stripeW = size / stripes;
  for (let i = 0; i < stripes; i++) {
    const x = i * stripeW;
    ctx.fillStyle = i % 2 === 0 ? '#11151d' : '#f1f5f9';
    ctx.fillRect(x, 0, stripeW, size);

    const ribGrad = ctx.createLinearGradient(x, 0, x + stripeW, 0);
    ribGrad.addColorStop(0, 'rgba(0, 0, 0, 0.18)');
    ribGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.1)');
    ribGrad.addColorStop(1, 'rgba(0, 0, 0, 0.18)');
    ctx.fillStyle = ribGrad;
    ctx.fillRect(x, 0, stripeW, size);
  }

  // Silver Art Deco chevron valance trim
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, size - 32, size, 8);
  ctx.fillStyle = '#11151d';
  ctx.fillRect(0, size - 24, size, 24);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  for (let x = 0; x < size; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, size - 6);
    ctx.lineTo(x + 16, size - 20);
    ctx.lineTo(x + 32, size - 6);
    ctx.stroke();
  }

  return canvas;
}

export function createAlleyTextures(
  maxAnisotropy = 4,
  lowPower = false
): AlleyTextureSet {
  if (typeof document === 'undefined') {
    return {
      cobblestone: null,
      cobblestoneVista: null,
      wallSandstone: null,
      wallSandstoneNarrow: null,
      wallSandstonePerimeter: null,
      wallSandstoneTall: null,
      wallTerracotta: null,
      wallTerracottaNarrow: null,
      wallTerracottaTall: null,
      wallOchre: null,
      wallOchreTall: null,
      wallCream: null,
      wallCreamTall: null,
      roofTile: null,
      archTravertine: null,
      awningTerracotta: null,
      awningOlive: null,
      awningGelato: null,
      woodCrate: null,
      shutterOlive: null,
      copperMirror: null,
      bankBoard: null,
      bankBoardMarked: null,
      signCorked: null,
      signTrattoria: null,
      bistroBoard: null,
      sidewalkStone: null,
      masegniStone: null,
      istrianTrim: null,
      herringboneBrick: null,
      venetianPlaster: null,
      venetianTerracotta: null,
      canalEmeraldWater: null,
      muranoGlass: null,
      haussmannLimestone: null,
      haussmannRoseSand: null,
      haussmannArcade: null,
      parisLimestoneTrim: null,
      parisPlazaLimestone: null,
      zincMansard: null,
      parisBistroAwningRed: null,
      parisBistroAwningGreen: null,
      smoothRampStep: null,
      parisCobblestone: null,
      marbleCheckerboard: null,
      venetianRose: null,
      venetianCream: null,
      venetianOchre: null,
      piazzaInlay: null,
      canalBed: null,
      nyRooftopBasalt: null,
      nyDecoParapet: null,
      nyDecoFacade: null,
      nyLimestoneFacade: null,
      nyBrickFacade: null,
      nySteamGrate: null,
      nySkybridgeDeck: null,
      nyDecoAwning: null,
      stuccoBump: null,
      stoneBump: null,
      roofBump: null,
      woodBump: null,
      dispose: () => {},
    };
  }

  const tracked: THREE.CanvasTexture[] = [];
  const make = (canvas: HTMLCanvasElement, rx: number, ry: number): THREE.CanvasTexture => {
    const tex = configureTexture(new THREE.CanvasTexture(canvas), rx, ry, maxAnisotropy);
    tracked.push(tex);
    return tex;
  };
  const makeWebP = (canvas: HTMLCanvasElement, rx: number, ry: number): THREE.CanvasTexture => {
    return make(canvas, rx, ry);
  };
  const makeBump = (canvas: HTMLCanvasElement, rx: number, ry: number): THREE.CanvasTexture => {
    const tex = configureTexture(
      new THREE.CanvasTexture(canvas),
      rx,
      ry,
      maxAnisotropy,
      THREE.NoColorSpace
    );
    tracked.push(tex);
    return tex;
  };

  const cobblestone = make(buildCobblestoneCanvas(), 36, 36);
  const cobblestoneVista = cloneWithRepeat(cobblestone, 3, 12, maxAnisotropy, tracked);
  const wallSandstone = make(
    buildStuccoWallCanvas('#cfa874', '#be9560', '#dcb988', '#e6d5b8', 2131),
    2,
    1.2
  );
  const wallSandstoneNarrow = cloneWithRepeat(wallSandstone, 1, 1.2, maxAnisotropy, tracked);
  const wallSandstonePerimeter = cloneWithRepeat(wallSandstone, 8, 1.2, maxAnisotropy, tracked);
  const wallSandstoneTall = cloneWithRepeat(wallSandstone, 2, 1, maxAnisotropy, tracked);

  const wallTerracotta = make(
    buildStuccoWallCanvas('#c26a4a', '#b15c3d', '#cf7858', '#e6d5b8', 5179),
    2,
    1.2
  );
  const wallTerracottaNarrow = cloneWithRepeat(wallTerracotta, 1, 1.2, maxAnisotropy, tracked);
  const wallTerracottaTall = cloneWithRepeat(wallTerracotta, 2, 1, maxAnisotropy, tracked);

  const wallOchre = make(
    buildStuccoWallCanvas('#d89c4a', '#c68838', '#e5ad5d', '#e6d5b8', 3317),
    2,
    1.2
  );
  const wallOchreTall = cloneWithRepeat(wallOchre, 2, 1, maxAnisotropy, tracked);

  const wallCream = make(
    buildStuccoWallCanvas('#eadbc2', '#dac8aa', '#f3e7d3', '#cbb799', 7411),
    2,
    1.2
  );
  const wallCreamTall = cloneWithRepeat(wallCream, 2, 1, maxAnisotropy, tracked);

  const roofTile = makeWebP(buildRoofTileCanvas(), 3, 2);
  const archTravertine = make(buildArchTravertineCanvas(), 1, 3);
  const awningTerracotta = make(buildAwningCanvas('#c26a4a'), 3, 1);
  const awningOlive = make(buildAwningCanvas('#3d5a45'), 3, 1);
  const awningGelato = make(buildAwningCanvas('#2a9d8f'), 3, 1);
  const woodCrate = make(buildWoodCrateCanvas(), 1, 1);
  const shutterOlive = make(buildShutterOliveCanvas(), 1, 1);
  const copperMirror = make(buildCopperMirrorCanvas(), 1, 1);
  const bankBoard = make(buildBankBoardCanvas(false), 1, 1);
  const bankBoardMarked = make(buildBankBoardCanvas(true), 1, 1);
  const signCorked = make(buildCorkedSignCanvas(), 1, 1);
  const signTrattoria = make(buildTrattoriaSignCanvas(), 1, 1);
  const bistroBoard = make(buildBistroBoardCanvas(), 1, 1);
  const sidewalkStone = make(buildSidewalkStoneCanvas(), 4, 2);

  // 512x512 Venetian & European world textures with async .webp GPU upgrade
  const masegniStone = makeWebP(buildMasegniStoneCanvas(), 24, 24);
  const istrianTrim = makeWebP(buildIstrianTrimCanvas(), 8, 2);
  const herringboneBrick = makeWebP(buildHerringboneBrickCanvas(), 12, 12);
  const venetianPlaster = makeWebP(
    buildVenetianWallCanvas('#d99c43', '#c68730', '#e5ad5b', 41117),
    2,
    1.2
  );
  const venetianTerracotta = makeWebP(
    buildVenetianWallCanvas('#c45b42', '#ad4b34', '#d46e55', 42229),
    2,
    1.2
  );
  const canalEmeraldWater = makeWebP(buildCanalEmeraldWaterCanvas(), 3, 18);
  const muranoGlass = makeWebP(buildMuranoGlassCanvas(), 1, 1);
  const haussmannLimestone = makeWebP(buildHaussmannLimestoneCanvas(), 2, 1.4);
  const haussmannRoseSand = makeWebP(buildHaussmannRoseSandCanvas(), 2, 1.4);
  const haussmannArcade = makeWebP(buildHaussmannArcadeCanvas(), 2, 1.4);
  const parisLimestoneTrim = makeWebP(buildParisLimestoneTrimCanvas(), 2, 2);
  const parisPlazaLimestone = makeWebP(buildParisPlazaLimestoneCanvas(), 14, 14);
  const zincMansard = makeWebP(buildZincMansardCanvas(), 3, 2);
  const parisBistroAwningRed = make(buildParisBistroAwningCanvas('#8f1d2c', 'CAFÉ • BISTRO'), 2, 1);
  const parisBistroAwningGreen = make(buildParisBistroAwningCanvas('#1c4a35', 'BRASSERIE'), 2, 1);
  const smoothRampStep = make(buildSmoothRampStepCanvas(), 1, 2);
  const parisCobblestone = makeWebP(buildParisCobblestoneCanvas(), 28, 28);
  const marbleCheckerboard = makeWebP(buildMarbleCheckerboardCanvas(), 14, 14);

  // 3A Venice Map Redesign diffuse + linear bump maps
  const venetianRose = makeWebP(
    buildVenetianWallCanvas('#d48672', '#bf715e', '#e29a87', 43313, {
      brickPatches: 3,
      hairlinePatina: true,
    }),
    2,
    1.2
  );
  const venetianCream = makeWebP(
    buildVenetianWallCanvas('#ede0c8', '#dccbb0', '#f6ecda', 44417, {
      brickPatches: 0,
      hairlinePatina: true,
      dadoBase: '#e4d8c2',
    }),
    2,
    1.2
  );
  const venetianOchre = makeWebP(
    buildVenetianWallCanvas('#dfaa4b', '#c89236', '#ecc068', 45523, {
      brickPatches: 4,
      hairlinePatina: true,
    }),
    2,
    1.2
  );
  const piazzaInlay = makeWebP(buildPiazzaInlayCanvas(), 16, 16);
  const canalBed = makeWebP(buildCanalBedCanvas(), 4, 18);
  const nyRooftopBasalt = makeWebP(buildNyRooftopBasaltCanvas(), 14, 14);
  const nyDecoParapet = makeWebP(buildNyDecoParapetCanvas(), 6, 1);
  const nyDecoFacade = makeWebP(buildNyDecoFacadeCanvas(), 2, 1.4);
  const nyLimestoneFacade = make(buildNyLimestoneFacadeCanvas(), 2, 1.4);
  const nyBrickFacade = make(buildNyBrickFacadeCanvas(), 2, 1.4);
  const nySteamGrate = makeWebP(buildNySteamGrateCanvas(), 1, 1);
  const nySkybridgeDeck = makeWebP(buildNySkybridgeDeckCanvas(), 3, 2);
  const nyDecoAwning = make(buildNyDecoAwningCanvas(), 2, 1);

  const stuccoBump = lowPower ? null : makeBump(buildStuccoBumpCanvas(), 2, 1.2);
  const stoneBump = lowPower ? null : makeBump(buildStoneBumpCanvas(), 24, 24);
  const roofBump = lowPower ? null : makeBump(buildRoofBumpCanvas(), 3, 2);
  const woodBump = lowPower ? null : makeBump(buildWoodBumpCanvas(), 1, 1);

  return {
    cobblestone,
    cobblestoneVista,
    wallSandstone,
    wallSandstoneNarrow,
    wallSandstonePerimeter,
    wallSandstoneTall,
    wallTerracotta,
    wallTerracottaNarrow,
    wallTerracottaTall,
    wallOchre,
    wallOchreTall,
    wallCream,
    wallCreamTall,
    roofTile,
    archTravertine,
    awningTerracotta,
    awningOlive,
    awningGelato,
    woodCrate,
    shutterOlive,
    copperMirror,
    bankBoard,
    bankBoardMarked,
    signCorked,
    signTrattoria,
    bistroBoard,
    sidewalkStone,
    masegniStone,
    istrianTrim,
    herringboneBrick,
    venetianPlaster,
    venetianTerracotta,
    canalEmeraldWater,
    muranoGlass,
    haussmannLimestone,
    haussmannRoseSand,
    haussmannArcade,
    parisLimestoneTrim,
    parisPlazaLimestone,
    zincMansard,
    parisBistroAwningRed,
    parisBistroAwningGreen,
    smoothRampStep,
    parisCobblestone,
    marbleCheckerboard,
    venetianRose,
    venetianCream,
    venetianOchre,
    piazzaInlay,
    canalBed,
    nyRooftopBasalt,
    nyDecoParapet,
    nyDecoFacade,
    nyLimestoneFacade,
    nyBrickFacade,
    nySteamGrate,
    nySkybridgeDeck,
    nyDecoAwning,
    stuccoBump,
    stoneBump,
    roofBump,
    woodBump,
    dispose: () => {
      for (const tex of tracked) {
        if (typeof ImageBitmap !== 'undefined' && tex.image instanceof ImageBitmap) {
          tex.image.close();
        }
        tex.dispose();
      }
      tracked.length = 0;
    },
  };
}
