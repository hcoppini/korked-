import type {
  GridTileCode,
  WorldGridBlueprint,
  WorldPropPlacement,
} from '../types/WorldTypes.js';

export function gridToWorldX(gx: number): number {
  return (gx - 13) * 4;
}

export function gridToWorldZ(gz: number): number {
  return (gz - 13) * 4;
}

const W: GridTileCode = 'CALLE_WALL';
const F: GridTileCode = 'CAMPO_FLOOR';
const C: GridTileCode = 'CANAL';
const S: GridTileCode = 'CANAL_STEP';
const R: GridTileCode = 'RIALTO_BRIDGE';
const A: GridTileCode = 'ARCH_CHANDELIER';
const G: GridTileCode = 'GONDOLA_PAD';
const B: GridTileCode = 'BARGE_BRIDGE';
const M: GridTileCode = 'MARKET_AWNING';
const L: GridTileCode = 'LOGGIA_BALCONY';
const T: GridTileCode = 'ROOF_TERRACE';
const N: GridTileCode = 'STAIR_N';
const U: GridTileCode = 'STAIR_S';
const E: GridTileCode = 'STAIR_E';
const H: GridTileCode = 'WELLHEAD';

/**
 * 27x27 Open Sunlit Venice Arena (108m x 108m, halfSize = 54m)
 * Rows: gz = 0..26 (North to South), Cols: gx = 0..26 (West to East)
 * World tile center: x = (gx - 13) * 4, z = (gz - 13) * 4
 *
 * Design goals:
 * - Spacious waterfront piazzas & wide 12m Grand Canal (shallow walkable water)
 * - Canal wading steps (S) along both quays so player & pigeons wade in/out freely
 * - Human-scale Venetian palazzi (no claustrophobic canyon walls)
 * - Accessible rooftops & 2nd-floor terraces (L, T) via walkable stairs (N/U/E/Q) & awnings (M)
 */
const VENICE_TILES: readonly (readonly GridTileCode[])[] = [
  // gx:0  1  2  3  4  5  6  7  8  9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26
  /* 0 */ [W, W, F, F, F, F, W, W, F, F, F, F, C, C, C, F, F, F, F, W, W, F, F, F, F, W, W],
  /* 1 */ [W, F, F, F, F, F, F, F, F, F, F, F, C, C, C, F, F, F, F, F, F, F, F, F, F, F, W],
  /* 2 */ [F, F, F, F, F, F, F, F, F, F, F, F, C, C, C, F, F, F, F, F, F, F, F, F, F, F, F],
  /* 3 */ [F, F, F, F, F, F, F, F, F, F, F, S, C, C, C, S, F, F, F, F, F, F, F, F, F, F, F],
  /* 4 */ [F, F, F, F, F, F, F, F, F, F, F, F, C, C, C, F, F, F, F, F, F, T, T, T, F, F, F],
  /* 5 */ [F, F, F, F, F, F, F, F, F, F, F, F, G, G, G, F, F, F, F, F, E, T, T, T, F, F, F],
  /* 6 */ [F, F, F, F, F, F, F, F, F, F, F, F, C, C, C, F, F, F, F, F, F, T, T, T, F, F, F],
  /* 7 */ [F, F, F, F, F, F, F, F, F, F, F, F, C, C, C, F, F, F, F, F, F, N, F, F, F, F, F],
  /* 8 */ [F, F, F, U, U, F, F, F, M, M, F, S, C, C, C, S, F, F, M, F, F, F, F, F, F, F, F],
  /* 9 */ [F, F, F, L, L, F, F, F, M, M, F, S, C, C, C, S, F, F, M, F, F, F, F, F, F, F, F],
  /*10 */ [F, F, F, L, L, F, F, F, F, F, F, F, C, C, C, F, F, F, F, F, F, F, F, F, F, F, F],
  /*11 */ [F, F, F, L, L, F, F, F, F, F, F, F, C, C, C, F, F, W, F, F, F, F, F, F, F, F, F],
  /*12 */ [F, F, F, L, L, F, F, F, W, F, R, R, R, R, R, R, R, W, F, F, F, F, F, F, F, F, F],
  /*13 */ [F, F, F, L, L, F, F, F, W, F, R, R, R, A, R, R, R, F, F, F, H, F, F, F, F, F, F],
  /*14 */ [F, F, F, L, L, F, F, F, F, W, R, R, R, R, R, R, R, F, F, F, F, F, F, F, F, F, F],
  /*15 */ [F, F, F, L, L, F, F, F, F, W, F, F, C, C, C, F, F, F, F, F, F, F, F, F, F, F, F],
  /*16 */ [F, F, F, L, L, F, F, F, F, F, F, F, C, C, C, F, F, F, F, F, F, F, F, F, F, F, F],
  /*17 */ [F, F, F, L, L, F, F, F, M, M, F, S, C, C, C, S, F, F, M, F, F, F, F, F, F, F, F],
  /*18 */ [F, F, F, N, N, F, F, F, M, M, F, S, C, C, C, S, F, F, M, F, F, F, F, F, F, F, F],
  /*19 */ [F, F, F, F, F, F, F, F, F, F, F, F, C, C, C, F, F, F, F, F, F, U, F, F, F, F, F],
  /*20 */ [F, F, F, F, F, F, F, F, F, F, F, F, C, C, C, F, F, F, F, F, F, T, T, T, F, F, F],
  /*21 */ [F, F, F, F, F, F, F, F, F, F, F, F, B, B, B, F, F, F, F, F, E, T, T, T, F, F, F],
  /*22 */ [F, F, F, F, F, F, F, F, F, F, F, F, C, C, C, F, F, F, F, F, F, T, T, T, F, F, F],
  /*23 */ [F, F, F, F, F, F, F, F, F, F, F, S, C, C, C, S, F, F, F, F, F, F, F, F, F, F, F],
  /*24 */ [F, F, F, F, F, F, F, F, F, F, F, F, C, C, C, F, F, F, F, F, F, F, F, F, F, F, F],
  /*25 */ [W, F, F, F, F, F, F, F, F, F, F, F, C, C, C, F, F, F, F, F, F, F, F, F, F, F, W],
  /*26 */ [W, W, F, F, F, F, W, W, F, F, F, F, C, C, C, F, F, F, F, W, W, F, F, F, F, W, W],
];

const VENICE_PROPS: readonly WorldPropPlacement[] = [
  // 4 Murano Glass Chandelier targets (Rialto arch, Mercato, Campo, Belvedere)
  { id: 'venice_chandelier_rialto', kind: 'chandelier', gx: 13, gz: 13, y: 5.5 },
  { id: 'venice_chandelier_mercato', kind: 'chandelier', gx: 6, gz: 13, y: 5.2 },
  { id: 'venice_chandelier_campo', kind: 'chandelier', gx: 20, gz: 13, y: 5.2 },
  { id: 'venice_chandelier_north', kind: 'chandelier', gx: 19, gz: 6, y: 5.0 },

  // 8 angled wrought-iron Guild Sign ricochet mirrors across West Mercato & East Campo
  { id: 'venice_sign_nw', kind: 'guild_sign', gx: 6, gz: 4, y: 2.2, yaw: Math.PI * 0.25 },
  { id: 'venice_sign_sw', kind: 'guild_sign', gx: 6, gz: 22, y: 2.2, yaw: -Math.PI * 0.25 },
  { id: 'venice_sign_west_rialto_n', kind: 'guild_sign', gx: 9, gz: 10, y: 2.2, yaw: Math.PI * 0.25 },
  { id: 'venice_sign_west_rialto_s', kind: 'guild_sign', gx: 9, gz: 16, y: 2.2, yaw: -Math.PI * 0.25 },
  { id: 'venice_sign_east_rialto_n', kind: 'guild_sign', gx: 17, gz: 10, y: 2.2, yaw: -Math.PI * 0.25 },
  { id: 'venice_sign_east_rialto_s', kind: 'guild_sign', gx: 17, gz: 16, y: 2.2, yaw: Math.PI * 0.25 },
  { id: 'venice_sign_ne', kind: 'guild_sign', gx: 19, gz: 4, y: 2.2, yaw: -Math.PI * 0.75 },
  { id: 'venice_sign_se', kind: 'guild_sign', gx: 19, gz: 22, y: 2.2, yaw: Math.PI * 0.75 },

  // 4 Bronze Bell sonic knockback bells along Rialto approaches & terraces
  { id: 'venice_bell_rialto_nw', kind: 'bronze_bell', gx: 10, gz: 11, y: 1.8 },
  { id: 'venice_bell_rialto_se', kind: 'bronze_bell', gx: 16, gz: 15, y: 1.8 },
  { id: 'venice_bell_loggia', kind: 'bronze_bell', gx: 4, gz: 13, y: 4.5 },
  { id: 'venice_bell_belvedere', kind: 'bronze_bell', gx: 22, gz: 5, y: 4.5 },

  // 6 Prosecco Kegs (fizz_cooler): Barge, Mercato, Campo, and Rooftop Terraces
  { id: 'venice_keg_barge_center', kind: 'fizz_cooler', gx: 13, gz: 21, y: 0.0 },
  { id: 'venice_keg_barge_east', kind: 'fizz_cooler', gx: 14, gz: 21, y: 0.0 },
  { id: 'venice_keg_mercato_n', kind: 'fizz_cooler', gx: 6, gz: 8, y: 0.0 },
  { id: 'venice_keg_mercato_s', kind: 'fizz_cooler', gx: 6, gz: 18, y: 0.0 },
  { id: 'venice_keg_campo_n', kind: 'fizz_cooler', gx: 22, gz: 5, y: 2.8 },
  { id: 'venice_keg_campo_s', kind: 'fizz_cooler', gx: 22, gz: 21, y: 2.8 },
];

export const VENICE_MAP_BLUEPRINT: WorldGridBlueprint = {
  id: 'venice',
  title: 'VENICE',
  subtitle: 'GRAND CANAL & RIALTO PIAZZA',
  gridSize: 27,
  tileSize: 4,
  halfSize: 54,
  tiles: VENICE_TILES,
  props: VENICE_PROPS,
  atmosphere: {
    skyColor: 0x7ec8e3,
    fogColor: 0xf4e4c1,
    fogDensity: 0.0042,
    sunColor: 0xfff1d0,
    sunIntensity: 2.25,
    hemiSky: 0xdbeafe,
    hemiGround: 0xa17c5b,
  },
};
