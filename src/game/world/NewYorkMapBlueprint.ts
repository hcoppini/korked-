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
 * - Connected by 4 wide 2-tile (7.3m) steel skybridges & billboard catwalks (SKYBRIDGE).
 * - 8 directional edge Steam Vents (STEAM_VENT / metro_updraft) launching players across gaps.
 * - 8 angled glowing Neon Sign Guild Mirrors (PIZZA 24H, BODEGA, BROADWAY, CORKED NYC).
 */
const NEW_YORK_TILES: readonly (readonly GridTileCode[])[] = [
  // gx:  0   1   2   3   4   5   6   7   8   9  10  11  12  13  14  15  16  17  18  19  20  21  22
  /* 0 */ [D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D],
  /* 1 */ [D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  D,  D,  D,  C,  C,  C,  C,  C,  C,  C,  W,  W,  D],
  /* 2 */ [D,  C,  C,  C,  C,  C,  H,  C,  C,  C,  D,  D,  D,  C,  C,  A,  C,  C,  C,  C,  W,  C,  D],
  /* 3 */ [D,  C,  C,  T,  C,  C,  C,  C,  C,  C,  D,  D,  D,  C,  C,  C,  C,  H,  C,  C,  C,  C,  D],
  /* 4 */ [D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  S,  S,  S,  C,  C,  C,  C,  C,  C,  C,  C,  C,  D],
  /* 5 */ [D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  S,  S,  S,  C,  C,  C,  H,  C,  C,  A,  C,  C,  D],
  /* 6 */ [D,  C,  H,  C,  C,  C,  C,  C,  C,  C,  D,  D,  D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  D],
  /* 7 */ [D,  C,  C,  C,  C,  C,  C,  C,  C,  V,  D,  D,  D,  V,  C,  C,  C,  C,  C,  C,  C,  C,  D],
  /* 8 */ [D,  C,  M,  C,  C,  C,  C,  C,  C,  C,  D,  D,  D,  C,  C,  C,  C,  C,  C,  M,  C,  C,  D],
  /* 9 */ [D,  C,  C,  C,  C,  C,  C,  V,  C,  C,  D,  D,  D,  C,  C,  V,  C,  C,  C,  C,  C,  C,  D],
  /*10 */ [D,  D,  D,  D,  S,  S,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  S,  S,  D,  D,  D,  D],
  /*11 */ [D,  D,  D,  D,  S,  S,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  S,  S,  D,  D,  D,  D],
  /*12 */ [D,  D,  D,  D,  S,  S,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  S,  S,  D,  D,  D,  D],
  /*13 */ [D,  C,  C,  C,  C,  C,  C,  V,  C,  C,  D,  D,  D,  C,  C,  V,  C,  C,  C,  C,  C,  C,  D],
  /*14 */ [D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  D,  D,  D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  D],
  /*15 */ [D,  C,  C,  H,  C,  C,  C,  C,  C,  V,  D,  D,  D,  V,  C,  C,  C,  C,  C,  C,  C,  C,  D],
  /*16 */ [D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  D,  D,  D,  C,  C,  C,  P,  P,  P,  C,  C,  C,  D],
  /*17 */ [D,  C,  C,  C,  K,  C,  C,  C,  C,  C,  S,  S,  S,  C,  C,  C,  P,  P,  P,  C,  C,  C,  D],
  /*18 */ [D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  S,  S,  S,  C,  C,  C,  P,  P,  P,  C,  C,  C,  D],
  /*19 */ [D,  C,  C,  H,  C,  C,  H,  C,  M,  C,  D,  D,  D,  C,  C,  H,  C,  C,  C,  L,  L,  C,  D],
  /*20 */ [D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  D,  D,  D,  C,  C,  C,  C,  C,  C,  L,  L,  C,  D],
  /*21 */ [D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  D,  D,  D,  C,  C,  C,  C,  C,  C,  C,  C,  C,  D],
  /*22 */ [D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D,  D],
];

const NEW_YORK_PROPS: readonly WorldPropPlacement[] = [
  // 8 glowing 45-degree Neon Sign Guild Mirrors mounted on roof corners & catwalk approaches
  { id: 'ny_neon_pizza_nw', kind: 'guild_sign', gx: 8, gz: 3, y: 2.25, yaw: Math.PI * 0.25, label: 'PIZZA 24H', neonColor: 0x22d3ee },
  { id: 'ny_neon_broadway_ne', kind: 'guild_sign', gx: 14, gz: 3, y: 2.25, yaw: -Math.PI * 0.25, label: 'BROADWAY', neonColor: 0xf43f5e },
  { id: 'ny_neon_bodega_sw', kind: 'guild_sign', gx: 8, gz: 19, y: 2.25, yaw: -Math.PI * 0.25, label: 'BODEGA', neonColor: 0xfbbf24 },
  { id: 'ny_neon_corked_se', kind: 'guild_sign', gx: 14, gz: 19, y: 2.25, yaw: Math.PI * 0.25, label: 'CORKED NYC', neonColor: 0xc084fc },
  { id: 'ny_neon_catwalk_nw', kind: 'guild_sign', gx: 4, gz: 9, y: 2.25, yaw: Math.PI * 0.25, label: 'PIZZA 24H', neonColor: 0xfbbf24 },
  { id: 'ny_neon_catwalk_ne', kind: 'guild_sign', gx: 18, gz: 9, y: 2.25, yaw: -Math.PI * 0.25, label: 'BROADWAY', neonColor: 0x22d3ee },
  { id: 'ny_neon_catwalk_sw', kind: 'guild_sign', gx: 4, gz: 13, y: 2.25, yaw: -Math.PI * 0.25, label: 'BODEGA', neonColor: 0xf43f5e },
  { id: 'ny_neon_catwalk_se', kind: 'guild_sign', gx: 18, gz: 13, y: 2.25, yaw: Math.PI * 0.25, label: 'CORKED NYC', neonColor: 0x22d3ee },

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
    skyColor: 0x242959,
    fogColor: 0x4b3860,
    fogDensity: 0.005,
    sunColor: 0xffb078,
    sunIntensity: 1.95,
    hemiSky: 0x8fa8e8,
    hemiGround: 0x2b2238,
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

function createLitWindowTexture(
  accentHex: string,
  warmHex: string,
  seed: number
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#15192b';
  ctx.fillRect(0, 0, 128, 256);

  const cols = 8;
  const rows = 20;
  const padX = 4;
  const padY = 4;
  const cellW = 128 / cols;
  const cellH = 256 / rows;

  let rng = (seed * 1664525 + 1013904223) >>> 0;
  const nextRand = (): number => {
    rng = (rng * 1664525 + 1013904223) >>> 0;
    return rng / 4294967296;
  };

  for (let r = 0; r < rows; r++) {
    const floorLitBias = nextRand();
    for (let c = 0; c < cols; c++) {
      const roll = nextRand();
      if (roll < 0.34 + floorLitBias * 0.28) {
        ctx.fillStyle = roll < 0.14 ? accentHex : roll < 0.45 ? warmHex : '#e2ecff';
        ctx.fillRect(c * cellW + padX * 0.5, r * cellH + padY * 0.5, cellW - padX, cellH - padY);
      } else {
        ctx.fillStyle = '#202742';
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

function createSkylineBillboardTexture(text: string, borderHex: string, bgHex: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 128);

  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 240, 112);

  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = borderHex;
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, 128, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildSkylineWaterTower(woodMat: THREE.Material, steelMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const legGeo = new THREE.BoxGeometry(0.24, 3.6, 0.24);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, steelMat);
      leg.position.set(sx * 1.15, 1.8, sz * 1.15);
      g.add(leg);
    }
  }
  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.28, 3.2), steelMat);
  deck.position.y = 3.6;
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 3.2, 10), woodMat);
  tank.position.y = 5.3;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.65, 1.3, 10), steelMat);
  roof.position.y = 7.5;
  g.add(deck, tank, roof);
  return g;
}

/**
 * Builds the Midtown Manhattan Skyline surrounding the 4 rooftop arenas:
 * - Empire State & Chrysler-inspired Art Deco spires with glowing beacons on the North horizon
 * - Surrounding skyscrapers with lit window grids on all 4 horizons
 * - Distant glowing amber/rose street grid deep down in the Midtown canyons (y = -26)
 * - Rooftop water towers & glowing neon billboards on neighboring Midtown buildings
 *
 * All meshes have raycast disabled so they act as pure atmospheric/architectural framing.
 */
export function createNewYorkLandmarkGroup(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'newyork_landmark_group';

  const steelMat = new THREE.MeshLambertMaterial({ color: 0x262c3d });
  const woodMat = new THREE.MeshLambertMaterial({ color: 0x7a4e32 });
  const spireSilverMat = new THREE.MeshLambertMaterial({
    color: 0xcbd5e1,
    emissive: 0x3b486b,
    emissiveIntensity: 0.35,
  });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffe08a });
  const cyanGlowMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  const magentaGlowMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
  const amberStreetMat = new THREE.MeshBasicMaterial({ color: 0xffa84c });

  const winTexA = createLitWindowTexture('#38bdf8', '#ffd27d', 11);
  const winTexB = createLitWindowTexture('#f472b6', '#ffe4a0', 29);
  const towerMatA = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    map: winTexA ?? undefined,
  });
  const towerMatB = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    map: winTexB ?? undefined,
  });

  // 1. Empire State-inspired Stepped Art Deco Skyscraper (NW-North Skyline)
  const empire = new THREE.Group();
  empire.name = 'ny_empire_state_spire';
  empire.position.set(-22, -26, -92);
  const empBase = new THREE.Mesh(new THREE.BoxGeometry(24, 52, 22), towerMatA);
  empBase.position.y = 26;
  const empMid = new THREE.Mesh(new THREE.BoxGeometry(17, 24, 15), towerMatA);
  empMid.position.y = 64;
  const empCrown = new THREE.Mesh(new THREE.BoxGeometry(10, 12, 10), spireSilverMat);
  empCrown.position.y = 82;
  const empBand = new THREE.Mesh(new THREE.BoxGeometry(10.4, 1.2, 10.4), cyanGlowMat);
  empBand.position.y = 86;
  const empMast = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.6, 16, 8), spireSilverMat);
  empMast.position.y = 96;
  const empBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6), beaconMat);
  empBeacon.position.y = 104.5;
  empire.add(empBase, empMid, empCrown, empBand, empMast, empBeacon);
  root.add(empire);

  // 2. Chrysler-inspired Terraced Art Deco Spire (NE-North Skyline)
  const chrysler = new THREE.Group();
  chrysler.name = 'ny_chrysler_spire';
  chrysler.position.set(24, -26, -94);
  const chrBase = new THREE.Mesh(new THREE.BoxGeometry(20, 56, 20), towerMatB);
  chrBase.position.y = 28;
  const chrStep = new THREE.Mesh(new THREE.BoxGeometry(13, 14, 13), spireSilverMat);
  chrStep.position.y = 63;
  chrysler.add(chrBase, chrStep);
  for (let tier = 0; tier < 4; tier++) {
    const r = 5.4 - tier * 1.1;
    const dome = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r, 3.8, 8), spireSilverMat);
    dome.position.y = 71.5 + tier * 3.4;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r * 0.85, 0.55, 8), beaconMat);
    ring.position.y = 70.2 + tier * 3.4;
    chrysler.add(dome, ring);
  }
  const chrNeedle = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.7, 11, 6), spireSilverMat);
  chrNeedle.position.y = 89;
  const chrTip = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 6), cyanGlowMat);
  chrTip.position.y = 94.8;
  chrysler.add(chrNeedle, chrTip);
  root.add(chrysler);

  // 3. Surrounding Manhattan Skyscraper Ring + Rooftop Water Towers + Glowing Billboards
  const skyscrapers: ReadonlyArray<{
    x: number;
    z: number;
    w: number;
    h: number;
    d: number;
    alt: boolean;
    waterTower?: boolean;
    billboard?: { label: string; color: string; rotY: number };
  }> = [
    // North skyline flankers
    { x: -62, z: -76, w: 20, h: 48, d: 18, alt: false, waterTower: true },
    { x: -42, z: -80, w: 16, h: 36, d: 16, alt: true, billboard: { label: 'BROADWAY', color: '#f43f5e', rotY: 0 } },
    { x: 0, z: -84, w: 18, h: 32, d: 16, alt: false, billboard: { label: 'CORKED NYC', color: '#22d3ee', rotY: 0 } },
    { x: 46, z: -78, w: 18, h: 42, d: 18, alt: false, waterTower: true },
    { x: 68, z: -72, w: 20, h: 52, d: 20, alt: true },
    // West skyline
    { x: -72, z: -36, w: 18, h: 46, d: 22, alt: true, waterTower: true },
    { x: -70, z: -4, w: 16, h: 34, d: 22, alt: false, billboard: { label: 'PIZZA 24H', color: '#fbbf24', rotY: Math.PI * 0.5 } },
    { x: -74, z: 28, w: 18, h: 50, d: 22, alt: true },
    { x: -66, z: 60, w: 20, h: 40, d: 18, alt: false },
    // East skyline
    { x: 72, z: -34, w: 18, h: 44, d: 22, alt: false },
    { x: 70, z: 0, w: 16, h: 36, d: 22, alt: true, billboard: { label: 'BODEGA', color: '#22d3ee', rotY: -Math.PI * 0.5 } },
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
    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(s.w * 0.85, 2.2, s.d * 0.85),
      steelMat
    );
    crown.position.set(s.x, roofTopY + 1.1, s.z);
    root.add(crown);

    if (s.waterTower) {
      const wt = buildSkylineWaterTower(woodMat, steelMat);
      wt.position.set(s.x, roofTopY + 2.2, s.z);
      root.add(wt);
    }

    if (s.billboard) {
      const bbTex = createSkylineBillboardTexture(s.billboard.label, s.billboard.color, '#0f172a');
      const bbMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: bbTex ?? undefined,
      });
      const bb = new THREE.Group();
      bb.position.set(s.x, roofTopY + 6.5, s.z);
      bb.rotation.y = s.billboard.rotY;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(14.5, 7.2, 0.8), steelMat);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(13.6, 6.4), bbMat);
      face.position.z = 0.44;
      const faceBack = new THREE.Mesh(new THREE.PlaneGeometry(13.6, 6.4), bbMat);
      faceBack.position.z = -0.44;
      faceBack.rotation.y = Math.PI;
      bb.add(frame, face, faceBack);
      root.add(bb);
    }
  }

  // 4. Distant Amber & Neon Street-Canyon Avenue Glow far below (y = -25.8)
  const canyonFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240),
    new THREE.MeshBasicMaterial({ color: 0x0b0e1c })
  );
  canyonFloor.rotation.x = -Math.PI / 2;
  canyonFloor.position.y = -26.2;
  root.add(canyonFloor);

  // Avenue amber street-lamp strips running down the N-S and E-W canyons
  const aveGlowN = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 170), amberStreetMat);
  aveGlowN.rotation.x = -Math.PI / 2;
  aveGlowN.position.set(0, -25.9, 0);
  const aveGlowE = new THREE.Mesh(new THREE.PlaneGeometry(170, 2.6), amberStreetMat);
  aveGlowE.rotation.x = -Math.PI / 2;
  aveGlowE.position.set(0, -25.9, 0);
  root.add(aveGlowN, aveGlowE);

  // Side-street neon accent dashes along the avenue floor
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    const dashN = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 4.5),
      i % 2 === 0 ? cyanGlowMat : magentaGlowMat
    );
    dashN.rotation.x = -Math.PI / 2;
    dashN.position.set(3.2, -25.85, i * 18);
    const dashE = new THREE.Mesh(
      new THREE.PlaneGeometry(4.5, 1.1),
      i % 2 === 0 ? magentaGlowMat : cyanGlowMat
    );
    dashE.rotation.x = -Math.PI / 2;
    dashE.position.set(i * 18, -25.85, -3.2);
    root.add(dashN, dashE);
  }

  disableRaycast(root);
  return root;
}
