import * as THREE from 'three';
import { audioSynth } from '../../engine/audio/AudioSynth.js';
import { GameConfig } from '../config/GameConfig.js';
import { BotSteering, resolveColliderSet } from '../ai/BotSteering.js';
import type { ColliderSet } from '../types/WorldTypes.js';
import type {
  BotRole,
  CorkMode,
  DamageResult,
  HitMeta,
  ProjectileTarget,
  RunnerTactic,
} from '../types/CombatTypes.js';

export type ThermalHighlightState = 'none' | 'infrared' | 'locked';
export type BotHitMeta = HitMeta & { pierceArmor?: boolean };

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

export interface BotUpdateExtras {
  requestAttackToken?: (botId: string) => boolean;
  releaseAttackToken?: (botId: string) => void;
  playerElevatedCampTimer?: number;
  isClassicMode?: boolean;
  playerVelocity?: THREE.Vector3;
  onEnforcerSlam?: (origin: THREE.Vector3, isBoss: boolean) => void;
}

export interface BotSpawnOptions {
  role?: BotRole;
  isBoss?: boolean;
  id?: string;
  perchBounds?: THREE.Box3;
  isPassive?: boolean;
}

interface SharedBotAssets {
  bodyGeo: THREE.SphereGeometry;
  breastGeo: THREE.SphereGeometry;
  neckGeo: THREE.CylinderGeometry;
  neckHighlightGeo: THREE.TorusGeometry;
  headGeo: THREE.SphereGeometry;
  eyeGeo: THREE.SphereGeometry;
  pupilGeo: THREE.SphereGeometry;
  beakGeo: THREE.ConeGeometry;
  wingGeo: THREE.BoxGeometry;
  tailGeo: THREE.BoxGeometry;
  shoeUpperGeo: THREE.BoxGeometry;
  shoeSoleGeo: THREE.BoxGeometry;
  shoeToeGeo: THREE.BoxGeometry;
  armorPlumeGeo: THREE.ConeGeometry;
  armorTrimGeo: THREE.BoxGeometry;
  helmetBucketGeo: THREE.CylinderGeometry;
  helmetRimGeo: THREE.CylinderGeometry;
  helmetBandGeo: THREE.CylinderGeometry;
  helmetCrestGeo: THREE.BoxGeometry;
  pauldronGeo: THREE.SphereGeometry;
  pauldronRimGeo: THREE.CylinderGeometry;
  runnerCapCrownGeo: THREE.CylinderGeometry;
  runnerCapVisorGeo: THREE.BoxGeometry;
  runnerVestGeo: THREE.CylinderGeometry;
  runnerVestStripeGeo: THREE.CylinderGeometry;
  lobberToqueBandGeo: THREE.CylinderGeometry;
  lobberToqueCrownGeo: THREE.SphereGeometry;
  lobberApronBibGeo: THREE.BoxGeometry;
  lobberApronSkirtGeo: THREE.BoxGeometry;
  lobberApronTieGeo: THREE.CylinderGeometry;
  sniperBeretCrownGeo: THREE.CylinderGeometry;
  sniperBeretBandGeo: THREE.CylinderGeometry;
  sniperScopeHousingGeo: THREE.CylinderGeometry;
  sniperScopeGlintGeo: THREE.OctahedronGeometry;
  scarfNeckGeo: THREE.TorusGeometry;
  scarfTailGeo: THREE.BoxGeometry;
  popgunBarrelGeo: THREE.CylinderGeometry;
  popgunGripGeo: THREE.CylinderGeometry;
  popgunRingGeo: THREE.CylinderGeometry;
  popgunCorkGeo: THREE.CylinderGeometry;
  muzzleGlowGeo: THREE.TorusGeometry;
  toothpickShaftGeo: THREE.ConeGeometry;
  toothpickBandGeo: THREE.CylinderGeometry;
  oliveGeo: THREE.SphereGeometry;
  bottleLabelGeo: THREE.CylinderGeometry;
  sniperBarrelGeo: THREE.CylinderGeometry;
  sniperVisorGeo: THREE.BoxGeometry;
  sniperLaserGeo: THREE.CylinderGeometry;
  hitProxyGeo: THREE.CylinderGeometry;
  // Shared role materials
  runnerBodyMat: THREE.MeshLambertMaterial;
  runnerWingMat: THREE.MeshLambertMaterial;
  runnerHeadMat: THREE.MeshLambertMaterial;
  runnerCapCrownMat: THREE.MeshLambertMaterial;
  runnerCapVisorMat: THREE.MeshLambertMaterial;
  runnerVestMat: THREE.MeshLambertMaterial;
  runnerVestStripeMat: THREE.MeshLambertMaterial;
  runnerShoeMat: THREE.MeshLambertMaterial;
  lobberBodyMat: THREE.MeshLambertMaterial;
  lobberWingMat: THREE.MeshLambertMaterial;
  lobberBreastMat: THREE.MeshLambertMaterial;
  lobberToqueMat: THREE.MeshLambertMaterial;
  lobberApronMat: THREE.MeshLambertMaterial;
  lobberApronTieMat: THREE.MeshLambertMaterial;
  enforcerBodyMat: THREE.MeshLambertMaterial;
  enforcerWingMat: THREE.MeshLambertMaterial;
  helmetBandMat: THREE.MeshLambertMaterial;
  pauldronMat: THREE.MeshLambertMaterial;
  sniperBodyMat: THREE.MeshLambertMaterial;
  sniperWingMat: THREE.MeshLambertMaterial;
  sniperVisorMat: THREE.MeshBasicMaterial;
  sniperBeretMat: THREE.MeshLambertMaterial;
  sniperGlintMat: THREE.MeshBasicMaterial;
  scarfMat: THREE.MeshLambertMaterial;
  helmetMetalMat: THREE.MeshLambertMaterial;
  helmetCrestMat: THREE.MeshLambertMaterial;
  breastMat: THREE.MeshLambertMaterial;
  neckMat: THREE.MeshLambertMaterial;
  neckHighlightMat: THREE.MeshLambertMaterial;
  eyeMat: THREE.MeshBasicMaterial;
  pupilMat: THREE.MeshBasicMaterial;
  beakMat: THREE.MeshLambertMaterial;
  tailMat: THREE.MeshLambertMaterial;
  shoeMat: THREE.MeshLambertMaterial;
  shoeAccentMat: THREE.MeshLambertMaterial;
  armorPlumeMat: THREE.MeshLambertMaterial;
  armorTrimMat: THREE.MeshLambertMaterial;
  popgunMat: THREE.MeshLambertMaterial;
  popgunRingMat: THREE.MeshLambertMaterial;
  popgunCorkMat: THREE.MeshLambertMaterial;
  toothpickMat: THREE.MeshLambertMaterial;
  toothpickBandMat: THREE.MeshLambertMaterial;
  oliveMat: THREE.MeshLambertMaterial;
  bottleLabelMat: THREE.MeshLambertMaterial;
  hitProxyMat: THREE.MeshBasicMaterial;
  // Shared Prada Infrared & Railgun Lock thermal materials
  thermalBodyMat: THREE.MeshLambertMaterial;
  thermalWingMat: THREE.MeshLambertMaterial;
  thermalAccentMat: THREE.MeshLambertMaterial;
  thermalRimMat: THREE.MeshBasicMaterial;
  lockedBodyMat: THREE.MeshLambertMaterial;
  lockedWingMat: THREE.MeshLambertMaterial;
  lockedAccentMat: THREE.MeshLambertMaterial;
  lockedRimMat: THREE.MeshBasicMaterial;
  carbonatedRimMat: THREE.MeshBasicMaterial;
}

let sharedAssets: SharedBotAssets | null = null;

function getSharedAssets(): SharedBotAssets {
  if (sharedAssets !== null) {
    return sharedAssets;
  }

  const bodyGeo = new THREE.SphereGeometry(0.36, 8, 7);
  bodyGeo.scale(1.0, 1.24, 1.38);

  const breastGeo = new THREE.SphereGeometry(0.24, 7, 6);
  breastGeo.scale(0.95, 1.15, 0.72);

  const neckGeo = new THREE.CylinderGeometry(0.21, 0.26, 0.22, 8);
  const neckHighlightGeo = new THREE.TorusGeometry(0.225, 0.028, 6, 12);
  neckHighlightGeo.rotateX(Math.PI / 2);

  const headGeo = new THREE.SphereGeometry(0.21, 7, 7);
  const eyeGeo = new THREE.SphereGeometry(0.052, 6, 6);
  const pupilGeo = new THREE.SphereGeometry(0.028, 5, 5);

  const beakGeo = new THREE.ConeGeometry(0.068, 0.20, 5);
  beakGeo.rotateX(Math.PI / 2);

  const wingGeo = new THREE.BoxGeometry(0.10, 0.34, 0.50);
  const tailGeo = new THREE.BoxGeometry(0.28, 0.06, 0.36);

  const shoeUpperGeo = new THREE.BoxGeometry(0.15, 0.14, 0.27);
  const shoeSoleGeo = new THREE.BoxGeometry(0.16, 0.045, 0.29);
  const shoeToeGeo = new THREE.BoxGeometry(0.152, 0.055, 0.08);

  const armorPlumeGeo = new THREE.ConeGeometry(0.085, 0.28, 5);
  const armorTrimGeo = new THREE.BoxGeometry(0.11, 0.04, 0.14);

  const helmetBucketGeo = new THREE.CylinderGeometry(0.24, 0.26, 0.24, 10);
  const helmetRimGeo = new THREE.CylinderGeometry(0.29, 0.29, 0.045, 10);
  const helmetBandGeo = new THREE.CylinderGeometry(0.256, 0.268, 0.075, 10);
  const helmetCrestGeo = new THREE.BoxGeometry(0.48, 0.20, 0.095);

  const pauldronGeo = new THREE.SphereGeometry(0.20, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.62);
  pauldronGeo.scale(1.12, 0.85, 1.25);
  const pauldronRimGeo = new THREE.CylinderGeometry(0.21, 0.215, 0.045, 8);
  pauldronRimGeo.scale(1.12, 1.0, 1.25);

  const runnerCapCrownGeo = new THREE.CylinderGeometry(0.20, 0.22, 0.11, 10);
  const runnerCapVisorGeo = new THREE.BoxGeometry(0.28, 0.032, 0.20);
  const runnerVestGeo = new THREE.CylinderGeometry(0.382, 0.382, 0.22, 10);
  runnerVestGeo.scale(1.0, 1.0, 1.32);
  const runnerVestStripeGeo = new THREE.CylinderGeometry(0.388, 0.388, 0.065, 10);
  runnerVestStripeGeo.scale(1.0, 1.0, 1.32);

  const lobberToqueBandGeo = new THREE.CylinderGeometry(0.215, 0.21, 0.13, 10);
  const lobberToqueCrownGeo = new THREE.SphereGeometry(0.26, 9, 7);
  lobberToqueCrownGeo.scale(1.0, 0.92, 1.0);
  const lobberApronBibGeo = new THREE.BoxGeometry(0.26, 0.20, 0.07);
  const lobberApronSkirtGeo = new THREE.BoxGeometry(0.42, 0.36, 0.10);
  const lobberApronTieGeo = new THREE.CylinderGeometry(0.375, 0.375, 0.045, 10);
  lobberApronTieGeo.scale(1.0, 1.0, 1.30);

  const sniperBeretCrownGeo = new THREE.CylinderGeometry(0.24, 0.19, 0.09, 10);
  const sniperBeretBandGeo = new THREE.CylinderGeometry(0.195, 0.195, 0.04, 10);
  const sniperScopeHousingGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.14, 8);
  sniperScopeHousingGeo.rotateX(Math.PI / 2);
  const sniperScopeGlintGeo = new THREE.OctahedronGeometry(0.068, 0);

  const scarfNeckGeo = new THREE.TorusGeometry(0.23, 0.065, 6, 12);
  scarfNeckGeo.rotateX(Math.PI / 2);
  const scarfTailGeo = new THREE.BoxGeometry(0.11, 0.05, 0.32);

  const popgunBarrelGeo = new THREE.CylinderGeometry(0.032, 0.036, 0.14, 8);
  popgunBarrelGeo.rotateX(Math.PI / 2);
  const popgunGripGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.24, 8);
  popgunGripGeo.rotateX(Math.PI / 2);
  const bottleLabelGeo = new THREE.CylinderGeometry(0.071, 0.071, 0.12, 8);
  bottleLabelGeo.rotateX(Math.PI / 2);
  const popgunRingGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.05, 8);
  popgunRingGeo.rotateX(Math.PI / 2);
  const popgunCorkGeo = new THREE.CylinderGeometry(0.028, 0.024, 0.075, 7);
  popgunCorkGeo.rotateX(Math.PI / 2);
  const muzzleGlowGeo = new THREE.TorusGeometry(0.065, 0.018, 6, 12);

  const toothpickShaftGeo = new THREE.ConeGeometry(0.032, 0.62, 6);
  toothpickShaftGeo.rotateX(Math.PI / 2);
  const toothpickBandGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.06, 6);
  toothpickBandGeo.rotateX(Math.PI / 2);
  const oliveGeo = new THREE.SphereGeometry(0.052, 7, 6);
  oliveGeo.scale(1.0, 1.0, 1.28);
  const sniperBarrelGeo = new THREE.CylinderGeometry(0.024, 0.030, 0.42, 8);
  sniperBarrelGeo.rotateX(Math.PI / 2);
  const sniperVisorGeo = new THREE.BoxGeometry(0.32, 0.08, 0.14);
  const sniperLaserGeo = new THREE.CylinderGeometry(0.026, 0.026, 1.0, 6);
  sniperLaserGeo.rotateX(Math.PI / 2);
  sniperLaserGeo.translate(0, 0, 0.5);
  const hitProxyGeo = new THREE.CylinderGeometry(
    GameConfig.combat.botRadius,
    GameConfig.combat.botRadius,
    1.22,
    8
  );

  sharedAssets = {
    bodyGeo,
    breastGeo,
    neckGeo,
    neckHighlightGeo,
    headGeo,
    eyeGeo,
    pupilGeo,
    beakGeo,
    wingGeo,
    tailGeo,
    shoeUpperGeo,
    shoeSoleGeo,
    shoeToeGeo,
    armorPlumeGeo,
    armorTrimGeo,
    helmetBucketGeo,
    helmetRimGeo,
    helmetBandGeo,
    helmetCrestGeo,
    pauldronGeo,
    pauldronRimGeo,
    runnerCapCrownGeo,
    runnerCapVisorGeo,
    runnerVestGeo,
    runnerVestStripeGeo,
    lobberToqueBandGeo,
    lobberToqueCrownGeo,
    lobberApronBibGeo,
    lobberApronSkirtGeo,
    lobberApronTieGeo,
    sniperBeretCrownGeo,
    sniperBeretBandGeo,
    sniperScopeHousingGeo,
    sniperScopeGlintGeo,
    scarfNeckGeo,
    scarfTailGeo,
    popgunBarrelGeo,
    popgunGripGeo,
    popgunRingGeo,
    popgunCorkGeo,
    muzzleGlowGeo,
    toothpickShaftGeo,
    toothpickBandGeo,
    oliveGeo,
    bottleLabelGeo,
    sniperBarrelGeo,
    sniperVisorGeo,
    sniperLaserGeo,
    hitProxyGeo,
    runnerBodyMat: new THREE.MeshLambertMaterial({ color: 0x2d3436 }),
    runnerWingMat: new THREE.MeshLambertMaterial({ color: 0x1e272e }),
    runnerHeadMat: new THREE.MeshLambertMaterial({ color: 0x485460 }),
    runnerCapCrownMat: new THREE.MeshLambertMaterial({
      color: 0xffb703,
      emissive: 0x7c4d00,
      emissiveIntensity: 0.24,
    }),
    runnerCapVisorMat: new THREE.MeshLambertMaterial({
      color: 0xf97316,
      emissive: 0x6b2800,
      emissiveIntensity: 0.22,
    }),
    runnerVestMat: new THREE.MeshLambertMaterial({
      color: 0xffb703,
      emissive: 0x7c4d00,
      emissiveIntensity: 0.24,
    }),
    runnerVestStripeMat: new THREE.MeshLambertMaterial({
      color: 0xf97316,
      emissive: 0x7c2d12,
      emissiveIntensity: 0.25,
    }),
    runnerShoeMat: new THREE.MeshLambertMaterial({
      color: 0xf97316,
      emissive: 0x7c2d12,
      emissiveIntensity: 0.22,
    }),
    lobberBodyMat: new THREE.MeshLambertMaterial({ color: 0xf8fafc }),
    lobberWingMat: new THREE.MeshLambertMaterial({ color: 0xe2e8f0 }),
    lobberBreastMat: new THREE.MeshLambertMaterial({ color: 0xffffff }),
    lobberToqueMat: new THREE.MeshLambertMaterial({
      color: 0xf8fafc,
      emissive: 0x334155,
      emissiveIntensity: 0.2,
    }),
    lobberApronMat: new THREE.MeshLambertMaterial({
      color: 0xf8fafc,
      emissive: 0x475569,
      emissiveIntensity: 0.2,
    }),
    lobberApronTieMat: new THREE.MeshLambertMaterial({
      color: 0x34d399,
      emissive: 0x065f46,
      emissiveIntensity: 0.3,
    }),
    enforcerBodyMat: new THREE.MeshLambertMaterial({ color: 0x1a1d24 }),
    enforcerWingMat: new THREE.MeshLambertMaterial({ color: 0x111318 }),
    helmetBandMat: new THREE.MeshLambertMaterial({
      color: 0xd97706,
      emissive: 0x78350f,
      emissiveIntensity: 0.35,
    }),
    pauldronMat: new THREE.MeshLambertMaterial({
      color: 0xf59e0b,
      emissive: 0x78350f,
      emissiveIntensity: 0.38,
    }),
    sniperBodyMat: new THREE.MeshLambertMaterial({ color: GameConfig.colors.sniperBody }),
    sniperWingMat: new THREE.MeshLambertMaterial({ color: GameConfig.colors.sniperWing }),
    sniperVisorMat: new THREE.MeshBasicMaterial({ color: GameConfig.colors.sniperLaser }),
    sniperBeretMat: new THREE.MeshLambertMaterial({
      color: 0x2563eb,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.35,
    }),
    sniperGlintMat: new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      toneMapped: false,
    }),
    scarfMat: new THREE.MeshLambertMaterial({ color: 0xfacc15 }),
    helmetMetalMat: new THREE.MeshLambertMaterial({
      color: 0xcbd5e1,
      emissive: 0x334155,
      emissiveIntensity: 0.25,
    }),
    helmetCrestMat: new THREE.MeshLambertMaterial({
      color: 0xfbbf24,
      emissive: 0x92400e,
      emissiveIntensity: 0.42,
    }),
    breastMat: new THREE.MeshLambertMaterial({ color: 0x94a3b8 }),
    neckMat: new THREE.MeshLambertMaterial({ color: 0x7e22ce }),
    neckHighlightMat: new THREE.MeshLambertMaterial({ color: 0x14b8a6 }),
    eyeMat: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    pupilMat: new THREE.MeshBasicMaterial({ color: 0x111111 }),
    beakMat: new THREE.MeshLambertMaterial({ color: 0xe67e22 }),
    tailMat: new THREE.MeshLambertMaterial({ color: 0x1e272e }),
    shoeMat: new THREE.MeshLambertMaterial({ color: 0xe74c3c }),
    shoeAccentMat: new THREE.MeshLambertMaterial({ color: 0xf5f6fa }),
    armorPlumeMat: new THREE.MeshLambertMaterial({ color: 0xf5f6fa }),
    armorTrimMat: new THREE.MeshLambertMaterial({ color: GameConfig.colors.corkTrail }),
    popgunMat: new THREE.MeshLambertMaterial({
      color: 0x1e5631,
      emissive: 0x10b981,
      emissiveIntensity: 0.35,
    }),
    popgunRingMat: new THREE.MeshLambertMaterial({ color: 0xf1c40f }),
    popgunCorkMat: new THREE.MeshLambertMaterial({ color: GameConfig.colors.cork }),
    toothpickMat: new THREE.MeshLambertMaterial({ color: GameConfig.colors.toothpick }),
    toothpickBandMat: new THREE.MeshLambertMaterial({ color: 0xe74c3c }),
    oliveMat: new THREE.MeshLambertMaterial({ color: 0x6b8e23 }),
    bottleLabelMat: new THREE.MeshLambertMaterial({ color: 0xf7ebd2 }),
    hitProxyMat: new THREE.MeshBasicMaterial({ visible: false }),
    thermalBodyMat: new THREE.MeshLambertMaterial({
      color: 0xff4d2e,
      emissive: 0xff2400,
      emissiveIntensity: 1.05,
    }),
    thermalWingMat: new THREE.MeshLambertMaterial({
      color: 0xff7a1a,
      emissive: 0xd93800,
      emissiveIntensity: 0.9,
    }),
    thermalAccentMat: new THREE.MeshLambertMaterial({
      color: 0xffbe2e,
      emissive: 0xf97316,
      emissiveIntensity: 0.85,
    }),
    thermalRimMat: new THREE.MeshBasicMaterial({
      color: 0xffae34,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    }),
    lockedBodyMat: new THREE.MeshLambertMaterial({
      color: 0xffd32a,
      emissive: 0xff5500,
      emissiveIntensity: 1.45,
    }),
    lockedWingMat: new THREE.MeshLambertMaterial({
      color: 0xff3b1f,
      emissive: 0xff2200,
      emissiveIntensity: 1.35,
    }),
    lockedAccentMat: new THREE.MeshLambertMaterial({
      color: 0xfff066,
      emissive: 0xffb703,
      emissiveIntensity: 1.35,
    }),
    lockedRimMat: new THREE.MeshBasicMaterial({
      color: 0xfff066,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
    }),
    carbonatedRimMat: new THREE.MeshBasicMaterial({
      color: 0xbef264,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
  };

  return sharedAssets;
}

// Module-level zero-allocation scratch objects
const _losRaycaster = new THREE.Raycaster();
const _losHits: THREE.Intersection[] = [];
const _losOrigin = new THREE.Vector3();
const _losTarget = new THREE.Vector3();
const _losDir = new THREE.Vector3();
const _desiredMuzzle = new THREE.Vector3();
const _muzzleDir = new THREE.Vector3();
const _safeMuzzle = new THREE.Vector3();
const _shootDir = new THREE.Vector3();
const _fanDir = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _botForwardXZ = new THREE.Vector3();

const RUNNER_TACTIC_CYCLE: readonly RunnerTactic[] = [
  'chaser', 'interceptor', 'pincer',
  'chaser', 'interceptor', 'pincer',
  'chaser', 'interceptor', 'pincer',
  'chaser', 'interceptor', 'pincer',
  'chaser', 'interceptor', 'pincer',
  'chaser', 'interceptor', 'pincer',
  'chaser', 'interceptor',
];

function isFloorObject(obj: THREE.Object3D): boolean {
  let curr: THREE.Object3D | null = obj;
  while (curr !== null) {
    if (curr.userData?.isFloor === true) {
      return true;
    }
    curr = curr.parent;
  }
  return false;
}

export class Bot {
  private static nextId: number = 1;

  public readonly id: string;
  public readonly role: BotRole;
  public readonly isBoss: boolean;
  public readonly isPassive: boolean;
  public mesh: THREE.Group;
  public isDead: boolean = false;
  public feathers: number;
  public position: THREE.Vector3;
  public isRushing: boolean = false;
  private _isCarbonated: boolean = false;
  private decoyTarget: THREE.Vector3 | null = null;

  private velocity: THREE.Vector3 = new THREE.Vector3();
  private verticalVel: number = 0;
  private scene: THREE.Scene;
  private legacyOnShoot: ((pos: THREE.Vector3, dir: THREE.Vector3) => void) | undefined;
  private steering: BotSteering;
  private initialSpawnResolved: boolean = false;
  private readonly flankRole: number;
  private readonly runnerTactic: RunnerTactic;
  private readonly runnerMoveSpeed: number;
  private readonly interceptLeadDist: number;
  private readonly pincerSign: number;
  private readonly pincerAngleRad: number;
  private readonly perchBounds: THREE.Box3 | null;

  // Wing-Pounce state (Runners)
  private isPouncingWindup: boolean = false;
  private pounceWindupTimer: number = 0;
  private isPouncingAirborne: boolean = false;
  private pounceCooldownTimer: number = 0;
  private pounceVelX: number = 0;
  private pounceVelZ: number = 0;
  private readonly pounceTarget: THREE.Vector3 = new THREE.Vector3();

  // Enforcer Ground Fizz-Wave Slam state
  private isSlamWindingUp: boolean = false;
  private slamWindupTimer: number = 0;
  private slamCooldownTimer: number = 1.6 + Math.random() * 1.2;

  // Sniper Gull Laser state
  private sniperAimLocked: boolean = false;
  private sniperLaserMesh: THREE.Mesh | null = null;
  private sniperLaserMat: THREE.MeshBasicMaterial | null = null;

  // Combat & Telegraph state
  private hasCork: boolean = true;
  private hasHelmet: boolean = false;
  private rushTimer: number = 0;
  private shootCooldown: number;
  private reloadTimer: number = 0;
  private meleeCooldownTimer: number = 0;
  private meleeWindupTimer: number = 0;
  private isMeleeWindingUp: boolean = false;
  private isWindingUp: boolean = false;
  private windupTimer: number = 0;
  private hasAttackToken: boolean = false;
  private releaseTokenFn: ((botId: string) => void) | null = null;
  private readonly lockedAimTarget: THREE.Vector3 = new THREE.Vector3();
  private hasLineOfSight: boolean = false;
  private losCheckTimer: number = 0;

  // Animation state
  private walkPhase: number = Math.random() * Math.PI * 2;
  private stabTimer: number = 0;
  private flinchTimer: number = 0;

  // Mesh hierarchy & per-instance telegraph material
  private visualRoot!: THREE.Group;
  private shoeLeftPivot!: THREE.Group;
  private shoeRightPivot!: THREE.Group;
  private wingLeftPivot!: THREE.Group;
  private wingRightPivot!: THREE.Group;
  private popgunGroup!: THREE.Group;
  private popgunCorkMesh!: THREE.Mesh;
  private toothpickGroup!: THREE.Group;
  private helmetGroup: THREE.Group | null = null;
  private armorTier1Group!: THREE.Group;
  private armorTier2Group!: THREE.Group;
  private muzzleRingMat!: THREE.MeshLambertMaterial;
  private lobberBottleMat: THREE.MeshLambertMaterial | null = null;
  private sniperGlintMesh: THREE.Mesh | null = null;
  private thermalHighlight: ThermalHighlightState = 'none';
  private readonly thermalEntries: Array<{
    mesh: THREE.Mesh;
    baseMat: THREE.Material;
    slot: 'body' | 'wing' | 'accent';
  }> = [];
  private readonly thermalRimMeshes: THREE.Mesh[] = [];

  private cachedTarget: ProjectileTarget;

  constructor(scene: THREE.Scene, spawnPos: THREE.Vector3, idOrOpts?: string | BotSpawnOptions);
  constructor(
    startPos: THREE.Vector3,
    scene: THREE.Scene,
    onBotShoot: (pos: THREE.Vector3, dir: THREE.Vector3) => void,
    id?: string
  );
  constructor(
    sceneOrStartPos: THREE.Scene | THREE.Vector3,
    spawnPosOrScene: THREE.Vector3 | THREE.Scene,
    idOrOnBotShoot?: string | ((pos: THREE.Vector3, dir: THREE.Vector3) => void) | BotSpawnOptions,
    maybeId?: string
  ) {
    if (sceneOrStartPos instanceof THREE.Vector3) {
      this.position = sceneOrStartPos.clone();
      this.scene = spawnPosOrScene as THREE.Scene;
      this.legacyOnShoot = typeof idOrOnBotShoot === 'function' ? idOrOnBotShoot : undefined;
      this.id = typeof maybeId === 'string' ? maybeId : `bot_${Bot.nextId++}`;
      this.role = 'lobber';
      this.isBoss = false;
      this.isPassive = false;
      this.perchBounds = null;
    } else {
      this.scene = sceneOrStartPos;
      this.position = (spawnPosOrScene as THREE.Vector3).clone();
      this.legacyOnShoot = undefined;
      if (typeof idOrOnBotShoot === 'object' && idOrOnBotShoot !== null) {
        this.role = idOrOnBotShoot.role ?? 'runner';
        this.isBoss = Boolean(idOrOnBotShoot.isBoss);
        this.isPassive = Boolean(idOrOnBotShoot.isPassive);
        this.id = idOrOnBotShoot.id ?? `bot_${Bot.nextId++}`;
        this.perchBounds = idOrOnBotShoot.perchBounds ? idOrOnBotShoot.perchBounds.clone() : null;
      } else {
        this.role = 'runner';
        this.isBoss = false;
        this.isPassive = false;
        this.id = typeof idOrOnBotShoot === 'string' ? idOrOnBotShoot : `bot_${Bot.nextId++}`;
        this.perchBounds = null;
      }
    }

    if (this.isPassive) {
      this.feathers = 1;
      this.hasHelmet = false;
      this.hasCork = false;
      this.isRushing = false;
    } else if (this.role === 'enforcer') {
      this.feathers = this.isBoss ? 3 : 2;
      this.hasHelmet = true;
      this.hasCork = false;
      this.isRushing = true;
    } else if (this.role === 'runner') {
      this.feathers = 1;
      this.hasCork = false;
      this.isRushing = true;
    } else {
      this.feathers = 1;
      this.hasCork = true;
      this.isRushing = false;
    }

    const seq = Bot.nextId;
    this.runnerTactic = RUNNER_TACTIC_CYCLE[seq % RUNNER_TACTIC_CYCLE.length];
    this.runnerMoveSpeed =
      GameConfig.bots.runnerSpeedMin +
      Math.random() * (GameConfig.bots.runnerSpeedMax - GameConfig.bots.runnerSpeedMin);
    this.interceptLeadDist = 4.0 + Math.random() * 2.0;
    this.pincerSign = seq % 2 === 0 ? 1 : -1;
    this.pincerAngleRad = THREE.MathUtils.degToRad(35 + Math.random() * 15);

    this.shootCooldown =
      this.role === 'sniper' ? 1.2 + Math.random() * 0.9 : 1.1 + Math.random() * 1.1;
    this.flankRole = Bot.nextId + Math.floor(Math.random() * 4);
    this.steering = new BotSteering(Math.random());

    this.mesh = this.buildPigeonMesh();
    this.mesh.position.copy(this.position);
    if (this.role === 'enforcer') {
      const s = this.isBoss ? 1.55 : 1.26;
      this.mesh.scale.setScalar(s);
    }
    this.updateArmorVisuals();
    this.updateWeaponVisuals();
    this.scene.add(this.mesh);

    this.cachedTarget = {
      id: this.id,
      role: this.role,
      mesh: this.mesh,
      getTargetCenter: (out: THREE.Vector3): THREE.Vector3 => {
        const yOff = this.role === 'enforcer' ? 0.9 : 0.75;
        return out.set(this.position.x, this.position.y + yOff, this.position.z);
      },
      isAlive: (): boolean => !this.isDead,
      onHit: (
        isRicochet: boolean,
        _hitPoint: THREE.Vector3,
        _bounceCount: number,
        meta?: BotHitMeta
      ): DamageResult => {
        const damage = isRicochet
          ? GameConfig.combat.ricochetDamage
          : GameConfig.combat.directDamage;
        return this.applyDamage(damage, isRicochet, meta);
      },
    };
  }

  private buildPigeonMesh(): THREE.Group {
    const assets = getSharedAssets();
    const root = new THREE.Group();
    root.name = this.id;

    this.visualRoot = new THREE.Group();
    root.add(this.visualRoot);

    const hitProxy = new THREE.Mesh(assets.hitProxyGeo, assets.hitProxyMat);
    hitProxy.name = 'bot_hitbox';
    hitProxy.position.set(0, 0.62, 0);
    hitProxy.castShadow = false;
    hitProxy.receiveShadow = false;
    root.add(hitProxy);

    const bodyMat =
      this.role === 'lobber'
        ? assets.lobberBodyMat
        : this.role === 'enforcer'
          ? assets.enforcerBodyMat
          : this.role === 'sniper'
            ? assets.sniperBodyMat
            : assets.runnerBodyMat;
    const wingMat =
      this.role === 'lobber'
        ? assets.lobberWingMat
        : this.role === 'enforcer'
          ? assets.enforcerWingMat
          : this.role === 'sniper'
            ? assets.sniperWingMat
            : assets.runnerWingMat;
    const headMat =
      this.role === 'lobber'
        ? assets.lobberBodyMat
        : this.role === 'enforcer'
          ? assets.enforcerBodyMat
          : this.role === 'sniper'
            ? assets.sniperBodyMat
            : assets.runnerHeadMat;

    // 1. Torso + Breast patch
    const body = new THREE.Mesh(assets.bodyGeo, bodyMat);
    body.position.set(0, 0.48, 0);
    body.castShadow = true;
    this.registerThermalMesh(body, bodyMat, 'body');
    const bodyRim = new THREE.Mesh(assets.bodyGeo, assets.thermalRimMat);
    bodyRim.scale.setScalar(1.08);
    bodyRim.visible = false;
    bodyRim.castShadow = false;
    bodyRim.receiveShadow = false;
    bodyRim.raycast = NOOP_RAYCAST;
    body.add(bodyRim);
    this.thermalRimMeshes.push(bodyRim);
    this.visualRoot.add(body);

    const breastMat = this.role === 'lobber' ? assets.lobberBreastMat : assets.breastMat;
    const breast = new THREE.Mesh(assets.breastGeo, breastMat);
    breast.position.set(0, 0.49, 0.24);
    this.registerThermalMesh(breast, breastMat, 'accent');
    this.visualRoot.add(breast);

    // 2. Neck collar & high-contrast role silhouette attire
    if (this.role === 'lobber') {
      const scarf = new THREE.Mesh(assets.scarfNeckGeo, assets.scarfMat);
      scarf.position.set(0, 0.77, 0.21);
      this.registerThermalMesh(scarf, assets.scarfMat, 'accent');
      this.visualRoot.add(scarf);
      const scarfTail = new THREE.Mesh(assets.scarfTailGeo, assets.scarfMat);
      scarfTail.position.set(-0.14, 0.69, -0.02);
      scarfTail.rotation.set(-0.35, -0.25, 0.15);
      this.registerThermalMesh(scarfTail, assets.scarfMat, 'accent');
      this.visualRoot.add(scarfTail);

      // Clean white baker front apron + emerald waist tie
      const apronBib = new THREE.Mesh(assets.lobberApronBibGeo, assets.lobberApronMat);
      apronBib.position.set(0, 0.63, 0.37);
      apronBib.castShadow = true;
      this.registerThermalMesh(apronBib, assets.lobberApronMat, 'accent');
      this.visualRoot.add(apronBib);

      const apronSkirt = new THREE.Mesh(assets.lobberApronSkirtGeo, assets.lobberApronMat);
      apronSkirt.position.set(0, 0.38, 0.40);
      apronSkirt.castShadow = true;
      this.registerThermalMesh(apronSkirt, assets.lobberApronMat, 'accent');
      this.visualRoot.add(apronSkirt);

      const apronTie = new THREE.Mesh(assets.lobberApronTieGeo, assets.lobberApronTieMat);
      apronTie.position.set(0, 0.52, 0);
      this.registerThermalMesh(apronTie, assets.lobberApronTieMat, 'wing');
      this.visualRoot.add(apronTie);
    } else {
      const neck = new THREE.Mesh(assets.neckGeo, assets.neckMat);
      neck.position.set(0, 0.74, 0.19);
      this.registerThermalMesh(neck, assets.neckMat, 'accent');
      this.visualRoot.add(neck);
      const neckSheen = new THREE.Mesh(assets.neckHighlightGeo, assets.neckHighlightMat);
      neckSheen.position.set(0, 0.77, 0.20);
      this.registerThermalMesh(neckSheen, assets.neckHighlightMat, 'accent');
      this.visualRoot.add(neckSheen);
    }

    // Runner high-contrast safety-yellow & coral-orange courier vest band around torso
    if (this.role === 'runner') {
      const vestBand = new THREE.Mesh(assets.runnerVestGeo, assets.runnerVestMat);
      vestBand.position.set(0, 0.49, 0);
      vestBand.castShadow = true;
      this.registerThermalMesh(vestBand, assets.runnerVestMat, 'accent');
      this.visualRoot.add(vestBand);

      const vestStripe = new THREE.Mesh(assets.runnerVestStripeGeo, assets.runnerVestStripeMat);
      vestStripe.position.set(0, 0.50, 0);
      this.registerThermalMesh(vestStripe, assets.runnerVestStripeMat, 'wing');
      this.visualRoot.add(vestStripe);
    }

    // 3. Head, eyes & beak
    const head = new THREE.Mesh(assets.headGeo, headMat);
    head.position.set(0, 0.94, 0.25);
    head.castShadow = true;
    this.registerThermalMesh(head, headMat, 'body');
    const headRim = new THREE.Mesh(assets.headGeo, assets.thermalRimMat);
    headRim.scale.setScalar(1.1);
    headRim.visible = false;
    headRim.castShadow = false;
    headRim.receiveShadow = false;
    headRim.raycast = NOOP_RAYCAST;
    head.add(headRim);
    this.thermalRimMeshes.push(headRim);
    this.visualRoot.add(head);

    const leftEye = new THREE.Mesh(assets.eyeGeo, assets.eyeMat);
    leftEye.position.set(-0.125, 0.98, 0.36);
    this.visualRoot.add(leftEye);

    const rightEye = new THREE.Mesh(assets.eyeGeo, assets.eyeMat);
    rightEye.position.set(0.125, 0.98, 0.36);
    this.visualRoot.add(rightEye);

    const leftPupil = new THREE.Mesh(assets.pupilGeo, assets.pupilMat);
    leftPupil.position.set(-0.135, 0.98, 0.398);
    this.visualRoot.add(leftPupil);

    const rightPupil = new THREE.Mesh(assets.pupilGeo, assets.pupilMat);
    rightPupil.position.set(0.135, 0.98, 0.398);
    this.visualRoot.add(rightPupil);

    const beak = new THREE.Mesh(assets.beakGeo, assets.beakMat);
    beak.position.set(0, 0.91, 0.47);
    this.visualRoot.add(beak);

    // Runner street courier cap (bright sunburst-yellow crown + coral-orange visor)
    if (this.role === 'runner') {
      const capCrown = new THREE.Mesh(assets.runnerCapCrownGeo, assets.runnerCapCrownMat);
      capCrown.position.set(0, 1.12, 0.25);
      capCrown.castShadow = true;
      this.registerThermalMesh(capCrown, assets.runnerCapCrownMat, 'accent');
      this.visualRoot.add(capCrown);

      const capVisor = new THREE.Mesh(assets.runnerCapVisorGeo, assets.runnerCapVisorMat);
      capVisor.position.set(0, 1.08, 0.44);
      capVisor.rotation.x = 0.1;
      capVisor.castShadow = true;
      this.registerThermalMesh(capVisor, assets.runnerCapVisorMat, 'accent');
      this.visualRoot.add(capVisor);
    }

    // Lobber tall crisp white baker toque (chef hat)
    if (this.role === 'lobber') {
      const toqueBand = new THREE.Mesh(assets.lobberToqueBandGeo, assets.lobberToqueMat);
      toqueBand.position.set(0, 1.14, 0.25);
      toqueBand.castShadow = true;
      this.registerThermalMesh(toqueBand, assets.lobberToqueMat, 'accent');
      this.visualRoot.add(toqueBand);

      const toqueCrown = new THREE.Mesh(assets.lobberToqueCrownGeo, assets.lobberToqueMat);
      toqueCrown.position.set(0, 1.32, 0.25);
      toqueCrown.castShadow = true;
      this.registerThermalMesh(toqueCrown, assets.lobberToqueMat, 'body');
      this.visualRoot.add(toqueCrown);
    }

    if (this.role === 'sniper') {
      const visor = new THREE.Mesh(assets.sniperVisorGeo, assets.sniperVisorMat);
      visor.position.set(0, 0.98, 0.36);
      this.registerThermalMesh(visor, assets.sniperVisorMat, 'accent');
      this.visualRoot.add(visor);

      // Vivid cobalt-royal sniper beret
      const beretBand = new THREE.Mesh(assets.sniperBeretBandGeo, assets.sniperBeretMat);
      beretBand.position.set(0, 1.10, 0.25);
      this.registerThermalMesh(beretBand, assets.sniperBeretMat, 'accent');
      this.visualRoot.add(beretBand);

      const beretCrown = new THREE.Mesh(assets.sniperBeretCrownGeo, assets.sniperBeretMat);
      beretCrown.position.set(0.04, 1.15, 0.24);
      beretCrown.rotation.set(-0.08, 0, -0.22);
      beretCrown.castShadow = true;
      this.registerThermalMesh(beretCrown, assets.sniperBeretMat, 'accent');
      this.visualRoot.add(beretCrown);

      // Eye-level scope housing + bright glowing cyan/white scope lens glint
      const scopeHousing = new THREE.Mesh(assets.sniperScopeHousingGeo, assets.sniperWingMat);
      scopeHousing.position.set(0.12, 0.98, 0.41);
      this.registerThermalMesh(scopeHousing, assets.sniperWingMat, 'wing');
      this.visualRoot.add(scopeHousing);

      this.sniperGlintMesh = new THREE.Mesh(assets.sniperScopeGlintGeo, assets.sniperGlintMat);
      this.sniperGlintMesh.position.set(0.12, 0.98, 0.49);
      this.registerThermalMesh(this.sniperGlintMesh, assets.sniperGlintMat, 'accent');
      this.visualRoot.add(this.sniperGlintMesh);

      this.sniperLaserMat = new THREE.MeshBasicMaterial({
        color: GameConfig.colors.sniperLaser,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        toneMapped: false,
      });
      this.sniperLaserMesh = new THREE.Mesh(assets.sniperLaserGeo, this.sniperLaserMat);
      this.sniperLaserMesh.visible = false;
      this.sniperLaserMesh.frustumCulled = false;
      this.sniperLaserMesh.castShadow = false;
      this.sniperLaserMesh.receiveShadow = false;
      this.sniperLaserMesh.raycast = () => {};
      this.scene.add(this.sniperLaserMesh);
    }

    // Enforcer Shiny Tin-Can / Transverse Roman Centurion Helmet & Broad Brass Pauldrons
    if (this.role === 'enforcer') {
      this.helmetGroup = new THREE.Group();
      this.helmetGroup.position.set(0, 1.07, 0.25);
      const bucket = new THREE.Mesh(assets.helmetBucketGeo, assets.helmetMetalMat);
      bucket.castShadow = true;
      this.registerThermalMesh(bucket, assets.helmetMetalMat, 'accent');
      const rim = new THREE.Mesh(assets.helmetRimGeo, assets.helmetMetalMat);
      rim.position.y = -0.10;
      this.registerThermalMesh(rim, assets.helmetMetalMat, 'accent');
      const band = new THREE.Mesh(assets.helmetBandGeo, assets.helmetBandMat);
      band.position.y = -0.02;
      this.registerThermalMesh(band, assets.helmetBandMat, 'accent');
      const crest = new THREE.Mesh(assets.helmetCrestGeo, assets.helmetCrestMat);
      crest.position.set(0, 0.19, 0);
      crest.castShadow = true;
      this.registerThermalMesh(crest, assets.helmetCrestMat, 'wing');
      this.helmetGroup.add(bucket, rim, band, crest);
      this.visualRoot.add(this.helmetGroup);

      // Broad gleaming brass shoulder pauldrons
      for (const side of [-1, 1]) {
        const pauldron = new THREE.Mesh(assets.pauldronGeo, assets.pauldronMat);
        pauldron.position.set(side * 0.39, 0.70, 0.04);
        pauldron.rotation.z = -side * 0.24;
        pauldron.castShadow = true;
        this.registerThermalMesh(pauldron, assets.pauldronMat, 'accent');
        this.visualRoot.add(pauldron);

        const pauldronRim = new THREE.Mesh(assets.pauldronRimGeo, assets.helmetBandMat);
        pauldronRim.position.set(side * 0.39, 0.67, 0.04);
        pauldronRim.rotation.z = -side * 0.24;
        this.registerThermalMesh(pauldronRim, assets.helmetBandMat, 'accent');
        this.visualRoot.add(pauldronRim);
      }
    }

    // 4. Flappable wings + tail
    this.wingLeftPivot = new THREE.Group();
    this.wingLeftPivot.position.set(-0.33, 0.56, 0.0);
    const wingLeft = new THREE.Mesh(assets.wingGeo, wingMat);
    wingLeft.position.set(-0.04, -0.04, -0.04);
    wingLeft.castShadow = true;
    this.registerThermalMesh(wingLeft, wingMat, 'wing');
    this.wingLeftPivot.add(wingLeft);
    this.visualRoot.add(this.wingLeftPivot);

    this.wingRightPivot = new THREE.Group();
    this.wingRightPivot.position.set(0.33, 0.56, 0.0);
    const wingRight = new THREE.Mesh(assets.wingGeo, wingMat);
    wingRight.position.set(0.04, -0.04, -0.04);
    wingRight.castShadow = true;
    this.registerThermalMesh(wingRight, wingMat, 'wing');
    this.wingRightPivot.add(wingRight);
    this.visualRoot.add(this.wingRightPivot);

    const tail = new THREE.Mesh(assets.tailGeo, wingMat);
    tail.position.set(0, 0.36, -0.46);
    tail.rotation.x = 0.42;
    tail.castShadow = true;
    this.registerThermalMesh(tail, wingMat, 'wing');
    this.visualRoot.add(tail);

    // 5. Iconic high-top sneakers (vivid coral-orange for Runners)
    this.shoeLeftPivot = this.createSneaker(assets, -0.17);
    this.shoeRightPivot = this.createSneaker(assets, 0.17);
    this.visualRoot.add(this.shoeLeftPivot);
    this.visualRoot.add(this.shoeRightPivot);

    // 6. Armor shoulder plumes
    this.armorTier1Group = this.createArmorPlume(assets, -0.25, 0.78, 0.14, 0.38);
    this.armorTier2Group = this.createArmorPlume(assets, 0.25, 0.78, 0.14, -0.38);
    this.visualRoot.add(this.armorTier1Group);
    this.visualRoot.add(this.armorTier2Group);

    // 7. Held Glowing Emerald Bottle (Bottle Lobber)
    this.popgunGroup = new THREE.Group();
    this.popgunGroup.position.set(0.28, 0.58, 0.24);
    if (this.role === 'lobber') {
      this.popgunGroup.scale.setScalar(1.22);
      this.lobberBottleMat = new THREE.MeshLambertMaterial({
        color: 0x34d399,
        emissive: 0x34d399,
        emissiveIntensity: 0.85,
      });
    }

    const bottleMat = this.lobberBottleMat ?? assets.popgunMat;
    const bottleBody = new THREE.Mesh(assets.popgunGripGeo, bottleMat);
    bottleBody.position.set(0, 0, 0.04);
    this.registerThermalMesh(bottleBody, bottleMat, 'accent');
    this.popgunGroup.add(bottleBody);

    const bottleLabel = new THREE.Mesh(assets.bottleLabelGeo, assets.bottleLabelMat);
    bottleLabel.position.set(0, 0, 0.04);
    this.registerThermalMesh(bottleLabel, assets.bottleLabelMat, 'accent');
    this.popgunGroup.add(bottleLabel);

    const bottleNeck = new THREE.Mesh(assets.popgunBarrelGeo, bottleMat);
    bottleNeck.position.set(0, 0, 0.21);
    this.registerThermalMesh(bottleNeck, bottleMat, 'accent');
    this.popgunGroup.add(bottleNeck);

    if (this.role === 'sniper') {
      const sniperBarrel = new THREE.Mesh(assets.sniperBarrelGeo, assets.sniperWingMat);
      sniperBarrel.position.set(0, 0.02, 0.36);
      this.popgunGroup.add(sniperBarrel);
    }

    const brassRing = new THREE.Mesh(assets.popgunRingGeo, assets.popgunRingMat);
    brassRing.position.set(0, 0, 0.25);
    this.popgunGroup.add(brassRing);

    this.popgunCorkMesh = new THREE.Mesh(assets.popgunCorkGeo, assets.popgunCorkMat);
    this.popgunCorkMesh.position.set(0, 0, 0.30);
    this.popgunGroup.add(this.popgunCorkMesh);

    this.muzzleRingMat = new THREE.MeshLambertMaterial({
      color: GameConfig.colors.enemyOrbColor,
      emissive: 0xfacc15,
      emissiveIntensity: 0,
    });
    const muzzleGlow = new THREE.Mesh(assets.muzzleGlowGeo, this.muzzleRingMat);
    muzzleGlow.position.set(0, 0, 0.29);
    this.popgunGroup.add(muzzleGlow);

    this.visualRoot.add(this.popgunGroup);

    // 8. Held Olive Toothpick (Runners / Enforcers / Rushing)
    this.toothpickGroup = new THREE.Group();
    this.toothpickGroup.position.set(0.28, 0.60, 0.30);

    const shaft = new THREE.Mesh(assets.toothpickShaftGeo, assets.toothpickMat);
    shaft.position.set(0, 0, 0.16);
    this.toothpickGroup.add(shaft);

    const olive = new THREE.Mesh(assets.oliveGeo, assets.oliveMat);
    olive.position.set(0, 0, 0.31);
    this.toothpickGroup.add(olive);

    const band = new THREE.Mesh(assets.toothpickBandGeo, assets.toothpickBandMat);
    band.position.set(0, 0, -0.08);
    this.toothpickGroup.add(band);

    this.visualRoot.add(this.toothpickGroup);

    return root;
  }

  private registerThermalMesh(
    mesh: THREE.Mesh,
    baseMat: THREE.Material,
    slot: 'body' | 'wing' | 'accent'
  ): void {
    this.thermalEntries.push({ mesh, baseMat, slot });
  }

  public get isCarbonated(): boolean {
    return this._isCarbonated;
  }

  public set isCarbonated(value: boolean) {
    const next = Boolean(value);
    if (this._isCarbonated === next) return;
    this._isCarbonated = next;
    this.syncHighlightVisuals();
  }

  public setThermalHighlight(state: ThermalHighlightState): void {
    const nextState: ThermalHighlightState = this.isDead ? 'none' : state;
    if (this.thermalHighlight === nextState) {
      return;
    }
    this.thermalHighlight = nextState;
    this.syncHighlightVisuals();
  }

  private syncHighlightVisuals(): void {
    const assets = getSharedAssets();
    const effectiveThermal: ThermalHighlightState = this.isDead ? 'none' : this.thermalHighlight;
    const showCarbonated = !this.isDead && effectiveThermal === 'none' && this._isCarbonated;
    const showRim = effectiveThermal !== 'none' || showCarbonated;
    const rimMat =
      effectiveThermal === 'locked'
        ? assets.lockedRimMat
        : effectiveThermal === 'infrared'
          ? assets.thermalRimMat
          : assets.carbonatedRimMat;

    for (let i = 0; i < this.thermalRimMeshes.length; i++) {
      const rim = this.thermalRimMeshes[i];
      rim.visible = showRim;
      if (showRim) {
        rim.material = rimMat;
      }
    }

    for (let i = 0; i < this.thermalEntries.length; i++) {
      const entry = this.thermalEntries[i];
      if (effectiveThermal === 'none') {
        entry.mesh.material = entry.baseMat;
      } else if (effectiveThermal === 'locked') {
        entry.mesh.material =
          entry.slot === 'body'
            ? assets.lockedBodyMat
            : entry.slot === 'wing'
              ? assets.lockedWingMat
              : assets.lockedAccentMat;
      } else {
        entry.mesh.material =
          entry.slot === 'body'
            ? assets.thermalBodyMat
            : entry.slot === 'wing'
              ? assets.thermalWingMat
              : assets.thermalAccentMat;
      }
    }
  }

  private createSneaker(assets: SharedBotAssets, offsetX: number): THREE.Group {
    const pivot = new THREE.Group();
    pivot.position.set(offsetX, 0.09, 0.04);

    const shoeMat = this.role === 'runner' ? assets.runnerShoeMat : assets.shoeMat;
    const upper = new THREE.Mesh(assets.shoeUpperGeo, shoeMat);
    upper.castShadow = true;
    this.registerThermalMesh(upper, shoeMat, 'accent');
    pivot.add(upper);

    const sole = new THREE.Mesh(assets.shoeSoleGeo, assets.shoeAccentMat);
    sole.position.set(0, -0.065, 0);
    pivot.add(sole);

    const toeCap = new THREE.Mesh(assets.shoeToeGeo, assets.shoeAccentMat);
    toeCap.position.set(0, -0.035, 0.11);
    pivot.add(toeCap);

    return pivot;
  }

  private createArmorPlume(
    assets: SharedBotAssets,
    x: number,
    y: number,
    z: number,
    tiltZ: number
  ): THREE.Group {
    const plumeGroup = new THREE.Group();
    plumeGroup.position.set(x, y, z);
    plumeGroup.rotation.z = tiltZ;
    plumeGroup.rotation.x = 0.25;

    const plume = new THREE.Mesh(assets.armorPlumeGeo, assets.armorPlumeMat);
    plume.position.set(0, 0.10, 0);
    plumeGroup.add(plume);

    const trim = new THREE.Mesh(assets.armorTrimGeo, assets.armorTrimMat);
    trim.position.set(0, 0.01, 0);
    plumeGroup.add(trim);

    return plumeGroup;
  }

  private updateArmorVisuals(): void {
    this.armorTier1Group.visible = this.feathers >= 2;
    this.armorTier2Group.visible = this.feathers >= 3;
    if (this.helmetGroup) {
      this.helmetGroup.visible = this.hasHelmet && this.feathers > 0;
    }
  }

  private updateWeaponVisuals(): void {
    if (this.isPassive) {
      this.popgunGroup.visible = false;
      this.popgunCorkMesh.visible = false;
      this.toothpickGroup.visible = false;
      return;
    }
    this.popgunGroup.visible =
      (this.role === 'lobber' && !this.isRushing) || this.role === 'sniper';
    this.popgunCorkMesh.visible = this.hasCork;
    this.toothpickGroup.visible =
      (this.role !== 'lobber' && this.role !== 'sniper') || this.isRushing;
  }

  public getProjectileTarget(): ProjectileTarget {
    return this.cachedTarget;
  }

  public isMidMeleeWindup(): boolean {
    return this.isMeleeWindingUp;
  }

  public launchUpward(velY: number): void {
    if (this.isDead) return;
    this.verticalVel = Math.max(this.verticalVel, velY);
  }

  public launchAirborne(velY: number): void {
    if (this.isDead) return;
    this.verticalVel = Math.max(this.verticalVel, velY);
    this.isPouncingWindup = false;
    this.isSlamWindingUp = false;
  }

  public setDecoyTarget(pos: THREE.Vector3 | null): void {
    if (this.isDead) {
      this.decoyTarget = null;
      return;
    }
    if (pos) {
      if (!this.decoyTarget) {
        this.decoyTarget = pos.clone();
      } else {
        this.decoyTarget.copy(pos);
      }
    } else {
      this.decoyTarget = null;
    }
  }

  public onCorkMissed(): void {
    if (this.isDead) return;
    this.releaseCurrentToken();
    this.startRush();
  }

  private releaseCurrentToken(): void {
    if (this.hasAttackToken && this.releaseTokenFn) {
      this.releaseTokenFn(this.id);
    }
    this.hasAttackToken = false;
  }

  private startRush(): void {
    if (this.isDead) return;
    this.releaseCurrentToken();
    this.isRushing = true;
    this.rushTimer = GameConfig.bots.rushDuration;
    this.hasCork = false;
    this.isWindingUp = false;
    this.windupTimer = 0;
    this.muzzleRingMat.emissiveIntensity = 0;
    this.updateWeaponVisuals();
  }

  public applyDamage(damage: number, isRicochet: boolean, meta?: BotHitMeta): DamageResult {
    if (this.isDead) {
      return { killed: false, armorBroken: false };
    }

    const mode = meta?.mode;
    const isRailgun = mode === 'railgun';
    const isParry = Boolean(meta?.isParried);
    const pierceArmor = Boolean(meta?.pierceArmor);

    // Armored Enforcer front tin-can helmet blocks direct Snap-Pop hipfire!
    if (
      this.role === 'enforcer' &&
      this.hasHelmet &&
      !isRicochet &&
      !isRailgun &&
      !isParry &&
      !pierceArmor &&
      mode === 'snap' &&
      meta?.direction
    ) {
      this.mesh.getWorldDirection(_botForwardXZ);
      _botForwardXZ.y = 0;
      if (_botForwardXZ.lengthSq() > 1e-4) {
        _botForwardXZ.normalize();
        const frontDot = _botForwardXZ.x * meta.direction.x + _botForwardXZ.z * meta.direction.z;
        if (frontDot < -0.22) {
          this.flinchTimer = 0.16;
          audioSynth.playArmorClang();
          return { killed: false, armorBroken: false, armorClanged: true };
        }
      }
    }

    if (isRicochet || isRailgun || isParry || damage >= GameConfig.combat.ricochetDamage) {
      if (this.isBoss && this.feathers > 1) {
        this.hasHelmet = false;
        this.feathers -= 1;
        this.updateArmorVisuals();
        this.flinchTimer = 0.25;
        audioSynth.playFeatherBreak();
        return { killed: false, armorBroken: true };
      }
      const prevFeathers = this.feathers;
      this.feathers = 0;
      this.hasHelmet = false;
      this.updateArmorVisuals();
      this.die(true);
      return { killed: true, armorBroken: prevFeathers > 0 };
    }

    // Standard Enforcer dies to Toothpick Overdrive lunge or direct hit after guard shattered
    if (this.role === 'enforcer' && !this.isBoss) {
      this.feathers = 0;
      this.hasHelmet = false;
      this.updateArmorVisuals();
      this.die(false);
      return { killed: true, armorBroken: true };
    }

    this.feathers = Math.max(0, this.feathers - 1);
    if (this.feathers <= 1) {
      this.hasHelmet = false;
    }
    this.updateArmorVisuals();

    if (this.feathers <= 0) {
      this.die(false);
      return { killed: true, armorBroken: true };
    }

    this.flinchTimer = 0.22;
    audioSynth.playFeatherBreak();
    return { killed: false, armorBroken: true };
  }

  public takeDamage(damage: number, isRicochet: boolean): boolean {
    return this.applyDamage(damage, isRicochet).killed;
  }

  private die(isBankShot: boolean = false): void {
    if (this.isDead) return;
    this._isCarbonated = false;
    this.decoyTarget = null;
    this.setThermalHighlight('none');
    this.isDead = true;
    this.isRushing = false;
    this.isWindingUp = false;
    this.isMeleeWindingUp = false;
    this.isPouncingWindup = false;
    this.isPouncingAirborne = false;
    this.isSlamWindingUp = false;
    if (this.sniperLaserMesh) {
      this.sniperLaserMesh.visible = false;
    }
    this.releaseCurrentToken();
    this.muzzleRingMat.emissiveIntensity = 0;
    audioSynth.playKillChime(isBankShot);
    this.scene.remove(this.mesh);
  }

  public dispose(): void {
    this.isDead = true;
    this.isRushing = false;
    this.isWindingUp = false;
    this.isMeleeWindingUp = false;
    this.isPouncingWindup = false;
    this.isPouncingAirborne = false;
    this.isSlamWindingUp = false;
    if (this.sniperLaserMesh) {
      this.sniperLaserMesh.visible = false;
      this.sniperLaserMesh.removeFromParent();
      this.sniperLaserMesh = null;
    }
    if (this.sniperLaserMat) {
      this.sniperLaserMat.dispose();
      this.sniperLaserMat = null;
    }
    if (this.lobberBottleMat) {
      this.lobberBottleMat.dispose();
      this.lobberBottleMat = null;
    }
    this.sniperGlintMesh = null;
    this.releaseCurrentToken();
    this.legacyOnShoot = undefined;
    this.mesh.removeFromParent();
    this.muzzleRingMat.dispose();
  }

  private checkLineOfSight(
    playerPos: THREE.Vector3,
    aimY: number,
    colliderSet: ColliderSet
  ): boolean {
    _losOrigin.set(this.position.x, this.position.y + 0.88, this.position.z);
    _losTarget.set(playerPos.x, aimY, playerPos.z);
    _losDir.subVectors(_losTarget, _losOrigin);
    const dist = _losDir.length();
    if (dist <= 0.15) {
      return true;
    }
    _losDir.divideScalar(dist);

    _losRaycaster.set(_losOrigin, _losDir);
    _losRaycaster.near = 0.05;
    _losRaycaster.far = dist;
    _losHits.length = 0;
    _losRaycaster.intersectObjects(colliderSet.moveColliders, true, _losHits);

    for (let i = 0; i < _losHits.length; i++) {
      const hit = _losHits[i];
      if (isFloorObject(hit.object)) {
        continue;
      }
      if (hit.distance < dist - 0.15) {
        return false;
      }
    }
    return true;
  }

  private computeSafeMuzzle(playerPos: THREE.Vector3, aimY: number, colliderSet: ColliderSet): void {
    _losOrigin.set(this.position.x, this.position.y + 0.88, this.position.z);

    _forward.set(playerPos.x - this.position.x, 0, playerPos.z - this.position.z);
    const fLen = _forward.length();
    if (fLen > 1e-4) {
      _forward.divideScalar(fLen);
    } else {
      _forward.set(0, 0, 1);
    }

    const rightX = -_forward.z;
    const rightZ = _forward.x;

    const forwardOffset = fLen >= 0.72 ? 0.56 : Math.max(0.04, fLen * 0.5);
    const sideOffset = fLen >= 0.72 ? 0.24 : 0.24 * (fLen / 0.72);

    _desiredMuzzle.set(
      this.position.x + _forward.x * forwardOffset + rightX * sideOffset,
      this.position.y + 0.72 + (aimY - (this.position.y + 0.72)) * 0.08,
      this.position.z + _forward.z * forwardOffset + rightZ * sideOffset
    );

    _muzzleDir.subVectors(_desiredMuzzle, _losOrigin);
    const muzzleDist = _muzzleDir.length();
    if (muzzleDist <= 1e-4) {
      _safeMuzzle.copy(_losOrigin);
      return;
    }
    _muzzleDir.divideScalar(muzzleDist);

    _losRaycaster.set(_losOrigin, _muzzleDir);
    _losRaycaster.near = 0.02;
    _losRaycaster.far = muzzleDist + 0.05;
    _losHits.length = 0;
    _losRaycaster.intersectObjects(colliderSet.moveColliders, true, _losHits);

    let clampedDist = muzzleDist;
    const minClamp = Math.min(0.16, muzzleDist * 0.5);
    for (let i = 0; i < _losHits.length; i++) {
      const hit = _losHits[i];
      if (isFloorObject(hit.object)) {
        continue;
      }
      if (hit.distance < clampedDist) {
        clampedDist = Math.max(minClamp, hit.distance - 0.12);
      }
    }

    _safeMuzzle.copy(_losOrigin).addScaledVector(_muzzleDir, clampedDist);
  }

  private resolveSupportY(x: number, z: number, prevY: number, colliderSet: ColliderSet): number {
    let supportY = 0;
    const boxes = colliderSet.arenaBoxes;
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i].box;
      if (box.max.y <= 0.05 || box.max.y > prevY + 0.45) continue;
      if (
        x >= box.min.x - 0.22 &&
        x <= box.max.x + 0.22 &&
        z >= box.min.z - 0.22 &&
        z <= box.max.z + 0.22
      ) {
        if (box.max.y > supportY) {
          supportY = box.max.y;
        }
      }
    }
    return supportY;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    colliders: ColliderSet | THREE.Object3D[],
    onShoot?: (
      origin: THREE.Vector3,
      dir: THREE.Vector3,
      isMortar?: boolean,
      modeOverride?: CorkMode,
      isPrimary?: boolean
    ) => void,
    onMeleePlayer?: (damage: number) => void,
    otherBotPositions?: readonly THREE.Vector3[],
    extras?: BotUpdateExtras
  ): void {
    if (this.isDead) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (
      !playerPos ||
      !Number.isFinite(playerPos.x) ||
      !Number.isFinite(playerPos.y) ||
      !Number.isFinite(playerPos.z)
    ) {
      return;
    }

    if (extras?.releaseAttackToken) {
      this.releaseTokenFn = extras.releaseAttackToken;
    }

    const safeDt = dt > 0.5 ? 0.5 : dt;
    const colliderSet = resolveColliderSet(colliders);

    if (!this.initialSpawnResolved) {
      this.steering.resolveCollisions(this.position, null, colliderSet);
      this.steering.resetAnchor(this.position);
      this.mesh.position.copy(this.position);
      this.initialSpawnResolved = true;
    }

    const prevY = this.position.y;
    const supportY = this.resolveSupportY(this.position.x, this.position.z, prevY, colliderSet);

    // Gravity pop for Fizz Cooler launches, Wing-Pounce, and terrace drop-offs
    if (this.position.y > supportY || this.verticalVel > 0) {
      this.verticalVel -= 22.0 * safeDt;
      this.position.y += this.verticalVel * safeDt;
      const postSupportY = this.resolveSupportY(
        this.position.x,
        this.position.z,
        Math.max(prevY, this.position.y),
        colliderSet
      );
      if (this.position.y <= postSupportY && this.verticalVel <= 0) {
        this.position.y = postSupportY;
        this.verticalVel = 0;
        this.isPouncingAirborne = false;
      }
    } else if (this.position.y < supportY) {
      this.position.y = supportY;
      this.verticalVel = 0;
      this.isPouncingAirborne = false;
    }

    if (this.isPassive) {
      this.velocity.set(0, 0, 0);
      this.mesh.position.copy(this.position);
      const passiveDist = Math.hypot(playerPos.x - this.position.x, playerPos.z - this.position.z);
      if (passiveDist > 1e-4) {
        this.mesh.lookAt(playerPos.x, this.position.y, playerPos.z);
      }
      this.updateProceduralAnimation(safeDt);
      return;
    }

    const aimY = playerPos.y >= 0.9 ? playerPos.y - 0.25 : playerPos.y + 0.85;

    // 1. Periodic Line-of-Sight update (~10 Hz)
    this.losCheckTimer -= safeDt;
    if (this.losCheckTimer <= 0) {
      this.losCheckTimer = 0.1;
      this.hasLineOfSight = this.checkLineOfSight(playerPos, aimY, colliderSet);
    }

    const dx = playerPos.x - this.position.x;
    const dz = playerPos.z - this.position.z;
    const horizDist = Math.hypot(dx, dz);

    if (this.pounceCooldownTimer > 0) {
      this.pounceCooldownTimer = Math.max(0, this.pounceCooldownTimer - safeDt);
    }
    if (this.slamCooldownTimer > 0) {
      this.slamCooldownTimer = Math.max(0, this.slamCooldownTimer - safeDt);
    }

    // 2. Role-tuned Steering, Wing-Pounce & Collision Resolution
    if (this.role === 'sniper') {
      // Sniper Gull holds its rooftop/high perch and pivots smoothly toward player
      this.velocity.set(0, 0, 0);
      if (this.perchBounds) {
        this.position.x = Math.max(
          this.perchBounds.min.x + 0.35,
          Math.min(this.perchBounds.max.x - 0.35, this.position.x)
        );
        this.position.z = Math.max(
          this.perchBounds.min.z + 0.35,
          Math.min(this.perchBounds.max.z - 0.35, this.position.z)
        );
      }
    } else if (this.role === 'runner' && this.isPouncingAirborne) {
      this.velocity.set(this.pounceVelX, 0, this.pounceVelZ);
      this.position.x += this.pounceVelX * safeDt;
      this.position.z += this.pounceVelZ * safeDt;
      this.steering.resolveCollisions(this.position, this.velocity, colliderSet);
      this.pounceVelX = this.velocity.x;
      this.pounceVelZ = this.velocity.z;
    } else if (this.role === 'runner' && this.isPouncingWindup) {
      this.velocity.set(0, 0, 0);
      this.pounceWindupTimer -= safeDt;
      if (this.pounceWindupTimer <= 0) {
        this.isPouncingWindup = false;
        this.isPouncingAirborne = true;
        this.pounceCooldownTimer = GameConfig.bots.runnerPounceCooldownSec;
        const dy = Math.max(
          1.2,
          Math.min(
            GameConfig.bots.runnerPounceMaxHeight + 0.3,
            this.pounceTarget.y - this.position.y
          )
        );
        const g = 22.0;
        const vy = Math.sqrt(2 * g * (dy + 0.85));
        this.verticalVel = vy;
        const disc = Math.max(0, vy * vy - 2 * g * dy);
        const flightTime = (vy + Math.sqrt(disc)) / g;
        const pdx = playerPos.x - this.position.x;
        const pdz = playerPos.z - this.position.z;
        const pDist = Math.hypot(pdx, pdz);
        const hSpeed =
          pDist > 0.2 ? Math.min(14.5, Math.max(5.5, pDist / Math.max(0.35, flightTime))) : 0;
        this.pounceVelX = pDist > 1e-4 ? (pdx / pDist) * hSpeed : 0;
        this.pounceVelZ = pDist > 1e-4 ? (pdz / pDist) * hSpeed : 0;
        audioSynth.playFlap();
      }
    } else if (this.role === 'enforcer' && this.isSlamWindingUp) {
      this.velocity.set(0, 0, 0);
      this.slamWindupTimer -= safeDt;
      if (this.slamWindupTimer <= 0) {
        this.isSlamWindingUp = false;
        this.slamCooldownTimer = GameConfig.bots.enforcerSlamCooldownSec;
        this.stabTimer = 0.25;
        extras?.onEnforcerSlam?.(this.position.clone(), this.isBoss);
      }
    } else {
      const hasDecoy = this.decoyTarget !== null;
      const steerTarget = this.decoyTarget ?? playerPos;
      const playerFeetY = Math.max(0, playerPos.y - 1.15);
      const elevDiff = playerFeetY - this.position.y;
      if (
        !hasDecoy &&
        this.role === 'runner' &&
        !this.isMeleeWindingUp &&
        this.pounceCooldownTimer <= 0 &&
        this.position.y <= supportY + 0.1 &&
        elevDiff >= 1.1 &&
        elevDiff <= GameConfig.bots.runnerPounceMaxHeight + 0.35 &&
        horizDist >= 1.8 &&
        horizDist <= 15.5
      ) {
        // Trigger ~0.3s crouch telegraph before Wing-Pounce onto mid terraces / rooftops (<= 6m)
        this.isPouncingWindup = true;
        this.pounceWindupTimer = GameConfig.bots.runnerPounceTelegraphSec;
        this.pounceTarget.set(
          playerPos.x,
          Math.min(
            this.position.y + GameConfig.bots.runnerPounceMaxHeight + 0.25,
            playerFeetY + 0.2
          ),
          playerPos.z
        );
        this.velocity.set(0, 0, 0);
      } else {
        const isRunner = this.role === 'runner';
        const roleSpeed = isRunner
          ? this.runnerMoveSpeed
          : this.role === 'enforcer'
            ? GameConfig.bots.enforcerSpeed
            : GameConfig.bots.lobberSpeed;
        const sepRadius = isRunner ? GameConfig.bots.runnerSeparationRadius : 3.4;
        const prefMin = hasDecoy ? 0.6 : this.role === 'lobber' ? 10.0 : 1.5;
        const prefMax = hasDecoy ? 1.6 : this.role === 'lobber' ? 17.0 : 4.0;

        this.steering.update({
          pos: this.position,
          velocity: this.velocity,
          playerPos: steerTarget,
          playerVelocity: hasDecoy ? undefined : extras?.playerVelocity,
          colliders: colliderSet,
          dt: safeDt,
          isRushing: hasDecoy || this.role !== 'lobber' || this.isRushing,
          hasLineOfSight: hasDecoy ? true : this.hasLineOfSight,
          otherBotPositions,
          flankRole: this.flankRole,
          runnerTactic: isRunner ? this.runnerTactic : undefined,
          interceptLeadDist: isRunner ? this.interceptLeadDist : undefined,
          pincerSign: isRunner ? this.pincerSign : undefined,
          pincerAngleRad: isRunner ? this.pincerAngleRad : undefined,
          walkSpeed: roleSpeed,
          exactSpeed: isRunner ? this.runnerMoveSpeed : undefined,
          separationRadius: sepRadius,
          tightenSeparationInChutes: isRunner,
          preferredRangeMin: prefMin,
          preferredRangeMax: prefMax,
        });
      }
    }

    const postDx = playerPos.x - this.position.x;
    const postDz = playerPos.z - this.position.z;
    const postHorizDist = Math.hypot(postDx, postDz);
    const lookTarget = this.decoyTarget ?? playerPos;
    const lookHorizDist = Math.hypot(
      lookTarget.x - this.position.x,
      lookTarget.z - this.position.z
    );

    this.mesh.position.copy(this.position);
    const lockRot =
      !this.decoyTarget &&
      ((this.role === 'lobber' && this.isWindingUp) ||
        (this.role === 'sniper' && this.isWindingUp && this.sniperAimLocked));
    if (!lockRot && lookHorizDist > 1e-4) {
      // Lock rotation during Lobber telegraph and Sniper final 0.25s lock so player sidesteps cleanly!
      this.mesh.lookAt(lookTarget.x, this.position.y, lookTarget.z);
    }

    if (this.meleeCooldownTimer > 0) {
      this.meleeCooldownTimer = Math.max(0, this.meleeCooldownTimer - safeDt);
    }

    // 3. Melee roles (Street Runners & Armored Enforcers) + Enforcer Ground Fizz-Wave Slam
    if (this.decoyTarget) {
      this.isWindingUp = false;
      this.isMeleeWindingUp = false;
      this.isSlamWindingUp = false;
      this.sniperAimLocked = false;
      this.muzzleRingMat.emissiveIntensity = 0;
      if (this.sniperLaserMesh) {
        this.sniperLaserMesh.visible = false;
      }
      this.releaseCurrentToken();
    } else if (this.role === 'runner' || this.role === 'enforcer' || this.isRushing) {
      if (this.isMeleeWindingUp) {
        this.meleeWindupTimer -= safeDt;
        if (this.meleeWindupTimer <= 0) {
          this.isMeleeWindingUp = false;
          if (
            postHorizDist <= GameConfig.combat.botMeleeRange + 0.45 &&
            Math.abs(aimY - (this.position.y + 0.85)) <= 1.9
          ) {
            this.stabTimer = 0.24;
            this.meleeCooldownTimer = GameConfig.bots.meleeCooldown;
            audioSynth.playToothpickStab();
            onMeleePlayer?.(GameConfig.combat.toothpickDamage);
          }
        }
      } else if (
        !this.isSlamWindingUp &&
        !this.isPouncingWindup &&
        postHorizDist <= GameConfig.combat.botMeleeRange &&
        Math.abs(aimY - (this.position.y + 0.85)) <= 1.8 &&
        this.meleeCooldownTimer <= 0 &&
        this.checkLineOfSight(playerPos, aimY, colliderSet)
      ) {
        this.isMeleeWindingUp = true;
        this.meleeWindupTimer =
          this.role === 'enforcer'
            ? GameConfig.bots.enforcerMeleeWindupSec
            : GameConfig.bots.runnerMeleeWindupSec;
      } else if (
        this.role === 'enforcer' &&
        !this.isSlamWindingUp &&
        !this.isMeleeWindingUp &&
        this.slamCooldownTimer <= 0 &&
        this.position.y <= supportY + 0.15 &&
        postHorizDist <= GameConfig.bots.enforcerSlamRange &&
        Math.abs(aimY - (this.position.y + 0.9)) <= 3.2 &&
        this.hasLineOfSight &&
        extras?.onEnforcerSlam
      ) {
        this.isSlamWindingUp = true;
        this.slamWindupTimer = GameConfig.bots.enforcerSlamTelegraphSec;
        audioSynth.playBottleShake(audioSynth.computeDistanceVolume(postHorizDist));
      }

      if (this.role === 'lobber' && this.isRushing) {
        this.rushTimer -= safeDt;
        if (this.rushTimer <= 0) {
          this.isRushing = false;
          this.hasCork = true;
          this.shootCooldown = 0.9 + Math.random() * 0.6;
          this.updateWeaponVisuals();
        }
      }
    } else if (this.role === 'sniper') {
      // 4a. Sniper Gull Ranged Engagement (tracking laser -> 0.25s lock -> fast bolt)
      if (this.isWindingUp) {
        this.windupTimer -= safeDt;
        const isLocked = this.windupTimer <= GameConfig.bots.sniperLockSec;
        if (!isLocked) {
          this.lockedAimTarget.set(playerPos.x, aimY, playerPos.z);
        } else if (!this.sniperAimLocked) {
          this.sniperAimLocked = true;
          audioSynth.playHitmarker(true);
        }

        this.computeSafeMuzzle(this.lockedAimTarget, this.lockedAimTarget.y, colliderSet);

        if (this.sniperLaserMesh && this.sniperLaserMat) {
          const laserDist = _safeMuzzle.distanceTo(this.lockedAimTarget);
          if (laserDist > 0.1) {
            this.sniperLaserMesh.visible = true;
            this.sniperLaserMesh.position.copy(_safeMuzzle);
            this.sniperLaserMesh.lookAt(this.lockedAimTarget);
            const widthScale = isLocked ? 2.4 : 1.15;
            this.sniperLaserMesh.scale.set(widthScale, widthScale, laserDist);
            this.sniperLaserMat.color.setHex(
              isLocked ? 0xfff3a1 : GameConfig.colors.sniperLaser
            );
            this.sniperLaserMat.opacity = isLocked ? 0.98 : 0.78;
          }
        }

        if (this.windupTimer <= 0) {
          this.isWindingUp = false;
          this.sniperAimLocked = false;
          this.muzzleRingMat.emissiveIntensity = 0;
          if (this.sniperLaserMesh) {
            this.sniperLaserMesh.visible = false;
          }

          _shootDir.subVectors(this.lockedAimTarget, _safeMuzzle);
          const sLen = _shootDir.length();
          if (sLen > 1e-4) {
            _shootDir.divideScalar(sLen);
          } else {
            _shootDir.set(0, 0, 1);
          }

          const shootCb = onShoot ?? this.legacyOnShoot;
          shootCb?.(_safeMuzzle.clone(), _shootDir.clone(), false, 'sniper_bolt', true);

          this.releaseCurrentToken();
          this.shootCooldown = GameConfig.bots.sniperCooldownSec + Math.random() * 0.9;
        }
      } else {
        if (this.sniperLaserMesh) {
          this.sniperLaserMesh.visible = false;
        }
        this.shootCooldown -= safeDt;
        if (this.shootCooldown <= 0 && postHorizDist <= GameConfig.bots.sniperRange) {
          const canSee = this.checkLineOfSight(playerPos, aimY, colliderSet);
          this.hasLineOfSight = canSee;
          if (canSee) {
            const granted = extras?.requestAttackToken
              ? extras.requestAttackToken(this.id)
              : true;
            if (granted) {
              this.hasAttackToken = true;
              this.isWindingUp = true;
              this.sniperAimLocked = false;
              this.windupTimer = GameConfig.bots.sniperTrackSec;
              this.lockedAimTarget.set(playerPos.x, aimY, playerPos.z);
            } else {
              this.shootCooldown = 0.35;
            }
          } else {
            this.shootCooldown = 0.25;
          }
        }
      }
    } else {
      // 4b. Bottle Lobber Ranged Engagement (0.45s Locked Telegraph + 3-Orb Horizontal Fan)
      if (!this.hasCork) {
        this.reloadTimer -= safeDt;
        if (this.reloadTimer <= 0) {
          this.hasCork = true;
          this.updateWeaponVisuals();
        }
      }

      if (this.isWindingUp) {
        this.windupTimer -= safeDt;
        if (this.windupTimer <= 0) {
          this.isWindingUp = false;
          this.muzzleRingMat.emissiveIntensity = 0;

          const isAntiCampMortar =
            (extras?.playerElevatedCampTimer ?? 0) >= GameConfig.player.perchAntiCampSec;

          this.computeSafeMuzzle(this.lockedAimTarget, this.lockedAimTarget.y, colliderSet);
          _shootDir.subVectors(this.lockedAimTarget, _safeMuzzle);
          const sLen = _shootDir.length();
          if (sLen > 1e-4) {
            _shootDir.divideScalar(sLen);
          } else {
            _shootDir.set(0, 0, 1);
          }

          if (isAntiCampMortar) {
            // Loft arcing mortar orb toward perch
            _shootDir.y += 0.42;
            _shootDir.normalize();
          }

          const shootCb = onShoot ?? this.legacyOnShoot;
          const spreadRad = THREE.MathUtils.degToRad(GameConfig.bots.lobberFanSpreadDeg);
          const fanOffsets = [-spreadRad, 0, spreadRad];
          for (let f = 0; f < 3; f++) {
            const ang = fanOffsets[f];
            const c = Math.cos(ang);
            const s = Math.sin(ang);
            _fanDir
              .set(
                _shootDir.x * c - _shootDir.z * s,
                _shootDir.y,
                _shootDir.x * s + _shootDir.z * c
              )
              .normalize();
            shootCb?.(
              _safeMuzzle.clone(),
              _fanDir.clone(),
              isAntiCampMortar,
              'enemy_orb',
              f === 1
            );
          }

          this.releaseCurrentToken();
          this.hasCork = false;
          this.reloadTimer = 1.6;
          this.shootCooldown = 2.0 + Math.random() * 1.4;
          this.updateWeaponVisuals();
        }
      } else {
        this.shootCooldown -= safeDt;
        const playerCamping =
          (extras?.playerElevatedCampTimer ?? 0) >= GameConfig.player.perchAntiCampSec;
        if (
          this.hasCork &&
          this.shootCooldown <= 0 &&
          postHorizDist <= GameConfig.bots.shootRange
        ) {
          const canSee = playerCamping || this.checkLineOfSight(playerPos, aimY, colliderSet);
          this.hasLineOfSight = canSee;
          if (canSee) {
            const granted = extras?.requestAttackToken
              ? extras.requestAttackToken(this.id)
              : true;
            if (granted) {
              this.hasAttackToken = true;
              this.isWindingUp = true;
              this.windupTimer = GameConfig.bots.lobberTelegraphSec;
              // Lock aim target at telegraph start so slides/air-dodges beat it cleanly!
              this.lockedAimTarget.set(playerPos.x, aimY, playerPos.z);
              const distVol = audioSynth.computeDistanceVolume(postHorizDist);
              audioSynth.playBottleShake(distVol);
            } else {
              this.shootCooldown = 0.35;
            }
          } else {
            this.shootCooldown = 0.25;
          }
        }
      }
    }

    this.updateProceduralAnimation(safeDt);
  }

  private updateProceduralAnimation(dt: number): void {
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const baseSpd =
      this.role === 'runner'
        ? GameConfig.bots.runnerSpeed
        : this.role === 'enforcer'
          ? GameConfig.bots.enforcerSpeed
          : GameConfig.bots.lobberSpeed;
    const speedRatio = Math.min(1.6, horizSpeed / baseSpd);
    const cadence = this.role === 'runner' ? 17.5 : 11.5;

    if (speedRatio > 0.05) {
      this.walkPhase += dt * cadence * Math.max(0.6, speedRatio);
    }

    const stride = Math.sin(this.walkPhase);
    const liftL = Math.max(0, Math.cos(this.walkPhase)) * 0.065 * Math.min(1, speedRatio);
    const liftR = Math.max(0, -Math.cos(this.walkPhase)) * 0.065 * Math.min(1, speedRatio);

    this.shoeLeftPivot.position.z = 0.04 + stride * 0.11 * Math.min(1, speedRatio);
    this.shoeLeftPivot.position.y = 0.09 + liftL;
    this.shoeLeftPivot.rotation.x = -stride * 0.32 * Math.min(1, speedRatio);

    this.shoeRightPivot.position.z = 0.04 - stride * 0.11 * Math.min(1, speedRatio);
    this.shoeRightPivot.position.y = 0.09 + liftR;
    this.shoeRightPivot.rotation.x = stride * 0.32 * Math.min(1, speedRatio);

    const hop = Math.abs(stride) * 0.045 * Math.min(1, speedRatio);
    let flinchOffset = 0;
    let flinchPitch = 0;
    if (this.flinchTimer > 0) {
      this.flinchTimer = Math.max(0, this.flinchTimer - dt);
      const t = this.flinchTimer / 0.22;
      flinchOffset = Math.sin(t * Math.PI) * 0.08;
      flinchPitch = -Math.sin(t * Math.PI) * 0.22;
    }

    const fizzSwell = this._isCarbonated
      ? 1.06 + Math.sin(performance.now() * 0.016) * 0.035
      : 1.0;

    if (this.isPouncingWindup) {
      // Crouch telegraph (~0.3s) before Wing-Pounce
      this.visualRoot.scale.set(fizzSwell, 0.68 * fizzSwell, fizzSwell);
      this.visualRoot.position.y = -0.14;
      this.visualRoot.rotation.z = 0;
      this.visualRoot.rotation.x = 0.42;
      this.wingLeftPivot.rotation.z = -1.15;
      this.wingRightPivot.rotation.z = 1.15;
    } else if (this.isSlamWindingUp) {
      const slamT =
        1.0 - Math.max(0, this.slamWindupTimer / GameConfig.bots.enforcerSlamTelegraphSec);
      this.visualRoot.scale.set(fizzSwell, fizzSwell, fizzSwell);
      this.visualRoot.position.y = Math.sin(slamT * Math.PI) * 0.48 + flinchOffset;
      this.visualRoot.rotation.z = 0;
      this.visualRoot.rotation.x = -0.22 * Math.sin(slamT * Math.PI);
      this.wingLeftPivot.rotation.z = -(0.88 + slamT * 0.35);
      this.wingRightPivot.rotation.z = 0.88 + slamT * 0.35;
    } else {
      this.visualRoot.scale.set(fizzSwell, fizzSwell, fizzSwell);
      const sprintLean =
        this.role === 'runner' ? 0.26 : this.isMeleeWindingUp ? -0.18 : 0;

      this.visualRoot.position.y = hop + flinchOffset;
      this.visualRoot.rotation.z = stride * 0.085 * Math.min(1, speedRatio);
      this.visualRoot.rotation.x = sprintLean + flinchPitch;

      const wingBase = this.isMeleeWindingUp ? 0.72 : this.role === 'runner' ? 0.36 : 0.08;
      const wingFlap = this.isPouncingAirborne
        ? Math.sin(performance.now() * 0.032) * 0.55
        : this.role === 'runner'
          ? Math.sin(this.walkPhase * 1.4) * 0.24
          : Math.sin(this.walkPhase) * 0.06 * Math.min(1, speedRatio);
      this.wingLeftPivot.rotation.z = -(wingBase + wingFlap);
      this.wingRightPivot.rotation.z = wingBase + wingFlap;
    }

    // Bottle Lobber shake & glow telegraph (0.45s) / Sniper laser charge
    if (this.isWindingUp && this.role === 'lobber') {
      const pulse = 1.0 - Math.max(0, this.windupTimer / GameConfig.bots.lobberTelegraphSec);
      const shake = Math.sin(pulse * Math.PI * 10) * 0.16;
      const throb = 0.5 + 0.5 * Math.sin(pulse * Math.PI * 8);
      this.popgunGroup.rotation.x = -0.32 * pulse + shake;
      this.popgunGroup.position.z = 0.28 - 0.05 * pulse;
      this.popgunGroup.scale.setScalar(1.22 + 0.14 * throb);
      this.muzzleRingMat.emissiveIntensity = 1.0 + pulse * 1.8;
      if (this.lobberBottleMat) {
        this.lobberBottleMat.color.setHex(0x6ee7b7);
        this.lobberBottleMat.emissive.setHex(0x6ee7b7);
        this.lobberBottleMat.emissiveIntensity = 1.55 + pulse * 1.45 + throb * 0.65;
      }
    } else if (this.isWindingUp && this.role === 'sniper') {
      this.popgunGroup.rotation.x = 0;
      this.popgunGroup.position.z = 0.28;
      this.muzzleRingMat.emissiveIntensity = this.sniperAimLocked ? 2.6 : 1.1;
    } else {
      this.popgunGroup.rotation.x = 0;
      this.popgunGroup.position.z = 0.28;
      this.muzzleRingMat.emissiveIntensity = 0;
      if (this.lobberBottleMat) {
        this.popgunGroup.scale.setScalar(1.22);
        this.lobberBottleMat.color.setHex(0x34d399);
        this.lobberBottleMat.emissive.setHex(0x34d399);
        this.lobberBottleMat.emissiveIntensity = 0.85;
      }
    }

    if (this.sniperGlintMesh) {
      const glintScale = this.isWindingUp
        ? this.sniperAimLocked
          ? 1.7
          : 1.25
        : 0.92 + 0.16 * Math.sin(performance.now() * 0.008);
      this.sniperGlintMesh.scale.setScalar(glintScale);
      this.sniperGlintMesh.rotation.y += dt * 3.2;
    }

    // Toothpick lunge / melee windup
    if (this.isMeleeWindingUp) {
      this.toothpickGroup.position.z = 0.18;
      this.toothpickGroup.rotation.x = -0.45;
    } else if (this.stabTimer > 0) {
      this.stabTimer = Math.max(0, this.stabTimer - dt);
      const stabNorm = 1.0 - this.stabTimer / 0.24;
      const lunge = Math.sin(stabNorm * Math.PI) * 0.34;
      this.toothpickGroup.position.z = 0.30 + lunge;
      this.toothpickGroup.rotation.x = lunge * 0.25;
    } else {
      this.toothpickGroup.position.z = 0.30;
      this.toothpickGroup.rotation.x = 0;
    }
  }
}
