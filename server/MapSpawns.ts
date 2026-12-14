import type { MpMapId, MpTeam } from '../src/shared/MultiplayerTypes.js';

export interface ServerSpawnPoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface ServerMapSpawnSet {
  halfSize: number;
  botBounds: number;
  red: readonly ServerSpawnPoint[];
  blue: readonly ServerSpawnPoint[];
  ffa: readonly ServerSpawnPoint[];
}

const DUEL_TEAM_RED: readonly ServerSpawnPoint[] = [
  { x: -4, y: 0.1, z: -14, yaw: Math.PI },
  { x: 4, y: 0.1, z: -14, yaw: Math.PI },
  { x: -10, y: 0.1, z: -14, yaw: Math.PI * 0.92 },
  { x: 10, y: 0.1, z: -14, yaw: -Math.PI * 0.92 },
];

const DUEL_TEAM_BLUE: readonly ServerSpawnPoint[] = [
  { x: 4, y: 0.1, z: 14, yaw: 0 },
  { x: -4, y: 0.1, z: 14, yaw: 0 },
  { x: 10, y: 0.1, z: 14, yaw: -0.25 },
  { x: -10, y: 0.1, z: 14, yaw: 0.25 },
];

const DUEL_FFA: readonly ServerSpawnPoint[] = [
  { x: 0, y: 0.1, z: -14, yaw: Math.PI },
  { x: 0, y: 0.1, z: 14, yaw: 0 },
  { x: -14, y: 0.1, z: -10, yaw: -Math.PI * 0.65 },
  { x: 14, y: 0.1, z: 10, yaw: Math.PI * 0.35 },
  { x: 14, y: 0.1, z: -10, yaw: Math.PI * 0.65 },
  { x: -14, y: 0.1, z: 10, yaw: -Math.PI * 0.35 },
  { x: -14, y: 0.1, z: 0, yaw: -Math.PI * 0.5 },
  { x: 14, y: 0.1, z: 0, yaw: Math.PI * 0.5 },
];

export const SERVER_MAP_SPAWNS: Record<MpMapId, ServerMapSpawnSet> = {
  venice_duel: {
    halfSize: 22,
    botBounds: 16,
    red: DUEL_TEAM_RED,
    blue: DUEL_TEAM_BLUE,
    ffa: DUEL_FFA,
  },
  paris_duel: {
    halfSize: 22,
    botBounds: 16,
    red: DUEL_TEAM_RED,
    blue: DUEL_TEAM_BLUE,
    ffa: DUEL_FFA,
  },
  newyork_duel: {
    halfSize: 22,
    botBounds: 15,
    red: DUEL_TEAM_RED,
    blue: DUEL_TEAM_BLUE,
    ffa: [
      { x: 0, y: 0.1, z: -15, yaw: Math.PI },
      { x: 0, y: 0.1, z: 15, yaw: 0 },
      { x: -14, y: 0.1, z: -14, yaw: -Math.PI * 0.75 },
      { x: 14, y: 0.1, z: 14, yaw: Math.PI * 0.25 },
      { x: 14, y: 0.1, z: -14, yaw: Math.PI * 0.75 },
      { x: -14, y: 0.1, z: 14, yaw: -Math.PI * 0.25 },
    ],
  },
  venice: {
    halfSize: 72,
    botBounds: 46,
    red: [
      { x: -16, y: 0.1, z: -42, yaw: Math.PI },
      { x: -6, y: 0.1, z: -42, yaw: Math.PI },
      { x: 6, y: 0.1, z: -42, yaw: Math.PI },
      { x: 16, y: 0.1, z: -42, yaw: Math.PI },
    ],
    blue: [
      { x: 16, y: 0.1, z: 42, yaw: 0 },
      { x: 6, y: 0.1, z: 42, yaw: 0 },
      { x: -6, y: 0.1, z: 42, yaw: 0 },
      { x: -16, y: 0.1, z: 42, yaw: 0 },
    ],
    ffa: [
      { x: -24, y: 0.1, z: -36, yaw: Math.PI * 0.85 },
      { x: 24, y: 0.1, z: -36, yaw: -Math.PI * 0.85 },
      { x: -24, y: 0.1, z: 36, yaw: Math.PI * 0.15 },
      { x: 24, y: 0.1, z: 36, yaw: -Math.PI * 0.15 },
      { x: -40, y: 0.1, z: 0, yaw: -Math.PI * 0.5 },
      { x: 40, y: 0.1, z: 0, yaw: Math.PI * 0.5 },
      { x: 0, y: 0.1, z: -44, yaw: Math.PI },
      { x: 0, y: 0.1, z: 44, yaw: 0 },
    ],
  },
  paris: {
    halfSize: 72,
    botBounds: 50,
    red: [
      { x: -16, y: 0.1, z: -48, yaw: Math.PI },
      { x: -6, y: 0.1, z: -48, yaw: Math.PI },
      { x: 6, y: 0.1, z: -48, yaw: Math.PI },
      { x: 16, y: 0.1, z: -48, yaw: Math.PI },
    ],
    blue: [
      { x: 16, y: 0.1, z: 48, yaw: 0 },
      { x: 6, y: 0.1, z: 48, yaw: 0 },
      { x: -6, y: 0.1, z: 48, yaw: 0 },
      { x: -16, y: 0.1, z: 48, yaw: 0 },
    ],
    ffa: [
      { x: -28, y: 0.1, z: -44, yaw: Math.PI * 0.85 },
      { x: 28, y: 0.1, z: -44, yaw: -Math.PI * 0.85 },
      { x: -28, y: 0.1, z: 44, yaw: Math.PI * 0.15 },
      { x: 28, y: 0.1, z: 44, yaw: -Math.PI * 0.15 },
      { x: -50, y: 0.1, z: 0, yaw: -Math.PI * 0.5 },
      { x: 50, y: 0.1, z: 0, yaw: Math.PI * 0.5 },
      { x: 0, y: 0.1, z: -50, yaw: Math.PI },
      { x: 0, y: 0.1, z: 50, yaw: 0 },
    ],
  },
  newyork: {
    halfSize: 42,
    botBounds: 30,
    red: [
      { x: -24, y: 0.1, z: -24, yaw: -Math.PI * 0.75 },
      { x: -16, y: 0.1, z: -24, yaw: Math.PI },
      { x: 16, y: 0.1, z: -24, yaw: Math.PI },
      { x: 24, y: 0.1, z: -24, yaw: Math.PI * 0.75 },
    ],
    blue: [
      { x: 24, y: 0.1, z: 24, yaw: Math.PI * 0.25 },
      { x: 16, y: 0.1, z: 24, yaw: 0 },
      { x: -16, y: 0.1, z: 24, yaw: 0 },
      { x: -24, y: 0.1, z: 24, yaw: -Math.PI * 0.25 },
    ],
    ffa: [
      { x: -24, y: 0.1, z: -24, yaw: -Math.PI * 0.75 },
      { x: 24, y: 0.1, z: -24, yaw: Math.PI * 0.75 },
      { x: -24, y: 0.1, z: 24, yaw: -Math.PI * 0.25 },
      { x: 24, y: 0.1, z: 24, yaw: Math.PI * 0.25 },
      { x: -16, y: 0.1, z: -16, yaw: -Math.PI * 0.75 },
      { x: 16, y: 0.1, z: 16, yaw: Math.PI * 0.25 },
      { x: 16, y: 0.1, z: -16, yaw: Math.PI * 0.75 },
      { x: -16, y: 0.1, z: 16, yaw: -Math.PI * 0.25 },
    ],
  },
};

export function pickTeamSpawn(
  mapId: MpMapId,
  team: MpTeam,
  slotIndex: number
): ServerSpawnPoint {
  const set = SERVER_MAP_SPAWNS[mapId];
  const pool = team === 'red' ? set.red : team === 'blue' ? set.blue : set.ffa;
  return pool[slotIndex % pool.length];
}

export function pickSafestSpawn(
  mapId: MpMapId,
  team: MpTeam,
  avoidPositions: ReadonlyArray<{ x: number; z: number }>
): ServerSpawnPoint {
  const set = SERVER_MAP_SPAWNS[mapId];
  const pool = team === 'red' ? set.red : team === 'blue' ? set.blue : set.ffa;

  if (avoidPositions.length === 0) {
    return pool[Math.floor(Math.random() * pool.length)];
  }

  let best = pool[0];
  let bestMinDistSq = -1;

  for (const sp of pool) {
    let minDistSq = Infinity;
    for (const av of avoidPositions) {
      const dx = sp.x - av.x;
      const dz = sp.z - av.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDistSq) minDistSq = dSq;
    }
    if (minDistSq > bestMinDistSq) {
      bestMinDistSq = minDistSq;
      best = sp;
    }
  }

  return best;
}
