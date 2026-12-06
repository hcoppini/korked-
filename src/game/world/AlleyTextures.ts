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
  zincMansard: THREE.Texture | THREE.CanvasTexture | null;
  marbleCheckerboard: THREE.Texture | THREE.CanvasTexture | null;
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
  maxAnisotropy: number
): THREE.CanvasTexture {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = Math.min(Math.max(1, maxAnisotropy), 4);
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

  // Dark warm mortar base for crisp contrast under pigeons and golden corks
  ctx.fillStyle = '#4e433a';
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;
  const gap = 3;
  const tones = ['#7b6c5e', '#867768', '#706255', '#685a4e', '#7f7062'];

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 1 ? colW * 0.5 : 0;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset + gap * 0.5;
      const y = r * rowH + gap * 0.5;
      const w = colW - gap;
      const h = rowH - gap;

      const tone = tones[Math.floor(rand() * tones.length)] ?? '#7b6c5e';
      ctx.fillStyle = tone;
      ctx.fillRect(x, y, w, h);

      // Subtle bevel highlight & lower shadow
      ctx.fillStyle = 'rgba(255, 240, 215, 0.14)';
      ctx.fillRect(x + 1, y + 1, w - 2, 3);
      ctx.fillStyle = 'rgba(28, 20, 14, 0.22)';
      ctx.fillRect(x + 1, y + h - 3, w - 2, 2);

      // Fine mineral speckle
      for (let s = 0; s < 4; s++) {
        const sx = x + 3 + rand() * (w - 6);
        const sy = y + 3 + rand() * (h - 6);
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 244, 224, 0.08)' : 'rgba(36, 28, 22, 0.12)';
        ctx.fillRect(sx, sy, 2, 2);
      }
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
  ctx.fillStyle = 'rgba(40, 26, 16, 0.16)';
  ctx.fillRect(0, 10, size, 3);

  // Plaster trowel texture speckles
  for (let i = 0; i < 420; i++) {
    const px = rand() * size;
    const py = 14 + rand() * (dadoTop - 20);
    const pw = 3 + rand() * 9;
    const ph = 2 + rand() * 4;
    ctx.fillStyle = rand() > 0.5 ? upperDark : upperLight;
    ctx.globalAlpha = 0.22;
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
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);

  const stripes = 4;
  const stripeW = size / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? stripeColor : '#f5ebd6';
    ctx.fillRect(i * stripeW, 0, stripeW, size);
  }

  // Subtle fabric weave lines
  ctx.fillStyle = 'rgba(30, 22, 16, 0.08)';
  for (let y = 0; y < size; y += 8) {
    ctx.fillRect(0, y, size, 1);
  }

  // Scalloped bottom hem band
  ctx.fillStyle = 'rgba(24, 18, 14, 0.24)';
  ctx.fillRect(0, size - 14, size, 4);
  for (let x = 0; x < size; x += 16) {
    ctx.fillStyle = (Math.floor(x / stripeW) % 2 === 0) ? stripeColor : '#f5ebd6';
    ctx.fillRect(x + 2, size - 10, 12, 10);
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
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(67891);

  ctx.fillStyle = '#7d3421';
  ctx.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 4;
  const colW = size / cols;
  const rowH = size / rows;
  const tones = ['#a64932', '#b5543b', '#963f2a', '#bf6045'];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * colW;
      const y = r * rowH;
      ctx.fillStyle = tones[Math.floor(rand() * tones.length)] ?? '#a64932';
      ctx.fillRect(x + 1, y + 1, colW - 2, rowH - 3);
      ctx.fillStyle = 'rgba(255, 224, 185, 0.16)';
      ctx.fillRect(x + 2, y + 2, 3, rowH - 5);
      ctx.fillStyle = 'rgba(38, 14, 8, 0.30)';
      ctx.fillRect(x + 1, y + rowH - 3, colW - 2, 2);
    }
  }

  return canvas;
}

function buildCopperMirrorCanvas(): HTMLCanvasElement {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);

  // Outer burnished bronze/copper bezel
  ctx.fillStyle = '#5c3018';
  ctx.fillRect(0, 0, size, size);

  // Inner polished copper mirror surface with diagonal specular sheen
  const pad = 10;
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#f3b784');
  grad.addColorStop(0.35, '#d6824b');
  grad.addColorStop(0.55, '#f7cda3');
  grad.addColorStop(0.85, '#b86230');
  grad.addColorStop(1, '#dc8d56');
  ctx.fillStyle = grad;
  ctx.fillRect(pad, pad, size - pad * 2, size - pad * 2);

  // Crisp angled reflection highlight bands
  ctx.save();
  ctx.beginPath();
  ctx.rect(pad, pad, size - pad * 2, size - pad * 2);
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 248, 231, 0.34)';
  ctx.beginPath();
  ctx.moveTo(16, size);
  ctx.lineTo(44, size);
  ctx.lineTo(size, 28);
  ctx.lineTo(size, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 248, 231, 0.2)';
  ctx.beginPath();
  ctx.moveTo(54, size);
  ctx.lineTo(66, size);
  ctx.lineTo(size, 50);
  ctx.lineTo(size, 38);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Subtle geometric center diamond + inner border
  ctx.strokeStyle = '#7c4221';
  ctx.lineWidth = 3;
  ctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);

  ctx.strokeStyle = 'rgba(255, 244, 214, 0.72)';
  ctx.lineWidth = 2;
  const cx = size * 0.5;
  const cy = size * 0.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 18);
  ctx.lineTo(cx + 18, cy);
  ctx.lineTo(cx, cy + 18);
  ctx.lineTo(cx - 18, cy);
  ctx.closePath();
  ctx.stroke();

  // Corner brass rivets
  ctx.fillStyle = '#fbbf24';
  for (const rx of [5, size - 8]) {
    for (const ry of [5, size - 8]) {
      ctx.fillRect(rx, ry, 3, 3);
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
  canvas: HTMLCanvasElement,
  targetTexture: THREE.Texture,
  isDisposed?: () => boolean
): void {
  if (typeof canvas.toBlob !== 'function' || typeof createImageBitmap !== 'function') {
    return;
  }

  try {
    canvas.toBlob(
      (blob) => {
        if (!blob || isDisposed?.()) {
          return;
        }
        void createImageBitmap(blob)
          .then((bitmap) => {
            if (isDisposed?.()) {
              bitmap.close();
              return;
            }
            targetTexture.image = bitmap;
            targetTexture.needsUpdate = true;
          })
          .catch(() => {
            // Silently fall back to synchronous CanvasTexture bitmap
          });
      },
      'image/webp',
      0.86
    );
  } catch {
    // Silently no-op when WebP encoding is unavailable
  }
}

function buildMasegniStoneCanvas(): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(81041);

  // Dark basalt/trachyte mortar seams
  ctx.fillStyle = '#25292e';
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;
  const gap = 5;
  const tones = ['#454b52', '#3d4349', '#4f565e', '#383d43', '#495058'];

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 1 ? colW * 0.5 : 0;
    for (let c = -1; c <= cols; c++) {
      const jitterW = (rand() - 0.5) * 6;
      const x = c * colW + offset + gap * 0.5;
      const y = r * rowH + gap * 0.5;
      const w = colW - gap + jitterW;
      const h = rowH - gap;

      ctx.fillStyle = tones[Math.floor(rand() * tones.length)] ?? '#454b52';
      ctx.fillRect(x, y, w, h);

      // Chiseled top bevel & dark bottom lip
      ctx.fillStyle = 'rgba(210, 220, 232, 0.14)';
      ctx.fillRect(x + 2, y + 2, w - 4, 4);
      ctx.fillStyle = 'rgba(12, 15, 18, 0.34)';
      ctx.fillRect(x + 2, y + h - 5, w - 4, 4);

      // Subtle mineral flecks & trachyte grain
      for (let s = 0; s < 14; s++) {
        const sx = x + 4 + rand() * Math.max(4, w - 10);
        const sy = y + 4 + rand() * Math.max(4, h - 10);
        ctx.fillStyle = rand() > 0.55 ? 'rgba(225, 232, 240, 0.09)' : 'rgba(18, 22, 26, 0.18)';
        ctx.fillRect(sx, sy, 2 + rand() * 4, 2);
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
  const stones = ['#f4f0e8', '#ece7dc', '#f7f5ef', '#e6e0d4'];

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 1 ? colW * 0.5 : 0;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset + gap * 0.5;
      const y = r * rowH + gap * 0.5;
      const w = colW - gap;
      const h = rowH - gap;

      ctx.fillStyle = stones[Math.floor(rand() * stones.length)] ?? '#f4f0e8';
      ctx.fillRect(x, y, w, h);

      // Crisp dressed-stone edge highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
      ctx.fillRect(x + 2, y + 2, w - 4, 4);
      ctx.fillStyle = 'rgba(130, 120, 102, 0.22)';
      ctx.fillRect(x + 2, y + h - 4, w - 4, 3);

      // Fine limestone salt & fossil speckles
      for (let s = 0; s < 18; s++) {
        const sx = x + 6 + rand() * (w - 14);
        const sy = y + 6 + rand() * (h - 14);
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 255, 255, 0.24)' : 'rgba(148, 138, 120, 0.12)';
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

  // Warm sandy lime mortar bed
  ctx.fillStyle = '#c8b498';
  ctx.fillRect(0, 0, size, size);

  const unit = 32;
  const brickLen = unit * 2 - 4;
  const brickWid = unit - 4;
  const tones = ['#b5553b', '#a34831', '#c46447', '#943e29', '#b85c42'];

  for (let gy = 0; gy < size / unit; gy++) {
    for (let gx = 0; gx < size / unit; gx++) {
      const horizontal = (gx + gy) % 2 === 0;
      const bx = gx * unit + 2;
      const by = gy * unit + 2;

      ctx.fillStyle = tones[Math.floor(rand() * tones.length)] ?? '#b5553b';
      if (horizontal) {
        ctx.fillRect(bx, by, brickLen, brickWid);
        ctx.fillStyle = 'rgba(255, 224, 192, 0.16)';
        ctx.fillRect(bx + 1, by + 1, brickLen - 2, 3);
        ctx.fillStyle = 'rgba(54, 18, 10, 0.22)';
        ctx.fillRect(bx + 1, by + brickWid - 3, brickLen - 2, 2);
      } else {
        ctx.fillRect(bx, by, brickWid, brickLen);
        ctx.fillStyle = 'rgba(255, 224, 192, 0.16)';
        ctx.fillRect(bx + 1, by + 1, brickWid - 2, 3);
        ctx.fillStyle = 'rgba(54, 18, 10, 0.22)';
        ctx.fillRect(bx + 1, by + brickLen - 3, brickWid - 2, 2);
      }
    }
  }

  // Subtle foot-worn dust patina across tiles
  for (let i = 0; i < 450; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(244, 228, 198, 0.08)' : 'rgba(62, 32, 18, 0.08)';
    ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 5, 2 + rand() * 4);
  }

  return canvas;
}

function buildVenetianWallCanvas(
  stuccoBase: string,
  stuccoDark: string,
  stuccoLight: string,
  seed: number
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
  ctx.fillStyle = 'rgba(64, 46, 28, 0.18)';
  ctx.fillRect(0, 18, size, 5);

  // Troweled lime plaster variation
  for (let i = 0; i < 900; i++) {
    const px = rand() * size;
    const py = 24 + rand() * (dadoTop - 34);
    ctx.fillStyle = rand() > 0.5 ? stuccoDark : stuccoLight;
    ctx.globalAlpha = 0.22;
    ctx.fillRect(px, py, 6 + rand() * 18, 3 + rand() * 8);
  }
  ctx.globalAlpha = 1.0;

  // Peeling plaster patches revealing weathered Venetian red brickwork underneath
  const brickPatches = 5;
  for (let p = 0; p < brickPatches; p++) {
    const cx = 48 + rand() * (size - 120);
    const cy = 60 + rand() * (dadoTop - 130);
    const pw = 42 + rand() * 56;
    const ph = 28 + rand() * 38;

    ctx.fillStyle = '#c8b89e';
    ctx.fillRect(cx - 3, cy - 3, pw + 6, ph + 6);
    ctx.fillStyle = '#8b3e2b';
    ctx.fillRect(cx, cy, pw, ph);

    const bRows = 4;
    const bH = ph / bRows;
    for (let br = 0; br < bRows; br++) {
      const y = cy + br * bH;
      ctx.fillStyle = 'rgba(224, 206, 178, 0.45)';
      ctx.fillRect(cx, y + bH - 2, pw, 2);
      const step = 18;
      const off = br % 2 === 1 ? 9 : 0;
      for (let bx = cx + off; bx < cx + pw - 2; bx += step) {
        ctx.fillRect(bx, y, 2, bH);
      }
    }
  }

  // Istrian limestone mid-belt & salt-weathered base dado
  ctx.fillStyle = '#ddd6c7';
  ctx.fillRect(0, dadoTop - 12, size, 12);
  ctx.fillStyle = '#9c9281';
  ctx.fillRect(0, dadoTop, size, 4);

  ctx.fillStyle = '#eae4d7';
  ctx.fillRect(0, dadoTop + 4, size, size - (dadoTop + 4));
  ctx.fillStyle = '#cbc2b1';
  for (let x = 0; x < size; x += 128) {
    ctx.fillRect(x, dadoTop + 4, 3, size - (dadoTop + 4));
  }
  // Subtle canal waterline moss tint at very bottom
  const mossGrad = ctx.createLinearGradient(0, size - 26, 0, size);
  mossGrad.addColorStop(0, 'rgba(42, 82, 64, 0)');
  mossGrad.addColorStop(1, 'rgba(34, 72, 54, 0.34)');
  ctx.fillStyle = mossGrad;
  ctx.fillRect(0, size - 26, size, 26);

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

  ctx.fillStyle = '#e6dac3';
  ctx.fillRect(0, 0, size, size);

  // Crisp Parisian Lutetian ashlar courses with recessed horizontal channels
  const courses = 8;
  const courseH = size / courses;
  const tones = ['#ebe0cb', '#e2d5bd', '#eee4d1', '#dcd0b8'];

  for (let r = 0; r < courses; r++) {
    const y = r * courseH;
    const cols = 4;
    const colW = size / cols;
    const offset = r % 2 === 1 ? colW * 0.5 : 0;

    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      ctx.fillStyle = tones[Math.floor(rand() * tones.length)] ?? '#ebe0cb';
      ctx.fillRect(x + 2, y + 3, colW - 4, courseH - 6);

      ctx.fillStyle = 'rgba(255, 252, 245, 0.35)';
      ctx.fillRect(x + 2, y + 3, colW - 4, 3);
      ctx.fillStyle = 'rgba(138, 122, 98, 0.28)';
      ctx.fillRect(x, y + courseH - 3, colW, 3);
      ctx.fillRect(x, y, 2, courseH);
    }
  }

  // Carved classical cornice band along top
  ctx.fillStyle = '#d3c4aa';
  ctx.fillRect(0, 0, size, 14);
  ctx.fillStyle = '#b9a789';
  ctx.fillRect(0, 14, size, 4);

  return canvas;
}

function buildZincMansardCanvas(): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createRng(88421);

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#5a6672');
  grad.addColorStop(0.5, '#4b5661');
  grad.addColorStop(1, '#3f4953');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Vertical standing-seam zinc ribs
  const seamStep = 64;
  for (let x = 0; x < size; x += seamStep) {
    ctx.fillStyle = '#333b44';
    ctx.fillRect(x, 0, 4, size);
    ctx.fillStyle = '#73818f';
    ctx.fillRect(x + 4, 0, 4, size);
    ctx.fillStyle = 'rgba(220, 230, 240, 0.14)';
    ctx.fillRect(x + 8, 0, 6, size);
  }

  // Subtle slate patina streaks
  for (let i = 0; i < 240; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(200, 214, 228, 0.06)' : 'rgba(20, 26, 32, 0.1)';
    ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 3, 18 + rand() * 44);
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

export function createAlleyTextures(maxAnisotropy = 4): AlleyTextureSet {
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
      zincMansard: null,
      marbleCheckerboard: null,
      dispose: () => {},
    };
  }

  let disposed = false;
  const tracked: THREE.CanvasTexture[] = [];
  const make = (canvas: HTMLCanvasElement, rx: number, ry: number): THREE.CanvasTexture => {
    const tex = configureTexture(new THREE.CanvasTexture(canvas), rx, ry, maxAnisotropy);
    tracked.push(tex);
    return tex;
  };
  const makeWebP = (canvas: HTMLCanvasElement, rx: number, ry: number): THREE.CanvasTexture => {
    const tex = make(canvas, rx, ry);
    upgradeCanvasToWebP(canvas, tex, () => disposed);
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

  const roofTile = make(buildRoofTileCanvas(), 3, 2);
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
  const zincMansard = makeWebP(buildZincMansardCanvas(), 3, 2);
  const marbleCheckerboard = makeWebP(buildMarbleCheckerboardCanvas(), 14, 14);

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
    zincMansard,
    marbleCheckerboard,
    dispose: () => {
      disposed = true;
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
