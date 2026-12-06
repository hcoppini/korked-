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
const Y: GridTileCode = 'FLYING_BUTTRESS';
const F: GridTileCode = 'MARBLE_PLAZA';
const D: GridTileCode = 'ABYSS_DROP';
const R: GridTileCode = 'RIALTO_BRIDGE';
const A: GridTileCode = 'ARCH_CHANDELIER';
const B: GridTileCode = 'BARGE_BRIDGE';
const M: GridTileCode = 'MARKET_AWNING';
const T: GridTileCode = 'BELL_TOWER';
const L: GridTileCode = 'ALTAR_DAIS';

/**
 * 19x19 Figure-8 Cathedral Plaza Arena (Grand Duomo Rooftops)
 * Rows: gz = 0..18 (North to South), Cols: gx = 0..18 (West to East)
 * World tile center: x = (gx - 9) * 4, z = (gz - 9) * 4
 */
const CATHEDRAL_TILES: readonly (readonly GridTileCode[])[] = [
  // gx:0  1  2  3  4  5  6  7  8  9 10 11 12 13 14 15 16 17 18
  /* 0 */ [W, W, W, F, F, D, D, W, D, D, D, W, D, D, F, F, W, W, W],
  /* 1 */ [W, W, W, F, F, F, F, F, D, D, D, F, F, F, F, F, F, F, W],
  /* 2 */ [W, W, W, F, F, Y, F, F, D, D, D, F, Y, Y, F, F, W, F, W],
  /* 3 */ [F, F, F, F, F, F, F, F, R, R, R, F, F, F, F, F, W, F, W],
  /* 4 */ [F, F, F, F, M, M, F, F, D, D, D, F, Y, W, F, F, W, F, W],
  /* 5 */ [D, F, F, F, M, M, F, F, D, D, D, F, W, W, F, F, W, F, D],
  /* 6 */ [D, T, T, F, M, M, F, F, D, D, D, F, F, F, F, F, F, F, D],
  /* 7 */ [W, T, T, F, F, F, F, F, D, D, D, F, F, F, F, F, F, F, W],
  /* 8 */ [W, T, T, F, F, F, F, L, L, L, L, L, F, F, F, F, F, F, F],
  /* 9 */ [W, T, T, F, F, F, F, L, L, A, L, L, F, F, F, F, F, F, F],
  /*10 */ [W, T, T, F, F, F, F, L, L, L, L, L, F, F, F, F, F, F, F],
  /*11 */ [W, T, T, F, F, F, F, F, D, D, D, F, F, F, F, F, F, F, W],
  /*12 */ [D, T, T, F, M, M, F, F, D, D, D, F, F, F, F, F, F, F, D],
  /*13 */ [D, F, F, F, M, M, F, F, D, D, D, F, W, W, F, F, W, F, D],
  /*14 */ [F, F, F, F, M, M, F, F, D, D, D, F, Y, W, F, F, W, F, W],
  /*15 */ [F, F, F, F, F, F, F, F, B, B, B, F, F, F, F, F, W, F, W],
  /*16 */ [W, W, W, F, F, Y, F, F, D, D, D, F, Y, Y, F, F, W, F, W],
  /*17 */ [W, W, W, F, F, F, F, F, D, D, D, F, F, F, F, F, F, F, W],
  /*18 */ [W, W, W, F, F, D, D, W, D, D, D, W, D, D, F, F, W, W, W],
];

const CATHEDRAL_PROPS: readonly WorldPropPlacement[] = [
  // 4 stained-glass rose lanterns
  { id: 'cathedral_chandelier_altar', kind: 'chandelier', gx: 9, gz: 9, y: 5.5 },
  { id: 'cathedral_chandelier_cloister', kind: 'chandelier', gx: 4, gz: 9, y: 5.2 },
  { id: 'cathedral_chandelier_apse', kind: 'chandelier', gx: 14, gz: 9, y: 5.2 },
  { id: 'cathedral_chandelier_reliquary_ne', kind: 'chandelier', gx: 14, gz: 3, y: 5.0 },

  // 8 gilded reliquary mirror ricochet targets
  { id: 'cathedral_sign_nw_lane', kind: 'guild_sign', gx: 3, gz: 2, y: 2.2, yaw: Math.PI * 0.25 },
  { id: 'cathedral_sign_sw_lane', kind: 'guild_sign', gx: 3, gz: 16, y: 2.2, yaw: -Math.PI * 0.25 },
  { id: 'cathedral_sign_west_nave_n', kind: 'guild_sign', gx: 6, gz: 7, y: 2.2, yaw: Math.PI * 0.25 },
  { id: 'cathedral_sign_west_nave_s', kind: 'guild_sign', gx: 6, gz: 11, y: 2.2, yaw: -Math.PI * 0.25 },
  { id: 'cathedral_sign_east_nave_n', kind: 'guild_sign', gx: 12, gz: 7, y: 2.2, yaw: -Math.PI * 0.25 },
  { id: 'cathedral_sign_east_nave_s', kind: 'guild_sign', gx: 12, gz: 11, y: 2.2, yaw: Math.PI * 0.25 },
  { id: 'cathedral_sign_ne_corner', kind: 'guild_sign', gx: 15, gz: 1, y: 2.2, yaw: -Math.PI * 0.75 },
  { id: 'cathedral_sign_se_corner', kind: 'guild_sign', gx: 15, gz: 17, y: 2.2, yaw: Math.PI * 0.75 },

  // 5 giant swinging Cathedral Bells positioned beside ABYSS_DROP chasms
  { id: 'cathedral_bell_nave_nw', kind: 'bronze_bell', gx: 7, gz: 7, y: 1.8 },
  { id: 'cathedral_bell_nave_se', kind: 'bronze_bell', gx: 11, gz: 11, y: 1.8 },
  { id: 'cathedral_bell_basilica_w', kind: 'bronze_bell', gx: 7, gz: 15, y: 1.5 },
  { id: 'cathedral_bell_buttress_e', kind: 'bronze_bell', gx: 11, gz: 3, y: 1.5 },
  { id: 'cathedral_bell_outer_n', kind: 'bronze_bell', gx: 6, gz: 1, y: 1.6 },

  // 6 Sacramental Reserve Kegs (fizz_cooler)
  { id: 'cathedral_keg_basilica_c', kind: 'fizz_cooler', gx: 9, gz: 15, y: 0.6 },
  { id: 'cathedral_keg_basilica_e', kind: 'fizz_cooler', gx: 10, gz: 15, y: 0.6 },
  { id: 'cathedral_keg_cloister_n', kind: 'fizz_cooler', gx: 3, gz: 7, y: 0.0 },
  { id: 'cathedral_keg_cloister_s', kind: 'fizz_cooler', gx: 6, gz: 12, y: 0.0 },
  { id: 'cathedral_keg_apse_n', kind: 'fizz_cooler', gx: 13, gz: 8, y: 0.0 },
  { id: 'cathedral_keg_apse_s', kind: 'fizz_cooler', gx: 15, gz: 10, y: 0.0 },
];

export const CATHEDRAL_MAP_BLUEPRINT: WorldGridBlueprint = {
  id: 'cathedral',
  title: 'CATHEDRAL PLAZA',
  subtitle: 'GRAND DUOMO ROOFTOPS',
  gridSize: 19,
  tileSize: 4,
  halfSize: 38,
  tiles: CATHEDRAL_TILES,
  props: CATHEDRAL_PROPS,
  atmosphere: {
    skyColor: 0x3b4252,
    fogColor: 0x434c5e,
    fogDensity: 0.011,
    sunColor: 0xffe89e,
    sunIntensity: 1.55,
    hemiSky: 0xd8dee9,
    hemiGround: 0x2e3440,
  },
};
