import type * as THREE from 'three';
import type { DistrictId } from './WorldTypes.js';

export type CombatState = 'LOADED' | 'IN_FLIGHT' | 'RUSH';
export type GameMode = 'survival' | 'classic';
export type GameScreen = 'title' | 'playing' | 'paused' | 'dead';
export type BotRole = 'runner' | 'lobber' | 'enforcer' | 'sniper';
export type RunnerTactic = 'chaser' | 'interceptor' | 'pincer';
export type CorkMode = 'snap' | 'railgun' | 'classic' | 'enemy_orb' | 'sniper_bolt';
export type WardrobeFinish = 'rosso' | 'oro' | 'verde';

export interface WeaponUpgradeStats {
  snapPopFireRateMult: number;
  snapPopSpreadCount: number;
  railgunBoreMult: number;
  focusRechargeMult: number;
  snapPopBonusBounces: number;
  coolerBlastMult: number;
}

export type KillstreakWeaponStats = WeaponUpgradeStats;

export type FizzPerkId =
  | 'split_cork'
  | 'wide_bore'
  | 'bouncy_snap'
  | 'hyper_focus'
  | 'volatile_coolers';

export interface FizzPerkCard {
  id: FizzPerkId;
  title: string;
  desc: string;
  badge: string;
}

export const FIZZ_PERK_CATALOG: readonly FizzPerkCard[] = [
  {
    id: 'split_cork',
    title: 'SPLIT-CORK SCATTER',
    desc: '+1 twin Snap-Pop cork per burst & faster fire cadence',
    badge: 'SCATTER',
  },
  {
    id: 'wide_bore',
    title: 'WIDE-BORE RAILGUN',
    desc: '+45% magnum Railgun bore radius for effortless collaterals',
    badge: 'MAGNUM',
  },
  {
    id: 'bouncy_snap',
    title: 'BOUNCY SNAP-POP',
    desc: '+2 wall ricochet bank bounces on LMB Snap-Pop shots',
    badge: 'RICOCHET',
  },
  {
    id: 'hyper_focus',
    title: 'EXTENDED BULLET-TIME',
    desc: '+50% Focus Slow-Mo recharge speed & full Focus refill',
    badge: 'CHRONO',
  },
  {
    id: 'volatile_coolers',
    title: 'VOLATILE COOLERS',
    desc: '+50% Fizz Cooler blast radius & instant chain detonation',
    badge: 'BLAST',
  },
];

export type KillSource =
  | 'direct'
  | 'ricochet'
  | 'toothpick'
  | 'railgun'
  | 'parry'
  | 'cooler';

export type HitFeedbackKind =
  | 'normal'
  | 'armor_break'
  | 'armor_clang'
  | 'bank_kill'
  | 'kill'
  | 'parry';

export interface DamageResult {
  killed: boolean;
  armorBroken: boolean;
  armorClanged?: boolean;
}

export interface HitMeta {
  mode?: CorkMode;
  direction?: THREE.Vector3;
  isParried?: boolean;
}

export interface ProjectileTarget {
  id: string;
  /** Raycastable mesh/hitbox (bot group, player body collider, or toy) */
  mesh: THREE.Object3D;
  /** World-space center of torso for melee & aim-magnetism */
  getTargetCenter(out: THREE.Vector3): THREE.Vector3;
  isAlive(): boolean;
  onHit(
    isRicochet: boolean,
    hitPoint: THREE.Vector3,
    bounceCount: number,
    meta?: HitMeta
  ): DamageResult;
  role?: BotRole;
}

export interface MovementEvents {
  onJump?: () => void;
  onFlap?: () => void;
  onLand?: (impactSpeed: number) => void;
  onStep?: (isRush: boolean) => void;
  onSlide?: () => void;
  onAirDodge?: () => void;
  onAwningBounce?: (padId: string) => void;
  onWingGlideStart?: () => void;
}

export interface WeaponActionCallbacks {
  onFireCork: (
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    mode: 'snap' | 'railgun' | 'classic'
  ) => void;
  onToothpickStab: (origin: THREE.Vector3, direction: THREE.Vector3) => void;
  onRushStart?: () => void;
  onRushEnd?: () => void;
}

export interface WeaponViewmodelState {
  hasCork: boolean;
  isRush: boolean;
  isStabbing: boolean;
  stabProgress: number;
  moveSpeedRatio: number;
  isGrounded: boolean;
  bobPhase: number;
  fizzPressure: number;
  railgunCharge: number;
  isChargingRailgun: boolean;
  isGliding: boolean;
  wardrobeFinish?: WardrobeFinish;
  isInfraredActive?: boolean;
  focusSlowMoRatio?: number;
}

export interface IWeaponViewmodel {
  update(dt: number, state: WeaponViewmodelState): void;
  triggerFireKick(): void;
  triggerStab(): void;
  triggerReloadPop(): void;
  dispose(): void;
}

export interface DoveDebugSnapshot {
  active: boolean;
  pointerLocked: boolean;
  combatState: CombatState;
  mode: GameMode;
  screen: GameScreen;
  wave: number;
  waveRemaining: number;
  styleMultiplier: number;
  styleRank: string;
  player: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    yaw: number;
    pitch: number;
    fov: number;
    baseFov: number;
    isGrounded: boolean;
    feathers: number;
    hasCork: boolean;
    isRushActive: boolean;
    rushRemaining: number;
    fizzPressure: number;
    railgunCharge: number;
    isChargingRailgun: boolean;
    wingGlideRemaining: number;
    isGliding: boolean;
    focusSlowMoRemaining: number;
    isInfraredActive: boolean;
    worldTimeScale?: number;
    focusSlowMoRatio?: number;
  };
  bots: Array<{
    id: string;
    role: BotRole;
    x: number;
    y: number;
    z: number;
    feathers: number;
    isDead: boolean;
    isRushing: boolean;
  }>;
  activeCorks: number;
  score: number;
  kills: number;
  bankKills: number;
  districts?: DistrictId[];
  perkDraftActive?: boolean;
  activePerks?: FizzPerkId[];
  audio: {
    unlocked: boolean;
    muted: boolean;
    eventsPlayed: number;
    lastCue: string | null;
  };
}
