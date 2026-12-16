import * as THREE from 'three';
import type { DamageResult, ProjectileTarget } from '../types/CombatTypes.js';
import type { ParticleSystem } from '../vfx/ParticleSystem.js';

// --- Glacier (Ice Pigeon Drop) ---
export const GLACIER_FREEZE_DURATION = 1.8;
export const GLACIER_SHATTER_SHARDS = 5;
export const GLACIER_SHATTER_RADIUS = 7.5;
export const GLACIER_SHATTER_DAMAGE = 42;

// --- Nicobar Prism (The Nicobar Drop) ---
export const PRISM_RAINBOW_COLORS = [
  0x00f5ff,
  0xff2ad4,
  0xffd147,
  0x26f78a,
  0x9b5cff,
] as const;
export const MAX_PRISM_SHARDS_PER_SHOT = 6;

export interface PrismSplitSpec {
  direction: THREE.Vector3;
  colorHex: number;
}

// --- Archangel (The Archangel Drop) ---
export const ARCHANGEL_BEAM_DAMAGE = 140;
export const ARCHANGEL_MAX_CHAINS = 4;
export const ARCHANGEL_CHAIN_RADIUS = 18;
export const ARCHANGEL_SHOCKWAVE_RADIUS = 8.5;
export const ARCHANGEL_SHOCKWAVE_DAMAGE = 95;

export const BROKEN_HALO_STORAGE_KEY = 'corked_broken_halo_unlocked';
export const ARCHANGEL_DEFEATED_STORAGE_KEY = 'dove_archangel_defeated';

const _tmpCenter = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _prismHelperX = new THREE.Vector3(1, 0, 0);
const _prismHelperY = new THREE.Vector3(0, 1, 0);
const _prismRight = new THREE.Vector3();
const _prismUp = new THREE.Vector3();
const _prismQuat = new THREE.Quaternion();

let memoryBrokenHaloUnlocked = false;

export function triggerGlacierShatter(
  origin: THREE.Vector3,
  excludeId: string,
  targets: ProjectileTarget[],
  particles: ParticleSystem
): Array<{ targetId: string; result: DamageResult; center: THREE.Vector3 }> {
  particles.spawnIceShatter(origin);

  const radiusSq = GLACIER_SHATTER_RADIUS * GLACIER_SHATTER_RADIUS;
  const candidates: Array<{
    target: ProjectileTarget;
    center: THREE.Vector3;
    distSq: number;
  }> = [];

  for (let i = 0; i < targets.length; i++) {
    const target = targets[i];
    if (target.id === excludeId || !target.isAlive()) {
      continue;
    }
    target.getTargetCenter(_tmpCenter);
    const distSq = origin.distanceToSquared(_tmpCenter);
    if (distSq <= radiusSq) {
      candidates.push({
        target,
        center: _tmpCenter.clone(),
        distSq,
      });
    }
  }

  candidates.sort((a, b) => a.distSq - b.distSq);
  const hitCount = Math.min(GLACIER_SHATTER_SHARDS, candidates.length);
  const results: Array<{
    targetId: string;
    result: DamageResult;
    center: THREE.Vector3;
  }> = [];

  for (let i = 0; i < hitCount; i++) {
    const { target, center } = candidates[i];
    _tmpDir.subVectors(center, origin);
    if (_tmpDir.lengthSq() > 1e-6) {
      _tmpDir.normalize();
    } else {
      _tmpDir.set(0, 0, 1);
    }

    const result = target.onHit(false, center, 0, {
      mode: 'glacier_cryo',
      damage: GLACIER_SHATTER_DAMAGE,
      statusEffect: 'freeze',
      direction: _tmpDir.clone(),
    });
    results.push({ targetId: target.id, result, center });
  }

  return results;
}

export function computePrismReboundSplit(
  bounceCount: number,
  reflectedDir: THREE.Vector3,
  spawnedSoFar: number
): PrismSplitSpec | null {
  if (!Number.isFinite(spawnedSoFar) || spawnedSoFar >= MAX_PRISM_SHARDS_PER_SHOT) {
    return null;
  }

  const idx = Math.max(0, Math.floor(spawnedSoFar));
  const bounce = Math.max(0, Math.floor(bounceCount));

  const dir = reflectedDir.clone();
  if (dir.lengthSq() > 1e-6) {
    dir.normalize();
  } else {
    dir.set(0, 0, -1);
  }

  const helper = Math.abs(dir.y) > 0.9 ? _prismHelperX : _prismHelperY;
  _prismRight.crossVectors(dir, helper).normalize();
  _prismUp.crossVectors(_prismRight, dir).normalize();

  const yawSign = idx % 2 === 0 ? 1 : -1;
  const pitchSign = idx % 3 === 0 ? 1 : -1;
  const yawRad = THREE.MathUtils.degToRad(
    yawSign * (8 + ((bounce * 3 + idx * 2) % 7))
  );
  const pitchRad = THREE.MathUtils.degToRad(
    pitchSign * (2 + ((bounce + idx * 2) % 5))
  );

  _prismQuat.setFromAxisAngle(_prismUp, yawRad);
  dir.applyQuaternion(_prismQuat);
  _prismQuat.setFromAxisAngle(_prismRight, pitchRad);
  dir.applyQuaternion(_prismQuat).normalize();

  const colorHex =
    PRISM_RAINBOW_COLORS[(bounce + idx) % PRISM_RAINBOW_COLORS.length];

  return { direction: dir, colorHex };
}

export function findNextArchangelChainTarget(
  origin: THREE.Vector3,
  hitIds: Set<string>,
  targets: ProjectileTarget[]
): { target: ProjectileTarget; center: THREE.Vector3 } | null {
  const maxDistSq = ARCHANGEL_CHAIN_RADIUS * ARCHANGEL_CHAIN_RADIUS;
  let bestTarget: ProjectileTarget | null = null;
  let bestCenter: THREE.Vector3 | null = null;
  let bestDistSq = maxDistSq;

  for (let i = 0; i < targets.length; i++) {
    const target = targets[i];
    if (hitIds.has(target.id) || !target.isAlive()) {
      continue;
    }
    target.getTargetCenter(_tmpCenter);
    const distSq = origin.distanceToSquared(_tmpCenter);
    if (distSq <= bestDistSq) {
      bestDistSq = distSq;
      bestTarget = target;
      bestCenter = _tmpCenter.clone();
    }
  }

  if (!bestTarget || !bestCenter) {
    return null;
  }
  return { target: bestTarget, center: bestCenter };
}

export function triggerArchangelKillShockwave(
  origin: THREE.Vector3,
  excludeId: string,
  targets: ProjectileTarget[],
  particles: ParticleSystem
): Array<{ targetId: string; result: DamageResult; center: THREE.Vector3 }> {
  particles.spawnDivineShockwave(origin);

  const radiusSq = ARCHANGEL_SHOCKWAVE_RADIUS * ARCHANGEL_SHOCKWAVE_RADIUS;
  const results: Array<{
    targetId: string;
    result: DamageResult;
    center: THREE.Vector3;
  }> = [];

  for (let i = 0; i < targets.length; i++) {
    const target = targets[i];
    if (target.id === excludeId || !target.isAlive()) {
      continue;
    }
    target.getTargetCenter(_tmpCenter);
    if (origin.distanceToSquared(_tmpCenter) > radiusSq) {
      continue;
    }

    const center = _tmpCenter.clone();
    _tmpDir.subVectors(center, origin);
    if (_tmpDir.lengthSq() > 1e-6) {
      _tmpDir.normalize();
    } else {
      _tmpDir.set(0, 1, 0);
    }

    const result = target.onHit(false, center, 0, {
      mode: 'archangel_beam',
      damage: ARCHANGEL_SHOCKWAVE_DAMAGE,
      statusEffect: 'divine_burn',
      direction: _tmpDir.clone(),
    });
    results.push({ targetId: target.id, result, center });
  }

  return results;
}

export function isBrokenHaloUnlocked(): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      const val = localStorage.getItem(BROKEN_HALO_STORAGE_KEY);
      const legacyVal = localStorage.getItem(ARCHANGEL_DEFEATED_STORAGE_KEY);
      return val === '1' || val === 'true' || legacyVal === '1' || legacyVal === 'true';
    }
  } catch {
    // Fall back to in-memory flag if localStorage is inaccessible
  }
  return memoryBrokenHaloUnlocked;
}

export function unlockBrokenHalo(onUnlock?: () => void): boolean {
  const alreadyUnlocked = isBrokenHaloUnlocked();

  let persisted = false;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BROKEN_HALO_STORAGE_KEY, '1');
      localStorage.setItem(ARCHANGEL_DEFEATED_STORAGE_KEY, '1');
      persisted = true;
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }

  if (alreadyUnlocked) {
    return false;
  }

  if (!persisted) {
    memoryBrokenHaloUnlocked = true;
  }

  onUnlock?.();
  return true;
}
