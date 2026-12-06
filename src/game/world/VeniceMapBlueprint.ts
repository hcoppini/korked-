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

const W: GridTileCode = 'CALLE_WALL';
const F: GridTileCode = 'CAMPO_FLOOR';
const C: GridTileCode = 'CANAL';
const R: GridTileCode = 'RIALTO_BRIDGE';
const A: GridTileCode = 'ARCH_CHANDELIER';
const G: GridTileCode = 'GONDOLA_PAD';
const B: GridTileCode = 'BARGE_BRIDGE';
const M: GridTileCode = 'MARKET_AWNING';
const L: GridTileCode = 'LOGGIA_BALCONY';
const H: GridTileCode = 'WELLHEAD';

/**
 * 19x19 Figure-8 Venice Arena (Rialto Canal & Mercato)
 * Rows: gz = 0..18 (North to South), Cols: gx = 0..18 (West to East)
 * World tile center: x = (gx - 9) * 4, z = (gz - 9) * 4
 */
const VENICE_TILES: readonly (readonly GridTileCode[])[] = [
  // gx:0  1  2  3  4  5  6  7  8  9 10 11 12 13 14 15 16 17 18
  /* 0 */ [W, W, W, F, F, W, W, W, C, C, C, W, W, W, F, F, W, W, W],
  /* 1 */ [W, W, W, F, F, F, F, F, C, C, C, F, F, F, F, F, F, F, W],
  /* 2 */ [W, W, W, F, F, F, F, F, C, C, C, F, W, W, F, F, W, F, W],
  /* 3 */ [F, F, F, F, F, F, F, F, G, G, G, F, F, F, F, F, W, F, W],
  /* 4 */ [F, F, F, F, M, M, F, F, C, C, C, F, W, W, F, F, W, F, W],
  /* 5 */ [W, F, F, F, M, M, F, F, C, C, C, F, W, W, F, F, W, F, W],
  /* 6 */ [W, L, L, F, M, M, F, F, C, C, C, F, F, F, F, F, F, F, W],
  /* 7 */ [W, L, L, F, F, F, F, F, C, C, C, F, F, F, F, F, F, F, W],
  /* 8 */ [W, L, L, F, F, F, F, R, R, R, R, R, F, F, F, F, F, F, F],
  /* 9 */ [W, L, L, F, F, F, F, R, R, A, R, R, F, F, H, F, F, F, F],
  /*10 */ [W, L, L, F, F, F, F, R, R, R, R, R, F, F, F, F, F, F, F],
  /*11 */ [W, L, L, F, F, F, F, F, C, C, C, F, F, F, F, F, F, F, W],
  /*12 */ [W, L, L, F, M, M, F, F, C, C, C, F, F, F, F, F, F, F, W],
  /*13 */ [W, F, F, F, M, M, F, F, C, C, C, F, W, W, F, F, W, F, W],
  /*14 */ [F, F, F, F, M, M, F, F, C, C, C, F, W, W, F, F, W, F, W],
  /*15 */ [F, F, F, F, F, F, F, F, B, B, B, F, F, F, F, F, W, F, W],
  /*16 */ [W, W, W, F, F, F, F, F, C, C, C, F, W, W, F, F, W, F, W],
  /*17 */ [W, W, W, F, F, F, F, F, C, C, C, F, F, F, F, F, F, F, W],
  /*18 */ [W, W, W, F, F, W, W, W, C, C, C, W, W, W, F, F, W, W, W],
];

const VENICE_PROPS: readonly WorldPropPlacement[] = [
  // 4 Murano Glass Chandelier targets
  { id: 'venice_chandelier_rialto', kind: 'chandelier', gx: 9, gz: 9, y: 5.5 },
  { id: 'venice_chandelier_mercato', kind: 'chandelier', gx: 4, gz: 9, y: 5.2 },
  { id: 'venice_chandelier_campo', kind: 'chandelier', gx: 14, gz: 9, y: 5.2 },
  { id: 'venice_chandelier_calle_ne', kind: 'chandelier', gx: 14, gz: 4, y: 5.0 },

  // 8 angled wrought-iron Guild Sign ricochet mirrors at L-corners & bridge approaches
  { id: 'venice_sign_nw_lane', kind: 'guild_sign', gx: 3, gz: 2, y: 2.2, yaw: Math.PI * 0.25 },
  { id: 'venice_sign_sw_lane', kind: 'guild_sign', gx: 3, gz: 16, y: 2.2, yaw: -Math.PI * 0.25 },
  { id: 'venice_sign_west_rialto_n', kind: 'guild_sign', gx: 6, gz: 7, y: 2.2, yaw: Math.PI * 0.25 },
  { id: 'venice_sign_west_rialto_s', kind: 'guild_sign', gx: 6, gz: 11, y: 2.2, yaw: -Math.PI * 0.25 },
  { id: 'venice_sign_east_rialto_n', kind: 'guild_sign', gx: 12, gz: 7, y: 2.2, yaw: -Math.PI * 0.25 },
  { id: 'venice_sign_east_rialto_s', kind: 'guild_sign', gx: 12, gz: 11, y: 2.2, yaw: Math.PI * 0.25 },
  { id: 'venice_sign_ne_corner', kind: 'guild_sign', gx: 15, gz: 1, y: 2.2, yaw: -Math.PI * 0.75 },
  { id: 'venice_sign_se_corner', kind: 'guild_sign', gx: 15, gz: 17, y: 2.2, yaw: Math.PI * 0.75 },

  // 4 Bronze Bell sonic knockback bells along Grand Canal edges & crossings
  { id: 'venice_bell_rialto_nw', kind: 'bronze_bell', gx: 7, gz: 8, y: 1.8 },
  { id: 'venice_bell_rialto_se', kind: 'bronze_bell', gx: 11, gz: 10, y: 1.8 },
  { id: 'venice_bell_barge_w', kind: 'bronze_bell', gx: 7, gz: 15, y: 1.5 },
  { id: 'venice_bell_gondola_e', kind: 'bronze_bell', gx: 11, gz: 3, y: 1.5 },

  // 6 Prosecco Kegs (fizz_cooler): 2 on South Cargo Barge, 2 in West Mercato, 2 in East Campo
  { id: 'venice_keg_barge_center', kind: 'fizz_cooler', gx: 9, gz: 15, y: 0.6 },
  { id: 'venice_keg_barge_east', kind: 'fizz_cooler', gx: 10, gz: 15, y: 0.6 },
  { id: 'venice_keg_mercato_n', kind: 'fizz_cooler', gx: 3, gz: 7, y: 0.0 },
  { id: 'venice_keg_mercato_s', kind: 'fizz_cooler', gx: 6, gz: 12, y: 0.0 },
  { id: 'venice_keg_campo_n', kind: 'fizz_cooler', gx: 13, gz: 8, y: 0.0 },
  { id: 'venice_keg_campo_s', kind: 'fizz_cooler', gx: 15, gz: 10, y: 0.0 },
];

export const VENICE_MAP_BLUEPRINT: WorldGridBlueprint = {
  id: 'venice',
  title: 'VENICE',
  subtitle: 'RIALTO CANAL & MERCATO',
  gridSize: 19,
  tileSize: 4,
  halfSize: 38,
  tiles: VENICE_TILES,
  props: VENICE_PROPS,
  atmosphere: {
    skyColor: 0x7ec8e3,
    fogColor: 0xf4e4c1,
    fogDensity: 0.0065,
    sunColor: 0xfff1d0,
    sunIntensity: 2.2,
    hemiSky: 0xdbeafe,
    hemiGround: 0xa17c5b,
  },
};
