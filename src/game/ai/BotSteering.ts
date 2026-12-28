import * as THREE from 'three';
import { GameConfig } from '../config/GameConfig.js';
import { toColliderSet } from '../types/WorldTypes.js';
import type { ArenaBox, ColliderSet, HazardZone } from '../types/WorldTypes.js';
import type { RunnerTactic } from '../types/CombatTypes.js';
import {
  evalRampSurfaceY,
  getHazardLaunchDir,
  getNearestDryBankPoint,
  getRampMeta,
  sampleRampSurfaceY,
  shouldTriggerCanalDunk,
} from '../world/AlleyLevel.js';

export { getNearestDryBankPoint, sampleRampSurfaceY, shouldTriggerCanalDunk };

const colliderCache = new WeakMap<THREE.Object3D[], { length: number; set: ColliderSet }>();
let lastRawRef: THREE.Object3D[] | null = null;
let lastRawLen = -1;
let lastColliderSet: ColliderSet | null = null;

/**
 * Resolves a ColliderSet from either a prebuilt ColliderSet or a raw THREE.Object3D[]
 * using a WeakMap + single-entry fast-path cache keyed by array reference and length.
 */
export function resolveColliderSet(input: ColliderSet | THREE.Object3D[]): ColliderSet {
  if (!Array.isArray(input)) {
    return input;
  }

  if (input === lastRawRef && input.length === lastRawLen && lastColliderSet !== null) {
    return lastColliderSet;
  }

  const cached = colliderCache.get(input);
  if (cached && cached.length === input.length) {
    lastRawRef = input;
    lastRawLen = input.length;
    lastColliderSet = cached.set;
    return cached.set;
  }

  const set = toColliderSet(input);
  colliderCache.set(input, { length: input.length, set });
  lastRawRef = input;
  lastRawLen = input.length;
  lastColliderSet = set;
  return set;
}

export interface BotSteeringInput {
  pos: THREE.Vector3;
  velocity: THREE.Vector3;
  playerPos: THREE.Vector3;
  playerVelocity?: THREE.Vector3;
  colliders: ColliderSet | THREE.Object3D[];
  dt: number;
  isRushing: boolean;
  hasLineOfSight: boolean;
  otherBotPositions?: readonly THREE.Vector3[];
  flankRole?: number;
  runnerTactic?: RunnerTactic;
  interceptLeadDist?: number;
  pincerSign?: number;
  pincerAngleRad?: number;
  walkSpeed?: number;
  exactSpeed?: number;
  separationRadius?: number;
  tightenSeparationInChutes?: boolean;
  preferredRangeMin?: number;
  preferredRangeMax?: number;
}

const WHISKER_ANGLES_RAD = [
  0,
  0.39269908,
  -0.39269908,
  0.78539816,
  -0.78539816,
  1.17809725,
  -1.17809725,
  1.57079633,
  -1.57079633,
  1.96349541,
  -1.96349541,
  2.35619449,
  -2.35619449,
  2.74889357,
  -2.74889357,
  Math.PI,
];

const MAX_SUBSTEP_DT = 0.05;
const MAX_FRAME_DT = 0.5;

function isWalkableCurb(arenaBox: ArenaBox): boolean {
  return Boolean(arenaBox.isWalkable && arenaBox.height <= 0.28);
}

export class BotSteering {
  private strafeSign: number;
  private strafeBlend: number;
  private strafeTimer: number;
  private avoidSide: number;
  private prevAvoidSide: number;
  private sideFlipCooldown: number = 0;

  private anchorX: number = 0;
  private anchorZ: number = 0;
  private anchorInitialized: boolean = false;
  private stallTimer: number = 0;

  private windowAnchorX: number = 0;
  private windowAnchorZ: number = 0;
  private windowTimer: number = 0;
  private wallContactTimer: number = 0;
  private wallBounceCount: number = 0;

  private unstickTimer: number = 0;
  private unstickDirX: number = 0;
  private unstickDirZ: number = 1;
  private escapeFollowTimer: number = 0;
  private escapeFollowDirX: number = 0;
  private escapeFollowDirZ: number = 1;
  private lastUnstickDirX: number = 0;
  private lastUnstickDirZ: number = 0;
  private hasLastUnstick: boolean = false;

  private rushElapsed: number = 0;
  private readonly flankSeed: number;

  // Scratch fields for zero-allocation 2D ray-vs-AABB probes & water avoidance
  private probeT: number = 1;
  private probeNx: number = 0;
  private probeNz: number = 0;
  private readonly tmpDryBank: THREE.Vector3 = new THREE.Vector3();
  private readonly tmpBridgeEntry: THREE.Vector3 = new THREE.Vector3();

  /** Set to true when steering detects a narrow jumpable canal ahead or needs to hop back onto a dry bank. */
  public wantsWaterJump: boolean = false;
  /** Suggested upward jump impulse (m/s) when wantsWaterJump is true. */
  public waterJumpVelY: number = 0;

  constructor(seed?: number) {
    const r = seed !== undefined ? seed : Math.random();
    this.flankSeed = r;
    this.strafeSign = r >= 0.5 ? 1 : -1;
    this.strafeBlend = this.strafeSign;
    this.strafeTimer = 1.1 + Math.random() * 1.2;
    this.avoidSide = Math.random() >= 0.5 ? 1 : -1;
    this.prevAvoidSide = this.avoidSide;
  }

  public resetAnchor(pos: THREE.Vector3): void {
    const px = Number.isFinite(pos.x) ? pos.x : 0;
    const pz = Number.isFinite(pos.z) ? pos.z : 0;
    this.anchorX = px;
    this.anchorZ = pz;
    this.windowAnchorX = px;
    this.windowAnchorZ = pz;
    this.anchorInitialized = true;
    this.stallTimer = 0;
    this.windowTimer = 0;
    this.wallContactTimer = 0;
    this.wallBounceCount = 0;
    this.unstickTimer = 0;
    this.escapeFollowTimer = 0;
    this.hasLastUnstick = false;
  }

  /**
   * 2-pass cylinder-vs-AABB collision resolution in XZ over vertical body span [pos.y + 0.15, pos.y + 1.25].
   * Skips floors and overhead arches/awnings, ejects inside-AABB spawns along minimum penetration face.
   */
  public resolveCollisions(
    pos: THREE.Vector3,
    velocity: THREE.Vector3 | null,
    colliders: ColliderSet | THREE.Object3D[]
  ): void {
    const colliderSet = resolveColliderSet(colliders);
    const boxes = colliderSet.arenaBoxes;
    const radius = GameConfig.combat.botRadius;
    const radiusSq = radius * radius;
    const minY = pos.y + 0.15;
    const maxY = pos.y + 1.25;

    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < boxes.length; i++) {
        const arenaBox = boxes[i];
        if (isWalkableCurb(arenaBox)) {
          continue;
        }
        const rampMeta = getRampMeta(arenaBox);
        if (rampMeta || arenaBox.isWalkable) {
          const surfaceY = rampMeta
            ? evalRampSurfaceY(arenaBox, rampMeta, pos.x, pos.z)
            : arenaBox.box.max.y;
          if (rampMeta && arenaBox.isBridge && maxY <= surfaceY - (rampMeta.deckThickness ?? 0.55)) {
            continue;
          }
          if (pos.y + 0.85 >= surfaceY) {
            continue;
          }
        }
        const box = arenaBox.box;
        if (box.max.y <= minY || box.min.y >= maxY) {
          continue;
        }

        const cx = pos.x < box.min.x ? box.min.x : pos.x > box.max.x ? box.max.x : pos.x;
        const cz = pos.z < box.min.z ? box.min.z : pos.z > box.max.z ? box.max.z : pos.z;

        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const distSq = dx * dx + dz * dz;

        if (distSq > 1e-8 && distSq < radiusSq) {
          const dist = Math.sqrt(distSq);
          const pen = radius - dist;
          const nx = dx / dist;
          const nz = dz / dist;

          pos.x += nx * pen;
          pos.z += nz * pen;

          if (velocity !== null) {
            const vn = velocity.x * nx + velocity.z * nz;
            if (vn < 0) {
              velocity.x -= vn * nx;
              velocity.z -= vn * nz;
            }
          }
        } else if (distSq <= 1e-8) {
          if (arenaBox.isFloor) {
            continue;
          }
          const dLeft = pos.x - box.min.x;
          const dRight = box.max.x - pos.x;
          const dBack = pos.z - box.min.z;
          const dFront = box.max.z - pos.z;

          let minDist = dLeft;
          let face = 0;
          if (dRight < minDist) {
            minDist = dRight;
            face = 1;
          }
          if (dBack < minDist) {
            minDist = dBack;
            face = 2;
          }
          if (dFront < minDist) {
            face = 3;
          }

          let nx = 0;
          let nz = 0;
          const pad = radius + 0.002;
          if (face === 0) {
            pos.x = box.min.x - pad;
            nx = -1;
          } else if (face === 1) {
            pos.x = box.max.x + pad;
            nx = 1;
          } else if (face === 2) {
            pos.z = box.min.z - pad;
            nz = -1;
          } else {
            pos.z = box.max.z + pad;
            nz = 1;
          }

          if (velocity !== null) {
            const vn = velocity.x * nx + velocity.z * nz;
            if (vn < 0) {
              velocity.x -= vn * nx;
              velocity.z -= vn * nz;
            }
          }
        }
      }
    }

    if (!Number.isFinite(pos.x)) pos.x = 0;
    if (!Number.isFinite(pos.z)) pos.z = 0;
  }

  /**
   * Computes tactical strafing, spacing, whisker corner-avoidance, unstick fallback,
   * integrates XZ movement with sub-stepping, and runs 2-pass cylinder-vs-AABB resolution
   * without hot-loop allocations.
   */
  public update(input: BotSteeringInput): void {
    const {
      pos,
      velocity,
      playerPos,
      playerVelocity,
      dt,
      isRushing,
      hasLineOfSight,
      otherBotPositions,
      flankRole,
      runnerTactic,
      interceptLeadDist,
      pincerSign,
      pincerAngleRad,
      walkSpeed,
      exactSpeed,
      separationRadius,
      tightenSeparationInChutes,
      preferredRangeMin,
      preferredRangeMax,
    } = input;

    if (!Number.isFinite(dt) || dt <= 0) {
      velocity.set(0, 0, 0);
      return;
    }

    if (
      !playerPos ||
      !Number.isFinite(playerPos.x) ||
      !Number.isFinite(playerPos.y) ||
      !Number.isFinite(playerPos.z)
    ) {
      velocity.set(0, 0, 0);
      return;
    }

    if (!Number.isFinite(pos.x)) pos.x = 0;
    if (!Number.isFinite(pos.y)) pos.y = 0;
    if (!Number.isFinite(pos.z)) pos.z = 0;

    const colliderSet = resolveColliderSet(input.colliders);
    this.wantsWaterJump = false;
    this.waterJumpVelY = 0;

    if (!this.anchorInitialized) {
      this.resetAnchor(pos);
    }

    let remainingDt = dt > MAX_FRAME_DT ? MAX_FRAME_DT : dt;
    while (remainingDt > 1e-6) {
      const stepDt = remainingDt > MAX_SUBSTEP_DT ? MAX_SUBSTEP_DT : remainingDt;
      remainingDt -= stepDt;
      this.stepSteering(
        pos,
        velocity,
        playerPos,
        colliderSet,
        stepDt,
        isRushing,
        hasLineOfSight,
        otherBotPositions,
        flankRole,
        walkSpeed,
        separationRadius,
        preferredRangeMin,
        preferredRangeMax,
        playerVelocity,
        runnerTactic,
        interceptLeadDist,
        pincerSign,
        pincerAngleRad,
        exactSpeed,
        tightenSeparationInChutes
      );
    }
  }

  private stepSteering(
    pos: THREE.Vector3,
    velocity: THREE.Vector3,
    playerPos: THREE.Vector3,
    colliderSet: ColliderSet,
    dt: number,
    isRushing: boolean,
    hasLineOfSight: boolean,
    otherBotPositions?: readonly THREE.Vector3[],
    flankRole?: number,
    walkSpeedOverride?: number,
    separationRadiusOverride?: number,
    preferredRangeMin?: number,
    preferredRangeMax?: number,
    playerVelocity?: THREE.Vector3,
    runnerTactic?: RunnerTactic,
    interceptLeadDist?: number,
    pincerSign?: number,
    pincerAngleRad?: number,
    exactSpeed?: number,
    tightenSeparationInChutes?: boolean
  ): void {
    const boxes = colliderSet.arenaBoxes;
    const groundY = pos.y;
    const minY = groundY + 0.15;
    const maxY = groundY + 1.25;
    const radius = GameConfig.combat.botRadius;

    // 1. Update timers
    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeSign = -this.strafeSign;
      this.strafeTimer = 1.1 + Math.random() * 1.3;
    }
    const blendLerp = dt * 6.0 < 1 ? dt * 6.0 : 1;
    this.strafeBlend += (this.strafeSign - this.strafeBlend) * blendLerp;

    if (this.sideFlipCooldown > 0) {
      this.sideFlipCooldown -= dt;
    }

    if (this.escapeFollowTimer > 0) {
      this.escapeFollowTimer = Math.max(0, this.escapeFollowTimer - dt);
    }

    if (isRushing) {
      this.rushElapsed += dt;
    } else {
      this.rushElapsed = 0;
    }

    // 2. Tactical radial spacing & lateral strafe vector in XZ (with Intercept & Pincer roles)
    let targetX = playerPos.x;
    let targetZ = playerPos.z;
    if (runnerTactic === 'interceptor' && playerVelocity) {
      const pvx = playerVelocity.x;
      const pvz = playerVelocity.z;
      if (Number.isFinite(pvx) && Number.isFinite(pvz)) {
        const pSpeed = Math.hypot(pvx, pvz);
        if (pSpeed > 1.0) {
          const leadScale = Math.min(1.0, pSpeed / 5.5);
          const lead = (interceptLeadDist ?? 5.0) * leadScale;
          targetX += (pvx / pSpeed) * lead;
          targetZ += (pvz / pSpeed) * lead;
        }
      }
    }

    const dx = targetX - pos.x;
    const dz = targetZ - pos.z;
    const horizDist = Math.hypot(dx, dz);
    const playerDist = Math.hypot(playerPos.x - pos.x, playerPos.z - pos.z);

    let toX = horizDist > 1e-4 ? dx / horizDist : 0;
    let toZ = horizDist > 1e-4 ? dz / horizDist : 1;

    // Lane Pincer arcs 35-50 deg out to left or right until within 5m, then closes in
    if (runnerTactic === 'pincer' && playerDist > 5.0) {
      const arcAngle = (pincerSign ?? 1) * (pincerAngleRad ?? 0.72);
      const c = Math.cos(arcAngle);
      const s = Math.sin(arcAngle);
      const rx = toX * c - toZ * s;
      const rz = toX * s + toZ * c;
      toX = rx;
      toZ = rz;
    }

    // Right-hand perpendicular in Three.js XZ plane
    const rightX = -toZ;
    const rightZ = toX;

    let speed: number;
    let radialWeight: number;
    let strafeWeight: number;
    const baseWalk = walkSpeedOverride ?? GameConfig.bots.walkSpeed;

    if (isRushing) {
      speed = exactSpeed !== undefined ? exactSpeed : baseWalk * GameConfig.bots.rushSpeedMul;
      radialWeight = 1.0;
      strafeWeight =
        horizDist > 2.4
          ? 0.28 * this.strafeBlend + 0.18 * Math.sin(this.rushElapsed * 5.5)
          : 0.0;
    } else {
      speed = exactSpeed !== undefined ? exactSpeed : baseWalk;
      let strafeMag: number;
      const minR = preferredRangeMin ?? 6.5;
      const maxR = preferredRangeMax ?? 12.0;

      if (horizDist > maxR) {
        radialWeight = 0.88;
        strafeMag = 0.45;
      } else if (horizDist > minR) {
        radialWeight = 0.85 * ((horizDist - minR) / Math.max(0.5, maxR - minR));
        strafeMag = 0.85;
      } else if (horizDist > 3.5) {
        radialWeight = -0.35 * ((minR - horizDist) / Math.max(0.5, minR - 3.5));
        strafeMag = 0.95;
      } else {
        // Never freeze inside <= 3.5m: actively back off while strafing laterally
        radialWeight = -0.60;
        strafeMag = 0.80;
      }

      if (!hasLineOfSight && horizDist > 4.0) {
        if (radialWeight < 0.65) {
          radialWeight = 0.65;
        }
      }

      strafeWeight = this.strafeBlend * strafeMag;
    }

    let desX = toX * radialWeight + rightX * strafeWeight;
    let desZ = toZ * radialWeight + rightZ * strafeWeight;

    // 2b. Role-based alley flanking at mid/long range (kept active even while rushing!)
    if (runnerTactic !== 'pincer' && playerDist > 5.0) {
      const roleIdx =
        flankRole !== undefined ? Math.abs(flankRole) % 4 : Math.floor(this.flankSeed * 4) % 4;
      const flankAngles = [-0.55, 0.55, -0.95, 0.95];
      const flankBias = flankAngles[roleIdx];
      const maxFlankWeight = isRushing ? 0.42 : 0.65;
      const flankWeight = Math.min(maxFlankWeight, (playerDist - 5.0) / 12.0);
      desX += rightX * Math.sin(flankBias) * flankWeight;
      desZ += rightZ * Math.sin(flankBias) * flankWeight;
    }

    // 2c. Boids-style squad separation so bots never clump side-by-side (tightening in doorways/chutes)
    if (otherBotPositions && otherBotPositions.length > 0) {
      let sepRadius = separationRadiusOverride ?? 3.8;
      if (tightenSeparationInChutes) {
        const dLen = Math.hypot(desX, desZ);
        const dirX = dLen > 1e-4 ? desX / dLen : toX;
        const dirZ = dLen > 1e-4 ? desZ / dLen : toZ;
        this.castExpandedBoxes(pos.x, pos.z, -dirZ, dirX, 2.4, boxes, minY, maxY, radius);
        const leftClear = this.probeT * 2.4;
        this.castExpandedBoxes(pos.x, pos.z, dirZ, -dirX, 2.4, boxes, minY, maxY, radius);
        const rightClear = this.probeT * 2.4;
        const corridorClear = leftClear + rightClear;
        if (corridorClear < 3.6) {
          const tightT = Math.max(0, Math.min(1, (corridorClear - 0.8) / 2.8));
          const minSep = 1.15;
          sepRadius = minSep + (sepRadius - minSep) * tightT;
        }
      }
      const sepRadiusSq = sepRadius * sepRadius;
      let sepX = 0;
      let sepZ = 0;
      for (let i = 0; i < otherBotPositions.length; i++) {
        const other = otherBotPositions[i];
        const odx = pos.x - other.x;
        const odz = pos.z - other.z;
        const distSq = odx * odx + odz * odz;
        if (distSq > 0.0025 && distSq < sepRadiusSq) {
          const d = Math.sqrt(distSq);
          const strength = ((sepRadius - d) / sepRadius) * (d < 1.8 ? 2.1 : 1.15);
          sepX += (odx / d) * strength;
          sepZ += (odz / d) * strength;
        }
      }
      desX += sepX;
      desZ += sepZ;
    }

    let desLen = Math.hypot(desX, desZ);
    if (desLen < 1e-4) {
      desX = rightX * this.strafeSign;
      desZ = rightZ * this.strafeSign;
      desLen = 1;
    }
    desX /= desLen;
    desZ /= desLen;

    // 3. Two-tier progress & wall-oscillation unstick detection
    const adx = pos.x - this.anchorX;
    const adz = pos.z - this.anchorZ;
    if (adx * adx + adz * adz >= 0.75 * 0.75) {
      this.anchorX = pos.x;
      this.anchorZ = pos.z;
      this.stallTimer = 0;
    } else {
      this.stallTimer += dt;
    }

    const wdx = pos.x - this.windowAnchorX;
    const wdz = pos.z - this.windowAnchorZ;
    if (wdx * wdx + wdz * wdz >= 2.2 * 2.2) {
      this.windowAnchorX = pos.x;
      this.windowAnchorZ = pos.z;
      this.windowTimer = 0;
      this.wallContactTimer = 0;
      this.wallBounceCount = 0;
      this.hasLastUnstick = false;
    } else {
      this.windowTimer += dt;
    }

    const isStalled = this.stallTimer > 0.75;
    const isWallConfined = this.windowTimer > 1.2 && this.wallContactTimer > 0.4;
    const isOscillating = this.wallBounceCount >= 2 && this.windowTimer > 0.65;

    if (this.unstickTimer <= 0 && (isStalled || isWallConfined || isOscillating)) {
      let bestScore = -Infinity;
      let bestX = -desX;
      let bestZ = -desZ;

      for (let i = 0; i < WHISKER_ANGLES_RAD.length; i++) {
        const ang = WHISKER_ANGLES_RAD[i];
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        const candX = desX * c - desZ * s;
        const candZ = desX * s + desZ * c;

        this.castExpandedBoxes(pos.x, pos.z, candX, candZ, 10.0, boxes, minY, maxY, radius);
        const clearDist = this.probeT * 10.0;
        const dotDes = candX * desX + candZ * desZ;
        // Slight bias toward avoidSide to break symmetric deadlocks cleanly
        const sideTie = (ang * this.avoidSide) > 0 ? 0.08 : 0;
        const repeatPenalty =
          this.hasLastUnstick &&
          candX * this.lastUnstickDirX + candZ * this.lastUnstickDirZ > 0.85
            ? -1.5
            : 0;
        const hazPenalty =
          this.probeHazardAlongDir(pos.x, pos.z, groundY, candX, candZ, 1.4, colliderSet) ||
          this.probeHazardAlongDir(pos.x, pos.z, groundY, candX, candZ, 2.6, colliderSet)
            ? -25.0
            : 0;
        const score = clearDist * 6.0 + (dotDes > -0.2 ? 0.5 : 0) + sideTie + repeatPenalty + hazPenalty;

        if (score > bestScore) {
          bestScore = score;
          bestX = candX;
          bestZ = candZ;
        }
      }

      this.unstickDirX = bestX;
      this.unstickDirZ = bestZ;
      this.lastUnstickDirX = bestX;
      this.lastUnstickDirZ = bestZ;
      this.hasLastUnstick = true;
      this.unstickTimer = 1.45;
      this.escapeFollowDirX = bestX;
      this.escapeFollowDirZ = bestZ;
      this.escapeFollowTimer = 3.4;

      this.stallTimer = 0;
      this.anchorX = pos.x;
      this.anchorZ = pos.z;
      this.windowTimer = 0;
      this.wallContactTimer = 0;
      this.wallBounceCount = 0;
      this.windowAnchorX = pos.x;
      this.windowAnchorZ = pos.z;
      this.strafeSign = -this.strafeSign;
      this.avoidSide = -this.avoidSide;
    }

    if (this.unstickTimer > 0) {
      this.unstickTimer -= dt;
      desX = this.unstickDirX;
      desZ = this.unstickDirZ;
    }

    // 4. Corner-avoidance steering via 2D expanded-AABB whiskers + side-feelers
    const centerDist = isRushing ? 2.4 : 2.0;
    this.castExpandedBoxes(pos.x, pos.z, desX, desZ, centerDist, boxes, minY, maxY, radius);
    const tCenter = this.probeT;
    const hnx = this.probeNx;
    const hnz = this.probeNz;

    if (this.unstickTimer <= 0 && tCenter < 1.0) {
      this.wallContactTimer += dt;
    }

    // Wide side-feelers (±1.15 rad) to bounce strafing cleanly off corridor walls
    const feelerCos = Math.cos(1.15);
    const feelerSin = Math.sin(1.15);
    if (!isRushing && this.unstickTimer <= 0 && this.sideFlipCooldown <= 0) {
      const sideSign = this.strafeSign;
      const fx = desX * feelerCos - desZ * (feelerSin * sideSign);
      const fz = desX * (feelerSin * sideSign) + desZ * feelerCos;
      this.castExpandedBoxes(pos.x, pos.z, fx, fz, 1.1, boxes, minY, maxY, radius);
      if (this.probeT < 0.75) {
        this.strafeSign = -this.strafeSign;
        this.strafeTimer = 1.1 + Math.random() * 1.2;
        this.sideFlipCooldown = 0.55;
        this.wallBounceCount++;
        this.wallContactTimer += dt;
      }
    }

    let steerX = desX;
    let steerZ = desZ;

    if (tCenter < 1.0) {
      const wCos = Math.cos(0.58);
      const wSin = Math.sin(0.58);

      // +0.58 rad whisker
      const wPosX = desX * wCos - desZ * wSin;
      const wPosZ = desX * wSin + desZ * wCos;
      this.castExpandedBoxes(pos.x, pos.z, wPosX, wPosZ, 1.8, boxes, minY, maxY, radius);
      const tPos = this.probeT;

      // -0.58 rad whisker
      const wNegX = desX * wCos + desZ * wSin;
      const wNegZ = -desX * wSin + desZ * wCos;
      this.castExpandedBoxes(pos.x, pos.z, wNegX, wNegZ, 1.8, boxes, minY, maxY, radius);
      const tNeg = this.probeT;

      if (Math.abs(tPos - tNeg) > 0.12) {
        const nextSide = tPos > tNeg ? 1 : -1;
        if (this.unstickTimer <= 0 && nextSide !== this.prevAvoidSide) {
          this.wallBounceCount++;
        }
        this.avoidSide = nextSide;
        this.prevAvoidSide = nextSide;
      }

      const chosenWX = this.avoidSide > 0 ? wPosX : wNegX;
      const chosenWZ = this.avoidSide > 0 ? wPosZ : wNegZ;

      // Two wall tangents from hit normal (hnx, hnz)
      const t1X = -hnz;
      const t1Z = hnx;
      const t2X = hnz;
      const t2Z = -hnx;

      let tanX: number;
      let tanZ: number;
      if (this.escapeFollowTimer > 0 && !hasLineOfSight) {
        const escDot1 = t1X * this.escapeFollowDirX + t1Z * this.escapeFollowDirZ;
        const escDot2 = t2X * this.escapeFollowDirX + t2Z * this.escapeFollowDirZ;
        if (Math.abs(escDot1 - escDot2) > 0.2) {
          if (escDot1 >= escDot2) {
            tanX = t1X;
            tanZ = t1Z;
          } else {
            tanX = t2X;
            tanZ = t2Z;
          }
        } else {
          const dot1 = t1X * chosenWX + t1Z * chosenWZ;
          const dot2 = t2X * chosenWX + t2Z * chosenWZ;
          if (dot1 >= dot2) {
            tanX = t1X;
            tanZ = t1Z;
          } else {
            tanX = t2X;
            tanZ = t2Z;
          }
        }
      } else {
        const dot1 = t1X * chosenWX + t1Z * chosenWZ;
        const dot2 = t2X * chosenWX + t2Z * chosenWZ;
        if (dot1 >= dot2) {
          tanX = t1X;
          tanZ = t1Z;
        } else {
          tanX = t2X;
          tanZ = t2Z;
        }
      }

      const rawBlend = (1 - tCenter) * 1.35;
      const blend = rawBlend < 0 ? 0 : rawBlend > 1 ? 1 : rawBlend;
      steerX = desX + (tanX - desX) * blend;
      steerZ = desZ + (tanZ - desZ) * blend;

      const sLen = Math.hypot(steerX, steerZ);
      if (sLen > 1e-4) {
        steerX /= sLen;
        steerZ /= sLen;
      } else {
        steerX = tanX;
        steerZ = tanZ;
      }
    }

    // 4b. Smart Water, Steam Vent & Hazard Avoidance (route along bank/roof edge toward nearest bridge/skybridge crossing)
    const hazards = colliderSet.hazardZones;
    if (hazards && hazards.length > 0 && !this.isSupportedOverHazard(pos.x, pos.z, groundY, boxes)) {
      const standingHazard = this.findHazardAtXZ(pos.x, pos.z, groundY, hazards);
      if (standingHazard && standingHazard.kind === 'metro_updraft') {
        const launchDir = getHazardLaunchDir(standingHazard);
        if (launchDir) {
          steerX = launchDir.x;
          steerZ = launchDir.z;
          speed = Math.max(speed, standingHazard.pushForce ?? 13.0);
          this.wantsWaterJump = true;
          this.waterJumpVelY = standingHazard.updraftVelY ?? 17.5;
        }
      } else if (standingHazard && (standingHazard.kind === 'canal_water' || standingHazard.kind === 'rooftop_abyss')) {
        // Already inside water: steer immediately back toward nearest dry bank & hop out
        const dry = getNearestDryBankPoint(pos, colliderSet, this.tmpDryBank);
        const bx = dry.x - pos.x;
        const bz = dry.z - pos.z;
        const bLen = Math.hypot(bx, bz);
        if (bLen > 1e-4) {
          steerX = bx / bLen;
          steerZ = bz / bLen;
        }
        this.wantsWaterJump = true;
        this.waterJumpVelY = 7.6;
      } else {
        const aheadHz =
          this.probeHazardAlongDir(pos.x, pos.z, groundY, steerX, steerZ, 1.2, colliderSet) ??
          this.probeHazardAlongDir(pos.x, pos.z, groundY, steerX, steerZ, 2.3, colliderSet) ??
          this.probeHazardAlongDir(pos.x, pos.z, groundY, steerX, steerZ, 3.4, colliderSet) ??
          this.probeHazardAlongDir(pos.x, pos.z, groundY, desX, desZ, 1.6, colliderSet) ??
          this.probeHazardAlongDir(pos.x, pos.z, groundY, desX, desZ, 2.8, colliderSet);
        if (aheadHz) {
          const hb = aheadHz.bounds;
          const probeX = pos.x + steerX * 1.6;
          const probeZ = pos.z + steerZ * 1.6;
          const dMinX = Math.abs(probeX - hb.min.x);
          const dMaxX = Math.abs(hb.max.x - probeX);
          const dMinZ = Math.abs(probeZ - hb.min.z);
          const dMaxZ = Math.abs(hb.max.z - probeZ);
          let hnxOut = 0;
          let hnzOut = 0;
          if (dMinX <= dMaxX && dMinX <= dMinZ && dMinX <= dMaxZ) {
            hnxOut = -1;
          } else if (dMaxX <= dMinZ && dMaxX <= dMaxZ) {
            hnxOut = 1;
          } else if (dMinZ <= dMaxZ) {
            hnzOut = -1;
          } else {
            hnzOut = 1;
          }

          if (
            (aheadHz.kind === 'canal_water' || aheadHz.kind === 'rooftop_abyss') &&
            this.findNearestBridgeEntry(
              pos.x,
              pos.z,
              playerPos.x,
              playerPos.z,
              hb,
              hnxOut,
              hnzOut,
              boxes,
              hazards,
              this.tmpBridgeEntry
            )
          ) {
            // Steer strongly along the dry bank / roof edge toward the nearest bridge or skybridge entry
            const toBx = this.tmpBridgeEntry.x - pos.x;
            const toBz = this.tmpBridgeEntry.z - pos.z;
            if (Math.abs(hnxOut) >= Math.abs(hnzOut) && Math.abs(toBz) > 1.2) {
              const bankDirZ = toBz > 0 ? 1 : -1;
              steerX = hnxOut * 0.42;
              steerZ = bankDirZ * 0.92 + hnzOut * 0.25;
            } else if (Math.abs(hnzOut) > Math.abs(hnxOut) && Math.abs(toBx) > 1.2) {
              const bankDirX = toBx > 0 ? 1 : -1;
              steerX = bankDirX * 0.92 + hnxOut * 0.25;
              steerZ = hnzOut * 0.42;
            } else {
              const bDist = Math.hypot(toBx, toBz);
              if (bDist > 1e-4) {
                steerX = toBx / bDist;
                steerZ = toBz / bDist;
              }
            }
            const sLen = Math.hypot(steerX, steerZ);
            if (sLen > 1e-4) {
              steerX /= sLen;
              steerZ /= sLen;
            }
          } else {
            // Steer smoothly along the hazard edge away from water/abyss
            const t1X = -hnzOut;
            const t1Z = hnxOut;
            const t2X = hnzOut;
            const t2Z = -hnxOut;
            const dot1 = t1X * desX + t1Z * desZ;
            const dot2 = t2X * desX + t2Z * desZ;
            const tanX = dot1 >= dot2 ? t1X : t2X;
            const tanZ = dot1 >= dot2 ? t1Z : t2Z;
            steerX = tanX * 0.85 + hnxOut * 0.45;
            steerZ = tanZ * 0.85 + hnzOut * 0.45;
            const sLen = Math.hypot(steerX, steerZ);
            if (sLen > 1e-4) {
              steerX /= sLen;
              steerZ /= sLen;
            }
          }
        }
      }
    }

    // 5. Integrate XZ movement and follow smooth ramp surfaces
    velocity.set(steerX * speed, this.wantsWaterJump ? this.waterJumpVelY : 0, steerZ * speed);
    pos.x += velocity.x * dt;
    pos.z += velocity.z * dt;
    pos.y = groundY;

    // 6. 2-Pass Cylinder-vs-AABB resolution
    this.resolveCollisions(pos, velocity, colliderSet);
    const rampY = sampleRampSurfaceY(pos.x, pos.z, groundY, colliderSet, 0.45);
    pos.y = rampY !== null ? rampY : groundY;
    if (!this.wantsWaterJump) {
      velocity.y = 0;
    }
  }

  private isSupportedOverHazard(x: number, z: number, y: number, boxes: ArenaBox[]): boolean {
    for (let i = 0; i < boxes.length; i++) {
      const ab = boxes[i];
      if (!ab.isBridge && !getRampMeta(ab)) continue;
      const b = ab.box;
      if (x < b.min.x - 0.2 || x > b.max.x + 0.2 || z < b.min.z - 0.2 || z > b.max.z + 0.2) {
        continue;
      }
      const rampMeta = getRampMeta(ab);
      const topY = rampMeta ? evalRampSurfaceY(ab, rampMeta, x, z) : b.max.y;
      if (y >= topY - 0.65 && topY > -0.1) {
        return true;
      }
    }
    return false;
  }

  private findHazardAtXZ(
    x: number,
    z: number,
    y: number,
    hazards: readonly HazardZone[]
  ): HazardZone | null {
    for (let i = 0; i < hazards.length; i++) {
      const hz = hazards[i];
      if (hz.kind !== 'canal_water' && hz.kind !== 'rooftop_abyss' && hz.kind !== 'metro_updraft') {
        continue;
      }
      const b = hz.bounds;
      if (
        x >= b.min.x &&
        x <= b.max.x &&
        z >= b.min.z &&
        z <= b.max.z &&
        y <= b.max.y + 0.35
      ) {
        return hz;
      }
    }
    return null;
  }

  private probeHazardAlongDir(
    ox: number,
    oz: number,
    y: number,
    dx: number,
    dz: number,
    dist: number,
    colliderSet: ColliderSet
  ): HazardZone | null {
    const hazards = colliderSet.hazardZones;
    if (!hazards || hazards.length === 0) return null;
    const px = ox + dx * dist;
    const pz = oz + dz * dist;
    if (this.isSupportedOverHazard(px, pz, y, colliderSet.arenaBoxes)) {
      return null;
    }
    return this.findHazardAtXZ(px, pz, y, hazards);
  }

  private findNearestBridgeEntry(
    px: number,
    pz: number,
    targetX: number,
    targetZ: number,
    hazardBounds: THREE.Box3,
    hnxOut: number,
    hnzOut: number,
    boxes: ArenaBox[],
    hazards: readonly HazardZone[],
    outEntry: THREE.Vector3
  ): boolean {
    const crossAlongX = Math.abs(hnxOut) >= Math.abs(hnzOut);
    const gapMidX = (hazardBounds.min.x + hazardBounds.max.x) * 0.5;
    const gapMidZ = (hazardBounds.min.z + hazardBounds.max.z) * 0.5;
    let bestScore = Infinity;
    let found = false;

    for (let i = 0; i < boxes.length; i++) {
      const ab = boxes[i];
      if (!ab.isBridge || (!ab.isWalkable && !getRampMeta(ab))) continue;
      const rampMeta = getRampMeta(ab);
      const b = ab.box;
      if (rampMeta && rampMeta.minY > 0.5) continue;
      if (!rampMeta && b.min.y > 0.5) continue;

      const spanX = b.max.x - b.min.x;
      const spanZ = b.max.z - b.min.z;
      const bridgeAlongX = spanX >= spanZ;
      if (crossAlongX !== bridgeAlongX) continue;

      let entryX: number;
      let entryZ: number;
      if (crossAlongX) {
        if (px < gapMidX) {
          if (b.min.x >= hazardBounds.min.x - 1.0) continue;
          entryX = b.min.x - 0.8;
        } else {
          if (b.max.x <= hazardBounds.max.x + 1.0) continue;
          entryX = b.max.x + 0.8;
        }
        entryZ = (b.min.z + b.max.z) * 0.5;
      } else {
        if (pz < gapMidZ) {
          if (b.min.z >= hazardBounds.min.z - 1.0) continue;
          entryZ = b.min.z - 0.8;
        } else {
          if (b.max.z <= hazardBounds.max.z + 1.0) continue;
          entryZ = b.max.z + 0.8;
        }
        entryX = (b.min.x + b.max.x) * 0.5;
      }

      // Skip bridges separated from the bot by another abyss/water hazard
      const midX = (px + entryX) * 0.5;
      const midZ = (pz + entryZ) * 0.5;
      if (this.findHazardAtXZ(entryX, entryZ, 0, hazards) || this.findHazardAtXZ(midX, midZ, 0, hazards)) {
        continue;
      }

      const distBot = Math.hypot(entryX - px, entryZ - pz);
      const distTarget = Math.hypot(targetX - entryX, targetZ - entryZ);
      const score = distBot + distTarget * 0.35;
      if (score < bestScore) {
        bestScore = score;
        outEntry.set(entryX, 0, entryZ);
        found = true;
      }
    }

    return found;
  }

  /**
   * 2D slab raycast against ArenaBoxes expanded in XZ by pad.
   * Writes closest hit fraction [0..1] into this.probeT and hit normal into (this.probeNx, this.probeNz).
   */
  private castExpandedBoxes(
    ox: number,
    oz: number,
    dx: number,
    dz: number,
    maxDist: number,
    boxes: ArenaBox[],
    minY: number,
    maxY: number,
    pad: number
  ): void {
    let bestT = 1.0;
    let bestNx = 0;
    let bestNz = 0;

    for (let i = 0; i < boxes.length; i++) {
      const arenaBox = boxes[i];
      if (isWalkableCurb(arenaBox)) {
        continue;
      }
      const rampMeta = getRampMeta(arenaBox);
      if (rampMeta || arenaBox.isWalkable) {
        const surfaceY = rampMeta
          ? evalRampSurfaceY(arenaBox, rampMeta, ox, oz)
          : arenaBox.box.max.y;
        if (rampMeta && arenaBox.isBridge && maxY <= surfaceY - (rampMeta.deckThickness ?? 0.55)) {
          continue;
        }
        if (minY + 0.7 >= surfaceY) {
          continue;
        }
      }
      const box = arenaBox.box;
      if (box.max.y <= minY || box.min.y >= maxY) {
        continue;
      }

      const bMinX = box.min.x - pad;
      const bMaxX = box.max.x + pad;
      const bMinZ = box.min.z - pad;
      const bMaxZ = box.max.z + pad;

      let txMin: number;
      let txMax: number;
      let nxEnter = 0;
      if (Math.abs(dx) <= 1e-8) {
        if (ox < bMinX || ox > bMaxX) {
          continue;
        }
        txMin = -Infinity;
        txMax = Infinity;
      } else {
        const invDx = 1 / dx;
        const t1 = (bMinX - ox) * invDx;
        const t2 = (bMaxX - ox) * invDx;
        if (t1 <= t2) {
          txMin = t1;
          txMax = t2;
          nxEnter = -1;
        } else {
          txMin = t2;
          txMax = t1;
          nxEnter = 1;
        }
      }

      let tzMin: number;
      let tzMax: number;
      let nzEnter = 0;
      if (Math.abs(dz) <= 1e-8) {
        if (oz < bMinZ || oz > bMaxZ) {
          continue;
        }
        tzMin = -Infinity;
        tzMax = Infinity;
      } else {
        const invDz = 1 / dz;
        const t1 = (bMinZ - oz) * invDz;
        const t2 = (bMaxZ - oz) * invDz;
        if (t1 <= t2) {
          tzMin = t1;
          tzMax = t2;
          nzEnter = -1;
        } else {
          tzMin = t2;
          tzMax = t1;
          nzEnter = 1;
        }
      }

      const tEnter = txMin > tzMin ? txMin : tzMin;
      const tExit = txMax < tzMax ? txMax : tzMax;

      if (tExit < 0 || tEnter > tExit || tEnter > maxDist) {
        continue;
      }

      let hitT: number;
      let hitNx = 0;
      let hitNz = 0;

      if (tEnter >= 0) {
        hitT = tEnter / maxDist;
        if (txMin > tzMin) {
          hitNx = nxEnter;
        } else {
          hitNz = nzEnter;
        }
      } else {
        // Origin lies within expanded AABB: only block if ray heads into nearest face
        const dLeft = ox - bMinX;
        const dRight = bMaxX - ox;
        const dBack = oz - bMinZ;
        const dFront = bMaxZ - oz;
        let minFaceDist = dLeft;
        hitNx = -1;
        hitNz = 0;
        if (dRight < minFaceDist) {
          minFaceDist = dRight;
          hitNx = 1;
          hitNz = 0;
        }
        if (dBack < minFaceDist) {
          minFaceDist = dBack;
          hitNx = 0;
          hitNz = -1;
        }
        if (dFront < minFaceDist) {
          hitNx = 0;
          hitNz = 1;
        }
        // Moving outward from nearest face -> ignore grazing contact
        if (dx * hitNx + dz * hitNz > 0.05) {
          continue;
        }
        hitT = 0;
      }

      if (hitT < bestT) {
        bestT = hitT;
        bestNx = hitNx;
        bestNz = hitNz;
      }
    }

    this.probeT = bestT;
    this.probeNx = bestNx;
    this.probeNz = bestNz;
  }
}
