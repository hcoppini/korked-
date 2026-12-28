export type MpGameMode = 'ffa' | 'tdm' | '1v1' | '2v2';

export type MpMapId =
  | 'venice'
  | 'paris'
  | 'newyork'
  | 'venice_duel'
  | 'paris_duel'
  | 'newyork_duel';

export type MpTeam = 'none' | 'red' | 'blue';

export type MpRoomVisibility = 'public' | 'private';

export type MpRoomState = 'lobby' | 'countdown' | 'playing' | 'round_end' | 'match_end';

export type MpKillSource = 'direct' | 'ricochet' | 'toothpick' | 'hazard' | 'railgun';

export type PlumageId =
  | 'street_grey'
  | 'ivory_dove'
  | 'paris_indigo'
  | 'nicobar_prism'
  | 'obsidian_crow';

export type HeadwearId = 'none' | 'beret' | 'crown' | 'broken_halo';

export type MpWeaponSlot =
  | 'popgun'
  | 'scatter'
  | 'seltzer'
  | 'glacier'
  | 'prism'
  | 'archangel'
  | 'shiv';

export const MP_COMPETITIVE_WEAPONS: readonly MpWeaponSlot[] = [
  'popgun',
  'scatter',
  'seltzer',
  'shiv',
];

export const MP_MAX_HP = 100;
export const MP_SPAWN_PROTECTION_MS = 1500;

export function getReboundDamageMultiplier(bounceCount: number): number {
  if (bounceCount <= 0) return 1.0;
  if (bounceCount === 1) return 2.0;
  if (bounceCount === 2) return 2.5;
  return 3.5;
}

export interface MpWardrobeSync {
  popgun: string;
  shiv: string;
  wingBling: string;
  plumage?: PlumageId;
  headwear?: HeadwearId;
}

export interface MpRoomConfig {
  name: string;
  visibility: MpRoomVisibility;
  mode: MpGameMode;
  mapId: MpMapId;
  scoreLimit: number;
  roundTimeSec: number;
  matchTimeSec: number;
}

export interface MpPlayerInfo {
  id: string;
  name: string;
  isBot: boolean;
  isHost: boolean;
  team: MpTeam;
  alive: boolean;
  hp: number;
  maxHp: number;
  spawnProtected?: boolean;
  kills: number;
  deaths: number;
  score: number;
  wardrobe: MpWardrobeSync;
}

export interface MpPlayerTransform {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  vx: number;
  vy: number;
  vz: number;
  isGrounded: boolean;
  isSliding: boolean;
  isRushing: boolean;
  hasCork: boolean;
  alive: boolean;
  hp?: number;
  maxHp?: number;
  weaponSlot?: MpWeaponSlot;
  spawnProtected?: boolean;
}

export interface MpPublicRoomSummary {
  id: string;
  code: string;
  name: string;
  mode: MpGameMode;
  mapId: MpMapId;
  state: MpRoomState;
  playerCount: number;
  maxPlayers: number;
  hostName: string;
}

export interface MpRoomSnapshot {
  id: string;
  code: string;
  config: MpRoomConfig;
  state: MpRoomState;
  hostId: string;
  players: MpPlayerInfo[];
  maxPlayers: number;
  roundNumber: number;
  teamScores: { red: number; blue: number };
  timeRemainingSec: number;
  countdownSec: number;
  winnerLabel: string | null;
  winnerTeam: MpTeam | null;
}

export interface MpProjectileFireEvent {
  projId: string;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  weaponSlot?: MpWeaponSlot;
  speed?: number;
}

export interface MpStabEvent {
  ownerId: string;
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
}

export interface MpDamageEvent {
  attackerId: string | null;
  attackerName: string;
  victimId: string;
  victimName: string;
  damage: number;
  remainingHp: number;
  maxHp: number;
  source: MpKillSource;
  weaponSlot?: MpWeaponSlot;
  bounceCount: number;
  isHeadshot: boolean;
  hitX: number;
  hitY: number;
  hitZ: number;
}

export interface MpKillEvent {
  killerId: string | null;
  killerName: string;
  killerTeam: MpTeam;
  victimId: string;
  victimName: string;
  victimTeam: MpTeam;
  source: MpKillSource;
  bounceCount: number;
  hitX: number;
  hitY: number;
  hitZ: number;
  isHeadshot?: boolean;
  weaponSlot?: MpWeaponSlot;
  tags?: string[];
  streakLabel?: string;
}

export interface MpSpawnAssignment {
  playerId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

// ---------- Client -> Server Messages ----------

export type ClientToServerMessage =
  | { type: 'hello'; name: string; wardrobe: MpWardrobeSync }
  | { type: 'rooms:list' }
  | { type: 'room:create'; config: Partial<MpRoomConfig> & { name: string } }
  | { type: 'room:join'; roomId?: string; code?: string }
  | { type: 'room:leave' }
  | { type: 'room:update_config'; patch: Partial<MpRoomConfig> }
  | { type: 'room:switch_team'; team?: MpTeam }
  | { type: 'room:add_bot'; team?: MpTeam }
  | { type: 'room:remove_bot'; botId?: string }
  | { type: 'room:kick'; playerId: string }
  | { type: 'room:start' }
  | { type: 'room:rematch' }
  | { type: 'room:return_lobby' }
  | {
      type: 'player:state';
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitch: number;
      vx: number;
      vy: number;
      vz: number;
      isGrounded: boolean;
      isSliding: boolean;
      isRushing: boolean;
      hasCork: boolean;
      weaponSlot?: MpWeaponSlot;
    }
  | {
      type: 'combat:fire';
      projId: string;
      x: number;
      y: number;
      z: number;
      dx: number;
      dy: number;
      dz: number;
      weaponSlot?: MpWeaponSlot;
      speed?: number;
    }
  | {
      type: 'combat:stab';
      x: number;
      y: number;
      z: number;
      dx: number;
      dy: number;
      dz: number;
    }
  | {
      type: 'combat:hit';
      victimId: string;
      source: MpKillSource;
      bounceCount: number;
      hitX: number;
      hitY: number;
      hitZ: number;
      weaponSlot?: MpWeaponSlot;
      isHeadshot?: boolean;
    };

// ---------- Server -> Client Messages ----------

export type ServerToClientMessage =
  | { type: 'welcome'; playerId: string; serverVersion: string }
  | { type: 'rooms:list_result'; rooms: MpPublicRoomSummary[] }
  | { type: 'room:state'; room: MpRoomSnapshot }
  | { type: 'room:error'; message: string }
  | { type: 'room:kicked'; reason: string }
  | { type: 'match:countdown'; seconds: number; room: MpRoomSnapshot }
  | { type: 'match:round_start'; roundNumber: number; spawns: MpSpawnAssignment[]; room: MpRoomSnapshot }
  | { type: 'match:spawn'; spawn: MpSpawnAssignment }
  | {
      type: 'match:snapshot';
      tick: number;
      timeRemainingSec: number;
      teamScores: { red: number; blue: number };
      transforms: MpPlayerTransform[];
    }
  | { type: 'combat:fire'; event: MpProjectileFireEvent }
  | { type: 'combat:stab'; event: MpStabEvent }
  | { type: 'combat:damage'; event: MpDamageEvent }
  | { type: 'combat:kill'; event: MpKillEvent; room: MpRoomSnapshot }
  | {
      type: 'match:round_end';
      roundNumber: number;
      winnerTeam: MpTeam | null;
      winnerLabel: string;
      room: MpRoomSnapshot;
    }
  | {
      type: 'match:end';
      winnerTeam: MpTeam | null;
      winnerLabel: string;
      room: MpRoomSnapshot;
    };

// ---------- Mode & Map Metadata ----------

export interface MpModeMeta {
  id: MpGameMode;
  label: string;
  shortLabel: string;
  description: string;
  maxPlayers: number;
  teamBased: boolean;
  roundBased: boolean;
  defaultScoreLimit: number;
  scoreLimitOptions: readonly number[];
  defaultMapId: MpMapId;
  defaultRoundTimeSec: number;
  defaultMatchTimeSec: number;
}

export const MP_MODE_META: Record<MpGameMode, MpModeMeta> = {
  ffa: {
    id: 'ffa',
    label: 'FREE-FOR-ALL',
    shortLabel: 'FFA',
    description: 'Every pigeon for themselves. 100 HP rebound arena combat — bank shots & headshots deal bonus damage.',
    maxPlayers: 8,
    teamBased: false,
    roundBased: false,
    defaultScoreLimit: 15,
    scoreLimitOptions: [10, 15, 25, 30],
    defaultMapId: 'venice',
    defaultRoundTimeSec: 0,
    defaultMatchTimeSec: 300,
  },
  tdm: {
    id: 'tdm',
    label: 'TEAM DEATHMATCH',
    shortLabel: 'TDM',
    description: 'Red vs Blue flock skirmish up to 4v4. 100 HP rebound arena combat to the elimination cap.',
    maxPlayers: 8,
    teamBased: true,
    roundBased: false,
    defaultScoreLimit: 25,
    scoreLimitOptions: [15, 25, 40, 50],
    defaultMapId: 'paris',
    defaultRoundTimeSec: 0,
    defaultMatchTimeSec: 360,
  },
  '1v1': {
    id: '1v1',
    label: '1V1 DUEL',
    shortLabel: '1V1',
    description: 'Compact arena showdown. 100 HP per round with amplified rebound bank-shot damage.',
    maxPlayers: 2,
    teamBased: true,
    roundBased: true,
    defaultScoreLimit: 5,
    scoreLimitOptions: [3, 5, 7, 10],
    defaultMapId: 'venice_duel',
    defaultRoundTimeSec: 60,
    defaultMatchTimeSec: 0,
  },
  '2v2': {
    id: '2v2',
    label: '2V2 WINGMAN',
    shortLabel: '2V2',
    description: 'Tight duo rounds on compact themed arenas. 100 HP rebound combat — eliminate both rivals to take the round.',
    maxPlayers: 4,
    teamBased: true,
    roundBased: true,
    defaultScoreLimit: 5,
    scoreLimitOptions: [3, 5, 7, 10],
    defaultMapId: 'paris_duel',
    defaultRoundTimeSec: 75,
    defaultMatchTimeSec: 0,
  },
};

export interface MpMapMeta {
  id: MpMapId;
  name: string;
  theme: 'venice' | 'paris' | 'newyork';
  sizeTag: 'DUEL' | 'FULL';
  subtitle: string;
  recommendedModes: readonly MpGameMode[];
}

export const MP_MAPS: readonly MpMapMeta[] = [
  {
    id: 'venice_duel',
    name: 'Venice Courtyard',
    theme: 'venice',
    sizeTag: 'DUEL',
    subtitle: '44m compact campo • canal bridge & bank-shot arcades',
    recommendedModes: ['1v1', '2v2'],
  },
  {
    id: 'paris_duel',
    name: 'Paris Bistro Alley',
    theme: 'paris',
    sizeTag: 'DUEL',
    subtitle: '44m Montmartre square • 45° guild mirrors & metro updrafts',
    recommendedModes: ['1v1', '2v2'],
  },
  {
    id: 'newyork_duel',
    name: 'NY Twin Rooftops',
    theme: 'newyork',
    sizeTag: 'DUEL',
    subtitle: '44m skyline duel • twin iron skybridges & steam vents',
    recommendedModes: ['1v1', '2v2'],
  },
  {
    id: 'venice',
    name: 'Venice Piazza',
    theme: 'venice',
    sizeTag: 'FULL',
    subtitle: 'Full wave arena • Grand Canal, Rialto & rooftops',
    recommendedModes: ['ffa', 'tdm'],
  },
  {
    id: 'paris',
    name: 'Paris Boulevard',
    theme: 'paris',
    sizeTag: 'FULL',
    subtitle: 'Full wave arena • Place Montmartre & Haussmann avenues',
    recommendedModes: ['ffa', 'tdm'],
  },
  {
    id: 'newyork',
    name: 'New York Skyline',
    theme: 'newyork',
    sizeTag: 'FULL',
    subtitle: 'Full wave arena • 4 Midtown rooftops & abyss canyons',
    recommendedModes: ['ffa', 'tdm'],
  },
];

export function isDuelMap(mapId: MpMapId): boolean {
  return mapId === 'venice_duel' || mapId === 'paris_duel' || mapId === 'newyork_duel';
}

export function getMapsForMode(mode: MpGameMode): readonly MpMapMeta[] {
  if (mode === '1v1' || mode === '2v2') {
    return MP_MAPS.filter((m) => m.sizeTag === 'DUEL');
  }
  return MP_MAPS;
}

export function getMapMeta(mapId: MpMapId): MpMapMeta {
  return MP_MAPS.find((m) => m.id === mapId) ?? MP_MAPS[0];
}
