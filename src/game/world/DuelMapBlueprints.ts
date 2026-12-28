import type {
  GridTileCode,
  MpBlueprintSpawn,
  WorldGridBlueprint,
  WorldPropPlacement,
} from '../types/WorldTypes.js';
import type { MpMapId } from '../../shared/MultiplayerTypes.js';
import { VENICE_MAP_BLUEPRINT } from './VeniceMapBlueprint.js';
import { PARIS_MAP_BLUEPRINT } from './ParisMapBlueprint.js';
import { NEW_YORK_MAP_BLUEPRINT } from './NewYorkMapBlueprint.js';

export const DUEL_GRID_SIZE = 11;
export const DUEL_TILE_SIZE = 4.0;
export const DUEL_HALF_SIZE = (DUEL_GRID_SIZE * DUEL_TILE_SIZE) / 2; // 22m (44m x 44m)

export function duelGridToWorld(g: number): number {
  return (g - (DUEL_GRID_SIZE - 1) / 2) * DUEL_TILE_SIZE;
}

// Tile shorthands
const CW: GridTileCode = 'CALLE_WALL';
const MW: GridTileCode = 'MANSARD_WALL';
const C: GridTileCode = 'CAMPO_FLOOR';
const F: GridTileCode = 'BISTRO_TERRACE';
const N: GridTileCode = 'CANAL';
const R: GridTileCode = 'RIALTO_BRIDGE';
const M: GridTileCode = 'MARKET_AWNING';
const A: GridTileCode = 'ARCADE_WALL';
const H: GridTileCode = 'WELLHEAD';
const I: GridTileCode = 'CORNER_PILLAR';
const P: GridTileCode = 'METRO_PIT';
const K: GridTileCode = 'CREPE_CART';
const D: GridTileCode = 'ALTAR_DAIS';
const AB: GridTileCode = 'ABYSS_DROP';
const S: GridTileCode = 'SKYBRIDGE';
const V: GridTileCode = 'STEAM_VENT';
const HV: GridTileCode = 'HVAC_UNIT';
const HP: GridTileCode = 'HELIPAD';

const SYMMETRIC_TEAM_SPAWNS: {
  red: readonly MpBlueprintSpawn[];
  blue: readonly MpBlueprintSpawn[];
} = {
  red: [
    { x: -4, y: 0.1, z: -14, yaw: Math.PI },
    { x: 4, y: 0.1, z: -14, yaw: Math.PI },
    { x: -10, y: 0.1, z: -14, yaw: Math.PI * 0.92 },
    { x: 10, y: 0.1, z: -14, yaw: -Math.PI * 0.92 },
  ],
  blue: [
    { x: 4, y: 0.1, z: 14, yaw: 0 },
    { x: -4, y: 0.1, z: 14, yaw: 0 },
    { x: 10, y: 0.1, z: 14, yaw: -0.25 },
    { x: -10, y: 0.1, z: 14, yaw: 0.25 },
  ],
};

const SYMMETRIC_FFA_SPAWNS: readonly MpBlueprintSpawn[] = [
  { x: 0, y: 0.1, z: -14, yaw: Math.PI },
  { x: 0, y: 0.1, z: 14, yaw: 0 },
  { x: -14, y: 0.1, z: -10, yaw: -Math.PI * 0.65 },
  { x: 14, y: 0.1, z: 10, yaw: Math.PI * 0.35 },
  { x: 14, y: 0.1, z: -10, yaw: Math.PI * 0.65 },
  { x: -14, y: 0.1, z: 10, yaw: -Math.PI * 0.35 },
  { x: -14, y: 0.1, z: 0, yaw: -Math.PI * 0.5 },
  { x: 14, y: 0.1, z: 0, yaw: Math.PI * 0.5 },
];

/**
 * 11x11 Compact Venice Courtyard Duel Arena (44m x 44m)
 * Symmetrical Venetian campo split by a narrow canal with twin Rialto bridges,
 * central wellhead island, 4 angled bank-shot walls, and 4 market bounce awnings.
 */
const VENICE_DUEL_TILES: readonly (readonly GridTileCode[])[] = [
  // gx:  0   1   2   3   4   5   6   7   8   9  10
  /* 0 */ [CW, CW, CW, CW, CW, CW, CW, CW, CW, CW, CW],
  /* 1 */ [CW,  C,  C,  C,  C,  C,  C,  C,  C,  C, CW],
  /* 2 */ [CW,  C,  C,  M,  C,  C,  C,  M,  C,  C, CW],
  /* 3 */ [CW,  C,  A,  C,  C,  I,  C,  C,  A,  C, CW],
  /* 4 */ [CW,  C,  C,  C,  I,  C,  I,  C,  C,  C, CW],
  /* 5 */ [CW,  N,  N,  R,  N,  H,  N,  R,  N,  N, CW],
  /* 6 */ [CW,  C,  C,  C,  I,  C,  I,  C,  C,  C, CW],
  /* 7 */ [CW,  C,  A,  C,  C,  I,  C,  C,  A,  C, CW],
  /* 8 */ [CW,  C,  C,  M,  C,  C,  C,  M,  C,  C, CW],
  /* 9 */ [CW,  C,  C,  C,  C,  C,  C,  C,  C,  C, CW],
  /*10 */ [CW, CW, CW, CW, CW, CW, CW, CW, CW, CW, CW],
];

const VENICE_DUEL_PROPS: readonly WorldPropPlacement[] = [
  { id: 'vduel_sign_nw', kind: 'guild_sign', gx: 1, gz: 1, y: 2.2, yaw: Math.PI * 0.25 },
  { id: 'vduel_sign_ne', kind: 'guild_sign', gx: 9, gz: 1, y: 2.2, yaw: -Math.PI * 0.25 },
  { id: 'vduel_sign_sw', kind: 'guild_sign', gx: 1, gz: 9, y: 2.2, yaw: -Math.PI * 0.25 },
  { id: 'vduel_sign_se', kind: 'guild_sign', gx: 9, gz: 9, y: 2.2, yaw: Math.PI * 0.25 },
  { id: 'vduel_bell_w', kind: 'bronze_bell', gx: 2, gz: 4, y: 2.0 },
  { id: 'vduel_bell_e', kind: 'bronze_bell', gx: 8, gz: 6, y: 2.0 },
];

export const VENICE_DUEL_BLUEPRINT: WorldGridBlueprint = {
  id: 'venice_duel',
  title: 'VENICE COURTYARD',
  subtitle: 'Compact 1v1 / 2v2 Canal Campo',
  gridSize: DUEL_GRID_SIZE,
  tileSize: DUEL_TILE_SIZE,
  halfSize: DUEL_HALF_SIZE,
  tiles: VENICE_DUEL_TILES,
  props: VENICE_DUEL_PROPS,
  atmosphere: { ...VENICE_MAP_BLUEPRINT.atmosphere },
  teamSpawns: SYMMETRIC_TEAM_SPAWNS,
  ffaSpawns: [
    { x: 0, y: 0.1, z: -14, yaw: Math.PI },
    { x: 0, y: 0.1, z: 14, yaw: 0 },
    { x: -14, y: 0.1, z: -10, yaw: -Math.PI * 0.65 },
    { x: 14, y: 0.1, z: 10, yaw: Math.PI * 0.35 },
    { x: 14, y: 0.1, z: -10, yaw: Math.PI * 0.65 },
    { x: -14, y: 0.1, z: 10, yaw: -Math.PI * 0.35 },
    { x: -16, y: 0.1, z: -4, yaw: -Math.PI * 0.45 },
    { x: 16, y: 0.1, z: 4, yaw: Math.PI * 0.55 },
  ],
};

/**
 * 11x11 Compact Paris Bistro Alley Duel Arena (44m x 44m)
 * Symmetrical Montmartre limestone square with central raised dais, 45-degree Haussmann
 * bank-shot arcades, crepe carts, and twin side metro updraft vents.
 */
const PARIS_DUEL_TILES: readonly (readonly GridTileCode[])[] = [
  // gx:  0   1   2   3   4   5   6   7   8   9  10
  /* 0 */ [MW, MW, MW, MW, MW, MW, MW, MW, MW, MW, MW],
  /* 1 */ [MW,  C,  C,  C,  C,  C,  C,  C,  C,  C, MW],
  /* 2 */ [MW,  C,  M,  C,  F,  F,  F,  C,  M,  C, MW],
  /* 3 */ [MW,  C,  C,  A,  F,  K,  F,  A,  C,  C, MW],
  /* 4 */ [MW,  C,  F,  F,  I,  F,  I,  F,  F,  C, MW],
  /* 5 */ [MW,  C,  P,  F,  F,  D,  F,  F,  P,  C, MW],
  /* 6 */ [MW,  C,  F,  F,  I,  F,  I,  F,  F,  C, MW],
  /* 7 */ [MW,  C,  C,  A,  F,  K,  F,  A,  C,  C, MW],
  /* 8 */ [MW,  C,  M,  C,  F,  F,  F,  C,  M,  C, MW],
  /* 9 */ [MW,  C,  C,  C,  C,  C,  C,  C,  C,  C, MW],
  /*10 */ [MW, MW, MW, MW, MW, MW, MW, MW, MW, MW, MW],
];

const PARIS_DUEL_PROPS: readonly WorldPropPlacement[] = [
  { id: 'pduel_sign_nw', kind: 'guild_sign', gx: 1, gz: 1, y: 2.25, yaw: Math.PI * 0.25 },
  { id: 'pduel_sign_ne', kind: 'guild_sign', gx: 9, gz: 1, y: 2.25, yaw: -Math.PI * 0.25 },
  { id: 'pduel_sign_sw', kind: 'guild_sign', gx: 1, gz: 9, y: 2.25, yaw: -Math.PI * 0.25 },
  { id: 'pduel_sign_se', kind: 'guild_sign', gx: 9, gz: 9, y: 2.25, yaw: Math.PI * 0.25 },
  { id: 'pduel_bell_n', kind: 'bronze_bell', gx: 3, gz: 4, y: 2.0 },
  { id: 'pduel_bell_s', kind: 'bronze_bell', gx: 7, gz: 6, y: 2.0 },
];

export const PARIS_DUEL_BLUEPRINT: WorldGridBlueprint = {
  id: 'paris_duel',
  title: 'PARIS BISTRO ALLEY',
  subtitle: 'Compact 1v1 / 2v2 Montmartre Square',
  gridSize: DUEL_GRID_SIZE,
  tileSize: DUEL_TILE_SIZE,
  halfSize: DUEL_HALF_SIZE,
  tiles: PARIS_DUEL_TILES,
  props: PARIS_DUEL_PROPS,
  atmosphere: { ...PARIS_MAP_BLUEPRINT.atmosphere },
  teamSpawns: SYMMETRIC_TEAM_SPAWNS,
  ffaSpawns: SYMMETRIC_FFA_SPAWNS,
};

/**
 * 11x11 Compact New York Twin Rooftops Duel Arena (44m x 44m)
 * Two symmetrical Art Deco skyscraper decks separated by a mid-air street canyon,
 * connected by twin iron skybridges and flanked by steam-vent updraft launchers.
 */
const NEW_YORK_DUEL_TILES: readonly (readonly GridTileCode[])[] = [
  // gx:  0   1   2   3   4   5   6   7   8   9  10
  /* 0 */ [AB, AB, AB, AB, AB, AB, AB, AB, AB, AB, AB],
  /* 1 */ [AB,  C,  C,  C,  C, HP,  C,  C,  C,  C, AB],
  /* 2 */ [AB,  C, HV,  C,  C,  C,  C,  C, HV,  C, AB],
  /* 3 */ [AB,  C,  C,  A,  C,  I,  C,  A,  C,  C, AB],
  /* 4 */ [AB,  V,  C,  C,  I,  V,  I,  C,  C,  V, AB],
  /* 5 */ [AB, AB, AB,  S, AB, AB, AB,  S, AB, AB, AB],
  /* 6 */ [AB,  V,  C,  C,  I,  V,  I,  C,  C,  V, AB],
  /* 7 */ [AB,  C,  C,  A,  C,  I,  C,  A,  C,  C, AB],
  /* 8 */ [AB,  C, HV,  C,  C,  C,  C,  C, HV,  C, AB],
  /* 9 */ [AB,  C,  C,  C,  C, HP,  C,  C,  C,  C, AB],
  /*10 */ [AB, AB, AB, AB, AB, AB, AB, AB, AB, AB, AB],
];

const NEW_YORK_DUEL_PROPS: readonly WorldPropPlacement[] = [
  { id: 'nyduel_sign_nw', kind: 'guild_sign', gx: 1, gz: 1, y: 2.3, yaw: Math.PI * 0.25 },
  { id: 'nyduel_sign_ne', kind: 'guild_sign', gx: 9, gz: 1, y: 2.3, yaw: -Math.PI * 0.25 },
  { id: 'nyduel_sign_sw', kind: 'guild_sign', gx: 1, gz: 9, y: 2.3, yaw: -Math.PI * 0.25 },
  { id: 'nyduel_sign_se', kind: 'guild_sign', gx: 9, gz: 9, y: 2.3, yaw: Math.PI * 0.25 },
];

export const NEW_YORK_DUEL_BLUEPRINT: WorldGridBlueprint = {
  id: 'newyork_duel',
  title: 'NY TWIN ROOFTOPS',
  subtitle: 'Compact 1v1 / 2v2 Skyline Showdown',
  gridSize: DUEL_GRID_SIZE,
  tileSize: DUEL_TILE_SIZE,
  halfSize: DUEL_HALF_SIZE,
  tiles: NEW_YORK_DUEL_TILES,
  props: NEW_YORK_DUEL_PROPS,
  atmosphere: { ...NEW_YORK_MAP_BLUEPRINT.atmosphere },
  teamSpawns: SYMMETRIC_TEAM_SPAWNS,
  ffaSpawns: [
    { x: 0, y: 0.1, z: -15, yaw: Math.PI },
    { x: 0, y: 0.1, z: 15, yaw: 0 },
    { x: -14, y: 0.1, z: -14, yaw: -Math.PI * 0.75 },
    { x: 14, y: 0.1, z: 14, yaw: Math.PI * 0.25 },
    { x: 14, y: 0.1, z: -14, yaw: Math.PI * 0.75 },
    { x: -14, y: 0.1, z: 14, yaw: -Math.PI * 0.25 },
  ],
};

export const DUEL_MAP_BLUEPRINTS: Record<'venice_duel' | 'paris_duel' | 'newyork_duel', WorldGridBlueprint> = {
  venice_duel: VENICE_DUEL_BLUEPRINT,
  paris_duel: PARIS_DUEL_BLUEPRINT,
  newyork_duel: NEW_YORK_DUEL_BLUEPRINT,
};

export function getBlueprintByMapId(mapId: MpMapId): WorldGridBlueprint {
  switch (mapId) {
    case 'venice':
      return VENICE_MAP_BLUEPRINT;
    case 'paris':
      return PARIS_MAP_BLUEPRINT;
    case 'newyork':
      return NEW_YORK_MAP_BLUEPRINT;
    case 'venice_duel':
      return VENICE_DUEL_BLUEPRINT;
    case 'paris_duel':
      return PARIS_DUEL_BLUEPRINT;
    case 'newyork_duel':
      return NEW_YORK_DUEL_BLUEPRINT;
  }
}
