import type {
  GridTileCode,
  WorldGridBlueprint,
  WorldPropPlacement,
} from '../types/WorldTypes.js';

export function gridToWorldX(gx: number): number {
  return (gx - 9) * 4;
}

export function gridToWorldZ(gz: number): number {
  return (gz - 9) * 4;
}

const W: GridTileCode = 'MANSARD_WALL';
const F: GridTileCode = 'BISTRO_TERRACE';
const P: GridTileCode = 'METRO_PIT';
const R: GridTileCode = 'RIALTO_BRIDGE';
const A: GridTileCode = 'ARCH_CHANDELIER';
const B: GridTileCode = 'BARGE_BRIDGE';
const M: GridTileCode = 'MARKET_AWNING';
const L: GridTileCode = 'LOGGIA_BALCONY';
const K: GridTileCode = 'CREPE_CART';
const H: GridTileCode = 'WELLHEAD';

/**
 * 19x19 Figure-8 Paris Arena (Montmartre Bistro & Art Nouveau Metro)
 * Rows: gz = 0..18 (North to South), Cols: gx = 0..18 (West to East)
 * World tile center: x = (gx - 9) * 4, z = (gz - 9) * 4
 */
const PARIS_TILES: readonly (readonly GridTileCode[])[] = [
  // gx:0  1  2  3  4  5  6  7  8  9 10 11 12 13 14 15 16 17 18
  /* 0 */ [W, W, W, F, F, W, W, W, P, P, P, W, W, W, F, F, W, W, W],
  /* 1 */ [W, W, W, F, F, F, F, F, P, P, P, F, F, F, F, F, F, F, W],
  /* 2 */ [W, W, W, F, F, F, F, F, P, P, P, F, W, W, F, F, W, F, W],
  /* 3 */ [F, F, F, F, F, F, F, F, B, M, B, F, F, F, F, F, W, F, W],
  /* 4 */ [F, F, F, F, K, K, F, F, P, P, P, F, W, W, F, F, W, F, W],
  /* 5 */ [W, F, F, F, K, K, F, F, P, P, P, F, W, W, F, F, W, F, W],
  /* 6 */ [W, L, L, F, K, K, F, F, P, P, P, F, F, F, F, F, F, F, W],
  /* 7 */ [W, L, L, F, F, F, F, F, P, P, P, F, F, F, F, F, F, F, W],
  /* 8 */ [W, L, L, F, F, F, F, R, R, R, R, R, F, F, F, F, F, F, F],
  /* 9 */ [W, L, L, F, F, F, F, R, R, A, R, R, F, F, H, F, F, F, F],
  /*10 */ [W, L, L, F, F, F, F, R, R, R, R, R, F, F, F, F, F, F, F],
  /*11 */ [W, L, L, F, F, F, F, F, P, P, P, F, F, F, F, F, F, F, W],
  /*12 */ [W, L, L, F, K, K, F, F, P, P, P, F, F, F, F, F, F, F, W],
  /*13 */ [W, F, F, F, K, K, F, F, P, P, P, F, W, W, F, F, W, F, W],
  /*14 */ [F, F, F, F, K, K, F, F, P, P, P, F, W, W, F, F, W, F, W],
  /*15 */ [F, F, F, F, F, F, F, F, B, B, B, F, F, F, F, F, W, F, W],
  /*16 */ [W, W, W, F, F, F, F, F, P, P, P, F, W, W, F, F, W, F, W],
  /*17 */ [W, W, W, F, F, F, F, F, P, P, P, F, F, F, F, F, F, F, W],
  /*18 */ [W, W, W, F, F, W, W, W, P, P, P, W, W, W, F, F, W, W, W],
];

const PARIS_PROPS: readonly WorldPropPlacement[] = [
  // 4 Belle Epoque street & arch chandelier lanterns
  { id: 'paris_chandelier_boulevard', kind: 'chandelier', gx: 9, gz: 9, y: 5.5 },
  { id: 'paris_chandelier_bistro', kind: 'chandelier', gx: 4, gz: 9, y: 5.2 },
  { id: 'paris_chandelier_tertre', kind: 'chandelier', gx: 14, gz: 9, y: 5.2 },
  { id: 'paris_chandelier_mansard_ne', kind: 'chandelier', gx: 14, gz: 3, y: 5.0 },

  // 8 angled Parisian cafe mirror ricochet targets
  { id: 'paris_sign_nw_lane', kind: 'guild_sign', gx: 3, gz: 2, y: 2.2, yaw: Math.PI * 0.25 },
  { id: 'paris_sign_sw_lane', kind: 'guild_sign', gx: 3, gz: 16, y: 2.2, yaw: -Math.PI * 0.25 },
  { id: 'paris_sign_west_bridge_n', kind: 'guild_sign', gx: 6, gz: 7, y: 2.2, yaw: Math.PI * 0.25 },
  { id: 'paris_sign_west_bridge_s', kind: 'guild_sign', gx: 6, gz: 11, y: 2.2, yaw: -Math.PI * 0.25 },
  { id: 'paris_sign_east_bridge_n', kind: 'guild_sign', gx: 12, gz: 7, y: 2.2, yaw: -Math.PI * 0.25 },
  { id: 'paris_sign_east_bridge_s', kind: 'guild_sign', gx: 12, gz: 11, y: 2.2, yaw: Math.PI * 0.25 },
  { id: 'paris_sign_ne_corner', kind: 'guild_sign', gx: 15, gz: 1, y: 2.2, yaw: -Math.PI * 0.75 },
  { id: 'paris_sign_se_corner', kind: 'guild_sign', gx: 15, gz: 17, y: 2.2, yaw: Math.PI * 0.75 },

  // 4 Montmartre Bronze Bells flanking the Metro Pit & crossings
  { id: 'paris_bell_metro_nw', kind: 'bronze_bell', gx: 7, gz: 8, y: 1.8 },
  { id: 'paris_bell_metro_se', kind: 'bronze_bell', gx: 11, gz: 10, y: 1.8 },
  { id: 'paris_bell_footbridge_w', kind: 'bronze_bell', gx: 7, gz: 15, y: 1.5 },
  { id: 'paris_bell_canopy_e', kind: 'bronze_bell', gx: 11, gz: 3, y: 1.5 },

  // 6 Champagne & Crepe Kegs (fizz_cooler)
  { id: 'paris_keg_footbridge_c', kind: 'fizz_cooler', gx: 9, gz: 15, y: 0.6 },
  { id: 'paris_keg_footbridge_e', kind: 'fizz_cooler', gx: 10, gz: 15, y: 0.6 },
  { id: 'paris_keg_bistro_n', kind: 'fizz_cooler', gx: 3, gz: 7, y: 0.0 },
  { id: 'paris_keg_bistro_s', kind: 'fizz_cooler', gx: 6, gz: 12, y: 0.0 },
  { id: 'paris_keg_tertre_n', kind: 'fizz_cooler', gx: 13, gz: 8, y: 0.0 },
  { id: 'paris_keg_tertre_s', kind: 'fizz_cooler', gx: 15, gz: 10, y: 0.0 },
];

export const PARIS_MAP_BLUEPRINT: WorldGridBlueprint = {
  id: 'paris',
  title: 'PARIS',
  subtitle: 'MONTMARTRE BISTRO & METRO',
  gridSize: 19,
  tileSize: 4,
  halfSize: 38,
  tiles: PARIS_TILES,
  props: PARIS_PROPS,
  atmosphere: {
    skyColor: 0xd98a6c,
    fogColor: 0xc97b63,
    fogDensity: 0.012,
    sunColor: 0xffd194,
    sunIntensity: 1.3,
    hemiSky: 0xffcfa3,
    hemiGround: 0x4a3f55,
  },
};
