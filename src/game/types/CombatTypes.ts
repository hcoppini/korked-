import type * as THREE from 'three';
import type { DistrictId, WorldId } from './WorldTypes.js';

export type CombatState = 'LOADED' | 'IN_FLIGHT' | 'RUSH';
export type GameMode = 'survival' | 'classic';
export type GameScreen = 'title' | 'playing' | 'paused' | 'dead';
export type BotRole = 'runner' | 'lobber' | 'enforcer' | 'sniper';
export type RunnerTactic = 'chaser' | 'interceptor' | 'pincer';
export type CorkMode =
  | 'snap'
  | 'railgun'
  | 'classic'
  | 'enemy_orb'
  | 'sniper_bolt'
  | 'thrown_shiv'
  | 'shrapnel'
  | 'glacier_cryo'
  | 'prism_beam'
  | 'boss_spear'
  | 'boss_chakram';
export type WeaponSlot = 'popgun' | 'glacier' | 'prism' | 'shiv';
export type WardrobeFinish = 'rosso' | 'oro' | 'verde';
export type WardrobeCategory = 'popgun' | 'shiv' | 'wingBling';
export type PopgunVariantId =
  | 'classic_bottle'
  | 'crushed_soda_can'
  | 'taped_street_bottle'
  | 'champagne_cannon';
export type ShivVariantId =
  | 'classic_toothpick'
  | 'rusty_tin_shiv'
  | 'pretzel_stick'
  | 'bent_fork';
export type WingBlingId =
  | 'none'
  | 'bottle_cap_ring'
  | 'rubber_band_bracelet'
  | 'bread_crust_charm'
  | 'foil_cuff';
export type WardrobeItemId = PopgunVariantId | ShivVariantId | WingBlingId;

export interface WardrobeLoadout {
  popgun: PopgunVariantId;
  shiv: ShivVariantId;
  wingBling: WingBlingId;
}

export interface WardrobeItemMeta {
  id: WardrobeItemId;
  category: WardrobeCategory;
  name: string;
  tagline: string;
  swatchPrimary: string;
  swatchAccent: string;
  unlockedByDefault: boolean;
  unlockSource?: 'free' | 'coins' | 'rewarded_ad';
  unlockCost?: number;
  dioramaFinish?: WardrobeFinish;
}

export interface WeaponUpgradeStats {
  snapPopFireRateMult: number;
  snapPopSpreadCount: number;
  railgunBoreMult: number;
  focusRechargeMult: number;
  snapPopBonusBounces: number;
  coolerBlastMult: number;
}

export type KillstreakWeaponStats = WeaponUpgradeStats;

export type FizzPerkCategory = 'BALLISTICS' | 'SHIV' | 'AERIAL' | 'CHAOS';

export type FizzPerkId =
  | 'shrapnel_vintage'
  | 'pinball_wizard'
  | 'double_tap_uncork'
  | 'corkscrew_drill'
  | 'tavern_jackpot'
  | 'olive_skewer_dash'
  | 'sonic_uncork_parry'
  | 'throwing_toothpicks'
  | 'vampiric_aperitivo'
  | 'whirlwind_corkscrew'
  | 'meteor_dive_bomb'
  | 'breadcrumb_decoy'
  | 'jet_fizz_afterburner'
  | 'time_freeze_hang'
  | 'contagious_carbonation'
  | 'fizz_orb_vortex'
  | 'express_coolers'
  | 'golden_flock_frenzy'
  // Legacy v3 IDs kept in union until Phase 2 updates GameApp.ts switch cases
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
  category: FizzPerkCategory;
}

export const FIZZ_PERK_CATALOG: readonly FizzPerkCard[] = [
  // BALLISTICS
  {
    id: 'shrapnel_vintage',
    title: 'SHRAPNEL VINTAGE',
    desc: 'Railgun & wall-bank kills burst victims into 3 ricocheting mini-corks in a radial fan',
    badge: 'SHRAPNEL',
    category: 'BALLISTICS',
  },
  {
    id: 'pinball_wizard',
    title: 'PINBALL WIZARD',
    desc: 'Wall bounces grow corks +25% larger, +15% faster & +4° magnetism (max 8 Railgun bounces)',
    badge: 'PINBALL',
    category: 'BALLISTICS',
  },
  {
    id: 'double_tap_uncork',
    title: 'DOUBLE-TAP UNCORK',
    desc: 'Snap-Pop (LMB) fires a 2-cork V-split burst with +2 wall ricochet bounces',
    badge: 'V-SPLIT',
    category: 'BALLISTICS',
  },
  {
    id: 'corkscrew_drill',
    title: 'CORKSCREW DRILL',
    desc: 'Charged Railgun shots drill through Enforcer armor & blast a 5m pressure cone',
    badge: 'DRILL',
    category: 'BALLISTICS',
  },
  {
    id: 'tavern_jackpot',
    title: 'TAVERN JACKPOT',
    desc: 'Tavern Sign & Bumper banks split into 2 homing gold corks + emit a 5m brass stun ring',
    badge: 'JACKPOT',
    category: 'BALLISTICS',
  },
  // SHIV
  {
    id: 'olive_skewer_dash',
    title: 'OLIVE SKEWER DASH',
    desc: 'Toothpick lunges dash 2x farther, pierce multiple birds & reset cooldown on kill',
    badge: 'SKEWER',
    category: 'SHIV',
  },
  {
    id: 'sonic_uncork_parry',
    title: 'SONIC UNCORK PARRY',
    desc: 'Toothpick swings emit a 4.8m sonic cone deflecting all enemy projectiles as 2x seekers',
    badge: 'PARRY',
    category: 'SHIV',
  },
  {
    id: 'throwing_toothpicks',
    title: 'THROWING TOOTHPICKS',
    desc: 'Melee swings with no enemy in reach hurl a spectral 18m olive-toothpick javelin',
    badge: 'JAVELIN',
    category: 'SHIV',
  },
  {
    id: 'vampiric_aperitivo',
    title: 'VAMPIRIC APERITIVO',
    desc: 'Every 3rd melee or parry kill restores +1 Feather (up to 4/3 overheal) & 3s sprint',
    badge: 'VAMPIRIC',
    category: 'SHIV',
  },
  {
    id: 'whirlwind_corkscrew',
    title: 'WHIRLWIND CORKSCREW',
    desc: 'Melee while sliding or airborne spins a 360° feather-blade slash (3.8m radius)',
    badge: 'WHIRLWIND',
    category: 'SHIV',
  },
  // AERIAL
  {
    id: 'meteor_dive_bomb',
    title: 'METEOR DIVE-BOMB',
    desc: 'Crouch/Slide while airborne slams down, erupting a 5.5m fizzy geyser launching birds',
    badge: 'DIVE-BOMB',
    category: 'AERIAL',
  },
  {
    id: 'breadcrumb_decoy',
    title: 'EXPLOSIVE BAGUETTE DECOY',
    desc: 'Sliding drops a Golden Baguette decoy (6s CD) that taunts birds for 2.2s then detonates',
    badge: 'DECOY',
    category: 'AERIAL',
  },
  {
    id: 'jet_fizz_afterburner',
    title: 'JET-FIZZ AFTERBURNER',
    desc: '+2 extra mid-air flaps (3 total); flaps & awning bounces vent a fizzy blast below you',
    badge: 'AFTERBURNER',
    category: 'AERIAL',
  },
  {
    id: 'time_freeze_hang',
    title: 'CHRONO PERCH',
    desc: 'Holding RMB while airborne slows time to 0.12x & refunds +0.9s Focus per air kill',
    badge: 'CHRONO',
    category: 'AERIAL',
  },
  // CHAOS
  {
    id: 'contagious_carbonation',
    title: 'CONTAGIOUS CARBONATION',
    desc: 'Snap-Pop & melee hits carbonate birds; kills explode in a 4.5m chain pop',
    badge: 'CHAIN POP',
    category: 'CHAOS',
  },
  {
    id: 'fizz_orb_vortex',
    title: 'FIZZ-ORB BLACK HOLE',
    desc: 'Shooting an enemy orb spawns a 2.0s Gravity Fizz Vortex pulling birds before blasting',
    badge: 'VORTEX',
    category: 'CHAOS',
  },
  {
    id: 'express_coolers',
    title: 'KEG DELIVERY',
    desc: 'Fizz Coolers respawn 3x faster (4s) with +60% blast; every 4th kill drops a Mini Keg',
    badge: 'KEG',
    category: 'CHAOS',
  },
  {
    id: 'golden_flock_frenzy',
    title: 'GOLDEN RESERVE',
    desc: 'Golden Feathers pull from 3x distance & grant 3.5s Bottomless Fizz (0% Snap-Pop cost)',
    badge: 'RESERVE',
    category: 'CHAOS',
  },
];

export type KillSource =
  | 'direct'
  | 'ricochet'
  | 'toothpick'
  | 'railgun'
  | 'parry'
  | 'cooler';

export type EnvironmentalKillKind = 'canal' | 'chandelier' | 'bell' | 'prism';

export type PerkRank = 1 | 2;

export interface EquippedPerk {
  id: FizzPerkId;
  rank: PerkRank;
}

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
  onToothpickStab: (
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    isWhirlwind?: boolean
  ) => void;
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
  wardrobeLoadout?: WardrobeLoadout;
  isInfraredActive?: boolean;
  focusSlowMoRatio?: number;
  weaponSlot?: WeaponSlot;
  isWingBraking?: boolean;
  parryFlash?: number;
}

export interface IWeaponViewmodel {
  update(dt: number, state: WeaponViewmodelState): void;
  triggerFireKick(): void;
  triggerStab(): void;
  triggerReloadPop(): void;
  triggerParrySlap?(): void;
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
    maxFeathers: number;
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
    weaponSlot?: WeaponSlot;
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
  weaponSlot?: WeaponSlot;
  checkpointWave?: number;
  isIntermission?: boolean;
  worldId?: WorldId;
  perkRanks?: Record<string, number>;
  reviveAvailable?: boolean;
  breadcrumbs?: number;
  audio: {
    unlocked: boolean;
    muted: boolean;
    eventsPlayed: number;
    lastCue: string | null;
  };
}
