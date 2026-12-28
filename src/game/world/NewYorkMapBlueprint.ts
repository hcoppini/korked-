import * as THREE from 'three';
import type {
  GridTileCode,
  WorldGridBlueprint,
  WorldPropPlacement,
} from '../types/WorldTypes.js';

export const NEW_YORK_GRID_SIZE = 23;
export const NEW_YORK_TILE_SIZE = 3.65;
export const NEW_YORK_HALF_SIZE = (NEW_YORK_GRID_SIZE * NEW_YORK_TILE_SIZE) / 2; // 41.975m (~84m x 84m)

export function gridToWorldX(gx: number): number {
  return (gx - 11) * NEW_YORK_TILE_SIZE;
}

export function gridToWorldZ(gz: number): number {
  return (gz - 11) * NEW_YORK_TILE_SIZE;
}

const D: GridTileCode = 'ABYSS_DROP';
const C: GridTileCode = 'CAMPO_FLOOR';
const S: GridTileCode = 'SKYBRIDGE';
const V: GridTileCode = 'STEAM_VENT';
const H: GridTileCode = 'HVAC_UNIT';
const T: GridTileCode = 'WATER_TOWER';
const P: GridTileCode = 'HELIPAD';
const W: GridTileCode = 'MANSARD_WALL';
const A: GridTileCode = 'ARCADE_WALL';
const M: GridTileCode = 'MARKET_AWNING';
const K: GridTileCode = 'CREPE_CART';
const L: GridTileCode = 'ALTAR_DAIS';

/**
 * 23x23 Midtown New York Rooftop Skyline Arena (~84m x 84m)
 * Rows: gz = 0..22 (North to South), Cols: gx = 0..22 (West to East)
 * Center tile (11, 11) maps to world (0, 0).
 *
 * - Split across 4 distinct skyscraper rooftops separated by 3-tile (10.95m) deep street canyons:
 *   1. NW Water-Tower Roof (gx 1..9, gz 1..9)
 *   2. NE Billboard Roof (gx 13..21, gz 1..9)
 *   3. SW Bodega & HVAC Roof (gx 1..9, gz 13..21)
 *   4. SE Helipad & Penthouse Roof (gx 13..21, gz 13..21)
 * - Connected by 4 wide 2-tile (7.3m) riveted black-iron Art Deco skybridges (SKYBRIDGE).
 * - 8 directional edge Steampunk Steam Vents (STEAM_VENT / metro_updraft) launching players across gaps.
 * - 8 angled Black-and-Chrome Art Deco Marquee Guild Mirrors (GRAND CENTRAL, METROPOLIS, SKYWAY 1939, CORKED).
 */
const NEW_YORK_TILES: readonly (readonly GridTileCode[])[] = [
  // gx:  0   1   2   3   4   5   6   7   8   9  10  11  12  13  14  15  16  17  18  19  20  21  22
  /* 0 */ [D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D],
  /* 1 */ [D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  D,  D,  D,  C,  C,  C,  C,  C,  C,  C,  W,  W,  D],
  /* 2 */ [D,  C,  C,  C,  C,  C,  H,  C,  C,  C,  D,  D,  D,  C,  C,  A,  C,  C,  C,  C,  W,  C,  D],
  /* 3 */ [D,  C,  C,  T,  C,  C,  C,  C,  C,  C,  D,  D,  D,  C,  C,  C,  C,  H,  C,  C,  C,  C,  D],
  /* 4 */ [D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  S,  S,  S,  C,  C,  C,  C,  C,  C,  C,  C,  C,  D],
  /* 5 */ [D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  S,  S,  S,  C,  C,  C,  H,  C,  C,  A,  C,  C,  D],
  /* 6 */ [D,  C,  H,  C,  C,  C,  H,  C,  C,  C,  D,  D,  D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  D],
  /* 7 */ [D,  C,  C,  C,  C,  C,  C,  C,  C,  V,  D,  D,  D,  V,  C,  C,  M,  C,  C,  C,  C,  C,  D],
  /* 8 */ [D,  C,  M,  C,  C,  C,  C,  C,  C,  C,  D,  D,  D,  C,  C,  C,  C,  C,  C,  M,  C,  C,  D],
  /* 9 */ [D,  C,  C,  C,  C,  C,  C,  V,  C,  C,  D,  D,  D,  C,  C,  V,  C,  C,  C,  C,  C,  C,  D],
  /*10 */ [D,  D,  D,  D,  S,  S,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  S,  S,  D,  D,  D,  D],
  /*11 */ [D,  D,  D,  D,  S,  S,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  S,  S,  D,  D,  D,  D],
  /*12 */ [D,  D,  D,  D,  S,  S,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  S,  S,  D,  D,  D,  D],
  /*13 */ [D,  C,  C,  C,  C,  C,  C,  V,  C,  C,  D,  D,  D,  C,  C,  V,  C,  C,  C,  C,  C,  C,  D],
  /*14 */ [D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  D,  D,  D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  D],
  /*15 */ [D,  C,  C,  H,  C,  C,  M,  C,  C,  V,  D,  D,  D,  V,  C,  H,  C,  C,  C,  C,  C,  C,  D],
  /*16 */ [D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  D,  D,  D,  C,  C,  C,  P,  P,  P,  C,  C,  C,  D],
  /*17 */ [D,  C,  C,  C,  K,  C,  C,  C,  C,  C,  S,  S,  S,  C,  C,  C,  P,  P,  P,  C,  C,  C,  D],
  /*18 */ [D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  S,  S,  S,  C,  C,  C,  P,  P,  P,  C,  C,  C,  D],
  /*19 */ [D,  C,  C,  H,  C,  C,  H,  C,  M,  C,  D,  D,  D,  C,  C,  H,  C,  C,  C,  L,  L,  C,  D],
  /*20 */ [D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  D,  D,  D,  C,  C,  C,  C,  C,  C,  L,  L,  C,  D],
  /*21 */ [D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  D,  D,  D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  D],
  /*22 */ [D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D],
];

const NEW_YORK_PROPS: readonly WorldPropPlacement[] = [
  // 8 glowing 45-degree Black-and-Chrome Art Deco Marquee Guild Mirrors mounted on roof corners & catwalk approaches
  { id: 'ny_neon_pizza_nw', kind: 'guild_sign', gx: 8, gz: 3, y: 2.25, yaw: Math.PI * 0.25, label: 'GRAND CENTRAL', neonColor: 0xffffff },
  { id: 'ny_neon_broadway_ne', kind: 'guild_sign', gx: 14, gz: 3, y: 2.25, yaw: -Math.PI * 0.25, label: 'METROPOLIS', neonColor: 0xffffff },
  { id: 'ny_neon_bodega_sw', kind: 'guild_sign', gx: 7, gz: 20, y: 2.25, yaw: -Math.PI * 0.25, label: 'SKYWAY 1939', neonColor: 0xffffff },
  { id: 'ny_neon_corked_se', kind: 'guild_sign', gx: 14, gz: 19, y: 2.25, yaw: Math.PI * 0.25, label: 'CORKED', neonColor: 0xffffff },
  { id: 'ny_neon_catwalk_nw', kind: 'guild_sign', gx: 4, gz: 9, y: 2.25, yaw: Math.PI * 0.25, label: 'METROPOLIS', neonColor: 0xffffff },
  { id: 'ny_neon_catwalk_ne', kind: 'guild_sign', gx: 18, gz: 9, y: 2.25, yaw: -Math.PI * 0.25, label: 'GRAND CENTRAL', neonColor: 0xffffff },
  { id: 'ny_neon_catwalk_sw', kind: 'guild_sign', gx: 4, gz: 13, y: 2.25, yaw: -Math.PI * 0.25, label: 'CORKED', neonColor: 0xffffff },
  { id: 'ny_neon_catwalk_se', kind: 'guild_sign', gx: 18, gz: 13, y: 2.25, yaw: Math.PI * 0.25, label: 'SKYWAY 1939', neonColor: 0xffffff },

  // 4 Midtown Rooftop Bronze Bells (water-tank / fire-alarm gongs)
  { id: 'ny_bell_nw', kind: 'bronze_bell', gx: 2, gz: 4, y: 1.9 },
  { id: 'ny_bell_ne', kind: 'bronze_bell', gx: 20, gz: 4, y: 1.9 },
  { id: 'ny_bell_sw', kind: 'bronze_bell', gx: 2, gz: 18, y: 1.9 },
  { id: 'ny_bell_se', kind: 'bronze_bell', gx: 20, gz: 18, y: 1.9 },

  // 6 Iced Soda & Champagne Kegs (fizz_cooler) across all 4 skyscraper roofs
  { id: 'ny_keg_nw_tower', kind: 'fizz_cooler', gx: 5, gz: 4, y: 0.0 },
  { id: 'ny_keg_nw_edge', kind: 'fizz_cooler', gx: 5, gz: 8, y: 0.0 },
  { id: 'ny_keg_ne_billboard', kind: 'fizz_cooler', gx: 16, gz: 4, y: 0.0 },
  { id: 'ny_keg_sw_bodega', kind: 'fizz_cooler', gx: 6, gz: 17, y: 0.0 },
  { id: 'ny_keg_se_penthouse', kind: 'fizz_cooler', gx: 19, gz: 15, y: 0.0 },
  { id: 'ny_keg_se_canyon', kind: 'fizz_cooler', gx: 14, gz: 17, y: 0.0 },

  // 4 Skybridge Chokepoint & Rooftop Center Chain-Detonation Kegs (~5.16m pairs)
  { id: 'ny_keg_nw_center', kind: 'fizz_cooler', gx: 6, gz: 5, y: 0.0 },
  { id: 'ny_keg_ne_choke', kind: 'fizz_cooler', gx: 15, gz: 5, y: 0.0 },
  { id: 'ny_keg_sw_choke', kind: 'fizz_cooler', gx: 7, gz: 18, y: 0.0 },
  { id: 'ny_keg_se_choke', kind: 'fizz_cooler', gx: 18, gz: 14, y: 0.0 },
];

export const NEW_YORK_MAP_BLUEPRINT: WorldGridBlueprint = {
  id: 'newyork',
  title: 'NEW YORK',
  subtitle: 'MIDTOWN ROOFTOP SKYLINE',
  gridSize: NEW_YORK_GRID_SIZE,
  tileSize: NEW_YORK_TILE_SIZE,
  halfSize: NEW_YORK_HALF_SIZE,
  tiles: NEW_YORK_TILES,
  props: NEW_YORK_PROPS,
  atmosphere: {
    skyColor: 0xc8d8e8,
    fogColor: 0xd9d1c5,
    fogDensity: 0.0076,
    sunColor: 0xfff3de,
    sunIntensity: 2.05,
    hemiSky: 0xeef4fa,
    hemiGround: 0x73695d,
  },
  landmark: {
    name: 'Midtown Manhattan Skyline',
    position: { x: 0, y: 0, z: -84 },
    flyInStart: { x: -24, y: 24, z: 40 },
    flyInLookAt: { x: 4, y: 14, z: -72 },
  },
  templateMetrics: {
    innerCoverRadius: 16.0,
    outerCircuitRadius: 34.0,
    jumpableChannelWidth: 10.95,
  },
};

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

function disableRaycast(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    child.raycast = NOOP_RAYCAST;
  });
}

function createLitWindowTexture(seed: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Warm realistic Midtown Manhattan limestone / sandstone / terracotta facade tones
  const isWarmBrick = seed % 2 === 1;
  ctx.fillStyle = isWarmBrick ? '#c7b49b' : '#d5c7b0';
  ctx.fillRect(0, 0, 128, 256);

  const cols = 8;
  const rows = 20;
  const padX = 5;
  const padY = 4;
  const cellW = 128 / cols;
  const cellH = 256 / rows;

  // Subtle vertical limestone pier mullions & horizontal spandrel bands
  ctx.fillStyle = isWarmBrick ? '#b39e85' : '#c2b39b';
  for (let c = 0; c <= cols; c += 2) {
    ctx.fillRect(c * cellW - 1, 0, 2, 256);
  }
  for (let r = 0; r < rows; r += 4) {
    ctx.fillRect(0, r * cellH, 128, 2);
  }

  let rng = (seed * 1664525 + 1013904223) >>> 0;
  const nextRand = (): number => {
    rng = (rng * 1664525 + 1013904223) >>> 0;
    return rng / 4294967296;
  };

  for (let r = 0; r < rows; r++) {
    const floorLitBias = nextRand();
    for (let c = 0; c < cols; c++) {
      const roll = nextRand();
      if (roll < 0.28 + floorLitBias * 0.22) {
        // Soft sunlit sky-reflecting office glass
        ctx.fillStyle = roll < 0.14 ? '#9bb0c4' : '#7d92a6';
        ctx.fillRect(c * cellW + padX * 0.5, r * cellH + padY * 0.5, cellW - padX, cellH - padY);
      } else {
        // Shaded recessed daytime window glass
        ctx.fillStyle = '#4e5966';
        ctx.fillRect(c * cellW + padX * 0.5, r * cellH + padY * 0.5, cellW - padX, cellH - padY);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSkylineBillboardTexture(text: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Polished obsidian black mirror-glass backdrop
  const bg = ctx.createLinearGradient(0, 0, 512, 256);
  bg.addColorStop(0, '#090b10');
  bg.addColorStop(0.5, '#151923');
  bg.addColorStop(1, '#090b10');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);

  // Diagonal specular mirror sheen
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  ctx.moveTo(64, 256);
  ctx.lineTo(148, 256);
  ctx.lineTo(420, 0);
  ctx.lineTo(336, 0);
  ctx.closePath();
  ctx.fill();

  // Art Deco double chrome & pure-white geometric border
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 488, 232);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  ctx.strokeRect(26, 26, 460, 204);

  // Stepped Art Deco corner brackets
  ctx.fillStyle = '#ffffff';
  for (const [cx, cy, sx, sy] of [
    [20, 20, 1, 1],
    [492, 20, -1, 1],
    [20, 236, 1, -1],
    [492, 236, -1, -1],
  ] as const) {
    ctx.fillRect(cx, cy, sx * 28, sy * 8);
    ctx.fillRect(cx, cy, sx * 8, sy * 28);
  }

  ctx.font = 'bold 50px "Georgia", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = '#ffffff';
  ctx.shadowBlur = 22;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, 256, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildSkylineWaterTower(ironMat: THREE.Material, chromeMat: THREE.Material, whiteGlowMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const legGeo = new THREE.BoxGeometry(0.24, 3.6, 0.24);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, ironMat);
      leg.position.set(sx * 1.15, 1.8, sz * 1.15);
      g.add(leg);
    }
  }
  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.28, 3.2), chromeMat);
  deck.position.y = 3.6;
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 3.2, 12), ironMat);
  tank.position.y = 5.3;
  const bandA = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.22, 12), chromeMat);
  bandA.position.y = 4.4;
  const bandB = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.22, 12), chromeMat);
  bandB.position.y = 6.2;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.65, 1.45, 12), chromeMat);
  roof.position.y = 7.6;
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), whiteGlowMat);
  finial.position.y = 8.45;
  g.add(deck, tank, bandA, bandB, roof, finial);
  return g;
}

function buildChromeMooringMast(
  ironMat: THREE.Material,
  chromeMat: THREE.Material,
  whiteGlowMat: THREE.Material
): THREE.Group {
  const mast = new THREE.Group();

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.8, 3.0, 4.8), ironMat);
  plinth.position.y = 1.5;
  const collarBase = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.5, 1.6, 8), chromeMat);
  collarBase.position.y = 3.8;
  const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 1.55, 22, 10), chromeMat);
  pylon.position.y = 15.6;

  // Riveted horizontal chrome structural rings & docking gallery
  for (const ry of [7.5, 12.5, 17.5, 22.5]) {
    const ringRadius = 1.5 - ((ry - 4) / 22) * 0.9;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(ringRadius, ringRadius, 0.45, 12), ironMat);
    ring.position.y = ry;
    mast.add(ring);
  }

  // Circular mooring docking ring with pure-white navigation lights
  const dockRing = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.2, 8, 20), chromeMat);
  dockRing.rotation.x = Math.PI / 2;
  dockRing.position.y = 22.5;
  mast.add(dockRing);

  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), whiteGlowMat);
    lamp.position.set(Math.cos(ang) * 2.15, 22.5, Math.sin(ang) * 2.15);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.22, 6.5, 1.6), ironMat);
    fin.position.set(Math.cos(ang) * 1.1, 10.5, Math.sin(ang) * 1.1);
    fin.rotation.y = -ang + Math.PI * 0.5;
    mast.add(lamp, fin);
  }

  const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.48, 7.5, 8), chromeMat);
  needle.position.y = 30.2;
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), whiteGlowMat);
  beacon.position.y = 34.2;

  mast.add(plinth, collarBase, pylon, needle, beacon);
  return mast;
}

function buildArtDecoSearchlight(
  ironMat: THREE.Material,
  chromeMat: THREE.Material,
  whiteGlowMat: THREE.Material,
  beamMat: THREE.Material,
  baseTiltX: number,
  baseTiltZ: number,
  phase: number
): THREE.Group {
  const g = new THREE.Group();

  const housing = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.35, 1.6, 12), ironMat);
  housing.position.y = 0.8;
  const bezel = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.22, 0.25, 12), chromeMat);
  bezel.position.y = 1.65;
  g.add(housing, bezel);

  const pivot = new THREE.Group();
  pivot.position.y = 1.6;

  const lens = new THREE.Mesh(new THREE.CircleGeometry(1.05, 12), whiteGlowMat);
  lens.rotation.x = -Math.PI / 2;
  lens.position.y = 0.08;

  // Open-ended cone expanding upward from the projector lens into the foggy sky
  const beamHeight = 96;
  const coneGeo = new THREE.ConeGeometry(10.5, beamHeight, 18, 1, true);
  // Flip cone so apex (radius 0) is at y=0 and wide mouth expands upward to y=+beamHeight
  coneGeo.rotateX(Math.PI);
  coneGeo.translate(0, beamHeight * 0.5, 0);
  const beam = new THREE.Mesh(coneGeo, beamMat);

  pivot.add(lens, beam);
  pivot.onBeforeRender = () => {
    const t = typeof performance !== 'undefined' ? performance.now() * 0.00055 : 0;
    pivot.rotation.x = baseTiltX + Math.sin(t + phase) * 0.22;
    pivot.rotation.z = baseTiltZ + Math.cos(t * 0.83 + phase * 1.4) * 0.26;
  };

  g.add(pivot);
  return g;
}

/**
 * Builds the 1939 Art Deco Steampunk "Bright Future" Manhattan Skyline surrounding the 4 rooftop arenas:
 * - Iconic multi-tiered Empire State Building with chrome ribs, glowing white observatory & pulsing white beacon
 * - Iconic Chrysler Building with its signature 7-tier scalloped stainless-steel sunburst crown & white triangular spire windows
 * - Monochrome Art Deco skyscraper ring, riveted chrome airship mooring masts & sweeping white searchlight cones
 * - Dark obsidian street-canyon floor with crisp white boulevard lights deep below (y = -26)
 *
 * All meshes have raycast disabled so they act as pure atmospheric/architectural framing.
 */
export function createNewYorkLandmarkGroup(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'newyork_landmark_group';

  const ironMat = new THREE.MeshLambertMaterial({ color: 0x5c5750 });
  const charcoalDecoMat = new THREE.MeshLambertMaterial({ color: 0xb5a692 });
  const alabasterStoneMat = new THREE.MeshLambertMaterial({ color: 0xe3d8c6 });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd9d4cc,
    metalness: 0.42,
    roughness: 0.38,
    emissive: 0x3b352d,
    emissiveIntensity: 0.08,
  });
  const pureWhiteGlowMat = new THREE.MeshBasicMaterial({ color: 0xfff5e0 });
  const silverAveMat = new THREE.MeshBasicMaterial({ color: 0xc2b9aa });
  const searchlightBeamMat = new THREE.MeshBasicMaterial({
    color: 0xfff5e0,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beaconHaloMat = new THREE.MeshBasicMaterial({
    color: 0xffe8ba,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const winTexA = createLitWindowTexture(11);
  const winTexB = createLitWindowTexture(29);
  const towerMatA = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: winTexA ?? undefined,
    roughness: 0.76,
    metalness: 0.12,
  });
  const towerMatB = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: winTexB ?? undefined,
    roughness: 0.76,
    metalness: 0.12,
  });

  // 1. Iconic Empire State Building (NW-North Hero Landmark)
  const empire = new THREE.Group();
  empire.name = 'ny_empire_state_spire';
  empire.position.set(-25, -26, -86);

  const empPodium = new THREE.Mesh(new THREE.BoxGeometry(28, 30, 26), charcoalDecoMat);
  empPodium.position.y = 15;
  const empSetback1 = new THREE.Mesh(new THREE.BoxGeometry(22.5, 22, 20), towerMatA);
  empSetback1.position.y = 41;
  const empShaft = new THREE.Mesh(new THREE.BoxGeometry(17.5, 32, 15.5), towerMatA);
  empShaft.position.y = 68;
  const empSetback2 = new THREE.Mesh(new THREE.BoxGeometry(13, 10, 12), alabasterStoneMat);
  empSetback2.position.y = 89;
  const empCrown = new THREE.Mesh(new THREE.BoxGeometry(9.4, 8, 9.4), charcoalDecoMat);
  empCrown.position.y = 98;
  empire.add(empPodium, empSetback1, empShaft, empSetback2, empCrown);

  // Vertical brushed-chrome Art Deco structural ribs along shaft faces & corners
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const cornerRib = new THREE.Mesh(new THREE.BoxGeometry(0.85, 56, 0.85), chromeMat);
      cornerRib.position.set(sx * 8.85, 58, sz * 7.85);
      empire.add(cornerRib);
    }
    const sideRib = new THREE.Mesh(new THREE.BoxGeometry(0.75, 54, 1.1), chromeMat);
    sideRib.position.set(sx * 8.9, 59, 0);
    const faceRib = new THREE.Mesh(new THREE.BoxGeometry(1.1, 54, 0.75), chromeMat);
    faceRib.position.set(0, 59, sx * 7.9);
    empire.add(sideRib, faceRib);
  }

  // Glowing pure-white 86th & 102nd floor observation deck windows
  const obsDeck86 = new THREE.Mesh(new THREE.BoxGeometry(13.5, 1.6, 12.5), pureWhiteGlowMat);
  obsDeck86.position.y = 92.2;
  const obsDeck102 = new THREE.Mesh(new THREE.BoxGeometry(9.8, 2.2, 9.8), pureWhiteGlowMat);
  obsDeck102.position.y = 100.5;
  empire.add(obsDeck86, obsDeck102);

  for (let i = -2; i <= 2; i++) {
    const winF = new THREE.Mesh(new THREE.BoxGeometry(0.95, 5.4, 9.7), pureWhiteGlowMat);
    winF.position.set(i * 1.85, 97.6, 0);
    const winS = new THREE.Mesh(new THREE.BoxGeometry(9.7, 5.4, 0.95), pureWhiteGlowMat);
    winS.position.set(0, 97.6, i * 1.85);
    empire.add(winF, winS);
  }

  // Tall illuminated white mooring-mast spire & pulsing white aviation beacon
  const empMastBase = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.8, 4.5, 12), chromeMat);
  empMastBase.position.y = 104.2;
  const empMast = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 2.3, 18, 12), chromeMat);
  empMast.position.y = 115.2;
  empire.add(empMastBase, empMast);

  for (const cy of [108, 113, 118, 122]) {
    const r = 2.4 - ((cy - 106) / 18) * 1.6;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.55, 12), pureWhiteGlowMat);
    collar.position.y = cy;
    empire.add(collar);
  }
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    const mastStrip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 16, 0.28), pureWhiteGlowMat);
    mastStrip.position.set(Math.cos(ang) * 1.35, 115, Math.sin(ang) * 1.35);
    empire.add(mastStrip);
  }

  const empNeedle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.45, 7.0, 8), chromeMat);
  empNeedle.position.y = 127.5;
  const empBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.95, 10, 8), pureWhiteGlowMat);
  empBeacon.position.y = 131.4;
  const empBeaconHalo = new THREE.Mesh(new THREE.SphereGeometry(2.4, 10, 8), beaconHaloMat);
  empBeaconHalo.position.y = 131.4;
  empBeaconHalo.onBeforeRender = () => {
    const t = typeof performance !== 'undefined' ? performance.now() * 0.004 : 0;
    const s = 0.72 + Math.max(0, Math.sin(t)) * 0.85;
    empBeaconHalo.scale.setScalar(s);
    beaconHaloMat.opacity = 0.18 + Math.max(0, Math.sin(t)) * 0.45;
  };
  empire.add(empNeedle, empBeacon, empBeaconHalo);
  root.add(empire);

  // 2. Iconic Chrysler Building (NE-North Hero Landmark with 7-tier Stainless-Steel Sunburst Crown)
  const chrysler = new THREE.Group();
  chrysler.name = 'ny_chrysler_spire';
  chrysler.position.set(27, -26, -88);

  const chrPodium = new THREE.Mesh(new THREE.BoxGeometry(24, 32, 24), charcoalDecoMat);
  chrPodium.position.y = 16;
  const chrShaft = new THREE.Mesh(new THREE.BoxGeometry(18.5, 36, 18.5), towerMatB);
  chrShaft.position.y = 50;
  const chrSetback = new THREE.Mesh(new THREE.BoxGeometry(13.8, 12, 13.8), alabasterStoneMat);
  chrSetback.position.y = 74;
  chrysler.add(chrPodium, chrShaft, chrSetback);

  // Vertical chrome corner ribs & stylized Art Deco winged corner gargoyle fins
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.8, 48, 0.8), chromeMat);
      rib.position.set(sx * 9.3, 48, sz * 9.3);
      const wingFin = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.1, 0.9), chromeMat);
      wingFin.position.set(sx * 7.6, 78.5, sz * 7.6);
      wingFin.rotation.y = Math.atan2(sz, sx) + Math.PI * 0.25;
      chrysler.add(rib, wingFin);
    }
  }

  // Signature 7-tier scalloped stainless-steel sunburst crown + radiating pure-white triangular spire windows
  const triWinGeo = new THREE.ConeGeometry(0.52, 1.45, 3);
  triWinGeo.rotateY(Math.PI / 6);
  let tierY = 80.5;
  for (let tier = 0; tier < 7; tier++) {
    const baseR = 6.6 - tier * 0.78;
    const topR = baseR * 0.8;
    const tierH = 3.1 - tier * 0.16;

    const dome = new THREE.Mesh(new THREE.CylinderGeometry(topR, baseR, tierH, 16), chromeMat);
    dome.position.y = tierY + tierH * 0.5;
    const scallopRing = new THREE.Mesh(
      new THREE.CylinderGeometry(baseR * 1.03, baseR * 1.03, 0.42, 16),
      ironMat
    );
    scallopRing.position.y = tierY + 0.2;
    chrysler.add(dome, scallopRing);

    // Radiating pure-white glowing triangular Art Deco windows around each sunburst tier
    const winCount = Math.max(6, 12 - tier);
    const winScale = 1.0 - tier * 0.085;
    const winRadius = (baseR + topR) * 0.5 + 0.14;
    for (let wIdx = 0; wIdx < winCount; wIdx++) {
      const ang = (wIdx / winCount) * Math.PI * 2 + tier * 0.24;
      const triWin = new THREE.Mesh(triWinGeo, pureWhiteGlowMat);
      triWin.position.set(
        Math.cos(ang) * winRadius,
        tierY + tierH * 0.52,
        Math.sin(ang) * winRadius
      );
      triWin.rotation.y = -ang + Math.PI * 0.5;
      triWin.rotation.x = 0.22;
      triWin.scale.set(winScale, winScale, 0.38);
      chrysler.add(triWin);
    }

    tierY += tierH - 0.15;
  }

  const chrNeedle = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.72, 16, 8), chromeMat);
  chrNeedle.position.y = tierY + 8.0;
  const chrTip = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 8), pureWhiteGlowMat);
  chrTip.position.y = tierY + 16.2;
  chrysler.add(chrNeedle, chrTip);
  root.add(chrysler);

  // 3. Surrounding Monochrome Art Deco Skyscraper Ring + Chrome Water Towers + Marquee Billboards
  const skyscrapers: ReadonlyArray<{
    x: number;
    z: number;
    w: number;
    h: number;
    d: number;
    alt: boolean;
    waterTower?: boolean;
    mooringMast?: boolean;
    billboard?: { label: string; rotY: number };
  }> = [
    // North skyline flankers
    { x: -62, z: -76, w: 20, h: 48, d: 18, alt: false, mooringMast: true },
    { x: -44, z: -80, w: 16, h: 36, d: 16, alt: true, billboard: { label: 'GRAND CENTRAL', rotY: 0 } },
    { x: 0, z: -84, w: 18, h: 32, d: 16, alt: false, billboard: { label: 'METROPOLIS', rotY: 0 } },
    { x: 48, z: -78, w: 18, h: 42, d: 18, alt: false, waterTower: true },
    { x: 68, z: -72, w: 20, h: 52, d: 20, alt: true, mooringMast: true },
    // West skyline
    { x: -72, z: -36, w: 18, h: 46, d: 22, alt: true, waterTower: true },
    { x: -70, z: -4, w: 16, h: 34, d: 22, alt: false, billboard: { label: 'SKYWAY 1939', rotY: Math.PI * 0.5 } },
    { x: -74, z: 28, w: 18, h: 50, d: 22, alt: true, mooringMast: true },
    { x: -66, z: 60, w: 20, h: 40, d: 18, alt: false },
    // East skyline
    { x: 72, z: -34, w: 18, h: 44, d: 22, alt: false },
    { x: 70, z: 0, w: 16, h: 36, d: 22, alt: true, billboard: { label: 'CORKED', rotY: -Math.PI * 0.5 } },
    { x: 74, z: 32, w: 18, h: 52, d: 22, alt: false, waterTower: true },
    { x: 66, z: 62, w: 20, h: 42, d: 18, alt: true },
    // South skyline
    { x: -38, z: 76, w: 20, h: 44, d: 18, alt: true, waterTower: true },
    { x: 0, z: 78, w: 24, h: 54, d: 20, alt: false },
    { x: 38, z: 76, w: 20, h: 46, d: 18, alt: true },
  ];

  for (const s of skyscrapers) {
    const baseY = -26;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(s.w, s.h, s.d),
      s.alt ? towerMatB : towerMatA
    );
    body.position.set(s.x, baseY + s.h * 0.5, s.z);
    root.add(body);

    const roofTopY = baseY + s.h;
    const setback = new THREE.Mesh(
      new THREE.BoxGeometry(s.w * 0.82, 3.6, s.d * 0.82),
      charcoalDecoMat
    );
    setback.position.set(s.x, roofTopY + 1.8, s.z);
    const crownTrim = new THREE.Mesh(
      new THREE.BoxGeometry(s.w * 0.86, 0.55, s.d * 0.86),
      alabasterStoneMat
    );
    crownTrim.position.set(s.x, roofTopY + 0.35, s.z);
    const topCap = new THREE.Mesh(
      new THREE.BoxGeometry(s.w * 0.62, 2.0, s.d * 0.62),
      chromeMat
    );
    topCap.position.set(s.x, roofTopY + 4.4, s.z);
    root.add(setback, crownTrim, topCap);

    if (s.waterTower) {
      const wt = buildSkylineWaterTower(ironMat, chromeMat, pureWhiteGlowMat);
      wt.position.set(s.x, roofTopY + 5.2, s.z);
      root.add(wt);
    }

    if (s.mooringMast) {
      const mast = buildChromeMooringMast(ironMat, chromeMat, pureWhiteGlowMat);
      mast.position.set(s.x, roofTopY + 5.2, s.z);
      root.add(mast);
    }

    if (s.billboard) {
      const bbTex = createSkylineBillboardTexture(s.billboard.label);
      const bbMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: bbTex ?? undefined,
      });
      const bb = new THREE.Group();
      bb.position.set(s.x, roofTopY + 8.5, s.z);
      bb.rotation.y = s.billboard.rotY;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(15.2, 7.6, 0.85), chromeMat);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(14.0, 6.8), bbMat);
      face.position.z = 0.46;
      const faceBack = new THREE.Mesh(new THREE.PlaneGeometry(14.0, 6.8), bbMat);
      faceBack.position.z = -0.46;
      faceBack.rotation.y = Math.PI;
      bb.add(frame, face, faceBack);

      // Riveted steel lattice support tower anchored onto setback roof (roofTopY + 3.6 => local y = -4.9)
      const upAxis = new THREE.Vector3(0, 1, 0);
      const addTrussMember = (p1: THREE.Vector3, p2: THREE.Vector3, width: number, depth: number, mat: THREE.Material): void => {
        const dir = new THREE.Vector3().subVectors(p2, p1);
        const len = dir.length();
        if (len < 0.01) return;
        const member = new THREE.Mesh(new THREE.BoxGeometry(width, len, depth), mat);
        member.position.copy(p1).addScaledVector(dir, 0.5);
        member.quaternion.setFromUnitVectors(upAxis, dir.normalize());
        bb.add(member);
      };

      const legXs = [-6.0, -2.0, 2.0, 6.0] as const;
      const roofAnchorY = -4.9;
      const frameBottomY = -3.8;
      const frameTopY = 3.85;
      const rearFootZ = -3.1;
      const rearAttachY = 2.4;
      const rearAttachZ = -0.46;

      for (const lx of legXs) {
        // Bolted baseplate & vertical I-beam leg running from roofTopY + 3.6 to top of billboard frame
        const baseplate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.34, 1.25), chromeMat);
        baseplate.position.set(lx, roofAnchorY + 0.17, 0);
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.44, frameTopY - roofAnchorY, 0.78), ironMat);
        leg.position.set(lx, (frameTopY + roofAnchorY) * 0.5, 0);
        const topCap = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.26, 1.05), chromeMat);
        topCap.position.set(lx, frameTopY + 0.13, 0);
        bb.add(baseplate, leg, topCap);

        // Rear angled steel raker strut + bolted footplate anchoring frame to setback roof
        const rearFoot = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.34, 0.96), chromeMat);
        rearFoot.position.set(lx, roofAnchorY + 0.17, rearFootZ);
        bb.add(rearFoot);
        addTrussMember(
          new THREE.Vector3(lx, roofAnchorY + 0.2, rearFootZ),
          new THREE.Vector3(lx, rearAttachY, rearAttachZ),
          0.36,
          0.36,
          ironMat
        );
      }

      // Horizontal cross-beams across all 4 vertical & rear lattice legs
      const sillBeam = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.36, 0.92), ironMat);
      sillBeam.position.set(0, roofAnchorY + 0.28, 0);
      const subFrameBeam = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.34, 1.02), chromeMat);
      subFrameBeam.position.set(0, frameBottomY - 0.12, 0);
      const rearFootTie = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.32, 0.55), ironMat);
      rearFootTie.position.set(0, roofAnchorY + 0.28, rearFootZ);
      const rearMidTie = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.3, 0.42), ironMat);
      rearMidTie.position.set(0, -1.6, -1.91);
      const rearTopTie = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.34, 0.46), chromeMat);
      rearTopTie.position.set(0, rearAttachY, rearAttachZ);
      bb.add(sillBeam, subFrameBeam, rearFootTie, rearMidTie, rearTopTie);

      // Diagonal X-brace steel struts in lower substructure bays & sloped rear truss bays
      for (let b = 0; b < legXs.length - 1; b++) {
        const x0 = legXs[b];
        const x1 = legXs[b + 1];
        // Lower vertical bay X-brace (below billboard frame, clearly visible from front & back)
        addTrussMember(
          new THREE.Vector3(x0, roofAnchorY + 0.28, 0),
          new THREE.Vector3(x1, frameBottomY - 0.12, 0),
          0.24,
          0.32,
          ironMat
        );
        addTrussMember(
          new THREE.Vector3(x1, roofAnchorY + 0.28, 0),
          new THREE.Vector3(x0, frameBottomY - 0.12, 0),
          0.24,
          0.32,
          ironMat
        );

        // Sloped rear lattice X-brace (lower tier & upper tier)
        addTrussMember(
          new THREE.Vector3(x0, roofAnchorY + 0.28, rearFootZ),
          new THREE.Vector3(x1, -1.6, -1.91),
          0.22,
          0.22,
          ironMat
        );
        addTrussMember(
          new THREE.Vector3(x1, roofAnchorY + 0.28, rearFootZ),
          new THREE.Vector3(x0, -1.6, -1.91),
          0.22,
          0.22,
          ironMat
        );
        addTrussMember(
          new THREE.Vector3(x0, -1.6, -1.91),
          new THREE.Vector3(x1, rearAttachY, rearAttachZ),
          0.22,
          0.22,
          ironMat
        );
        addTrussMember(
          new THREE.Vector3(x1, -1.6, -1.91),
          new THREE.Vector3(x0, rearAttachY, rearAttachZ),
          0.22,
          0.22,
          ironMat
        );
      }

      root.add(bb);
    }
  }

  // 4. Subtle rooftop searchlight housings (daylight Manhattan — no blinding sky cones)
  const searchlightSpecs: readonly {
    x: number;
    y: number;
    z: number;
    tiltX: number;
    tiltZ: number;
    phase: number;
  }[] = [];
  for (const sl of searchlightSpecs) {
    const beamObj = buildArtDecoSearchlight(
      ironMat,
      chromeMat,
      pureWhiteGlowMat,
      searchlightBeamMat,
      sl.tiltX,
      sl.tiltZ,
      sl.phase
    );
    beamObj.position.set(sl.x, sl.y, sl.z);
    root.add(beamObj);
  }

  // 5. Distant Retro-Futurist Chrome Art Deco Zeppelin floating in the pale misty skyline
  const zeppelin = new THREE.Group();
  zeppelin.name = 'ny_art_deco_zeppelin';
  zeppelin.position.set(-54, 48, -104);
  zeppelin.rotation.y = 0.28;
  const hull = new THREE.Mesh(new THREE.SphereGeometry(5.5, 18, 12), chromeMat);
  hull.scale.set(3.4, 0.88, 0.88);
  const gondola = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.5, 1.8), ironMat);
  gondola.position.y = -4.9;
  const gondolaStrip = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.55, 1.9), pureWhiteGlowMat);
  gondolaStrip.position.y = -4.85;
  const tailV = new THREE.Mesh(new THREE.BoxGeometry(4.2, 6.4, 0.35), ironMat);
  tailV.position.set(-14.5, 0, 0);
  const tailH = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.35, 6.4), ironMat);
  tailH.position.set(-14.5, 0, 0);
  const noseCone = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 6), pureWhiteGlowMat);
  noseCone.position.set(18.7, 0, 0);
  zeppelin.add(hull, gondola, gondolaStrip, tailV, tailH, noseCone);
  zeppelin.onBeforeRender = () => {
    const t = typeof performance !== 'undefined' ? performance.now() * 0.00025 : 0;
    zeppelin.position.y = 48 + Math.sin(t) * 1.4;
  };
  root.add(zeppelin);

  // 6. Deep Monochrome Street-Canyon Floor & Luminous White Avenue Strips far below (y = -26)
  const canyonFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240),
    new THREE.MeshBasicMaterial({ color: 0x0e1116 })
  );
  canyonFloor.rotation.x = -Math.PI / 2;
  canyonFloor.position.y = -26.2;
  root.add(canyonFloor);

  // Crisp pale-silver avenue strips running down the N-S and E-W canyons
  const aveGlowN = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 170), silverAveMat);
  aveGlowN.rotation.x = -Math.PI / 2;
  aveGlowN.position.set(0, -25.9, 0);
  const aveGlowE = new THREE.Mesh(new THREE.PlaneGeometry(170, 2.2), silverAveMat);
  aveGlowE.rotation.x = -Math.PI / 2;
  aveGlowE.position.set(0, -25.9, 0);
  root.add(aveGlowN, aveGlowE);

  // Pure white boulevard lamp dashes along the avenue floor
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    const dashN = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 4.2),
      pureWhiteGlowMat
    );
    dashN.rotation.x = -Math.PI / 2;
    dashN.position.set(3.2, -25.85, i * 18);
    const dashE = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 0.95),
      pureWhiteGlowMat
    );
    dashE.rotation.x = -Math.PI / 2;
    dashE.position.set(i * 18, -25.85, -3.2);
    root.add(dashN, dashE);
  }

  disableRaycast(root);
  return root;
}
