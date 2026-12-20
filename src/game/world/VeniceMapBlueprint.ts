import type {
  DistrictId,
  GridTileCode,
  WorldGridBlueprint,
  WorldPropPlacement,
} from '../types/WorldTypes.js';

export function gridToWorldX(gx: number): number {
  return (gx - 17.5) * 4;
}

export function gridToWorldZ(gz: number): number {
  return (gz - 17.5) * 4;
}

export type VenicePlasterTone = 'terracotta' | 'ochre' | 'gold' | 'cream' | 'rose';

export interface VenicePalazzoSpec {
  id: string;
  gx0: number;
  gz0: number;
  gw: number;
  gd: number;
  baseY: number;
  height: number;
  tone: VenicePlasterTone;
  roofStyle: 'hip' | 'gable_x' | 'gable_z' | 'flat_terrace';
  roofHeight?: number;
  hasGroundArcade?: 'n' | 's' | 'e' | 'w' | 'ns' | 'ew';
  hasDormers?: boolean;
  hasChimneys?: boolean;
  walkableRoof?: boolean;
  district: DistrictId;
}

export interface VeniceTerraceSpec {
  id: string;
  gx0: number;
  gz0: number;
  gw: number;
  gd: number;
  topY: number;
  openUnderneath?: boolean;
  balustradeEdges: string; // subset of 'n','s','e','w'
  district: DistrictId;
}

export interface VeniceStairSpec {
  id: string;
  gx0: number;
  gz0: number;
  gw: number;
  gd: number;
  dir: 'N' | 'S' | 'E' | 'W'; // direction you walk to CLIMB UP from startY to endY
  startY: number;
  endY: number;
  balustrade?: boolean;
  district: DistrictId;
}

export interface VeniceBridgeSpec {
  id: string;
  gx0: number;
  gz0: number;
  gw: number;
  gd: number;
  peakY: number;
  westY: number;
  eastY: number;
  style: 'rialto' | 'ponte';
}

export interface VeniceTowerSpec {
  id: string;
  gx0: number;
  gz0: number;
  gw: number;
  gd: number;
  baseY: number;
  height: number;
  tone: VenicePlasterTone;
  hasBelfry: boolean;
}

export interface VeniceMarketStallSpec {
  id: string;
  gx: number;
  gz: number;
  y: number;
  yaw: number;
  color: 'red' | 'teal' | 'olive';
  width?: number;
  depth?: number;
  isBouncePad: boolean;
  hasGlassDisplay?: boolean;
}

export interface VeniceGondolaSpec {
  id: string;
  x: number;
  z: number;
  yaw: number;
}

export interface VeniceArchitecturalLayout {
  palazzi: readonly VenicePalazzoSpec[];
  terraces: readonly VeniceTerraceSpec[];
  stairs: readonly VeniceStairSpec[];
  waterSteps: readonly VeniceStairSpec[];
  bridges: readonly VeniceBridgeSpec[];
  towers: readonly VeniceTowerSpec[];
  stalls: readonly VeniceMarketStallSpec[];
  gondolas: readonly VeniceGondolaSpec[];
  fountain: { gx: number; gz: number; radius: number };
  canalColumnBounds: readonly (readonly [number, number])[]; // length 36: [minGx, maxGx] inclusive per gz row
}

/**
 * 36x36 Venice Architectural Layout Blueprint (144m x 144m, 4m per tile, halfSize = 72m)
 * - Central sinuous walkable Grand Canal spine (WADING_QUAY, zero lethal deep water)
 * - 3 spaced open-arch crossings: North Ponte, Monumental Ponte di Rialto, South Ponte
 * - Solid continuous perimeter palazzi ringing all playable land edges (gx 0..1, 34..35; gz 0..1, 34..35)
 * - 3 intentional +6m flanking balconies (Rialto West, Mercato Balcony, Piazza Loggia)
 * - Open ground-level corner campi & West Bank Mercato / East Bank Grand Sunlit Piazza
 */
export const VENICE_ARCHITECTURE: VeniceArchitecturalLayout = {
  canalColumnBounds: [
    [17, 18], // gz 0
    [17, 18], // gz 1
    [17, 18], // gz 2
    [17, 18], // gz 3
    [17, 18], // gz 4
    [17, 18], // gz 5
    [17, 18], // gz 6
    [17, 18], // gz 7
    [17, 18], // gz 8
    [17, 18], // gz 9
    [17, 18], // gz 10
    [17, 18], // gz 11
    [17, 18], // gz 12
    [17, 18], // gz 13
    [17, 18], // gz 14
    [17, 18], // gz 15
    [17, 18], // gz 16
    [17, 18], // gz 17
    [17, 18], // gz 18
    [17, 18], // gz 19
    [17, 18], // gz 20
    [17, 18], // gz 21
    [17, 18], // gz 22
    [17, 18], // gz 23
    [17, 18], // gz 24
    [17, 18], // gz 25
    [17, 18], // gz 26
    [17, 18], // gz 27
    [17, 18], // gz 28
    [17, 18], // gz 29
    [17, 18], // gz 30
    [17, 18], // gz 31
    [17, 18], // gz 32
    [17, 18], // gz 33
    [17, 18], // gz 34
    [17, 18], // gz 35
  ],

  waterSteps: [
    { id: 'water_step_nw', gx0: 16, gz0: 9, gw: 1, gd: 5, dir: 'W', startY: -0.52, endY: 0.0, district: 'canal' },
    { id: 'water_step_ne', gx0: 19, gz0: 9, gw: 1, gd: 5, dir: 'E', startY: -0.52, endY: 0.0, district: 'canal' },
    { id: 'water_step_sw', gx0: 16, gz0: 21, gw: 1, gd: 5, dir: 'W', startY: -0.52, endY: 0.0, district: 'canal' },
    { id: 'water_step_se', gx0: 19, gz0: 21, gw: 1, gd: 5, dir: 'E', startY: -0.52, endY: 0.0, district: 'canal' },
  ],

  bridges: [
    { id: 'bridge_north', gx0: 14, gz0: 4, gw: 8, gd: 2, peakY: 2.8, westY: 0.0, eastY: 0.0, style: 'ponte' },
    { id: 'bridge_rialto', gx0: 12, gz0: 16, gw: 12, gd: 3, peakY: 6.0, westY: 0.0, eastY: 0.0, style: 'rialto' },
    { id: 'bridge_south', gx0: 14, gz0: 30, gw: 8, gd: 2, peakY: 2.8, westY: 0.0, eastY: 0.0, style: 'ponte' },
  ],

  terraces: [
    // 2 intentional +6m flanking balconies (Mercato & Piazza Loggia)
    { id: 'terrace_mercato_balcony', gx0: 8, gz0: 10, gw: 3, gd: 3, topY: 6.0, openUnderneath: true, balustradeEdges: 'we', district: 'market' },
    { id: 'terrace_piazza_loggia', gx0: 29, gz0: 10, gw: 3, gd: 3, topY: 6.0, openUnderneath: true, balustradeEdges: 'ew', district: 'plaza' },
  ],

  stairs: [
    { id: 'stair_mercato_balcony', gx0: 8, gz0: 7, gw: 2, gd: 3, dir: 'S', startY: 0, endY: 6.0, balustrade: true, district: 'market' },
    { id: 'stair_piazza_loggia', gx0: 29, gz0: 7, gw: 2, gd: 3, dir: 'S', startY: 0, endY: 6.0, balustrade: true, district: 'plaza' },
  ],

  palazzi: [
    // West Perimeter Palazzi (gx0: 0, gw: 2, gz: 0..35 continuous)
    {
      id: 'palazzo_west_01',
      gx0: 0,
      gz0: 0,
      gw: 2,
      gd: 5,
      baseY: 0,
      height: 9.5,
      tone: 'rose',
      roofStyle: 'hip',
      hasChimneys: true,
      district: 'rooftops',
    },
    {
      id: 'palazzo_west_02',
      gx0: 0,
      gz0: 5,
      gw: 2,
      gd: 6,
      baseY: 0,
      height: 11.0,
      tone: 'ochre',
      roofStyle: 'gable_z',
      hasDormers: true,
      hasChimneys: true,
      district: 'rooftops',
    },
    {
      id: 'palazzo_west_03',
      gx0: 0,
      gz0: 11,
      gw: 2,
      gd: 5,
      baseY: 0,
      height: 10.5,
      tone: 'cream',
      roofStyle: 'gable_z',
      hasChimneys: true,
      district: 'market',
    },
    {
      id: 'palazzo_west_04',
      gx0: 0,
      gz0: 16,
      gw: 2,
      gd: 3,
      baseY: 0,
      height: 9.0,
      tone: 'terracotta',
      roofStyle: 'hip',
      district: 'market',
    },
    {
      id: 'palazzo_west_05',
      gx0: 0,
      gz0: 19,
      gw: 2,
      gd: 5,
      baseY: 0,
      height: 10.0,
      tone: 'rose',
      roofStyle: 'gable_z',
      hasChimneys: true,
      district: 'market',
    },
    {
      id: 'palazzo_west_06',
      gx0: 0,
      gz0: 24,
      gw: 2,
      gd: 6,
      baseY: 0,
      height: 11.5,
      tone: 'gold',
      roofStyle: 'gable_z',
      hasDormers: true,
      hasChimneys: true,
      district: 'rooftops',
    },
    {
      id: 'palazzo_west_07',
      gx0: 0,
      gz0: 30,
      gw: 2,
      gd: 6,
      baseY: 0,
      height: 9.5,
      tone: 'ochre',
      roofStyle: 'hip',
      hasChimneys: true,
      district: 'rooftops',
    },

    // East Perimeter Palazzi (gx0: 34, gw: 2, gz: 0..35 continuous, with recessed colonnade)
    {
      id: 'palazzo_east_01',
      gx0: 34,
      gz0: 0,
      gw: 2,
      gd: 6,
      baseY: 0,
      height: 9.0,
      tone: 'terracotta',
      roofStyle: 'hip',
      hasChimneys: true,
      district: 'rooftops',
    },
    {
      id: 'palazzo_east_02',
      gx0: 34,
      gz0: 6,
      gw: 2,
      gd: 7,
      baseY: 0,
      height: 10.5,
      tone: 'cream',
      roofStyle: 'gable_z',
      hasDormers: true,
      district: 'plaza',
    },
    {
      id: 'palazzo_east_colonnade',
      gx0: 33,
      gz0: 13,
      gw: 3,
      gd: 8,
      baseY: 0,
      height: 11.0,
      tone: 'gold',
      roofStyle: 'gable_z',
      hasGroundArcade: 'w',
      hasChimneys: true,
      district: 'plaza',
    },
    {
      id: 'palazzo_east_03',
      gx0: 34,
      gz0: 21,
      gw: 2,
      gd: 7,
      baseY: 0,
      height: 10.5,
      tone: 'rose',
      roofStyle: 'gable_z',
      hasChimneys: true,
      district: 'plaza',
    },
    {
      id: 'palazzo_east_04',
      gx0: 34,
      gz0: 28,
      gw: 2,
      gd: 8,
      baseY: 0,
      height: 9.5,
      tone: 'cream',
      roofStyle: 'hip',
      hasChimneys: true,
      district: 'rooftops',
    },

    // North Land Perimeter Palazzi (gz0: 0, gd: 2, West bank gx: 2..15, East bank gx: 23..33)
    {
      id: 'palazzo_north_w1',
      gx0: 2,
      gz0: 0,
      gw: 5,
      gd: 2,
      baseY: 0,
      height: 10.0,
      tone: 'cream',
      roofStyle: 'gable_x',
      hasChimneys: true,
      district: 'rooftops',
    },
    {
      id: 'palazzo_north_w2',
      gx0: 7,
      gz0: 0,
      gw: 6,
      gd: 2,
      baseY: 0,
      height: 11.0,
      tone: 'terracotta',
      roofStyle: 'gable_x',
      hasDormers: true,
      hasChimneys: true,
      district: 'rooftops',
    },
    {
      id: 'palazzo_nw_canal_n',
      gx0: 13,
      gz0: 0,
      gw: 3,
      gd: 2,
      baseY: 0,
      height: 8.5,
      tone: 'ochre',
      roofStyle: 'hip',
      hasChimneys: true,
      district: 'canal',
    },
    {
      id: 'palazzo_ne_canal',
      gx0: 23,
      gz0: 0,
      gw: 3,
      gd: 2,
      baseY: 0,
      height: 9.0,
      tone: 'cream',
      roofStyle: 'gable_x',
      district: 'canal',
    },
    {
      id: 'palazzo_north_e1',
      gx0: 26,
      gz0: 0,
      gw: 4,
      gd: 2,
      baseY: 0,
      height: 10.5,
      tone: 'gold',
      roofStyle: 'hip',
      hasChimneys: true,
      district: 'rooftops',
    },
    {
      id: 'palazzo_north_e2',
      gx0: 30,
      gz0: 0,
      gw: 4,
      gd: 2,
      baseY: 0,
      height: 9.5,
      tone: 'rose',
      roofStyle: 'gable_x',
      hasChimneys: true,
      district: 'rooftops',
    },

    // South Land Perimeter Palazzi (gz0: 34, gd: 2, West bank gx: 2..16, East bank gx: 24..33)
    {
      id: 'palazzo_south_w1',
      gx0: 2,
      gz0: 34,
      gw: 5,
      gd: 2,
      baseY: 0,
      height: 9.5,
      tone: 'rose',
      roofStyle: 'gable_x',
      hasChimneys: true,
      district: 'rooftops',
    },
    {
      id: 'palazzo_south_w2',
      gx0: 7,
      gz0: 34,
      gw: 5,
      gd: 2,
      baseY: 0,
      height: 10.5,
      tone: 'gold',
      roofStyle: 'gable_x',
      hasDormers: true,
      district: 'rooftops',
    },
    {
      id: 'palazzo_sw_border',
      gx0: 12,
      gz0: 34,
      gw: 5,
      gd: 2,
      baseY: 0,
      height: 10.0,
      tone: 'terracotta',
      roofStyle: 'hip',
      hasChimneys: true,
      district: 'canal',
    },
    {
      id: 'palazzo_se_border',
      gx0: 24,
      gz0: 34,
      gw: 5,
      gd: 2,
      baseY: 0,
      height: 10.0,
      tone: 'rose',
      roofStyle: 'gable_x',
      hasChimneys: true,
      district: 'canal',
    },
    {
      id: 'palazzo_south_e1',
      gx0: 29,
      gz0: 34,
      gw: 5,
      gd: 2,
      baseY: 0,
      height: 11.0,
      tone: 'ochre',
      roofStyle: 'gable_x',
      hasDormers: true,
      hasChimneys: true,
      district: 'rooftops',
    },

    // Mercato twin covered market halls & canal-side framing palazzi
    {
      id: 'palazzo_mercato_nw',
      gx0: 4,
      gz0: 12,
      gw: 3,
      gd: 4,
      baseY: 0,
      height: 8.5,
      tone: 'terracotta',
      roofStyle: 'gable_z',
      hasGroundArcade: 'ew',
      district: 'market',
    },
    {
      id: 'palazzo_mercato_sw',
      gx0: 4,
      gz0: 19,
      gw: 3,
      gd: 5,
      baseY: 0,
      height: 8.5,
      tone: 'ochre',
      roofStyle: 'gable_z',
      hasGroundArcade: 'ew',
      district: 'market',
    },
    {
      id: 'palazzo_nw_canal_mid',
      gx0: 13,
      gz0: 6,
      gw: 2,
      gd: 3,
      baseY: 0,
      height: 6.5,
      tone: 'terracotta',
      roofStyle: 'hip',
      district: 'canal',
    },
    {
      id: 'palazzo_sw_canal_mid',
      gx0: 10,
      gz0: 28,
      gw: 4,
      gd: 3,
      baseY: 0,
      height: 7.5,
      tone: 'cream',
      roofStyle: 'hip',
      district: 'canal',
    },
  ],

  towers: [
    { id: 'tower_nw_bell', gx0: 10, gz0: 2, gw: 2, gd: 2, baseY: 0, height: 13.5, tone: 'terracotta', hasBelfry: true },
    { id: 'tower_ne_bell', gx0: 32, gz0: 2, gw: 2, gd: 2, baseY: 0, height: 15.0, tone: 'ochre', hasBelfry: true },
    { id: 'tower_sw_turret', gx0: 2, gz0: 28, gw: 2, gd: 2, baseY: 0, height: 15.5, tone: 'gold', hasBelfry: false },
  ],

  stalls: [
    // West Bank Mercato & Canal-side Mini-Market Stalls with Glass Displays & Striped Bounce Awnings
    { id: 'stall_bounce_mercato_n', gx: 8.5, gz: 14.5, y: 0.0, yaw: Math.PI * 0.5, color: 'red', width: 3.2, depth: 2.4, isBouncePad: true, hasGlassDisplay: true },
    { id: 'stall_bounce_mercato_s', gx: 8.5, gz: 20.5, y: 0.0, yaw: Math.PI * 0.5, color: 'teal', width: 3.2, depth: 2.4, isBouncePad: true, hasGlassDisplay: true },
    { id: 'stall_bounce_canal_nw', gx: 13.5, gz: 13.5, y: 0.0, yaw: 0.0, color: 'olive', width: 3.2, depth: 2.4, isBouncePad: true, hasGlassDisplay: true },
    { id: 'stall_bounce_canal_sw', gx: 13.5, gz: 21.5, y: 0.0, yaw: Math.PI, color: 'red', width: 3.2, depth: 2.4, isBouncePad: true, hasGlassDisplay: true },

    // 6 East Piazza Edge Mini-Market Stalls (gelato/pastries/champagne glass displays along piazza edges, clear of Rialto & main lanes)
    { id: 'stall_piazza_nw', gx: 23.5, gz: 11.0, y: 0.0, yaw: 0.0, color: 'red', width: 3.4, depth: 2.4, isBouncePad: true, hasGlassDisplay: true },
    { id: 'stall_piazza_n', gx: 27.6, gz: 10.6, y: 0.0, yaw: 0.0, color: 'teal', width: 3.4, depth: 2.4, isBouncePad: true, hasGlassDisplay: true },
    { id: 'stall_piazza_e_n', gx: 31.8, gz: 13.5, y: 0.0, yaw: -Math.PI * 0.5, color: 'olive', width: 3.4, depth: 2.4, isBouncePad: true, hasGlassDisplay: true },
    { id: 'stall_piazza_e_s', gx: 31.8, gz: 20.5, y: 0.0, yaw: -Math.PI * 0.5, color: 'red', width: 3.4, depth: 2.4, isBouncePad: true, hasGlassDisplay: true },
    { id: 'stall_piazza_se', gx: 29.8, gz: 24.2, y: 0.0, yaw: Math.PI, color: 'teal', width: 3.4, depth: 2.4, isBouncePad: true, hasGlassDisplay: true },
    { id: 'stall_piazza_sw', gx: 24.5, gz: 24.2, y: 0.0, yaw: Math.PI, color: 'olive', width: 3.4, depth: 2.4, isBouncePad: true, hasGlassDisplay: true },

    // 4 Mid-Piazza Fruit & Bread Market Stands (break up the open foreground tiles & add Krunker-style jump cover)
    { id: 'stall_piazza_mid_sw', gx: 23.4, gz: 22.0, y: 0.0, yaw: 0.36, color: 'red', width: 3.2, depth: 2.2, isBouncePad: true, hasGlassDisplay: true },
    { id: 'stall_piazza_mid_s', gx: 28.4, gz: 22.4, y: 0.0, yaw: -0.18, color: 'teal', width: 3.2, depth: 2.2, isBouncePad: true, hasGlassDisplay: true },
    { id: 'stall_piazza_mid_nw', gx: 24.0, gz: 13.8, y: 0.0, yaw: -0.34, color: 'olive', width: 3.2, depth: 2.2, isBouncePad: true, hasGlassDisplay: true },
    { id: 'stall_piazza_mid_ne', gx: 30.2, gz: 13.4, y: 0.0, yaw: 0.42, color: 'red', width: 3.2, depth: 2.2, isBouncePad: true, hasGlassDisplay: true },

    // 8 Tactical Cover & Bounce-Pad Market Stalls flanking Rialto approaches, Fountain ring, & West Mercato
    { id: 'stall_piazza_rialto_n', gx: 24.5, gz: 15.0, y: 0.0, yaw: Math.PI * 0.22, color: 'teal', width: 3.0, depth: 2.2, isBouncePad: true, hasGlassDisplay: true },
    { id: 'stall_piazza_rialto_s', gx: 21.8, gz: 20.6, y: 0.0, yaw: -Math.PI * 0.22, color: 'red', width: 3.0, depth: 2.2, isBouncePad: true, hasGlassDisplay: true },
    { id: 'stall_piazza_fountain_e', gx: 31.0, gz: 17.0, y: 0.0, yaw: -Math.PI * 0.5, color: 'olive', width: 3.2, depth: 2.2, isBouncePad: true, hasGlassDisplay: true },
    { id: 'stall_piazza_north_court', gx: 25.5, gz: 8.2, y: 0.0, yaw: 0.15, color: 'red', width: 3.2, depth: 2.2, isBouncePad: true, hasGlassDisplay: true },
    { id: 'stall_piazza_south_court', gx: 27.2, gz: 27.2, y: 0.0, yaw: -0.15, color: 'teal', width: 3.2, depth: 2.2, isBouncePad: true, hasGlassDisplay: true },
    { id: 'stall_mercato_rialto_n', gx: 11.2, gz: 14.8, y: 0.0, yaw: -Math.PI * 0.2, color: 'olive', width: 3.0, depth: 2.2, isBouncePad: true, hasGlassDisplay: true },
    { id: 'stall_mercato_rialto_s', gx: 11.2, gz: 19.6, y: 0.0, yaw: Math.PI * 0.2, color: 'red', width: 3.0, depth: 2.2, isBouncePad: true, hasGlassDisplay: true },
    { id: 'stall_mercato_south', gx: 6.5, gz: 25.5, y: 0.0, yaw: 0.25, color: 'teal', width: 3.2, depth: 2.2, isBouncePad: true, hasGlassDisplay: true },
  ],

  gondolas: [
    { id: 'gondola_north_east', x: 1.5, z: -24.0, yaw: 0.06 },
    { id: 'gondola_south_west', x: -1.5, z: 24.0, yaw: -0.06 },
  ],

  fountain: { gx: 27.5, gz: 17, radius: 4.8 },
};

function fillRect(
  grid: GridTileCode[][],
  gx0: number,
  gz0: number,
  gw: number,
  gd: number,
  code: GridTileCode
): void {
  for (let gz = gz0; gz < gz0 + gd; gz++) {
    if (gz < 0 || gz >= 36) continue;
    for (let gx = gx0; gx < gx0 + gw; gx++) {
      if (gx < 0 || gx >= 36) continue;
      grid[gz][gx] = code;
    }
  }
}

function buildVeniceTiles(arch: VeniceArchitecturalLayout): readonly (readonly GridTileCode[])[] {
  const grid: GridTileCode[][] = Array.from({ length: 36 }, () =>
    Array.from({ length: 36 }, (): GridTileCode => 'CAMPO_FLOOR')
  );

  // 1. East Bank Grand Sunlit Piazza (gx = 22..32, gz = 10..25)
  fillRect(grid, 22, 10, 11, 16, 'MARBLE_PLAZA');

  // 2. Walkable Grand Canal spine (WADING_QUAY, zero lethal DEEP_CANAL)
  for (let gz = 0; gz < 36; gz++) {
    const [minGx, maxGx] = arch.canalColumnBounds[gz];
    for (let gx = minGx; gx <= maxGx; gx++) {
      grid[gz][gx] = 'WADING_QUAY';
    }
  }

  // 3. Stepped canal quays
  for (const ws of arch.waterSteps) {
    fillRect(grid, ws.gx0, ws.gz0, ws.gw, ws.gd, 'CANAL_STEP');
  }

  // 4. Solid palazzo footprints & ground-based campanile towers
  for (const p of arch.palazzi) {
    fillRect(grid, p.gx0, p.gz0, p.gw, p.gd, 'CALLE_WALL');
  }
  for (const t of arch.towers) {
    if (t.baseY === 0) {
      fillRect(grid, t.gx0, t.gz0, t.gw, t.gd, 'CALLE_WALL');
    }
  }

  // 5. Tiered +6m LOGGIA_BALCONY & +12m ROOF_TERRACE decks
  for (const tr of arch.terraces) {
    fillRect(grid, tr.gx0, tr.gz0, tr.gw, tr.gd, tr.topY >= 10 ? 'ROOF_TERRACE' : 'LOGGIA_BALCONY');
  }

  // 6. Multi-tile Venetian staircases
  for (const st of arch.stairs) {
    const code: GridTileCode =
      st.dir === 'N'
        ? 'STAIR_N'
        : st.dir === 'S'
          ? 'STAIR_S'
          : st.dir === 'E'
            ? 'STAIR_E'
            : 'STAIR_W';
    fillRect(grid, st.gx0, st.gz0, st.gw, st.gd, code);
  }

  // 7. Three arched canal bridges (with Rialto center chandelier bay)
  for (const br of arch.bridges) {
    fillRect(grid, br.gx0, br.gz0, br.gw, br.gd, 'RIALTO_BRIDGE');
    if (br.style === 'rialto') {
      const cx = br.gx0 + Math.floor(br.gw / 2);
      const cz = br.gz0 + Math.floor(br.gd / 2);
      grid[cz][cx] = 'ARCH_CHANDELIER';
    }
  }

  // 8. Ground-level market stalls / canal-side bounce awnings
  for (const stall of arch.stalls) {
    if (stall.y > 0) continue;
    const gx = Math.round(stall.gx);
    const gz = Math.round(stall.gz);
    if (gx >= 0 && gx < 36 && gz >= 0 && gz < 36) {
      grid[gz][gx] = 'MARKET_AWNING';
    }
  }

  // 9. Piazza centerpiece 3-tier fountain wellhead on the Rialto E-W axis
  const fx = Math.floor(arch.fountain.gx);
  const fz = Math.round(arch.fountain.gz);
  grid[fz][fx] = 'WELLHEAD';
  grid[fz][fx + 1] = 'WELLHEAD';

  return grid;
}

const VENICE_TILES: readonly (readonly GridTileCode[])[] = buildVeniceTiles(VENICE_ARCHITECTURE);

export const VENICE_PROPS: readonly WorldPropPlacement[] = [
  // 4 Murano Glass Chandelier targets (Rialto arch, North Bridge arch, South Bridge arch, Piazza Loggia ceiling)
  { id: 'venice_chandelier_rialto', kind: 'chandelier', gx: 18, gz: 17, y: 11.2 },
  { id: 'venice_chandelier_north_bridge', kind: 'chandelier', gx: 18, gz: 4, y: 6.5 },
  { id: 'venice_chandelier_south_bridge', kind: 'chandelier', gx: 18, gz: 30, y: 6.5 },
  { id: 'venice_chandelier_ne_portico', kind: 'chandelier', gx: 30, gz: 11, y: 4.6 },

  // 6 Facade-Mounted wrought-iron Guild Sign ricochet mirrors (attached to building facades, clear of bridges & sightlines)
  { id: 'venice_sign_mercato_n', kind: 'guild_sign', gx: 2, gz: 13, y: 2.6, yaw: Math.PI * 0.28 },
  { id: 'venice_sign_mercato_s', kind: 'guild_sign', gx: 2, gz: 21, y: 2.6, yaw: -Math.PI * 0.28 },
  { id: 'venice_sign_nw_campo', kind: 'guild_sign', gx: 12, gz: 7, y: 2.6, yaw: -Math.PI * 0.28 },
  { id: 'venice_sign_sw_campo', kind: 'guild_sign', gx: 12, gz: 27, y: 2.6, yaw: Math.PI * 0.22 },
  { id: 'venice_sign_piazza_ne', kind: 'guild_sign', gx: 33, gz: 11, y: 2.6, yaw: Math.PI * 0.72 },
  { id: 'venice_sign_piazza_se', kind: 'guild_sign', gx: 33, gz: 23, y: 2.6, yaw: -Math.PI * 0.72 },

  // 6 Central Plaza & Canal Quay 45-degree angled Guild Sign bank-shot mirrors
  { id: 'venice_sign_quay_nw', kind: 'guild_sign', gx: 15, gz: 12, y: 2.3, yaw: Math.PI * 0.25 },
  { id: 'venice_sign_quay_sw', kind: 'guild_sign', gx: 15, gz: 22, y: 2.3, yaw: -Math.PI * 0.25 },
  { id: 'venice_sign_quay_ne', kind: 'guild_sign', gx: 20, gz: 12, y: 2.3, yaw: -Math.PI * 0.25 },
  { id: 'venice_sign_quay_se', kind: 'guild_sign', gx: 20, gz: 22, y: 2.3, yaw: Math.PI * 0.25 },
  { id: 'venice_sign_piazza_center_n', kind: 'guild_sign', gx: 26, gz: 13, y: 2.3, yaw: Math.PI * 0.75 },
  { id: 'venice_sign_piazza_center_se', kind: 'guild_sign', gx: 29, gz: 20, y: 2.3, yaw: -Math.PI * 0.75 },

  // 3 Bronze Bell sonic knockback targets
  { id: 'venice_bell_nw_campanile', kind: 'bronze_bell', gx: 9, gz: 3, y: 2.0 },
  { id: 'venice_bell_ne_terrace', kind: 'bronze_bell', gx: 31, gz: 11, y: 7.8 },
  { id: 'venice_bell_rialto_piazza', kind: 'bronze_bell', gx: 24, gz: 19, y: 2.0 },

  // 6 Prosecco Kegs (fizz_cooler) distributed across Mercato, Piazza, Loggia Balcony, and SE Campo
  { id: 'venice_keg_mercato_w', kind: 'fizz_cooler', gx: 2, gz: 17, y: 0.0 },
  { id: 'venice_keg_mercato_center', kind: 'fizz_cooler', gx: 7, gz: 14, y: 0.0 },
  { id: 'venice_keg_piazza_n', kind: 'fizz_cooler', gx: 26, gz: 11, y: 0.0 },
  { id: 'venice_keg_piazza_e', kind: 'fizz_cooler', gx: 32, gz: 15, y: 0.0 },
  { id: 'venice_keg_nw_roof', kind: 'fizz_cooler', gx: 9, gz: 11, y: 6.0 },
  { id: 'venice_keg_se_roof', kind: 'fizz_cooler', gx: 30, gz: 30, y: 0.0 },

  // 8 Chain-Detonation Prosecco Keg clusters (~5.66m pairs) around Fountain ring, Rialto ramps & Mercato center
  { id: 'venice_keg_fountain_nw', kind: 'fizz_cooler', gx: 25, gz: 15, y: 0.0 },
  { id: 'venice_keg_fountain_n', kind: 'fizz_cooler', gx: 26, gz: 14, y: 0.0 },
  { id: 'venice_keg_fountain_se1', kind: 'fizz_cooler', gx: 29, gz: 19, y: 0.0 },
  { id: 'venice_keg_fountain_se2', kind: 'fizz_cooler', gx: 30, gz: 18, y: 0.0 },
  { id: 'venice_keg_rialto_e1', kind: 'fizz_cooler', gx: 22, gz: 19, y: 0.0 },
  { id: 'venice_keg_rialto_e2', kind: 'fizz_cooler', gx: 23, gz: 20, y: 0.0 },
  { id: 'venice_keg_mercato_mid', kind: 'fizz_cooler', gx: 8, gz: 13, y: 0.0 },
  { id: 'venice_keg_mercato_w2', kind: 'fizz_cooler', gx: 3, gz: 16, y: 0.0 },
];

export const VENICE_MAP_BLUEPRINT: WorldGridBlueprint = {
  id: 'venice',
  title: 'VENICE',
  subtitle: 'GRAND CANAL & RIALTO PIAZZA',
  gridSize: 36,
  tileSize: 4,
  halfSize: 72,
  tiles: VENICE_TILES,
  props: VENICE_PROPS,
  atmosphere: {
    skyColor: 0x5aa6dc,
    fogColor: 0xebd9be,
    fogDensity: 0.0024,
    sunColor: 0xfff0cc,
    sunIntensity: 2.45,
    hemiSky: 0xbde0fe,
    hemiGround: 0xb07d56,
  },
};

interface RectSpec {
  id: string;
  gx0: number;
  gz0: number;
  gw: number;
  gd: number;
}

function rectsOverlap(a: RectSpec, b: RectSpec): boolean {
  return (
    a.gx0 < b.gx0 + b.gw &&
    a.gx0 + a.gw > b.gx0 &&
    a.gz0 < b.gz0 + b.gd &&
    a.gz0 + a.gd > b.gz0
  );
}

export function validateVeniceBlueprint(
  bp: WorldGridBlueprint = VENICE_MAP_BLUEPRINT
): string[] {
  const warnings: string[] = [];
  if (bp.tiles.length !== bp.gridSize) {
    warnings.push(`Expected ${bp.gridSize} rows, got ${bp.tiles.length}`);
  }
  for (let gz = 0; gz < bp.tiles.length; gz++) {
    if (bp.tiles[gz].length !== bp.gridSize) {
      warnings.push(`Row ${gz} has ${bp.tiles[gz].length} cols (expected ${bp.gridSize})`);
    }
    for (let gx = 0; gx < bp.tiles[gz].length; gx++) {
      if (bp.tiles[gz][gx] === 'DEEP_CANAL') {
        warnings.push(`Unexpected DEEP_CANAL at (${gx},${gz}); Venice canal must use WADING_QUAY`);
      }
    }
  }

  const isStairOrAwning = (c: GridTileCode | undefined): boolean =>
    c === 'STAIR_N' ||
    c === 'STAIR_S' ||
    c === 'STAIR_E' ||
    c === 'STAIR_W' ||
    c === 'MARKET_AWNING';

  // Verify every elevated terrace cluster has at least one adjacent stair or bounce awning
  const visited = new Set<string>();
  for (let gz = 0; gz < bp.gridSize; gz++) {
    for (let gx = 0; gx < bp.gridSize; gx++) {
      const code = bp.tiles[gz]?.[gx];
      if (code !== 'LOGGIA_BALCONY' && code !== 'ROOF_TERRACE') continue;
      const key = `${gx},${gz}`;
      if (visited.has(key)) continue;

      const queue: Array<[number, number]> = [[gx, gz]];
      visited.add(key);
      let hasAccess = false;

      while (queue.length > 0) {
        const [cx, cz] = queue.shift()!;
        const dirs = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ];
        for (const [dx, dz] of dirs) {
          const nx = cx + dx;
          const nz = cz + dz;
          const nb = bp.tiles[nz]?.[nx];
          if (isStairOrAwning(nb)) {
            hasAccess = true;
          } else if (nb === 'LOGGIA_BALCONY' || nb === 'ROOF_TERRACE') {
            const nKey = `${nx},${nz}`;
            if (!visited.has(nKey)) {
              visited.add(nKey);
              queue.push([nx, nz]);
            }
          }
        }
      }

      if (!hasAccess) {
        warnings.push(`Elevated terrace cluster at (${gx},${gz}) lacks adjacent stair or awning`);
      }
    }
  }

  // Verify no prop spawns inside a solid wall or over deep canal water
  for (const p of bp.props) {
    const tile = bp.tiles[p.gz]?.[p.gx];
    if (tile === 'CALLE_WALL' || tile === 'CORNER_PILLAR') {
      warnings.push(`Prop ${p.id} at (${p.gx},${p.gz}) is inside a solid wall (${tile})`);
    }
    if (tile === 'DEEP_CANAL') {
      warnings.push(`Prop ${p.id} at (${p.gx},${p.gz}) is over DEEP_CANAL`);
    }
  }

  // Verify perimeter walkable ring along all 4 compass edges (inner ring gx/gz = 2 and gridSize - 3
  // when outer perimeter tiles 0..1 and 34..35 are solid palazzi)
  const isWalkablePerimeter = (c: GridTileCode | undefined): boolean =>
    c === 'CAMPO_FLOOR' || c === 'MARBLE_PLAZA';
  const minInner = 2;
  const maxInner = bp.gridSize - 3;
  let northOpen = 0;
  let southOpen = 0;
  let westOpen = 0;
  let eastOpen = 0;
  for (let i = minInner; i <= maxInner; i++) {
    if (isWalkablePerimeter(bp.tiles[minInner]?.[i])) northOpen++;
    if (isWalkablePerimeter(bp.tiles[maxInner]?.[i])) southOpen++;
    if (isWalkablePerimeter(bp.tiles[i]?.[minInner])) westOpen++;
    if (isWalkablePerimeter(bp.tiles[i]?.[maxInner])) eastOpen++;
  }
  if (northOpen < 5) warnings.push(`North perimeter has only ${northOpen} walkable openings`);
  if (southOpen < 5) warnings.push(`South perimeter has only ${southOpen} walkable openings`);
  if (westOpen < 5) warnings.push(`West perimeter has only ${westOpen} walkable openings`);
  if (eastOpen < 5) warnings.push(`East perimeter has only ${eastOpen} walkable openings`);

  // Verify structural non-overlap across VENICE_ARCHITECTURE
  if (bp === VENICE_MAP_BLUEPRINT) {
    if (VENICE_ARCHITECTURE.canalColumnBounds.length !== bp.gridSize) {
      warnings.push(`canalColumnBounds length ${VENICE_ARCHITECTURE.canalColumnBounds.length} !== ${bp.gridSize}`);
    }
    const groundFootprints: RectSpec[] = [
      ...VENICE_ARCHITECTURE.palazzi,
      ...VENICE_ARCHITECTURE.terraces,
      ...VENICE_ARCHITECTURE.stairs,
      ...VENICE_ARCHITECTURE.waterSteps,
      ...VENICE_ARCHITECTURE.bridges,
      ...VENICE_ARCHITECTURE.towers.filter((t) => t.baseY === 0),
    ];
    for (let i = 0; i < groundFootprints.length; i++) {
      for (let j = i + 1; j < groundFootprints.length; j++) {
        if (rectsOverlap(groundFootprints[i], groundFootprints[j])) {
          warnings.push(
            `Architectural overlap between ${groundFootprints[i].id} and ${groundFootprints[j].id}`
          );
        }
      }
    }
  }

  if (warnings.length > 0) {
    console.warn('[VeniceBlueprintValidation]', warnings.join('; '));
  }
  return warnings;
}
