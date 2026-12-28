import * as THREE from 'three';
import type {
  DistrictId,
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

export type ParisFacadeTone =
  | 'cream'
  | 'ochre'
  | 'rose'
  | 'sage'
  | 'terracotta'
  | 'slate_blue';

export interface ParisLadderWallSpec {
  side: 'n' | 's' | 'e' | 'w';
  coord: number;
  minY?: number;
}

export interface ParisBuildingSpec {
  id: string;
  gx0: number;
  gz0: number;
  gw: number;
  gd: number;
  baseY: number;
  height: number;
  tone: ParisFacadeTone;
  roofStyle: 'mansard' | 'gabled_mansard_x' | 'gabled_mansard_z' | 'walkable_terrace';
  roofHeight?: number;
  hasDormers?: boolean;
  hasChimneys?: boolean;
  walkableRoof?: boolean;
  balustradeEdges?: string; // for walkable_terrace rooftops: subset of 'n','s','e','w'
  shopfrontSide?: 'n' | 's' | 'e' | 'w';
  shopfrontColor?: 'burgundy' | 'forest' | 'navy' | 'ochre';
  shopfrontLabel?: string;
  ladderWall?: ParisLadderWallSpec;
  district: DistrictId;
}

export interface ParisTerraceSpec {
  id: string;
  gx0: number;
  gz0: number;
  gw: number;
  gd: number;
  topY: number;
  openUnderneath: boolean;
  hasCoveredRoof?: boolean;
  coveredRoofHeight?: number;
  balustradeEdges: string; // subset of 'n','s','e','w'
  tone?: ParisFacadeTone;
  shopfrontSide?: 'n' | 's' | 'e' | 'w';
  shopfrontColor?: 'burgundy' | 'forest' | 'navy';
  bistroTables?: boolean;
  ladderWall?: ParisLadderWallSpec;
  district: DistrictId;
}

export interface ParisStairSpec {
  id: string;
  gx0: number;
  gz0: number;
  gw: number;
  gd: number;
  dir: 'N' | 'S' | 'E' | 'W'; // direction you walk to CLIMB UP from startY to endY
  startY: number;
  endY: number;
  balustrade?: boolean;
  openArchUnderneath?: boolean;
  supportBaseToGround?: boolean;
  district: DistrictId;
}

export interface ParisBounceAwningSpec {
  id: string;
  gx: number;
  gz: number;
  y: number;
  yaw: number;
  color: 'burgundy' | 'forest' | 'navy';
  width?: number;
  depth?: number;
  bounceVelocity: number;
}

export interface ParisCrepeCartSpec {
  id: string;
  gx: number;
  gz: number;
  y: number;
  yaw: number;
  color: 'burgundy' | 'forest';
}

export interface ParisBistroClusterSpec {
  id: string;
  x: number;
  y: number;
  z: number;
  umbrellaColor: 'burgundy' | 'forest' | 'cream' | 'navy';
}

export interface ParisLadderSpec {
  id: string;
  x: number;
  z: number;
  bottomY: number;
  topY: number;
  facing: 'n' | 's' | 'e' | 'w';
  district: DistrictId;
}

export interface ParisArchitecturalLayout {
  buildings: readonly ParisBuildingSpec[];
  terraces: readonly ParisTerraceSpec[];
  stairs: readonly ParisStairSpec[];
  ladders: readonly ParisLadderSpec[];
  bounceAwnings: readonly ParisBounceAwningSpec[];
  crepeCarts: readonly ParisCrepeCartSpec[];
  bistroClusters: readonly ParisBistroClusterSpec[];
  morrisColumns: readonly { id: string; x: number; z: number }[];
  metroPit: { cx: number; cz: number; pitHalfSize: number; rimRadius: number };
  northEsplanade: { gxStart: number; gxEnd: number; zEdge: number };
}

/**
 * WORLD 2: PARIS — Montmartre Bistro & Metro Architectural Layout
 * Implements the 5-page level design blueprint:
 * - Central Hector Guimard Art Nouveau Metro Pit Updraft Launchpad at (0, 0) (16.5m/s player / 14.5m/s bot)
 *   with 4 wide cardinal approach ramps/gaps & clear overhead launch column.
 * - Radial Place Montmartre stone plaza (+0m) with clear circular kiting loop, 2 Crêpe Carts,
 *   4 Morris columns, and bistro umbrella clusters tucked along terrace edges.
 * - Multi-tier verticality:
 *   • West & East +6.0m Covered Loggia Balconies (open ground colonnades + overhead Chandeliers)
 *   • North-West +6.0m Bistro Terrace & North-East +6.0m Arch Landing -> +12.0m Walkable Rooftop Terrace
 *   • South +6.0m Bistro Terrace linking via twin arched stair bridges to SW & SE +12.0m Walkable Rooftops
 * - Continuous outer Montmartre cobblestone street loop lined with 18 varied 3D Parisian townhouses.
 * - Wide 88m Open North Champ-de-Mars Esplanade balustrade revealing the Seine, Pont Alexandre III & Eiffel Tower.
 */
export const PARIS_ARCHITECTURE: ParisArchitecturalLayout = {
  metroPit: {
    cx: 0,
    cz: 0,
    pitHalfSize: 4.2,
    rimRadius: 5.6,
  },
  northEsplanade: {
    gxStart: 7,
    gxEnd: 28,
    zEdge: -71.5,
  },
  terraces: [
    // West & East +6.0m Covered Loggia Balconies projecting onto Bistro Square (backed by tall 14m Montmartre townhouses!)
    {
      id: 'paris_loggia_west',
      gx0: 9,
      gz0: 14,
      gw: 2,
      gd: 8,
      topY: 6.0,
      openUnderneath: true,
      hasCoveredRoof: true,
      coveredRoofHeight: 4.8,
      balustradeEdges: '',
      district: 'market',
    },
    {
      id: 'paris_loggia_east',
      gx0: 25,
      gz0: 14,
      gw: 2,
      gd: 8,
      topY: 6.0,
      openUnderneath: true,
      hasCoveredRoof: true,
      coveredRoofHeight: 4.8,
      balustradeEdges: '',
      district: 'market',
    },
    // North-West +6.0m Bistro Terrace framing the 32m Grand Eiffel Tower Avenue
    {
      id: 'paris_bistro_terrace_nw',
      gx0: 8,
      gz0: 8,
      gw: 6,
      gd: 2,
      topY: 6.0,
      openUnderneath: false,
      balustradeEdges: 'e',
      tone: 'ochre',
      shopfrontSide: 's',
      shopfrontColor: 'burgundy',
      bistroTables: true,
      ladderWall: { side: 'w', coord: -36.0, minY: 0 },
      district: 'plaza',
    },
    // North-East +6.0m Bistro Terrace framing the 32m Grand Eiffel Avenue & leading up to +12m NE Rooftop
    {
      id: 'paris_bistro_terrace_ne',
      gx0: 22,
      gz0: 8,
      gw: 6,
      gd: 2,
      topY: 6.0,
      openUnderneath: false,
      balustradeEdges: 'w',
      tone: 'ochre',
      shopfrontSide: 's',
      shopfrontColor: 'navy',
      bistroTables: true,
      ladderWall: { side: 'e', coord: -36.0, minY: 0 },
      district: 'rooftops',
    },
    // South +6.0m Bistro Terrace + Flanking West/East +6.0m Stair-Bridge Landing Wings around Grand Hotel!
    {
      id: 'paris_bistro_terrace_south',
      gx0: 14,
      gz0: 27,
      gw: 8,
      gd: 2,
      topY: 6.0,
      openUnderneath: false,
      balustradeEdges: '',
      tone: 'cream',
      shopfrontSide: 'n',
      shopfrontColor: 'forest',
      bistroTables: true,
      district: 'plaza',
    },
    {
      id: 'paris_bistro_wing_sw',
      gx0: 14,
      gz0: 29,
      gw: 2,
      gd: 2,
      topY: 6.0,
      openUnderneath: false,
      balustradeEdges: 's',
      tone: 'cream',
      district: 'rooftops',
    },
    {
      id: 'paris_bistro_wing_se',
      gx0: 20,
      gz0: 29,
      gw: 2,
      gd: 2,
      topY: 6.0,
      openUnderneath: false,
      balustradeEdges: 's',
      tone: 'cream',
      district: 'rooftops',
    },
  ],
  stairs: [
    // West Loggia twin stairs (0 -> +6.0m, 4.0m open cobblestone entry at gz = 10 & gz = 25)
    {
      id: 'paris_stair_loggia_w_n',
      gx0: 9,
      gz0: 11,
      gw: 2,
      gd: 3,
      dir: 'S',
      startY: 0,
      endY: 6.0,
      balustrade: true,
      district: 'market',
    },
    {
      id: 'paris_stair_loggia_w_s',
      gx0: 9,
      gz0: 22,
      gw: 2,
      gd: 3,
      dir: 'N',
      startY: 0,
      endY: 6.0,
      balustrade: true,
      district: 'market',
    },
    // East Loggia twin stairs (0 -> +6.0m, 4.0m open cobblestone entry at gz = 10 & gz = 25)
    {
      id: 'paris_stair_loggia_e_n',
      gx0: 25,
      gz0: 11,
      gw: 2,
      gd: 3,
      dir: 'S',
      startY: 0,
      endY: 6.0,
      balustrade: true,
      district: 'market',
    },
    {
      id: 'paris_stair_loggia_e_s',
      gx0: 25,
      gz0: 22,
      gw: 2,
      gd: 3,
      dir: 'N',
      startY: 0,
      endY: 6.0,
      balustrade: true,
      district: 'market',
    },
    // South Bistro Terrace twin plaza stairs (0 -> +6.0m)
    {
      id: 'paris_stair_south_w',
      gx0: 12,
      gz0: 27,
      gw: 2,
      gd: 2,
      dir: 'E',
      startY: 0,
      endY: 6.0,
      balustrade: true,
      district: 'plaza',
    },
    {
      id: 'paris_stair_south_e',
      gx0: 22,
      gz0: 27,
      gw: 2,
      gd: 2,
      dir: 'W',
      startY: 0,
      endY: 6.0,
      balustrade: true,
      district: 'plaza',
    },
    // Twin +6.0m -> +12.0m Arched Stair Bridges linking SW & SE Bistro Wings to +12.0m Walkable Rooftops
    {
      id: 'paris_stair_wing_sw',
      gx0: 11,
      gz0: 29,
      gw: 3,
      gd: 2,
      dir: 'W',
      startY: 6.0,
      endY: 12.0,
      balustrade: true,
      openArchUnderneath: true,
      district: 'rooftops',
    },
    {
      id: 'paris_stair_wing_se',
      gx0: 22,
      gz0: 29,
      gw: 3,
      gd: 2,
      dir: 'E',
      startY: 6.0,
      endY: 12.0,
      balustrade: true,
      openArchUnderneath: true,
      district: 'rooftops',
    },
  ],
  // 5 Parisian Wrought-Iron & Brass Service Ladders (max 1 per block, strictly on blank unrailed walls)
  ladders: [
    // Climb onto NW +6.0m Bistro Terrace from blank west side wall (x = -40.0, zero shopfront, zero railing)
    {
      id: 'paris_ladder_nw_terrace',
      x: -40.0,
      z: -36.0,
      bottomY: 0,
      topY: 6.0,
      facing: 'w',
      district: 'plaza',
    },
    // Climb onto NE +6.0m Bistro Terrace from blank east side wall (x = 40.0, zero shopfront, zero railing)
    {
      id: 'paris_ladder_ne_terrace',
      x: 40.0,
      z: -36.0,
      bottomY: 0,
      topY: 6.0,
      facing: 'e',
      district: 'rooftops',
    },
    // Climb from NE +6.0m Bistro Terrace onto unrailed south edge of +12.0m NE Walkable Rooftop (z = -40.0)
    {
      id: 'paris_ladder_ne_rooftop_upper',
      x: 34.0,
      z: -40.0,
      bottomY: 6.0,
      topY: 12.0,
      facing: 's',
      district: 'rooftops',
    },
    // Climb from south alley onto unrailed east side wall of +12.0m SW Walkable Rooftop (x = -28.0, clear of gz=29..30 stair bridge)
    {
      id: 'paris_ladder_sw_rooftop_upper',
      x: -28.0,
      z: 42.0,
      bottomY: 0,
      topY: 12.0,
      facing: 'e',
      district: 'rooftops',
    },
    // Climb from south alley onto unrailed west side wall of +12.0m SE Walkable Rooftop (x = 28.0, clear of gz=29..30 stair bridge)
    {
      id: 'paris_ladder_se_rooftop_upper',
      x: 28.0,
      z: 42.0,
      bottomY: 0,
      topY: 12.0,
      facing: 'w',
      district: 'rooftops',
    },
  ],
  buildings: [
    // === Inner Bistro Square Architectural Framing Palais & Townhouses (13.5m - 15m tall!) ===
    {
      id: 'paris_inner_west_n',
      gx0: 6,
      gz0: 13,
      gw: 3,
      gd: 5,
      baseY: 0,
      height: 14.2,
      tone: 'rose',
      roofStyle: 'mansard',
      roofHeight: 2.8,
      hasDormers: true,
      hasChimneys: true,
      shopfrontSide: 'e',
      shopfrontColor: 'burgundy',
      district: 'market',
    },
    {
      id: 'paris_inner_west_s',
      gx0: 6,
      gz0: 18,
      gw: 3,
      gd: 5,
      baseY: 0,
      height: 12.8,
      tone: 'sage',
      roofStyle: 'mansard',
      roofHeight: 2.6,
      hasDormers: true,
      hasChimneys: true,
      shopfrontSide: 'e',
      shopfrontColor: 'forest',
      district: 'market',
    },
    {
      id: 'paris_inner_east_n',
      gx0: 27,
      gz0: 13,
      gw: 3,
      gd: 5,
      baseY: 0,
      height: 13.6,
      tone: 'ochre',
      roofStyle: 'mansard',
      roofHeight: 2.7,
      hasDormers: true,
      hasChimneys: true,
      shopfrontSide: 'w',
      shopfrontColor: 'navy',
      district: 'market',
    },
    {
      id: 'paris_inner_east_s',
      gx0: 27,
      gz0: 18,
      gw: 3,
      gd: 5,
      baseY: 0,
      height: 14.6,
      tone: 'cream',
      roofStyle: 'mansard',
      roofHeight: 2.9,
      hasDormers: true,
      hasChimneys: true,
      shopfrontSide: 'w',
      shopfrontColor: 'burgundy',
      district: 'market',
    },
    // North-West Grand Haussmann Palais framing the 32m Eiffel Tower Royal Vista!
    {
      id: 'paris_palais_nw',
      gx0: 6,
      gz0: 5,
      gw: 8,
      gd: 3,
      baseY: 0,
      height: 14.4,
      tone: 'cream',
      roofStyle: 'mansard',
      roofHeight: 2.9,
      hasDormers: true,
      hasChimneys: true,
      shopfrontSide: 'n',
      shopfrontColor: 'navy',
      district: 'plaza',
    },
    // South Grand Montmartre Hotel rising behind the +6m South Bistro Terrace (flanked by spacious 8m rooftop stair wings!)
    {
      id: 'paris_hotel_south',
      gx0: 16,
      gz0: 29,
      gw: 4,
      gd: 2,
      baseY: 0,
      height: 15.2,
      tone: 'cream',
      roofStyle: 'mansard',
      roofHeight: 3.0,
      hasDormers: true,
      hasChimneys: true,
      shopfrontSide: 's',
      shopfrontColor: 'burgundy',
      district: 'plaza',
    },

    // === 3 Walkable +12.0m Mansard Rooftop Terrace Buildings (NE, SW, SE) ===
    {
      id: 'paris_rooftop_ne',
      gx0: 24,
      gz0: 5,
      gw: 6,
      gd: 3,
      baseY: 0,
      height: 12.0,
      tone: 'slate_blue',
      roofStyle: 'walkable_terrace',
      walkableRoof: true,
      balustradeEdges: 'ne',
      shopfrontSide: 'n',
      shopfrontColor: 'forest',
      ladderWall: { side: 's', coord: 34.0, minY: 6.0 },
      district: 'rooftops',
    },
    {
      id: 'paris_rooftop_sw',
      gx0: 6,
      gz0: 28,
      gw: 5,
      gd: 3,
      baseY: 0,
      height: 12.0,
      tone: 'rose',
      roofStyle: 'walkable_terrace',
      walkableRoof: true,
      balustradeEdges: 'sw',
      shopfrontSide: 'n',
      shopfrontColor: 'burgundy',
      ladderWall: { side: 'e', coord: 42.0, minY: 0 },
      district: 'rooftops',
    },
    {
      id: 'paris_rooftop_se',
      gx0: 25,
      gz0: 28,
      gw: 5,
      gd: 3,
      baseY: 0,
      height: 12.0,
      tone: 'sage',
      roofStyle: 'walkable_terrace',
      walkableRoof: true,
      balustradeEdges: 'se',
      shopfrontSide: 'n',
      shopfrontColor: 'forest',
      ladderWall: { side: 'w', coord: 42.0, minY: 0 },
      district: 'rooftops',
    },

    // === North Framing Corner Mansions (leaving gx 7..28 = 88m Eiffel Esplanade wide open!) ===
    {
      id: 'paris_mansion_nw',
      gx0: 0,
      gz0: 0,
      gw: 7,
      gd: 2,
      baseY: 0,
      height: 12.4,
      tone: 'cream',
      roofStyle: 'mansard',
      roofHeight: 2.7,
      hasDormers: true,
      hasChimneys: true,
      shopfrontSide: 's',
      shopfrontColor: 'navy',
      district: 'plaza',
    },
    {
      id: 'paris_mansion_ne',
      gx0: 29,
      gz0: 0,
      gw: 7,
      gd: 2,
      baseY: 0,
      height: 12.8,
      tone: 'ochre',
      roofStyle: 'mansard',
      roofHeight: 2.8,
      hasDormers: true,
      hasChimneys: true,
      shopfrontSide: 's',
      shopfrontColor: 'burgundy',
      district: 'plaza',
    },

    // === West Perimeter Montmartre Townhouses (gx 0..1, gz 2..33 — varied colors & heights!) ===
    {
      id: 'paris_west_01',
      gx0: 0,
      gz0: 2,
      gw: 2,
      gd: 5,
      baseY: 0,
      height: 10.4,
      tone: 'rose',
      roofStyle: 'gabled_mansard_z',
      roofHeight: 2.4,
      hasDormers: true,
      hasChimneys: true,
      shopfrontSide: 'e',
      shopfrontColor: 'burgundy',
      district: 'market',
    },
    {
      id: 'paris_west_02',
      gx0: 0,
      gz0: 7,
      gw: 2,
      gd: 5,
      baseY: 0,
      height: 12.2,
      tone: 'sage',
      roofStyle: 'mansard',
      roofHeight: 2.6,
      hasDormers: true,
      hasChimneys: true,
      district: 'market',
    },
    {
      id: 'paris_west_03',
      gx0: 0,
      gz0: 12,
      gw: 2,
      gd: 6,
      baseY: 0,
      height: 11.2,
      tone: 'cream',
      roofStyle: 'mansard',
      roofHeight: 2.5,
      hasDormers: true,
      hasChimneys: true,
      shopfrontSide: 'e',
      shopfrontColor: 'forest',
      district: 'market',
    },
    {
      id: 'paris_west_04',
      gx0: 0,
      gz0: 18,
      gw: 2,
      gd: 5,
      baseY: 0,
      height: 9.6,
      tone: 'terracotta',
      roofStyle: 'gabled_mansard_z',
      roofHeight: 2.3,
      hasDormers: true,
      district: 'market',
    },
    {
      id: 'paris_west_05',
      gx0: 0,
      gz0: 23,
      gw: 2,
      gd: 6,
      baseY: 0,
      height: 12.6,
      tone: 'ochre',
      roofStyle: 'mansard',
      roofHeight: 2.7,
      hasDormers: true,
      hasChimneys: true,
      shopfrontSide: 'e',
      shopfrontColor: 'navy',
      district: 'market',
    },
    {
      id: 'paris_west_06',
      gx0: 0,
      gz0: 29,
      gw: 2,
      gd: 5,
      baseY: 0,
      height: 10.8,
      tone: 'slate_blue',
      roofStyle: 'mansard',
      roofHeight: 2.4,
      hasDormers: true,
      hasChimneys: true,
      district: 'market',
    },

    // === East Perimeter Montmartre Townhouses (gx 34..35, gz 2..33 — varied colors & heights!) ===
    {
      id: 'paris_east_01',
      gx0: 34,
      gz0: 2,
      gw: 2,
      gd: 5,
      baseY: 0,
      height: 11.4,
      tone: 'sage',
      roofStyle: 'mansard',
      roofHeight: 2.5,
      hasDormers: true,
      hasChimneys: true,
      shopfrontSide: 'w',
      shopfrontColor: 'forest',
      district: 'market',
    },
    {
      id: 'paris_east_02',
      gx0: 34,
      gz0: 7,
      gw: 2,
      gd: 5,
      baseY: 0,
      height: 9.8,
      tone: 'terracotta',
      roofStyle: 'gabled_mansard_z',
      roofHeight: 2.3,
      hasDormers: true,
      district: 'market',
    },
    {
      id: 'paris_east_03',
      gx0: 34,
      gz0: 12,
      gw: 2,
      gd: 6,
      baseY: 0,
      height: 12.5,
      tone: 'cream',
      roofStyle: 'mansard',
      roofHeight: 2.7,
      hasDormers: true,
      hasChimneys: true,
      shopfrontSide: 'w',
      shopfrontColor: 'burgundy',
      district: 'market',
    },
    {
      id: 'paris_east_04',
      gx0: 34,
      gz0: 18,
      gw: 2,
      gd: 5,
      baseY: 0,
      height: 10.6,
      tone: 'ochre',
      roofStyle: 'gabled_mansard_z',
      roofHeight: 2.4,
      hasDormers: true,
      hasChimneys: true,
      district: 'market',
    },
    {
      id: 'paris_east_05',
      gx0: 34,
      gz0: 23,
      gw: 2,
      gd: 6,
      baseY: 0,
      height: 11.8,
      tone: 'rose',
      roofStyle: 'mansard',
      roofHeight: 2.6,
      hasDormers: true,
      hasChimneys: true,
      shopfrontSide: 'w',
      shopfrontColor: 'navy',
      district: 'market',
    },
    {
      id: 'paris_east_06',
      gx0: 34,
      gz0: 29,
      gw: 2,
      gd: 5,
      baseY: 0,
      height: 10.2,
      tone: 'cream',
      roofStyle: 'mansard',
      roofHeight: 2.4,
      hasDormers: true,
      district: 'market',
    },

    // === South Perimeter Montmartre Townhouses (gx 0..35, gz 34..35 — varied colors & heights!) ===
    {
      id: 'paris_south_01',
      gx0: 0,
      gz0: 34,
      gw: 6,
      gd: 2,
      baseY: 0,
      height: 11.6,
      tone: 'ochre',
      roofStyle: 'mansard',
      roofHeight: 2.6,
      hasDormers: true,
      hasChimneys: true,
      district: 'market',
    },
    {
      id: 'paris_south_02',
      gx0: 6,
      gz0: 34,
      gw: 6,
      gd: 2,
      baseY: 0,
      height: 10.2,
      tone: 'rose',
      roofStyle: 'gabled_mansard_x',
      roofHeight: 2.3,
      hasDormers: true,
      shopfrontSide: 'n',
      shopfrontColor: 'burgundy',
      district: 'market',
    },
    {
      id: 'paris_south_03',
      gx0: 12,
      gz0: 34,
      gw: 6,
      gd: 2,
      baseY: 0,
      height: 12.8,
      tone: 'cream',
      roofStyle: 'mansard',
      roofHeight: 2.8,
      hasDormers: true,
      hasChimneys: true,
      shopfrontSide: 'n',
      shopfrontColor: 'forest',
      district: 'plaza',
    },
    {
      id: 'paris_south_04',
      gx0: 18,
      gz0: 34,
      gw: 6,
      gd: 2,
      baseY: 0,
      height: 11.0,
      tone: 'sage',
      roofStyle: 'gabled_mansard_x',
      roofHeight: 2.4,
      hasDormers: true,
      shopfrontSide: 'n',
      shopfrontColor: 'navy',
      district: 'plaza',
    },
    {
      id: 'paris_south_05',
      gx0: 24,
      gz0: 34,
      gw: 6,
      gd: 2,
      baseY: 0,
      height: 12.2,
      tone: 'terracotta',
      roofStyle: 'mansard',
      roofHeight: 2.6,
      hasDormers: true,
      hasChimneys: true,
      district: 'market',
    },
    {
      id: 'paris_south_06',
      gx0: 30,
      gz0: 34,
      gw: 6,
      gd: 2,
      baseY: 0,
      height: 10.6,
      tone: 'slate_blue',
      roofStyle: 'mansard',
      roofHeight: 2.4,
      hasDormers: true,
      hasChimneys: true,
      district: 'market',
    },
  ],

  // 6 Striped Parisian Café Bounce Awnings providing vertical shortcuts to +6m terraces & +12m rooftops
  bounceAwnings: [
    // Launch onto +6m NW Bistro Terrace (cleanly east of north-west loggia stair lane)
    {
      id: 'paris_awning_nw_bistro',
      gx: 12.2,
      gz: 10.45,
      y: 0,
      yaw: 0,
      color: 'burgundy',
      width: 4.2,
      depth: 2.8,
      bounceVelocity: 13.8,
    },
    // High-power launch onto +6m NE Bistro Terrace / +12m NE Walkable Rooftop (cleanly west of north-east stair lane)
    {
      id: 'paris_awning_ne_roof',
      gx: 23.2,
      gz: 10.45,
      y: 0,
      yaw: 0,
      color: 'navy',
      width: 4.4,
      depth: 2.9,
      bounceVelocity: 17.6,
    },
    // West & East Loggia plaza-side bounce awnings (+0m -> +6m Loggia / roof link, 2.8m clear of colonnade)
    {
      id: 'paris_awning_loggia_w',
      gx: 11.55,
      gz: 17.5,
      y: 0,
      yaw: Math.PI * 0.5,
      color: 'forest',
      width: 4.2,
      depth: 2.8,
      bounceVelocity: 13.8,
    },
    {
      id: 'paris_awning_loggia_e',
      gx: 23.45,
      gz: 17.5,
      y: 0,
      yaw: -Math.PI * 0.5,
      color: 'burgundy',
      width: 4.2,
      depth: 2.8,
      bounceVelocity: 13.8,
    },
    // High-power launches onto SW & SE +12m Walkable Rooftop Terraces (clear of north facades & canopies)
    {
      id: 'paris_awning_sw_roof',
      gx: 8.5,
      gz: 26.7,
      y: 0,
      yaw: Math.PI,
      color: 'burgundy',
      width: 4.4,
      depth: 2.9,
      bounceVelocity: 17.6,
    },
    {
      id: 'paris_awning_se_roof',
      gx: 26.5,
      gz: 26.7,
      y: 0,
      yaw: Math.PI,
      color: 'forest',
      width: 4.4,
      depth: 2.9,
      bounceVelocity: 17.6,
    },
    // Central Place Montmartre ring bounce awnings (diagonal flanks clear of Metro Pit & cardinal lanes)
    {
      id: 'paris_awning_ring_nw',
      gx: 14.2,
      gz: 14.2,
      y: 0,
      yaw: Math.PI * 0.25,
      color: 'burgundy',
      width: 3.8,
      depth: 2.6,
      bounceVelocity: 13.8,
    },
    {
      id: 'paris_awning_ring_se',
      gx: 20.8,
      gz: 20.8,
      y: 0,
      yaw: -Math.PI * 0.75,
      color: 'navy',
      width: 3.8,
      depth: 2.6,
      bounceVelocity: 13.8,
    },
  ],

  // 4 Signature Parisian Crêpe Carts ringing Place Montmartre junctions (keeping Metro Pit & cardinal lanes 100% clear)
  crepeCarts: [
    { id: 'paris_crepe_ne', gx: 21.0, gz: 12.6, y: 0, yaw: -Math.PI * 0.25, color: 'burgundy' },
    { id: 'paris_crepe_sw', gx: 13.6, gz: 21.8, y: 0, yaw: Math.PI * 0.75, color: 'forest' },
    { id: 'paris_crepe_nw', gx: 15.0, gz: 12.2, y: 0, yaw: Math.PI * 0.22, color: 'forest' },
    { id: 'paris_crepe_se', gx: 20.8, gz: 23.2, y: 0, yaw: -Math.PI * 0.78, color: 'burgundy' },
  ],

  // Clustered Bistro Umbrella Tables ringing the Bistro Square edges & elevated +6m decks
  bistroClusters: [
    // Ground-level café pockets tucked along the plaza buildings (>= 3m clear of stairs, awnings, Morris columns & ladders)
    { id: 'bistro_nw_1', x: -25.0, y: 0, z: -23.5, umbrellaColor: 'burgundy' },
    { id: 'bistro_nw_2', x: -20.5, y: 0, z: -23.5, umbrellaColor: 'cream' },
    { id: 'bistro_ne_1', x: 20.5, y: 0, z: -23.5, umbrellaColor: 'navy' },
    { id: 'bistro_ne_2', x: 25.0, y: 0, z: -23.5, umbrellaColor: 'cream' },
    { id: 'bistro_sw_1', x: -24.5, y: 0, z: 25.5, umbrellaColor: 'forest' },
    { id: 'bistro_se_1', x: 24.5, y: 0, z: 25.5, umbrellaColor: 'burgundy' },
    { id: 'bistro_s_1', x: -10.5, y: 0, z: 33.0, umbrellaColor: 'cream' },
    { id: 'bistro_s_2', x: 10.5, y: 0, z: 33.0, umbrellaColor: 'burgundy' },
    // Elevated +6.0m NW & NE Bistro Terrace tables right along the plaza-facing terrace overlook!
    { id: 'bistro_top_nw_1', x: -33.0, y: 6.0, z: -33.6, umbrellaColor: 'burgundy' },
    { id: 'bistro_top_nw_2', x: -25.5, y: 6.0, z: -33.6, umbrellaColor: 'cream' },
    { id: 'bistro_top_nw_3', x: -18.5, y: 6.0, z: -33.6, umbrellaColor: 'forest' },
    { id: 'bistro_top_ne_1', x: 18.5, y: 6.0, z: -33.6, umbrellaColor: 'navy' },
    { id: 'bistro_top_ne_2', x: 25.5, y: 6.0, z: -33.6, umbrellaColor: 'cream' },
    { id: 'bistro_top_ne_3', x: 33.0, y: 6.0, z: -33.6, umbrellaColor: 'burgundy' },
    // Elevated +6.0m South Bistro Terrace tables along the north overlook
    { id: 'bistro_top_s_1', x: -10.5, y: 6.0, z: 38.2, umbrellaColor: 'forest' },
    { id: 'bistro_top_s_2', x: 0.0, y: 6.0, z: 38.2, umbrellaColor: 'cream' },
    { id: 'bistro_top_s_3', x: 10.5, y: 6.0, z: 38.2, umbrellaColor: 'burgundy' },
  ],

  // 4 Iconic Dark-Green Parisian Morris Advertising Columns framing the Bistro Square avenues
  morrisColumns: [
    { id: 'paris_morris_nw', x: -16.5, z: -23.5 },
    { id: 'paris_morris_ne', x: 16.5, z: -23.5 },
    { id: 'paris_morris_sw', x: -20.5, z: 18.5 },
    { id: 'paris_morris_se', x: 20.5, z: 18.5 },
  ],
};

// Synchronized 36x36 Grid Tile Matrix for AI District Discovery, Perches & Minimap Semantics
const W: GridTileCode = 'MANSARD_WALL';
const F: GridTileCode = 'BISTRO_TERRACE';
const C: GridTileCode = 'CAMPO_FLOOR';
const P: GridTileCode = 'METRO_PIT';
const L: GridTileCode = 'LOGGIA_BALCONY';
const T: GridTileCode = 'MONTMARTRE_TERRACE';
const RT: GridTileCode = 'ROOF_TERRACE';
const UN: GridTileCode = 'STAIR_N';
const US: GridTileCode = 'STAIR_S';
const UE: GridTileCode = 'STAIR_E';
const UW: GridTileCode = 'STAIR_W';

function buildParisTilesGrid(): readonly (readonly GridTileCode[])[] {
  const grid: GridTileCode[][] = Array.from({ length: PARIS_GRID_SIZE }, (_, gz) =>
    Array.from({ length: PARIS_GRID_SIZE }, (__, gx) => {
      const distCenter = Math.hypot(gx - 17.5, gz - 17.5);
      return distCenter <= 7.2 ? F : C;
    })
  );

  const fill = (gx0: number, gz0: number, gw: number, gd: number, code: GridTileCode): void => {
    for (let z = gz0; z < gz0 + gd; z++) {
      for (let x = gx0; x < gx0 + gw; x++) {
        if (z >= 0 && z < PARIS_GRID_SIZE && x >= 0 && x < PARIS_GRID_SIZE) {
          grid[z][x] = code;
        }
      }
    }
  };

  for (const b of PARIS_ARCHITECTURE.buildings) {
    fill(b.gx0, b.gz0, b.gw, b.gd, b.walkableRoof ? RT : W);
  }
  for (const tr of PARIS_ARCHITECTURE.terraces) {
    fill(tr.gx0, tr.gz0, tr.gw, tr.gd, tr.hasCoveredRoof ? L : T);
  }
  for (const st of PARIS_ARCHITECTURE.stairs) {
    const code: GridTileCode =
      st.dir === 'N' ? UN : st.dir === 'S' ? US : st.dir === 'E' ? UE : UW;
    fill(st.gx0, st.gz0, st.gw, st.gd, code);
  }
  // Central 2x2 Metro Pit launch core (gx 17..18, gz 17..18)
  fill(17, 17, 2, 2, P);

  return grid;
}

const PARIS_TILES: readonly (readonly GridTileCode[])[] = buildParisTilesGrid();

const PARIS_PROPS: readonly WorldPropPlacement[] = [
  // 2 Overhead Shootable Crystal Chandeliers suspended inside West & East +6m Covered Loggias
  { id: 'paris_chandelier_loggia_w', kind: 'chandelier', gx: 9.5, gz: 17.5, y: 10.5 },
  { id: 'paris_chandelier_loggia_e', kind: 'chandelier', gx: 25.5, gz: 17.5, y: 10.5 },

  // 4 Knockback Bronze Bells grounded cleanly on cobblestones beside Loggia piers & Terrace overlooks (zero floating!)
  { id: 'paris_bell_loggia_wn', kind: 'bronze_bell', gx: 11.1, gz: 14.0, y: 2.1 },
  { id: 'paris_bell_loggia_en', kind: 'bronze_bell', gx: 23.9, gz: 14.0, y: 2.1 },
  { id: 'paris_bell_terrace_nw', kind: 'bronze_bell', gx: 13.1, gz: 10.0, y: 2.1 },
  { id: 'paris_bell_terrace_s', kind: 'bronze_bell', gx: 17.5, gz: 26.0, y: 2.1 },

  // 6 Wall-Mounted Guild / Café Ricochet Mirrors flush against actual MANSARD_WALL facades (zero floating, clear of stairs!)
  { id: 'paris_mirror_nw', kind: 'guild_sign', gx: 7, gz: 12, y: 2.35, yaw: 0 },
  { id: 'paris_mirror_ne', kind: 'guild_sign', gx: 28, gz: 12, y: 2.35, yaw: 0 },
  { id: 'paris_mirror_sw', kind: 'guild_sign', gx: 7, gz: 23, y: 2.35, yaw: Math.PI },
  { id: 'paris_mirror_se', kind: 'guild_sign', gx: 28, gz: 23, y: 2.35, yaw: Math.PI },
  { id: 'paris_mirror_blvd_w', kind: 'guild_sign', gx: 2, gz: 20, y: 2.35, yaw: Math.PI * 0.5 },
  { id: 'paris_mirror_blvd_e', kind: 'guild_sign', gx: 33, gz: 10, y: 2.35, yaw: -Math.PI * 0.5 },

  // 4 Central Place Montmartre & Esplanade 45-degree angled Guild bank-shot mirrors
  { id: 'paris_mirror_ring_ne', kind: 'guild_sign', gx: 20.5, gz: 14.8, y: 2.25, yaw: -Math.PI * 0.25 },
  { id: 'paris_mirror_ring_sw', kind: 'guild_sign', gx: 14.5, gz: 20.2, y: 2.25, yaw: Math.PI * 0.75 },
  { id: 'paris_mirror_esplanade_w', kind: 'guild_sign', gx: 15.2, gz: 7.5, y: 2.25, yaw: Math.PI * 0.25 },
  { id: 'paris_mirror_esplanade_e', kind: 'guild_sign', gx: 19.8, gz: 7.5, y: 2.25, yaw: -Math.PI * 0.25 },

  // 6 Tactical Prosecco Kegs placed in side streets & terrace flanks (never stacked in one lane)
  { id: 'paris_keg_street_w', kind: 'fizz_cooler', gx: 3.8, gz: 17.5, y: 0.0 },
  { id: 'paris_keg_street_e', kind: 'fizz_cooler', gx: 31.2, gz: 17.5, y: 0.0 },
  { id: 'paris_keg_street_s', kind: 'fizz_cooler', gx: 17.5, gz: 32.2, y: 0.0 },
  { id: 'paris_keg_esplanade_n', kind: 'fizz_cooler', gx: 17.5, gz: 3.0, y: 0.0 },
  { id: 'paris_keg_terrace_nw', kind: 'fizz_cooler', gx: 11.0, gz: 8.6, y: 6.0 },
  { id: 'paris_keg_terrace_s', kind: 'fizz_cooler', gx: 17.5, gz: 27.6, y: 6.0 },

  // 6 Chain-Detonation Prosecco Kegs around Metro Pit rim & NE terrace approach (clear of launch column & cardinal ramps)
  { id: 'paris_keg_pit_nw_1', kind: 'fizz_cooler', gx: 15.4, gz: 15.6, y: 0.0 },
  { id: 'paris_keg_pit_nw_2', kind: 'fizz_cooler', gx: 14.2, gz: 16.4, y: 0.0 },
  { id: 'paris_keg_pit_se_1', kind: 'fizz_cooler', gx: 19.6, gz: 19.4, y: 0.0 },
  { id: 'paris_keg_pit_se_2', kind: 'fizz_cooler', gx: 20.8, gz: 18.6, y: 0.0 },
  { id: 'paris_keg_terrace_ne_app1', kind: 'fizz_cooler', gx: 19.2, gz: 10.2, y: 0.0 },
  { id: 'paris_keg_terrace_ne_app2', kind: 'fizz_cooler', gx: 20.6, gz: 10.8, y: 0.0 },
];

export const PARIS_MAP_BLUEPRINT: WorldGridBlueprint = {
  id: 'paris',
  title: 'PARIS',
  subtitle: 'MONTMARTRE BISTRO & METRO',
  gridSize: PARIS_GRID_SIZE,
  tileSize: PARIS_TILE_SIZE,
  halfSize: PARIS_HALF_SIZE,
  tiles: PARIS_TILES,
  props: PARIS_PROPS,
  atmosphere: {
    skyColor: 0x9ec4e4,
    fogColor: 0xecd9bf,
    fogDensity: 0.0019,
    sunColor: 0xffe8ba,
    sunIntensity: 2.18,
    hemiSky: 0xfff2dc,
    hemiGround: 0x8b7e6f,
  },
  landmark: {
    name: 'Eiffel Tower, Pont Alexandre III & Champ-de-Mars',
    position: { x: 0, y: 0, z: -138 },
    flyInStart: { x: 26, y: 24, z: 46 },
    flyInLookAt: { x: 0, y: 38, z: -138 },
  },
  templateMetrics: {
    innerCoverRadius: 22.0,
    outerCircuitRadius: 54.0,
    jumpableChannelWidth: 4.5,
  },
};

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

function disableRaycast(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    child.raycast = NOOP_RAYCAST;
  });
}

/**
 * Monumental 168m-tall Sculptural 3D Eiffel Tower with curved parabolic lattice legs,
 * diagonal X-truss ironwork, semicircular base arches, 3 observation galleries & beacon spire.
 */
function buildMonumentalEiffelTower(): THREE.Group {
  const tower = new THREE.Group();
  tower.name = 'paris_eiffel_tower';

  // Authentic "Brun Tour Eiffel" bronze-iron finish catching golden-hour sun
  const ironDarkMat = new THREE.MeshLambertMaterial({
    color: 0x4d3f35,
    emissive: 0x261a12,
    emissiveIntensity: 0.22,
  });
  const ironBronzeMat = new THREE.MeshLambertMaterial({
    color: 0x6b5646,
    emissive: 0x4a2f1b,
    emissiveIntensity: 0.26,
  });
  const stonePedMat = new THREE.MeshLambertMaterial({ color: 0xe4d8c4 });
  const warmGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe49c });
  const sparkleMat = new THREE.MeshBasicMaterial({ color: 0xfff3c8 });

  const corners: ReadonlyArray<[number, number]> = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];

  // Parabolic profile curve: half-spread radius from tower center as a function of elevation Y
  const spreadAtY = (y: number): number => {
    if (y <= 34) {
      const t = y / 34;
      return 24.0 * (1 - t) + 12.6 * t - Math.sin(t * Math.PI) * 1.4;
    }
    if (y <= 68) {
      const t = (y - 34) / 34;
      return 12.6 * (1 - t) + 6.8 * t;
    }
    if (y <= 134) {
      const t = (y - 68) / 66;
      return 6.8 * Math.pow(1 - t, 1.25) + 2.2 * t;
    }
    return 2.0;
  };

  // 1. Four carved stone masonry foundation shoes at y = 0..4.5m
  const pedGeo = new THREE.BoxGeometry(6.8, 4.6, 6.8);
  const pedCapGeo = new THREE.BoxGeometry(7.3, 0.65, 7.3);
  for (const [sx, sz] of corners) {
    const r0 = spreadAtY(0);
    const ped = new THREE.Mesh(pedGeo, stonePedMat);
    ped.position.set(sx * r0, 2.3, sz * r0);
    const cap = new THREE.Mesh(pedCapGeo, stonePedMat);
    cap.position.set(sx * r0, 4.6, sz * r0);
    tower.add(ped, cap);
  }

  // Helper to orient a structural girder cleanly between two 3D points
  const upVec = new THREE.Vector3(0, 1, 0);
  const addStrut = (
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    thickness: number,
    mat: THREE.Material
  ): void => {
    const dir = new THREE.Vector3().subVectors(p1, p0);
    const len = dir.length();
    if (len < 0.05) return;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(thickness, len, thickness), mat);
    mesh.position.copy(p0).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(upVec, dir.normalize());
    tower.add(mesh);
  };

  // 2. Multi-tier curved parabolic corner legs + X-truss lattice cross-bracing (y = 4..134m)
  const tiers: ReadonlyArray<{ y0: number; y1: number; steps: number; legW: number; braceW: number }> = [
    { y0: 4.4, y1: 34.0, steps: 6, legW: 2.5, braceW: 0.55 },
    { y0: 35.8, y1: 68.0, steps: 6, legW: 1.85, braceW: 0.45 },
    { y0: 69.5, y1: 134.0, steps: 9, legW: 1.25, braceW: 0.36 },
  ];

  const bulbGeo = new THREE.SphereGeometry(0.38, 6, 5);

  for (const tier of tiers) {
    for (let s = 0; s < tier.steps; s++) {
      const ya = tier.y0 + ((tier.y1 - tier.y0) * s) / tier.steps;
      const yb = tier.y0 + ((tier.y1 - tier.y0) * (s + 1)) / tier.steps;
      const ra = spreadAtY(ya);
      const rb = spreadAtY(yb);

      for (const [sx, sz] of corners) {
        const pa = new THREE.Vector3(sx * ra, ya, sz * ra);
        const pb = new THREE.Vector3(sx * rb, yb, sz * rb);
        addStrut(pa, pb, tier.legW, s % 2 === 0 ? ironBronzeMat : ironDarkMat);

        if (s % 2 === 1) {
          const bulb = new THREE.Mesh(bulbGeo, sparkleMat);
          bulb.position.copy(pb);
          tower.add(bulb);
        }
      }

      // Above 1st deck (y >= 35m), tie all 4 faces together with horizontal belts & X-truss diagonals!
      if (ya >= 34.0) {
        const faces: ReadonlyArray<[[number, number], [number, number]]> = [
          [[-1, -1], [1, -1]],
          [[-1, 1], [1, 1]],
          [[-1, -1], [-1, 1]],
          [[1, -1], [1, 1]],
        ];
        for (const [[ax, az], [bx, bz]] of faces) {
          const a0 = new THREE.Vector3(ax * ra, ya, az * ra);
          const b0 = new THREE.Vector3(bx * ra, ya, bz * ra);
          const a1 = new THREE.Vector3(ax * rb, yb, az * rb);
          const b1 = new THREE.Vector3(bx * rb, yb, bz * rb);
          addStrut(a0, b0, tier.braceW, ironDarkMat);
          addStrut(a0, b1, tier.braceW * 0.82, ironBronzeMat);
          addStrut(b0, a1, tier.braceW * 0.82, ironBronzeMat);
        }
      }
    }
  }

  // 3. Four Iconic Semicircular Decorative Base Arches spanning between the lower legs (y = 6..27m)
  const archSegments = 12;
  const archSpanR = 16.2;
  const archBaseY = 7.0;
  const archRise = 18.5;
  const archZ = spreadAtY(18.0);
  for (let i = 0; i < archSegments; i++) {
    const a0 = Math.PI - (i / archSegments) * Math.PI;
    const a1 = Math.PI - ((i + 1) / archSegments) * Math.PI;
    const x0 = Math.cos(a0) * archSpanR;
    const y0 = archBaseY + Math.sin(a0) * archRise;
    const x1 = Math.cos(a1) * archSpanR;
    const y1 = archBaseY + Math.sin(a1) * archRise;

    for (const side of [-1, 1]) {
      // North & South arches
      addStrut(
        new THREE.Vector3(x0, y0, side * archZ),
        new THREE.Vector3(x1, y1, side * archZ),
        1.05,
        ironBronzeMat
      );
      // West & East arches
      addStrut(
        new THREE.Vector3(side * archZ, y0, x0),
        new THREE.Vector3(side * archZ, y1, x1),
        1.05,
        ironBronzeMat
      );
      // Vertical spandrel tie up to 1st deck frieze
      const xm = (x0 + x1) * 0.5;
      const ym = (y0 + y1) * 0.5;
      addStrut(
        new THREE.Vector3(xm, ym, side * archZ),
        new THREE.Vector3(xm, 33.4, side * archZ),
        0.38,
        ironDarkMat
      );
      addStrut(
        new THREE.Vector3(side * archZ, ym, xm),
        new THREE.Vector3(side * archZ, 33.4, xm),
        0.38,
        ironDarkMat
      );
    }
  }

  // 4. Three Arcaded Observation Platforms (1st @ 34m, 2nd @ 68m, 3rd Summit @ 134m)
  const buildDeck = (y: number, halfW: number, h: number): void => {
    const w = halfW * 2;
    const main = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), ironDarkMat);
    main.position.set(0, y, 0);
    const corniceTop = new THREE.Mesh(new THREE.BoxGeometry(w + 1.4, 0.55, w + 1.4), ironBronzeMat);
    corniceTop.position.set(0, y + h * 0.5 + 0.25, 0);
    const glowBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.55, w + 0.5), warmGlowMat);
    glowBand.position.set(0, y, 0);
    tower.add(main, corniceTop, glowBand);
  };

  buildDeck(34.6, 15.2, 2.8);
  buildDeck(68.6, 9.2, 2.2);
  buildDeck(134.8, 3.8, 2.0);

  // 5. Gustave Eiffel's Summit Cupola Lantern, Golden Aviation Beacon & 168m Radio Spire
  const cupola = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.7, 5.5, 10), ironBronzeMat);
  cupola.position.set(0, 138.5, 0);
  const lanternGlass = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.85, 3.2, 10), sparkleMat);
  lanternGlass.position.set(0, 142.8, 0);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.85, 10, 8), ironDarkMat);
  dome.position.set(0, 144.5, 0);
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.58, 22.0, 8), ironDarkMat);
  spire.position.set(0, 156.0, 0);
  const tipBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 8), sparkleMat);
  tipBeacon.position.set(0, 167.4, 0);

  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xffe49c,
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beaconHalo = new THREE.Mesh(new THREE.SphereGeometry(3.4, 10, 8), haloMat);
  beaconHalo.position.set(0, 167.4, 0);
  beaconHalo.onBeforeRender = () => {
    const t = typeof performance !== 'undefined' ? performance.now() * 0.003 : 0;
    const pulse = 0.8 + Math.max(0, Math.sin(t)) * 0.65;
    beaconHalo.scale.setScalar(pulse);
    haloMat.opacity = 0.2 + Math.max(0, Math.sin(t)) * 0.32;
  };

  tower.add(cupola, lanternGlass, dome, spire, tipBeacon, beaconHalo);
  return tower;
}

/**
 * Builds the Twilight Seine River, Ornate Pont Alexandre III Bridge with 4 Golden Winged-Statue Pylons,
 * and the Grand Champ-de-Mars Formal Gardens stretching from the North Esplanade (z = -72) to z = -195.
 */
function buildSeineAndChampDeMars(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'paris_seine_and_champ_de_mars';

  const seineWaterMat = new THREE.MeshStandardMaterial({
    color: 0x2b6488,
    roughness: 0.16,
    metalness: 0.38,
    emissive: 0x1e3f58,
    emissiveIntensity: 0.18,
  });
  const quayStoneMat = new THREE.MeshLambertMaterial({ color: 0xe6dac4 });
  const bridgeStoneMat = new THREE.MeshLambertMaterial({ color: 0xefe5d2 });
  const lawnMat = new THREE.MeshLambertMaterial({ color: 0x487c49 });
  const hedgeMat = new THREE.MeshLambertMaterial({ color: 0x2d5c34 });
  const gravelMat = new THREE.MeshLambertMaterial({ color: 0xe6d8c0 });
  const ironGreenMat = new THREE.MeshLambertMaterial({ color: 0x1e4635 });
  const goldStatueMat = new THREE.MeshStandardMaterial({
    color: 0xffd25a,
    roughness: 0.24,
    metalness: 0.86,
    emissive: 0x8c5a10,
    emissiveIntensity: 0.24,
  });
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffebb3 });
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5c4033 });
  const foliageMat = new THREE.MeshLambertMaterial({ color: 0x3d6e40 });

  // 1. Shimmering Seine River channel right below the North Esplanade (z = -72.5..-97.5)
  const seinePlane = new THREE.Mesh(new THREE.PlaneGeometry(340, 26), seineWaterMat);
  seinePlane.rotation.x = -Math.PI * 0.5;
  seinePlane.position.set(0, -3.2, -85.0);
  group.add(seinePlane);

  // Carved stone river embankment quay walls along South (-72.5) and North (-97.5) banks
  const quaySouth = new THREE.Mesh(new THREE.BoxGeometry(340, 3.8, 2.2), quayStoneMat);
  quaySouth.position.set(0, -1.6, -72.6);
  const quayNorth = new THREE.Mesh(new THREE.BoxGeometry(340, 3.8, 2.2), quayStoneMat);
  quayNorth.position.set(0, -1.6, -97.6);
  group.add(quaySouth, quayNorth);

  // 2. Iconic Pont Alexandre III Spanning the Seine on the Grand Axis (x ∈ [-15, +15], z ∈ [-72.5, -97.5])
  const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(28, 1.3, 26.5), bridgeStoneMat);
  bridgeDeck.position.set(0, -0.35, -85.0);
  const archVault = new THREE.Mesh(new THREE.BoxGeometry(28.6, 1.8, 24.0), ironGreenMat);
  archVault.position.set(0, -1.65, -85.0);
  group.add(bridgeDeck, archVault);

  // Stone bridge balustrades + Belle Époque 3-globe candelabra streetlamps
  const postGeo = new THREE.CylinderGeometry(0.11, 0.16, 3.2, 7);
  const globeGeo = new THREE.SphereGeometry(0.28, 7, 6);
  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.15, 26.2), bridgeStoneMat);
    rail.position.set(sx * 13.5, 0.85, -85.0);
    group.add(rail);

    for (const lz of [-79.0, -85.0, -91.0]) {
      const post = new THREE.Mesh(postGeo, ironGreenMat);
      post.position.set(sx * 13.5, 2.8, lz);
      const gCenter = new THREE.Mesh(globeGeo, lampGlowMat);
      gCenter.position.set(sx * 13.5, 4.55, lz);
      const gLeft = new THREE.Mesh(globeGeo, lampGlowMat);
      gLeft.scale.setScalar(0.78);
      gLeft.position.set(sx * 13.5, 4.15, lz - 0.52);
      const gRight = new THREE.Mesh(globeGeo, lampGlowMat);
      gRight.scale.setScalar(0.78);
      gRight.position.set(sx * 13.5, 4.15, lz + 0.52);
      group.add(post, gCenter, gLeft, gRight);
    }
  }

  // 4 Monumental Pont Alexandre III Limestone Pylons topped with Gilded Winged Pegasus Statues!
  const pylonShaftGeo = new THREE.BoxGeometry(3.2, 13.5, 3.2);
  const pylonBaseGeo = new THREE.BoxGeometry(4.2, 2.6, 4.2);
  const pylonCapGeo = new THREE.BoxGeometry(3.8, 1.1, 3.8);
  const statueBodyGeo = new THREE.CylinderGeometry(0.45, 0.72, 2.8, 7);
  const wingGeo = new THREE.BoxGeometry(0.22, 2.4, 1.5);
  for (const sx of [-1, 1]) {
    for (const pz of [-74.5, -95.5]) {
      const px = sx * 15.6;
      const pBase = new THREE.Mesh(pylonBaseGeo, bridgeStoneMat);
      pBase.position.set(px, 1.1, pz);
      const pShaft = new THREE.Mesh(pylonShaftGeo, bridgeStoneMat);
      pShaft.position.set(px, 8.8, pz);
      const pCap = new THREE.Mesh(pylonCapGeo, bridgeStoneMat);
      pCap.position.set(px, 15.8, pz);
      const statue = new THREE.Mesh(statueBodyGeo, goldStatueMat);
      statue.position.set(px, 17.6, pz);
      const wingL = new THREE.Mesh(wingGeo, goldStatueMat);
      wingL.position.set(px - 0.55, 18.4, pz - 0.35);
      wingL.rotation.z = 0.48;
      const wingR = new THREE.Mesh(wingGeo, goldStatueMat);
      wingR.position.set(px + 0.55, 18.4, pz - 0.35);
      wingR.rotation.z = -0.48;
      group.add(pBase, pShaft, pCap, statue, wingL, wingR);
    }
  }

  // 3. Champ-de-Mars Formal French Gardens beyond the Seine (z = -98..-210)
  const parkApron = new THREE.Mesh(new THREE.BoxGeometry(280, 1.6, 120), quayStoneMat);
  parkApron.position.set(0, -0.85, -157);
  const grandPromenade = new THREE.Mesh(new THREE.BoxGeometry(32, 0.14, 114), gravelMat);
  grandPromenade.position.set(0, 0.02, -155);
  group.add(parkApron, grandPromenade);

  const lawnGeo = new THREE.BoxGeometry(62, 0.18, 96);
  const trunkGeo = new THREE.CylinderGeometry(0.38, 0.52, 3.6, 7);
  const canopyGeo = new THREE.SphereGeometry(2.65, 8, 7);

  for (const sx of [-1, 1]) {
    const lawn = new THREE.Mesh(lawnGeo, lawnMat);
    lawn.position.set(sx * 50, 0.05, -150);
    const hedgeInner = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.15, 94), hedgeMat);
    hedgeInner.position.set(sx * 18.2, 0.58, -150);
    const hedgeFront = new THREE.Mesh(new THREE.BoxGeometry(60, 1.15, 1.8), hedgeMat);
    hedgeFront.position.set(sx * 50, 0.58, -103);
    group.add(lawn, hedgeInner, hedgeFront);

    for (const tz of [-106, -116, -126, -158, -170, -182]) {
      const tx = sx * 21.5;
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.set(tx, 1.8, tz);
      const canopy = new THREE.Mesh(canopyGeo, foliageMat);
      canopy.scale.set(1.0, 1.18, 1.0);
      canopy.position.set(tx, 4.7, tz);
      group.add(trunk, canopy);
    }
  }

  return group;
}

/**
 * Builds the distant White-Domed Sacré-Cœur Basilica on the green terraced Montmartre Butte
 * and the Western Arc de Triomphe boulevard vista.
 */
function buildDistantParisMonuments(): THREE.Group {
  const g = new THREE.Group();
  const travertineWhite = new THREE.MeshLambertMaterial({
    color: 0xf9f3e8,
    emissive: 0x6b5640,
    emissiveIntensity: 0.2,
  });
  const hillGreen = new THREE.MeshLambertMaterial({ color: 0x3f7042 });
  const limestoneArch = new THREE.MeshLambertMaterial({
    color: 0xe8dbc4,
    emissive: 0x4f3d2b,
    emissiveIntensity: 0.14,
  });
  const shadowVault = new THREE.MeshLambertMaterial({ color: 0x5c5349 });

  // 1. Sacré-Cœur Basilica on Montmartre Hill (SE-East skyline vista)
  const sacre = new THREE.Group();
  sacre.name = 'paris_sacre_coeur_hill';
  sacre.position.set(106, 0, -96);
  sacre.rotation.y = -0.55;

  const hillLower = new THREE.Mesh(new THREE.CylinderGeometry(24, 34, 12, 12), hillGreen);
  hillLower.position.y = 5.5;
  const hillUpper = new THREE.Mesh(new THREE.CylinderGeometry(16, 23, 9, 12), hillGreen);
  hillUpper.position.y = 15.0;
  const grandStair = new THREE.Mesh(new THREE.BoxGeometry(7.5, 18, 16), travertineWhite);
  grandStair.position.set(0, 9.0, 16);
  grandStair.rotation.x = -0.52;

  const nave = new THREE.Mesh(new THREE.BoxGeometry(20, 13, 15), travertineWhite);
  nave.position.y = 25.5;
  const mainDrum = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 5.2, 7.5, 12), travertineWhite);
  mainDrum.position.y = 35.0;
  const mainDome = new THREE.Mesh(new THREE.SphereGeometry(4.8, 12, 10), travertineWhite);
  mainDome.scale.set(1.0, 1.48, 1.0);
  mainDome.position.y = 40.5;
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 4.2, 8), travertineWhite);
  lantern.position.y = 47.8;
  sacre.add(hillLower, hillUpper, grandStair, nave, mainDrum, mainDome, lantern);

  for (const sx of [-1, 1]) {
    const sideDrum = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.7, 5.0, 10), travertineWhite);
    sideDrum.position.set(sx * 6.8, 33.2, 2.0);
    const sideDome = new THREE.Mesh(new THREE.SphereGeometry(2.5, 10, 8), travertineWhite);
    sideDome.scale.set(1.0, 1.38, 1.0);
    sideDome.position.set(sx * 6.8, 36.6, 2.0);
    sacre.add(sideDrum, sideDome);
  }
  g.add(sacre);

  // 2. Arc de Triomphe framing the Western Grand Avenue Vista
  const arc = new THREE.Group();
  arc.name = 'paris_arc_de_triomphe';
  arc.position.set(-124, 0, -28);
  arc.rotation.y = Math.PI * 0.5;

  const pierL = new THREE.Mesh(new THREE.BoxGeometry(9.5, 24, 14), limestoneArch);
  pierL.position.set(-9.5, 12, 0);
  const pierR = new THREE.Mesh(new THREE.BoxGeometry(9.5, 24, 14), limestoneArch);
  pierR.position.set(9.5, 12, 0);
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(28.5, 9.5, 14.4), limestoneArch);
  lintel.position.set(0, 26.5, 0);
  const attic = new THREE.Mesh(new THREE.BoxGeometry(29.6, 4.2, 15.2), limestoneArch);
  attic.position.set(0, 33.2, 0);
  const vault = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 4.8, 14.6, 12), shadowVault);
  vault.rotation.x = Math.PI * 0.5;
  vault.position.set(0, 17.5, 0);
  arc.add(pierL, pierR, lintel, attic, vault);
  g.add(arc);

  return g;
}

export function createParisLandmarkGroup(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'paris_landmark_group';

  // 1. Shimmering Seine River, Pont Alexandre III with Golden Statues & Champ-de-Mars Gardens
  root.add(buildSeineAndChampDeMars());

  // 2. Monumental 168m Sculptural 3D Eiffel Tower on the Grand Northern Axis
  const eiffel = buildMonumentalEiffelTower();
  eiffel.position.set(0, 0, -142);
  root.add(eiffel);

  // 3. Distant Sacré-Cœur Basilica on Montmartre Hill & Arc de Triomphe
  root.add(buildDistantParisMonuments());

  // 4. Layered 360° Haussmann Mansard Skyline Ring (keeping the 88m North Eiffel vista wide open!)
  const distantPalettes = [
    new THREE.MeshLambertMaterial({ color: 0xf2e7d5 }), // Lutetian ivory-cream
    new THREE.MeshLambertMaterial({ color: 0xe6c37a }), // warm Parisian ochre
    new THREE.MeshLambertMaterial({ color: 0xe2a89b }), // Montmartre rose-terracotta
    new THREE.MeshLambertMaterial({ color: 0xb7cbb8 }), // Parisian sage-pistachio
    new THREE.MeshLambertMaterial({ color: 0xb4c8dc }), // Haussmann powder blue-slate
  ];
  const corniceMat = new THREE.MeshLambertMaterial({ color: 0xf7efe2 });
  const slateRoofMat = new THREE.MeshLambertMaterial({ color: 0x738ba3 });
  const warmWinMat = new THREE.MeshBasicMaterial({ color: 0xffe4a8 });
  const slateFrameMat = new THREE.MeshLambertMaterial({ color: 0x5d7084 });
  const chimneyMat = new THREE.MeshLambertMaterial({ color: 0xc2785c });

  const skylineBlocks: ReadonlyArray<{ x: number; z: number; w: number; h: number; d: number }> = [
    // Far NW & NE Riverbank Haussmann blocks flanking the open Eiffel vista (|x| >= 64)
    { x: -78, z: -62, w: 22, h: 17.5, d: 22 },
    { x: 78, z: -62, w: 22, h: 18.0, d: 22 },
    // West Boulevard skyline (leaving gap at z = -28 for Arc de Triomphe vista!)
    { x: -94, z: -58, w: 20, h: 16.5, d: 24 },
    { x: -94, z: 4, w: 20, h: 17.5, d: 26 },
    { x: -94, z: 36, w: 20, h: 15.5, d: 26 },
    { x: -94, z: 68, w: 22, h: 18.0, d: 24 },
    // East Montmartre skyline
    { x: 94, z: -48, w: 20, h: 17.0, d: 26 },
    { x: 94, z: -14, w: 20, h: 18.5, d: 28 },
    { x: 94, z: 22, w: 20, h: 16.0, d: 26 },
    { x: 94, z: 58, w: 22, h: 17.5, d: 26 },
    // South Montmartre skyline behind Place Montmartre
    { x: -56, z: 94, w: 30, h: 16.5, d: 20 },
    { x: -18, z: 96, w: 28, h: 18.5, d: 20 },
    { x: 20, z: 96, w: 28, h: 17.0, d: 20 },
    { x: 58, z: 94, w: 30, h: 18.0, d: 20 },
  ];

  for (let i = 0; i < skylineBlocks.length; i++) {
    const blk = skylineBlocks[i];
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(blk.w, blk.h, blk.d),
      distantPalettes[i % distantPalettes.length]
    );
    body.position.set(blk.x, blk.h * 0.5 - 0.5, blk.z);

    const cornice = new THREE.Mesh(
      new THREE.BoxGeometry(blk.w + 0.8, 0.55, blk.d + 0.8),
      corniceMat
    );
    cornice.position.set(blk.x, blk.h - 0.35, blk.z);

    // Pitched 4-slope Parisian zinc mansard roof + terracotta chimney clusters
    const roofR = Math.hypot(blk.w, blk.d) * 0.5;
    const mansard = new THREE.Mesh(
      new THREE.CylinderGeometry(roofR * 0.68, roofR * 0.98, 3.2, 4),
      slateRoofMat
    );
    mansard.rotation.y = Math.PI * 0.25;
    mansard.scale.set(blk.w / roofR, 1, blk.d / roofR);
    mansard.position.set(blk.x, blk.h + 1.5, blk.z);

    const chimA = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.1, 1.2), chimneyMat);
    chimA.position.set(blk.x + blk.w * 0.24, blk.h + 3.4, blk.z);
    const chimB = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.8, 1.0), chimneyMat);
    chimB.position.set(blk.x - blk.w * 0.24, blk.h + 3.2, blk.z);

    const winUpper = new THREE.Mesh(
      new THREE.BoxGeometry(blk.w + 0.16, 1.15, blk.d + 0.16),
      warmWinMat
    );
    winUpper.position.set(blk.x, blk.h * 0.78, blk.z);

    const winLower = new THREE.Mesh(
      new THREE.BoxGeometry(blk.w + 0.14, 1.1, blk.d + 0.14),
      slateFrameMat
    );
    winLower.position.set(blk.x, blk.h * 0.54, blk.z);

    const balcony = new THREE.Mesh(
      new THREE.BoxGeometry(blk.w + 0.48, 0.35, blk.d + 0.48),
      corniceMat
    );
    balcony.position.set(blk.x, blk.h * 0.66, blk.z);

    root.add(body, cornice, mansard, chimA, chimB, winUpper, winLower, balcony);
  }

  disableRaycast(root);
  return root;
}
