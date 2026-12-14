import * as THREE from 'three';
import type {
  GridTileCode,
  WorldGridBlueprint,
  WorldPropPlacement,
} from '../types/WorldTypes.js';

export const PARIS_GRID_SIZE = 36;
export const PARIS_TILE_SIZE = 4.0;
export const PARIS_HALF_SIZE = (PARIS_GRID_SIZE * PARIS_TILE_SIZE) / 2; // 72m (144m x 144m)

export function gridToWorldX(gx: number): number {
  return (gx - 17.5) * PARIS_TILE_SIZE;
}

export function gridToWorldZ(gz: number): number {
  return (gz - 17.5) * PARIS_TILE_SIZE;
}

const W: GridTileCode = 'MANSARD_WALL';
const F: GridTileCode = 'BISTRO_TERRACE';
const C: GridTileCode = 'CAMPO_FLOOR';
const P: GridTileCode = 'METRO_PIT';
const M: GridTileCode = 'MARKET_AWNING';
const K: GridTileCode = 'CREPE_CART';
const H: GridTileCode = 'WELLHEAD';
const I: GridTileCode = 'CORNER_PILLAR';
const T: GridTileCode = 'MONTMARTRE_TERRACE';
const A: GridTileCode = 'ARCADE_WALL';
const D: GridTileCode = 'ALTAR_DAIS';
const UN: GridTileCode = 'STAIR_N';
const US: GridTileCode = 'STAIR_S';

/**
 * 36x36 Spacious Place Montmartre & Grand Haussmann Boulevard Arena (144m x 144m)
 * Rows: gz = 0..35 (North to South), Cols: gx = 0..35 (West to East)
 * World center (0, 0) lies between tiles (17, 17) and (18, 18).
 *
 * - Grand Haussmann Perimeter Avenues & Outer Boulevard Loop (5 tiles = 20m wide, outerCircuitRadius ~52m)
 *   with alternating Lutetian limestone, rose-sand stone, and arched storefront facades + zinc mansard roofs,
 *   striped cafe bounce awnings, Haussmann boutique pavilions, and 4 cardinal Metro updraft vents.
 * - Expansive Place Montmartre Central Square: cream Lutetian limestone plaza floor, tiered central
 *   marble dais with twin stone wellhead fountains, colonnade pillars, and 8 angled 45-degree bank-shot arcades.
 * - Symmetrical Grounded Montmartre Stone Terraces (W & E) with smooth dressed limestone steps (STAIR_S/N).
 * - Wide 48m North Champ-de-Mars vista framing the illuminated Eiffel Tower & park hedges at z = -96m.
 */
const PARIS_TILES: readonly (readonly GridTileCode[])[] = [
  // gx:  0   1   2   3   4   5   6   7   8   9  10  11  12  13  14  15  16  17  18  19  20  21  22  23  24  25  26  27  28  29  30  31  32  33  34  35
  /* 0 */ [W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W],
  /* 1 */ [W,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  W],
  /* 2 */ [W,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  W],
  /* 3 */ [W,  C,  C,  M,  C,  C,  C,  C,  C,  K,  C,  C,  C,  C,  C,  C,  C,  P,  P,  C,  C,  C,  C,  C,  C,  C,  K,  C,  C,  C,  C,  C,  M,  C,  C,  W],
  /* 4 */ [W,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  W],
  /* 5 */ [W,  C,  C,  C,  C,  A,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  A,  C,  C,  C,  C,  W],
  /* 6 */ [W,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  W],
  /* 7 */ [W,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  I,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  I,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  W],
  /* 8 */ [W,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  W],
  /* 9 */ [W,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  W],
  /*10 */ [W,  C,  C,  K,  C,  C,  C,  C,  C,  C,  C,  C,  F,  A,  F,  F,  F,  F,  F,  F,  F,  F,  A,  F,  C,  C,  C,  C,  C,  C,  C,  C,  K,  C,  C,  W],
  /*11 */ [W,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  W],
  /*12 */ [W,  C,  C,  C,  W,  W,  C,  C, US, US, US,  C,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  C, US, US, US,  C,  C,  W,  W,  C,  C,  C,  W],
  /*13 */ [W,  C,  C,  C,  W,  W,  C,  C,  T,  T,  T,  C,  M,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  M,  C,  T,  T,  T,  C,  C,  W,  W,  C,  C,  C,  W],
  /*14 */ [W,  C,  C,  C,  C,  C,  C,  C,  T,  T,  T,  C,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  C,  T,  T,  T,  C,  C,  C,  C,  C,  C,  C,  W],
  /*15 */ [W,  C,  C,  C,  C,  C,  C,  C,  T,  T,  T,  I,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  I,  T,  T,  T,  C,  C,  C,  C,  C,  C,  C,  W],
  /*16 */ [W,  C,  C,  C,  C,  C,  C,  C,  T,  T,  T,  C,  F,  F,  F,  F,  D,  D,  D,  D,  F,  F,  F,  F,  C,  T,  T,  T,  C,  C,  C,  C,  C,  C,  C,  W],
  /*17 */ [W,  C,  C,  P,  C,  C,  C,  C,  T,  T,  T,  C,  F,  F,  F,  H,  D,  D,  D,  D,  H,  F,  F,  F,  C,  T,  T,  T,  C,  C,  C,  C,  P,  C,  C,  W],
  /*18 */ [W,  C,  C,  P,  C,  C,  C,  C,  T,  T,  T,  C,  F,  F,  F,  F,  D,  D,  D,  D,  F,  F,  F,  F,  C,  T,  T,  T,  C,  C,  C,  C,  P,  C,  C,  W],
  /*19 */ [W,  C,  C,  C,  C,  C,  C,  C,  T,  T,  T,  C,  F,  F,  F,  F,  D,  D,  D,  D,  F,  F,  F,  F,  C,  T,  T,  T,  C,  C,  C,  C,  C,  C,  C,  W],
  /*20 */ [W,  C,  C,  C,  C,  C,  C,  C,  T,  T,  T,  I,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  I,  T,  T,  T,  C,  C,  C,  C,  C,  C,  C,  W],
  /*21 */ [W,  C,  C,  C,  C,  C,  C,  C,  T,  T,  T,  C,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  C,  T,  T,  T,  C,  C,  C,  C,  C,  C,  C,  W],
  /*22 */ [W,  C,  C,  C,  W,  W,  C,  C,  T,  T,  T,  C,  M,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  M,  C,  T,  T,  T,  C,  C,  W,  W,  C,  C,  C,  W],
  /*23 */ [W,  C,  C,  C,  W,  W,  C,  C, UN, UN, UN,  C,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  C, UN, UN, UN,  C,  C,  W,  W,  C,  C,  C,  W],
  /*24 */ [W,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  W],
  /*25 */ [W,  C,  C,  K,  C,  C,  C,  C,  C,  C,  C,  C,  F,  A,  F,  F,  F,  F,  F,  F,  F,  F,  A,  F,  C,  C,  C,  C,  C,  C,  C,  C,  K,  C,  C,  W],
  /*26 */ [W,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  W],
  /*27 */ [W,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  F,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  W],
  /*28 */ [W,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  I,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  I,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  W],
  /*29 */ [W,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  W],
  /*30 */ [W,  C,  C,  C,  C,  A,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  A,  C,  C,  C,  C,  W],
  /*31 */ [W,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  W],
  /*32 */ [W,  C,  C,  M,  C,  C,  C,  C,  C,  K,  C,  C,  C,  C,  C,  C,  C,  P,  P,  C,  C,  C,  C,  C,  C,  C,  K,  C,  C,  C,  C,  C,  M,  C,  C,  W],
  /*33 */ [W,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  W],
  /*34 */ [W,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  C,  W],
  /*35 */ [W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W,  W],
];

const PARIS_PROPS: readonly WorldPropPlacement[] = [
  // 8 facade-mounted Parisian Guild Mirror ricochet targets (boulevard corners + Haussmann pavilion flank alleys)
  { id: 'paris_sign_nw_blvd', kind: 'guild_sign', gx: 9, gz: 1, y: 2.25, yaw: Math.PI * 0.25 },
  { id: 'paris_sign_ne_blvd', kind: 'guild_sign', gx: 26, gz: 1, y: 2.25, yaw: -Math.PI * 0.25 },
  { id: 'paris_sign_sw_blvd', kind: 'guild_sign', gx: 9, gz: 34, y: 2.25, yaw: -Math.PI * 0.25 },
  { id: 'paris_sign_se_blvd', kind: 'guild_sign', gx: 26, gz: 34, y: 2.25, yaw: Math.PI * 0.25 },
  { id: 'paris_sign_alley_nw', kind: 'guild_sign', gx: 6, gz: 12, y: 2.25, yaw: Math.PI * 0.25 },
  { id: 'paris_sign_alley_ne', kind: 'guild_sign', gx: 29, gz: 12, y: 2.25, yaw: -Math.PI * 0.25 },
  { id: 'paris_sign_alley_sw', kind: 'guild_sign', gx: 6, gz: 23, y: 2.25, yaw: -Math.PI * 0.25 },
  { id: 'paris_sign_alley_se', kind: 'guild_sign', gx: 29, gz: 23, y: 2.25, yaw: Math.PI * 0.25 },

  // 4 Montmartre Bronze Bells grounded cleanly on terraces and plaza approaches
  { id: 'paris_bell_terrace_w', kind: 'bronze_bell', gx: 9, gz: 17, y: 4.6 },
  { id: 'paris_bell_terrace_e', kind: 'bronze_bell', gx: 26, gz: 17, y: 4.6 },
  { id: 'paris_bell_plaza_n', kind: 'bronze_bell', gx: 17, gz: 8, y: 1.9 },
  { id: 'paris_bell_plaza_s', kind: 'bronze_bell', gx: 18, gz: 27, y: 1.9 },

  // 8 Champagne & Crepe Kegs (fizz_cooler) on terraces, Place Montmartre pockets, and outer boulevards
  { id: 'paris_keg_terrace_w', kind: 'fizz_cooler', gx: 10, gz: 18, y: 2.8 },
  { id: 'paris_keg_terrace_e', kind: 'fizz_cooler', gx: 25, gz: 18, y: 2.8 },
  { id: 'paris_keg_plaza_nw', kind: 'fizz_cooler', gx: 14, gz: 13, y: 0.08 },
  { id: 'paris_keg_plaza_ne', kind: 'fizz_cooler', gx: 21, gz: 13, y: 0.08 },
  { id: 'paris_keg_plaza_sw', kind: 'fizz_cooler', gx: 14, gz: 22, y: 0.08 },
  { id: 'paris_keg_plaza_se', kind: 'fizz_cooler', gx: 21, gz: 22, y: 0.08 },
  { id: 'paris_keg_blvd_w', kind: 'fizz_cooler', gx: 2, gz: 14, y: 0.0 },
  { id: 'paris_keg_blvd_e', kind: 'fizz_cooler', gx: 33, gz: 21, y: 0.0 },
];

export const PARIS_MAP_BLUEPRINT: WorldGridBlueprint = {
  id: 'paris',
  title: 'PARIS',
  subtitle: 'PLACE MONTMARTRE & GRAND BOULEVARD',
  gridSize: PARIS_GRID_SIZE,
  tileSize: PARIS_TILE_SIZE,
  halfSize: PARIS_HALF_SIZE,
  tiles: PARIS_TILES,
  props: PARIS_PROPS,
  atmosphere: {
    skyColor: 0xe89b72,
    fogColor: 0xd99e82,
    fogDensity: 0.0042,
    sunColor: 0xffd89b,
    sunIntensity: 1.9,
    hemiSky: 0xffd2a6,
    hemiGround: 0x564663,
  },
  landmark: {
    name: 'Eiffel Tower & Champ-de-Mars',
    position: { x: 0, y: 0, z: -96 },
    flyInStart: { x: 34, y: 24, z: 54 },
    flyInLookAt: { x: 0, y: 16, z: -96 },
  },
  templateMetrics: {
    innerCoverRadius: 24.0,
    outerCircuitRadius: 52.0,
    jumpableChannelWidth: 4.0,
  },
};

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

function disableRaycast(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    child.raycast = NOOP_RAYCAST;
  });
}

function buildEiffelTower(): THREE.Group {
  const tower = new THREE.Group();
  tower.name = 'paris_eiffel_tower';

  const ironMat = new THREE.MeshLambertMaterial({
    color: 0x3b332d,
    emissive: 0x261a14,
    emissiveIntensity: 0.28,
  });
  const warmIronMat = new THREE.MeshLambertMaterial({
    color: 0x56473b,
    emissive: 0x7c4824,
    emissiveIntensity: 0.34,
  });
  const stoneMat = new THREE.MeshLambertMaterial({ color: 0xd9ccb4 });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffdc88 });
  const sparkleMat = new THREE.MeshBasicMaterial({ color: 0xffeeb0 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xfff4c4 });

  // Four stone foundation pedestals + swept lower lattice legs (y = 0..16m)
  const legSpread = 9.8;
  const legCorners: ReadonlyArray<[number, number]> = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];

  const pedestalGeo = new THREE.BoxGeometry(3.6, 2.4, 3.6);
  const lowerLegGeo = new THREE.BoxGeometry(2.2, 15.2, 2.2);
  const midLegGeo = new THREE.BoxGeometry(1.5, 14.8, 1.5);
  const strutGeo = new THREE.BoxGeometry(0.45, 6.4, 0.45);
  const lightDotGeo = new THREE.SphereGeometry(0.24, 6, 5);

  for (const [sx, sz] of legCorners) {
    const ped = new THREE.Mesh(pedestalGeo, stoneMat);
    ped.position.set(sx * legSpread, 1.2, sz * legSpread);
    tower.add(ped);

    const lowerLeg = new THREE.Mesh(lowerLegGeo, ironMat);
    lowerLeg.position.set(sx * 7.4, 8.0, sz * 7.4);
    lowerLeg.rotation.z = sx * 0.29;
    lowerLeg.rotation.x = -sz * 0.29;
    tower.add(lowerLeg);

    const midLeg = new THREE.Mesh(midLegGeo, warmIronMat);
    midLeg.position.set(sx * 3.9, 21.8, sz * 3.9);
    midLeg.rotation.z = sx * 0.19;
    midLeg.rotation.x = -sz * 0.19;
    tower.add(midLeg);

    const brace = new THREE.Mesh(strutGeo, warmIronMat);
    brace.position.set(sx * 5.4, 12.0, sz * 5.4);
    brace.rotation.z = -sx * 0.65;
    brace.rotation.x = sz * 0.65;
    tower.add(brace);

    // Warm Parisian tower string-light clusters ascending the legs & spire
    for (const ly of [6.5, 11.2, 19.2, 24.5]) {
      const factor = ly < 15 ? 0.68 : 0.35;
      const bulb = new THREE.Mesh(lightDotGeo, sparkleMat);
      bulb.position.set(sx * legSpread * factor, ly, sz * legSpread * factor);
      tower.add(bulb);
    }
  }

  // Iconic base arches spanning the 4 faces between the lower legs + warm under-arch illumination
  const archSpanGeo = new THREE.BoxGeometry(12.2, 1.45, 1.25);
  const archLightGeo = new THREE.BoxGeometry(10.8, 0.22, 1.32);
  for (const zSign of [-1, 1]) {
    const arch = new THREE.Mesh(archSpanGeo, warmIronMat);
    arch.position.set(0, 10.2, zSign * 6.6);
    const archLight = new THREE.Mesh(archLightGeo, glowMat);
    archLight.position.set(0, 9.6, zSign * 6.6);
    tower.add(arch, archLight);
  }
  const archSpanSideGeo = new THREE.BoxGeometry(1.25, 1.45, 12.2);
  const archLightSideGeo = new THREE.BoxGeometry(1.32, 0.22, 10.8);
  for (const xSign of [-1, 1]) {
    const arch = new THREE.Mesh(archSpanSideGeo, warmIronMat);
    arch.position.set(xSign * 6.6, 10.2, 0);
    const archLight = new THREE.Mesh(archLightSideGeo, glowMat);
    archLight.position.set(xSign * 6.6, 9.6, 0);
    tower.add(arch, archLight);
  }

  // 1st Observation Deck (y = 14.8m) + twin golden Parisian gallery light bands
  const deck1 = new THREE.Mesh(new THREE.BoxGeometry(12.6, 1.55, 12.6), ironMat);
  deck1.position.set(0, 14.8, 0);
  tower.add(deck1);

  const deck1GlowTop = new THREE.Mesh(new THREE.BoxGeometry(12.88, 0.34, 12.88), glowMat);
  deck1GlowTop.position.set(0, 15.25, 0);
  const deck1GlowBot = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.22, 12.8), sparkleMat);
  deck1GlowBot.position.set(0, 14.25, 0);
  tower.add(deck1GlowTop, deck1GlowBot);

  // 2nd Observation Deck (y = 28.6m) + golden gallery band
  const deck2 = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.25, 7.6), ironMat);
  deck2.position.set(0, 28.6, 0);
  tower.add(deck2);

  const deck2Glow = new THREE.Mesh(new THREE.BoxGeometry(7.88, 0.34, 7.88), glowMat);
  deck2Glow.position.set(0, 28.95, 0);
  tower.add(deck2Glow);

  // Upper Tapered Spire (y = 29..53m) with warm evening light ribs
  const spireLower = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2.7, 13.8, 4), warmIronMat);
  spireLower.position.set(0, 35.8, 0);
  spireLower.rotation.y = Math.PI * 0.25;
  tower.add(spireLower);

  const spireMidBand = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.35, 3.4), glowMat);
  spireMidBand.position.set(0, 41.8, 0);
  tower.add(spireMidBand);

  const spireUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 1.24, 10.2, 4), ironMat);
  spireUpper.position.set(0, 47.4, 0);
  spireUpper.rotation.y = Math.PI * 0.25;
  tower.add(spireUpper);

  // 3rd Summit Platform (y = 52.8m) + Illuminated Lantern Crown + Antenna Mast + Beacon
  const summitDeck = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.95, 3.0), ironMat);
  summitDeck.position.set(0, 52.8, 0);
  tower.add(summitDeck);

  const lanternCrown = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, 1.85, 8), beaconMat);
  lanternCrown.position.set(0, 54.1, 0);
  tower.add(lanternCrown);

  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.24, 7.5, 6), ironMat);
  antenna.position.set(0, 58.6, 0);
  tower.add(antenna);

  const beaconTip = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 6), beaconMat);
  beaconTip.position.set(0, 62.5, 0);
  tower.add(beaconTip);

  return tower;
}

function buildChampDeMarsParkBase(): THREE.Group {
  const park = new THREE.Group();
  park.name = 'paris_champ_de_mars_park';

  const lawnMat = new THREE.MeshLambertMaterial({ color: 0x3b6e3f });
  const hedgeMat = new THREE.MeshLambertMaterial({ color: 0x244f2c });
  const hedgeTrimMat = new THREE.MeshLambertMaterial({ color: 0x2e6137 });
  const gravelMat = new THREE.MeshLambertMaterial({ color: 0xdccdb6 });
  const stoneCurbMat = new THREE.MeshLambertMaterial({ color: 0xded2be });
  const ironGreenMat = new THREE.MeshLambertMaterial({ color: 0x1b4332 });
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5c4033 });
  const foliageMat = new THREE.MeshLambertMaterial({ color: 0x36643a });
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe49e });

  // Grounded Champ-de-Mars esplanade terrace stretching from North arena edge (-72m) behind Eiffel Tower (-96m)
  const parkBase = new THREE.Mesh(new THREE.BoxGeometry(148, 1.4, 62), stoneCurbMat);
  parkBase.position.set(0, -0.75, -103);
  park.add(parkBase);

  // Two symmetric emerald lawn parterres flanking the central gravel promenade
  const lawnGeo = new THREE.BoxGeometry(44, 0.16, 48);
  for (const sx of [-1, 1]) {
    const lawn = new THREE.Mesh(lawnGeo, lawnMat);
    lawn.position.set(sx * 36, 0.04, -99);
    park.add(lawn);

    // Trimmed boxwood perimeter hedges framing each parterre
    const hedgeFront = new THREE.Mesh(new THREE.BoxGeometry(43, 1.1, 1.5), hedgeMat);
    hedgeFront.position.set(sx * 36, 0.55, -76);
    const hedgeSide = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 46), hedgeTrimMat);
    hedgeSide.position.set(sx * 14.5, 0.55, -99);
    const hedgeBack = new THREE.Mesh(new THREE.BoxGeometry(43, 1.1, 1.5), hedgeMat);
    hedgeBack.position.set(sx * 36, 0.55, -122);
    park.add(hedgeFront, hedgeSide, hedgeBack);
  }

  // Central gravel promenade leading straight under the Eiffel Tower arches
  const promenade = new THREE.Mesh(new THREE.BoxGeometry(26, 0.12, 58), gravelMat);
  promenade.position.set(0, 0.02, -99);
  park.add(promenade);

  // Low clipped parterre hedges directly around the 4 stone Eiffel Tower pedestals
  const towerBed = new THREE.Mesh(new THREE.BoxGeometry(28, 0.45, 28), hedgeMat);
  towerBed.position.set(0, 0.22, -96);
  park.add(towerBed);

  // Chestnut avenue trees & park lanterns flanking the Champ-de-Mars promenade
  const trunkGeo = new THREE.CylinderGeometry(0.32, 0.44, 3.1, 7);
  const canopyGeo = new THREE.SphereGeometry(2.15, 8, 7);
  const bollardGeo = new THREE.CylinderGeometry(0.16, 0.22, 1.4, 7);
  const orbGeo = new THREE.SphereGeometry(0.26, 7, 6);

  for (const zPos of [-77, -84, -91, -108, -116]) {
    for (const sx of [-1, 1]) {
      const tx = sx * 17.0;
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.set(tx, 1.55, zPos);
      const canopy = new THREE.Mesh(canopyGeo, foliageMat);
      canopy.scale.set(1.0, 1.15, 1.0);
      canopy.position.set(tx, 4.0, zPos);
      park.add(trunk, canopy);

      const post = new THREE.Mesh(bollardGeo, ironGreenMat);
      post.position.set(sx * 12.2, 0.7, zPos);
      const orb = new THREE.Mesh(orbGeo, lampGlowMat);
      orb.position.set(sx * 12.2, 1.58, zPos);
      park.add(post, orb);
    }
  }

  // Ornate wrought-iron Champ-de-Mars park gate fence along the North arena edge (z = -72.4)
  const gatePlinth = new THREE.Mesh(new THREE.BoxGeometry(46, 0.55, 0.7), stoneCurbMat);
  gatePlinth.position.set(0, 0.27, -72.4);
  park.add(gatePlinth);
  const barGeo = new THREE.BoxGeometry(0.1, 1.35, 0.1);
  for (let gx = -22; gx <= 22; gx += 1.6) {
    const bar = new THREE.Mesh(barGeo, ironGreenMat);
    bar.position.set(gx, 1.1, -72.4);
    park.add(bar);
  }
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(46, 0.12, 0.16), ironGreenMat);
  topRail.position.set(0, 1.78, -72.4);
  park.add(topRail);

  return park;
}

function buildParisianStreetlamp(
  x: number,
  z: number,
  postGeo: THREE.CylinderGeometry,
  baseGeo: THREE.CylinderGeometry,
  armGeo: THREE.BoxGeometry,
  lanternGeo: THREE.CylinderGeometry,
  capGeo: THREE.ConeGeometry,
  ironGreenMat: THREE.Material,
  lampGlowMat: THREE.Material
): THREE.Group {
  const lamp = new THREE.Group();
  lamp.position.set(x, 0, z);

  const base = new THREE.Mesh(baseGeo, ironGreenMat);
  base.position.y = 0.42;
  const post = new THREE.Mesh(postGeo, ironGreenMat);
  post.position.y = 2.05;
  const arm = new THREE.Mesh(armGeo, ironGreenMat);
  arm.position.y = 3.55;
  const lantern = new THREE.Mesh(lanternGeo, lampGlowMat);
  lantern.position.y = 3.92;
  const cap = new THREE.Mesh(capGeo, ironGreenMat);
  cap.position.y = 4.32;

  lamp.add(base, post, arm, lantern, cap);
  return lamp;
}

/**
 * Builds the iconic Parisian skyline & street-level landmark group:
 * - Champ-de-Mars park & hedge base grounding the Eiffel Tower at (0, 0, -96)
 * - Towering Eiffel Tower lattice silhouette with warm Parisian deck & leg lights
 * - Haussmann mansard rooftop silhouette framing N/E/W/S horizons + Sacre-Coeur basilica
 * - Classic dark-green Parisian streetlamps & bistro awning trim along the North Eiffel gate
 *
 * All meshes have raycast disabled so they act as pure atmospheric/architectural framing.
 */
export function createParisLandmarkGroup(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'paris_landmark_group';

  // 1. Champ-de-Mars Park & Hedge Base + Towering Illuminated Eiffel Tower
  root.add(buildChampDeMarsParkBase());
  const eiffel = buildEiffelTower();
  eiffel.scale.setScalar(1.24);
  eiffel.position.set(0, 0, -96);
  root.add(eiffel);

  // 2. Haussmann Mansard Rooftops Skyline Ring + Warm Lit Parisian Windows + Sacre-Coeur Dome
  const distantPalettes = [
    new THREE.MeshLambertMaterial({ color: 0xeae0d0 }), // warm Lutetian cream
    new THREE.MeshLambertMaterial({ color: 0xe3cca6 }), // honey Parisian ochre
    new THREE.MeshLambertMaterial({ color: 0xe3c5bb }), // soft Montmartre rose-blush
    new THREE.MeshLambertMaterial({ color: 0xd9cbb5 }), // warm sandstone beige
    new THREE.MeshLambertMaterial({ color: 0xd1d7c9 }), // muted Parisian sage-stone
  ];
  const distantCorniceMat = new THREE.MeshLambertMaterial({ color: 0xf1e8da });
  const distantMansardMat = new THREE.MeshLambertMaterial({ color: 0x677b8f });
  const distantMansardTopMat = new THREE.MeshLambertMaterial({ color: 0x7c90a4 });
  const warmWinMat = new THREE.MeshBasicMaterial({ color: 0xffe4a8 });
  const windowFrameMat = new THREE.MeshLambertMaterial({ color: 0x525c68 });
  const chimneyMat = new THREE.MeshLambertMaterial({ color: 0xb67b5e });
  const sacreCoeurMat = new THREE.MeshLambertMaterial({
    color: 0xf4ece0,
    emissive: 0x6b523e,
    emissiveIntensity: 0.22,
  });

  const skylineBlocks: ReadonlyArray<{ x: number; z: number; w: number; h: number; d: number }> = [
    // Flanking the Champ-de-Mars park outside the 72m northern perimeter
    { x: -72, z: -90, w: 22, h: 15.5, d: 18 },
    { x: -46, z: -94, w: 20, h: 14.0, d: 16 },
    { x: 46, z: -94, w: 20, h: 14.5, d: 16 },
    { x: 72, z: -90, w: 22, h: 16.0, d: 18 },
    // West & East Haussmann boulevard blocks outside +-72m perimeter
    { x: -92, z: -52, w: 18, h: 14.5, d: 28 },
    { x: -92, z: -18, w: 18, h: 15.5, d: 30 },
    { x: -92, z: 18, w: 18, h: 14.0, d: 28 },
    { x: -92, z: 52, w: 18, h: 15.0, d: 26 },
    { x: 92, z: -52, w: 18, h: 15.0, d: 28 },
    { x: 92, z: -18, w: 18, h: 16.0, d: 30 },
    { x: 92, z: 18, w: 18, h: 14.0, d: 28 },
    { x: 92, z: 52, w: 18, h: 15.0, d: 26 },
    // South Montmartre skyline blocks outside +72m perimeter
    { x: -52, z: 90, w: 30, h: 15.0, d: 18 },
    { x: 0, z: 92, w: 36, h: 16.5, d: 18 },
    { x: 52, z: 90, w: 30, h: 15.0, d: 18 },
  ];

  for (let i = 0; i < skylineBlocks.length; i++) {
    const blk = skylineBlocks[i];
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(blk.w, blk.h, blk.d),
      distantPalettes[i % distantPalettes.length]
    );
    body.position.set(blk.x, blk.h * 0.5 - 0.5, blk.z);

    // Warm stone cornice molding separating facade from mansard roof
    const cornice = new THREE.Mesh(
      new THREE.BoxGeometry(blk.w + 0.7, 0.55, blk.d + 0.7),
      distantCorniceMat
    );
    cornice.position.set(blk.x, blk.h - 0.35, blk.z);

    // Soft Parisian blue-slate two-tier tapered mansard roof + terracotta chimney pots
    const roofLower = new THREE.Mesh(
      new THREE.BoxGeometry(blk.w + 0.25, 1.85, blk.d + 0.25),
      distantMansardMat
    );
    roofLower.position.set(blk.x, blk.h + 0.8, blk.z);

    const roofUpper = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(4, blk.w - 2.6), 1.35, Math.max(4, blk.d - 2.6)),
      distantMansardTopMat
    );
    roofUpper.position.set(blk.x, blk.h + 2.35, blk.z);

    const chimneyA = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.9, 1.1), chimneyMat);
    chimneyA.position.set(blk.x + blk.w * 0.24, blk.h + 3.4, blk.z);
    const chimneyB = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.5, 0.95), chimneyMat);
    chimneyB.position.set(blk.x - blk.w * 0.22, blk.h + 3.2, blk.z);

    // Exterior warm lit Parisian apartment window rows + subtle balcony string-courses
    const winBandTop = new THREE.Mesh(
      new THREE.BoxGeometry(blk.w + 0.14, 1.05, blk.d + 0.14),
      warmWinMat
    );
    winBandTop.position.set(blk.x, blk.h * 0.78, blk.z);

    const winBandMid = new THREE.Mesh(
      new THREE.BoxGeometry(blk.w + 0.12, 0.95, blk.d + 0.12),
      windowFrameMat
    );
    winBandMid.position.set(blk.x, blk.h * 0.56, blk.z);

    const balconyBand = new THREE.Mesh(
      new THREE.BoxGeometry(blk.w + 0.45, 0.35, blk.d + 0.45),
      distantCorniceMat
    );
    balconyBand.position.set(blk.x, blk.h * 0.67, blk.z);

    root.add(body, cornice, roofLower, roofUpper, chimneyA, chimneyB, winBandTop, winBandMid, balconyBand);
  }

  // Sacre-Coeur White-Domed Basilica Silhouette on the distant NE Montmartre hill
  const basilica = new THREE.Group();
  basilica.name = 'paris_sacre_coeur_silhouette';
  basilica.position.set(84, 3.5, -86);
  basilica.scale.setScalar(1.25);
  const basilicaBase = new THREE.Mesh(new THREE.BoxGeometry(13, 8, 9), sacreCoeurMat);
  basilicaBase.position.y = 4.0;
  const mainDome = new THREE.Mesh(new THREE.SphereGeometry(3.5, 10, 8), sacreCoeurMat);
  mainDome.scale.set(1.0, 1.38, 1.0);
  mainDome.position.set(0, 9.8, 0);
  const sideDomeL = new THREE.Mesh(new THREE.SphereGeometry(1.8, 8, 6), sacreCoeurMat);
  sideDomeL.scale.set(1.0, 1.25, 1.0);
  sideDomeL.position.set(-4.4, 8.6, 0);
  const sideDomeR = new THREE.Mesh(new THREE.SphereGeometry(1.8, 8, 6), sacreCoeurMat);
  sideDomeR.scale.set(1.0, 1.25, 1.0);
  sideDomeR.position.set(4.4, 8.6, 0);
  basilica.add(basilicaBase, mainDome, sideDomeL, sideDomeR);
  root.add(basilica);

  // 3. Classic Dark-Green Parisian Streetlamps framing the North Eiffel Gate & outer boulevard corners
  const ironGreenMat = new THREE.MeshLambertMaterial({ color: 0x1b4332 });
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe49e });
  const postGeo = new THREE.CylinderGeometry(0.08, 0.11, 3.3, 8);
  const baseGeo = new THREE.CylinderGeometry(0.18, 0.26, 0.85, 8);
  const armGeo = new THREE.BoxGeometry(0.52, 0.1, 0.12);
  const lanternGeo = new THREE.CylinderGeometry(0.22, 0.15, 0.58, 6);
  const capGeo = new THREE.ConeGeometry(0.26, 0.28, 6);

  const lampPositions: ReadonlyArray<[number, number]> = [
    // Flanking the 48m North Eiffel-view Boulevard gate
    [gridToWorldX(11.6), gridToWorldZ(0.45)],
    [gridToWorldX(23.4), gridToWorldZ(0.45)],
    // Outer Boulevard corners
    [gridToWorldX(1.6), gridToWorldZ(1.6)],
    [gridToWorldX(33.4), gridToWorldZ(1.6)],
    [gridToWorldX(1.6), gridToWorldZ(33.4)],
    [gridToWorldX(33.4), gridToWorldZ(33.4)],
    // South Boulevard promenades
    [gridToWorldX(12.0), gridToWorldZ(34.3)],
    [gridToWorldX(23.0), gridToWorldZ(34.3)],
  ];

  for (const [lx, lz] of lampPositions) {
    root.add(
      buildParisianStreetlamp(
        lx,
        lz,
        postGeo,
        baseGeo,
        armGeo,
        lanternGeo,
        capGeo,
        ironGreenMat,
        lampGlowMat
      )
    );
  }

  // 4. Parisian Bistro Crimson & Gold Valance Trim Banners framing the North Eiffel Gate & South Boulevard
  const bistroCrimsonMat = new THREE.MeshLambertMaterial({ color: 0x8f1d2c });
  const bistroGoldMat = new THREE.MeshLambertMaterial({ color: 0xe6b84c });
  const bannerPositions: ReadonlyArray<{ x: number; z: number; rotY: number }> = [
    { x: gridToWorldX(10.5), z: gridToWorldZ(0.55), rotY: 0 },
    { x: gridToWorldX(24.5), z: gridToWorldZ(0.55), rotY: 0 },
    { x: gridToWorldX(10.5), z: gridToWorldZ(34.45), rotY: Math.PI },
    { x: gridToWorldX(24.5), z: gridToWorldZ(34.45), rotY: Math.PI },
  ];
  const valanceGeo = new THREE.BoxGeometry(3.2, 0.45, 0.36);
  const goldTrimGeo = new THREE.BoxGeometry(3.24, 0.08, 0.38);

  for (const bp of bannerPositions) {
    const banner = new THREE.Group();
    banner.position.set(bp.x, 3.1, bp.z);
    banner.rotation.y = bp.rotY;
    const cloth = new THREE.Mesh(valanceGeo, bistroCrimsonMat);
    const trim = new THREE.Mesh(goldTrimGeo, bistroGoldMat);
    trim.position.y = -0.22;
    banner.add(cloth, trim);
    root.add(banner);
  }

  disableRaycast(root);
  return root;
}
