import * as THREE from 'three';
import { GameConfig } from '../config/GameConfig.js';
import { audioSynth } from '../../engine/audio/AudioSynth.js';
import { toColliderSet, type ArenaBox, type ColliderSet } from '../types/WorldTypes.js';
import { evalRampSurfaceY, getRampMeta, type RampSurfaceMeta } from '../world/AlleyLevel.js';
import {
  getReboundDamageMultiplier,
  type CorkMode,
  type DamageResult,
  type HitMeta,
  type ProjectileTarget,
} from '../types/CombatTypes.js';
import type { IParticleSystem } from '../types/EffectsTypes.js';
import {
  ARCHANGEL_MAX_CHAINS,
  MAX_PRISM_SHARDS_PER_SHOT,
  PRISM_RAINBOW_COLORS,
  computePrismReboundSplit,
  findNextArchangelChainTarget,
} from '../combat/BossDropAbilities.js';

export type CorkAudioEvent = 'pop' | 'ricochet';

export type CorkAudioCallback = (
  event: CorkAudioEvent,
  bounceIndex: number,
  position: THREE.Vector3,
  isPlayer: boolean,
  pitchMul?: number
) => void;

export interface CorkProjectileOptions {
  mode?: CorkMode;
  speed?: number;
  gravity?: number;
  maxBounces?: number;
  boreMult?: number;
  pinballGrowth?: boolean;
  pierceArmor?: boolean;
  suppressSpawnAudio?: boolean;
  onDrillShockwave?: (hitPoint: THREE.Vector3, dir: THREE.Vector3) => void;
  isShrapnel?: boolean;
  prismColorHex?: number;
  prismLineageState?: { spawned: number };
  onSpawnProjectile?: (projectile: CorkProjectile) => void;
  onMiss?: () => void;
  onHit?: (
    isRicochet: boolean,
    target: THREE.Object3D,
    bounceCount: number,
    hitPoint: THREE.Vector3,
    result?: DamageResult,
    meta?: HitMeta
  ) => void;
  onTavernSignHit?: (
    hitPoint: THREE.Vector3,
    signId?: string,
    isStreetBumper?: boolean
  ) => void;
  onCollateral?: (killCount: number, hitPoint: THREE.Vector3) => void;
  audioCallback?: CorkAudioCallback;
  listenerPosition?: THREE.Vector3;
  enableMagnetism?: boolean;
  enemyOrbs?: readonly CorkProjectile[];
  onOrbNuke?: (
    orb: CorkProjectile,
    hitPoint: THREE.Vector3,
    bounceCount: number
  ) => number | void;
}

export interface CorkPreviewStep {
  segStart: THREE.Vector3;
  segEnd: THREE.Vector3;
  hasHit: boolean;
  hitPoint: THREE.Vector3;
  hitNormal: THREE.Vector3;
  isFloorSkim: boolean;
}

export interface CorkPreviewResult {
  stepCount: number;
  lockedOnTarget: boolean;
  hitTargetIds: ReadonlySet<string>;
  hitOrbs: readonly CorkProjectile[];
}

interface AudioSynthWithVolume {
  playCorkPop(pitchMul?: number, volume?: number, pan?: number): void;
  playRicochet(bounceIndex?: number, volume?: number, pan?: number): void;
}

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

const TRAIL_MAX_POINTS = 16;
const TRAIL_VERTS_PER_POINT = 4;
const TRAIL_MAX_VERTS = TRAIL_MAX_POINTS * TRAIL_VERTS_PER_POINT;
const TRAIL_INDICES_PER_SEG = 12;
const TRAIL_MAX_INDICES = (TRAIL_MAX_POINTS - 1) * TRAIL_INDICES_PER_SEG;
const TRAIL_POOL_CAP = 24;
const TRAIL_MIN_SEG_DIST_SQ = 0.35 * 0.35;
const MAX_SUB_STEPS = 4;
const NEAR_WALL_BACKTRACK = 0.35;
const THROWN_SHIV_SPEED = 56.0;
const THROWN_SHIV_MAX_RANGE = 18.0;
const THROWN_SHIV_RADIUS = 0.07;
const SHRAPNEL_SPEED = 46.0;
const SHRAPNEL_MAX_BOUNCES = 2;
const SHRAPNEL_SCALE = 0.65;
const PRISM_BEAM_SPEED = 62.0;
const PRISM_BEAM_MAX_BOUNCES = 3;
const PRISM_SHARD_SPEED = 56.0;
const PRISM_SHARD_MAX_BOUNCES = 2;
const SCATTER_PELLET_SPEED = 58.0;
const SCATTER_PELLET_MAX_BOUNCES = 2;
const SCATTER_PELLET_MAX_RANGE = 22.0;
const SELTZER_BURST_SPEED = 72.0;
const SELTZER_BURST_MAX_BOUNCES = 1;
const ARCHANGEL_BEAM_SPEED = 68.0;
const ARCHANGEL_BEAM_MAX_BOUNCES = 3;
const GLACIER_CRYO_SPEED = 48.0;
const GLACIER_CRYO_MAX_BOUNCES = 3;
const BOSS_SPEAR_SPEED = 34.0;
const BOSS_SPEAR_RADIUS = 0.22;
const BOSS_CHAKRAM_SPEED = 26.0;
const BOSS_CHAKRAM_MAX_BOUNCES = 2;
const BOSS_CHAKRAM_RADIUS = 0.28;
const BOSS_ICE_SHARD_SPEED = 30.0;
const BOSS_ICE_SHARD_MAX_BOUNCES = 1;
const BOSS_ICE_SHARD_RADIUS = 0.2;
const BOSS_PRISM_BOLT_SPEED = 32.0;
const BOSS_PRISM_BOLT_MAX_BOUNCES = 2;
const BOSS_PRISM_BOLT_RADIUS = 0.2;
const BOSS_DIVINE_LANCE_SPEED = 36.0;
const BOSS_DIVINE_LANCE_RADIUS = 0.22;
const PINBALL_MAX_BOUNCES = 8;
const PINBALL_RADIUS_GROWTH = 1.25;
const PINBALL_SPEED_GROWTH = 1.15;
const PINBALL_MAGNETISM_STEP_DEG = 4;

const REBOUND_COLOR_1 = 0x38e8ff;
const REBOUND_COLOR_2 = 0xffc83d;
const REBOUND_COLOR_3 = 0xff38b8;

function isEnemyProjectileMode(mode: CorkMode): boolean {
  return (
    mode === 'enemy_orb' ||
    mode === 'sniper_bolt' ||
    mode === 'boss_spear' ||
    mode === 'boss_chakram' ||
    mode === 'boss_ice_shard' ||
    mode === 'boss_prism_bolt' ||
    mode === 'boss_divine_lance'
  );
}

// Shared geometries, materials, and pools (zero per-shot leak)
let _corkGeo: THREE.CylinderGeometry | null = null;
let _bandGeo: THREE.CylinderGeometry | null = null;
let _orbGeo: THREE.SphereGeometry | null = null;
let _orbHaloGeo: THREE.TorusGeometry | null = null;
let _sniperBoltGeo: THREE.CylinderGeometry | null = null;
let _shivShaftGeo: THREE.ConeGeometry | null = null;
let _shivOliveGeo: THREE.SphereGeometry | null = null;
let _shivBandGeo: THREE.CylinderGeometry | null = null;
let _prismCoreGeo: THREE.CylinderGeometry | null = null;
let _prismHaloGeo: THREE.TorusGeometry | null = null;
let _bossSpearGeo: THREE.ConeGeometry | null = null;
let _bossSpearShaftGeo: THREE.CylinderGeometry | null = null;
let _bossChakramGeo: THREE.TorusGeometry | null = null;
let _bossChakramInnerGeo: THREE.TorusGeometry | null = null;
let _corkMat: THREE.MeshLambertMaterial | null = null;
let _railCorkMat: THREE.MeshBasicMaterial | null = null;
let _bandMat: THREE.MeshBasicMaterial | null = null;
let _enemyOrbMat: THREE.MeshBasicMaterial | null = null;
let _enemyHaloMat: THREE.MeshBasicMaterial | null = null;
let _thermalOrbMat: THREE.MeshBasicMaterial | null = null;
let _thermalHaloMat: THREE.MeshBasicMaterial | null = null;
let _lockedOrbMat: THREE.MeshBasicMaterial | null = null;
let _lockedHaloMat: THREE.MeshBasicMaterial | null = null;
let _sniperBoltMat: THREE.MeshBasicMaterial | null = null;
let _parriedOrbMat: THREE.MeshBasicMaterial | null = null;
let _shivShaftMat: THREE.MeshLambertMaterial | null = null;
let _shivOliveMat: THREE.MeshLambertMaterial | null = null;
let _shivBandMat: THREE.MeshBasicMaterial | null = null;
let _prismCoreMat: THREE.MeshBasicMaterial | null = null;
let _prismHaloMat: THREE.MeshBasicMaterial | null = null;
let _prismGoldMat: THREE.MeshBasicMaterial | null = null;
let _glacierCoreMat: THREE.MeshBasicMaterial | null = null;
let _glacierHaloMat: THREE.MeshBasicMaterial | null = null;
let _scatterMat: THREE.MeshBasicMaterial | null = null;
let _seltzerMat: THREE.MeshBasicMaterial | null = null;
let _archangelCoreMat: THREE.MeshBasicMaterial | null = null;
let _bossIceCoreMat: THREE.MeshBasicMaterial | null = null;
let _bossPrismBoltMat: THREE.MeshBasicMaterial | null = null;
let _reboundGlowMat1: THREE.MeshBasicMaterial | null = null;
let _reboundGlowMat2: THREE.MeshBasicMaterial | null = null;
let _reboundGlowMat3: THREE.MeshBasicMaterial | null = null;
const _prismShardMatCache = new Map<number, THREE.MeshBasicMaterial>();
let _bossSpearMat: THREE.MeshBasicMaterial | null = null;
let _bossSpearGlowMat: THREE.MeshBasicMaterial | null = null;
let _bossChakramMat: THREE.MeshBasicMaterial | null = null;
let _trailMat: THREE.MeshBasicMaterial | null = null;
let _sharedTrailIndexAttr: THREE.Uint16BufferAttribute | null = null;
const _trailPool: THREE.BufferGeometry[] = [];

interface LegacyColliderCacheEntry {
  len: number;
  first: THREE.Object3D | undefined;
  last: THREE.Object3D | undefined;
  set: ColliderSet;
}

const _legacyColliderCache = new WeakMap<
  THREE.Object3D[],
  LegacyColliderCacheEntry
>();

// Module-level scratch objects (zero hot-loop allocations)
const _forwardZ = new THREE.Vector3(0, 0, 1);
const _tmpDir = new THREE.Vector3();
const _tmpNormal = new THREE.Vector3();
const _tmpBestNormal = new THREE.Vector3();
const _tmpBackStart = new THREE.Vector3();
const _tmpImpactCenter = new THREE.Vector3();
const _tmpOffset = new THREE.Vector3();
const _tmpTargetCenter = new THREE.Vector3();
const _tmpToTarget = new THREE.Vector3();
const _tmpBestDir = new THREE.Vector3();
const _tmpIdealDir = new THREE.Vector3();
const _tmpSegDir = new THREE.Vector3();
const _tmpHelper = new THREE.Vector3();
const _tmpSideA = new THREE.Vector3();
const _tmpSideB = new THREE.Vector3();
const _tmpPrevSideA = new THREE.Vector3();
const _tmpColor = new THREE.Color();
const _tmpTargetBox = new THREE.Box3();
const _tmpInvMatrix = new THREE.Matrix4();
const _tmpLocalOrigin = new THREE.Vector3();
const _tmpLocalDir = new THREE.Vector3();
const _tmpLocalPoint = new THREE.Vector3();
const _tmpCandPoint = new THREE.Vector3();
const _tmpCandNormal = new THREE.Vector3();
const _tmpBestHitPoint = new THREE.Vector3();
const _rayFallbackWalls: THREE.Object3D[] = [];
const _aliveTargetMeshes: THREE.Object3D[] = [];
const _targetLookupMap = new Map<
  THREE.Object3D,
  ProjectileTarget | THREE.Object3D
>();

interface RailTargetHitRecord {
  target: ProjectileTarget | THREE.Object3D;
  mesh: THREE.Object3D;
  id: string;
  dist: number;
  point: THREE.Vector3;
}

const _railHitPool: RailTargetHitRecord[] = [];
const _railHitSeenIds = new Set<string>();
const _orbHitScratch: { orb: CorkProjectile; point: THREE.Vector3 }[] = [];
const _previewHitTargetIds = new Set<string>();
const _previewHitOrbs: CorkProjectile[] = [];
const _previewRaycaster = new THREE.Raycaster();
const _simOrigin = new THREE.Vector3();
const _simDir = new THREE.Vector3();
const _simHitPoint = new THREE.Vector3();
const _simNormal = new THREE.Vector3();
const _simImpactCenter = new THREE.Vector3();
const _simNextDir = new THREE.Vector3();
const _tmpSkimOutDir = new THREE.Vector3();
const _tmpBoreCenter = new THREE.Vector3();
const _tmpOrbClosest = new THREE.Vector3();
const _tmpZoneWorld = new THREE.Vector3();
const _tmpPrismReflected = new THREE.Vector3();
const _archangelTargetsScratch: ProjectileTarget[] = [];
let _closestSegT = 0;
let _closestSegY = 0;
let _lastSharedHitWallObj: THREE.Object3D | null = null;

interface CachedWallShape {
  kind: 'worldBox' | 'localBox' | 'raycast';
  box: THREE.Box3;
  invMatrix: THREE.Matrix4;
  worldMatrix: THREE.Matrix4;
  uniformScale: number;
  cachedEls: Float32Array;
}

const _wallShapeCache = new WeakMap<THREE.Object3D, CachedWallShape>();
const _arenaBoxMapCache = new WeakMap<readonly ArenaBox[], Map<string, ArenaBox>>();
const _tmpRampArenaBox: ArenaBox = {
  id: '',
  box: new THREE.Box3(),
  isBankWall: true,
  isLowProp: false,
  height: 0,
};
const _tmpFallbackWorldBox = new THREE.Box3();

function getArenaBoxByWall(
  wall: THREE.Object3D,
  arenaBoxes?: readonly ArenaBox[]
): ArenaBox | undefined {
  if (!arenaBoxes || arenaBoxes.length === 0) return undefined;
  let map = _arenaBoxMapCache.get(arenaBoxes);
  if (!map) {
    map = new Map<string, ArenaBox>();
    for (let i = 0; i < arenaBoxes.length; i++) {
      const ab = arenaBoxes[i];
      if (ab.id) {
        map.set(ab.id, ab);
      }
    }
    _arenaBoxMapCache.set(arenaBoxes, map);
  }
  const key = wall.name || (wall.userData?.colliderId as string | undefined);
  return key ? map.get(key) : undefined;
}

function shouldSkipWalkableOrRampWall(
  wall: THREE.Object3D,
  origin: THREE.Vector3,
  shapeBox: THREE.Box3 | null,
  candHitPoint: THREE.Vector3 | null,
  candDist: number,
  distanceTraveled: number,
  arenaBoxes?: readonly ArenaBox[]
): boolean {
  const ab = getArenaBoxByWall(wall, arenaBoxes);
  const meta =
    (ab ? getRampMeta(ab) : undefined) ??
    (wall.userData?.rampMeta as RampSurfaceMeta | undefined);
  const isWalkableOrRamp = Boolean(
    ab?.isWalkable || wall.userData?.isWalkable || meta
  );
  if (!isWalkableOrRamp) {
    return false;
  }

  // Within first 0.75m of travel from origin, never clip walkable steps/ramps near the muzzle
  if (distanceTraveled + candDist < 0.75) {
    return true;
  }

  if (meta) {
    let rampBox: ArenaBox | null = ab ?? null;
    if (!rampBox) {
      if (shapeBox) {
        _tmpRampArenaBox.box.copy(shapeBox);
      } else {
        _tmpFallbackWorldBox.setFromObject(wall);
        if (_tmpFallbackWorldBox.isEmpty()) {
          return false;
        }
        _tmpRampArenaBox.box.copy(_tmpFallbackWorldBox);
      }
      rampBox = _tmpRampArenaBox;
    }

    const originSurfaceY = evalRampSurfaceY(rampBox, meta, origin.x, origin.z);
    if (origin.y > originSurfaceY - 0.15) {
      return true;
    }
    if (candHitPoint !== null) {
      const hitSurfaceY = evalRampSurfaceY(
        rampBox,
        meta,
        candHitPoint.x,
        candHitPoint.z
      );
      if (candHitPoint.y > hitSurfaceY - 0.15) {
        return true;
      }
    }
  }

  return false;
}

function isAxisAlignedMatrix(m: THREE.Matrix4): boolean {
  const e = m.elements;
  for (let col = 0; col < 3; col++) {
    const o = col * 4;
    let nonZero = 0;
    if (Math.abs(e[o]) > 1e-5) nonZero++;
    if (Math.abs(e[o + 1]) > 1e-5) nonZero++;
    if (Math.abs(e[o + 2]) > 1e-5) nonZero++;
    if (nonZero !== 1) return false;
  }
  return true;
}

function getWallShape(obj: THREE.Object3D): CachedWallShape {
  obj.updateWorldMatrix(true, false);
  const els = obj.matrixWorld.elements;
  let entry = _wallShapeCache.get(obj);

  if (entry) {
    const c = entry.cachedEls;
    let same = true;
    for (let i = 0; i < 16; i++) {
      if (c[i] !== els[i]) {
        same = false;
        break;
      }
    }
    if (same) {
      return entry;
    }
  } else {
    entry = {
      kind: 'raycast',
      box: new THREE.Box3(),
      invMatrix: new THREE.Matrix4(),
      worldMatrix: new THREE.Matrix4(),
      uniformScale: 1,
      cachedEls: new Float32Array(16),
    };
    _wallShapeCache.set(obj, entry);
  }

  for (let i = 0; i < 16; i++) {
    entry.cachedEls[i] = els[i];
  }

  const mesh = obj as THREE.Mesh;
  const geo = mesh.isMesh ? mesh.geometry : undefined;
  if (
    geo &&
    (geo.type === 'BoxGeometry' || geo.type === 'PlaneGeometry')
  ) {
    if (!geo.boundingBox) {
      geo.computeBoundingBox();
    }
    const localBox = geo.boundingBox;
    if (localBox && !localBox.isEmpty()) {
      if (isAxisAlignedMatrix(obj.matrixWorld)) {
        entry.kind = 'worldBox';
        entry.box.copy(localBox).applyMatrix4(obj.matrixWorld);
        return entry;
      }

      const sx = Math.hypot(els[0], els[1], els[2]);
      const sy = Math.hypot(els[4], els[5], els[6]);
      const sz = Math.hypot(els[8], els[9], els[10]);
      if (
        sx > 1e-6 &&
        Math.abs(sx - sy) < 1e-4 * sx &&
        Math.abs(sy - sz) < 1e-4 * sx &&
        Math.abs(obj.matrixWorld.determinant()) > 1e-12
      ) {
        entry.kind = 'localBox';
        entry.box.copy(localBox);
        entry.worldMatrix.copy(obj.matrixWorld);
        entry.invMatrix.copy(obj.matrixWorld).invert();
        entry.uniformScale = sx;
        return entry;
      }
    }
  }

  entry.kind = 'raycast';
  return entry;
}

function intersectRayAABB(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  maxDist: number,
  outNormal?: THREE.Vector3
): number {
  let tMin = -1e-9;
  let tMax = maxDist;
  let hitAxis = -1;
  let hitSign = 0;

  if (Math.abs(dx) < 1e-12) {
    if (ox < minX || ox > maxX) return Infinity;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ox) * inv;
    let t2 = (maxX - ox) * inv;
    let s = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      s = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      hitAxis = 0;
      hitSign = s;
    }
    if (t2 < tMax) {
      tMax = t2;
    }
    if (tMin > tMax) return Infinity;
  }

  if (Math.abs(dy) < 1e-12) {
    if (oy < minY || oy > maxY) return Infinity;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - oy) * inv;
    let t2 = (maxY - oy) * inv;
    let s = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      s = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      hitAxis = 1;
      hitSign = s;
    }
    if (t2 < tMax) {
      tMax = t2;
    }
    if (tMin > tMax) return Infinity;
  }

  if (Math.abs(dz) < 1e-12) {
    if (oz < minZ || oz > maxZ) return Infinity;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - oz) * inv;
    let t2 = (maxZ - oz) * inv;
    let s = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      s = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      hitAxis = 2;
      hitSign = s;
    }
    if (t2 < tMax) {
      tMax = t2;
    }
    if (tMin > tMax) return Infinity;
  }

  if (hitAxis === -1) return Infinity;
  if (outNormal) {
    outNormal.set(
      hitAxis === 0 ? hitSign : 0,
      hitAxis === 1 ? hitSign : 0,
      hitAxis === 2 ? hitSign : 0
    );
  }
  return tMin < 0 ? 0 : tMin;
}

function intersectRayCornerSphere(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  maxDist: number
): number {
  const rx = ox - cx;
  const ry = oy - cy;
  const rz = oz - cz;
  const b = rx * dx + ry * dy + rz * dz;
  if (b >= 0) return Infinity;
  const c = rx * rx + ry * ry + rz * rz - radius * radius;
  if (c <= 0) return Infinity;
  const disc = b * b - c;
  if (disc < 0) return Infinity;
  const t = -b - Math.sqrt(disc);
  return t >= 0 && t <= maxDist ? t : Infinity;
}

function intersectSweptSphereBox(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  maxDist: number,
  radius: number,
  box: THREE.Box3,
  outHitPoint: THREE.Vector3,
  outNormal: THREE.Vector3
): number {
  const ox = origin.x;
  const oy = origin.y;
  const oz = origin.z;
  const dx = dir.x;
  const dy = dir.y;
  const dz = dir.z;

  const minX = box.min.x;
  const minY = box.min.y;
  const minZ = box.min.z;
  const maxX = box.max.x;
  const maxY = box.max.y;
  const maxZ = box.max.z;

  const cx = ox < minX ? minX : ox > maxX ? maxX : ox;
  const cy = oy < minY ? minY : oy > maxY ? maxY : oy;
  const cz = oz < minZ ? minZ : oz > maxZ ? maxZ : oz;

  const offX = ox - cx;
  const offY = oy - cy;
  const offZ = oz - cz;
  const distSq = offX * offX + offY * offY + offZ * offZ;
  const rSq = radius * radius + 1e-9;

  // Case 1: Sphere is already touching or overlapping the box at t = 0
  if (distSq <= rSq) {
    if (distSq > 1e-12) {
      const invLen = 1 / Math.sqrt(distSq);
      const nx = offX * invLen;
      const ny = offY * invLen;
      const nz = offZ * invLen;
      if (nx * dx + ny * dy + nz * dz < -1e-5) {
        outHitPoint.set(cx, cy, cz);
        outNormal.set(nx, ny, nz);
        return 0;
      }
      return Infinity;
    }

    // Center is strictly inside or on boundary of box: choose shallowest opposing face
    let bestDepth = Infinity;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    let hx = ox;
    let hy = oy;
    let hz = oz;

    if (dx > 1e-5) {
      const d = ox - minX;
      if (d < bestDepth) {
        bestDepth = d;
        nx = -1; ny = 0; nz = 0;
        hx = minX; hy = oy; hz = oz;
      }
    } else if (dx < -1e-5) {
      const d = maxX - ox;
      if (d < bestDepth) {
        bestDepth = d;
        nx = 1; ny = 0; nz = 0;
        hx = maxX; hy = oy; hz = oz;
      }
    }
    if (dy > 1e-5) {
      const d = oy - minY;
      if (d < bestDepth) {
        bestDepth = d;
        nx = 0; ny = -1; nz = 0;
        hx = ox; hy = minY; hz = oz;
      }
    } else if (dy < -1e-5) {
      const d = maxY - oy;
      if (d < bestDepth) {
        bestDepth = d;
        nx = 0; ny = 1; nz = 0;
        hx = ox; hy = maxY; hz = oz;
      }
    }
    if (dz > 1e-5) {
      const d = oz - minZ;
      if (d < bestDepth) {
        bestDepth = d;
        nx = 0; ny = 0; nz = -1;
        hx = ox; hy = oy; hz = minZ;
      }
    } else if (dz < -1e-5) {
      const d = maxZ - oz;
      if (d < bestDepth) {
        bestDepth = d;
        nx = 0; ny = 0; nz = 1;
        hx = ox; hy = oy; hz = maxZ;
      }
    }

    if (bestDepth < Infinity) {
      outHitPoint.set(hx, hy, hz);
      outNormal.set(nx, ny, nz);
      return 0;
    }
    return Infinity;
  }

  // Case 2: Sphere starts outside box; fast-reject against expanded AABB
  const tBroad = intersectRayAABB(
    ox, oy, oz, dx, dy, dz,
    minX - radius, minY - radius, minZ - radius,
    maxX + radius, maxY + radius, maxZ + radius,
    maxDist,
    _tmpCandNormal
  );
  if (tBroad === Infinity) return Infinity;

  const qx = ox + dx * tBroad;
  const qy = oy + dy * tBroad;
  const qz = oz + dz * tBroad;

  const outX = qx < minX ? -1 : qx > maxX ? 1 : 0;
  const outY = qy < minY ? -1 : qy > maxY ? 1 : 0;
  const outZ = qz < minZ ? -1 : qz > maxZ ? 1 : 0;
  const outCount = (outX !== 0 ? 1 : 0) + (outY !== 0 ? 1 : 0) + (outZ !== 0 ? 1 : 0);

  if (outCount <= 1) {
    outHitPoint.set(
      qx < minX ? minX : qx > maxX ? maxX : qx,
      qy < minY ? minY : qy > maxY ? maxY : qy,
      qz < minZ ? minZ : qz > maxZ ? maxZ : qz
    );
    outNormal.copy(_tmpCandNormal);
    return tBroad;
  }

  // Corner/edge Voronoi region: exact Minkowski sum (3 face slabs + edges + corner sphere)
  let bestT = Infinity;

  // 1. X-slab
  const tX = intersectRayAABB(
    ox, oy, oz, dx, dy, dz,
    minX - radius, minY, minZ,
    maxX + radius, maxY, maxZ,
    maxDist,
    _tmpCandNormal
  );
  if (tX < bestT) {
    bestT = tX;
    outNormal.copy(_tmpCandNormal);
    const px = ox + dx * tX;
    outHitPoint.set(
      px < minX ? minX : px > maxX ? maxX : px,
      Math.max(minY, Math.min(oy + dy * tX, maxY)),
      Math.max(minZ, Math.min(oz + dz * tX, maxZ))
    );
  }

  // 2. Y-slab
  const tY = intersectRayAABB(
    ox, oy, oz, dx, dy, dz,
    minX, minY - radius, minZ,
    maxX, maxY + radius, maxZ,
    maxDist,
    _tmpCandNormal
  );
  if (tY < bestT) {
    bestT = tY;
    outNormal.copy(_tmpCandNormal);
    const py = oy + dy * tY;
    outHitPoint.set(
      Math.max(minX, Math.min(ox + dx * tY, maxX)),
      py < minY ? minY : py > maxY ? maxY : py,
      Math.max(minZ, Math.min(oz + dz * tY, maxZ))
    );
  }

  // 3. Z-slab
  const tZ = intersectRayAABB(
    ox, oy, oz, dx, dy, dz,
    minX, minY, minZ - radius,
    maxX, maxY, maxZ + radius,
    maxDist,
    _tmpCandNormal
  );
  if (tZ < bestT) {
    bestT = tZ;
    outNormal.copy(_tmpCandNormal);
    const pz = oz + dz * tZ;
    outHitPoint.set(
      Math.max(minX, Math.min(ox + dx * tZ, maxX)),
      Math.max(minY, Math.min(oy + dy * tZ, maxY)),
      pz < minZ ? minZ : pz > maxZ ? maxZ : pz
    );
  }

  const edgeX = outX < 0 ? minX : maxX;
  const edgeY = outY < 0 ? minY : maxY;
  const edgeZ = outZ < 0 ? minZ : maxZ;

  // 4. Edge cylinders (only edges bordering the clamped region)
  if (outY !== 0 && outZ !== 0) {
    const ry = oy - edgeY;
    const rz = oz - edgeZ;
    const a = dy * dy + dz * dz;
    if (a > 1e-10) {
      const b = ry * dy + rz * dz;
      const c = ry * ry + rz * rz - radius * radius;
      if (b < 0 && c > 0) {
        const disc = b * b - a * c;
        if (disc >= 0) {
          const t = (-b - Math.sqrt(disc)) / a;
          if (t >= 0 && t < bestT && t <= maxDist) {
            const hx = ox + dx * t;
            if (hx >= minX && hx <= maxX) {
              bestT = t;
              outHitPoint.set(hx, edgeY, edgeZ);
              outNormal.set(0, (ry + dy * t) / radius, (rz + dz * t) / radius);
            }
          }
        }
      }
    }
  }

  if (outX !== 0 && outZ !== 0) {
    const rx = ox - edgeX;
    const rz = oz - edgeZ;
    const a = dx * dx + dz * dz;
    if (a > 1e-10) {
      const b = rx * dx + rz * dz;
      const c = rx * rx + rz * rz - radius * radius;
      if (b < 0 && c > 0) {
        const disc = b * b - a * c;
        if (disc >= 0) {
          const t = (-b - Math.sqrt(disc)) / a;
          if (t >= 0 && t < bestT && t <= maxDist) {
            const hy = oy + dy * t;
            if (hy >= minY && hy <= maxY) {
              bestT = t;
              outHitPoint.set(edgeX, hy, edgeZ);
              outNormal.set((rx + dx * t) / radius, 0, (rz + dz * t) / radius);
            }
          }
        }
      }
    }
  }

  if (outX !== 0 && outY !== 0) {
    const rx = ox - edgeX;
    const ry = oy - edgeY;
    const a = dx * dx + dy * dy;
    if (a > 1e-10) {
      const b = rx * dx + ry * dy;
      const c = rx * rx + ry * ry - radius * radius;
      if (b < 0 && c > 0) {
        const disc = b * b - a * c;
        if (disc >= 0) {
          const t = (-b - Math.sqrt(disc)) / a;
          if (t >= 0 && t < bestT && t <= maxDist) {
            const hz = oz + dz * t;
            if (hz >= minZ && hz <= maxZ) {
              bestT = t;
              outHitPoint.set(edgeX, edgeY, hz);
              outNormal.set((rx + dx * t) / radius, (ry + dy * t) / radius, 0);
            }
          }
        }
      }
    }
  }

  // 5. Corner spheres
  if (outCount === 3) {
    const tC = intersectRayCornerSphere(
      ox, oy, oz, dx, dy, dz,
      edgeX, edgeY, edgeZ,
      radius,
      Math.min(maxDist, bestT)
    );
    if (tC < bestT) {
      bestT = tC;
      outHitPoint.set(edgeX, edgeY, edgeZ);
      outNormal.set(
        (ox + dx * tC - edgeX) / radius,
        (oy + dy * tC - edgeY) / radius,
        (oz + dz * tC - edgeZ) / radius
      );
    }
  } else {
    // Two endpoint corner spheres of the active edge
    const c1x = outX === 0 ? minX : edgeX;
    const c1y = outY === 0 ? minY : edgeY;
    const c1z = outZ === 0 ? minZ : edgeZ;
    const tC1 = intersectRayCornerSphere(
      ox, oy, oz, dx, dy, dz,
      c1x, c1y, c1z,
      radius,
      Math.min(maxDist, bestT)
    );
    if (tC1 < bestT) {
      bestT = tC1;
      outHitPoint.set(c1x, c1y, c1z);
      outNormal.set(
        (ox + dx * tC1 - c1x) / radius,
        (oy + dy * tC1 - c1y) / radius,
        (oz + dz * tC1 - c1z) / radius
      );
    }

    const c2x = outX === 0 ? maxX : edgeX;
    const c2y = outY === 0 ? maxY : edgeY;
    const c2z = outZ === 0 ? maxZ : edgeZ;
    const tC2 = intersectRayCornerSphere(
      ox, oy, oz, dx, dy, dz,
      c2x, c2y, c2z,
      radius,
      Math.min(maxDist, bestT)
    );
    if (tC2 < bestT) {
      bestT = tC2;
      outHitPoint.set(c2x, c2y, c2z);
      outNormal.set(
        (ox + dx * tC2 - c2x) / radius,
        (oy + dy * tC2 - c2y) / radius,
        (oz + dz * tC2 - c2z) / radius
      );
    }
  }

  return bestT;
}

function ensureSharedVisualResources(): {
  corkGeo: THREE.CylinderGeometry;
  bandGeo: THREE.CylinderGeometry;
  orbGeo: THREE.SphereGeometry;
  orbHaloGeo: THREE.TorusGeometry;
  sniperBoltGeo: THREE.CylinderGeometry;
  shivShaftGeo: THREE.ConeGeometry;
  shivOliveGeo: THREE.SphereGeometry;
  shivBandGeo: THREE.CylinderGeometry;
  prismCoreGeo: THREE.CylinderGeometry;
  prismHaloGeo: THREE.TorusGeometry;
  bossSpearGeo: THREE.ConeGeometry;
  bossSpearShaftGeo: THREE.CylinderGeometry;
  bossChakramGeo: THREE.TorusGeometry;
  bossChakramInnerGeo: THREE.TorusGeometry;
  corkMat: THREE.MeshLambertMaterial;
  railCorkMat: THREE.MeshBasicMaterial;
  bandMat: THREE.MeshBasicMaterial;
  enemyOrbMat: THREE.MeshBasicMaterial;
  enemyHaloMat: THREE.MeshBasicMaterial;
  thermalOrbMat: THREE.MeshBasicMaterial;
  thermalHaloMat: THREE.MeshBasicMaterial;
  lockedOrbMat: THREE.MeshBasicMaterial;
  lockedHaloMat: THREE.MeshBasicMaterial;
  sniperBoltMat: THREE.MeshBasicMaterial;
  parriedOrbMat: THREE.MeshBasicMaterial;
  shivShaftMat: THREE.MeshLambertMaterial;
  shivOliveMat: THREE.MeshLambertMaterial;
  shivBandMat: THREE.MeshBasicMaterial;
  prismCoreMat: THREE.MeshBasicMaterial;
  prismHaloMat: THREE.MeshBasicMaterial;
  prismGoldMat: THREE.MeshBasicMaterial;
  glacierCoreMat: THREE.MeshBasicMaterial;
  glacierHaloMat: THREE.MeshBasicMaterial;
  scatterMat: THREE.MeshBasicMaterial;
  seltzerMat: THREE.MeshBasicMaterial;
  archangelCoreMat: THREE.MeshBasicMaterial;
  bossIceCoreMat: THREE.MeshBasicMaterial;
  bossPrismBoltMat: THREE.MeshBasicMaterial;
  reboundGlowMat1: THREE.MeshBasicMaterial;
  reboundGlowMat2: THREE.MeshBasicMaterial;
  reboundGlowMat3: THREE.MeshBasicMaterial;
  bossSpearMat: THREE.MeshBasicMaterial;
  bossSpearGlowMat: THREE.MeshBasicMaterial;
  bossChakramMat: THREE.MeshBasicMaterial;
  trailMat: THREE.MeshBasicMaterial;
} {
  if (!_corkGeo) {
    _corkGeo = new THREE.CylinderGeometry(0.095, 0.08, 0.24, 8);
    _corkGeo.rotateX(Math.PI / 2);
  }
  if (!_bandGeo) {
    _bandGeo = new THREE.CylinderGeometry(0.104, 0.104, 0.048, 8);
    _bandGeo.rotateX(Math.PI / 2);
  }
  if (!_orbGeo) {
    _orbGeo = new THREE.SphereGeometry(0.18, 10, 8);
  }
  if (!_orbHaloGeo) {
    _orbHaloGeo = new THREE.TorusGeometry(0.24, 0.032, 6, 14);
  }
  if (!_sniperBoltGeo) {
    _sniperBoltGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.44, 8);
    _sniperBoltGeo.rotateX(Math.PI / 2);
  }
  if (!_shivShaftGeo) {
    _shivShaftGeo = new THREE.ConeGeometry(0.028, 0.72, 6);
    _shivShaftGeo.rotateX(Math.PI / 2);
  }
  if (!_shivOliveGeo) {
    _shivOliveGeo = new THREE.SphereGeometry(0.048, 7, 6);
    _shivOliveGeo.scale(1.0, 1.0, 1.3);
  }
  if (!_shivBandGeo) {
    _shivBandGeo = new THREE.CylinderGeometry(0.034, 0.034, 0.055, 6);
    _shivBandGeo.rotateX(Math.PI / 2);
  }
  if (!_prismCoreGeo) {
    _prismCoreGeo = new THREE.CylinderGeometry(0.092, 0.062, 0.3, 6);
    _prismCoreGeo.rotateX(Math.PI / 2);
  }
  if (!_prismHaloGeo) {
    _prismHaloGeo = new THREE.TorusGeometry(0.16, 0.025, 6, 12);
  }
  if (!_bossSpearGeo) {
    _bossSpearGeo = new THREE.ConeGeometry(0.095, 0.78, 8);
    _bossSpearGeo.rotateX(Math.PI / 2);
  }
  if (!_bossSpearShaftGeo) {
    _bossSpearShaftGeo = new THREE.CylinderGeometry(0.038, 0.052, 0.56, 8);
    _bossSpearShaftGeo.rotateX(Math.PI / 2);
  }
  if (!_bossChakramGeo) {
    _bossChakramGeo = new THREE.TorusGeometry(0.32, 0.055, 8, 18);
    _bossChakramGeo.rotateX(Math.PI / 2);
  }
  if (!_bossChakramInnerGeo) {
    _bossChakramInnerGeo = new THREE.TorusGeometry(0.19, 0.026, 6, 14);
    _bossChakramInnerGeo.rotateX(Math.PI / 2);
  }
  if (!_corkMat) {
    _corkMat = new THREE.MeshLambertMaterial({
      color: GameConfig.colors.cork,
      emissive: 0x3b220a,
      emissiveIntensity: 0.35,
    });
  }
  if (!_railCorkMat) {
    _railCorkMat = new THREE.MeshBasicMaterial({
      color: 0xfff099,
    });
  }
  if (!_bandMat) {
    _bandMat = new THREE.MeshBasicMaterial({
      color: GameConfig.colors.corkTrail,
    });
  }
  if (!_enemyOrbMat) {
    _enemyOrbMat = new THREE.MeshBasicMaterial({
      color: GameConfig.colors.enemyOrbColor,
    });
  }
  if (!_enemyHaloMat) {
    _enemyHaloMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.85,
    });
  }
  if (!_thermalOrbMat) {
    _thermalOrbMat = new THREE.MeshBasicMaterial({
      color: 0xff3b5c,
    });
  }
  if (!_thermalHaloMat) {
    _thermalHaloMat = new THREE.MeshBasicMaterial({
      color: 0xfff066,
      transparent: true,
      opacity: 0.98,
    });
  }
  if (!_lockedOrbMat) {
    _lockedOrbMat = new THREE.MeshBasicMaterial({
      color: 0xffd32a,
    });
  }
  if (!_lockedHaloMat) {
    _lockedHaloMat = new THREE.MeshBasicMaterial({
      color: 0xff3b1f,
      transparent: true,
      opacity: 1.0,
    });
  }
  if (!_sniperBoltMat) {
    _sniperBoltMat = new THREE.MeshBasicMaterial({
      color: GameConfig.colors.sniperBoltColor,
    });
  }
  if (!_parriedOrbMat) {
    _parriedOrbMat = new THREE.MeshBasicMaterial({
      color: 0xffd32a,
    });
  }
  if (!_shivShaftMat) {
    _shivShaftMat = new THREE.MeshLambertMaterial({
      color: GameConfig.colors.toothpick,
      emissive: 0xffe066,
      emissiveIntensity: 0.45,
    });
  }
  if (!_shivOliveMat) {
    _shivOliveMat = new THREE.MeshLambertMaterial({
      color: 0x6b8e23,
      emissive: 0x2d4a0e,
      emissiveIntensity: 0.35,
    });
  }
  if (!_shivBandMat) {
    _shivBandMat = new THREE.MeshBasicMaterial({
      color: 0xe74c3c,
    });
  }
  if (!_prismCoreMat) {
    _prismCoreMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
    });
  }
  if (!_prismHaloMat) {
    _prismHaloMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
    });
  }
  if (!_prismGoldMat) {
    _prismGoldMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
    });
  }
  if (!_glacierCoreMat) {
    _glacierCoreMat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
    });
  }
  if (!_glacierHaloMat) {
    _glacierHaloMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.9,
    });
  }
  if (!_scatterMat) {
    _scatterMat = new THREE.MeshBasicMaterial({
      color: 0xffa62b,
    });
  }
  if (!_seltzerMat) {
    _seltzerMat = new THREE.MeshBasicMaterial({
      color: 0x90f1ef,
    });
  }
  if (!_archangelCoreMat) {
    _archangelCoreMat = new THREE.MeshBasicMaterial({
      color: 0xfff3b0,
    });
  }
  if (!_bossIceCoreMat) {
    _bossIceCoreMat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
    });
  }
  if (!_bossPrismBoltMat) {
    _bossPrismBoltMat = new THREE.MeshBasicMaterial({
      color: 0xe879f9,
    });
  }
  if (!_reboundGlowMat1) {
    _reboundGlowMat1 = new THREE.MeshBasicMaterial({
      color: REBOUND_COLOR_1,
      transparent: true,
      opacity: 0.92,
    });
  }
  if (!_reboundGlowMat2) {
    _reboundGlowMat2 = new THREE.MeshBasicMaterial({
      color: REBOUND_COLOR_2,
      transparent: true,
      opacity: 0.95,
    });
  }
  if (!_reboundGlowMat3) {
    _reboundGlowMat3 = new THREE.MeshBasicMaterial({
      color: REBOUND_COLOR_3,
      transparent: true,
      opacity: 0.98,
    });
  }
  if (!_bossSpearMat) {
    _bossSpearMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
    });
  }
  if (!_bossSpearGlowMat) {
    _bossSpearGlowMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.88,
    });
  }
  if (!_bossChakramMat) {
    _bossChakramMat = new THREE.MeshBasicMaterial({
      color: 0xffd32a,
    });
  }
  if (!_trailMat) {
    _trailMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
  }
  return {
    corkGeo: _corkGeo,
    bandGeo: _bandGeo,
    orbGeo: _orbGeo,
    orbHaloGeo: _orbHaloGeo,
    sniperBoltGeo: _sniperBoltGeo,
    shivShaftGeo: _shivShaftGeo,
    shivOliveGeo: _shivOliveGeo,
    shivBandGeo: _shivBandGeo,
    prismCoreGeo: _prismCoreGeo,
    prismHaloGeo: _prismHaloGeo,
    bossSpearGeo: _bossSpearGeo,
    bossSpearShaftGeo: _bossSpearShaftGeo,
    bossChakramGeo: _bossChakramGeo,
    bossChakramInnerGeo: _bossChakramInnerGeo,
    corkMat: _corkMat,
    railCorkMat: _railCorkMat,
    bandMat: _bandMat,
    enemyOrbMat: _enemyOrbMat,
    enemyHaloMat: _enemyHaloMat,
    thermalOrbMat: _thermalOrbMat,
    thermalHaloMat: _thermalHaloMat,
    lockedOrbMat: _lockedOrbMat,
    lockedHaloMat: _lockedHaloMat,
    sniperBoltMat: _sniperBoltMat,
    parriedOrbMat: _parriedOrbMat,
    shivShaftMat: _shivShaftMat,
    shivOliveMat: _shivOliveMat,
    shivBandMat: _shivBandMat,
    prismCoreMat: _prismCoreMat,
    prismHaloMat: _prismHaloMat,
    prismGoldMat: _prismGoldMat,
    glacierCoreMat: _glacierCoreMat,
    glacierHaloMat: _glacierHaloMat,
    scatterMat: _scatterMat,
    seltzerMat: _seltzerMat,
    archangelCoreMat: _archangelCoreMat,
    bossIceCoreMat: _bossIceCoreMat,
    bossPrismBoltMat: _bossPrismBoltMat,
    reboundGlowMat1: _reboundGlowMat1,
    reboundGlowMat2: _reboundGlowMat2,
    reboundGlowMat3: _reboundGlowMat3,
    bossSpearMat: _bossSpearMat,
    bossSpearGlowMat: _bossSpearGlowMat,
    bossChakramMat: _bossChakramMat,
    trailMat: _trailMat,
  };
}

function getPrismShardMaterial(colorHex: number): THREE.MeshBasicMaterial {
  let mat = _prismShardMatCache.get(colorHex);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({ color: colorHex });
    _prismShardMatCache.set(colorHex, mat);
  }
  return mat;
}

function getSharedTrailIndexAttribute(): THREE.Uint16BufferAttribute {
  if (_sharedTrailIndexAttr) {
    return _sharedTrailIndexAttr;
  }
  const indices = new Uint16Array(TRAIL_MAX_INDICES);
  let ptr = 0;
  for (let seg = 0; seg < TRAIL_MAX_POINTS - 1; seg++) {
    const a = seg * TRAIL_VERTS_PER_POINT;
    const b = (seg + 1) * TRAIL_VERTS_PER_POINT;
    // Ribbon plane A
    indices[ptr++] = a;
    indices[ptr++] = a + 1;
    indices[ptr++] = b;
    indices[ptr++] = a + 1;
    indices[ptr++] = b + 1;
    indices[ptr++] = b;
    // Orthogonal ribbon plane B
    indices[ptr++] = a + 2;
    indices[ptr++] = a + 3;
    indices[ptr++] = b + 2;
    indices[ptr++] = a + 3;
    indices[ptr++] = b + 3;
    indices[ptr++] = b + 2;
  }
  _sharedTrailIndexAttr = new THREE.Uint16BufferAttribute(indices, 1);
  return _sharedTrailIndexAttr;
}

function acquireTrailGeometry(): THREE.BufferGeometry {
  const pooled = _trailPool.pop();
  if (pooled) {
    pooled.setDrawRange(0, 0);
    return pooled;
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.Float32BufferAttribute(
    new Float32Array(TRAIL_MAX_VERTS * 3),
    3
  );
  posAttr.setUsage(THREE.DynamicDrawUsage);

  const colAttr = new THREE.Float32BufferAttribute(
    new Float32Array(TRAIL_MAX_VERTS * 4),
    4
  );
  colAttr.setUsage(THREE.DynamicDrawUsage);

  geo.setAttribute('position', posAttr);
  geo.setAttribute('color', colAttr);
  geo.setIndex(getSharedTrailIndexAttribute());
  geo.setDrawRange(0, 0);
  return geo;
}

function releaseTrailGeometry(geo: THREE.BufferGeometry): void {
  geo.setDrawRange(0, 0);
  if (_trailPool.length < TRAIL_POOL_CAP) {
    _trailPool.push(geo);
  } else {
    geo.dispose();
  }
}

function resolveColliderSet(
  input: ColliderSet | THREE.Object3D[]
): ColliderSet {
  if (!Array.isArray(input)) {
    return input;
  }

  const len = input.length;
  const first = len > 0 ? input[0] : undefined;
  const last = len > 0 ? input[len - 1] : undefined;
  const cached = _legacyColliderCache.get(input);

  if (
    cached &&
    cached.len === len &&
    cached.first === first &&
    cached.last === last
  ) {
    return cached.set;
  }

  const set = toColliderSet(input);
  _legacyColliderCache.set(input, { len, first, last, set });
  return set;
}

function isProjectileTarget(
  entry: ProjectileTarget | THREE.Object3D
): entry is ProjectileTarget {
  return (
    typeof (entry as ProjectileTarget).isAlive === 'function' &&
    typeof (entry as ProjectileTarget).onHit === 'function' &&
    typeof (entry as ProjectileTarget).getTargetCenter === 'function'
  );
}

function findMappedTarget(
  obj: THREE.Object3D | null
): ProjectileTarget | THREE.Object3D | null {
  let curr: THREE.Object3D | null = obj;
  while (curr) {
    const mapped = _targetLookupMap.get(curr);
    if (mapped) {
      return mapped;
    }
    curr = curr.parent;
  }
  return null;
}

function populateAliveTargets(
  targets: readonly (ProjectileTarget | THREE.Object3D)[]
): void {
  _aliveTargetMeshes.length = 0;
  _targetLookupMap.clear();
  for (let i = 0; i < targets.length; i++) {
    const entry = targets[i];
    if (!entry) continue;
    if (isProjectileTarget(entry)) {
      if (!entry.isAlive()) continue;
      entry.mesh.updateMatrixWorld(true);
      _aliveTargetMeshes.push(entry.mesh);
      _targetLookupMap.set(entry.mesh, entry);
    } else {
      entry.updateMatrixWorld(true);
      _aliveTargetMeshes.push(entry);
      _targetLookupMap.set(entry, entry);
    }
  }
}

function clearAliveTargets(): void {
  _aliveTargetMeshes.length = 0;
  _targetLookupMap.clear();
}

function findClosestFrontWallHitShared(
  raycaster: THREE.Raycaster,
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  far: number,
  bankWalls: THREE.Object3D[],
  outNormal: THREE.Vector3,
  distanceTraveled: number = Infinity,
  arenaBoxes?: readonly ArenaBox[]
): THREE.Intersection | null {
  if (bankWalls.length === 0) return null;

  raycaster.set(origin, dir);
  raycaster.near = 0;
  raycaster.far = far;

  const hits = raycaster.intersectObjects(bankWalls, true);
  for (let i = 0; i < hits.length; i++) {
    const hit = hits[i];
    if (!hit.face) continue;
    if (
      shouldSkipWalkableOrRampWall(
        hit.object,
        origin,
        null,
        hit.point,
        hit.distance,
        distanceTraveled,
        arenaBoxes
      )
    ) {
      continue;
    }
    _tmpNormal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
    if (_tmpNormal.dot(dir) < -1e-4) {
      outNormal.copy(_tmpNormal);
      return hit;
    }
  }
  return null;
}

function findClosestSweptWallHitShared(
  raycaster: THREE.Raycaster,
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  maxDist: number,
  radius: number,
  bankWalls: THREE.Object3D[],
  outHitPoint: THREE.Vector3,
  outNormal: THREE.Vector3,
  distanceTraveled: number = Infinity,
  arenaBoxes?: readonly ArenaBox[]
): number {
  _lastSharedHitWallObj = null;
  if (bankWalls.length === 0) return Infinity;

  let bestStopDist = Infinity;
  _rayFallbackWalls.length = 0;

  for (let i = 0; i < bankWalls.length; i++) {
    const wall = bankWalls[i];
    if (!wall) continue;
    if (wall.userData?.isFloor) {
      if (dir.y < -1e-4) {
        const tFloor = Math.max(0, (radius - origin.y) / dir.y);
        if (tFloor <= maxDist && tFloor < bestStopDist) {
          const hx = origin.x + dir.x * tFloor;
          const hz = origin.z + dir.z * tFloor;
          const floorHalf = GameConfig.arena.halfSize + 0.5;
          if (Math.abs(hx) <= floorHalf && Math.abs(hz) <= floorHalf) {
            bestStopDist = tFloor;
            outHitPoint.set(hx, 0, hz);
            outNormal.set(0, 1, 0);
            _lastSharedHitWallObj = wall;
          }
        }
      }
      continue;
    }
    const shape = getWallShape(wall);

    if (shape.kind === 'worldBox') {
      const t = intersectSweptSphereBox(
        origin,
        dir,
        maxDist,
        radius,
        shape.box,
        _tmpCandPoint,
        _tmpCandNormal
      );
      if (
        t < bestStopDist &&
        !shouldSkipWalkableOrRampWall(
          wall,
          origin,
          shape.box,
          _tmpCandPoint,
          t,
          distanceTraveled,
          arenaBoxes
        )
      ) {
        bestStopDist = t;
        outHitPoint.copy(_tmpCandPoint);
        outNormal.copy(_tmpCandNormal);
        _lastSharedHitWallObj = wall;
      }
    } else if (shape.kind === 'localBox') {
      _tmpLocalOrigin.copy(origin).applyMatrix4(shape.invMatrix);
      _tmpLocalDir.copy(dir).transformDirection(shape.invMatrix);
      const tLocal = intersectSweptSphereBox(
        _tmpLocalOrigin,
        _tmpLocalDir,
        maxDist / shape.uniformScale,
        radius / shape.uniformScale,
        shape.box,
        _tmpCandPoint,
        _tmpCandNormal
      );
      if (tLocal < Infinity) {
        const tWorld = tLocal * shape.uniformScale;
        if (tWorld < bestStopDist) {
          _tmpCandPoint.applyMatrix4(shape.worldMatrix);
          if (
            !shouldSkipWalkableOrRampWall(
              wall,
              origin,
              null,
              _tmpCandPoint,
              tWorld,
              distanceTraveled,
              arenaBoxes
            )
          ) {
            bestStopDist = tWorld;
            outHitPoint.copy(_tmpCandPoint);
            outNormal.copy(_tmpCandNormal).transformDirection(shape.worldMatrix);
            _lastSharedHitWallObj = wall;
          }
        }
      }
    } else {
      _rayFallbackWalls.push(wall);
    }
  }

  if (_rayFallbackWalls.length > 0) {
    const rayHit = findClosestFrontWallHitShared(
      raycaster,
      origin,
      dir,
      maxDist + radius,
      _rayFallbackWalls,
      _tmpCandNormal,
      distanceTraveled,
      arenaBoxes
    );
    _rayFallbackWalls.length = 0;
    if (rayHit) {
      const cosTheta = -_tmpCandNormal.dot(dir);
      const stopDist =
        cosTheta > 1e-4
          ? Math.max(0, rayHit.distance - radius / cosTheta)
          : 0;
      if (stopDist <= maxDist && stopDist < bestStopDist) {
        bestStopDist = stopDist;
        outHitPoint.copy(rayHit.point);
        outNormal.copy(_tmpCandNormal);
        _lastSharedHitWallObj = rayHit.object;
      }
    }
  }

  return bestStopDist;
}

function computeMagnetizedBounceDir(
  raycaster: THREE.Raycaster,
  bounceCenter: THREE.Vector3,
  reflectedDir: THREE.Vector3,
  wallNormal: THREE.Vector3,
  bounceIndex: number,
  bankWalls: THREE.Object3D[],
  targets: readonly (ProjectileTarget | THREE.Object3D)[],
  isTavernSign: boolean,
  outDir: THREE.Vector3,
  isFloorSkim: boolean = false,
  bonusMagnetismDeg: number = 0
): boolean {
  outDir.copy(reflectedDir);
  if (
    (!isTavernSign && bounceIndex < GameConfig.combat.bounceMagnetismMinBounce) ||
    targets.length === 0
  ) {
    return false;
  }

  const deg = isTavernSign
    ? GameConfig.combat.tavernSignMagnetismDeg
    : GameConfig.combat.bounceMagnetismDeg +
      Math.max(0, bounceIndex - 1) * GameConfig.combat.bounceMagnetismStepDeg +
      bonusMagnetismDeg;
  const maxAngleRad = THREE.MathUtils.degToRad(deg);
  const cosMin = Math.cos(maxAngleRad);
  const maxRange = GameConfig.combat.magnetismMaxRange;

  if (isTavernSign) {
    _tmpIdealDir.set(0, -1, 0);
  } else {
    _tmpIdealDir.copy(reflectedDir).normalize();
  }

  let bestScore = -Infinity;
  let bestDot = cosMin;
  let found = false;

  for (let i = 0; i < targets.length; i++) {
    const entry = targets[i];
    if (!entry) continue;

    let roleBonus = 0;
    if (isProjectileTarget(entry)) {
      if (!entry.isAlive()) continue;
      entry.getTargetCenter(_tmpTargetCenter);
      if (isTavernSign && entry.role === 'enforcer') roleBonus = 0.25;
    } else {
      _tmpTargetBox.setFromObject(entry);
      if (_tmpTargetBox.isEmpty()) {
        entry.getWorldPosition(_tmpTargetCenter);
      } else {
        _tmpTargetBox.getCenter(_tmpTargetCenter);
      }
    }

    _tmpToTarget.subVectors(_tmpTargetCenter, bounceCenter);
    const dist = _tmpToTarget.length();
    if (dist < 0.1 || dist > maxRange) continue;

    _tmpToTarget.divideScalar(dist);

    const dot = _tmpIdealDir.dot(_tmpToTarget);
    if (dot < cosMin) continue;
    if (!isTavernSign && !isFloorSkim && _tmpToTarget.dot(wallNormal) <= 0.05) {
      continue;
    }

    // Unobstructed LoS check against bankWalls
    raycaster.set(bounceCenter, _tmpToTarget);
    raycaster.near = 0;
    raycaster.far = dist;
    const losHits = raycaster.intersectObjects(bankWalls, true);
    let blocked = false;
    for (let h = 0; h < losHits.length; h++) {
      const hitDist = losHits[h].distance;
      if (hitDist > 0.02 && hitDist < dist - 0.15) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;

    const score = dot + roleBonus;
    if (score > bestScore) {
      bestScore = score;
      bestDot = dot;
      _tmpBestDir.copy(_tmpToTarget);
      found = true;
    }
  }

  if (found) {
    const angle = Math.acos(THREE.MathUtils.clamp(bestDot, -1, 1));
    if (!isTavernSign && angle > maxAngleRad && angle > 1e-5) {
      const blend = maxAngleRad / angle;
      _tmpBestDir.lerpVectors(_tmpIdealDir, _tmpBestDir, blend).normalize();
    }
    outDir.copy(_tmpBestDir);
    return true;
  }

  return false;
}

/**
 * Levels vertical wall rebounds toward the ground pigeon torso plane (~0.60m)
 * so multi-bounce shots stay in combat height instead of climbing into the sky.
 */
function levelVerticalWallBounceDir(
  bounceCenter: THREE.Vector3,
  wallNormal: THREE.Vector3,
  dir: THREE.Vector3,
  targets: readonly (ProjectileTarget | THREE.Object3D)[]
): void {
  if (Math.abs(wallNormal.y) >= 0.25) {
    return;
  }

  dir.y *= GameConfig.combat.wallBounceVerticalDamping;
  if (dir.lengthSq() > 1e-8) {
    dir.normalize();
  } else {
    dir.set(0, 0, -1);
  }

  if (targets.length === 0) {
    return;
  }

  const maxRange = GameConfig.combat.magnetismMaxRange;
  let bestDot = 0.35;
  let bestHorizDist = 0;
  let foundGroundTarget = false;

  for (let i = 0; i < targets.length; i++) {
    const entry = targets[i];
    if (!entry) continue;

    if (isProjectileTarget(entry)) {
      if (!entry.isAlive()) continue;
      entry.getTargetCenter(_tmpTargetCenter);
    } else {
      _tmpTargetBox.setFromObject(entry);
      if (_tmpTargetBox.isEmpty()) {
        entry.getWorldPosition(_tmpTargetCenter);
      } else {
        _tmpTargetBox.getCenter(_tmpTargetCenter);
      }
    }

    if (_tmpTargetCenter.y > 1.6) {
      continue;
    }

    _tmpToTarget.subVectors(_tmpTargetCenter, bounceCenter);
    const dist = _tmpToTarget.length();
    if (dist < 0.1 || dist > maxRange) {
      continue;
    }

    const dot =
      (_tmpToTarget.x * dir.x +
        _tmpToTarget.y * dir.y +
        _tmpToTarget.z * dir.z) /
      dist;
    if (dot > bestDot) {
      bestDot = dot;
      bestHorizDist = Math.hypot(_tmpToTarget.x, _tmpToTarget.z);
      foundGroundTarget = true;
    }
  }

  if (foundGroundTarget && bestHorizDist > 0.25) {
    const desiredSlope = THREE.MathUtils.clamp(
      (GameConfig.combat.pigeonPlaneTargetY - bounceCenter.y) / bestHorizDist,
      -0.18,
      0.18
    );
    dir.y = THREE.MathUtils.lerp(dir.y, desiredSlope, 0.6);
    if (dir.lengthSq() > 1e-8) {
      dir.normalize();
    }
  }
}

/**
 * Flattens a floor-skim/graze direction to the horizontal plane and applies
 * horizontal target magnetism when enabled.
 */
function applyFloorSkimDirection(
  raycaster: THREE.Raycaster,
  skimOrigin: THREE.Vector3,
  wallNormal: THREE.Vector3,
  bounceIndex: number,
  enableMagnetism: boolean,
  bankWalls: THREE.Object3D[],
  targets: readonly (ProjectileTarget | THREE.Object3D)[],
  inOutDir: THREE.Vector3,
  bonusMagnetismDeg: number = 0
): void {
  const hLen = Math.hypot(inOutDir.x, inOutDir.z);
  if (hLen > 1e-4) {
    inOutDir.set(inOutDir.x / hLen, 0, inOutDir.z / hLen);
  } else {
    inOutDir.set(0, 0, -1);
  }

  if (
    enableMagnetism &&
    computeMagnetizedBounceDir(
      raycaster,
      skimOrigin,
      inOutDir,
      wallNormal,
      Math.max(1, bounceIndex),
      bankWalls,
      targets,
      false,
      _tmpSkimOutDir,
      true,
      bonusMagnetismDeg
    )
  ) {
    const magHLen = Math.hypot(_tmpSkimOutDir.x, _tmpSkimOutDir.z);
    if (magHLen > 1e-4) {
      inOutDir.set(_tmpSkimOutDir.x / magHLen, 0, _tmpSkimOutDir.z / magHLen);
    }
  }
}

function closestDistSqSegmentToVerticalSegment(
  ax: number,
  ay: number,
  az: number,
  dx: number,
  dy: number,
  dz: number,
  segLen: number,
  cx: number,
  minY: number,
  maxY: number,
  cz: number
): number {
  const horizLenSq = dx * dx + dz * dz;
  let tXZ = 0;
  if (horizLenSq > 1e-10) {
    tXZ = ((cx - ax) * dx + (cz - az) * dz) / horizLenSq;
    if (tXZ < 0) tXZ = 0;
    else if (tXZ > segLen) tXZ = segLen;
  }
  const yXZ = ay + dy * tXZ;
  const clampedYXZ = yXZ < minY ? minY : yXZ > maxY ? maxY : yXZ;
  let bestT = tXZ;
  let bestY = clampedYXZ;
  let ddx = ax + dx * tXZ - cx;
  let ddy = yXZ - clampedYXZ;
  let ddz = az + dz * tXZ - cz;
  let bestDistSq = ddx * ddx + ddy * ddy + ddz * ddz;

  let tMin = (cx - ax) * dx + (minY - ay) * dy + (cz - az) * dz;
  if (tMin < 0) tMin = 0;
  else if (tMin > segLen) tMin = segLen;
  ddx = ax + dx * tMin - cx;
  ddy = ay + dy * tMin - minY;
  ddz = az + dz * tMin - cz;
  const dSqMin = ddx * ddx + ddy * ddy + ddz * ddz;
  if (dSqMin < bestDistSq) {
    bestDistSq = dSqMin;
    bestT = tMin;
    bestY = minY;
  }

  let tMax = (cx - ax) * dx + (maxY - ay) * dy + (cz - az) * dz;
  if (tMax < 0) tMax = 0;
  else if (tMax > segLen) tMax = segLen;
  ddx = ax + dx * tMax - cx;
  ddy = ay + dy * tMax - maxY;
  ddz = az + dz * tMax - cz;
  const dSqMax = ddx * ddx + ddy * ddy + ddz * ddz;
  if (dSqMax < bestDistSq) {
    bestDistSq = dSqMax;
    bestT = tMax;
    bestY = maxY;
  }

  _closestSegT = bestT;
  _closestSegY = bestY;
  return bestDistSq;
}

function getTargetVerticalBounds(
  entry: ProjectileTarget | THREE.Object3D,
  mesh: THREE.Object3D,
  outCenter: THREE.Vector3
): { minY: number; maxY: number } {
  if (isProjectileTarget(entry)) {
    entry.getTargetCenter(outCenter);
  } else {
    outCenter.setFromMatrixPosition(mesh.matrixWorld);
  }
  _tmpTargetBox.setFromObject(mesh);
  if (!_tmpTargetBox.isEmpty()) {
    return { minY: _tmpTargetBox.min.y, maxY: _tmpTargetBox.max.y };
  }
  return { minY: outCenter.y - 0.5, maxY: outCenter.y + 0.5 };
}

function segmentHitsAnyTarget(
  raycaster: THREE.Raycaster,
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  segLen: number,
  useFatBore: boolean,
  targets: readonly (ProjectileTarget | THREE.Object3D)[],
  enemyOrbs?: readonly CorkProjectile[],
  outHitTargetIds?: Set<string>,
  outHitOrbs?: CorkProjectile[]
): boolean {
  if (segLen <= 1e-6) return false;

  let anyHit = false;

  if (_aliveTargetMeshes.length > 0) {
    raycaster.set(origin, dir);
    raycaster.near = 0;
    raycaster.far = segLen;
    const hits = raycaster.intersectObjects(_aliveTargetMeshes, true);
    for (let h = 0; h < hits.length; h++) {
      const hit = hits[h];
      if (hit.distance > segLen) break;
      const matched = findMappedTarget(hit.object);
      const id =
        matched && isProjectileTarget(matched) ? matched.id : hit.object.uuid;
      outHitTargetIds?.add(id);
      anyHit = true;
      if (!useFatBore) {
        return true;
      }
    }
  }

  if (useFatBore) {
    const boreRadius = GameConfig.combat.railgunBoreRadius;
    const boreRadiusSq = boreRadius * boreRadius;
    for (let i = 0; i < targets.length; i++) {
      const entry = targets[i];
      if (!entry) continue;
      let mesh: THREE.Object3D;
      let targetId: string;
      if (isProjectileTarget(entry)) {
        if (!entry.isAlive()) continue;
        mesh = entry.mesh;
        targetId = entry.id;
      } else {
        mesh = entry;
        targetId = entry.uuid;
      }
      const bounds = getTargetVerticalBounds(entry, mesh, _tmpBoreCenter);
      const distSq = closestDistSqSegmentToVerticalSegment(
        origin.x,
        origin.y,
        origin.z,
        dir.x,
        dir.y,
        dir.z,
        segLen,
        _tmpBoreCenter.x,
        bounds.minY,
        bounds.maxY,
        _tmpBoreCenter.z
      );
      if (distSq <= boreRadiusSq) {
        outHitTargetIds?.add(targetId);
        anyHit = true;
      }
    }

    if (enemyOrbs && enemyOrbs.length > 0) {
      const orbHitR = boreRadius + GameConfig.combat.enemyOrbRadius;
      const orbHitRSq = orbHitR * orbHitR;
      for (let i = 0; i < enemyOrbs.length; i++) {
        const orb = enemyOrbs[i];
        if (!orb || orb.isDead || orb.isParried) continue;
        const p = orb.mesh.position;
        let t =
          (p.x - origin.x) * dir.x +
          (p.y - origin.y) * dir.y +
          (p.z - origin.z) * dir.z;
        if (t < 0) t = 0;
        else if (t > segLen) t = segLen;
        const dx = origin.x + dir.x * t - p.x;
        const dy = origin.y + dir.y * t - p.y;
        const dz = origin.z + dir.z * t - p.z;
        if (dx * dx + dy * dy + dz * dz <= orbHitRSq) {
          if (outHitOrbs && outHitOrbs.indexOf(orb) === -1) {
            outHitOrbs.push(orb);
          }
          anyHit = true;
        }
      }
    }
  }

  return anyHit;
}

export class CorkProjectile {
  public mesh: THREE.Group;
  public velocity: THREE.Vector3;
  public isDead: boolean = false;
  public bounceCount: number = 0;
  public isPlayer: boolean;
  public wasMiss: boolean = false;
  public hit: boolean = false;
  public mode: CorkMode;
  public isParried: boolean = false;
  public killCount: number = 0;
  public hitTavernSign: boolean = false;
  public hitStreetBumper: boolean = false;

  private readonly scene: THREE.Scene;
  private readonly visualGroup: THREE.Group;
  private orbMesh: THREE.Mesh | null = null;
  private orbHaloMesh: THREE.Mesh | null = null;
  private bandMesh: THREE.Mesh | null = null;
  private reboundHaloMesh: THREE.Mesh | null = null;
  private thermalHighlight: 'none' | 'infrared' | 'locked' = 'none';
  private readonly prismColorHex: number;
  private readonly prismLineageState: { spawned: number };
  private readonly onSpawnProjectile:
    | ((projectile: CorkProjectile) => void)
    | undefined;
  private readonly spawnedChildren: CorkProjectile[] = [];
  private readonly archangelHitIds: Set<string> = new Set();
  private archangelChainsUsed: number = 0;
  private readonly trailMesh: THREE.Mesh;
  private readonly trailGeo: THREE.BufferGeometry;
  private readonly raycaster: THREE.Raycaster;
  private readonly particles: IParticleSystem | undefined;
  private readonly audioCallback: CorkAudioCallback | undefined;
  private readonly listenerPosition: THREE.Vector3 | undefined;
  private readonly enableMagnetism: boolean;
  private readonly gravity: number;
  private readonly boreMult: number;
  private readonly pinballGrowth: boolean;
  private readonly pierceArmor: boolean;
  private readonly isShrapnel: boolean;
  private readonly maxRange: number;
  private distanceTraveled: number = 0;
  private growthScale: number = 1.0;
  private floorGrazesRemaining: number = 0;
  private maxBounces: number;
  private maxLife: number;
  private readonly maxSkyLife: number;
  private readonly baseProjectileRadius: number;
  private projectileRadius: number;
  private readonly piercing: boolean;
  private readonly hitIdsThisSegment: Set<string> = new Set();
  private onMissCallback: (() => void) | undefined;
  private onHitCallback:
    | ((
        isRicochet: boolean,
        target: THREE.Object3D,
        bounceCount: number,
        hitPoint: THREE.Vector3,
        result?: DamageResult,
        meta?: HitMeta
      ) => void)
    | undefined;
  private readonly onDrillShockwave:
    | ((hitPoint: THREE.Vector3, dir: THREE.Vector3) => void)
    | undefined;
  private readonly onTavernSignHit:
    | ((
        hitPoint: THREE.Vector3,
        signId?: string,
        isStreetBumper?: boolean
      ) => void)
    | undefined;
  private readonly onCollateral:
    | ((killCount: number, hitPoint: THREE.Vector3) => void)
    | undefined;
  private readonly enemyOrbs: readonly CorkProjectile[] | undefined;
  private readonly onOrbNuke:
    | ((
        orb: CorkProjectile,
        hitPoint: THREE.Vector3,
        bounceCount: number
      ) => number | void)
    | undefined;

  private readonly trailPoints: THREE.Vector3[];
  private trailCount: number = 0;
  private lifeTime: number = 0;
  private hasCheckedSpawnWall: boolean = false;
  private hitWallObj: THREE.Object3D | null = null;

  // Constructor Overload 1: Modern M7/PROJECT.md signature
  constructor(
    scene: THREE.Scene,
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    isPlayer: boolean,
    particles?: IParticleSystem,
    audioOrOptions?: CorkAudioCallback | CorkProjectileOptions,
    options?: CorkProjectileOptions
  );
  // Constructor Overload 2: Legacy 5-arg GameApp.ts signature (+ optional particles)
  constructor(
    startPos: THREE.Vector3,
    direction: THREE.Vector3,
    scene: THREE.Scene,
    onMissFinished: () => void,
    onHitTarget: (isRicochet: boolean, target: THREE.Object3D) => void,
    particles?: IParticleSystem
  );
  constructor(
    arg0: THREE.Scene | THREE.Vector3,
    arg1: THREE.Vector3,
    arg2: THREE.Vector3 | THREE.Scene,
    arg3: boolean | (() => void),
    arg4?:
      | IParticleSystem
      | ((isRicochet: boolean, target: THREE.Object3D) => void),
    arg5?: CorkAudioCallback | CorkProjectileOptions | IParticleSystem,
    arg6?: CorkProjectileOptions
  ) {
    const isModern =
      (arg0 as THREE.Scene).isScene === true || arg0 instanceof THREE.Scene;

    let origin: THREE.Vector3;
    let direction: THREE.Vector3;
    let mergedOptions: CorkProjectileOptions | undefined;

    if (isModern) {
      this.scene = arg0 as THREE.Scene;
      origin = arg1;
      direction = arg2 as THREE.Vector3;
      this.isPlayer = Boolean(arg3);
      this.particles = arg4 as IParticleSystem | undefined;

      const optFromArg5 =
        typeof arg5 === 'function'
          ? undefined
          : (arg5 as CorkProjectileOptions | undefined);
      mergedOptions = arg6 ?? optFromArg5;

      this.mode =
        mergedOptions?.mode ??
        (mergedOptions?.isShrapnel
          ? 'shrapnel'
          : this.isPlayer
            ? 'classic'
            : 'enemy_orb');
      this.isShrapnel = Boolean(
        mergedOptions?.isShrapnel || this.mode === 'shrapnel'
      );
      this.prismColorHex =
        mergedOptions?.prismColorHex ?? PRISM_RAINBOW_COLORS[0];
      this.prismLineageState = mergedOptions?.prismLineageState ?? { spawned: 0 };
      this.onSpawnProjectile = mergedOptions?.onSpawnProjectile;
      this.pinballGrowth = Boolean(mergedOptions?.pinballGrowth);
      this.pierceArmor = Boolean(mergedOptions?.pierceArmor);
      this.onDrillShockwave = mergedOptions?.onDrillShockwave;
      this.gravity = mergedOptions?.gravity ?? 0;
      this.boreMult =
        mergedOptions?.boreMult !== undefined &&
        Number.isFinite(mergedOptions.boreMult)
          ? Math.max(0.1, mergedOptions.boreMult)
          : 1.0;
      this.audioCallback =
        typeof arg5 === 'function'
          ? arg5
          : mergedOptions?.audioCallback;
      this.listenerPosition = mergedOptions?.listenerPosition;
      this.enableMagnetism = mergedOptions?.enableMagnetism ?? this.isPlayer;
      this.onMissCallback = mergedOptions?.onMiss;
      this.onHitCallback = mergedOptions?.onHit;
      this.onTavernSignHit = mergedOptions?.onTavernSignHit;
      this.onCollateral = mergedOptions?.onCollateral;
      this.enemyOrbs = mergedOptions?.enemyOrbs;
      this.onOrbNuke = mergedOptions?.onOrbNuke;
    } else {
      origin = arg0 as THREE.Vector3;
      direction = arg1;
      this.scene = arg2 as THREE.Scene;
      this.isPlayer = true;
      this.mode = 'classic';
      this.isShrapnel = false;
      this.prismColorHex = PRISM_RAINBOW_COLORS[0];
      this.prismLineageState = { spawned: 0 };
      this.onSpawnProjectile = undefined;
      this.pinballGrowth = false;
      this.pierceArmor = false;
      this.onDrillShockwave = undefined;
      this.gravity = 0;
      this.boreMult = 1.0;
      this.enableMagnetism = true;
      this.onMissCallback = arg3 as () => void;
      const legacyOnHit = arg4 as
        | ((isRicochet: boolean, target: THREE.Object3D) => void)
        | undefined;
      this.onHitCallback = legacyOnHit
        ? (isRicochet, target) => legacyOnHit(isRicochet, target)
        : undefined;
      this.particles = arg5 as IParticleSystem | undefined;
      this.audioCallback = undefined;
      this.listenerPosition = undefined;
      this.onTavernSignHit = undefined;
      this.onCollateral = undefined;
      this.enemyOrbs = undefined;
      this.onOrbNuke = undefined;
    }

    this.floorGrazesRemaining =
      this.mode === 'snap' ? GameConfig.combat.snapPopFloorGrazes : 0;

    let speed = GameConfig.combat.corkSpeed;
    const customSpeed = mergedOptions?.speed;
    let rangeLimit = Infinity;
    if (this.mode === 'snap') {
      speed = customSpeed ?? GameConfig.combat.snapPopSpeed;
      this.maxBounces = GameConfig.combat.snapPopMaxBounces;
      this.maxLife = 1.6;
      this.maxSkyLife = 1.4;
      this.projectileRadius = GameConfig.combat.corkRadius;
      this.piercing = false;
    } else if (this.mode === 'railgun') {
      speed = customSpeed ?? GameConfig.combat.railgunSpeed;
      this.maxBounces = GameConfig.combat.railgunMaxBounces;
      this.maxLife = GameConfig.combat.railgunMaxLife;
      this.maxSkyLife = GameConfig.combat.railgunMaxSkyLife;
      this.projectileRadius = GameConfig.combat.corkRadius * 1.15;
      this.piercing = true;
    } else if (this.mode === 'shrapnel' || this.isShrapnel) {
      speed = customSpeed ?? SHRAPNEL_SPEED;
      this.maxBounces = SHRAPNEL_MAX_BOUNCES;
      this.maxLife = 1.6;
      this.maxSkyLife = 1.2;
      this.projectileRadius = GameConfig.combat.corkRadius * SHRAPNEL_SCALE;
      this.piercing = false;
    } else if (this.mode === 'thrown_shiv') {
      speed = customSpeed ?? THROWN_SHIV_SPEED;
      this.maxBounces = 0;
      this.maxLife = 1.2;
      this.maxSkyLife = 1.2;
      this.projectileRadius = THROWN_SHIV_RADIUS;
      this.piercing = false;
      rangeLimit = THROWN_SHIV_MAX_RANGE;
    } else if (this.mode === 'enemy_orb') {
      speed = customSpeed ?? GameConfig.combat.enemyOrbSpeed;
      this.maxBounces = GameConfig.combat.enemyOrbMaxBounces;
      this.maxLife = 3.6;
      this.maxSkyLife = 3.6;
      this.projectileRadius = GameConfig.combat.enemyOrbRadius;
      this.piercing = false;
    } else if (this.mode === 'sniper_bolt') {
      speed = customSpeed ?? GameConfig.combat.sniperBoltSpeed;
      this.maxBounces = 0;
      this.maxLife = 2.2;
      this.maxSkyLife = 2.2;
      this.projectileRadius = GameConfig.combat.sniperBoltRadius;
      this.piercing = false;
    } else if (this.mode === 'scatter_pellet') {
      speed = customSpeed ?? SCATTER_PELLET_SPEED;
      this.maxBounces = SCATTER_PELLET_MAX_BOUNCES;
      this.maxLife = 1.2;
      this.maxSkyLife = 1.0;
      this.projectileRadius = GameConfig.combat.corkRadius * 0.72;
      this.piercing = false;
      rangeLimit = SCATTER_PELLET_MAX_RANGE;
    } else if (this.mode === 'seltzer_burst') {
      speed = customSpeed ?? SELTZER_BURST_SPEED;
      this.maxBounces = SELTZER_BURST_MAX_BOUNCES;
      this.maxLife = 1.8;
      this.maxSkyLife = 1.5;
      this.projectileRadius = GameConfig.combat.corkRadius * 0.85;
      this.piercing = false;
    } else if (this.mode === 'glacier_cryo') {
      speed = customSpeed ?? GLACIER_CRYO_SPEED;
      this.maxBounces = GLACIER_CRYO_MAX_BOUNCES;
      this.maxLife = 2.6;
      this.maxSkyLife = 2.0;
      this.projectileRadius = GameConfig.combat.corkRadius * 1.15;
      this.piercing = false;
    } else if (this.mode === 'prism_beam') {
      speed = customSpeed ?? PRISM_BEAM_SPEED;
      this.maxBounces = PRISM_BEAM_MAX_BOUNCES;
      this.maxLife = 2.6;
      this.maxSkyLife = 2.0;
      this.projectileRadius = GameConfig.combat.corkRadius * 1.1;
      this.piercing = false;
    } else if (this.mode === 'prism_shard') {
      speed = customSpeed ?? PRISM_SHARD_SPEED;
      this.maxBounces = PRISM_SHARD_MAX_BOUNCES;
      this.maxLife = 2.0;
      this.maxSkyLife = 1.6;
      this.projectileRadius = GameConfig.combat.corkRadius * 0.85;
      this.piercing = false;
    } else if (this.mode === 'archangel_beam') {
      speed = customSpeed ?? ARCHANGEL_BEAM_SPEED;
      this.maxBounces = ARCHANGEL_BEAM_MAX_BOUNCES;
      this.maxLife = 3.2;
      this.maxSkyLife = 2.6;
      this.projectileRadius = GameConfig.combat.corkRadius * 1.35;
      this.piercing = true;
    } else if (this.mode === 'boss_spear') {
      speed = customSpeed ?? BOSS_SPEAR_SPEED;
      this.maxBounces = 0;
      this.maxLife = 2.8;
      this.maxSkyLife = 2.8;
      this.projectileRadius = BOSS_SPEAR_RADIUS;
      this.piercing = false;
    } else if (this.mode === 'boss_chakram') {
      speed = customSpeed ?? BOSS_CHAKRAM_SPEED;
      this.maxBounces = BOSS_CHAKRAM_MAX_BOUNCES;
      this.maxLife = 4.2;
      this.maxSkyLife = 4.2;
      this.projectileRadius = BOSS_CHAKRAM_RADIUS;
      this.piercing = false;
    } else if (this.mode === 'boss_ice_shard') {
      speed = customSpeed ?? BOSS_ICE_SHARD_SPEED;
      this.maxBounces = BOSS_ICE_SHARD_MAX_BOUNCES;
      this.maxLife = 3.2;
      this.maxSkyLife = 3.2;
      this.projectileRadius = BOSS_ICE_SHARD_RADIUS;
      this.piercing = false;
    } else if (this.mode === 'boss_prism_bolt') {
      speed = customSpeed ?? BOSS_PRISM_BOLT_SPEED;
      this.maxBounces = BOSS_PRISM_BOLT_MAX_BOUNCES;
      this.maxLife = 3.6;
      this.maxSkyLife = 3.6;
      this.projectileRadius = BOSS_PRISM_BOLT_RADIUS;
      this.piercing = false;
    } else if (this.mode === 'boss_divine_lance') {
      speed = customSpeed ?? BOSS_DIVINE_LANCE_SPEED;
      this.maxBounces = 0;
      this.maxLife = 2.8;
      this.maxSkyLife = 2.8;
      this.projectileRadius = BOSS_DIVINE_LANCE_RADIUS;
      this.piercing = false;
    } else {
      speed = customSpeed ?? GameConfig.combat.corkSpeed;
      this.maxBounces = GameConfig.combat.maxBounces;
      this.maxLife = GameConfig.combat.corkMaxLife;
      this.maxSkyLife = GameConfig.combat.corkMaxSkyLife;
      this.projectileRadius = GameConfig.combat.corkRadius;
      this.piercing = false;
    }

    this.maxRange = rangeLimit;
    this.baseProjectileRadius = this.projectileRadius;

    if (this.pinballGrowth) {
      this.maxBounces = PINBALL_MAX_BOUNCES;
    }

    if (
      mergedOptions?.maxBounces !== undefined &&
      Number.isFinite(mergedOptions.maxBounces)
    ) {
      this.maxBounces = Math.max(0, Math.floor(mergedOptions.maxBounces));
    }

    if (direction.lengthSq() > 1e-8) {
      _tmpDir.copy(direction).normalize();
    } else {
      _tmpDir.set(0, 0, -1);
    }

    this.velocity = _tmpDir.clone().multiplyScalar(speed);

    this.raycaster = new THREE.Raycaster();
    this.raycaster.near = 0;

    // Visuals per mode
    const res = ensureSharedVisualResources();
    this.mesh = new THREE.Group();
    this.mesh.position.copy(origin);
    this.mesh.raycast = NOOP_RAYCAST;

    this.visualGroup = new THREE.Group();
    this.visualGroup.raycast = NOOP_RAYCAST;

    if (this.mode === 'enemy_orb') {
      const orb = new THREE.Mesh(res.orbGeo, res.enemyOrbMat);
      orb.castShadow = false;
      orb.receiveShadow = false;
      orb.raycast = NOOP_RAYCAST;
      this.orbMesh = orb;

      const halo = new THREE.Mesh(res.orbHaloGeo, res.enemyHaloMat);
      halo.castShadow = false;
      halo.receiveShadow = false;
      halo.raycast = NOOP_RAYCAST;
      this.orbHaloMesh = halo;

      this.visualGroup.add(orb);
      this.visualGroup.add(halo);
    } else if (this.mode === 'sniper_bolt') {
      const bolt = new THREE.Mesh(res.sniperBoltGeo, res.sniperBoltMat);
      bolt.castShadow = false;
      bolt.receiveShadow = false;
      bolt.raycast = NOOP_RAYCAST;
      this.orbMesh = bolt;

      const halo = new THREE.Mesh(res.orbHaloGeo, res.enemyHaloMat);
      halo.scale.setScalar(0.65);
      halo.castShadow = false;
      halo.receiveShadow = false;
      halo.raycast = NOOP_RAYCAST;
      this.orbHaloMesh = halo;

      this.visualGroup.add(bolt);
      this.visualGroup.add(halo);
    } else if (this.mode === 'boss_spear') {
      const spearTip = new THREE.Mesh(res.bossSpearGeo, res.bossSpearMat);
      spearTip.position.z = 0.2;
      spearTip.castShadow = false;
      spearTip.receiveShadow = false;
      spearTip.raycast = NOOP_RAYCAST;
      this.orbMesh = spearTip;

      const spearShaft = new THREE.Mesh(res.bossSpearShaftGeo, res.bossSpearGlowMat);
      spearShaft.position.z = -0.18;
      spearShaft.castShadow = false;
      spearShaft.receiveShadow = false;
      spearShaft.raycast = NOOP_RAYCAST;

      const halo = new THREE.Mesh(res.orbHaloGeo, res.enemyHaloMat);
      halo.scale.setScalar(0.8);
      halo.castShadow = false;
      halo.receiveShadow = false;
      halo.raycast = NOOP_RAYCAST;
      this.orbHaloMesh = halo;

      this.visualGroup.add(spearTip);
      this.visualGroup.add(spearShaft);
      this.visualGroup.add(halo);
    } else if (this.mode === 'boss_chakram') {
      const chakram = new THREE.Mesh(res.bossChakramGeo, res.bossChakramMat);
      chakram.castShadow = false;
      chakram.receiveShadow = false;
      chakram.raycast = NOOP_RAYCAST;
      this.orbMesh = chakram;

      const innerRing = new THREE.Mesh(res.bossChakramInnerGeo, res.bossSpearGlowMat);
      innerRing.castShadow = false;
      innerRing.receiveShadow = false;
      innerRing.raycast = NOOP_RAYCAST;

      const halo = new THREE.Mesh(res.orbHaloGeo, res.enemyHaloMat);
      halo.scale.setScalar(1.25);
      halo.castShadow = false;
      halo.receiveShadow = false;
      halo.raycast = NOOP_RAYCAST;
      this.orbHaloMesh = halo;

      this.visualGroup.add(chakram);
      this.visualGroup.add(innerRing);
      this.visualGroup.add(halo);
    } else if (this.mode === 'boss_ice_shard') {
      const iceTip = new THREE.Mesh(res.bossSpearGeo, res.bossIceCoreMat);
      iceTip.scale.setScalar(0.75);
      iceTip.castShadow = false;
      iceTip.receiveShadow = false;
      iceTip.raycast = NOOP_RAYCAST;
      this.orbMesh = iceTip;

      const halo = new THREE.Mesh(res.prismHaloGeo, res.glacierHaloMat);
      halo.scale.setScalar(0.95);
      halo.castShadow = false;
      halo.receiveShadow = false;
      halo.raycast = NOOP_RAYCAST;
      this.orbHaloMesh = halo;

      this.visualGroup.add(iceTip);
      this.visualGroup.add(halo);
    } else if (this.mode === 'boss_prism_bolt') {
      const boltCore = new THREE.Mesh(res.prismCoreGeo, res.bossPrismBoltMat);
      boltCore.scale.setScalar(1.15);
      boltCore.castShadow = false;
      boltCore.receiveShadow = false;
      boltCore.raycast = NOOP_RAYCAST;
      this.orbMesh = boltCore;

      const halo = new THREE.Mesh(res.orbHaloGeo, res.prismHaloMat);
      halo.scale.setScalar(0.9);
      halo.castShadow = false;
      halo.receiveShadow = false;
      halo.raycast = NOOP_RAYCAST;
      this.orbHaloMesh = halo;

      this.visualGroup.add(boltCore);
      this.visualGroup.add(halo);
    } else if (this.mode === 'boss_divine_lance') {
      const lanceTip = new THREE.Mesh(res.bossSpearGeo, res.bossSpearMat);
      lanceTip.position.z = 0.22;
      lanceTip.castShadow = false;
      lanceTip.receiveShadow = false;
      lanceTip.raycast = NOOP_RAYCAST;
      this.orbMesh = lanceTip;

      const lanceShaft = new THREE.Mesh(res.bossSpearShaftGeo, res.bossSpearGlowMat);
      lanceShaft.position.z = -0.18;
      lanceShaft.castShadow = false;
      lanceShaft.receiveShadow = false;
      lanceShaft.raycast = NOOP_RAYCAST;

      const halo = new THREE.Mesh(res.orbHaloGeo, res.enemyHaloMat);
      halo.scale.setScalar(0.85);
      halo.castShadow = false;
      halo.receiveShadow = false;
      halo.raycast = NOOP_RAYCAST;
      this.orbHaloMesh = halo;

      this.visualGroup.add(lanceTip);
      this.visualGroup.add(lanceShaft);
      this.visualGroup.add(halo);
    } else if (this.mode === 'glacier_cryo') {
      const cryoCore = new THREE.Mesh(res.prismCoreGeo, res.glacierCoreMat);
      cryoCore.castShadow = false;
      cryoCore.receiveShadow = false;
      cryoCore.raycast = NOOP_RAYCAST;

      const cryoHalo = new THREE.Mesh(res.prismHaloGeo, res.glacierHaloMat);
      cryoHalo.castShadow = false;
      cryoHalo.receiveShadow = false;
      cryoHalo.raycast = NOOP_RAYCAST;
      this.bandMesh = cryoHalo;

      this.visualGroup.add(cryoCore);
      this.visualGroup.add(cryoHalo);
    } else if (this.mode === 'prism_beam') {
      const prismCore = new THREE.Mesh(res.prismCoreGeo, res.prismCoreMat);
      prismCore.castShadow = false;
      prismCore.receiveShadow = false;
      prismCore.raycast = NOOP_RAYCAST;

      const prismHalo = new THREE.Mesh(res.prismHaloGeo, res.prismHaloMat);
      prismHalo.castShadow = false;
      prismHalo.receiveShadow = false;
      prismHalo.raycast = NOOP_RAYCAST;

      const prismGoldBand = new THREE.Mesh(res.bandGeo, res.prismGoldMat);
      prismGoldBand.position.z = -0.04;
      prismGoldBand.castShadow = false;
      prismGoldBand.receiveShadow = false;
      prismGoldBand.raycast = NOOP_RAYCAST;
      this.bandMesh = prismGoldBand;

      this.visualGroup.add(prismCore);
      this.visualGroup.add(prismHalo);
      this.visualGroup.add(prismGoldBand);
    } else if (this.mode === 'prism_shard') {
      const shardMat = getPrismShardMaterial(this.prismColorHex);
      const shardCore = new THREE.Mesh(res.prismCoreGeo, shardMat);
      shardCore.scale.setScalar(0.82);
      shardCore.castShadow = false;
      shardCore.receiveShadow = false;
      shardCore.raycast = NOOP_RAYCAST;

      const shardHalo = new THREE.Mesh(res.prismHaloGeo, res.prismHaloMat);
      shardHalo.scale.setScalar(0.75);
      shardHalo.castShadow = false;
      shardHalo.receiveShadow = false;
      shardHalo.raycast = NOOP_RAYCAST;
      this.bandMesh = shardHalo;

      this.visualGroup.add(shardCore);
      this.visualGroup.add(shardHalo);
    } else if (this.mode === 'archangel_beam') {
      const lanceTip = new THREE.Mesh(res.bossSpearGeo, res.archangelCoreMat);
      lanceTip.scale.setScalar(0.85);
      lanceTip.position.z = 0.14;
      lanceTip.castShadow = false;
      lanceTip.receiveShadow = false;
      lanceTip.raycast = NOOP_RAYCAST;

      const chakramRing = new THREE.Mesh(res.bossChakramGeo, res.bossChakramMat);
      chakramRing.scale.setScalar(0.75);
      chakramRing.castShadow = false;
      chakramRing.receiveShadow = false;
      chakramRing.raycast = NOOP_RAYCAST;

      const innerHalo = new THREE.Mesh(res.bossChakramInnerGeo, res.bossSpearGlowMat);
      innerHalo.scale.setScalar(0.75);
      innerHalo.castShadow = false;
      innerHalo.receiveShadow = false;
      innerHalo.raycast = NOOP_RAYCAST;
      this.bandMesh = chakramRing;

      this.visualGroup.add(lanceTip);
      this.visualGroup.add(chakramRing);
      this.visualGroup.add(innerHalo);
    } else if (this.mode === 'scatter_pellet') {
      const pelletBody = new THREE.Mesh(res.corkGeo, res.scatterMat);
      pelletBody.scale.setScalar(0.72);
      pelletBody.castShadow = false;
      pelletBody.receiveShadow = false;
      pelletBody.raycast = NOOP_RAYCAST;

      const pelletBand = new THREE.Mesh(res.bandGeo, res.bandMat);
      pelletBand.scale.setScalar(0.72);
      pelletBand.position.z = -0.015;
      pelletBand.castShadow = false;
      pelletBand.receiveShadow = false;
      pelletBand.raycast = NOOP_RAYCAST;
      this.bandMesh = pelletBand;

      this.visualGroup.add(pelletBody);
      this.visualGroup.add(pelletBand);
    } else if (this.mode === 'seltzer_burst') {
      const boltBody = new THREE.Mesh(res.sniperBoltGeo, res.seltzerMat);
      boltBody.scale.setScalar(0.85);
      boltBody.castShadow = false;
      boltBody.receiveShadow = false;
      boltBody.raycast = NOOP_RAYCAST;

      const boltBand = new THREE.Mesh(res.bandGeo, res.bandMat);
      boltBand.scale.setScalar(0.76);
      boltBand.position.z = -0.02;
      boltBand.castShadow = false;
      boltBand.receiveShadow = false;
      boltBand.raycast = NOOP_RAYCAST;
      this.bandMesh = boltBand;

      this.visualGroup.add(boltBody);
      this.visualGroup.add(boltBand);
    } else if (this.mode === 'thrown_shiv') {
      const shaft = new THREE.Mesh(res.shivShaftGeo, res.shivShaftMat);
      shaft.castShadow = false;
      shaft.receiveShadow = false;
      shaft.raycast = NOOP_RAYCAST;

      const olive = new THREE.Mesh(res.shivOliveGeo, res.shivOliveMat);
      olive.position.z = 0.08;
      olive.castShadow = false;
      olive.receiveShadow = false;
      olive.raycast = NOOP_RAYCAST;

      const band = new THREE.Mesh(res.shivBandGeo, res.shivBandMat);
      band.position.z = -0.14;
      band.castShadow = false;
      band.receiveShadow = false;
      band.raycast = NOOP_RAYCAST;
      this.bandMesh = band;

      this.visualGroup.add(shaft);
      this.visualGroup.add(olive);
      this.visualGroup.add(band);
    } else {
      const corkBody = new THREE.Mesh(
        res.corkGeo,
        this.mode === 'railgun' ? res.railCorkMat : res.corkMat
      );
      corkBody.castShadow = false;
      corkBody.receiveShadow = false;
      corkBody.raycast = NOOP_RAYCAST;
      if (this.mode === 'railgun') {
        corkBody.scale.setScalar(1.25);
      } else if (this.isShrapnel) {
        corkBody.scale.setScalar(SHRAPNEL_SCALE);
      }

      const brassBand = new THREE.Mesh(res.bandGeo, res.bandMat);
      brassBand.position.z = this.isShrapnel ? -0.02 * SHRAPNEL_SCALE : -0.02;
      if (this.isShrapnel) {
        brassBand.scale.setScalar(SHRAPNEL_SCALE);
      }
      brassBand.castShadow = false;
      brassBand.receiveShadow = false;
      brassBand.raycast = NOOP_RAYCAST;
      this.bandMesh = brassBand;

      this.visualGroup.add(corkBody);
      this.visualGroup.add(brassBand);
    }

    if (this.isPlayer) {
      const reboundHalo = new THREE.Mesh(res.prismHaloGeo, res.reboundGlowMat1);
      reboundHalo.visible = false;
      reboundHalo.castShadow = false;
      reboundHalo.receiveShadow = false;
      reboundHalo.raycast = NOOP_RAYCAST;
      this.reboundHaloMesh = reboundHalo;
      this.visualGroup.add(reboundHalo);
    }

    this.mesh.add(this.visualGroup);
    this.orientMeshToDirection(_tmpDir);

    // Crossed dual-plane ribbon trail (pooled)
    this.trailGeo = acquireTrailGeometry();
    this.trailMesh = new THREE.Mesh(this.trailGeo, res.trailMat);
    this.trailMesh.frustumCulled = false;
    this.trailMesh.castShadow = false;
    this.trailMesh.receiveShadow = false;
    this.trailMesh.raycast = NOOP_RAYCAST;

    this.trailPoints = new Array<THREE.Vector3>(TRAIL_MAX_POINTS);
    for (let i = 0; i < TRAIL_MAX_POINTS; i++) {
      this.trailPoints[i] = new THREE.Vector3();
    }
    this.pushTrailPoint(origin, true);

    this.scene.add(this.mesh);
    this.scene.add(this.trailMesh);

    // Fire VFX & audio
    if (this.mode !== 'railgun' && !mergedOptions?.suppressSpawnAudio) {
      this.particles?.emitMuzzlePuff(origin, _tmpDir);
      this.emitAudio('pop', 0, origin);
    } else {
      this.particles?.emitMuzzlePuff(origin, _tmpDir);
    }
  }

  public deflect(
    newOrigin: THREE.Vector3,
    newDir: THREE.Vector3,
    onHit?: CorkProjectileOptions['onHit'],
    onMiss?: () => void
  ): void {
    this.isParried = true;
    this.isPlayer = true;
    this.lifeTime = 0;
    this.bounceCount = 0;
    this.mesh.position.copy(newOrigin);
    _tmpDir.copy(newDir).normalize();
    this.velocity.copy(_tmpDir).multiplyScalar(GameConfig.combat.parryOrbSpeed);
    this.orientMeshToDirection(_tmpDir);
    if (this.orbMesh) {
      const res = ensureSharedVisualResources();
      this.orbMesh.material = res.parriedOrbMat;
    }
    if (this.orbHaloMesh) {
      const res = ensureSharedVisualResources();
      this.orbHaloMesh.material = res.enemyHaloMat;
      this.orbHaloMesh.scale.setScalar(1);
    }
    this.thermalHighlight = 'none';
    if (onHit) this.onHitCallback = onHit;
    if (onMiss) this.onMissCallback = onMiss;
    this.pushTrailPoint(newOrigin, true);
  }

  public getBounceCount(): number {
    return this.bounceCount;
  }

  public getBouncesRemaining(): number {
    const effectiveMaxBounces = this.isParried ? 2 : this.maxBounces;
    return Math.max(0, effectiveMaxBounces - this.bounceCount);
  }

  public getSpawnedShards(): readonly CorkProjectile[] {
    return this.spawnedChildren;
  }

  public getPrismShardsSpawned(): number {
    return this.prismLineageState.spawned;
  }

  private getBaseDamage(): number {
    switch (this.mode) {
      case 'scatter_pellet':
        return 18;
      case 'seltzer_burst':
        return 26;
      case 'prism_beam':
        return 65;
      case 'prism_shard':
        return 38;
      case 'archangel_beam':
        return 135;
      case 'glacier_cryo':
        return 72;
      case 'railgun':
        return 150;
      case 'snap':
      case 'classic':
        return 65;
      case 'shrapnel':
        return 35;
      case 'thrown_shiv':
        return 65;
      default:
        return this.isParried ? 180 : GameConfig.combat.directDamage;
    }
  }

  public getDamage(): number {
    if (this.isParried) {
      return Math.round(180 * getReboundDamageMultiplier(this.bounceCount));
    }
    return Math.round(
      this.getBaseDamage() * getReboundDamageMultiplier(this.bounceCount)
    );
  }

  private getStatusEffect(): HitMeta['statusEffect'] {
    if (this.mode === 'glacier_cryo') return 'freeze';
    if (this.mode === 'archangel_beam') return 'divine_burn';
    if (this.mode === 'prism_beam' || this.mode === 'prism_shard') {
      return 'prism_mark';
    }
    return undefined;
  }

  public setThermalHighlight(state: 'none' | 'infrared' | 'locked'): void {
    if (this.isDead || this.isParried || !isEnemyProjectileMode(this.mode)) {
      return;
    }
    if (this.thermalHighlight === state) return;
    this.thermalHighlight = state;

    const res = ensureSharedVisualResources();

    if (this.orbMesh) {
      let baseMat: THREE.MeshBasicMaterial = res.enemyOrbMat;
      if (this.mode === 'sniper_bolt') {
        baseMat = res.sniperBoltMat;
      } else if (this.mode === 'boss_spear' || this.mode === 'boss_divine_lance') {
        baseMat = res.bossSpearMat;
      } else if (this.mode === 'boss_chakram') {
        baseMat = res.bossChakramMat;
      } else if (this.mode === 'boss_ice_shard') {
        baseMat = res.bossIceCoreMat;
      } else if (this.mode === 'boss_prism_bolt') {
        baseMat = res.bossPrismBoltMat;
      }
      this.orbMesh.material =
        state === 'locked'
          ? res.lockedOrbMat
          : state === 'infrared'
            ? res.thermalOrbMat
            : baseMat;
    }
    if (this.orbHaloMesh) {
      this.orbHaloMesh.material =
        state === 'locked'
          ? res.lockedHaloMat
          : state === 'infrared'
            ? res.thermalHaloMat
            : res.enemyHaloMat;
      let baseScale = 1.0;
      if (this.mode === 'sniper_bolt') {
        baseScale = 0.65;
      } else if (this.mode === 'boss_spear') {
        baseScale = 0.8;
      } else if (this.mode === 'boss_divine_lance') {
        baseScale = 0.85;
      } else if (this.mode === 'boss_chakram') {
        baseScale = 1.25;
      } else if (this.mode === 'boss_ice_shard') {
        baseScale = 0.95;
      } else if (this.mode === 'boss_prism_bolt') {
        baseScale = 0.9;
      }
      const haloScale =
        state === 'locked'
          ? baseScale + 0.5
          : state === 'infrared'
            ? baseScale + 0.35
            : baseScale;
      this.orbHaloMesh.scale.setScalar(haloScale);
    }
  }

  /**
   * Simulates the exact projectile trajectory (swept walls, floor-skim, snap-graze,
   * pigeon-plane leveling, bounce magnetism, and fat-bore / orb lock-on) into
   * pre-allocated preview step structs.
   */
  public static simulatePreview(
    startPos: THREE.Vector3,
    startDir: THREE.Vector3,
    mode: CorkMode,
    maxWallBounces: number,
    bankWalls: THREE.Object3D[],
    targets: readonly (ProjectileTarget | THREE.Object3D)[],
    outSteps: CorkPreviewStep[],
    enemyOrbs?: readonly CorkProjectile[],
    bonusWallBounces: number = 0
  ): CorkPreviewResult {
    const isRailgun = mode === 'railgun' || mode === 'archangel_beam';
    const enableMagnetism = mode !== 'snap' && mode !== 'seltzer_burst';
    const effectiveMaxWallBounces =
      Math.max(0, Math.floor(maxWallBounces)) +
      (Number.isFinite(bonusWallBounces)
        ? Math.max(0, Math.floor(bonusWallBounces))
        : 0);
    const radius =
      mode === 'archangel_beam'
        ? GameConfig.combat.corkRadius * 1.35
        : mode === 'railgun' || mode === 'glacier_cryo'
          ? GameConfig.combat.corkRadius * 1.15
          : mode === 'prism_beam'
            ? GameConfig.combat.corkRadius * 1.1
            : mode === 'scatter_pellet'
              ? GameConfig.combat.corkRadius * 0.72
              : mode === 'seltzer_burst' || mode === 'prism_shard'
                ? GameConfig.combat.corkRadius * 0.85
                : GameConfig.combat.corkRadius;
    const minClearance = radius + 0.005;

    populateAliveTargets(targets);
    _previewHitTargetIds.clear();
    _previewHitOrbs.length = 0;

    _simOrigin.copy(startPos);
    if (startDir.lengthSq() > 1e-8) {
      _simDir.copy(startDir).normalize();
    } else {
      _simDir.set(0, 0, -1);
    }

    let wallBouncesUsed = 0;
    let simFloorGrazes =
      mode === 'snap' ? GameConfig.combat.snapPopFloorGrazes : 0;
    let stepCount = 0;
    let simDistTraveled = 0;
    let lockedOnTarget = false;

    while (stepCount < outSteps.length) {
      const step = outSteps[stepCount];
      const maxDist = stepCount === 0 ? 36 : 26;
      const wallStopDist = findClosestSweptWallHitShared(
        _previewRaycaster,
        _simOrigin,
        _simDir,
        maxDist,
        radius,
        bankWalls,
        _simHitPoint,
        _simNormal,
        simDistTraveled
      );
      const hitWallObj = _lastSharedHitWallObj;
      const hasWallHit = wallStopDist <= maxDist;
      const segLen = hasWallHit ? wallStopDist : stepCount === 0 ? 36 : 14;

      if (
        segmentHitsAnyTarget(
          _previewRaycaster,
          _simOrigin,
          _simDir,
          segLen,
          isRailgun,
          targets,
          enemyOrbs,
          _previewHitTargetIds,
          _previewHitOrbs
        )
      ) {
        lockedOnTarget = true;
      }

      step.segStart.copy(_simOrigin);

      if (!hasWallHit) {
        step.hasHit = false;
        step.isFloorSkim = false;
        step.segEnd.copy(_simOrigin).addScaledVector(_simDir, segLen);
        stepCount++;
        break;
      }

      step.hasHit = true;
      step.hitPoint.copy(_simHitPoint);
      step.hitNormal.copy(_simNormal);
      step.segEnd.copy(_simHitPoint);

      _simImpactCenter.copy(_simOrigin).addScaledVector(_simDir, wallStopDist);
      _tmpOffset.subVectors(_simImpactCenter, _simHitPoint);
      const distFromPlane = _tmpOffset.dot(_simNormal);
      if (distFromPlane < minClearance) {
        _simImpactCenter.addScaledVector(_simNormal, minClearance - distFromPlane);
      }

      const isRailgunFloorSkim =
        isRailgun && _simNormal.y > 0.7 && _simDir.y < -1e-4;
      const isSnapFloorGraze =
        mode === 'snap' &&
        simFloorGrazes > 0 &&
        _simNormal.y > 0.7 &&
        _simDir.y < -1e-4;
      const isFloorSkim = isRailgunFloorSkim || isSnapFloorGraze;
      step.isFloorSkim = isFloorSkim;
      stepCount++;
      simDistTraveled += wallStopDist;

      if (isFloorSkim) {
        if (isSnapFloorGraze) {
          simFloorGrazes--;
        }
        _simOrigin.set(
          _simImpactCenter.x,
          _simHitPoint.y + GameConfig.combat.railgunFloorSkimHeight,
          _simImpactCenter.z
        );
        applyFloorSkimDirection(
          _previewRaycaster,
          _simOrigin,
          _simNormal,
          wallBouncesUsed,
          enableMagnetism,
          bankWalls,
          targets,
          _simDir
        );
        continue;
      }

      if (wallBouncesUsed >= effectiveMaxWallBounces) {
        break;
      }

      wallBouncesUsed++;
      _simOrigin.copy(_simImpactCenter);
      _simDir.reflect(_simNormal).normalize();

      levelVerticalWallBounceDir(
        _simOrigin,
        _simNormal,
        _simDir,
        targets
      );

      const isTavernSign = Boolean(hitWallObj?.userData?.isTavernSign);
      if (enableMagnetism) {
        computeMagnetizedBounceDir(
          _previewRaycaster,
          _simOrigin,
          _simDir,
          _simNormal,
          wallBouncesUsed,
          bankWalls,
          targets,
          isTavernSign,
          _simNextDir
        );
        _simDir.copy(_simNextDir);
      }
    }

    clearAliveTargets();
    return {
      stepCount,
      lockedOnTarget,
      hitTargetIds: _previewHitTargetIds,
      hitOrbs: _previewHitOrbs,
    };
  }

  public static previewTrajectory(
    startPos: THREE.Vector3,
    startDir: THREE.Vector3,
    mode: CorkMode,
    maxWallBounces: number,
    bankWalls: THREE.Object3D[],
    targets: readonly (ProjectileTarget | THREE.Object3D)[],
    outSteps: CorkPreviewStep[],
    enemyOrbs?: readonly CorkProjectile[],
    bonusWallBounces: number = 0
  ): CorkPreviewResult {
    return CorkProjectile.simulatePreview(
      startPos,
      startDir,
      mode,
      maxWallBounces,
      bankWalls,
      targets,
      outSteps,
      enemyOrbs,
      bonusWallBounces
    );
  }

  public static disposeSharedResources(): void {
    _corkGeo?.dispose();
    _bandGeo?.dispose();
    _orbGeo?.dispose();
    _orbHaloGeo?.dispose();
    _sniperBoltGeo?.dispose();
    _shivShaftGeo?.dispose();
    _shivOliveGeo?.dispose();
    _shivBandGeo?.dispose();
    _prismCoreGeo?.dispose();
    _prismHaloGeo?.dispose();
    _bossSpearGeo?.dispose();
    _bossSpearShaftGeo?.dispose();
    _bossChakramGeo?.dispose();
    _bossChakramInnerGeo?.dispose();
    _corkMat?.dispose();
    _railCorkMat?.dispose();
    _bandMat?.dispose();
    _enemyOrbMat?.dispose();
    _enemyHaloMat?.dispose();
    _thermalOrbMat?.dispose();
    _thermalHaloMat?.dispose();
    _lockedOrbMat?.dispose();
    _lockedHaloMat?.dispose();
    _sniperBoltMat?.dispose();
    _parriedOrbMat?.dispose();
    _shivShaftMat?.dispose();
    _shivOliveMat?.dispose();
    _shivBandMat?.dispose();
    _prismCoreMat?.dispose();
    _prismHaloMat?.dispose();
    _prismGoldMat?.dispose();
    _glacierCoreMat?.dispose();
    _glacierHaloMat?.dispose();
    _scatterMat?.dispose();
    _seltzerMat?.dispose();
    _archangelCoreMat?.dispose();
    _bossIceCoreMat?.dispose();
    _bossPrismBoltMat?.dispose();
    _reboundGlowMat1?.dispose();
    _reboundGlowMat2?.dispose();
    _reboundGlowMat3?.dispose();
    _prismShardMatCache.forEach((m) => m.dispose());
    _prismShardMatCache.clear();
    _bossSpearMat?.dispose();
    _bossSpearGlowMat?.dispose();
    _bossChakramMat?.dispose();
    _trailMat?.dispose();
    _corkGeo = null;
    _bandGeo = null;
    _orbGeo = null;
    _orbHaloGeo = null;
    _sniperBoltGeo = null;
    _shivShaftGeo = null;
    _shivOliveGeo = null;
    _shivBandGeo = null;
    _prismCoreGeo = null;
    _prismHaloGeo = null;
    _bossSpearGeo = null;
    _bossSpearShaftGeo = null;
    _bossChakramGeo = null;
    _bossChakramInnerGeo = null;
    _corkMat = null;
    _railCorkMat = null;
    _bandMat = null;
    _enemyOrbMat = null;
    _enemyHaloMat = null;
    _thermalOrbMat = null;
    _thermalHaloMat = null;
    _lockedOrbMat = null;
    _lockedHaloMat = null;
    _sniperBoltMat = null;
    _parriedOrbMat = null;
    _shivShaftMat = null;
    _shivOliveMat = null;
    _shivBandMat = null;
    _prismCoreMat = null;
    _prismHaloMat = null;
    _prismGoldMat = null;
    _glacierCoreMat = null;
    _glacierHaloMat = null;
    _scatterMat = null;
    _seltzerMat = null;
    _archangelCoreMat = null;
    _bossIceCoreMat = null;
    _bossPrismBoltMat = null;
    _reboundGlowMat1 = null;
    _reboundGlowMat2 = null;
    _reboundGlowMat3 = null;
    _bossSpearMat = null;
    _bossSpearGlowMat = null;
    _bossChakramMat = null;
    _trailMat = null;
    _sharedTrailIndexAttr = null;

    while (_trailPool.length > 0) {
      const geo = _trailPool.pop();
      geo?.dispose();
    }
  }

  private emitAudio(
    event: CorkAudioEvent,
    bounceIndex: number,
    position: THREE.Vector3
  ): void {
    const pitchMul =
      event === 'ricochet' ? 1.0 + Math.max(0, bounceIndex) * 0.14 : 1.0;

    if (this.audioCallback) {
      this.audioCallback(event, bounceIndex, position, this.isPlayer, pitchMul);
      return;
    }

    let volume = 1.0;
    let pan = 0;
    if (!this.isPlayer) {
      if (audioSynth.hasListenerPose()) {
        const sp = audioSynth.computeSpatial(position);
        if (sp.gain <= 0.004) {
          return;
        }
        volume = sp.gain;
        pan = sp.pan;
      } else if (this.listenerPosition) {
        const dist = position.distanceTo(this.listenerPosition);
        const maxHear = GameConfig.audio.maxHearDistance;
        if (dist >= maxHear) {
          return;
        }
        volume = Math.max(0.05, 1.0 - dist / maxHear);
      }
    }

    const synth = audioSynth as unknown as AudioSynthWithVolume;
    if (event === 'pop') {
      synth.playCorkPop(1.0, volume, pan);
    } else {
      synth.playRicochet(bounceIndex, volume, pan);
    }
  }

  private orientMeshToDirection(dir: THREE.Vector3): void {
    if (dir.z < -0.99999) {
      this.mesh.quaternion.set(0, 1, 0, 0);
    } else {
      this.mesh.quaternion.setFromUnitVectors(_forwardZ, dir);
    }
  }

  private pushTrailPoint(pt: THREE.Vector3, forceCorner: boolean): void {
    if (this.trailCount === 0) {
      this.trailPoints[0].copy(pt);
      this.trailCount = 1;
      return;
    }

    if (this.trailCount === 1) {
      this.trailPoints[1].copy(this.trailPoints[0]);
      this.trailPoints[0].copy(pt);
      this.trailCount = 2;
      return;
    }

    const distSq = this.trailPoints[1].distanceToSquared(pt);
    if (forceCorner || distSq >= TRAIL_MIN_SEG_DIST_SQ) {
      const newCount = Math.min(this.trailCount + 1, TRAIL_MAX_POINTS);
      for (let i = newCount - 1; i >= 1; i--) {
        this.trailPoints[i].copy(this.trailPoints[i - 1]);
      }
      this.trailPoints[0].copy(pt);
      this.trailCount = newCount;
    } else {
      this.trailPoints[0].copy(pt);
    }
  }

  private rebuildTrailGeometry(): void {
    if (this.trailCount < 2) {
      this.trailGeo.setDrawRange(0, 0);
      return;
    }

    const posAttr = this.trailGeo.getAttribute(
      'position'
    ) as THREE.BufferAttribute;
    const colAttr = this.trailGeo.getAttribute('color') as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const colArr = colAttr.array as Float32Array;

    const isRicochet = this.bounceCount > 0;
    let headHex = GameConfig.colors.corkTrail;
    let widthBoost = 1.0;
    if (this.mode === 'railgun') {
      headHex = GameConfig.colors.railgunTrail;
      widthBoost = 1.5;
    } else if (this.mode === 'glacier_cryo') {
      headHex = 0x38bdf8;
      widthBoost = 1.3;
    } else if (this.mode === 'prism_beam') {
      headHex = 0x38bdf8;
      widthBoost = 1.35;
    } else if (this.mode === 'prism_shard') {
      headHex = this.prismColorHex;
      widthBoost = 1.05;
    } else if (this.mode === 'archangel_beam') {
      headHex = 0xffd32a;
      widthBoost = 1.65;
    } else if (this.mode === 'scatter_pellet') {
      headHex = 0xffb703;
      widthBoost = 0.8;
    } else if (this.mode === 'seltzer_burst') {
      headHex = 0x72efdd;
      widthBoost = 1.08;
    } else if (this.mode === 'thrown_shiv') {
      headHex = 0xfff3b0;
      widthBoost = 0.75;
    } else if (this.isShrapnel) {
      widthBoost = 0.65;
    } else if (this.mode === 'enemy_orb' && !this.isParried) {
      headHex = GameConfig.colors.enemyOrbColor;
      widthBoost = 1.35;
    } else if (this.mode === 'sniper_bolt' && !this.isParried) {
      headHex = GameConfig.colors.sniperBoltColor;
      widthBoost = 1.15;
    } else if (this.mode === 'boss_spear' && !this.isParried) {
      headHex = 0xfde047;
      widthBoost = 1.3;
    } else if (this.mode === 'boss_chakram' && !this.isParried) {
      headHex = 0xffd32a;
      widthBoost = 1.45;
    } else if (this.mode === 'boss_ice_shard' && !this.isParried) {
      headHex = 0x38e8ff;
      widthBoost = 1.2;
    } else if (this.mode === 'boss_prism_bolt' && !this.isParried) {
      headHex = 0xe879f9;
      widthBoost = 1.3;
    } else if (this.mode === 'boss_divine_lance' && !this.isParried) {
      headHex = 0xfde047;
      widthBoost = 1.35;
    } else if (this.isParried) {
      headHex = 0xffd32a;
      widthBoost = 1.5;
    }

    // Visual escalation per bounce for player/parried projectiles
    if ((this.isPlayer || this.isParried) && isRicochet) {
      if (this.bounceCount === 1) {
        headHex = REBOUND_COLOR_1;
        widthBoost = Math.max(widthBoost, 1.32);
      } else if (this.bounceCount === 2) {
        headHex = REBOUND_COLOR_2;
        widthBoost = Math.max(widthBoost, 1.58);
      } else {
        headHex = REBOUND_COLOR_3;
        widthBoost = Math.max(widthBoost, 1.88);
      }
    }
    if (this.pinballGrowth && this.growthScale > 1) {
      widthBoost *= Math.min(2.5, this.growthScale);
    }
    _tmpColor.setHex(headHex);
    const headR = _tmpColor.r;
    const headG = _tmpColor.g;
    const headB = _tmpColor.b;

    let hasPrevSide = false;

    for (let i = 0; i < this.trailCount; i++) {
      const pt = this.trailPoints[i];
      if (i === 0) {
        _tmpSegDir.subVectors(this.trailPoints[0], this.trailPoints[1]);
      } else if (i === this.trailCount - 1) {
        _tmpSegDir.subVectors(this.trailPoints[i - 1], this.trailPoints[i]);
      } else {
        _tmpSegDir.subVectors(this.trailPoints[i - 1], this.trailPoints[i + 1]);
      }

      if (_tmpSegDir.lengthSq() > 1e-8) {
        _tmpSegDir.normalize();
      } else if (this.velocity.lengthSq() > 1e-8) {
        _tmpSegDir.copy(this.velocity).normalize();
      } else {
        _tmpSegDir.set(0, 0, 1);
      }

      if (Math.abs(_tmpSegDir.y) > 0.9) {
        _tmpHelper.set(1, 0, 0);
      } else {
        _tmpHelper.set(0, 1, 0);
      }

      _tmpSideA.crossVectors(_tmpSegDir, _tmpHelper);
      if (_tmpSideA.lengthSq() < 1e-8) {
        _tmpSideA.set(1, 0, 0);
      } else {
        _tmpSideA.normalize();
      }

      if (hasPrevSide && _tmpSideA.dot(_tmpPrevSideA) < 0) {
        _tmpSideA.negate();
      }
      _tmpPrevSideA.copy(_tmpSideA);
      hasPrevSide = true;

      _tmpSideB.crossVectors(_tmpSegDir, _tmpSideA).normalize();

      const t = 1 - i / (this.trailCount - 1);
      const fade = t * t;
      const halfWidth = 0.076 * Math.pow(t, 0.85) * widthBoost;
      const alpha = 0.9 * fade;
      const r = headR * (0.65 + 0.35 * t) * fade;
      const g = headG * (0.55 + 0.45 * t) * fade;
      const b = headB * (0.4 + 0.6 * t) * fade;

      const vBase = i * TRAIL_VERTS_PER_POINT;
      const pBase = vBase * 3;
      const cBase = vBase * 4;

      // v0: +sideA
      posArr[pBase] = pt.x + _tmpSideA.x * halfWidth;
      posArr[pBase + 1] = pt.y + _tmpSideA.y * halfWidth;
      posArr[pBase + 2] = pt.z + _tmpSideA.z * halfWidth;
      // v1: -sideA
      posArr[pBase + 3] = pt.x - _tmpSideA.x * halfWidth;
      posArr[pBase + 4] = pt.y - _tmpSideA.y * halfWidth;
      posArr[pBase + 5] = pt.z - _tmpSideA.z * halfWidth;
      // v2: +sideB
      posArr[pBase + 6] = pt.x + _tmpSideB.x * halfWidth;
      posArr[pBase + 7] = pt.y + _tmpSideB.y * halfWidth;
      posArr[pBase + 8] = pt.z + _tmpSideB.z * halfWidth;
      // v3: -sideB
      posArr[pBase + 9] = pt.x - _tmpSideB.x * halfWidth;
      posArr[pBase + 10] = pt.y - _tmpSideB.y * halfWidth;
      posArr[pBase + 11] = pt.z - _tmpSideB.z * halfWidth;

      for (let v = 0; v < 4; v++) {
        const cv = cBase + v * 4;
        colArr[cv] = r;
        colArr[cv + 1] = g;
        colArr[cv + 2] = b;
        colArr[cv + 3] = alpha;
      }
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    this.trailGeo.setDrawRange(
      0,
      (this.trailCount - 1) * TRAIL_INDICES_PER_SEG
    );
  }

  private isPointInsideMesh(
    point: THREE.Vector3,
    obj: THREE.Object3D
  ): boolean {
    const mesh = obj as THREE.Mesh;
    const geo = mesh.isMesh ? mesh.geometry : undefined;
    if (!geo) return false;
    if (!geo.boundingBox) {
      geo.computeBoundingBox();
    }
    if (!geo.boundingBox || geo.boundingBox.isEmpty()) return false;
    obj.updateWorldMatrix(true, false);
    if (Math.abs(obj.matrixWorld.determinant()) < 1e-12) return false;
    _tmpInvMatrix.copy(obj.matrixWorld).invert();
    _tmpLocalPoint.copy(point).applyMatrix4(_tmpInvMatrix);
    return geo.boundingBox.containsPoint(_tmpLocalPoint);
  }

  private findSpawnWallHit(
    spawnOrigin: THREE.Vector3,
    backStart: THREE.Vector3,
    dir: THREE.Vector3,
    far: number,
    bankWalls: THREE.Object3D[],
    outNormal: THREE.Vector3,
    arenaBoxes?: readonly ArenaBox[]
  ): THREE.Intersection | null {
    if (bankWalls.length === 0) return null;

    this.raycaster.set(backStart, dir);
    this.raycaster.near = 0;
    this.raycaster.far = far;

    const hits = this.raycaster.intersectObjects(bankWalls, true);
    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i];
      if (!hit.face) continue;
      if (
        shouldSkipWalkableOrRampWall(
          hit.object,
          spawnOrigin,
          null,
          hit.point,
          0,
          this.distanceTraveled,
          arenaBoxes
        )
      ) {
        continue;
      }
      _tmpNormal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
      if (_tmpNormal.dot(dir) >= -1e-4) continue;

      const distFromOrigin = hit.distance - NEAR_WALL_BACKTRACK;
      if (distFromOrigin >= -1e-4 || this.isPointInsideMesh(spawnOrigin, hit.object)) {
        outNormal.copy(_tmpNormal);
        return hit;
      }
    }
    return null;
  }

  private findClosestSweptWallHit(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    radius: number,
    bankWalls: THREE.Object3D[],
    outHitPoint: THREE.Vector3,
    outNormal: THREE.Vector3,
    arenaBoxes?: readonly ArenaBox[]
  ): number {
    const dist = findClosestSweptWallHitShared(
      this.raycaster,
      origin,
      dir,
      maxDist,
      radius,
      bankWalls,
      outHitPoint,
      outNormal,
      this.distanceTraveled,
      arenaBoxes
    );
    this.hitWallObj = _lastSharedHitWallObj;
    return dist;
  }

  private applyBounceMagnetism(
    bounceCenter: THREE.Vector3,
    wallNormal: THREE.Vector3,
    postBounceSpeed: number,
    bankWalls: THREE.Object3D[],
    targets: readonly (ProjectileTarget | THREE.Object3D)[],
    isTavernSign: boolean = false
  ): void {
    if (!this.enableMagnetism) {
      return;
    }
    _tmpSegDir.copy(this.velocity).normalize();
    const bonusMagnetismDeg = this.pinballGrowth
      ? this.bounceCount * PINBALL_MAGNETISM_STEP_DEG
      : 0;
    if (
      computeMagnetizedBounceDir(
        this.raycaster,
        bounceCenter,
        _tmpSegDir,
        wallNormal,
        this.bounceCount,
        bankWalls,
        targets,
        isTavernSign,
        _tmpBestDir,
        false,
        bonusMagnetismDeg
      )
    ) {
      this.velocity.copy(_tmpBestDir).multiplyScalar(postBounceSpeed);
    }
  }

  private handleWallImpact(
    wallNormal: THREE.Vector3,
    hitPoint: THREE.Vector3,
    bankWalls: THREE.Object3D[],
    targets: readonly (ProjectileTarget | THREE.Object3D)[]
  ): void {
    // Railgun Floor-Skim & Snap-Pop Shallow Floor-Graze:
    // Downward hit on upward-facing floor flattens to pigeon-plane height (0.58m)
    // horizontal skim WITH horizontal magnetism and WITHOUT consuming a wall bounce
    const isRailgunFloorSkim =
      this.mode === 'railgun' &&
      this.bounceCount === 0 &&
      wallNormal.y > 0.7 &&
      this.velocity.y < -1e-4;
    const isSnapFloorGraze =
      this.mode === 'snap' &&
      this.floorGrazesRemaining > 0 &&
      wallNormal.y > 0.7 &&
      this.velocity.y < -1e-4;

    if (isRailgunFloorSkim || isSnapFloorGraze) {
      if (isSnapFloorGraze) {
        this.floorGrazesRemaining--;
      }
      const speed = this.velocity.length() * GameConfig.combat.corkBounceRetention;
      this.mesh.position.y = hitPoint.y + GameConfig.combat.railgunFloorSkimHeight;
      _tmpSegDir.copy(this.velocity);
      const bonusMagnetismDeg = this.pinballGrowth
        ? this.bounceCount * PINBALL_MAGNETISM_STEP_DEG
        : 0;
      applyFloorSkimDirection(
        this.raycaster,
        this.mesh.position,
        wallNormal,
        this.bounceCount,
        this.enableMagnetism,
        bankWalls,
        targets,
        _tmpSegDir,
        bonusMagnetismDeg
      );
      this.velocity.copy(_tmpSegDir).multiplyScalar(speed);
      this.pushTrailPoint(this.mesh.position, true);
      this.particles?.emitBounceSpark(hitPoint, wallNormal, Math.max(1, this.bounceCount));
      this.emitAudio('ricochet', this.bounceCount, hitPoint);
      return;
    }

    const effectiveMaxBounces = this.isParried ? 2 : this.maxBounces;
    if (this.bounceCount >= effectiveMaxBounces) {
      this.particles?.emitBounceSpark(hitPoint, wallNormal, Math.max(1, effectiveMaxBounces));
      if (effectiveMaxBounces > 0) {
        this.emitAudio('ricochet', effectiveMaxBounces, hitPoint);
      }
      this.wasMiss = !this.hit;
      this.destroy(this.wasMiss);
      return;
    }

    const isTavernSign = Boolean(this.hitWallObj?.userData?.isTavernSign);
    const isStreetBumper = Boolean(this.hitWallObj?.userData?.isStreetBumper);
    if (isTavernSign) {
      this.hitTavernSign = true;
    }
    if (isStreetBumper) {
      this.hitStreetBumper = true;
    }
    if (isTavernSign || isStreetBumper) {
      const signId = this.hitWallObj?.userData?.tavernSignId as string | undefined;
      this.onTavernSignHit?.(hitPoint, signId, isStreetBumper);
    }

    // Reflect velocity: v' = v - 2(v . n)n and apply bounce retention (or pinball +15% speed)
    this.velocity.reflect(wallNormal);
    this.velocity.multiplyScalar(
      this.pinballGrowth ? PINBALL_SPEED_GROWTH : GameConfig.combat.corkBounceRetention
    );

    this.bounceCount++;
    this.hitIdsThisSegment.clear();
    this.updateReboundVisuals();

    if (this.pinballGrowth) {
      this.growthScale = Math.pow(PINBALL_RADIUS_GROWTH, this.bounceCount);
      this.projectileRadius = this.baseProjectileRadius * this.growthScale;
      this.mesh.scale.setScalar(this.growthScale);
      _tmpOffset.subVectors(this.mesh.position, hitPoint);
      const distFromPlane = _tmpOffset.dot(wallNormal);
      const newClearance = this.projectileRadius + 0.005;
      if (distFromPlane < newClearance) {
        this.mesh.position.addScaledVector(
          wallNormal,
          newClearance - distFromPlane
        );
      }
    }

    const postSpeed = this.velocity.length();
    if (postSpeed > 1e-4) {
      if (this.isPlayer) {
        _tmpSegDir.copy(this.velocity).divideScalar(postSpeed);
        levelVerticalWallBounceDir(
          this.mesh.position,
          wallNormal,
          _tmpSegDir,
          targets
        );
        this.velocity.copy(_tmpSegDir).multiplyScalar(postSpeed);
      }
      this.applyBounceMagnetism(
        this.mesh.position,
        wallNormal,
        postSpeed,
        bankWalls,
        targets,
        isTavernSign
      );

      // Nicobar Prism: spawn +1 colorful prism_shard on every wall rebound (capped at 6 per shot lineage)
      if (
        (this.mode === 'prism_beam' || this.mode === 'prism_shard') &&
        this.prismLineageState.spawned < MAX_PRISM_SHARDS_PER_SHOT
      ) {
        const currentSpeed = this.velocity.length();
        if (currentSpeed > 1e-4) {
          _tmpPrismReflected.copy(this.velocity).divideScalar(currentSpeed);
          const split = computePrismReboundSplit(
            this.bounceCount,
            _tmpPrismReflected,
            this.prismLineageState.spawned
          );
          if (split) {
            this.prismLineageState.spawned += 1;
            this.spawnPrismShardChild(
              this.mesh.position,
              split.direction,
              split.colorHex
            );
          }
        }
      }
    }

    this.particles?.emitBounceSpark(hitPoint, wallNormal, this.bounceCount);
    this.emitAudio('ricochet', this.bounceCount, hitPoint);
  }

  private updateReboundVisuals(): void {
    if (!this.isPlayer && !this.isParried) return;
    if (this.bounceCount <= 0) return;
    const res = ensureSharedVisualResources();
    const glowMat =
      this.bounceCount === 1
        ? res.reboundGlowMat1
        : this.bounceCount === 2
          ? res.reboundGlowMat2
          : res.reboundGlowMat3;
    if (this.bandMesh) {
      this.bandMesh.material = glowMat;
    }
    if (this.reboundHaloMesh) {
      this.reboundHaloMesh.visible = true;
      this.reboundHaloMesh.material = glowMat;
      this.reboundHaloMesh.scale.setScalar(
        1.0 + Math.min(3, this.bounceCount) * 0.16
      );
    }
  }

  private spawnPrismShardChild(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    colorHex: number
  ): void {
    const shardOrigin = origin.clone().addScaledVector(direction, 0.06);
    const shard = new CorkProjectile(
      this.scene,
      shardOrigin,
      direction,
      this.isPlayer,
      this.particles,
      {
        mode: 'prism_shard',
        prismColorHex: colorHex,
        prismLineageState: this.prismLineageState,
        pinballGrowth: this.pinballGrowth,
        pierceArmor: this.pierceArmor,
        enableMagnetism: this.enableMagnetism,
        onHit: this.onHitCallback,
        onTavernSignHit: this.onTavernSignHit,
        onCollateral: this.onCollateral,
        onSpawnProjectile: this.onSpawnProjectile,
        audioCallback: this.audioCallback,
        listenerPosition: this.listenerPosition,
      }
    );
    if (this.onSpawnProjectile) {
      this.onSpawnProjectile(shard);
    } else {
      this.spawnedChildren.push(shard);
    }
  }

  private detectHitZone(
    matched: ProjectileTarget | THREE.Object3D | null,
    intersectedObj: THREE.Object3D,
    hitPoint: THREE.Vector3
  ): { isHeadshot: boolean; isWeakpoint: boolean } {
    let isHeadshot = false;
    let isWeakpoint = false;

    const targetMesh = matched
      ? isProjectileTarget(matched)
        ? matched.mesh
        : matched
      : null;

    let curr: THREE.Object3D | null = intersectedObj;
    while (curr) {
      if (curr.userData?.isHeadshot === true) {
        isHeadshot = true;
      }
      if (curr.userData?.isWeakpoint === true) {
        isWeakpoint = true;
      }
      if (curr === targetMesh) {
        break;
      }
      curr = curr.parent;
    }

    if (!isHeadshot && !isWeakpoint && targetMesh) {
      const headRadiusSq = 0.42 * 0.42;
      const weakpointRadiusSq = 0.85 * 0.85;
      targetMesh.traverse((child) => {
        if (child.userData?.isHeadshot === true && !isHeadshot) {
          child.getWorldPosition(_tmpZoneWorld);
          if (hitPoint.distanceToSquared(_tmpZoneWorld) <= headRadiusSq) {
            isHeadshot = true;
          }
        }
        if (child.userData?.isWeakpoint === true && !isWeakpoint) {
          child.getWorldPosition(_tmpZoneWorld);
          if (hitPoint.distanceToSquared(_tmpZoneWorld) <= weakpointRadiusSq) {
            isWeakpoint = true;
          }
        }
      });
    }

    return { isHeadshot, isWeakpoint };
  }

  private tryArchangelChain(
    hitPoint: THREE.Vector3,
    targets: readonly (ProjectileTarget | THREE.Object3D)[]
  ): boolean {
    if (
      this.mode !== 'archangel_beam' ||
      this.archangelChainsUsed >= ARCHANGEL_MAX_CHAINS
    ) {
      return false;
    }

    _archangelTargetsScratch.length = 0;
    for (let i = 0; i < targets.length; i++) {
      const entry = targets[i];
      if (entry && isProjectileTarget(entry)) {
        _archangelTargetsScratch.push(entry);
      }
    }
    const next = findNextArchangelChainTarget(
      hitPoint,
      this.archangelHitIds,
      _archangelTargetsScratch
    );
    _archangelTargetsScratch.length = 0;

    if (!next) {
      return false;
    }

    _tmpToTarget.subVectors(next.center, hitPoint);
    if (_tmpToTarget.lengthSq() <= 1e-6) {
      return false;
    }
    _tmpToTarget.normalize();

    this.archangelChainsUsed++;
    this.maxLife += 0.25;
    const curSpeed = Math.max(ARCHANGEL_BEAM_SPEED, this.velocity.length());
    this.velocity.copy(_tmpToTarget).multiplyScalar(curSpeed);
    this.mesh.position.copy(hitPoint).addScaledVector(_tmpToTarget, 0.05);
    this.orientMeshToDirection(_tmpToTarget);
    this.pushTrailPoint(this.mesh.position, true);
    this.particles?.emitBounceSpark(
      hitPoint,
      _tmpToTarget,
      Math.max(1, this.archangelChainsUsed)
    );
    return true;
  }

  private checkRailgunOrbNuke(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    segLen: number
  ): void {
    if (!this.enemyOrbs || !this.onOrbNuke || this.enemyOrbs.length === 0) {
      return;
    }
    const orbHitR =
      GameConfig.combat.railgunBoreRadius * this.boreMult * this.growthScale +
      GameConfig.combat.enemyOrbRadius;
    const orbHitRSq = orbHitR * orbHitR;
    _orbHitScratch.length = 0;

    for (let i = 0; i < this.enemyOrbs.length; i++) {
      const orb = this.enemyOrbs[i];
      if (!orb || orb.isDead || orb.isParried) continue;
      const p = orb.mesh.position;
      let t =
        (p.x - origin.x) * dir.x +
        (p.y - origin.y) * dir.y +
        (p.z - origin.z) * dir.z;
      if (t < 0) t = 0;
      else if (t > segLen) t = segLen;

      _tmpOrbClosest.copy(origin).addScaledVector(dir, t);
      if (_tmpOrbClosest.distanceToSquared(p) <= orbHitRSq) {
        _orbHitScratch.push({ orb, point: p.clone() });
      }
    }

    for (let i = 0; i < _orbHitScratch.length; i++) {
      const entry = _orbHitScratch[i];
      if (!entry.orb.isDead) {
        this.hit = true;
        const blastKills = this.onOrbNuke(entry.orb, entry.point, this.bounceCount);
        if (typeof blastKills === 'number' && blastKills > 0) {
          this.killCount += blastKills;
          this.maxBounces += blastKills;
          this.maxLife += 0.25 * blastKills;
        }
      }
    }
    _orbHitScratch.length = 0;
  }

  private applyTargetHit(
    matched: ProjectileTarget | THREE.Object3D | null,
    fallbackObj: THREE.Object3D,
    targetId: string,
    hitPoint: THREE.Vector3,
    dir: THREE.Vector3
  ): void {
    const isRicochet = this.bounceCount > 0;
    this.particles?.emitBreadcrumbBurst(hitPoint, isRicochet ? 8 : 4);
    this.hit = true;

    const { isHeadshot, isWeakpoint } = this.detectHitZone(
      matched,
      fallbackObj,
      hitPoint
    );
    const baseScaledDamage = this.getDamage();
    const finalDamage =
      isHeadshot || isWeakpoint ? baseScaledDamage * 2.0 : baseScaledDamage;
    const statusEffect = this.getStatusEffect();

    const shouldPierceArmor =
      this.pierceArmor ||
      this.mode === 'archangel_beam' ||
      (this.mode === 'prism_beam' && this.bounceCount >= 1);
    const meta: HitMeta = {
      mode: this.mode,
      direction: dir,
      isParried: this.isParried,
      damage: Math.round(finalDamage),
      isHeadshot,
      isWeakpoint,
      bounceCount: this.bounceCount,
      ...(statusEffect !== undefined ? { statusEffect } : {}),
    };
    const extendedMeta = meta as HitMeta & {
      pierceArmor?: boolean;
    };
    if (shouldPierceArmor) {
      extendedMeta.pierceArmor = true;
    }

    if (this.mode === 'archangel_beam') {
      this.archangelHitIds.add(targetId);
    }

    if (matched && isProjectileTarget(matched)) {
      if (this.piercing) {
        this.hitIdsThisSegment.add(targetId);
      }
      let result = matched.onHit(
        isRicochet,
        hitPoint,
        this.bounceCount,
        meta
      );
      if (shouldPierceArmor && !result.killed && matched.isAlive()) {
        // Drill through Enforcer front helmet clang and/or Boss multi-feather armor
        let drillGuard = 0;
        while (
          !result.killed &&
          matched.isAlive() &&
          (result.armorClanged || result.armorBroken) &&
          drillGuard < 4
        ) {
          drillGuard++;
          result = matched.onHit(true, hitPoint, this.bounceCount, meta);
        }
      }
      if (result.killed) {
        this.killCount += 1;
        if (this.mode === 'railgun' || this.mode === 'archangel_beam') {
          this.maxBounces += 1;
          this.maxLife += 0.25;
        }
        if (this.killCount >= 2) {
          this.onCollateral?.(this.killCount, hitPoint);
        }
      }
      this.onHitCallback?.(
        isRicochet,
        matched.mesh,
        this.bounceCount,
        hitPoint,
        result,
        meta
      );
      this.onDrillShockwave?.(hitPoint, dir);
    } else {
      this.onHitCallback?.(
        isRicochet,
        fallbackObj,
        this.bounceCount,
        hitPoint,
        undefined,
        meta
      );
      this.onDrillShockwave?.(hitPoint, dir);
    }

    if (!this.piercing) {
      this.mesh.position.copy(hitPoint);
      this.pushTrailPoint(this.mesh.position, true);
      this.rebuildTrailGeometry();
      this.destroy(false);
    }
  }

  public update(
    dt: number,
    colliders: ColliderSet | THREE.Object3D[],
    targets: readonly (ProjectileTarget | THREE.Object3D)[]
  ): void {
    if (this.isDead || !Number.isFinite(dt) || dt <= 0) {
      return;
    }

    if (!this.onSpawnProjectile && this.spawnedChildren.length > 0) {
      for (let i = this.spawnedChildren.length - 1; i >= 0; i--) {
        const child = this.spawnedChildren[i];
        if (!child || child.isDead) {
          this.spawnedChildren.splice(i, 1);
          continue;
        }
        child.update(dt, colliders, targets);
        if (child.isDead) {
          this.spawnedChildren.splice(i, 1);
        }
      }
    }

    const stepDt = Math.min(dt, 0.05);
    this.lifeTime += stepDt;

    if (this.gravity > 0 && !this.isParried) {
      this.velocity.y -= this.gravity * stepDt;
    }

    if (this.bounceCount === 0 && this.lifeTime >= this.maxSkyLife) {
      this.wasMiss = !this.hit;
      this.destroy(this.wasMiss);
      return;
    }

    if (this.lifeTime >= this.maxLife) {
      this.wasMiss = !this.hit;
      this.destroy(this.wasMiss);
      return;
    }

    const colliderSet = resolveColliderSet(colliders);
    const bankWalls = colliderSet.bankWalls;
    const arenaBoxes = colliderSet.arenaBoxes;
    const corkRadius = this.projectileRadius;
    const minClearance = corkRadius + 0.005;

    // Refresh world matrices once per update for alive targets
    populateAliveTargets(targets);

    // First-frame near-wall spawn backtrack check (point-blank shots)
    if (!this.hasCheckedSpawnWall) {
      this.hasCheckedSpawnWall = true;
      const speed0 = this.velocity.length();
      if (speed0 > 1e-4) {
        _tmpDir.copy(this.velocity).divideScalar(speed0);
        _tmpBackStart
          .copy(this.mesh.position)
          .addScaledVector(_tmpDir, -NEAR_WALL_BACKTRACK);

        const spawnWallHit = this.findSpawnWallHit(
          this.mesh.position,
          _tmpBackStart,
          _tmpDir,
          NEAR_WALL_BACKTRACK + corkRadius,
          bankWalls,
          _tmpBestNormal,
          arenaBoxes
        );

        if (spawnWallHit) {
          this.hitWallObj = spawnWallHit.object;
          this.mesh.position
            .copy(spawnWallHit.point)
            .addScaledVector(_tmpBestNormal, minClearance);
          this.pushTrailPoint(this.mesh.position, true);
          this.handleWallImpact(
            _tmpBestNormal,
            spawnWallHit.point,
            bankWalls,
            targets
          );
          if (this.isDead) {
            clearAliveTargets();
            return;
          }
        }
      }
    }

    // Swept sub-stepping across remaining frame travel distance
    let remainingDist = this.velocity.length() * stepDt;
    if (this.maxRange < Infinity) {
      const rangeLeft = this.maxRange - this.distanceTraveled;
      if (rangeLeft <= 1e-4) {
        clearAliveTargets();
        this.wasMiss = !this.hit;
        this.destroy(this.wasMiss);
        return;
      }
      if (remainingDist > rangeLeft) {
        remainingDist = rangeLeft;
      }
    }
    let subSteps = 0;

    while (remainingDist > 1e-4 && subSteps < MAX_SUB_STEPS && !this.isDead) {
      subSteps++;
      const speed = this.velocity.length();
      if (speed < 1e-4) {
        this.wasMiss = !this.hit;
        this.destroy(this.wasMiss);
        break;
      }

      const curRadius = this.projectileRadius;
      const curClearance = curRadius + 0.005;
      _tmpDir.copy(this.velocity).divideScalar(speed);

      // 1. Check front-facing bank walls via swept sphere
      const wallStopDist = this.findClosestSweptWallHit(
        this.mesh.position,
        _tmpDir,
        remainingDist,
        curRadius,
        bankWalls,
        _tmpBestHitPoint,
        _tmpBestNormal,
        arenaBoxes
      );
      const hasWallHit = wallStopDist <= remainingDist;
      const segLen = Math.min(remainingDist, wallStopDist);

      // 1b. Railgun Orb-Nuke: detonate glowing enemy orbs along the swept fat bore
      if (this.mode === 'railgun' && segLen > 1e-6) {
        this.checkRailgunOrbNuke(this.mesh.position, _tmpDir, segLen);
      }

      // 2. Check alive targets strictly in front of any wall
      if (_aliveTargetMeshes.length > 0 && segLen > 1e-6) {
        this.raycaster.set(this.mesh.position, _tmpDir);
        this.raycaster.near = 0;
        this.raycaster.far = segLen;
        const targetHits = this.raycaster.intersectObjects(
          _aliveTargetMeshes,
          true
        );

        if (this.mode === 'railgun') {
          let hitCount = 0;
          _railHitSeenIds.clear();

          for (let h = 0; h < targetHits.length; h++) {
            const hit = targetHits[h];
            if (hit.distance > segLen) break;
            const matched = findMappedTarget(hit.object);
            const targetId =
              matched && isProjectileTarget(matched) ? matched.id : hit.object.uuid;
            if (this.hitIdsThisSegment.has(targetId)) {
              continue;
            }
            if (_railHitSeenIds.has(targetId)) {
              // Preserve headshot/weakpoint hit if an overlapping hitbox was hit slightly later
              if (hit.object.userData?.isHeadshot === true || hit.object.userData?.isWeakpoint === true) {
                for (let r = 0; r < hitCount; r++) {
                  if (_railHitPool[r].id === targetId) {
                    _railHitPool[r].mesh = hit.object;
                    _railHitPool[r].point.copy(hit.point);
                    break;
                  }
                }
              }
              continue;
            }
            _railHitSeenIds.add(targetId);
            if (hitCount >= _railHitPool.length) {
              _railHitPool.push({
                target: matched ?? hit.object,
                mesh: hit.object,
                id: targetId,
                dist: hit.distance,
                point: new THREE.Vector3().copy(hit.point),
              });
            } else {
              const rec = _railHitPool[hitCount];
              rec.target = matched ?? hit.object;
              rec.mesh = hit.object;
              rec.id = targetId;
              rec.dist = hit.distance;
              rec.point.copy(hit.point);
            }
            hitCount++;
          }

          // Fat bore (0.55m * boreMult * growthScale radius) catches wings/shoulders & collaterals near the path
          const boreRadius =
            GameConfig.combat.railgunBoreRadius * this.boreMult * this.growthScale;
          const boreRadiusSq = boreRadius * boreRadius;
          for (let i = 0; i < targets.length; i++) {
            const entry = targets[i];
            if (!entry) continue;
            let mesh: THREE.Object3D;
            let targetId: string;
            if (isProjectileTarget(entry)) {
              if (!entry.isAlive()) continue;
              mesh = entry.mesh;
              targetId = entry.id;
            } else {
              mesh = entry;
              targetId = entry.uuid;
            }
            if (this.hitIdsThisSegment.has(targetId) || _railHitSeenIds.has(targetId)) {
              continue;
            }

            const bounds = getTargetVerticalBounds(entry, mesh, _tmpBoreCenter);
            const distSq = closestDistSqSegmentToVerticalSegment(
              this.mesh.position.x,
              this.mesh.position.y,
              this.mesh.position.z,
              _tmpDir.x,
              _tmpDir.y,
              _tmpDir.z,
              segLen,
              _tmpBoreCenter.x,
              bounds.minY,
              bounds.maxY,
              _tmpBoreCenter.z
            );
            if (distSq <= boreRadiusSq) {
              _railHitSeenIds.add(targetId);
              if (hitCount >= _railHitPool.length) {
                _railHitPool.push({
                  target: entry,
                  mesh,
                  id: targetId,
                  dist: _closestSegT,
                  point: new THREE.Vector3(
                    (_tmpBoreCenter.x + this.mesh.position.x + _tmpDir.x * _closestSegT) * 0.5,
                    _closestSegY,
                    (_tmpBoreCenter.z + this.mesh.position.z + _tmpDir.z * _closestSegT) * 0.5
                  ),
                });
              } else {
                const rec = _railHitPool[hitCount];
                rec.target = entry;
                rec.mesh = mesh;
                rec.id = targetId;
                rec.dist = _closestSegT;
                rec.point.set(
                  (_tmpBoreCenter.x + this.mesh.position.x + _tmpDir.x * _closestSegT) * 0.5,
                  _closestSegY,
                  (_tmpBoreCenter.z + this.mesh.position.z + _tmpDir.z * _closestSegT) * 0.5
                );
              }
              hitCount++;
            }
          }

          // Insertion sort by distance along segment so collaterals resolve front-to-back
          for (let i = 1; i < hitCount; i++) {
            const key = _railHitPool[i];
            let j = i - 1;
            while (j >= 0 && _railHitPool[j].dist > key.dist) {
              _railHitPool[j + 1] = _railHitPool[j];
              j--;
            }
            _railHitPool[j + 1] = key;
          }

          for (let i = 0; i < hitCount; i++) {
            const rec = _railHitPool[i];
            this.applyTargetHit(rec.target, rec.mesh, rec.id, rec.point, _tmpDir);
            if (this.isDead) break;
          }
          _railHitSeenIds.clear();
        } else {
          let chainedThisStep = false;
          for (let h = 0; h < targetHits.length; h++) {
            const hit = targetHits[h];
            if (hit.distance > segLen) {
              break;
            }
            const matched = findMappedTarget(hit.object);
            const targetId =
              matched && isProjectileTarget(matched) ? matched.id : hit.object.uuid;

            if (this.piercing && this.hitIdsThisSegment.has(targetId)) {
              continue;
            }
            if (
              this.mode === 'archangel_beam' &&
              this.archangelHitIds.has(targetId)
            ) {
              continue;
            }

            this.applyTargetHit(matched, hit.object, targetId, hit.point, _tmpDir);
            if (this.isDead) {
              break;
            }
            if (
              this.mode === 'archangel_beam' &&
              this.tryArchangelChain(hit.point, targets)
            ) {
              this.distanceTraveled += hit.distance;
              remainingDist = Math.max(0, remainingDist - hit.distance);
              chainedThisStep = true;
              break;
            }
          }

          if (chainedThisStep) {
            continue;
          }

          if (
            !this.isDead &&
            (this.growthScale > 1 || this.mode === 'archangel_beam')
          ) {
            const radSq = curRadius * curRadius;
            let closestEntry: ProjectileTarget | THREE.Object3D | null = null;
            let closestMesh: THREE.Object3D | null = null;
            let closestId = '';
            let closestDist = Infinity;
            let closestY = this.mesh.position.y;
            let closestCX = 0;
            let closestCZ = 0;

            for (let i = 0; i < targets.length; i++) {
              const entry = targets[i];
              if (!entry) continue;
              let mesh: THREE.Object3D;
              let targetId: string;
              if (isProjectileTarget(entry)) {
                if (!entry.isAlive()) continue;
                mesh = entry.mesh;
                targetId = entry.id;
              } else {
                mesh = entry;
                targetId = entry.uuid;
              }
              if (this.piercing && this.hitIdsThisSegment.has(targetId)) {
                continue;
              }
              if (
                this.mode === 'archangel_beam' &&
                this.archangelHitIds.has(targetId)
              ) {
                continue;
              }
              const bounds = getTargetVerticalBounds(entry, mesh, _tmpBoreCenter);
              const distSq = closestDistSqSegmentToVerticalSegment(
                this.mesh.position.x,
                this.mesh.position.y,
                this.mesh.position.z,
                _tmpDir.x,
                _tmpDir.y,
                _tmpDir.z,
                segLen,
                _tmpBoreCenter.x,
                bounds.minY,
                bounds.maxY,
                _tmpBoreCenter.z
              );
              if (distSq <= radSq && _closestSegT < closestDist) {
                closestDist = _closestSegT;
                closestEntry = entry;
                closestMesh = mesh;
                closestId = targetId;
                closestY = _closestSegY;
                closestCX = _tmpBoreCenter.x;
                closestCZ = _tmpBoreCenter.z;
              }
            }

            if (closestEntry && closestMesh) {
              _tmpCandPoint.set(
                (closestCX + this.mesh.position.x + _tmpDir.x * closestDist) * 0.5,
                closestY,
                (closestCZ + this.mesh.position.z + _tmpDir.z * closestDist) * 0.5
              );
              this.applyTargetHit(
                closestEntry,
                closestMesh,
                closestId,
                _tmpCandPoint,
                _tmpDir
              );
              if (
                !this.isDead &&
                this.mode === 'archangel_beam' &&
                this.tryArchangelChain(_tmpCandPoint, targets)
              ) {
                this.distanceTraveled += closestDist;
                remainingDist = Math.max(0, remainingDist - closestDist);
                continue;
              }
            }
          }
        }

        if (this.isDead) {
          break;
        }
      }

      // 3. Apply wall reflection or advance free flight
      if (hasWallHit) {
        _tmpImpactCenter
          .copy(this.mesh.position)
          .addScaledVector(_tmpDir, wallStopDist);

        _tmpOffset.subVectors(_tmpImpactCenter, _tmpBestHitPoint);
        const distFromPlane = _tmpOffset.dot(_tmpBestNormal);
        if (distFromPlane < curClearance) {
          _tmpImpactCenter.addScaledVector(
            _tmpBestNormal,
            curClearance - distFromPlane
          );
        }

        this.mesh.position.copy(_tmpImpactCenter);
        this.pushTrailPoint(this.mesh.position, true);
        this.distanceTraveled += wallStopDist;
        remainingDist -= wallStopDist;

        this.handleWallImpact(_tmpBestNormal, _tmpBestHitPoint, bankWalls, targets);
      } else {
        this.mesh.position.addScaledVector(_tmpDir, remainingDist);
        this.distanceTraveled += remainingDist;
        remainingDist = 0;
      }
    }

    clearAliveTargets();

    if (this.isDead) {
      return;
    }

    if (this.maxRange < Infinity && this.distanceTraveled >= this.maxRange - 1e-4) {
      this.wasMiss = !this.hit;
      this.destroy(this.wasMiss);
      return;
    }

    // Orient & spin cork along current velocity
    const curSpeedSq = this.velocity.lengthSq();
    if (curSpeedSq > 1e-8) {
      _tmpDir.copy(this.velocity).divideScalar(Math.sqrt(curSpeedSq));
      this.orientMeshToDirection(_tmpDir);
    }
    if (this.mode === 'boss_chakram') {
      this.visualGroup.rotation.y += stepDt * 24;
    } else {
      this.visualGroup.rotation.z += stepDt * 18;
    }

    // Update crossed dual-plane ribbon trail
    this.pushTrailPoint(this.mesh.position, false);
    this.rebuildTrailGeometry();
  }

  public destroy(wasMiss: boolean): void {
    if (this.isDead) return;
    this.isDead = true;
    this.wasMiss = wasMiss;

    this.scene.remove(this.mesh);
    this.scene.remove(this.trailMesh);
    releaseTrailGeometry(this.trailGeo);

    if (!this.onSpawnProjectile && this.spawnedChildren.length > 0) {
      for (let i = 0; i < this.spawnedChildren.length; i++) {
        const child = this.spawnedChildren[i];
        if (child && !child.isDead) {
          child.destroy(false);
        }
      }
      this.spawnedChildren.length = 0;
    }

    if (wasMiss) {
      this.onMissCallback?.();
    }
  }
}
