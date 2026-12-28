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

const VENICE_DUEL_FFA: readonly ServerSpawnPoint[] = [
  { x: 0, y: 0.1, z: -14, yaw: Math.PI },
  { x: 0, y: 0.1, z: 14, yaw: 0 },
  { x: -14, y: 0.1, z: -10, yaw: -Math.PI * 0.65 },
  { x: 14, y: 0.1, z: 10, yaw: Math.PI * 0.35 },
  { x: 14, y: 0.1, z: -10, yaw: Math.PI * 0.65 },
  { x: -14, y: 0.1, z: 10, yaw: -Math.PI * 0.35 },
  { x: -16, y: 0.1, z: -4, yaw: -Math.PI * 0.45 },
  { x: 16, y: 0.1, z: 4, yaw: Math.PI * 0.55 },
];

export const SERVER_MAP_SPAWNS: Record<MpMapId, ServerMapSpawnSet> = {
  venice_duel: {
    halfSize: 22,
    botBounds: 16,
    red: DUEL_TEAM_RED,
    blue: DUEL_TEAM_BLUE,
    ffa: VENICE_DUEL_FFA,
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

export interface ServerCoverBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function tileBox(cx: number, cz: number, halfSpan = 1.9): ServerCoverBox {
  return {
    minX: cx - halfSpan,
    maxX: cx + halfSpan,
    minZ: cz - halfSpan,
    maxZ: cz + halfSpan,
  };
}

const SERVER_MAP_COVER: Record<MpMapId, readonly ServerCoverBox[]> = {
  venice_duel: [
    tileBox(0, 0, 1.8),     // Wellhead
    tileBox(-12, -8, 1.9),  // Arcade wall NW
    tileBox(12, -8, 1.9),   // Arcade wall NE
    tileBox(-12, 8, 1.9),   // Arcade wall SW
    tileBox(12, 8, 1.9),    // Arcade wall SE
    tileBox(-4, -4, 1.5),   // Corner pillar
    tileBox(4, -4, 1.5),
    tileBox(-4, 4, 1.5),
    tileBox(4, 4, 1.5),
    tileBox(0, -8, 1.5),
    tileBox(0, 8, 1.5),
  ],
  paris_duel: [
    tileBox(-8, -8, 1.9),   // Arcade wall NW
    tileBox(8, -8, 1.9),    // Arcade wall NE
    tileBox(-8, 8, 1.9),    // Arcade wall SW
    tileBox(8, 8, 1.9),     // Arcade wall SE
    tileBox(-4, -4, 1.5),
    tileBox(4, -4, 1.5),
    tileBox(-4, 4, 1.5),
    tileBox(4, 4, 1.5),
  ],
  newyork_duel: [
    tileBox(-8, -8, 1.9),   // Arcade wall NW
    tileBox(8, -8, 1.9),    // Arcade wall NE
    tileBox(-8, 8, 1.9),    // Arcade wall SW
    tileBox(8, 8, 1.9),     // Arcade wall SE
    tileBox(-12, -12, 1.8), // HVAC NW
    tileBox(12, -12, 1.8),  // HVAC NE
    tileBox(-12, 12, 1.8),  // HVAC SW
    tileBox(12, 12, 1.8),   // HVAC SE
    tileBox(-4, -4, 1.5),
    tileBox(4, -4, 1.5),
    tileBox(-4, 4, 1.5),
    tileBox(4, 4, 1.5),
    tileBox(0, -8, 1.5),
    tileBox(0, 8, 1.5),
  ],
  venice: [
    tileBox(-12, -12, 2.5),
    tileBox(12, -12, 2.5),
    tileBox(-12, 12, 2.5),
    tileBox(12, 12, 2.5),
    tileBox(-24, 0, 2.5),
    tileBox(24, 0, 2.5),
    tileBox(0, -24, 2.5),
    tileBox(0, 24, 2.5),
  ],
  paris: [
    tileBox(0, 0, 2.8),
    tileBox(-14, -14, 2.5),
    tileBox(14, -14, 2.5),
    tileBox(-14, 14, 2.5),
    tileBox(14, 14, 2.5),
    tileBox(-28, 0, 2.5),
    tileBox(28, 0, 2.5),
  ],
  newyork: [
    tileBox(0, 0, 5.5),     // Central abyss/tower separation
    tileBox(-16, -16, 2.2),
    tileBox(16, -16, 2.2),
    tileBox(-16, 16, 2.2),
    tileBox(16, 16, 2.2),
  ],
};

function segmentIntersectsBox(
  x1: number,
  z1: number,
  dx: number,
  dz: number,
  b: ServerCoverBox
): boolean {
  let tMin = 0.02;
  let tMax = 0.98;

  if (Math.abs(dx) < 1e-6) {
    if (x1 < b.minX || x1 > b.maxX) return false;
  } else {
    const inv = 1 / dx;
    let t1 = (b.minX - x1) * inv;
    let t2 = (b.maxX - x1) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  if (Math.abs(dz) < 1e-6) {
    if (z1 < b.minZ || z1 > b.maxZ) return false;
  } else {
    const inv = 1 / dz;
    let t1 = (b.minZ - z1) * inv;
    let t2 = (b.maxZ - z1) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  return tMin <= tMax;
}

export function hasServerLineOfSight(
  mapId: MpMapId,
  x1: number,
  z1: number,
  x2: number,
  z2: number
): boolean {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const boxes = SERVER_MAP_COVER[mapId];
  for (let i = 0; i < boxes.length; i++) {
    if (segmentIntersectsBox(x1, z1, dx, dz, boxes[i])) {
      return false;
    }
  }
  return true;
}

export function isBlockedByServerCover(
  mapId: MpMapId,
  x: number,
  z: number,
  radius = 0.65
): boolean {
  const boxes = SERVER_MAP_COVER[mapId];
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (
      x >= b.minX - radius &&
      x <= b.maxX + radius &&
      z >= b.minZ - radius &&
      z <= b.maxZ + radius
    ) {
      return true;
    }
  }
  return false;
}

export function isMapHazardPos(mapId: MpMapId, x: number, z: number): boolean {
  if (mapId === 'venice_duel' || mapId === 'newyork_duel') {
    if (Math.abs(x) > 17.5 || Math.abs(z) > 17.5) return true;
    if (Math.abs(z) < 2.2) {
      // Crossable bridges sit at x = -8 and x = +8
      const onWestBridge = Math.abs(x + 8) < 1.9;
      const onEastBridge = Math.abs(x - 8) < 1.9;
      return !onWestBridge && !onEastBridge;
    }
  } else if (mapId === 'newyork') {
    if (Math.abs(x) < 5.5 && Math.abs(z) < 5.5) return true;
  }
  return false;
}
