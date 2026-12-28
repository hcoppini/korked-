import * as THREE from 'three';
import {
  Renderer,
  RENDER_LAYER_LOCAL_PLAYER_3P,
} from '../engine/renderer/Renderer.js';
import { InputManager } from '../engine/input/InputManager.js';
import { audioSynth } from '../engine/audio/AudioSynth.js';
import { rewardedAdService } from '../engine/ads/RewardedAdService.js';
import { pokiService } from '../engine/poki/PokiService.js';
import {
  AlleyLevel,
  type FizzCoolerToy,
  getHazardLaunchDir,
  getNearestDryBankPoint,
  shouldTriggerCanalDunk,
} from './world/AlleyLevel.js';
import { VENICE_MAP_BLUEPRINT } from './world/VeniceMapBlueprint.js';
import {
  PARIS_MAP_BLUEPRINT,
  createParisLandmarkGroup,
} from './world/ParisMapBlueprint.js';
import {
  NEW_YORK_MAP_BLUEPRINT,
  createNewYorkLandmarkGroup,
} from './world/NewYorkMapBlueprint.js';
import { getBlueprintByMapId } from './world/DuelMapBlueprints.js';
import { MultiplayerController } from './multiplayer/MultiplayerController.js';
import { MultiplayerUI } from './ui/MultiplayerUI.js';
import {
  MP_MODE_META,
  type HeadwearId,
  type MpMapId,
  type MpRoomSnapshot,
  type MpSpawnAssignment,
  type MpWardrobeSync,
  type MpWeaponSlot,
  type PlumageId,
} from '../shared/MultiplayerTypes.js';
import { Player } from './entities/Player.js';
import { Bot, type ThermalHighlightState } from './entities/Bot.js';
import {
  BossBot,
  type BossBreedId,
  type BossShockwaveEvent,
} from './entities/BossBot.js';
import { CorkProjectile, type CorkPreviewStep } from './entities/CorkProjectile.js';
import { GoldenFeather } from './entities/GoldenFeather.js';
import { ParticleSystem } from './vfx/ParticleSystem.js';
import {
  WeaponViewmodel,
  createPlayerWorldModel,
  type PlayerWorldModelHandle,
} from './combat/WeaponViewmodel.js';
import { BossArenaEffects } from './world/BossArenaEffects.js';
import {
  isBrokenHaloUnlocked,
  triggerArchangelKillShockwave,
  triggerGlacierShatter as triggerBossGlacierShatter,
  unlockBrokenHalo,
} from './combat/BossDropAbilities.js';
import {
  HUD,
  type BossHudIndicator,
  type DraftCardView,
  type StragglerIndicator,
  type WaveMutatorHudInfo,
} from './ui/HUD.js';
import {
  DEFAULT_WARDROBE_LOADOUT,
  GameConfig,
  WARDROBE_CATALOG,
  resolveDioramaFinish,
} from './config/GameConfig.js';
import {
  FIZZ_PERK_CATALOG,
  type BotRole,
  type CorkMode,
  type DamageResult,
  type DoveDebugSnapshot,
  type EquippedPerk,
  type FizzPerkCard,
  type FizzPerkId,
  type GameMode,
  type GameScreen,
  type HitFeedbackKind,
  type HitMeta,
  type KillSource,
  type PopgunVariantId,
  type ProjectileTarget,
  type ShivVariantId,
  type WardrobeFinish,
  type WardrobeItemId,
  type WardrobeLoadout,
  type WeaponSlot,
  type WingBlingId,
} from './types/CombatTypes.js';
import type {
  BorderEdge,
  DistrictId,
  PerimeterGateSpawn,
  WorldGridBlueprint,
  WorldId,
} from './types/WorldTypes.js';

declare global {
  interface Window {
    __DOVE_STATE__?: DoveDebugSnapshot;
    __CORKED_STATE__?: DoveDebugSnapshot;
  }
}

const SENS_STORAGE_KEY = 'dove.sensitivity';
const MUTE_STORAGE_KEY = 'dove.muted';
const FOV_STORAGE_KEY = 'dove.fov';
const VOL_STORAGE_KEY = 'dove.volume';
const WARDROBE_STORAGE_KEY = 'dove.wardrobe';
const WARDROBE_LOADOUT_STORAGE_KEY = 'dove.wardrobe.v2';
const META_STORAGE_KEY = 'dove.meta';
const MP_NICKNAME_STORAGE_KEY = 'dove.mp.nickname';
const WARMUP_DONE_STORAGE_KEY = 'corked.warmupDone';

/** Simulation time-scale applied to the world (not player camera) during kill hit-stop. */
const HIT_STOP_TIME_SCALE = 0.08;
const MAX_PREVIEW_POOL = 10;

const KILL_SCORE: Record<KillSource, number> = {
  direct: 100,
  ricochet: 200,
  railgun: 250,
  toothpick: 125,
  parry: 300,
  cooler: 175,
};

const KILL_TEXT: Record<KillSource, (pts: number) => string> = {
  direct: (pts) => `SNAP POP +${pts}`,
  ricochet: (pts) => `BANK SHOT +${pts}`,
  railgun: (pts) => `RAILGUN COLLATERAL +${pts}`,
  toothpick: (pts) => `SHIV RE-PRESSURIZE +${pts}`,
  parry: (pts) => `CORK PARRY +${pts}`,
  cooler: (pts) => `FIZZ COOLER BLAST +${pts}`,
};

const STYLE_RANKS = ['STRADA', 'FIZZY', 'BANKED', 'VELOCITA', 'UNCORKED!'] as const;

type WaveMutatorId =
  | 'low_grav_bounce'
  | 'pinball_overcharge'
  | 'turbo_fever'
  | 'keg_blitz'
  | 'bread_ambush';

interface WaveMutatorMeta extends WaveMutatorHudInfo {
  id: WaveMutatorId;
}

const WAVE_MUTATORS: readonly WaveMutatorMeta[] = [
  {
    id: 'low_grav_bounce',
    name: 'LOW-GRAV BOUNCE',
    effect: 'Moon gravity! Higher jumps, awning launches & floaty pigeons',
    accentColor: '#38bdf8',
  },
  {
    id: 'pinball_overcharge',
    name: 'PINBALL OVERCHARGE',
    effect: '+2 bounces on all shots, faster corks & 2x Style Heat',
    accentColor: '#ffd32a',
  },
  {
    id: 'turbo_fever',
    name: 'TURBO FEVER',
    effect: '+18% move speed, rapid Fizz refill & +30% score',
    accentColor: '#f97316',
  },
  {
    id: 'keg_blitz',
    name: 'KEG BLITZ',
    effect: '+50% cooler blasts, 2x cooler respawn & extra Kegs',
    accentColor: '#34d399',
  },
  {
    id: 'bread_ambush',
    name: 'BREAD AMBUSH',
    effect: 'Double Golden Feather drops & aggressive flankers',
    accentColor: '#f59e0b',
  },
];

// Scratch objects (zero hot-loop allocations)
const _toBot = new THREE.Vector3();
const _botCenter = new THREE.Vector3();
const _losDir = new THREE.Vector3();
const _losRay = new THREE.Raycaster();
const _burstPos = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _wallNormal = new THREE.Vector3();
const _segStart = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _muzzleStart = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _xAxis = new THREE.Vector3(1, 0, 0);
const _yAxis = new THREE.Vector3(0, 1, 0);
const _botPositions: THREE.Vector3[] = [];
const _combinedTargets: ProjectileTarget[] = [];
const _emptyTargetIdSet = new Set<string>();
const _lockedOrbSet = new Set<CorkProjectile>();
const _previewSteps: CorkPreviewStep[] = Array.from({ length: MAX_PREVIEW_POOL }, () => ({
  segStart: new THREE.Vector3(),
  segEnd: new THREE.Vector3(),
  hasHit: false,
  hitPoint: new THREE.Vector3(),
  hitNormal: new THREE.Vector3(),
  isFloorSkim: false,
}));
const _threatAngles: number[] = [];
const _threatIntensities: number[] = [];
const _orbPos = new THREE.Vector3();
const _toOrb = new THREE.Vector3();
const _stragglerWorld = new THREE.Vector3();
const _stragglerCam = new THREE.Vector3();
const _stragglerNdc = new THREE.Vector3();
const _stragglerIndicators: StragglerIndicator[] = Array.from({ length: 3 }, () => ({
  screenX: 0.5,
  screenY: 0.5,
  angleRad: 0,
  distanceMeters: 0,
  isOffscreen: false,
}));
const _bossIntroStartPos = new THREE.Vector3();
const _bossIntroLandingPos = new THREE.Vector3();
const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

interface GroundFizzWave {
  origin: THREE.Vector3;
  radius: number;
  maxRadius: number;
  speed: number;
  hasHitPlayer: boolean;
  isEnemyHazard: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

interface MetaProgress {
  breadcrumbs: number;
  crowns: number;
  unlockedWorlds: WorldId[];
  glacierUnlocked?: boolean;
  prismUnlocked?: boolean;
  archangelBeaten?: boolean;
}

interface BaguetteDecoy {
  position: THREE.Vector3;
  timer: number;
  mesh: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
}

interface FizzVortex {
  position: THREE.Vector3;
  timer: number;
  mesh: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
}

interface MiniKeg {
  id: string;
  position: THREE.Vector3;
  mesh: THREE.Group;
  hitProxy: THREE.Mesh;
  alive: boolean;
  target: ProjectileTarget;
}

interface ArchitecturalSpawn {
  pos: THREE.Vector3;
  district: DistrictId;
}

interface SniperPerch {
  pos: THREE.Vector3;
  bounds: THREE.Box3;
  district: DistrictId;
}

interface CoolerThermalEntry {
  mat: THREE.MeshBasicMaterial | THREE.MeshLambertMaterial | THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  baseEmissive: THREE.Color | null;
  baseEmissiveIntensity: number;
  state: ThermalHighlightState;
}

const _waveOriginKnee = new THREE.Vector3();
const _playerKnee = new THREE.Vector3();
const _districtQueryPt = new THREE.Vector3();
const _heatDistrictSet = new Set<DistrictId>();
const _tmpPerkDir = new THREE.Vector3();
const _tmpPerkPos = new THREE.Vector3();

// Shared lazy-cached geometries/materials for perk-spawned world props (zero GPU leak)
let _kegBodyGeo: THREE.CylinderGeometry | null = null;
let _kegBandGeo: THREE.TorusGeometry | null = null;
let _kegCapGeo: THREE.CylinderGeometry | null = null;
let _kegProxyGeo: THREE.CylinderGeometry | null = null;
let _kegBodyMat: THREE.MeshLambertMaterial | null = null;
let _kegBandMat: THREE.MeshLambertMaterial | null = null;
let _kegCapMat: THREE.MeshBasicMaterial | null = null;
let _kegProxyMat: THREE.MeshBasicMaterial | null = null;

let _baguetteGeo: THREE.CylinderGeometry | null = null;
let _baguetteStripeGeo: THREE.TorusGeometry | null = null;
let _baguetteMat: THREE.MeshLambertMaterial | null = null;
let _baguetteStripeMat: THREE.MeshLambertMaterial | null = null;

let _vortexCoreGeo: THREE.SphereGeometry | null = null;
let _vortexSwirlGeo: THREE.TorusGeometry | null = null;
let _vortexCoreMat: THREE.MeshBasicMaterial | null = null;

function ensurePerkPropAssets() {
  if (!_kegBodyGeo) {
    _kegBodyGeo = new THREE.CylinderGeometry(0.28, 0.25, 0.56, 10);
    _kegBandGeo = new THREE.TorusGeometry(0.275, 0.024, 6, 12);
    _kegBandGeo.rotateX(Math.PI / 2);
    _kegCapGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.1, 8);
    _kegProxyGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.75, 8);
    _kegBodyMat = new THREE.MeshLambertMaterial({ color: 0x166534 });
    _kegBandMat = new THREE.MeshLambertMaterial({ color: 0xf59e0b });
    _kegCapMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
    _kegProxyMat = new THREE.MeshBasicMaterial({ visible: false });
  }
  if (!_baguetteGeo) {
    _baguetteGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.72, 9);
    _baguetteGeo.rotateZ(Math.PI / 2);
    _baguetteStripeGeo = new THREE.TorusGeometry(0.112, 0.014, 5, 10);
    _baguetteStripeGeo.rotateY(Math.PI / 2);
    _baguetteMat = new THREE.MeshLambertMaterial({
      color: 0xf59e0b,
      emissive: 0xb45309,
      emissiveIntensity: 0.45,
    });
    _baguetteStripeMat = new THREE.MeshLambertMaterial({ color: 0xfef3c7 });
  }
  if (!_vortexCoreGeo) {
    _vortexCoreGeo = new THREE.SphereGeometry(0.38, 12, 10);
    _vortexSwirlGeo = new THREE.TorusGeometry(0.95, 0.065, 8, 22);
    _vortexSwirlGeo.rotateX(Math.PI / 2);
    _vortexCoreMat = new THREE.MeshBasicMaterial({
      color: 0x111827,
    });
  }
  return {
    kegBodyGeo: _kegBodyGeo!,
    kegBandGeo: _kegBandGeo!,
    kegCapGeo: _kegCapGeo!,
    kegProxyGeo: _kegProxyGeo!,
    kegBodyMat: _kegBodyMat!,
    kegBandMat: _kegBandMat!,
    kegCapMat: _kegCapMat!,
    kegProxyMat: _kegProxyMat!,
    baguetteGeo: _baguetteGeo!,
    baguetteStripeGeo: _baguetteStripeGeo!,
    baguetteMat: _baguetteMat!,
    baguetteStripeMat: _baguetteStripeMat!,
    vortexCoreGeo: _vortexCoreGeo!,
    vortexSwirlGeo: _vortexSwirlGeo!,
    vortexCoreMat: _vortexCoreMat!,
  };
}

export class GameApp {
  private readonly renderer: Renderer;
  private readonly input: InputManager;
  private readonly level: AlleyLevel;
  private readonly particles: ParticleSystem;
  private readonly viewmodel: WeaponViewmodel;
  private readonly playerWorldModel: PlayerWorldModelHandle;
  private readonly player: Player;
  private readonly playerTarget: ProjectileTarget;
  private readonly hud: HUD;
  private mpController!: MultiplayerController;
  private mpUI!: MultiplayerUI;
  private isMultiplayerSession = false;
  private mpNickname = 'Pigeon';
  private mpSpectatorAngle = 0;
  private readonly mpRemoteCorks: CorkProjectile[] = [];
  private parisLandmarkGroup: THREE.Group | null = null;
  private newYorkLandmarkGroup: THREE.Group | null = null;
  private archangelSkyArenaGroup: THREE.Group | null = null;
  private archangelSkyArenaMounted = false;
  private readonly archangelSkyArenaColliderMeshes: THREE.Object3D[] = [];
  private readonly archangelSkyArenaBankMeshes: THREE.Object3D[] = [];
  private readonly archangelSkyArenaBoxIds = new Set<string>();
  private readonly archangelSkyArenaClouds: THREE.Group[] = [];
  private archangelSkyArenaSavedCeilingY = 19.0;
  private readonly minorAngelBotIds = new Set<string>();
  private minorAngelHaloGeo: THREE.TorusGeometry | null = null;
  private minorAngelWingGeo: THREE.BoxGeometry | null = null;
  private minorAngelGoldMat: THREE.MeshLambertMaterial | null = null;
  private minorAngelIvoryMat: THREE.MeshLambertMaterial | null = null;

  private readonly playerCorks: CorkProjectile[] = [];
  private readonly botCorks: CorkProjectile[] = [];
  private readonly bots: Bot[] = [];
  private readonly botTargets: ProjectileTarget[] = [];
  private readonly activeBosses: BossBot[] = [];
  private readonly handledDeadBossIds: Set<string> = new Set();
  private waveBossInitialCount = 0;
  private waveBossTotalMaxHp = 0;
  private readonly coolerTargets: ProjectileTarget[] = [];
  private readonly goldenFeathers: GoldenFeather[] = [];
  private readonly activeAttackTokens: Set<string> = new Set();
  private readonly currentPackBotIds: Set<string> = new Set();
  private readonly fizzWaves: GroundFizzWave[] = [];
  private readonly fizzWaveGeo: THREE.RingGeometry;
  private alleyDoorwaySpawns: ArchitecturalSpawn[] = [];
  private balconySpawns: ArchitecturalSpawn[] = [];
  private sniperPerches: SniperPerch[] = [];
  private spawnAnchorsBuilt = false;
  private perkDraftChoices: DraftCardView[] = [];
  private equippedPerks: EquippedPerk[] = [];
  private activePerks: FizzPerkId[] = [];
  private pendingSwapCard: FizzPerkCard | null = null;
  private perkBannerTimeoutId: number | null = null;
  private currentWorldId: WorldId = 'venice';
  private selectedStartWorld: WorldId = 'venice';
  private metaBreadcrumbs = 0;
  private metaCrowns = 0;
  private unlockedWorlds: WorldId[] = ['venice'];
  private glacierUnlocked = false;
  private prismUnlocked = false;
  private archangelBeaten = false;
  private reviveUsedThisRun = false;
  private readonly botKnockbackVels = new Map<string, THREE.Vector3>();
  private readonly botLastPlayerHitSec = new Map<string, number>();
  private elapsedRunSec = 1.0;
  private lastGoldProcFeedbackSec = -10;
  private lastUnlockedBottleCount = 1;
  private isAwaitingPerkPick = false;
  private isIntermission = false;
  private waveClearProcessed = false;
  private waveStartGraceTimer = 0;
  private waveSpawnTimer = 0;
  private perimeterEdgeCursor = 0;
  private vampiricKillCounter = 0;
  private kegKillCounter = 0;
  private miniKegSerial = 0;
  private decoyCooldownTimer = 0;
  private readonly baguetteDecoys: BaguetteDecoy[] = [];
  private readonly fizzVortices: FizzVortex[] = [];
  private readonly miniKegs: MiniKeg[] = [];
  private readonly stunnedBots = new Map<string, number>();
  private readonly frozenBots = new Map<string, number>();
  private readonly homingCorks = new Set<CorkProjectile>();
  private readonly chainPoppedBotIds = new Set<string>();
  private chainPopDepth = 0;
  private fizzPopShockwaveDepth = 0;
  private lastKillRunSec = -10;
  private multiKillCount = 0;
  private cameraShakeTimer = 0;
  private cameraShakeDuration = 0;
  private cameraShakeAmp = 0;
  private readonly pendingCoolerChains: Array<{
    delay: number;
    cooler?: FizzCoolerToy;
    keg?: MiniKeg;
  }> = [];
  private lastWeaponSlot: WeaponSlot = 'popgun';
  private lastQuickShivReady = true;
  private lastFireSfxTimeMs = -1;
  private lastFireSfxMode = '';
  private lastSeltzerSfxTimeMs = -1;
  private seltzerSfxBurstIndex = 0;

  // Up to 5-bounce ricochet preview rings, dashed lines & CS2-style final impact marker
  private readonly previewRings: THREE.Mesh[] = [];
  private readonly previewLines: THREE.Line[] = [];
  private readonly previewRingMats: THREE.MeshBasicMaterial[] = [];
  private readonly previewLineMats: THREE.LineDashedMaterial[] = [];
  private readonly previewEndMarker: THREE.Group;
  private readonly previewEndXMat: THREE.MeshBasicMaterial;
  private readonly previewEndRingMat: THREE.MeshBasicMaterial;
  private readonly previewEndInnerMat: THREE.MeshBasicMaterial;
  private readonly warmupBankMarker: THREE.Group;
  private readonly coolerThermalMap = new Map<string, CoolerThermalEntry[]>();

  private gameMode: GameMode = 'survival';
  private screen: GameScreen = 'title';
  private wardrobeFinish: WardrobeFinish = 'rosso';
  private wardrobeLoadout: WardrobeLoadout = { ...DEFAULT_WARDROBE_LOADOUT };
  private unlockedWardrobeIds: WardrobeItemId[] = WARDROBE_CATALOG.filter(
    (item) => item.unlockedByDefault
  ).map((item) => item.id);

  private score = 0;
  private kills = 0;
  private bankKills = 0;
  private wave = 1;
  private waveTotalToSpawn = 0;
  private waveSpawnedCount = 0;
  private waveIntermissionTimer = 0;
  private pendingInitialSquadCount = 0;

  private readonly baseRicochetDamage = GameConfig.combat.ricochetDamage;
  private readonly basePlayerSpeed = GameConfig.player.baseSpeed;
  private readonly basePlayerGravity = GameConfig.player.gravity;
  private readonly baseWingGlideGravity = GameConfig.player.wingGlideGravity;
  private readonly baseJumpForce = GameConfig.player.jumpForce;
  private readonly baseFlapForce = GameConfig.player.flapForce;
  private readonly baseAwningBounceVelY = GameConfig.player.awningBounceVelY;
  private readonly baseCorkSpeed = GameConfig.combat.corkSpeed;
  private readonly baseSnapPopSpeed = GameConfig.combat.snapPopSpeed;
  private readonly baseRailgunSpeed = GameConfig.combat.railgunSpeed;
  private readonly baseMaxBounces = GameConfig.combat.maxBounces;
  private readonly baseSnapPopMaxBounces = GameConfig.combat.snapPopMaxBounces;
  private readonly baseRailgunMaxBounces = GameConfig.combat.railgunMaxBounces;
  private readonly baseCoolerBlastRadius = GameConfig.combat.coolerBlastRadius;
  private readonly baseCoolerRespawnSec = GameConfig.combat.coolerRespawnSec;
  private activeMutator: WaveMutatorMeta | null = null;
  private lastMutatorId: WaveMutatorId | null = null;
  private readonly mutatorKegIds = new Set<string>();
  private breadAmbushKillCounter = 0;
  private isSpawningDoubleFeather = false;

  private styleHeat = 0; // 0..100
  private styleMultiplier = 1;
  private maxStyleReached = 1;
  private isGoldLockActive = false;

  private isGameOver = false;
  private botSerial = 0;
  private hitStopTimer = 0;
  private lastFocusTimeScale = 1.0;
  private readonly bossArenaEffects = new BossArenaEffects();
  private lastTime = 0;
  private dioramaAngle = 0.4;
  private canalWadeSplashTimer = 0;
  private wasActive = false;
  private wasChargingRailgun = false;
  private railgunMinDingPlayed = false;
  private railgunFullDingPlayed = false;
  private lastDryFireSfxMs = -1;
  private lastFeathersShown = -1;
  private activeRagdolls: Array<{
    group: THREE.Group;
    vx: number;
    vy: number;
    vz: number;
    rx: number;
    ry: number;
    rz: number;
    life: number;
    bounced: boolean;
    squash: number;
  }> = [];

  // Boss intro cutscene state machine
  private bossIntroActive = false;
  private bossIntroElapsed = 0;
  private bossIntroDuration = 2.4;
  private bossIntroBosses: BossBot[] = [];
  private bossIntroLanded = false;
  private bossIntroSavedYaw = 0;
  private bossIntroSavedPitch = 0;
  private readonly bossIntroSavedPos = new THREE.Vector3();
  private readonly bossIntroSavedLookAt = new THREE.Vector3();
  private readonly bossIntroHeroCamPos = new THREE.Vector3();
  private readonly bossIntroHeroLookAt = new THREE.Vector3();
  private bossIntroFlavor: WorldId | 'archangel' = 'venice';
  private bossIntroKicker = '';
  private bossIntroShakeTimer = 0;
  private bossIntroJustSkippedTimer = 0;
  private bossIntroSavedFizz = 100;
  private bossIntroSavedHasCork = true;
  private ascensionLightBeamMesh: THREE.Mesh | null = null;
  private ascensionLightBeamMat: THREE.MeshBasicMaterial | null = null;
  private readonly ascensionPlayerStartPos = new THREE.Vector3();

  // Boss Defeat Reward Showcase state machine
  private bossRewardActive = false;
  private bossRewardTimer = 0;
  private bossRewardElapsed = 0;
  private bossRewardPendingWave = 0;
  private bossRewardPendingDraft = false;
  private bossRewardWasArchangel = false;

  // Intro Fly-In cutscene state machine (2.6s, skippable)
  private introFlyInActive = false;
  private introFlyInElapsed = 0;
  private readonly introFlyInDuration = 2.6;
  private introFlyInJustSkippedTimer = 0;
  private introFlyInSavedYaw = 0;
  private introFlyInSavedPitch = 0;
  private readonly introFlyInStartPos = new THREE.Vector3();
  private readonly introFlyInLookAt = new THREE.Vector3();
  private readonly introFlyInShoulderPos = new THREE.Vector3();
  private readonly introFlyInEndLookAt = new THREE.Vector3();

  // Anime World-Transition cutscene state machine (~3.0s, skippable)
  private worldTransitionActive = false;
  private worldTransitionElapsed = 0;
  private readonly worldTransitionDuration = 3.0;
  private worldTransitionJustSkippedTimer = 0;
  private worldTransitionNextBlueprint: WorldGridBlueprint | null = null;
  private worldTransitionPendingWave = 0;
  private worldTransitionPendingGrace = 0;
  private worldTransitionPendingAnnounce = true;
  private worldTransitionBlueprintApplied = false;
  private worldTransitionSlamTriggered = false;
  private worldTransitionLaunchBurstDone = false;
  private worldTransitionNextTrailSec = 0;
  private worldTransitionShakeTimer = 0;
  private worldTransitionSavedYaw = 0;
  private worldTransitionSavedPitch = 0;
  private readonly worldTransitionStartPos = new THREE.Vector3();
  private readonly worldTransitionDestPos = new THREE.Vector3();

  // Environmental freeze / thaw state
  private waterFreezeCurrent = 0;
  private waterFreezeTarget = 0;

  // Admin Mode cheat code — toggles immortality & debug wave/explore controls (DEV only)
  private adminModeEnabled = false;
  private adminExploreMode = false;
  private adminCodeBuffer = '';
  private readonly handleAdminCodeKeyDown = (e: KeyboardEvent): void => {
    if (!import.meta.env.DEV) return;
    const adminCheatCode = 'adminhcoppini';
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      (e.target instanceof HTMLElement && e.target.isContentEditable)
    ) {
      return;
    }

    // Admin hotkeys when Admin Mode is active during gameplay
    if (this.adminModeEnabled && this.screen === 'playing' && !this.isGameOver) {
      if (e.code === 'ArrowRight') {
        e.preventDefault();
        this.adminJumpToWave(Math.max(1, this.wave + 1));
        return;
      }
      if (e.code === 'ArrowLeft') {
        e.preventDefault();
        this.adminJumpToWave(Math.max(1, this.wave - 1));
        return;
      }
      if (e.code === 'ArrowDown') {
        e.preventDefault();
        this.adminClearBirdsForExplore();
        return;
      }
    }

    if (typeof e.key !== 'string' || e.key.length !== 1 || !/^[a-zA-Z]$/.test(e.key)) {
      return;
    }
    this.adminCodeBuffer = (this.adminCodeBuffer + e.key.toLowerCase()).slice(
      -adminCheatCode.length
    );
    if (this.adminCodeBuffer === adminCheatCode) {
      this.adminCodeBuffer = '';
      this.adminModeEnabled = !this.adminModeEnabled;
      if (this.adminModeEnabled) {
        this.player.feathers = Math.max(this.player.feathers, GameConfig.player.maxFeathers);
        this.syncHudFeathers();
        audioSynth.playGoldUpgradeProc();
        this.hud.showGoldProcFlash('ADMIN IMMORTAL');
        this.showStatusBanner('ADMIN ON • [←/→] WAVE • [↓] EXPLORE', 3200);
      } else {
        this.adminExploreMode = false;
        this.showStatusBanner('ADMIN MODE: OFF', 1800);
      }
    }
  };

  private adminJumpToWave(targetWave: number): void {
    const nextWave = Math.max(1, targetWave);
    this.adminExploreMode = false;
    this.cancelIntroFlyIn();
    this.cancelWorldTransitionCutscene();
    this.cancelBossIntroCutscene();
    this.bossRewardActive = false;
    this.hud.showBossRewardOverlay(false);
    this.unmountArchangelSkyArena();
    this.isAwaitingPerkPick = false;
    this.pendingSwapCard = null;
    this.hud.hidePerkDraft();
    this.isIntermission = false;
    this.waveClearProcessed = false;
    this.clearArenaEntities();

    const targetBlueprint = this.getWorldBlueprintForWave(nextWave);
    const switched = this.applyWorldBlueprint(targetBlueprint);
    if (switched) {
      const safePos = this.getPlayerSafeSpawnPos();
      this.player.position.set(safePos.x, safePos.y + GameConfig.player.cameraHeight, safePos.z);
      this.player.velocity.set(0, 0, 0);
    }

    this.player.reloadInstant();
    this.startWave(nextWave, true, 0);
    audioSynth.playPerkSelect();
    this.showStatusBanner(`ADMIN: WAVE ${nextWave} (${targetBlueprint.title})`, 1800);
  }

  private adminClearBirdsForExplore(): void {
    this.adminExploreMode = true;
    this.cancelIntroFlyIn();
    this.cancelWorldTransitionCutscene();
    this.cancelBossIntroCutscene();
    this.bossRewardActive = false;
    this.hud.showBossRewardOverlay(false);
    this.unmountArchangelSkyArena();
    this.isAwaitingPerkPick = false;
    this.pendingSwapCard = null;
    this.hud.hidePerkDraft();
    this.clearArenaEntities();
    this.waveSpawnedCount = this.waveTotalToSpawn;
    this.renderer.setEnvironmentFreezeState('normal');
    this.waterFreezeTarget = 0;
    this.particles.setSnowIntensity(0);
    audioSynth.playPerkSelect();
    this.showStatusBanner('ADMIN: EXPLORE MODE (BIRDS CLEARED • [←/→] WAVES)', 2800);
  }

  // Death cam state
  private deathCamElapsed = 0;
  private deathCamYaw = 0;
  private isDisposed = false;

  // Scratch vectors & indicator objects for cinematics, Boss HUD, and water dry-bank hops
  private readonly _bossHudIndicator: BossHudIndicator = {
    screenX: 0.5,
    screenY: 0.5,
    angleRad: 0,
    isOffscreen: false,
    distanceMeters: 0,
  };
  private readonly _dryBankPos = new THREE.Vector3();
  private readonly _cutsceneCamPos = new THREE.Vector3();
  private readonly _cutsceneLookPos = new THREE.Vector3();

  constructor(container: HTMLElement) {
    this.renderer = new Renderer(container);
    this.input = new InputManager(container);
    this.hud = new HUD();
    this.level = new AlleyLevel(this.renderer.scene, VENICE_MAP_BLUEPRINT);
    this.renderer.applyAtmosphere(VENICE_MAP_BLUEPRINT.atmosphere, VENICE_MAP_BLUEPRINT.id);
    this.particles = new ParticleSystem(this.renderer.scene);
    this.viewmodel = new WeaponViewmodel(this.renderer.camera);
    this.playerWorldModel = createPlayerWorldModel(
      this.wardrobeLoadout,
      this.wardrobeFinish
    );
    this.playerWorldModel.setLayer(RENDER_LAYER_LOCAL_PLAYER_3P);
    this.playerWorldModel.group.visible = false;
    this.renderer.scene.add(this.playerWorldModel.group);
    this.fizzWaveGeo = new THREE.RingGeometry(0.76, 1.0, 36);
    this.fizzWaveGeo.rotateX(-Math.PI / 2);

    this.rebuildCoolerTargets();

    this.player = new Player(this.renderer.camera, this.renderer.scene, this.input, {
      viewmodel: this.viewmodel,
      callbacks: {
        onFireCork: (origin, dir, mode) => {
          this.hud.pulseCrosshairBloom(
            mode === 'railgun' || mode === 'archangel' ? 12 : 7
          );
          this.hud.triggerMugshotMood('firing', 160);
          this.spawnPlayerCork(origin, dir, mode);
        },
        onToothpickStab: (origin, dir, isWhirlwind) => {
          this.hud.pulseCrosshairBloom(9);
          this.hud.triggerMugshotMood('firing', 160);
          this.handleToothpickStab(origin, dir, isWhirlwind);
        },
        onRushStart: () => audioSynth.playRushStart(),
        onRushEnd: () => audioSynth.playReload(),
      },
      events: {
        onJump: () => {
          if (this.activeMutator?.id === 'low_grav_bounce') {
            this.player.velocity.y = Math.max(
              this.player.velocity.y,
              GameConfig.player.jumpForce
            );
          }
          audioSynth.playJump();
        },
        onFlap: () => {
          if (this.activeMutator?.id === 'low_grav_bounce') {
            this.player.velocity.y = Math.max(
              this.player.velocity.y,
              GameConfig.player.flapForce
            );
          }
          audioSynth.playFlap();
          _burstPos.copy(this.player.position);
          _burstPos.y -= GameConfig.player.cameraHeight * 0.6;
          this.particles.emitFeatherBurst(_burstPos, 4);
        },
        onLand: (impactSpeed) =>
          audioSynth.playLand(Math.min(1.5, impactSpeed / GameConfig.player.jumpForce)),
        onStep: (isRush) => {
          const footY = this.player.position.y - GameConfig.player.cameraHeight;
          const inWater = this.currentWorldId === 'venice' && footY < -0.24;
          audioSynth.playFootstep(isRush, inWater);
        },
        onSlide: () => {
          audioSynth.playSlide();
          this.trySpawnBaguetteDecoy();
        },
        onAirDodge: () => audioSynth.playAirDodge(),
        onAwningBounce: (padId) => {
          audioSynth.playAwningBounce();
          this.level.triggerAwningBounce(padId);
          this.addStyleHeat(12);
        },
        onWingGlideStart: () => audioSynth.playFlap(),
        onDiveBombSlam: (pos) => this.handleDiveBombSlam(pos),
        onAfterburnerBlast: (pos) => this.handleAfterburnerBlast(pos),
      },
    });

    // Build trajectory preview pool (up to 5 wall bounces + floor skims)
    for (let i = 0; i < MAX_PREVIEW_POOL; i++) {
      const ringGeo = new THREE.RingGeometry(0.10, 0.15, 20);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: Math.max(0.18, 0.55 - i * 0.08),
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.visible = false;
      ring.raycast = NOOP_RAYCAST;
      this.renderer.scene.add(ring);
      this.previewRings.push(ring);
      this.previewRingMats.push(ringMat);

      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(),
      ]);
      const lineMat = new THREE.LineDashedMaterial({
        color: 0xffffff,
        dashSize: 0.28,
        gapSize: 0.18,
        transparent: true,
        opacity: Math.max(0.16, 0.5 - i * 0.07),
        depthWrite: false,
      });
      const line = new THREE.Line(lineGeo, lineMat);
      line.visible = false;
      line.frustumCulled = false;
      line.raycast = NOOP_RAYCAST;
      this.renderer.scene.add(line);
      this.previewLines.push(line);
      this.previewLineMats.push(lineMat);
    }

    // CS2-style glowing 3D X / bullseye final impact marker
    this.previewEndMarker = new THREE.Group();
    this.previewEndMarker.visible = false;
    this.previewEndMarker.raycast = NOOP_RAYCAST;

    this.previewEndXMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.previewEndRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.previewEndInnerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const xBarGeo = new THREE.BoxGeometry(0.46, 0.055, 0.02);
    const xBarA = new THREE.Mesh(xBarGeo, this.previewEndXMat);
    xBarA.rotation.z = Math.PI / 4;
    xBarA.raycast = NOOP_RAYCAST;
    const xBarB = new THREE.Mesh(xBarGeo, this.previewEndXMat);
    xBarB.rotation.z = -Math.PI / 4;
    xBarB.raycast = NOOP_RAYCAST;

    const outerBullseye = new THREE.Mesh(
      new THREE.RingGeometry(0.27, 0.33, 28),
      this.previewEndRingMat
    );
    outerBullseye.raycast = NOOP_RAYCAST;

    const innerBullseye = new THREE.Mesh(
      new THREE.RingGeometry(0.09, 0.135, 20),
      this.previewEndInnerMat
    );
    innerBullseye.raycast = NOOP_RAYCAST;

    this.previewEndMarker.add(xBarA, xBarB, outerBullseye, innerBullseye);
    this.renderer.scene.add(this.previewEndMarker);

    // Warmup Wave 0 marked bank-wall target reticle (zero-text visual cue)
    this.warmupBankMarker = new THREE.Group();
    this.warmupBankMarker.visible = false;
    this.warmupBankMarker.raycast = NOOP_RAYCAST;

    const warmupOuterRing = new THREE.Mesh(
      new THREE.RingGeometry(0.78, 0.9, 28),
      new THREE.MeshBasicMaterial({
        color: 0xffd32a,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    warmupOuterRing.raycast = NOOP_RAYCAST;

    const warmupDiamond = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.56, 4),
      new THREE.MeshBasicMaterial({
        color: 0xd95d39,
        transparent: true,
        opacity: 0.94,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    warmupDiamond.rotation.z = Math.PI / 4;
    warmupDiamond.raycast = NOOP_RAYCAST;

    const warmupCenter = new THREE.Mesh(
      new THREE.CircleGeometry(0.16, 16),
      new THREE.MeshBasicMaterial({
        color: 0xfff066,
        transparent: true,
        opacity: 0.96,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    warmupCenter.raycast = NOOP_RAYCAST;

    this.warmupBankMarker.add(warmupOuterRing, warmupDiamond, warmupCenter);
    this.renderer.scene.add(this.warmupBankMarker);

    this.playerTarget = this.player.getBodyTarget((isRicochet) =>
      this.damagePlayer(
        isRicochet ? GameConfig.combat.ricochetDamage : GameConfig.combat.directDamage,
        isRicochet,
        false
      )
    );

    this.bindControls(container);
    this.setupTitleDiorama();
    this.installDebugSnapshot();
    window.addEventListener(
      'pagehide',
      () => {
        this.dispose();
      },
      { once: true }
    );

    this.lastTime = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  // ---------------------------------------------------------------------------
  // Controls, Pointer Lock, Settings & Screen State Machine
  // ---------------------------------------------------------------------------

  private bindControls(container: HTMLElement): void {
    this.input.onLockChange((locked) => {
      if (locked) {
        audioSynth.unlock();
        if (this.screen === 'paused') {
          this.setScreen('playing');
        }
      } else {
        if (
          this.screen === 'playing' &&
          !this.isGameOver &&
          !this.isAwaitingPerkPick &&
          !this.hud.isPerkDraftVisible()
        ) {
          this.setScreen('paused');
        }
      }
      this.syncActiveState();
    });

    // Clicking canvas while paused resumes play, or retries pointer lock if unlocked during active play
    container.addEventListener('click', () => {
      if (this.screen === 'paused') {
        this.enterGame();
      } else if (
        this.screen === 'playing' &&
        !this.isGameOver &&
        !this.isAwaitingPerkPick &&
        !this.hud.isPerkDraftVisible() &&
        !this.input.isTouchDevice() &&
        !this.input.isPointerLocked()
      ) {
        audioSynth.unlock();
        this.input.requestLock();
      }
    });

    // Ghostrunner 0.2s Instant Restart on R or LMB (when ad revive is unavailable)
    this.input.onKeyAction('KeyR', () => {
      if (
        this.screen === 'dead' &&
        !rewardedAdService.isAdInProgress() &&
        !pokiService.isCommercialBreakInProgress()
      ) {
        void this.retryOrRestartWithAd(
          this.gameMode === 'survival' ? this.getStartWaveForWorld(this.selectedStartWorld) : 1
        );
      }
    });
    this.input.onRawMouseDown((button) => {
      if (button === 2 && this.screen === 'playing' && !this.isGameOver && this.introFlyInActive) {
        this.skipIntroFlyIn();
        return;
      }
      if (button === 0 && this.screen === 'playing' && !this.isGameOver) {
        if (this.introFlyInActive && this.introFlyInElapsed >= 0.10) {
          this.introFlyInJustSkippedTimer = 0.12;
          this.skipIntroFlyIn();
          return;
        }
        if (this.worldTransitionActive && this.worldTransitionElapsed >= 0.15) {
          this.skipWorldTransitionCutscene();
          return;
        }
        if (this.bossIntroActive && this.bossIntroElapsed >= 0.15) {
          this.skipBossIntroCutscene();
          return;
        }
        if (this.bossRewardActive && this.bossRewardElapsed >= 0.25) {
          this.dismissBossRewardOverlay();
          return;
        }
      }
      if (
        button === 0 &&
        this.screen === 'dead' &&
        !rewardedAdService.isAdInProgress() &&
        !pokiService.isCommercialBreakInProgress() &&
        (this.reviveUsedThisRun ||
          this.gameMode !== 'survival' ||
          !this.isAdReviveAvailable())
      ) {
        void this.retryOrRestartWithAd(
          this.gameMode === 'survival' ? this.getStartWaveForWorld(this.selectedStartWorld) : 1
        );
        return;
      }

      // Dry-fire / low-fizz trigger click feedback during active gameplay
      if (
        this.screen === 'playing' &&
        !this.isGameOver &&
        !this.isAwaitingPerkPick &&
        !this.hud.isPerkDraftVisible() &&
        !this.introFlyInActive &&
        !this.worldTransitionActive &&
        !this.bossIntroActive &&
        !this.bossRewardActive &&
        this.input.isActive()
      ) {
        const nowMs = performance.now();
        if (this.lastDryFireSfxMs < 0 || nowMs - this.lastDryFireSfxMs >= 140) {
          let shouldDryClick = false;
          if (button === 0 && this.player.weaponSlot !== 'shiv' && !this.player.isRushActive) {
            if (this.gameMode === 'classic') {
              shouldDryClick = !this.player.hasCork;
            } else {
              shouldDryClick =
                !this.player.isChargingRailgun &&
                this.player.bottomlessFizzTimer <= 0 &&
                this.player.fizzPressure <= 0;
            }
          } else if (
            button === 2 &&
            this.gameMode === 'survival' &&
            !this.player.isRushActive &&
            this.player.bottomlessFizzTimer <= 0 &&
            this.player.fizzPressure < GameConfig.combat.railgunFizzCost
          ) {
            shouldDryClick = true;
          }
          if (shouldDryClick) {
            this.lastDryFireSfxMs = nowMs;
            audioSynth.playDryFire();
          }
        }
      }
    });

    this.input.onKeyAction('Space', () => {
      if (this.screen !== 'playing' || this.isGameOver) return;
      if (this.introFlyInActive) {
        this.skipIntroFlyIn();
        return;
      }
      if (this.worldTransitionActive && this.worldTransitionElapsed >= 0.15) {
        this.skipWorldTransitionCutscene();
        return;
      }
      if (this.bossIntroActive && this.bossIntroElapsed >= 0.15) {
        this.skipBossIntroCutscene();
        return;
      }
      if (this.bossRewardActive && this.bossRewardElapsed >= 0.25) {
        this.dismissBossRewardOverlay();
      }
    });

    for (const moveCode of ['KeyW', 'KeyA', 'KeyS', 'KeyD'] as const) {
      this.input.onKeyAction(moveCode, () => {
        if (this.screen === 'playing' && !this.isGameOver && this.introFlyInActive) {
          this.skipIntroFlyIn();
        }
      });
    }

    // Escape cancels perk swap or active cutscenes, toggles Pause <-> Playing, and unlocks cursor on Death screen
    this.input.onKeyAction('Escape', () => {
      if (this.screen === 'playing') {
        if (this.introFlyInActive) {
          this.skipIntroFlyIn();
          return;
        }
        if (this.worldTransitionActive) {
          this.skipWorldTransitionCutscene();
          return;
        }
        if (this.bossIntroActive) {
          this.skipBossIntroCutscene();
          return;
        }
        if (this.bossRewardActive) {
          this.dismissBossRewardOverlay();
          return;
        }
        if (this.pendingSwapCard !== null) {
          this.cancelPerkSwap();
          return;
        }
        if (this.isAwaitingPerkPick || this.hud.isPerkDraftVisible()) {
          return;
        }
        if (this.input.isPointerLocked() && typeof document.exitPointerLock === 'function') {
          try {
            document.exitPointerLock();
          } catch {
            // Ignore in headless environments
          }
        }
        this.setScreen('paused');
        this.syncActiveState();
      } else if (this.screen === 'paused') {
        this.enterGame();
      } else if (this.screen === 'dead') {
        if (this.input.isPointerLocked() && typeof document.exitPointerLock === 'function') {
          try {
            document.exitPointerLock();
          } catch {
            // Ignore
          }
        }
      }
    });

    // Load persisted preferences & meta-progression
    this.loadMetaProgress();
    const storedMute = this.readStorage(MUTE_STORAGE_KEY) === '1';
    audioSynth.setMuted(storedMute);

    const storedVol = Number.parseFloat(this.readStorage(VOL_STORAGE_KEY) ?? '');
    const initialVol = Number.isFinite(storedVol)
      ? Math.max(0, Math.min(1, storedVol))
      : 1.0;
    audioSynth.setMasterVolume(initialVol);

    const storedSens = Number.parseFloat(this.readStorage(SENS_STORAGE_KEY) ?? '');
    const initialSens = Number.isFinite(storedSens)
      ? Math.min(2, Math.max(0.2, storedSens))
      : this.input.getSensitivity();
    this.input.setSensitivity(initialSens);

    const storedFov = Number.parseFloat(this.readStorage(FOV_STORAGE_KEY) ?? '');
    const initialFov = Number.isFinite(storedFov)
      ? Math.max(GameConfig.player.minFov, Math.min(GameConfig.player.maxFov, storedFov))
      : GameConfig.player.baseFov;
    this.player.setBaseFov(initialFov);
    this.renderer.camera.fov = initialFov;
    this.renderer.camera.updateProjectionMatrix();

    const { loadout: initialLoadout, migratedFromLegacy } = this.loadWardrobeLoadout();
    this.applyWardrobeLoadout(initialLoadout, migratedFromLegacy);

    // Warmup Wave 0 Skip shortcuts (G or Tab) — also skips any active Intro Fly-In cleanly
    this.input.onKeyAction('KeyG', () => {
      if (this.screen === 'playing' && !this.isGameOver && this.introFlyInActive) {
        this.skipIntroFlyIn();
      }
      this.skipWarmupToWave1();
    });
    this.input.onKeyAction('Tab', () => {
      if (this.screen === 'playing' && !this.isGameOver && this.introFlyInActive) {
        this.skipIntroFlyIn();
      }
      this.skipWarmupToWave1();
    });
    window.addEventListener('keydown', (e) => {
      if (
        e.code === 'Tab' &&
        this.screen === 'playing' &&
        !this.isGameOver &&
        this.wave === 0
      ) {
        e.preventDefault();
      }
    });

    if (import.meta.env.DEV) {
      window.addEventListener('keydown', this.handleAdminCodeKeyDown);
    }
    document.addEventListener('click', this.handleUiButtonClick);

    const toggleMute = () => {
      const muted = audioSynth.toggleMute();
      this.hud.setMuted(muted);
      this.writeStorage(MUTE_STORAGE_KEY, muted ? '1' : '0');
    };
    this.input.onKeyAction('KeyM', toggleMute);

    // Zero-friction Fizz Perk Draft & Swap hotkeys [1], [2], [3], [4] (no pointer unlock)
    this.input.onKeyAction('Digit1', () => {
      if (this.screen === 'playing' && !this.isGameOver) {
        if (this.pendingSwapCard !== null) {
          this.confirmPerkSwap(0);
        } else if (this.perkDraftChoices.length > 0) {
          this.selectPerk(0);
        }
      }
    });
    this.input.onKeyAction('Digit2', () => {
      if (this.screen === 'playing' && !this.isGameOver) {
        if (this.pendingSwapCard !== null) {
          this.confirmPerkSwap(1);
        } else if (this.perkDraftChoices.length > 1) {
          this.selectPerk(1);
        }
      }
    });
    this.input.onKeyAction('Digit3', () => {
      if (this.screen === 'playing' && !this.isGameOver) {
        if (this.pendingSwapCard !== null) {
          this.confirmPerkSwap(2);
        } else if (this.perkDraftChoices.length > 2) {
          this.selectPerk(2);
        }
      }
    });
    this.input.onKeyAction('Digit4', () => {
      if (this.screen === 'playing' && !this.isGameOver && this.pendingSwapCard !== null) {
        this.confirmPerkSwap(3);
      }
    });

    this.hud.bindMenuActions(
      {
        onPlaySurvival: () => this.startNewRun('survival'),
        onPlayClassic: () => this.startQuickPlayMultiplayer(),
        onSkipWarmup: () => this.skipWarmupToWave1(),
        onPause: () => {
          if (this.screen === 'playing' && !this.isGameOver) {
            if (this.isAwaitingPerkPick || this.hud.isPerkDraftVisible()) return;
            this.releasePointerLockSafe();
            this.setScreen('paused');
            this.syncActiveState();
          }
        },
        onResume: () => this.enterGame(),
        onRestart: () => {
          void this.retryOrRestartWithAd(
            this.gameMode === 'survival' ? this.getStartWaveForWorld(this.selectedStartWorld) : 1
          );
        },
        onWatchAdRevive: () => {
          void this.triggerAdRevive();
        },
        onSelectWorldShortcut: (worldId) => this.selectStartWorld(worldId),
        onSelectPerk: (index) => this.selectPerk(index),
        onSwapPerkSlot: (slotIndex) => this.confirmPerkSwap(slotIndex),
        onQuitToTitle: () => {
          void this.quitToTitleWithAd();
        },
        onFovChange: (fov) => {
          this.player.setBaseFov(fov);
          if (this.screen === 'title') {
            this.renderer.camera.fov = fov;
            this.renderer.camera.updateProjectionMatrix();
          }
          this.writeStorage(FOV_STORAGE_KEY, String(Math.round(fov)));
        },
        onSensitivityChange: (val) => {
          this.input.setSensitivity(val);
          this.writeStorage(SENS_STORAGE_KEY, String(val));
        },
        onVolumeChange: (vol) => {
          audioSynth.setMasterVolume(vol);
          this.writeStorage(VOL_STORAGE_KEY, String(vol));
        },
        onMuteToggle: toggleMute,
        onWardrobeChange: (finish) => {
          const mappedPopgun: PopgunVariantId =
            finish === 'oro'
              ? 'champagne_cannon'
              : finish === 'verde'
                ? 'taped_street_bottle'
                : 'classic_bottle';
          this.applyWardrobeLoadout({
            ...this.wardrobeLoadout,
            popgun: mappedPopgun,
          });
        },
        onWardrobeLoadoutChange: (loadout) => {
          this.applyWardrobeLoadout(loadout, true);
        },
        onWardrobeUnlockRequest: (_item) => {
          // Reserved hook for future Poki/CrazyGames coin or rewarded-ad unlocks.
        },
        onDismissBossReward: () => {
          if (this.bossRewardActive && this.bossRewardElapsed >= 0.2) {
            this.dismissBossRewardOverlay();
          }
        },
      },
      {
        fov: initialFov,
        sens: initialSens,
        volume: initialVol,
        muted: storedMute,
        finish: this.wardrobeFinish,
        wardrobeLoadout: this.wardrobeLoadout,
        unlockedWardrobeIds: this.unlockedWardrobeIds,
      }
    );
    this.syncMetaHud();
    this.hud.bindTouchControls(this.input);

    // Initialize Room-Based Multiplayer Controller & UI
    this.mpNickname =
      this.readStorage(MP_NICKNAME_STORAGE_KEY) ||
      `Pigeon${Math.floor(100 + Math.random() * 900)}`;

    this.mpUI = new MultiplayerUI(
      {
        onQuickPlay: () => this.startQuickPlayMultiplayer(),
        onOpenRooms: () => this.openMultiplayerBrowser(),
        onCloseBrowser: () => this.closeMultiplayerBrowser(),
        onNicknameChange: (name) => {
          this.mpNickname = name;
          this.writeStorage(MP_NICKNAME_STORAGE_KEY, name);
          this.mpController.updateIdentity(name, this.getMpWardrobeSync());
        },
        onRefreshRooms: () => this.mpController.requestRoomList(),
        onJoinByCode: (code) => this.mpController.joinRoomByCode(code),
        onJoinById: (roomId) => this.mpController.joinRoomById(roomId),
        onCreateRoom: (cfg) => this.mpController.createRoom(cfg),
        onLeaveRoom: () => {
          this.mpController.leaveRoom();
          this.isMultiplayerSession = false;
          this.hud.setMultiplayerMode(false);
          this.player.setAllowSlowMo(true);
          this.clearMpRemoteCorks();
          this.mpUI.showBrowser();
          this.setScreen('mp_browser');
          this.mpController.connect(this.mpNickname, this.getMpWardrobeSync());
        },
        onUpdateConfig: (patch) => this.mpController.updateRoomConfig(patch),
        onSwitchTeam: () => this.mpController.switchTeam(),
        onAddBot: () => this.mpController.addBot(),
        onRemoveBot: () => this.mpController.removeBot(),
        onKickPlayer: (id) => this.mpController.kickPlayer(id),
        onStartMatch: () => this.mpController.startMatch(),
        onRematch: () => this.mpController.rematch(),
        onReturnLobby: () => this.mpController.returnToLobby(),
        onCustomizationChange: (mpWardrobe) => {
          const mergedLoadout: WardrobeLoadout = {
            ...this.wardrobeLoadout,
            popgun: (mpWardrobe.popgun || this.wardrobeLoadout.popgun) as PopgunVariantId,
            shiv: (mpWardrobe.shiv || this.wardrobeLoadout.shiv) as ShivVariantId,
            plumage: mpWardrobe.plumage ?? this.wardrobeLoadout.plumage,
            headwear: mpWardrobe.headwear ?? this.wardrobeLoadout.headwear,
          };
          this.applyWardrobeLoadout(mergedLoadout, true);
          this.mpController.updateIdentity(this.mpNickname, this.getMpWardrobeSync());
        },
      },
      this.mpNickname
    );

    this.mpUI.setArchangelUnlocked(this.archangelBeaten || isBrokenHaloUnlocked());
    {
      const mpSaved = this.mpUI.getWardrobe();
      if (mpSaved.plumage || mpSaved.headwear) {
        this.applyWardrobeLoadout(
          {
            ...this.wardrobeLoadout,
            plumage: mpSaved.plumage ?? this.wardrobeLoadout.plumage,
            headwear: mpSaved.headwear ?? this.wardrobeLoadout.headwear,
          },
          false
        );
      }
    }

    this.mpController = new MultiplayerController(this.renderer.scene, {
      onConnectionStatus: (status, detail) => {
        this.mpUI.setConnectionStatus(status, detail);
      },
      onPublicRooms: (rooms) => {
        this.mpUI.renderPublicRooms(rooms);
      },
      onRoomUpdated: (room) => {
        if (!room) {
          if (this.screen === 'mp_lobby') {
            this.mpUI.showBrowser();
            this.setScreen('mp_browser');
          }
          return;
        }
        if (room.state === 'lobby') {
          this.mpUI.showLobby(room, this.mpController.getLocalPlayerId());
          this.setScreen('mp_lobby');
        } else {
          this.mpUI.updateMatchHud(room, this.mpController.getLocalPlayerId());
        }
      },
      onError: (msg) => {
        this.mpUI.showError(msg);
      },
      onKicked: (reason) => {
        this.isMultiplayerSession = false;
        this.hud.setMultiplayerMode(false);
        this.clearMpRemoteCorks();
        this.releasePointerLockSafe();
        this.mpUI.showBrowser();
        this.mpUI.showError(reason);
        this.setScreen('mp_browser');
        this.mpController.requestRoomList();
      },
      onLoadMapAndStartMatch: (mapId, room) => {
        this.enterMultiplayerMatch(mapId, room);
      },
      onCountdown: (seconds, room) => {
        this.mpUI.updateMatchHud(room, this.mpController.getLocalPlayerId());
        this.mpUI.showBanner(
          `${MP_MODE_META[room.config.mode].label} // ${room.config.name.toUpperCase()}`,
          String(seconds),
          '100 HP REBOUND ARENA — GET READY'
        );
      },
      onRoundStart: (roundNumber, localSpawn, room) => {
        this.clearMpRemoteCorks();
        this.mpUI.updateMatchHud(room, this.mpController.getLocalPlayerId());
        if (localSpawn) {
          this.applyMultiplayerSpawn(localSpawn);
        }
        const isRoundBased = MP_MODE_META[room.config.mode].roundBased;
        this.mpUI.showBanner(
          isRoundBased ? `ROUND ${roundNumber}` : MP_MODE_META[room.config.mode].label,
          'UNCORK!',
          'POPGUN, RMB RAILGUN & QUICK-SHIV — BANK SHOTS 1-TAP!',
          1200
        );
        if (this.screen === 'playing' && !this.isGameOver) {
          pokiService.gameplayStart();
        }
        audioSynth.playWaveStart();
      },
      onLocalSpawn: (spawn) => {
        this.applyMultiplayerSpawn(spawn);
        this.mpUI.hideBanner();
      },
      onRemoteFire: (ev) => {
        this.spawnRemoteVisualCork(
          ev.x,
          ev.y,
          ev.z,
          ev.dx,
          ev.dy,
          ev.dz,
          ev.weaponSlot,
          ev.speed
        );
      },
      onRemoteStab: (ev) => {
        const sp = audioSynth.computeSpatial({ x: ev.x, y: ev.y, z: ev.z });
        if (sp.gain > 0.004) {
          audioSynth.playToothpickStab(sp.gain, sp.pan);
        }
        this.particles.emitFeatherBurst(new THREE.Vector3(ev.x, ev.y, ev.z), 6, 0xf5cd79);
      },
      onDamageEvent: (ev) => {
        const localId = this.mpController.getLocalPlayerId();
        if (ev.attackerId === localId) {
          this.mpUI.showDamageToast(ev.damage, ev.isHeadshot, ev.bounceCount);
          this.hud.showHitmarker(ev.isHeadshot || ev.bounceCount > 0 ? 'bank_kill' : 'normal');
        } else if (ev.victimId === localId) {
          audioSynth.playPlayerHurt();
          this.hud.flashDamage();
        }
      },
      onLocalHpChange: (hp, maxHp) => {
        if (!this.isMultiplayerSession) return;
        this.mpUI.setLocalHp(hp, maxHp);
        const maxDisplay = 3;
        const ratio = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0;
        this.player.feathers = hp > 0 ? Math.max(1, Math.ceil(ratio * maxDisplay)) : 0;
        this.hud.updateFeathers(this.player.feathers, maxDisplay);
      },
      onKillEvent: (ev, room) => {
        this.mpUI.updateMatchHud(room, this.mpController.getLocalPlayerId());
        const hitPos = new THREE.Vector3(ev.hitX, ev.hitY, ev.hitZ);
        this.particles.emitFeatherBurst(hitPos, 20, 0xffd32a);

        const localId = this.mpController.getLocalPlayerId();
        const tag =
          this.mpUI.formatKillTags(ev) ||
          (ev.source === 'ricochet'
            ? `BANK SHOT (${ev.bounceCount}x)`
            : ev.source === 'railgun'
              ? 'RAILGUN'
              : ev.source === 'toothpick'
                ? 'SHIV'
                : 'POPGUN');
        this.hud.showKillNotification(
          `${ev.killerName} [${tag}] ${ev.victimName}`,
          ev.source === 'ricochet' ? 'ricochet' : ev.source === 'toothpick' ? 'toothpick' : 'direct'
        );

        if (ev.killerId === localId) {
          this.player.refundFizz(50);
          if (!this.player.hasCork) {
            this.player.reloadInstant();
          }
          this.hud.showHitmarker(
            ev.source === 'ricochet' || ev.source === 'railgun' ? 'bank_kill' : 'kill'
          );
          audioSynth.playKillChime(ev.source === 'ricochet' || ev.source === 'railgun');
          if (ev.streakLabel) {
            this.showStatusBanner(ev.streakLabel, 1500);
            audioSynth.playGoldUpgradeProc();
          }
        } else if (ev.victimId === localId) {
          audioSynth.playPlayerHurt();
          this.hud.flashDamage();
          const isRoundBased = MP_MODE_META[room.config.mode].roundBased;
          this.mpUI.showBanner(
            `PLUCKED BY ${ev.killerName.toUpperCase()}`,
            isRoundBased ? 'SPECTATING' : 'RESPAWNING...',
            isRoundBased ? 'NEXT ROUND STARTS SOON' : 'BACK IN ~2 SECONDS'
          );
        }
      },
      onRoundEnd: (roundNumber, _winnerTeam, winnerLabel, room) => {
        this.mpUI.updateMatchHud(room, this.mpController.getLocalPlayerId());
        this.mpUI.showBanner(
          `ROUND ${roundNumber} COMPLETE`,
          winnerLabel,
          `RED ${room.teamScores.red} — ${room.teamScores.blue} BLUE`,
          2400
        );
      },
      onMatchEnd: (_winnerTeam, winnerLabel, room) => {
        pokiService.gameplayStop();
        this.releasePointerLockSafe();
        this.mpUI.updateMatchHud(room, this.mpController.getLocalPlayerId());
        this.mpUI.showMatchEnd(room, winnerLabel, this.mpController.getLocalPlayerId());
      },
      onReturnToLobby: (room) => {
        this.clearMpRemoteCorks();
        this.releasePointerLockSafe();
        this.mpUI.showLobby(room, this.mpController.getLocalPlayerId());
        this.setScreen('mp_lobby');
      },
    });

    window.addEventListener('keydown', this.handleScoreboardKeyDown);
    window.addEventListener('keyup', this.handleScoreboardKeyUp);
    window.addEventListener('blur', this.handleScoreboardBlur);
  }

  private readonly handleUiButtonClick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const btn = target.closest('button, .perk-card, .wardrobe-item, .mp-room-row');
    if (!btn) return;
    if ((btn as HTMLButtonElement).disabled) return;
    audioSynth.unlock();
    audioSynth.playUiClick();
  };

  private resetRailgunChargeAudioState(): void {
    this.wasChargingRailgun = false;
    this.railgunMinDingPlayed = false;
    this.railgunFullDingPlayed = false;
  }

  private updateRailgunChargeAudio(): void {
    const isCharging =
      this.screen === 'playing' &&
      !this.isGameOver &&
      !this.isAwaitingPerkPick &&
      this.player.isChargingRailgun;

    if (isCharging) {
      if (!this.wasChargingRailgun) {
        this.wasChargingRailgun = true;
        this.railgunMinDingPlayed = false;
        this.railgunFullDingPlayed = false;
        audioSynth.startRailgunCharge();
      }
      const charge = this.player.railgunCharge;
      audioSynth.updateRailgunCharge(charge);
      if (!this.railgunMinDingPlayed && charge >= GameConfig.combat.railgunMinCharge) {
        this.railgunMinDingPlayed = true;
        audioSynth.playRailgunReady(false);
      }
      if (!this.railgunFullDingPlayed && charge >= 0.995) {
        this.railgunFullDingPlayed = true;
        audioSynth.playRailgunReady(true);
      }
    } else if (this.wasChargingRailgun) {
      this.resetRailgunChargeAudioState();
      audioSynth.stopRailgunCharge();
    }
  }

  private readonly handleScoreboardKeyDown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      (e.target instanceof HTMLElement && e.target.isContentEditable)
    ) {
      return;
    }

    if (e.code === 'Tab' && this.screen === 'playing') {
      e.preventDefault();
      if (this.isMultiplayerSession) {
        this.mpUI.setScoreboardVisible(true, this.mpController.getRoom());
      }
    }
  };

  private readonly handleScoreboardKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'Tab' && this.isMultiplayerSession) {
      this.mpUI.setScoreboardVisible(false, this.mpController.getRoom());
    }
  };

  private readonly handleScoreboardBlur = (): void => {
    if (this.isMultiplayerSession) {
      this.mpUI.setScoreboardVisible(false, this.mpController.getRoom());
    }
  };

  private syncPlayerModelVisibility(): void {
    const isArchangelCutscene =
      this.bossIntroActive && this.bossIntroFlavor === 'archangel';
    const inCutscene =
      this.introFlyInActive || this.bossIntroActive || this.worldTransitionActive;
    const showThirdPerson =
      this.screen !== 'title' &&
      (this.screen === 'dead' ||
        this.introFlyInActive ||
        this.worldTransitionActive ||
        isArchangelCutscene);

    this.playerWorldModel.group.visible = showThirdPerson;
    this.renderer.setLocalPlayerThirdPersonVisible(showThirdPerson);
    this.viewmodel.setVisible(
      this.screen !== 'title' && this.screen !== 'dead' && !inCutscene && !this.bossRewardActive
    );
  }

  private syncTitleDioramaPigeon(): void {
    const oldHero = this.renderer.scene.getObjectByName('diorama_hero_pigeon');
    if (oldHero) {
      oldHero.visible = false;
    }
    this.playerWorldModel.group.visible = false;
  }

  private setScreen(next: GameScreen): void {
    this.screen = next;
    this.syncPlayerModelVisibility();
    if (
      next === 'playing' &&
      !this.isGameOver &&
      !this.isAwaitingPerkPick &&
      !this.hud.isPerkDraftVisible()
    ) {
      pokiService.gameplayStart();
    } else {
      pokiService.gameplayStop();
    }
    if (next !== 'playing') {
      audioSynth.stopRailgunCharge();
      this.resetRailgunChargeAudioState();
      if (next === 'paused' || next === 'title' || next === 'dead') {
        audioSynth.stopAmbience();
      }
      if (this.input.isTouchDevice()) {
        this.input.setTouchGameplayActive(false);
      }
      this.hud.updateInfraredVisor(false);
      this.hud.updateStragglerIndicators(_stragglerIndicators, 0);
      this.clearThermalHighlights();
    }
    this.hud.setScreen(next, this.input.isPointerLocked());
  }

  private setupTitleDiorama(): void {
    this.cancelIntroFlyIn();
    this.cancelWorldTransitionCutscene();
    this.clearArenaEntities();
    this.bossArenaEffects.setMode('none', this.renderer.scene);
    this.player.setGroundFrictionMultiplier(1.0);
    this.resetEnvironmentFreezeEffects();
    this.equippedPerks = [];
    this.activePerks = [];
    this.pendingSwapCard = null;
    this.reviveUsedThisRun = false;
    this.applyWorldBlueprint(this.getWorldBlueprintById(this.selectedStartWorld));
    this.level.setDioramaVisible(true);
    this.level.setDioramaFinish(this.wardrobeFinish);
    this.level.resetToys();
    this.isGameOver = false;
    this.hud.updatePerkSlots([]);
    this.syncMetaHud();
    this.syncTitleDioramaPigeon();
    this.setScreen('title');
    this.hideRicochetPreview();

    // Ambient distant pigeons waddling in the sunlit piazza / boulevard / rooftop below
    const ambientPos =
      this.currentWorldId === 'venice'
        ? [
            new THREE.Vector3(24, 0, -4),
            new THREE.Vector3(34, 0, 6),
            new THREE.Vector3(2, -0.52, -16),
          ]
        : this.currentWorldId === 'newyork'
          ? [
              new THREE.Vector3(-14.6, 0.0, -14.6),
              new THREE.Vector3(14.6, 0.0, -14.6),
              new THREE.Vector3(21.9, 0.0, 21.9),
            ]
          : [
              new THREE.Vector3(-16.0, 0.08, -10.0),
              new THREE.Vector3(16.0, 0.08, 12.0),
              new THREE.Vector3(-10.0, 0.08, 22.0),
            ];
    const roles: BotRole[] = ['runner', 'lobber', 'runner'];
    for (let i = 0; i < ambientPos.length; i++) {
      this.createBot(ambientPos[i], roles[i], false);
    }
  }

  private startNewRun(mode: GameMode): void {
    this.gameMode = mode;
    this.isMultiplayerSession = false;
    this.hud.setMultiplayerMode(false);
    this.player.setGameMode(mode);
    this.player.setAllowSlowMo(true);
    this.level.setDioramaVisible(false);
    const shouldStartWarmup =
      mode === 'survival' &&
      this.selectedStartWorld === 'venice' &&
      !this.readStorage(WARMUP_DONE_STORAGE_KEY);
    this.instantRestart(
      shouldStartWarmup
        ? 0
        : mode === 'survival'
          ? this.getStartWaveForWorld(this.selectedStartWorld)
          : 1
    );
    this.startIntroFlyIn();
  }

  private quitToTitle(): void {
    if (this.isMultiplayerSession || this.mpController.getRoom()) {
      this.mpController.leaveRoom();
      this.isMultiplayerSession = false;
      this.clearMpRemoteCorks();
      this.mpUI.hideAll();
    }
    this.hud.setMultiplayerMode(false);
    this.player.setAllowSlowMo(true);
    this.cancelIntroFlyIn();
    this.cancelWorldTransitionCutscene();
    this.cancelBossIntroCutscene();
    if (this.input.isTouchDevice()) {
      this.input.setTouchGameplayActive(false);
    }
    this.releasePointerLockSafe();
    this.setupTitleDiorama();
  }

  private releasePointerLockSafe(): void {
    if (this.input.isPointerLocked() && typeof document.exitPointerLock === 'function') {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore
      }
    }
  }

  private getMpWardrobeSync(): MpWardrobeSync {
    const mpSaved = this.mpUI?.getWardrobe();
    const archangelUnlocked = this.archangelBeaten || isBrokenHaloUnlocked();
    const rawHeadwear = mpSaved?.headwear ?? this.wardrobeLoadout.headwear ?? 'none';
    const headwear: HeadwearId =
      rawHeadwear === 'broken_halo' && !archangelUnlocked ? 'none' : rawHeadwear;
    return {
      popgun: mpSaved?.popgun || this.wardrobeLoadout.popgun,
      shiv: mpSaved?.shiv || this.wardrobeLoadout.shiv,
      wingBling: this.wardrobeLoadout.wingBling,
      plumage: mpSaved?.plumage ?? this.wardrobeLoadout.plumage ?? 'street_grey',
      headwear,
    };
  }

  private startQuickPlayMultiplayer(): void {
    audioSynth.unlock();
    this.mpUI.setArchangelUnlocked(this.archangelBeaten || isBrokenHaloUnlocked());
    this.mpController.quickPlay(this.mpNickname, this.getMpWardrobeSync());
  }

  private openMultiplayerBrowser(): void {
    audioSynth.unlock();
    this.releasePointerLockSafe();
    this.mpUI.setArchangelUnlocked(this.archangelBeaten || isBrokenHaloUnlocked());
    this.mpUI.showBrowser();
    this.setScreen('mp_browser');
    this.mpController.connect(this.mpNickname, this.getMpWardrobeSync());
  }

  private closeMultiplayerBrowser(): void {
    this.mpController.leaveRoom();
    this.isMultiplayerSession = false;
    this.hud.setMultiplayerMode(false);
    this.player.setAllowSlowMo(true);
    this.clearMpRemoteCorks();
    this.mpUI.hideAll();
    this.setScreen('title');
  }

  private enterMultiplayerMatch(mapId: MpMapId, room: MpRoomSnapshot): void {
    this.isMultiplayerSession = true;
    this.hud.setMultiplayerMode(true);
    // CoD-Style MP Combat: snappy Fizz-Tank Popgun + Quick-Shiv + RMB Railgun (no 1-chamber lockout)
    this.gameMode = 'survival';
    this.player.setGameMode('survival');
    this.player.setAllowSlowMo(false);
    this.cancelIntroFlyIn();
    this.cancelWorldTransitionCutscene();
    this.cancelBossIntroCutscene();
    this.clearArenaEntities();
    this.clearMpRemoteCorks();
    this.equippedPerks = [];
    this.activePerks = [];
    this.pendingSwapCard = null;
    this.isGameOver = false;
    this.isIntermission = false;
    this.waveTotalToSpawn = 0;
    this.waveSpawnedCount = 0;

    const blueprint = getBlueprintByMapId(mapId);
    this.applyWorldBlueprint(blueprint);
    this.level.setDioramaVisible(false);
    this.level.resetToys();
    this.mpController.setLocalArenaWorld(
      this.level.colliderSet.bankWalls,
      this.level.spawnPoints,
      this.level.colliderSet.hazardZones ?? []
    );
    this.hud.updatePerkSlots([]);
    this.hud.updateBossHud(false);
    this.player.selectWeaponSlot('popgun');
    this.player.feathers = 3;
    this.player.reloadInstant();
    this.syncHudFeathers();

    this.mpUI.hideAll();
    this.mpUI.setLocalHp(100, 100);
    this.mpUI.updateMatchHud(room, this.mpController.getLocalPlayerId());
    this.enterGame();
  }

  private applyMultiplayerSpawn(spawn: MpSpawnAssignment): void {
    this.player.position.set(spawn.x, spawn.y + GameConfig.player.cameraHeight, spawn.z);
    this.player.velocity.set(0, 0, 0);
    this.player.yaw = spawn.yaw;
    this.player.pitch = 0;
    this.player.feathers = 3;
    this.player.setGameMode('survival');
    this.player.selectWeaponSlot('popgun');
    this.player.reloadInstant();
    this.mpUI.setLocalHp(100, 100);
    this.syncHudFeathers();
  }

  private spawnRemoteVisualCork(
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    weaponSlot?: MpWeaponSlot,
    speed?: number
  ): void {
    const origin = new THREE.Vector3(x, y, z);
    const dir = new THREE.Vector3(dx, dy, dz).normalize();
    const isRailgun = speed !== undefined && speed >= GameConfig.combat.railgunSpeed * 0.85;
    const visualMode = isRailgun
      ? 'railgun'
      : weaponSlot === 'scatter'
        ? 'scatter_pellet'
        : weaponSlot === 'seltzer'
          ? 'seltzer_burst'
          : 'snap';
    const cork = new CorkProjectile(
      this.renderer.scene,
      origin,
      dir,
      false,
      this.particles,
      undefined,
      {
        mode: visualMode,
        ...(speed !== undefined ? { speed } : {}),
        listenerPosition: this.player.position,
      }
    );
    this.mpRemoteCorks.push(cork);
  }

  private clearMpRemoteCorks(): void {
    for (const c of this.mpRemoteCorks) {
      c.destroy(false);
    }
    this.mpRemoteCorks.length = 0;
  }

  private updateMultiplayerSpectatorCamera(dt: number): void {
    this.mpSpectatorAngle += dt * 0.45;
    const cam = this.renderer.camera;
    const aliveRemote = this.mpController.getRemotePlayers().find((rp) => rp.isAlive());
    if (aliveRemote) {
      aliveRemote.getTargetCenter(_botCenter);
      const radius = 7.5;
      cam.position.set(
        _botCenter.x + Math.cos(this.mpSpectatorAngle) * radius,
        _botCenter.y + 4.0,
        _botCenter.z + Math.sin(this.mpSpectatorAngle) * radius
      );
      cam.lookAt(_botCenter);
    } else {
      const half = Math.min(20, (this.level.colliderSet.halfSize ?? 22) * 0.75);
      cam.position.set(
        Math.cos(this.mpSpectatorAngle) * half,
        12.0,
        Math.sin(this.mpSpectatorAngle) * half
      );
      cam.lookAt(0, 1.0, 0);
    }
  }

  private enterGame(): void {
    audioSynth.unlock();
    this.setScreen('playing');
    audioSynth.startAmbience(this.currentWorldId);
    if (this.input.isTouchDevice()) {
      this.input.setTouchGameplayActive(true);
      this.syncActiveState();
      return;
    }
    this.input.requestLock();
    this.syncActiveState();
  }

  private syncActiveState(): void {
    const active = this.input.isActive() && this.screen === 'playing';
    this.hud.setScreen(this.screen, this.input.isPointerLocked());
    if (!active) {
      this.hud.updateInfraredVisor(false);
      this.clearThermalHighlights();
      if (this.screen === 'paused') {
        this.player.velocity.set(0, 0, 0);
      }
    }
    if (active && !this.wasActive) {
      this.lastTime = performance.now();
    }
    this.wasActive = active;
  }

  private readStorage(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private writeStorage(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage errors in sandboxed contexts
    }
  }

  private validateWardrobeLoadout(raw: Partial<WardrobeLoadout> | null | undefined): WardrobeLoadout {
    const isValidPopgun = (id: unknown): id is PopgunVariantId =>
      typeof id === 'string' &&
      WARDROBE_CATALOG.some((item) => item.category === 'popgun' && item.id === id);
    const isValidShiv = (id: unknown): id is ShivVariantId =>
      typeof id === 'string' &&
      WARDROBE_CATALOG.some((item) => item.category === 'shiv' && item.id === id);
    const isValidWingBling = (id: unknown): id is WingBlingId =>
      typeof id === 'string' &&
      WARDROBE_CATALOG.some((item) => item.category === 'wingBling' && item.id === id);
    const validPlumages: readonly PlumageId[] = [
      'street_grey',
      'ivory_dove',
      'paris_indigo',
      'nicobar_prism',
      'obsidian_crow',
    ];
    const validHeadwears: readonly HeadwearId[] = ['none', 'beret', 'crown', 'broken_halo'];
    const isValidPlumage = (id: unknown): id is PlumageId =>
      typeof id === 'string' && (validPlumages as readonly string[]).includes(id);
    const isValidHeadwear = (id: unknown): id is HeadwearId =>
      typeof id === 'string' && (validHeadwears as readonly string[]).includes(id);

    const validated: WardrobeLoadout = {
      popgun: isValidPopgun(raw?.popgun) ? raw.popgun : DEFAULT_WARDROBE_LOADOUT.popgun,
      shiv: isValidShiv(raw?.shiv) ? raw.shiv : DEFAULT_WARDROBE_LOADOUT.shiv,
      wingBling: isValidWingBling(raw?.wingBling)
        ? raw.wingBling
        : DEFAULT_WARDROBE_LOADOUT.wingBling,
    };
    if (isValidPlumage(raw?.plumage)) {
      validated.plumage = raw.plumage;
    }
    if (isValidHeadwear(raw?.headwear)) {
      validated.headwear = raw.headwear;
    }
    return validated;
  }

  private loadWardrobeLoadout(): { loadout: WardrobeLoadout; migratedFromLegacy: boolean } {
    const rawV2 = this.readStorage(WARDROBE_LOADOUT_STORAGE_KEY);
    if (rawV2) {
      try {
        const parsed = JSON.parse(rawV2) as Partial<WardrobeLoadout> | null;
        if (parsed && typeof parsed === 'object') {
          return {
            loadout: this.validateWardrobeLoadout(parsed),
            migratedFromLegacy: false,
          };
        }
      } catch {
        // Fall through to legacy migration / defaults
      }
    }

    const legacyFinish = this.readStorage(WARDROBE_STORAGE_KEY);
    if (legacyFinish === 'oro' || legacyFinish === 'verde' || legacyFinish === 'rosso') {
      const popgun: PopgunVariantId =
        legacyFinish === 'oro'
          ? 'champagne_cannon'
          : legacyFinish === 'verde'
            ? 'taped_street_bottle'
            : 'classic_bottle';
      return {
        loadout: {
          ...DEFAULT_WARDROBE_LOADOUT,
          popgun,
        },
        migratedFromLegacy: true,
      };
    }

    return {
      loadout: { ...DEFAULT_WARDROBE_LOADOUT },
      migratedFromLegacy: false,
    };
  }

  private applyWardrobeLoadout(loadout: WardrobeLoadout, persist: boolean = true): void {
    const validated = this.validateWardrobeLoadout(loadout);
    this.wardrobeLoadout = validated;
    this.wardrobeFinish = resolveDioramaFinish(validated);
    this.player.setWardrobeFinish(this.wardrobeFinish);
    this.player.setWardrobeLoadout(validated);
    this.viewmodel.applyWardrobeLoadout(validated);
    this.playerWorldModel.applyWardrobeLoadout(validated, this.wardrobeFinish);
    this.level.setDioramaFinish(this.wardrobeFinish);
    if (persist) {
      this.writeStorage(WARDROBE_LOADOUT_STORAGE_KEY, JSON.stringify(validated));
    }
  }

  // ---------------------------------------------------------------------------
  // 3-World Campaign Switching & Meta-Progression
  // ---------------------------------------------------------------------------

  private rebuildCoolerTargets(): void {
    this.coolerTargets.length = 0;
    this.coolerThermalMap.clear();
    for (const cooler of this.level.fizzCoolers) {
      const target = cooler.getTarget((c) => this.handleCoolerExplode(c));
      this.coolerTargets.push(target);
      this.initCoolerThermalCache(target);
    }
  }

  private getWorldBlueprintForWave(wave: number): WorldGridBlueprint {
    if (wave <= 12) return VENICE_MAP_BLUEPRINT;
    if (wave <= 24) return PARIS_MAP_BLUEPRINT;
    return NEW_YORK_MAP_BLUEPRINT;
  }

  private getWorldBlueprintById(worldId: WorldId): WorldGridBlueprint {
    if (worldId === 'paris') return PARIS_MAP_BLUEPRINT;
    if (worldId === 'newyork') return NEW_YORK_MAP_BLUEPRINT;
    return VENICE_MAP_BLUEPRINT;
  }

  private getStartWaveForWorld(worldId: WorldId): number {
    if (worldId === 'paris') return 13;
    if (worldId === 'newyork') return 25;
    return 1;
  }

  private getWaveInWorld(wave: number = this.wave): number {
    return ((Math.max(1, wave) - 1) % GameConfig.waves.wavesPerWorld) + 1;
  }

  private getWorldIndex(wave: number = this.wave): number {
    return Math.floor((Math.max(1, wave) - 1) / GameConfig.waves.wavesPerWorld);
  }

  private getPlayerSafeSpawnPos(): THREE.Vector3 {
    if (this.currentWorldId === 'venice') {
      return new THREE.Vector3(32, 0, 10);
    }
    if (this.currentWorldId === 'newyork') {
      return new THREE.Vector3(21.9, 0.05, 21.9);
    }
    return new THREE.Vector3(0, 0.08, 22.0);
  }

  private handlePlayerHazards(): void {
    const pHz = this.level.queryHazardAt(this.player.position);
    const footY = this.player.position.y - GameConfig.player.cameraHeight;

    if (pHz?.kind === 'ladder') {
      const moveInput = this.input.getMoveAxes();
      const climbingUp = moveInput.y > 0.1 || this.input.isKeyDown('Space');
      if (climbingUp) {
        this.player.velocity.y = 9.2;
        if (this.player.position.y >= pHz.bounds.max.y - 0.55) {
          this.player.velocity.y = Math.max(this.player.velocity.y, 5.2);
        }
      } else if (moveInput.y < -0.1) {
        this.player.velocity.y = -6.5;
      } else {
        this.player.velocity.y = Math.max(this.player.velocity.y, -1.2);
      }
      return;
    }

    if (pHz?.kind === 'metro_updraft') {
      this.player.applyUpwardLaunch(pHz.updraftVelY ?? 16.5);
      const launchDir = getHazardLaunchDir(pHz);
      if (launchDir) {
        const horizBoost = pHz.pushForce ?? 13.0;
        const proj =
          this.player.velocity.x * launchDir.x + this.player.velocity.z * launchDir.z;
        if (proj < horizBoost) {
          const add = horizBoost - proj;
          this.player.velocity.x += launchDir.x * add;
          this.player.velocity.z += launchDir.z * add;
        }
      }
      return;
    }

    if (pHz?.kind === 'canal_water' && this.player.position.y < 1.85) {
      if (
        this.player.applyCanalUpdraft(
          GameConfig.arena.canalUpdraftPushX,
          GameConfig.arena.canalUpdraftLiftY
        )
      ) {
        this.particles.emitFeatherBurst(this.player.position, 10, 0x7dd3fc);
      }
      return;
    }

    const stuckAtDefaultFallbackOverAbyss =
      pHz?.kind === 'rooftop_abyss' &&
      Math.abs(this.player.position.x) < 0.75 &&
      Math.abs(this.player.position.z - 2.5) < 0.75;

    if (
      (pHz?.kind === 'rooftop_abyss' && this.player.position.y < -1.2) ||
      stuckAtDefaultFallbackOverAbyss ||
      (footY < -4.0 && pHz?.kind !== 'canal_water')
    ) {
      this.rescuePlayerFromVoid();
      if (!this.isMultiplayerSession && this.player.invulnTimer <= 0 && this.player.feathers > 1) {
        this.damagePlayer(GameConfig.combat.directDamage, false, false);
      }
    }
  }

  private rescuePlayerFromVoid(): void {
    const validSpawns: THREE.Vector3[] = [];
    for (let i = 0; i < this.level.spawnPoints.length; i++) {
      const sp = this.level.spawnPoints[i];
      _districtQueryPt.set(sp.x, sp.y + 0.5, sp.z);
      const hz = this.level.queryHazardAt(_districtQueryPt);
      if (hz?.kind !== 'rooftop_abyss' && hz?.kind !== 'canal_water') {
        validSpawns.push(sp);
      }
    }

    let dest: THREE.Vector3 | null = null;
    if (validSpawns.length > 0) {
      dest = validSpawns[Math.floor(Math.random() * validSpawns.length)];
    } else if (this.level.spawnPoints.length > 0) {
      dest = this.level.getSafeSpawnPoint([this.player.position], 4.0);
    }

    const finalDest = dest ?? this.getPlayerSafeSpawnPos();
    this.player.position.set(
      finalDest.x,
      finalDest.y + GameConfig.player.cameraHeight + 0.25,
      finalDest.z
    );
    this.player.velocity.set(0, 0, 0);
    this.particles.emitFeatherBurst(this.player.position, 12, 0xe2e8f0);
  }

  private disposeLandmarkGroup(group: THREE.Group): void {
    this.renderer.scene.remove(group);
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    const disposedTexs = new Set<THREE.Texture>();
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
        disposedGeos.add(mesh.geometry);
        mesh.geometry.dispose();
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m) continue;
        const map = (m as THREE.MeshBasicMaterial).map;
        if (map && !disposedTexs.has(map)) {
          disposedTexs.add(map);
          map.dispose();
        }
        if (!disposedMats.has(m)) {
          disposedMats.add(m);
          m.dispose();
        }
      }
    });
  }

  private mountParisLandmark(): void {
    if (this.parisLandmarkGroup) return;
    this.parisLandmarkGroup = createParisLandmarkGroup();
    this.renderer.scene.add(this.parisLandmarkGroup);
  }

  private unmountParisLandmark(): void {
    if (!this.parisLandmarkGroup) return;
    const group = this.parisLandmarkGroup;
    this.parisLandmarkGroup = null;
    this.disposeLandmarkGroup(group);
  }

  private mountNewYorkLandmark(): void {
    if (this.newYorkLandmarkGroup) return;
    this.newYorkLandmarkGroup = createNewYorkLandmarkGroup();
    this.renderer.scene.add(this.newYorkLandmarkGroup);
  }

  private unmountNewYorkLandmark(): void {
    if (!this.newYorkLandmarkGroup) return;
    const group = this.newYorkLandmarkGroup;
    this.newYorkLandmarkGroup = null;
    this.disposeLandmarkGroup(group);
  }

  private mountArchangelSkyArena(): void {
    if (this.archangelSkyArenaMounted) return;
    this.archangelSkyArenaMounted = true;
    this.archangelSkyArenaSavedCeilingY = GameConfig.arena.safetyCeilingY;
    GameConfig.arena.safetyCeilingY = 85.0;

    const skyY = 42.0;
    const arenaRadius = 26.0;
    const group = new THREE.Group();
    group.name = 'archangel_sky_arena';

    // Radiant marble-and-gold circular battle platform (top surface at y = 42.0)
    const marbleMat = new THREE.MeshLambertMaterial({
      color: 0xf8fafc,
      emissive: 0xfef3c7,
      emissiveIntensity: 0.16,
    });
    const goldMat = new THREE.MeshLambertMaterial({
      color: 0xffd32a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.55,
    });
    const obeliskMarbleMat = new THREE.MeshLambertMaterial({
      color: 0xfefce8,
      emissive: 0xfde68a,
      emissiveIntensity: 0.22,
    });
    const skyBeamMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const cloudMat = new THREE.MeshLambertMaterial({
      color: 0xfffbeb,
      emissive: 0xfde68a,
      emissiveIntensity: 0.25,
      transparent: true,
      opacity: 0.9,
    });
    const invisibleColliderMat = new THREE.MeshBasicMaterial({ visible: false });

    const deckGeo = new THREE.CylinderGeometry(arenaRadius, arenaRadius + 0.8, 1.6, 48);
    const deckMesh = new THREE.Mesh(deckGeo, marbleMat);
    deckMesh.position.set(0, skyY - 0.8, 0);
    deckMesh.receiveShadow = true;
    deckMesh.raycast = NOOP_RAYCAST;
    group.add(deckMesh);

    // Outer & inner inlaid golden rings
    const outerRimGeo = new THREE.TorusGeometry(arenaRadius, 0.36, 10, 48);
    outerRimGeo.rotateX(Math.PI / 2);
    const outerRim = new THREE.Mesh(outerRimGeo, goldMat);
    outerRim.position.set(0, skyY + 0.04, 0);
    outerRim.raycast = NOOP_RAYCAST;
    group.add(outerRim);

    const midInlayGeo = new THREE.RingGeometry(13.4, 14.1, 48);
    midInlayGeo.rotateX(-Math.PI / 2);
    const midInlay = new THREE.Mesh(midInlayGeo, goldMat);
    midInlay.position.set(0, skyY + 0.02, 0);
    midInlay.raycast = NOOP_RAYCAST;
    group.add(midInlay);

    const centerSunGeo = new THREE.RingGeometry(3.2, 4.4, 8);
    centerSunGeo.rotateX(-Math.PI / 2);
    const centerSun = new THREE.Mesh(centerSunGeo, goldMat);
    centerSun.position.set(0, skyY + 0.025, 0);
    centerSun.raycast = NOOP_RAYCAST;
    group.add(centerSun);

    // Underside golden radiance halo visible from Manhattan below
    const underConeGeo = new THREE.ConeGeometry(arenaRadius * 0.92, 10.0, 32, 1, true);
    const underConeMat = new THREE.MeshBasicMaterial({
      color: 0xffd32a,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const underCone = new THREE.Mesh(underConeGeo, underConeMat);
    underCone.position.set(0, skyY - 6.6, 0);
    underCone.raycast = NOOP_RAYCAST;
    group.add(underCone);

    // Walkable floor colliders covering the circular deck accurately
    const floorSpans: Array<[string, number, number]> = [
      ['sky_arena_floor_core', 36.5, 36.5],
      ['sky_arena_floor_ns', 23.0, 49.5],
      ['sky_arena_floor_ew', 49.5, 23.0],
    ];
    for (const [id, w, d] of floorSpans) {
      const fGeo = new THREE.BoxGeometry(w, 1.6, d);
      const fMesh = new THREE.Mesh(fGeo, invisibleColliderMat);
      fMesh.name = id;
      fMesh.position.set(0, skyY - 0.8, 0);
      fMesh.userData = {
        isFloor: true,
        isWalkable: true,
        isBankWall: false,
        colliderId: id,
      };
      fMesh.updateWorldMatrix(true, true);
      group.add(fMesh);
      this.level.colliderSet.moveColliders.push(fMesh);
      this.archangelSkyArenaColliderMeshes.push(fMesh);

      const box = new THREE.Box3().setFromObject(fMesh);
      this.level.colliderSet.arenaBoxes.push({
        id,
        box,
        isBankWall: false,
        isLowProp: false,
        height: 1.6,
        isFloor: true,
        isWalkable: true,
      });
      this.archangelSkyArenaBoxIds.add(id);
    }

    // 6 Golden Obelisk cover pillars (also act as bank-shot walls)
    const obeliskRadius = 13.8;
    const shaftGeo = new THREE.BoxGeometry(2.2, 5.2, 2.2);
    const plinthGeo = new THREE.BoxGeometry(2.7, 0.5, 2.7);
    const collarGeo = new THREE.BoxGeometry(2.45, 0.28, 2.45);
    const capGeo = new THREE.ConeGeometry(1.52, 1.8, 4);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const ox = Math.cos(ang) * obeliskRadius;
      const oz = Math.sin(ang) * obeliskRadius;
      const id = `sky_arena_obelisk_${i}`;

      const shaft = new THREE.Mesh(shaftGeo, obeliskMarbleMat);
      shaft.name = id;
      shaft.position.set(ox, skyY + 2.6, oz);
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      shaft.userData = {
        isFloor: false,
        isWalkable: false,
        isBankWall: true,
        isLowProp: false,
        colliderId: id,
      };
      shaft.updateWorldMatrix(true, true);
      group.add(shaft);

      this.level.colliderSet.moveColliders.push(shaft);
      this.level.colliderSet.bankWalls.push(shaft);
      this.archangelSkyArenaColliderMeshes.push(shaft);
      this.archangelSkyArenaBankMeshes.push(shaft);

      const box = new THREE.Box3().setFromObject(shaft);
      this.level.colliderSet.arenaBoxes.push({
        id,
        box,
        isBankWall: true,
        isLowProp: false,
        height: 5.2,
        isFloor: false,
        isWalkable: false,
      });
      this.archangelSkyArenaBoxIds.add(id);

      const plinth = new THREE.Mesh(plinthGeo, goldMat);
      plinth.position.set(ox, skyY + 0.25, oz);
      plinth.raycast = NOOP_RAYCAST;
      group.add(plinth);

      const collar = new THREE.Mesh(collarGeo, goldMat);
      collar.position.set(ox, skyY + 5.15, oz);
      collar.raycast = NOOP_RAYCAST;
      group.add(collar);

      const cap = new THREE.Mesh(capGeo, goldMat);
      cap.position.set(ox, skyY + 6.15, oz);
      cap.rotation.y = Math.PI / 4;
      cap.raycast = NOOP_RAYCAST;
      group.add(cap);
    }

    // 8 Golden Skybeams rising around perimeter
    const beamGeo = new THREE.CylinderGeometry(0.55, 1.65, 36, 10, 1, true);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const beam = new THREE.Mesh(beamGeo, skyBeamMat);
      beam.position.set(
        Math.cos(ang) * (arenaRadius + 1.4),
        skyY + 14.0,
        Math.sin(ang) * (arenaRadius + 1.4)
      );
      beam.raycast = NOOP_RAYCAST;
      group.add(beam);
    }

    // Drifting sunlit cloud rings
    const puffGeo = new THREE.SphereGeometry(2.6, 10, 8);
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2;
      const dist = 31.0 + (i % 3) * 5.2;
      const cloud = new THREE.Group();
      cloud.position.set(
        Math.cos(ang) * dist,
        skyY - 2.6 + (i % 4) * 1.4,
        Math.sin(ang) * dist
      );
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        puff.position.set((p - 1) * 2.1, p === 1 ? 0.6 : 0, (p % 2) * 0.8);
        puff.scale.set(1.25 - Math.abs(p - 1) * 0.2, 0.58, 1.0);
        puff.raycast = NOOP_RAYCAST;
        cloud.add(puff);
      }
      group.add(cloud);
      this.archangelSkyArenaClouds.push(cloud);
    }

    this.archangelSkyArenaGroup = group;
    this.renderer.scene.add(group);
  }

  private updateArchangelSkyArena(dt: number): void {
    if (!this.archangelSkyArenaMounted || !this.archangelSkyArenaGroup) return;
    const rotSpeed = 0.045 * dt;
    const cosA = Math.cos(rotSpeed);
    const sinA = Math.sin(rotSpeed);
    for (let i = 0; i < this.archangelSkyArenaClouds.length; i++) {
      const c = this.archangelSkyArenaClouds[i];
      const nx = c.position.x * cosA - c.position.z * sinA;
      const nz = c.position.x * sinA + c.position.z * cosA;
      c.position.x = nx;
      c.position.z = nz;
    }
  }

  private unmountArchangelSkyArena(): void {
    if (!this.archangelSkyArenaMounted) return;
    this.archangelSkyArenaMounted = false;
    GameConfig.arena.safetyCeilingY = this.archangelSkyArenaSavedCeilingY;

    if (this.archangelSkyArenaColliderMeshes.length > 0) {
      const set = new Set(this.archangelSkyArenaColliderMeshes);
      const mc = this.level.colliderSet.moveColliders;
      for (let i = mc.length - 1; i >= 0; i--) {
        if (set.has(mc[i])) mc.splice(i, 1);
      }
      this.archangelSkyArenaColliderMeshes.length = 0;
    }

    if (this.archangelSkyArenaBankMeshes.length > 0) {
      const set = new Set(this.archangelSkyArenaBankMeshes);
      const bw = this.level.colliderSet.bankWalls;
      for (let i = bw.length - 1; i >= 0; i--) {
        if (set.has(bw[i])) bw.splice(i, 1);
      }
      this.archangelSkyArenaBankMeshes.length = 0;
    }

    if (this.archangelSkyArenaBoxIds.size > 0) {
      const ab = this.level.colliderSet.arenaBoxes;
      for (let i = ab.length - 1; i >= 0; i--) {
        if (this.archangelSkyArenaBoxIds.has(ab[i].id)) {
          ab.splice(i, 1);
        }
      }
      this.archangelSkyArenaBoxIds.clear();
    }

    this.archangelSkyArenaClouds.length = 0;
    if (this.archangelSkyArenaGroup) {
      const group = this.archangelSkyArenaGroup;
      this.archangelSkyArenaGroup = null;
      this.disposeLandmarkGroup(group);
    }
  }

  private resetEnvironmentFreezeEffects(): void {
    this.waterFreezeTarget = 0;
    this.waterFreezeCurrent = 0;
    this.level.setWaterFreezeAmount(0);
    this.renderer.setEnvironmentFreezeState('normal');
    this.particles.setSnowIntensity(0);
  }

  private applyWorldBlueprint(blueprint: WorldGridBlueprint): boolean {
    if (blueprint.id === this.currentWorldId) {
      return false;
    }
    this.currentWorldId = blueprint.id;
    this.resetEnvironmentFreezeEffects();
    this.level.loadWorld(blueprint);
    if (blueprint.id === 'paris' || blueprint.id === 'paris_duel') {
      this.unmountNewYorkLandmark();
      this.mountParisLandmark();
    } else if (blueprint.id === 'newyork' || blueprint.id === 'newyork_duel') {
      this.unmountParisLandmark();
      this.mountNewYorkLandmark();
    } else {
      this.unmountParisLandmark();
      this.unmountNewYorkLandmark();
    }
    this.renderer.applyAtmosphere(blueprint.atmosphere, blueprint.id);
    this.rebuildCoolerTargets();
    this.alleyDoorwaySpawns = [];
    this.balconySpawns = [];
    this.sniperPerches = [];
    this.spawnAnchorsBuilt = false;
    if (this.screen === 'playing') {
      audioSynth.startAmbience(blueprint.id);
    }
    return true;
  }

  private switchWorldIfNeeded(wave: number): boolean {
    const targetBlueprint = this.getWorldBlueprintForWave(wave);
    return this.applyWorldBlueprint(targetBlueprint);
  }

  private selectStartWorld(worldId: WorldId): void {
    if (!this.unlockedWorlds.includes(worldId)) return;
    this.selectedStartWorld = worldId;
    if (this.screen === 'title') {
      this.setupTitleDiorama();
    } else {
      this.syncMetaHud();
    }
  }

  private loadMetaProgress(): void {
    const raw = this.readStorage(META_STORAGE_KEY);
    let breadcrumbs = 0;
    let crowns = 0;
    const unlocked = new Set<WorldId>(['venice']);
    let glacierUnlocked = false;
    let prismUnlocked = false;
    let archangelBeaten = false;

    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<MetaProgress>;
        if (typeof parsed.breadcrumbs === 'number' && Number.isFinite(parsed.breadcrumbs)) {
          breadcrumbs = Math.max(0, Math.round(parsed.breadcrumbs));
        }
        if (typeof parsed.crowns === 'number' && Number.isFinite(parsed.crowns)) {
          crowns = Math.max(0, Math.round(parsed.crowns));
        }
        if (Array.isArray(parsed.unlockedWorlds)) {
          for (const w of parsed.unlockedWorlds as readonly string[]) {
            if (w === 'venice' || w === 'paris' || w === 'newyork') {
              unlocked.add(w);
            } else if (w === 'cathedral') {
              unlocked.add('newyork');
            }
          }
        }
        if (parsed.glacierUnlocked === true) {
          glacierUnlocked = true;
        }
        if (parsed.prismUnlocked === true) {
          prismUnlocked = true;
        }
        if (parsed.archangelBeaten === true) {
          archangelBeaten = true;
          unlocked.add('paris');
          unlocked.add('newyork');
        }
      } catch {
        // Ignore malformed meta storage
      }
    }

    this.metaBreadcrumbs = breadcrumbs;
    this.metaCrowns = crowns;
    this.glacierUnlocked = glacierUnlocked;
    this.prismUnlocked = prismUnlocked;
    this.archangelBeaten = archangelBeaten;
    if (this.glacierUnlocked) {
      this.player.unlockWeapon('glacier');
    }
    if (this.prismUnlocked) {
      this.player.unlockWeapon('prism');
    }
    if (this.archangelBeaten || isBrokenHaloUnlocked()) {
      this.player.unlockWeapon('archangel');
    }
    this.unlockedWorlds = Array.from(unlocked);
    if (!this.unlockedWorlds.includes(this.selectedStartWorld)) {
      this.selectedStartWorld = 'venice';
    }
  }

  private saveMetaProgress(): void {
    const payload: MetaProgress = {
      breadcrumbs: this.metaBreadcrumbs,
      crowns: this.metaCrowns,
      unlockedWorlds: this.unlockedWorlds,
      glacierUnlocked: this.glacierUnlocked,
      prismUnlocked: this.prismUnlocked,
      archangelBeaten: this.archangelBeaten,
    };
    this.writeStorage(META_STORAGE_KEY, JSON.stringify(payload));
  }

  private syncMetaHud(): void {
    this.hud.updateMetaShortcuts(
      this.unlockedWorlds,
      this.selectedStartWorld,
      this.metaBreadcrumbs,
      this.metaCrowns
    );
  }

  // ---------------------------------------------------------------------------
  // Choreographed Wave Ecology, Architectural Spawns & Attack Tokens
  // ---------------------------------------------------------------------------

  private getDistrictForPoint(x: number, footY: number, z: number): DistrictId {
    const districts = this.level.colliderSet.districts;
    if (!districts || districts.length === 0) return 'plaza';

    _districtQueryPt.set(x, footY, z);

    if (footY >= 2.4) {
      for (let i = 0; i < districts.length; i++) {
        if (
          districts[i].id === 'rooftops' &&
          districts[i].bounds.containsPoint(_districtQueryPt)
        ) {
          return 'rooftops';
        }
      }
    }

    let bestContainingId: DistrictId | null = null;
    let bestContainingDistSq = Infinity;
    let nearestId: DistrictId = districts[0].id;
    let nearestDistSq = Infinity;

    for (let i = 0; i < districts.length; i++) {
      const zone = districts[i];
      const dx = x - zone.center.x;
      const dz = z - zone.center.z;
      const dSq = dx * dx + dz * dz;

      if (dSq < nearestDistSq) {
        nearestDistSq = dSq;
        nearestId = zone.id;
      }

      if (zone.bounds.containsPoint(_districtQueryPt) && dSq < bestContainingDistSq) {
        bestContainingDistSq = dSq;
        bestContainingId = zone.id;
      }
    }

    return bestContainingId ?? nearestId;
  }

  private getPlayerDistrict(): DistrictId {
    const footY =
      this.player.position.y -
      (this.player.isSliding ? 0.65 : GameConfig.player.cameraHeight);
    return this.getDistrictForPoint(
      this.player.position.x,
      footY,
      this.player.position.z
    );
  }

  private populateHeatDistricts(activeDistrict: DistrictId): void {
    _heatDistrictSet.clear();
    _heatDistrictSet.add(activeDistrict);
    const districts = this.level.colliderSet.districts;
    if (!districts) return;
    for (let i = 0; i < districts.length; i++) {
      if (districts[i].id === activeDistrict) {
        const adj = districts[i].adjacent;
        for (let j = 0; j < adj.length; j++) {
          _heatDistrictSet.add(adj[j]);
        }
        break;
      }
    }
  }

  private ensureSpawnAnchors(): void {
    if (this.spawnAnchorsBuilt) return;
    this.spawnAnchorsBuilt = true;

    const boxes = this.level.colliderSet.arenaBoxes;
    const alleyDoorways: ArchitecturalSpawn[] = [];
    const balconies: ArchitecturalSpawn[] = [];
    const perches: SniperPerch[] = [];

    const bound = GameConfig.arena.halfSize - 1.5;
    const minX = -bound;
    const maxX = bound;
    const minZ = -bound;
    const maxZ = bound;

    const hasHeadroom = (x: number, y: number, z: number): boolean => {
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i].box;
        if (b.max.y <= y + 0.12 || b.min.y >= y + 1.45) continue;
        if (
          x >= b.min.x - 0.5 &&
          x <= b.max.x + 0.5 &&
          z >= b.min.z - 0.5 &&
          z <= b.max.z + 0.5
        ) {
          return false;
        }
      }
      return true;
    };

    const pushElevatedCandidate = (
      x: number,
      y: number,
      z: number,
      bounds: THREE.Box3,
      explicitDistrict?: DistrictId
    ): void => {
      if (!hasHeadroom(x, y, z)) return;
      const district = explicitDistrict ?? this.getDistrictForPoint(x, y, z);
      if (y <= 6.2) {
        balconies.push({ pos: new THREE.Vector3(x, y, z), district });
      }
      if (y >= 2.8) {
        perches.push({ pos: new THREE.Vector3(x, y, z), bounds, district });
      }
    };

    // 1. Discover Esplanade terraces, 2nd-floor balconies & rooftop Sniper perches from arena geometry
    for (let i = 0; i < boxes.length; i++) {
      const arenaBox = boxes[i];
      if (!arenaBox.isWalkable || arenaBox.isBouncePad || arenaBox.isWire) continue;
      const b = arenaBox.box;
      const sx = b.max.x - b.min.x;
      const sz = b.max.z - b.min.z;
      if (sx < 1.5 || sz < 1.5) continue;
      if (b.max.y >= 1.8 && b.max.y <= 9.5) {
        const boundsClone = b.clone();
        const cols = sx >= 14 ? 3 : sx >= 7.5 ? 2 : 1;
        const rows = sz >= 14 ? 3 : sz >= 7.5 ? 2 : 1;
        for (let ix = 0; ix < cols; ix++) {
          const tx = cols === 1 ? 0.5 : 0.2 + (ix / (cols - 1)) * 0.6;
          const px = b.min.x + sx * tx;
          for (let iz = 0; iz < rows; iz++) {
            const tz = rows === 1 ? 0.5 : 0.2 + (iz / (rows - 1)) * 0.6;
            const pz = b.min.z + sz * tz;
            pushElevatedCandidate(px, b.max.y, pz, boundsClone, arenaBox.district);
          }
        }
      }
    }

    // 2. Discover doorways, colonnade mouths & gated side alleys on ground level (y = 0)
    const step = 2.0;
    for (let x = minX; x <= maxX; x += step) {
      for (let z = minZ; z <= maxZ; z += step) {
        if (!hasHeadroom(x, 0, z)) continue;

        let nearestWallDist = Infinity;
        let hasPosXWall = false;
        let hasNegXWall = false;
        let hasPosZWall = false;
        let hasNegZWall = false;

        for (let i = 0; i < boxes.length; i++) {
          const b = boxes[i].box;
          if (b.max.y < 1.8 || b.min.y > 1.2) continue;
          const cx = x < b.min.x ? b.min.x : x > b.max.x ? b.max.x : x;
          const cz = z < b.min.z ? b.min.z : z > b.max.z ? b.max.z : z;
          const dist = Math.hypot(x - cx, z - cz);
          if (dist < nearestWallDist) {
            nearestWallDist = dist;
          }
          if (dist <= 3.5) {
            if (b.min.x > x && Math.abs(z - cz) < 1.2) hasPosXWall = true;
            if (b.max.x < x && Math.abs(z - cz) < 1.2) hasNegXWall = true;
            if (b.min.z > z && Math.abs(x - cx) < 1.2) hasPosZWall = true;
            if (b.max.z < z && Math.abs(x - cx) < 1.2) hasNegZWall = true;
          }
        }

        const isChuteOrDoorway =
          (hasPosXWall && hasNegXWall) || (hasPosZWall && hasNegZWall);
        const centerDist = Math.hypot(x, z);
        if (
          nearestWallDist >= 0.6 &&
          nearestWallDist <= 2.6 &&
          (isChuteOrDoorway || centerDist >= 10.5)
        ) {
          alleyDoorways.push({
            pos: new THREE.Vector3(x, 0, z),
            district: this.getDistrictForPoint(x, 0, z),
          });
        }
      }
    }

    // 3. Merge explicit DistrictZone anchors for guaranteed heat-zone coverage across all 4 districts
    const districts = this.level.colliderSet.districts ?? [];
    for (let d = 0; d < districts.length; d++) {
      const zone = districts[d];
      for (let a = 0; a < zone.anchors.length; a++) {
        const anchor = zone.anchors[a];
        if (anchor.kind === 'ground' || anchor.kind === 'doorway') {
          alleyDoorways.push({
            pos: anchor.pos.clone(),
            district: anchor.district,
          });
        } else if (anchor.kind === 'balcony') {
          balconies.push({
            pos: anchor.pos.clone(),
            district: anchor.district,
          });
        } else if (anchor.kind === 'perch') {
          perches.push({
            pos: anchor.pos.clone(),
            bounds: (anchor.bounds ?? zone.bounds).clone(),
            district: anchor.district,
          });
        }
      }
    }

    this.alleyDoorwaySpawns = alleyDoorways;
    this.balconySpawns = balconies;
    this.sniperPerches = perches;
  }

  private pickArchitecturalSpawn(
    avoid: readonly THREE.Vector3[],
    allowBalcony: boolean
  ): THREE.Vector3 {
    this.ensureSpawnAnchors();
    const playerPos = avoid[0] ?? this.player.position;
    const minPlayerDist = Math.max(10.0, GameConfig.bots.minSpawnDistanceFromPlayer);
    const activeDistrict = this.getPlayerDistrict();
    this.populateHeatDistricts(activeDistrict);

    const useBalcony =
      allowBalcony && this.balconySpawns.length > 0 && Math.random() < 0.25;
    const primaryPool = useBalcony ? this.balconySpawns : this.alleyDoorwaySpawns;
    const fallbackPool = useBalcony ? this.alleyDoorwaySpawns : this.balconySpawns;

    const selectFromPool = (
      pool: readonly ArchitecturalSpawn[],
      minPDist: number,
      onlyHeatDistricts: boolean,
      minBand?: number,
      maxBand?: number
    ): THREE.Vector3 | null => {
      if (pool.length === 0) return null;
      const minPDistSq = minPDist * minPDist;
      const fwdX = -Math.sin(this.player.yaw);
      const fwdZ = -Math.cos(this.player.yaw);
      let best: THREE.Vector3 | null = null;
      let bestScore = -Infinity;

      for (let i = 0; i < pool.length; i++) {
        const item = pool[i];
        if (onlyHeatDistricts && !_heatDistrictSet.has(item.district)) {
          continue;
        }
        const pt = item.pos;
        const dx = pt.x - playerPos.x;
        const dz = pt.z - playerPos.z;
        const pDistSq = dx * dx + dz * dz;
        if (pDistSq < minPDistSq) continue;

        const pDist = Math.sqrt(pDistSq);
        if (minBand !== undefined && pDist < minBand) continue;
        if (maxBand !== undefined && pDist > maxBand) continue;

        let tooCloseToBot = false;
        for (let j = 1; j < avoid.length; j++) {
          const b = avoid[j];
          const bdx = pt.x - b.x;
          const bdz = pt.z - b.z;
          if (bdx * bdx + bdz * bdz < 1.65 * 1.65) {
            tooCloseToBot = true;
            break;
          }
        }
        if (tooCloseToBot) continue;

        const dotFwd = (dx * fwdX + dz * fwdZ) / Math.max(0.1, pDist);
        const sideOrRearBonus = dotFwd < 0.45 ? 0.55 : 0.0;
        const activeBonus = item.district === activeDistrict ? 0.25 : 0.0;
        const bandBonus = pDist >= 12.0 && pDist <= 34.0 ? 0.3 : 0.0;
        const score = sideOrRearBonus + activeBonus + bandBonus + Math.random() * 0.65;
        if (score > bestScore) {
          bestScore = score;
          best = pt;
        }
      }
      return best ? best.clone() : null;
    };

    const preferHeatZone = Math.random() < 0.85;
    let pick: THREE.Vector3 | null = null;
    if (preferHeatZone) {
      pick =
        selectFromPool(primaryPool, minPlayerDist, true, 12.0, 34.0) ??
        selectFromPool(fallbackPool, minPlayerDist, true, 12.0, 34.0) ??
        selectFromPool(primaryPool, minPlayerDist, true) ??
        selectFromPool(fallbackPool, minPlayerDist, true);
    }

    if (!pick) {
      pick =
        selectFromPool(primaryPool, minPlayerDist, false, 12.0, 34.0) ??
        selectFromPool(fallbackPool, minPlayerDist, false, 12.0, 34.0) ??
        selectFromPool(primaryPool, minPlayerDist, false) ??
        selectFromPool(fallbackPool, minPlayerDist, false);
    }

    if (pick) return pick;

    return this.level.getSafeSpawnPoint(avoid as THREE.Vector3[], minPlayerDist);
  }

  private pickSniperPerch(avoid: readonly THREE.Vector3[]): SniperPerch | null {
    this.ensureSpawnAnchors();
    if (this.sniperPerches.length === 0) return null;
    const playerPos = avoid[0] ?? this.player.position;
    const minOuterDist = GameConfig.bots.perimeterMinPlayerDist;

    const selectPerch = (minDist: number): SniperPerch | null => {
      let best: SniperPerch | null = null;
      let bestScore = -Infinity;
      for (let i = 0; i < this.sniperPerches.length; i++) {
        const perch = this.sniperPerches[i];
        const pDist = Math.hypot(
          perch.pos.x - playerPos.x,
          perch.pos.z - playerPos.z
        );
        if (pDist < minDist) continue;

        let occupied = false;
        for (let j = 1; j < avoid.length; j++) {
          if (perch.pos.distanceToSquared(avoid[j]) < 2.6 * 2.6) {
            occupied = true;
            break;
          }
        }
        if (occupied) continue;

        const score = perch.pos.y * 0.35 + Math.random() * 1.4;
        if (score > bestScore) {
          bestScore = score;
          best = perch;
        }
      }
      return best;
    };

    return selectPerch(minOuterDist) ?? selectPerch(22.0);
  }

  private getWaveMaxConcurrent(): number {
    if (this.gameMode === 'classic') return Math.min(10, 5 + this.wave);
    const waveInWorld = this.getWaveInWorld(this.wave);
    const t = (waveInWorld - 1) / Math.max(1, GameConfig.waves.wavesPerWorld - 1);
    const baseCap = Math.round(
      GameConfig.waves.minConcurrentCap +
        t * (GameConfig.waves.maxConcurrentCap - GameConfig.waves.minConcurrentCap)
    );
    return this.activeMutator?.id === 'bread_ambush' && this.wave >= 2
      ? baseCap + 2
      : baseCap;
  }

  private getWaveInitialSquadCount(): number {
    if (this.waveTotalToSpawn <= 0) return 0;
    if (this.gameMode === 'classic') {
      return Math.min(this.waveTotalToSpawn, Math.min(8, 4 + this.wave));
    }
    const waveInWorld = this.getWaveInWorld(this.wave);
    if (this.wave === 1) {
      return Math.min(this.waveTotalToSpawn, GameConfig.waves.wave1InitialSquad);
    }
    if (this.wave === 2) {
      return Math.min(this.waveTotalToSpawn, GameConfig.waves.wave2InitialSquad);
    }
    if (this.wave === 3) {
      return Math.min(this.waveTotalToSpawn, GameConfig.waves.wave3InitialSquad);
    }
    return Math.min(
      this.waveTotalToSpawn,
      GameConfig.waves.maxInitialSquad,
      6 + waveInWorld
    );
  }

  private getWaveScoreMultiplier(): number {
    return this.activeMutator?.id === 'turbo_fever' ? 1.3 : 1.0;
  }

  private getStyleHeatMultiplier(isBankEvent: boolean): number {
    return isBankEvent && this.activeMutator?.id === 'pinball_overcharge' ? 2 : 1;
  }

  private getBotAirborneLift(baseLift: number): number {
    return this.activeMutator?.id === 'low_grav_bounce' ? baseLift * 1.35 : baseLift;
  }

  private triggerCameraShake(amp: number, duration: number): void {
    this.cameraShakeAmp = Math.max(this.cameraShakeAmp, amp);
    this.cameraShakeDuration = Math.max(this.cameraShakeDuration, duration);
    this.cameraShakeTimer = Math.max(this.cameraShakeTimer, duration);
  }

  private resetWaveMutator(clearKegs: boolean = true): void {
    GameConfig.combat.ricochetDamage = this.baseRicochetDamage;
    GameConfig.player.baseSpeed = this.basePlayerSpeed;
    GameConfig.player.gravity = this.basePlayerGravity;
    GameConfig.player.wingGlideGravity = this.baseWingGlideGravity;
    GameConfig.player.jumpForce = this.baseJumpForce;
    GameConfig.player.flapForce = this.baseFlapForce;
    GameConfig.player.awningBounceVelY = this.baseAwningBounceVelY;
    GameConfig.combat.corkSpeed = this.baseCorkSpeed;
    GameConfig.combat.snapPopSpeed = this.baseSnapPopSpeed;
    GameConfig.combat.railgunSpeed = this.baseRailgunSpeed;
    GameConfig.combat.maxBounces = this.baseMaxBounces;
    GameConfig.combat.snapPopMaxBounces = this.baseSnapPopMaxBounces;
    GameConfig.combat.railgunMaxBounces = this.baseRailgunMaxBounces;
    GameConfig.combat.coolerBlastRadius = this.baseCoolerBlastRadius;
    GameConfig.combat.coolerRespawnSec = this.baseCoolerRespawnSec;
    if (clearKegs && this.mutatorKegIds.size > 0) {
      for (let i = this.miniKegs.length - 1; i >= 0; i--) {
        const keg = this.miniKegs[i];
        if (this.mutatorKegIds.has(keg.id)) {
          keg.alive = false;
          this.renderer.scene.remove(keg.mesh);
          this.miniKegs.splice(i, 1);
        }
      }
      this.mutatorKegIds.clear();
    }
    this.activeMutator = null;
    this.breadAmbushKillCounter = 0;
    this.hud.updateWaveMutator(null);
  }

  private rollAndApplyWaveMutator(): void {
    if (this.wave < 2 || this.activeBosses.length > 0) {
      this.activeMutator = null;
      this.hud.updateWaveMutator(null);
      return;
    }
    const candidates = WAVE_MUTATORS.filter((m) => m.id !== this.lastMutatorId);
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    this.activeMutator = picked;
    this.lastMutatorId = picked.id;

    if (picked.id === 'low_grav_bounce') {
      GameConfig.player.gravity = this.basePlayerGravity * 0.58;
      GameConfig.player.wingGlideGravity = this.baseWingGlideGravity * 0.58;
      GameConfig.player.jumpForce = this.baseJumpForce * 1.25;
      GameConfig.player.flapForce = this.baseFlapForce * 1.25;
      GameConfig.player.awningBounceVelY = this.baseAwningBounceVelY * 1.28;
    } else if (picked.id === 'pinball_overcharge') {
      GameConfig.combat.snapPopMaxBounces = this.baseSnapPopMaxBounces + 2;
      GameConfig.combat.maxBounces = this.baseMaxBounces + 2;
      GameConfig.combat.railgunMaxBounces = this.baseRailgunMaxBounces + 2;
      GameConfig.combat.corkSpeed = this.baseCorkSpeed * 1.24;
      GameConfig.combat.snapPopSpeed = this.baseSnapPopSpeed * 1.24;
      GameConfig.combat.railgunSpeed = this.baseRailgunSpeed * 1.2;
      GameConfig.combat.ricochetDamage = Math.round(this.baseRicochetDamage * 1.2);
    } else if (picked.id === 'turbo_fever') {
      GameConfig.player.baseSpeed = this.basePlayerSpeed * 1.18;
    } else if (picked.id === 'keg_blitz') {
      GameConfig.combat.coolerBlastRadius = this.baseCoolerBlastRadius * 1.5;
      GameConfig.combat.coolerRespawnSec = this.baseCoolerRespawnSec * 0.5;
      for (const cooler of this.level.fizzCoolers) {
        if (!cooler.alive) {
          cooler.respawn();
        }
      }
      const avoid: THREE.Vector3[] = [this.player.position];
      for (const cooler of this.level.fizzCoolers) {
        avoid.push(cooler.position);
      }
      for (let i = 0; i < 5; i++) {
        let spot = this.pickArchitecturalSpawn(avoid, false);
        if (spot.y > 0.25) {
          spot = this.level.getSafeSpawnPoint(avoid, 10.0);
        }
        const keg = this.spawnMiniKeg(spot);
        this.mutatorKegIds.add(keg.id);
        avoid.push(spot);
      }
    }

    this.hud.updateWaveMutator(this.activeMutator);
  }

  private pickRoleForWave(spawnIndex: number): BotRole {
    if (this.gameMode === 'classic') {
      return 'lobber';
    }
    if (this.wave <= 1) {
      // Wave 1: 60% aggressive Runners + 40% flanking Strafe-shooter Lobbers (all 100 HP)
      return spawnIndex % 5 === 1 || spawnIndex % 5 === 3 ? 'lobber' : 'runner';
    }

    let aliveSnipers = 0;
    for (let i = 0; i < this.bots.length; i++) {
      if (!this.bots[i].isDead && this.bots[i].role === 'sniper') {
        aliveSnipers++;
      }
    }

    const roll = spawnIndex % 10;
    if (this.activeMutator?.id === 'bread_ambush') {
      if (roll === 9) return 'enforcer';
      if (roll === 3 || roll === 7) return 'lobber';
      return 'runner';
    }

    if (this.wave === 2) {
      // Wave 2: Runners (~50%), Lobbers (~25%), early Enforcers (~15%), 1 Sniper
      if (roll === 5 || roll === 9) return 'enforcer';
      if (roll === 4 && aliveSnipers < 1) return 'sniper';
      if (roll === 2 || roll === 7) return 'lobber';
      return 'runner';
    }

    // Wave 3+: ~50% Runners, ~20% Lobbers, ~20% Armored Enforcers, ~10% Sniper Gulls (capped at 2 alive)
    if (roll === 5 || roll === 9) return 'enforcer';
    if (roll === 4 && aliveSnipers < 2) return 'sniper';
    if (roll === 2 || roll === 7) return 'lobber';
    return 'runner';
  }

  private pickPerimeterGateSpawn(
    avoid: readonly THREE.Vector3[]
  ): { pos: THREE.Vector3; inwardYaw: number } {
    const gates = this.level.colliderSet.perimeterGates ?? [];
    const playerPos = avoid[0] ?? this.player.position;
    const minPlayerDist = GameConfig.bots.perimeterMinPlayerDist;

    if (gates.length === 0) {
      return {
        pos: this.pickArchitecturalSpawn(avoid, false),
        inwardYaw: 0,
      };
    }

    const edges: readonly BorderEdge[] = ['north', 'east', 'south', 'west'];
    const startEdgeIdx = this.perimeterEdgeCursor % edges.length;
    this.perimeterEdgeCursor = (this.perimeterEdgeCursor + 1) % edges.length;

    const pickFromEdge = (
      edge: BorderEdge | null,
      minDist: number
    ): PerimeterGateSpawn | null => {
      const candidates: PerimeterGateSpawn[] = [];
      for (let i = 0; i < gates.length; i++) {
        const g = gates[i];
        if (edge !== null && g.edge !== edge) continue;
        const pDist = Math.hypot(g.pos.x - playerPos.x, g.pos.z - playerPos.z);
        if (pDist < minDist) continue;

        let occupied = false;
        for (let j = 1; j < avoid.length; j++) {
          const b = avoid[j];
          const dx = g.pos.x - b.x;
          const dz = g.pos.z - b.z;
          if (dx * dx + dz * dz < 1.8 * 1.8) {
            occupied = true;
            break;
          }
        }
        if (!occupied) {
          candidates.push(g);
        }
      }
      if (candidates.length === 0) return null;
      return candidates[Math.floor(Math.random() * candidates.length)];
    };

    for (let offset = 0; offset < edges.length; offset++) {
      const gate = pickFromEdge(edges[(startEdgeIdx + offset) % edges.length], minPlayerDist);
      if (gate) {
        return { pos: gate.pos.clone(), inwardYaw: gate.inwardYaw };
      }
    }

    // Fallback if all perimeter gates are somehow < 34m or crowded: pick farthest gate
    let farthest = gates[0];
    let maxDistSq = -1;
    for (let i = 0; i < gates.length; i++) {
      const g = gates[i];
      const dx = g.pos.x - playerPos.x;
      const dz = g.pos.z - playerPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > maxDistSq) {
        maxDistSq = dSq;
        farthest = g;
      }
    }
    return { pos: farthest.pos.clone(), inwardYaw: farthest.inwardYaw };
  }

  private spawnSingleWaveBot(): void {
    const waveInWorld = this.getWaveInWorld(this.wave);
    const isFrenzy =
      this.gameMode === 'survival' &&
      this.wave > 0 &&
      (this.wave % 5 === 0 || waveInWorld === 12);
    const isBoss = isFrenzy && this.waveBossInitialCount === 0 && this.waveSpawnedCount === 0;
    let role: BotRole = isBoss ? 'enforcer' : this.pickRoleForWave(this.waveSpawnedCount);

    const avoid: THREE.Vector3[] = [this.player.position];
    for (const b of this.bots) {
      if (!b.isDead) avoid.push(b.position);
    }

    let spawnPos: THREE.Vector3;
    let perchBounds: THREE.Box3 | undefined;
    let inwardYaw: number | null = null;

    if (role === 'sniper') {
      const perch = this.pickSniperPerch(avoid);
      if (perch) {
        spawnPos = perch.pos.clone();
        perchBounds = perch.bounds;
      } else {
        role = 'lobber';
        const gate = this.pickPerimeterGateSpawn(avoid);
        spawnPos = gate.pos;
        inwardYaw = gate.inwardYaw;
      }
    } else if (
      this.activeMutator?.id === 'bread_ambush' &&
      this.wave >= 2 &&
      role === 'runner' &&
      this.waveSpawnedCount % 2 === 1
    ) {
      spawnPos = this.pickArchitecturalSpawn(avoid, true);
    } else {
      const gate = this.pickPerimeterGateSpawn(avoid);
      spawnPos = gate.pos;
      inwardYaw = gate.inwardYaw;
    }

    const bot = this.createBot(spawnPos, role, isBoss, perchBounds);
    if (inwardYaw !== null) {
      bot.mesh.rotation.y = inwardYaw;
    }
    this.currentPackBotIds.add(bot.id);
    this.waveSpawnedCount += 1;
  }

  private spawnInitialSquad(count: number): void {
    const cap = Math.min(
      count,
      Math.max(0, this.waveTotalToSpawn - this.waveSpawnedCount),
      Math.max(0, this.getWaveMaxConcurrent() - this.bots.length)
    );
    for (let i = 0; i < cap; i++) {
      this.spawnSingleWaveBot();
    }
    const waveInWorld = this.getWaveInWorld(this.wave);
    const baseInterval = Math.max(
      0.18,
      GameConfig.bots.trickleIntervalSec - (waveInWorld - 1) * 0.025
    );
    this.waveSpawnTimer =
      this.activeMutator?.id === 'bread_ambush' ? baseInterval * 0.82 : baseInterval;
  }

  private updateWaveTrickleSpawner(worldDt: number): void {
    if (this.wave <= 0 || this.isAwaitingPerkPick) return;

    if (this.waveStartGraceTimer > 0) {
      this.waveStartGraceTimer = Math.max(0, this.waveStartGraceTimer - worldDt);
      if (this.waveStartGraceTimer > 0) return;
      this.isIntermission = false;
      if (this.pendingInitialSquadCount > 0) {
        const count = this.pendingInitialSquadCount;
        this.pendingInitialSquadCount = 0;
        this.spawnInitialSquad(count);
        return;
      }
    }

    if (this.waveSpawnedCount >= this.waveTotalToSpawn) return;

    this.waveSpawnTimer -= worldDt;
    if (this.bots.length >= this.getWaveMaxConcurrent()) {
      this.waveSpawnTimer = Math.max(0, this.waveSpawnTimer);
      return;
    }

    if (this.waveSpawnTimer > 0) return;

    this.spawnSingleWaveBot();
    const waveInWorld = this.getWaveInWorld(this.wave);
    const baseInterval = Math.max(
      0.18,
      GameConfig.bots.trickleIntervalSec - (waveInWorld - 1) * 0.025
    );
    this.waveSpawnTimer =
      this.activeMutator?.id === 'bread_ambush' ? baseInterval * 0.82 : baseInterval;
  }

  private startWave(
    waveNum: number,
    announce: boolean = true,
    graceSec: number = 0
  ): void {
    this.wave = Math.max(0, waveNum);
    if (this.wave === 0) {
      this.switchWorldIfNeeded(1);
      this.startWarmupWave(announce);
      return;
    }

    const targetBlueprint = this.getWorldBlueprintForWave(this.wave);
    if (
      announce &&
      this.screen === 'playing' &&
      !this.isGameOver &&
      targetBlueprint.id !== this.currentWorldId &&
      !this.worldTransitionActive
    ) {
      this.startWorldTransitionCutscene(targetBlueprint, this.wave, announce, graceSec);
      return;
    }

    const switchedWorld = this.switchWorldIfNeeded(this.wave);
    if (switchedWorld) {
      for (const c of this.playerCorks) c.destroy(false);
      this.playerCorks.length = 0;
      for (const c of this.botCorks) c.destroy(false);
      this.botCorks.length = 0;
      this.homingCorks.clear();
      for (const f of this.goldenFeathers) f.dispose();
      this.goldenFeathers.length = 0;
      for (const w of this.fizzWaves) {
        this.renderer.scene.remove(w.mesh);
        w.mat.dispose();
      }
      this.fizzWaves.length = 0;
      for (const d of this.baguetteDecoys) {
        this.renderer.scene.remove(d.mesh);
        d.ringMat.dispose();
      }
      this.baguetteDecoys.length = 0;
      for (const v of this.fizzVortices) {
        this.renderer.scene.remove(v.mesh);
        v.ringMat.dispose();
      }
      this.fizzVortices.length = 0;
      for (const k of this.miniKegs) {
        this.renderer.scene.remove(k.mesh);
      }
      this.miniKegs.length = 0;
      this.pendingCoolerChains.length = 0;
      this.botKnockbackVels.clear();
      this.botLastPlayerHitSec.clear();
      const safePos = this.getPlayerSafeSpawnPos();
      this.player.position.set(
        safePos.x,
        safePos.y + GameConfig.player.cameraHeight,
        safePos.z
      );
      this.player.velocity.set(0, 0, 0);
    }

    this.warmupBankMarker.visible = false;
    this.resetWaveMutator();
    this.bossArenaEffects.setMode('none', this.renderer.scene);
    this.player.setGroundFrictionMultiplier(1.0);
    for (const boss of this.activeBosses) boss.dispose();
    this.activeBosses.length = 0;
    this.handledDeadBossIds.clear();
    this.waveBossInitialCount = 0;
    this.waveBossTotalMaxHp = 0;
    this.hud.updateBossHud(false);

    const waveInWorld = this.getWaveInWorld(this.wave);
    const worldIndex = this.getWorldIndex(this.wave);
    const isFrenzy =
      this.gameMode === 'survival' &&
      this.wave > 0 &&
      (this.wave % 5 === 0 || waveInWorld === 12);
    this.waveTotalToSpawn =
      this.gameMode === 'classic'
        ? 6 + this.wave * 2
        : 14 + waveInWorld * 2 + worldIndex * 3;
    this.waveSpawnedCount = 0;
    this.pendingInitialSquadCount = 0;
    this.currentPackBotIds.clear();
    this.waveIntermissionTimer = 0;
    this.waveClearProcessed = false;
    this.isAwaitingPerkPick = false;
    this.waveStartGraceTimer = Math.max(0, graceSec);
    this.isIntermission = this.waveStartGraceTimer > 0;
    this.waveSpawnTimer = 0;
    this.activeAttackTokens.clear();

    let bossBannerText: string | null = null;
    if (this.gameMode === 'survival') {
      const avoid: THREE.Vector3[] = [this.player.position];
      if (this.wave === 6) {
        this.waveTotalToSpawn = Math.min(this.waveTotalToSpawn, 8);
        this.spawnBoss('jacobin', avoid);
        bossBannerText = 'MINI-BOSS // THE JACOBIN ("IL CAPO")';
      } else if (this.wave === 12) {
        this.waveTotalToSpawn = 0;
        this.spawnBoss('ice_pigeon', avoid);
        bossBannerText = 'BOSS // THE ICE PIGEON';
      } else if (this.wave === 18) {
        this.waveTotalToSpawn = Math.min(this.waveTotalToSpawn, 8);
        this.spawnBoss('english_pouter', avoid);
        bossBannerText = 'MINI-BOSS // THE ENGLISH POUTER';
      } else if (this.wave === 24) {
        this.waveTotalToSpawn = 0;
        this.spawnBoss('nicobar_prism', avoid);
        bossBannerText = 'BOSS // THE NICOBAR — PRISM SOVEREIGN';
      } else if (this.wave === 30) {
        this.waveTotalToSpawn = Math.min(this.waveTotalToSpawn, 6);
        const twinA = this.spawnBoss('twin_roller', avoid, 0);
        avoid.push(twinA.position);
        this.spawnBoss('twin_roller', avoid, 1);
        bossBannerText = 'ELITE // TWIN ROLLER ACROBATS';
      } else if (this.wave === 36) {
        this.waveTotalToSpawn = 0;
        this.mountArchangelSkyArena();
        this.spawnBoss('archangel', avoid);
        bossBannerText = 'FINAL BOSS // THE ARCHANGEL';
      }
    }

    this.rollAndApplyWaveMutator();

    const initialSquadCount = this.getWaveInitialSquadCount();
    if (this.waveStartGraceTimer <= 0) {
      this.spawnInitialSquad(initialSquadCount);
    } else {
      this.pendingInitialSquadCount = initialSquadCount;
    }

    const totalWaveEntities = this.waveTotalToSpawn + this.waveBossInitialCount;
    const remaining =
      Math.max(0, this.waveTotalToSpawn - this.waveSpawnedCount) +
      this.bots.length +
      this.getAliveBossCount();
    this.hud.updateWaveProgress(
      this.wave,
      remaining,
      totalWaveEntities,
      isFrenzy
    );

    const startedBossIntro =
      announce && this.gameMode === 'survival' && this.activeBosses.length > 0;
    if (startedBossIntro) {
      this.startBossIntroCutscene();
    }

    if (announce) {
      if (bossBannerText && !startedBossIntro) {
        this.showStatusBanner(bossBannerText, 2800);
        audioSynth.playWaveStart();
      } else if (!startedBossIntro) {
        this.hud.showWaveBanner(this.wave, isFrenzy, this.activeMutator);
        if (this.activeMutator) {
          this.hud.showGoldProcFlash(`CHAOS // ${this.activeMutator.name}`);
          audioSynth.playChaosMutator();
        } else {
          audioSynth.playWaveStart();
        }
      } else {
        audioSynth.playWaveStart();
      }
    }
  }

  private isWarmupSpotClear(x: number, z: number): boolean {
    const bound = GameConfig.arena.halfSize - 1.5;
    if (Math.abs(x) > bound || Math.abs(z) > bound) return false;
    const dx = x - this.player.position.x;
    const dz = z - this.player.position.z;
    if (dx * dx + dz * dz < 4.0 * 4.0) return false;

    const boxes = this.level.colliderSet.arenaBoxes;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i].box;
      if (b.max.y <= 0.15 || b.min.y >= 1.45) continue;
      if (
        x >= b.min.x - 0.55 &&
        x <= b.max.x + 0.55 &&
        z >= b.min.z - 0.55 &&
        z <= b.max.z + 0.55
      ) {
        return false;
      }
    }
    return true;
  }

  private computeWarmupLayout(): {
    wallPos: THREE.Vector3;
    wallNormal: THREE.Vector3;
    targets: [THREE.Vector3, THREE.Vector3];
  } {
    const spawnEye = new THREE.Vector3(this.player.position.x, 1.45, this.player.position.z);
    const candidateDirs: THREE.Vector3[] = [];
    const markedBoard = this.level.colliderSet.bankWalls.find(
      (obj) => obj.userData?.colliderId === 'bankboard_warmup_ne'
    );
    if (markedBoard) {
      const boardPos = new THREE.Vector3();
      markedBoard.getWorldPosition(boardPos);
      const toBoard = boardPos.sub(spawnEye);
      toBoard.y = 0;
      if (toBoard.lengthSq() > 1e-4) {
        candidateDirs.push(toBoard.normalize());
      }
    }

    const angles = [
      0.44, -0.44, 0.28, -0.28, 0.58, -0.58, 0.16, -0.16,
      0.85, -0.85, 1.2, -1.2, 1.57, -1.57, 2.0, -2.0, 2.4, -2.4, 2.8, -2.8, Math.PI,
    ];
    for (let i = 0; i < angles.length; i++) {
      const ang = angles[i];
      candidateDirs.push(new THREE.Vector3(Math.sin(ang), 0, -Math.cos(ang)).normalize());
    }

    const normalMatrix = new THREE.Matrix3();
    const worldNormal = new THREE.Vector3();
    const reflDir = new THREE.Vector3();
    const tangent = new THREE.Vector3();
    const targetEye = new THREE.Vector3();

    for (let i = 0; i < candidateDirs.length; i++) {
      const candidateDir = candidateDirs[i];
      _losRay.set(spawnEye, candidateDir);
      _losRay.near = 1.0;
      _losRay.far = 32.0;
      const hits = _losRay.intersectObjects(this.level.colliderSet.bankWalls, false);

      for (let h = 0; h < hits.length; h++) {
        const hit = hits[h];
        if (hit.object.userData?.isFloor) continue;
        if (hit.distance < 4.5 || hit.distance > 32.0 || !hit.face) continue;

        normalMatrix.getNormalMatrix(hit.object.matrixWorld);
        worldNormal.copy(hit.face.normal).applyMatrix3(normalMatrix).normalize();
        if (Math.abs(worldNormal.y) > 0.25) continue;
        worldNormal.y = 0;
        if (worldNormal.lengthSq() < 1e-4) continue;
        worldNormal.normalize();
        if (worldNormal.dot(candidateDir) > 0) {
          worldNormal.negate();
        }

        const wallPos = new THREE.Vector3(hit.point.x, 1.35, hit.point.z);
        const dot = candidateDir.dot(worldNormal);
        reflDir.copy(candidateDir).addScaledVector(worldNormal, -2 * dot);
        reflDir.y = 0;
        if (reflDir.lengthSq() < 1e-4) continue;
        reflDir.normalize();
        tangent.set(-worldNormal.z, 0, worldNormal.x);

        const p1Candidates = [
          new THREE.Vector3(
            wallPos.x + reflDir.x * 2.6,
            0,
            wallPos.z + reflDir.z * 2.6
          ),
          new THREE.Vector3(
            wallPos.x + worldNormal.x * 2.4 + tangent.x * 1.4,
            0,
            wallPos.z + worldNormal.z * 2.4 + tangent.z * 1.4
          ),
        ];

        for (const p1 of p1Candidates) {
          if (!this.isWarmupSpotClear(p1.x, p1.z)) continue;
          targetEye.set(p1.x, 0.75, p1.z);
          const distFromWall = wallPos.distanceTo(targetEye);
          if (!this.hasLineOfSight(wallPos, targetEye, distFromWall)) continue;

          const p2Candidates = [
            new THREE.Vector3(
              wallPos.x + reflDir.x * 5.2,
              0,
              wallPos.z + reflDir.z * 5.2
            ),
            new THREE.Vector3(
              wallPos.x + reflDir.x * 4.4,
              0,
              wallPos.z + reflDir.z * 4.4
            ),
            new THREE.Vector3(
              wallPos.x + worldNormal.x * 2.4 - tangent.x * 1.6,
              0,
              wallPos.z + worldNormal.z * 2.4 - tangent.z * 1.6
            ),
            new THREE.Vector3(
              p1.x + tangent.x * 2.4,
              0,
              p1.z + tangent.z * 2.4
            ),
            new THREE.Vector3(
              p1.x - tangent.x * 2.4,
              0,
              p1.z - tangent.z * 2.4
            ),
          ];

          for (const p2 of p2Candidates) {
            if (!this.isWarmupSpotClear(p2.x, p2.z)) continue;
            if (p1.distanceToSquared(p2) < 1.8 * 1.8) continue;
            targetEye.set(p2.x, 0.75, p2.z);
            if (!this.hasLineOfSight(wallPos, targetEye, wallPos.distanceTo(targetEye))) continue;
            return {
              wallPos,
              wallNormal: worldNormal.clone(),
              targets: [p1, p2],
            };
          }
        }
        break;
      }
    }

    const fb1 = this.pickArchitecturalSpawn([this.player.position], false);
    fb1.y = 0;
    const fb2 = this.pickArchitecturalSpawn([this.player.position, fb1], false);
    fb2.y = 0;
    return {
      wallPos: new THREE.Vector3(fb1.x, 1.35, fb1.z - 2.2),
      wallNormal: new THREE.Vector3(0, 0, 1),
      targets: [fb1, fb2],
    };
  }

  private startWarmupWave(announce: boolean = true): void {
    this.wave = 0;
    this.resetWaveMutator();
    this.waveTotalToSpawn = 2;
    this.waveSpawnedCount = 2;
    this.currentPackBotIds.clear();
    this.waveIntermissionTimer = 0;
    this.activeAttackTokens.clear();

    const layout = this.computeWarmupLayout();
    this.warmupBankMarker.position
      .copy(layout.wallPos)
      .addScaledVector(layout.wallNormal, 0.04);
    this.warmupBankMarker.quaternion.setFromUnitVectors(_zAxis, layout.wallNormal);
    this.warmupBankMarker.scale.setScalar(1);
    this.warmupBankMarker.visible = true;

    for (let i = 0; i < layout.targets.length; i++) {
      this.botSerial += 1;
      const bot = new Bot(this.renderer.scene, layout.targets[i], {
        role: 'lobber',
        id: `bot_${this.botSerial}`,
        isPassive: true,
      });
      this.bots.push(bot);
      this.botTargets.push(bot.getProjectileTarget());
      this.currentPackBotIds.add(bot.id);
    }

    this.hud.updateWaveProgress(0, this.bots.length, this.waveTotalToSpawn, false);
    this.hud.updateStragglerIndicators(_stragglerIndicators, 0);
    if (announce) {
      this.hud.showWaveBanner(0, false);
    }
  }

  private skipWarmupToWave1(): void {
    if (this.screen !== 'playing' || this.isGameOver) return;
    if (this.introFlyInActive) {
      this.skipIntroFlyIn();
    }
    if (this.wave !== 0) return;
    this.writeStorage(WARMUP_DONE_STORAGE_KEY, '1');
    for (const b of this.bots) b.dispose();
    this.bots.length = 0;
    this.botTargets.length = 0;
    for (const boss of this.activeBosses) boss.dispose();
    this.activeBosses.length = 0;
    this.handledDeadBossIds.clear();
    this.waveBossInitialCount = 0;
    this.waveBossTotalMaxHp = 0;
    this.hud.updateBossHud(false);
    this.activeAttackTokens.clear();
    this.currentPackBotIds.clear();
    this.botLastPlayerHitSec.clear();
    this.warmupBankMarker.visible = false;
    this.player.reloadInstant();
    this.startWave(1, true);
  }

  private createBot(
    spawn: THREE.Vector3,
    role: BotRole,
    isBoss: boolean,
    perchBounds?: THREE.Box3
  ): Bot {
    this.botSerial += 1;
    const bot = new Bot(this.renderer.scene, spawn, {
      role,
      isBoss,
      id: `bot_${this.botSerial}`,
      perchBounds,
    });
    this.bots.push(bot);
    this.botTargets.push(bot.getProjectileTarget());
    return bot;
  }

  private getPerkRank(id: FizzPerkId): 0 | 1 | 2 {
    const found = this.equippedPerks.find((p) => p.id === id);
    return found ? found.rank : 0;
  }

  private hasPerk(id: FizzPerkId): boolean {
    return this.getPerkRank(id) > 0;
  }

  private triggerGoldProcFeedback(perkId: FizzPerkId, worldPos: THREE.Vector3): void {
    if (this.getPerkRank(perkId) !== 2) return;
    const nowSec = performance.now() * 0.001;
    if (nowSec - this.lastGoldProcFeedbackSec < 0.22) return;
    this.lastGoldProcFeedbackSec = nowSec;
    const card = FIZZ_PERK_CATALOG.find((c) => c.id === perkId);
    const badge = card ? `${card.title} ★` : 'RANK II ★';
    this.particles.emitGoldProcBurst(worldPos, badge);
    audioSynth.playGoldUpgradeProc();
    this.hud.showGoldProcFlash(badge);
  }

  private recordPlayerHitOnBot(botId: string): void {
    this.botLastPlayerHitSec.set(botId, this.elapsedRunSec);
  }

  private findBotByMesh(obj: THREE.Object3D): Bot | null {
    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      if (bot.mesh === obj || bot.getProjectileTarget().mesh === obj) {
        return bot;
      }
    }
    return null;
  }

  private findBossByMesh(obj: THREE.Object3D): BossBot | null {
    for (let i = 0; i < this.activeBosses.length; i++) {
      const boss = this.activeBosses[i];
      if (boss.mesh === obj) {
        return boss;
      }
    }
    return null;
  }

  private spawnBoss(
    breed: BossBreedId,
    avoid: readonly THREE.Vector3[],
    twinIndex?: number
  ): BossBot {
    const spawnPos =
      breed === 'archangel' && this.archangelSkyArenaMounted
        ? new THREE.Vector3(0, 42.0, -16.5)
        : this.pickPerimeterGateSpawn(avoid).pos;
    const boss = new BossBot(this.renderer.scene, breed, spawnPos, {
      particles: this.particles,
      twinIndex,
    });
    this.activeBosses.push(boss);
    this.waveBossInitialCount += 1;
    this.waveBossTotalMaxHp += boss.maxHp;

    if (breed === 'ice_pigeon') {
      this.bossArenaEffects.setMode('ice_freeze', this.renderer.scene);
    } else if (breed === 'nicobar_prism') {
      this.bossArenaEffects.setMode('nicobar_prism', this.renderer.scene);
    } else if (breed === 'archangel') {
      this.bossArenaEffects.setMode('archangel_divine', this.renderer.scene);
    }

    return boss;
  }

  private getAliveBossCount(): number {
    let count = 0;
    for (let i = 0; i < this.activeBosses.length; i++) {
      if (!this.activeBosses[i].isDead) count++;
    }
    return count;
  }

  private getPlayerMaxFeathers(): number {
    return this.input.isTouchDevice()
      ? GameConfig.mobile.maxFeathers
      : GameConfig.player.maxFeathers;
  }

  private collectLiveBotPositions(): THREE.Vector3[] {
    _botPositions.length = 0;
    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      if (!bot.isDead) _botPositions.push(bot.position);
    }
    for (let i = 0; i < this.activeBosses.length; i++) {
      const boss = this.activeBosses[i];
      if (!boss.isDead) _botPositions.push(boss.position);
    }
    return _botPositions;
  }

  private syncHudFeathers(): void {
    const maxDisplay = Math.max(this.getPlayerMaxFeathers(), this.player.feathers);
    this.hud.updateFeathers(this.player.feathers, maxDisplay);
    this.lastFeathersShown = this.player.feathers;
  }

  private pruneDeadBots(): void {
    for (let i = this.bots.length - 1; i >= 0; i--) {
      const bot = this.bots[i];
      if (bot.isDead) {
        this.spawnPigeonRagdoll(bot);
        this.minorAngelBotIds.delete(bot.id);
        this.activeAttackTokens.delete(bot.id);
        this.currentPackBotIds.delete(bot.id);
        this.stunnedBots.delete(bot.id);
        this.frozenBots.delete(bot.id);
        this.botKnockbackVels.delete(bot.id);
        this.botLastPlayerHitSec.delete(bot.id);
        bot.dispose();
        this.bots.splice(i, 1);
        this.botTargets.splice(i, 1);
      }
    }
  }

  private spawnPigeonRagdoll(bot: Bot): void {
    if (this.activeRagdolls.length >= 10) {
      const oldest = this.activeRagdolls.shift();
      if (oldest) this.renderer.scene.remove(oldest.group);
    }
    const group = bot.createRagdollClone();
    const dx = bot.position.x - this.player.position.x;
    const dz = bot.position.z - this.player.position.z;
    const dist = Math.hypot(dx, dz);
    const dirX = dist > 0.05 ? dx / dist : Math.sin(this.player.yaw);
    const dirZ = dist > 0.05 ? dz / dist : -Math.cos(this.player.yaw);
    const kb = this.botKnockbackVels.get(bot.id);
    const launchSpeed = 11.5 + Math.random() * 5.5;
    const vx = (kb ? kb.x * 0.65 : 0) + dirX * launchSpeed + (Math.random() - 0.5) * 3.0;
    const vz = (kb ? kb.z * 0.65 : 0) + dirZ * launchSpeed + (Math.random() - 0.5) * 3.0;
    const vy = 6.8 + Math.random() * 3.8;
    const spinSign = Math.random() < 0.5 ? -1 : 1;

    this.renderer.scene.add(group);
    this.activeRagdolls.push({
      group,
      vx,
      vy,
      vz,
      rx: (9 + Math.random() * 8) * spinSign,
      ry: (8 + Math.random() * 10) * -spinSign,
      rz: (7 + Math.random() * 8) * spinSign,
      life: 1.05,
      bounced: false,
      squash: 0,
    });
  }

  private updateRagdolls(dt: number): void {
    if (this.activeRagdolls.length === 0) return;
    for (let i = this.activeRagdolls.length - 1; i >= 0; i--) {
      const r = this.activeRagdolls[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.particles.emitFeatherBurst(r.group.position, 8);
        this.renderer.scene.remove(r.group);
        this.activeRagdolls.splice(i, 1);
        continue;
      }

      r.vy -= 24.0 * dt;
      r.group.position.x += r.vx * dt;
      r.group.position.y += r.vy * dt;
      r.group.position.z += r.vz * dt;
      r.group.rotation.x += r.rx * dt;
      r.group.rotation.y += r.ry * dt;
      r.group.rotation.z += r.rz * dt;

      if (r.group.position.y < 0.28) {
        r.group.position.y = 0.28;
        if (!r.bounced && r.vy < -2.0) {
          r.bounced = true;
          r.vy = Math.abs(r.vy) * 0.48;
          r.vx *= 0.68;
          r.vz *= 0.68;
          r.rx *= 0.6;
          r.rz *= 0.6;
          r.squash = 1.0;
        } else {
          r.vy = 0;
          r.vx *= Math.max(0, 1 - dt * 5.0);
          r.vz *= Math.max(0, 1 - dt * 5.0);
          r.rx *= Math.max(0, 1 - dt * 6.0);
          r.ry *= Math.max(0, 1 - dt * 6.0);
          r.rz *= Math.max(0, 1 - dt * 6.0);
        }
      }

      if (r.squash > 0) {
        r.squash = Math.max(0, r.squash - dt * 5.5);
        const s = r.squash;
        r.group.scale.set(1 + s * 0.28, 1 - s * 0.34, 1 + s * 0.28);
      } else if (r.life < 0.18) {
        const shrink = Math.max(0.05, r.life / 0.18);
        r.group.scale.setScalar(shrink);
      }
    }
  }

  private pruneDeadBosses(): void {
    for (let i = this.activeBosses.length - 1; i >= 0; i--) {
      const boss = this.activeBosses[i];
      if (boss.isDead) {
        boss.dispose();
        this.activeBosses.splice(i, 1);
      }
    }
    if (this.activeBosses.length === 0) {
      this.bossArenaEffects.setMode('none', this.renderer.scene);
      this.player.setGroundFrictionMultiplier(1.0);
    }
  }

  private onBossKilledEffects(boss: BossBot, at: THREE.Vector3): void {
    if (this.handledDeadBossIds.has(boss.id)) return;
    this.handledDeadBossIds.add(boss.id);

    this.spawnGoldenFeather(at);
    this.particles.emitFeatherBurst(at, 28, 0xffd32a);
    this.particles.emitBreadcrumbBurst(at, 18);

    if (this.getAliveBossCount() === 0) {
      this.bossArenaEffects.setMode('none', this.renderer.scene);
      this.player.setGroundFrictionMultiplier(1.0);
    }

    if (boss.breed === 'ice_pigeon') {
      if (!this.glacierUnlocked) {
        this.glacierUnlocked = true;
        this.saveMetaProgress();
      }
      this.player.unlockWeapon('glacier');
      this.player.selectWeaponSlot('glacier');
      this.hud.updateWeaponStance(
        this.player.weaponSlot,
        this.player.quickShivReady,
        this.player.unlockedBottles
      );
      audioSynth.playSignJackpotDing();
      this.showStatusBanner('[2] GLACIER ICE EVOLVED!', 2600);
    } else if (boss.breed === 'nicobar_prism') {
      if (!this.prismUnlocked) {
        this.prismUnlocked = true;
        this.saveMetaProgress();
      }
      this.player.unlockWeapon('prism');
      this.player.selectWeaponSlot('prism');
      this.hud.updateWeaponStance(
        this.player.weaponSlot,
        this.player.quickShivReady,
        this.player.unlockedBottles
      );
      audioSynth.playSignJackpotDing();
      this.showStatusBanner('[3] NICOBAR PRISM EVOLVED!', 2600);
    } else if (boss.breed === 'archangel') {
      this.archangelBeaten = true;
      this.player.unlockWeapon('archangel');
      this.player.selectWeaponSlot('archangel');
      this.hud.updateWeaponStance(
        this.player.weaponSlot,
        this.player.quickShivReady,
        this.player.unlockedBottles
      );
      unlockBrokenHalo(() => {
        this.showStatusBanner(
          '[6] ARCHANGEL HALO + BROKEN HALO COSMETIC UNLOCKED!',
          3200
        );
      });
      this.mpUI?.setArchangelUnlocked(true);
      this.saveMetaProgress();
      // Massive golden feather celebration fountain
      this.particles.emitFeatherBurst(at, 64, 0xffd32a);
      this.particles.emitBreadcrumbBurst(at, 36);
      this.spawnVisualRing(at, 16.0, 26.0, 0xffd32a);
      this.spawnGoldenFeather(at.clone().add(new THREE.Vector3(-1.2, 0.4, 0.8)));
      this.spawnGoldenFeather(at.clone().add(new THREE.Vector3(1.2, 0.4, -0.8)));
      audioSynth.playGoldenFeather();
      audioSynth.playSignJackpotDing();
      const maxFeathers = this.getPlayerMaxFeathers();
      this.player.feathers = Math.max(this.player.feathers, maxFeathers);
      this.syncHudFeathers();
      this.player.reloadInstant();
    }
  }

  private requestAttackToken = (botId: string): boolean => {
    if (this.activeAttackTokens.has(botId)) return true;
    const cap = Math.min(GameConfig.combat.attackTokenCap, 1 + this.wave);
    if (this.activeAttackTokens.size >= cap) {
      return false;
    }
    this.activeAttackTokens.add(botId);
    return true;
  };

  private releaseAttackToken = (botId: string): void => {
    this.activeAttackTokens.delete(botId);
  };

  // ---------------------------------------------------------------------------
  // Projectiles, Parry & Interactive Toys
  // ---------------------------------------------------------------------------

  private handleBossSummonDecoys(
    boss: BossBot,
    positions: readonly THREE.Vector3[]
  ): void {
    if (boss.isDead || boss.breed !== 'archangel') return;

    // Prune stale IDs and cap concurrent Minor Angels to keep Sky Arena readable
    for (const id of this.minorAngelBotIds) {
      if (!this.bots.some((b) => !b.isDead && b.id === id)) {
        this.minorAngelBotIds.delete(id);
      }
    }
    const maxMinorAngels = 5;
    if (this.minorAngelBotIds.size >= maxMinorAngels) return;

    if (!this.minorAngelHaloGeo) {
      this.minorAngelHaloGeo = new THREE.TorusGeometry(0.26, 0.032, 8, 18);
      this.minorAngelHaloGeo.rotateX(Math.PI / 2);
      this.minorAngelWingGeo = new THREE.BoxGeometry(0.56, 0.032, 0.18);
      this.minorAngelGoldMat = new THREE.MeshLambertMaterial({
        color: 0xffd32a,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.9,
      });
      this.minorAngelIvoryMat = new THREE.MeshLambertMaterial({
        color: 0xfefce8,
        emissive: 0xfef08a,
        emissiveIntensity: 0.55,
      });
    }

    const available = maxMinorAngels - this.minorAngelBotIds.size;
    const spawnCount = Math.min(available, positions.length);
    for (let i = 0; i < spawnCount; i++) {
      const pos = positions[i];
      const role: BotRole = i % 2 === 0 ? 'runner' : 'lobber';
      const angel = this.createBot(pos, role, false);
      this.minorAngelBotIds.add(angel.id);

      // Attach radiant golden halo & ivory-gold seraphic wing extensions
      const halo = new THREE.Mesh(this.minorAngelHaloGeo, this.minorAngelGoldMat!);
      halo.position.set(0, 1.38, 0.16);
      halo.raycast = NOOP_RAYCAST;
      angel.mesh.add(halo);

      const leftAngelWing = new THREE.Mesh(this.minorAngelWingGeo!, this.minorAngelIvoryMat!);
      leftAngelWing.position.set(-0.46, 0.78, -0.04);
      leftAngelWing.rotation.z = 0.38;
      leftAngelWing.rotation.y = -0.22;
      leftAngelWing.raycast = NOOP_RAYCAST;
      angel.mesh.add(leftAngelWing);

      const rightAngelWing = new THREE.Mesh(this.minorAngelWingGeo!, this.minorAngelIvoryMat!);
      rightAngelWing.position.set(0.46, 0.78, -0.04);
      rightAngelWing.rotation.z = -0.38;
      rightAngelWing.rotation.y = 0.22;
      rightAngelWing.raycast = NOOP_RAYCAST;
      angel.mesh.add(rightAngelWing);

      this.particles.emitFeatherBurst(pos, 12, 0xffd32a);
    }

    if (spawnCount > 0) {
      audioSynth.playGoldenFeather();
    }
  }

  private spawnPlayerCork(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    mode:
      | 'snap'
      | 'railgun'
      | 'classic'
      | 'scatter'
      | 'seltzer'
      | 'glacier'
      | 'prism'
      | 'archangel'
  ): void {
    if (this.isMultiplayerSession) {
      const room = this.mpController.getRoom();
      if (!room || room.state !== 'playing' || !this.mpController.isLocalPlayerAlive()) {
        this.player.reloadInstant();
        return;
      }
      this.playWeaponFireSfx(mode);
      const corkMode =
        mode === 'railgun'
          ? 'railgun'
          : mode === 'scatter'
            ? 'scatter_pellet'
            : mode === 'seltzer'
              ? 'seltzer_burst'
              : mode === 'glacier'
                ? 'glacier_cryo'
                : mode === 'prism'
                  ? 'prism_beam'
                  : mode === 'archangel'
                    ? 'archangel_beam'
                    : 'snap';
      this.spawnSinglePlayerCork(origin.clone(), direction.clone(), corkMode, false);
      const mpSlot: MpWeaponSlot =
        mode === 'railgun' ? 'popgun' : this.player.weaponSlot;
      const fireSpeed =
        mode === 'railgun' ? GameConfig.combat.railgunSpeed : undefined;
      this.mpController.sendFireCork(origin, direction, mpSlot, fireSpeed);
      return;
    }
    if (this.bossRewardActive) {
      this.player.reloadInstant();
      return;
    }
    if (
      this.introFlyInActive ||
      this.introFlyInJustSkippedTimer > 0 ||
      this.worldTransitionActive ||
      this.worldTransitionJustSkippedTimer > 0 ||
      this.bossIntroActive ||
      this.bossIntroJustSkippedTimer > 0
    ) {
      this.restorePlayerAmmoAfterBossIntro();
      return;
    }
    this.playWeaponFireSfx(mode);

    if (mode === 'scatter') {
      this.spawnSinglePlayerCork(origin.clone(), direction.clone(), 'scatter_pellet', false);
      return;
    }

    if (mode === 'seltzer') {
      this.spawnSinglePlayerCork(origin.clone(), direction.clone(), 'seltzer_burst', false);
      return;
    }

    if (mode === 'glacier' || this.player.weaponSlot === 'glacier') {
      if (mode === 'glacier' || mode === 'snap') {
        this.spawnSinglePlayerCork(origin.clone(), direction.clone(), 'glacier_cryo', false);
        return;
      }

      if (mode === 'railgun') {
        this.spawnSinglePlayerCork(origin, direction, 'railgun', false);
        const cryoAnglesDeg = [-7, 7];
        for (let i = 0; i < cryoAnglesDeg.length; i++) {
          const cryoDir = direction
            .clone()
            .applyAxisAngle(_yAxis, THREE.MathUtils.degToRad(cryoAnglesDeg[i]))
            .normalize();
          this.spawnSinglePlayerCork(origin.clone(), cryoDir, 'glacier_cryo', false);
        }
        return;
      }
    }

    if (mode === 'prism' || this.player.weaponSlot === 'prism') {
      if (mode === 'prism' || mode === 'snap') {
        const fanAnglesDeg = [-5.5, 0, 5.5];
        for (let i = 0; i < fanAnglesDeg.length; i++) {
          const fanDir = direction.clone();
          if (fanAnglesDeg[i] !== 0) {
            fanDir
              .applyAxisAngle(_yAxis, THREE.MathUtils.degToRad(fanAnglesDeg[i]))
              .normalize();
          }
          this.spawnSinglePlayerCork(origin.clone(), fanDir, 'prism_beam', false);
        }
        return;
      }

      if (mode === 'railgun') {
        this.spawnSinglePlayerCork(origin, direction, 'railgun', false);
        const seekerAnglesDeg = [-8.5, 8.5];
        for (let i = 0; i < seekerAnglesDeg.length; i++) {
          const seekerDir = direction
            .clone()
            .applyAxisAngle(_yAxis, THREE.MathUtils.degToRad(seekerAnglesDeg[i]))
            .normalize();
          this.spawnSinglePlayerCork(origin.clone(), seekerDir, 'prism_beam', true);
        }
        return;
      }
    }

    if (mode === 'archangel' || this.player.weaponSlot === 'archangel') {
      this.spawnSinglePlayerCork(origin.clone(), direction.clone(), 'archangel_beam', false);
      return;
    }

    this.spawnSinglePlayerCork(origin, direction, mode, false);
  }

  private playWeaponFireSfx(
    mode:
      | 'snap'
      | 'railgun'
      | 'classic'
      | 'scatter'
      | 'seltzer'
      | 'glacier'
      | 'prism'
      | 'archangel'
  ): void {
    const nowMs = performance.now();
    if (mode === 'seltzer') {
      if (this.lastSeltzerSfxTimeMs >= 0 && nowMs - this.lastSeltzerSfxTimeMs < 14) {
        return;
      }
      this.seltzerSfxBurstIndex =
        this.lastSeltzerSfxTimeMs >= 0 && nowMs - this.lastSeltzerSfxTimeMs < 180
          ? (this.seltzerSfxBurstIndex + 1) % 3
          : 0;
      this.lastSeltzerSfxTimeMs = nowMs;
      audioSynth.playSeltzerBurst(this.seltzerSfxBurstIndex);
      return;
    }

    const sfxKey =
      mode === 'archangel' || (this.player.weaponSlot === 'archangel' && mode !== 'classic')
        ? 'archangel'
        : mode === 'railgun'
          ? 'railgun'
          : mode === 'scatter'
            ? 'scatter'
            : mode === 'glacier' || (this.player.weaponSlot === 'glacier' && mode === 'snap')
              ? 'glacier'
              : mode === 'prism' || (this.player.weaponSlot === 'prism' && mode === 'snap')
                ? 'prism'
                : 'cork';

    if (
      this.lastFireSfxMode === sfxKey &&
      this.lastFireSfxTimeMs >= 0 &&
      nowMs - this.lastFireSfxTimeMs < 16
    ) {
      return;
    }
    this.lastFireSfxMode = sfxKey;
    this.lastFireSfxTimeMs = nowMs;

    switch (sfxKey) {
      case 'archangel':
        audioSynth.playArchangelBeam();
        break;
      case 'railgun':
        audioSynth.playRailgunFire();
        break;
      case 'scatter':
        audioSynth.playScatterBlast();
        break;
      case 'glacier':
        audioSynth.playGlacierShot();
        break;
      case 'prism':
        audioSynth.playPrismShot();
        break;
      default:
        audioSynth.playCorkPop();
        break;
    }
  }

  private spawnSinglePlayerCork(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    mode:
      | 'snap'
      | 'railgun'
      | 'classic'
      | 'scatter_pellet'
      | 'seltzer_burst'
      | 'glacier_cryo'
      | 'prism_beam'
      | 'archangel_beam',
    isHoming: boolean
  ): void {
    // Player.tryShoot already fans snapPopSpreadCount calls to onFireCork without extra Fizz cost.
    const mutatorBonusBounces =
      this.activeMutator?.id === 'pinball_overcharge' ? 2 : 0;
    const snapMaxBounces =
      mode === 'snap'
        ? GameConfig.combat.snapPopMaxBounces + this.player.weaponUpgrades.snapPopBonusBounces
        : mode === 'glacier_cryo' || mode === 'prism_beam' || mode === 'archangel_beam'
          ? (this.hasPerk('pinball_wizard')
              ? 8 + mutatorBonusBounces
              : 3 + this.player.weaponUpgrades.snapPopBonusBounces + mutatorBonusBounces)
          : mode === 'scatter_pellet'
            ? 2 + this.player.weaponUpgrades.snapPopBonusBounces + mutatorBonusBounces
            : mode === 'seltzer_burst'
              ? 1 + this.player.weaponUpgrades.snapPopBonusBounces + mutatorBonusBounces
              : undefined;
    const hasPinball = this.hasPerk('pinball_wizard');
    const hasDrill =
      (mode === 'railgun' || mode === 'archangel_beam') &&
      this.hasPerk('corkscrew_drill');

    let cork!: CorkProjectile;
    cork = new CorkProjectile(
      this.renderer.scene,
      origin,
      direction,
      true,
      this.particles,
      {
        mode,
        maxBounces: snapMaxBounces,
        pinballGrowth: hasPinball,
        pierceArmor: hasDrill || mode === 'archangel_beam',
        onDrillShockwave: hasDrill
          ? (hitPoint, dir) => this.handleDrillShockwave(hitPoint, dir)
          : undefined,
        boreMult:
          mode === 'railgun' || mode === 'archangel_beam'
            ? this.player.weaponUpgrades.railgunBoreMult
            : 1.0,
        audioCallback: (event, bounceIndex) => {
          if (event === 'ricochet') {
            audioSynth.playRicochet(bounceIndex);
          }
        },
        onSpawnProjectile: (child) => {
          this.playerCorks.push(child);
        },
        onMiss: () => {
          if (this.gameMode === 'classic') {
            this.player.onCorkMissed();
          }
        },
        onHit: (isRicochet, targetObj, bounceCount, hitPoint, result, meta) =>
          this.handlePlayerCorkHit(
            isRicochet,
            hitPoint,
            result,
            meta?.mode,
            bounceCount,
            cork,
            targetObj,
            meta
          ),
        onTavernSignHit: (hitPoint, signId) => {
          const outcome = this.level.triggerTargetPropHit(signId);
          if (outcome?.kind === 'chandelier' && outcome.triggered) {
            this.player.refundFizz(100);
            this.spawnGoldenFeather(outcome.position);
            const shardCount = GameConfig.props.chandelierShrapnelCount;
            for (let i = 0; i < shardCount; i++) {
              const ang = (i * Math.PI * 2) / shardCount;
              const dir = new THREE.Vector3(Math.sin(ang), -0.28, Math.cos(ang)).normalize();
              let shard!: CorkProjectile;
              shard = new CorkProjectile(
                this.renderer.scene,
                outcome.position.clone().addScaledVector(dir, 0.45),
                dir,
                true,
                this.particles,
                {
                  mode: 'shrapnel',
                  isShrapnel: true,
                  maxBounces: 3,
                  enableMagnetism: true,
                  suppressSpawnAudio: true,
                  audioCallback: (event, bounceIndex, pos) => {
                    if (event === 'ricochet') {
                      const sp = audioSynth.computeSpatial(pos);
                      if (sp.gain > 0.004) {
                        audioSynth.playRicochet(bounceIndex, sp.gain * 0.35, sp.pan);
                      }
                    }
                  },
                  onHit: (isRicochet, targetObj, bounceCount, hitPt, res, meta) =>
                    this.handlePlayerCorkHit(
                      isRicochet,
                      hitPt,
                      res,
                      meta?.mode ?? 'shrapnel',
                      bounceCount,
                      shard,
                      targetObj
                    ),
                }
              );
              this.playerCorks.push(shard);
            }
            audioSynth.playBellDong();
            this.particles.emitBounceSpark(outcome.position, _wallNormal.set(0, -1, 0), 4);
            this.particles.emitFeatherBurst(outcome.position, 14, 0xffd32a);
            this.addStyleHeat(35 * this.getStyleHeatMultiplier(true));
            this.showStatusBanner('CHANDELIER JACKPOT // 100% FIZZ!');
          } else if (outcome?.kind === 'bronze_bell' && outcome.triggered) {
            audioSynth.playBellDong();
            this.particles.emitBounceSpark(hitPoint, _wallNormal.set(0, 1, 0), 4);
            const bellRadius = GameConfig.props.bellKnockbackRadius;
            const bellRadiusSq = bellRadius * bellRadius;
            this.spawnVisualRing(outcome.position, bellRadius, 28.0, 0xf59e0b);
            for (const bot of this.bots) {
              if (bot.isDead) continue;
              const dx = bot.position.x - outcome.position.x;
              const dz = bot.position.z - outcome.position.z;
              const distSq = dx * dx + dz * dz;
              if (distSq > bellRadiusSq) continue;
              const dist = Math.sqrt(distSq);
              const nx = dist > 1e-3 ? dx / dist : 0;
              const nz = dist > 1e-3 ? dz / dist : 1;
              bot.position.x += nx * 0.65;
              bot.position.z += nz * 0.65;
              bot.mesh.position.copy(bot.position);
              bot.launchAirborne(5.5);
              this.botKnockbackVels.set(
                bot.id,
                new THREE.Vector3(
                  nx * GameConfig.props.bellKnockbackImpulse,
                  0,
                  nz * GameConfig.props.bellKnockbackImpulse
                )
              );
              this.recordPlayerHitOnBot(bot.id);
              this.stunBot(bot, 0.9);
            }
            this.addStyleHeat(20 * this.getStyleHeatMultiplier(true));
            this.hud.showHitmarker('parry');
          } else {
            audioSynth.playBellDong();
            this.particles.emitBounceSpark(hitPoint, _wallNormal.set(0, -1, 0), 3);
            this.addStyleHeat(16 * this.getStyleHeatMultiplier(true));
            if (this.hasPerk('tavern_jackpot')) {
              this.triggerTavernJackpot(hitPoint, cork.velocity);
            }
          }
        },
        onCollateral: (_killCount, hitPoint) => {
          // 2+ Bird Collateral -> 100% Fizz Pressure + Golden Feather Drop!
          this.player.refundFizz(GameConfig.combat.signKillFizzRefund);
          this.spawnGoldenFeather(hitPoint);
          this.addStyleHeat(28 * this.getStyleHeatMultiplier(true));
        },
        enableMagnetism:
          mode === 'snap' || mode === 'prism_beam' || mode === 'archangel_beam'
            ? true
            : mode !== 'seltzer_burst'
              ? true
              : (snapMaxBounces ?? 0) > 0,
        enemyOrbs: mode === 'railgun' ? this.botCorks : undefined,
        onOrbNuke:
          mode === 'railgun'
            ? (orb, hitPoint) => this.handleOrbNuke(orb, hitPoint)
            : undefined,
      }
    );
    this.playerCorks.push(cork);
    if (isHoming) {
      this.homingCorks.add(cork);
    }
  }

  private spawnBossProjectile(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    mode: CorkMode
  ): void {
    const cork = new CorkProjectile(
      this.renderer.scene,
      origin,
      direction,
      false,
      this.particles,
      {
        mode,
        listenerPosition: this.player.position,
        enableMagnetism: false,
      }
    );
    if (this.input.isTouchDevice()) {
      cork.velocity.multiplyScalar(GameConfig.mobile.enemyOrbSpeedMul);
    }
    this.botCorks.push(cork);
  }

  private spawnBossGroundWave(
    origin: THREE.Vector3,
    maxRadius: number,
    colorHex: number
  ): void {
    const sp = audioSynth.computeSpatial(origin);
    if (sp.gain > 0.004) {
      audioSynth.playCoolerBurst(sp.gain, sp.pan);
    }
    this.particles.emitBreadcrumbBurst(origin, 16);

    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.fizzWaveGeo, mat);
    mesh.position.set(origin.x, origin.y + 0.08, origin.z);
    mesh.scale.setScalar(0.7);
    mesh.raycast = NOOP_RAYCAST;
    this.renderer.scene.add(mesh);

    this.fizzWaves.push({
      origin: origin.clone(),
      radius: 0.7,
      maxRadius,
      speed: GameConfig.combat.enforcerWaveSpeed * 1.1,
      hasHitPlayer: false,
      isEnemyHazard: true,
      mesh,
      mat,
    });
  }

  private handleBossGroundWave(
    sourceBoss: BossBot,
    ev: BossShockwaveEvent
  ): void {
    if (ev.isPlayerFriendly) {
      const sp = audioSynth.computeSpatial(ev.origin);
      if (sp.gain > 0.004) {
        audioSynth.playCoolerBurst(sp.gain, sp.pan);
      }
      this.particles.emitBreadcrumbBurst(ev.origin, 26);
      this.particles.emitBounceSpark(ev.origin, _wallNormal.set(0, 1, 0), 4);
      this.spawnVisualRing(ev.origin, ev.radius, 24.0, 0x34d399);
      this.addStyleHeat(24);
      const kills = this.applyRadialBlast(
        ev.origin,
        ev.radius,
        GameConfig.combat.ricochetDamage,
        'cooler',
        sourceBoss
      );
      this.detonateCoolersAndKegsInRadius(ev.origin, ev.radius * ev.radius);
      if (kills > 0) {
        this.player.reloadInstant();
        this.hitStopTimer = GameConfig.combat.hitStopDuration * 1.4;
      }
      return;
    }

    const waveColor = sourceBoss.breed === 'archangel' ? 0xffd32a : 0x10b981;
    this.spawnBossGroundWave(ev.origin, ev.radius, waveColor);
  }

  private spawnBotCork(
    bot: Bot,
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    isMortar: boolean = false,
    modeOverride?: CorkMode,
    isPrimary: boolean = true
  ): void {
    const mode: CorkMode = modeOverride ?? 'enemy_orb';
    const orbSpeedMul = this.input.isTouchDevice()
      ? GameConfig.mobile.enemyOrbSpeedMul
      : 1.0;
    const orbSpeed =
      (mode === 'sniper_bolt'
        ? GameConfig.combat.sniperBoltSpeed
        : GameConfig.combat.enemyOrbSpeedMin +
          Math.random() *
            (GameConfig.combat.enemyOrbSpeedMax - GameConfig.combat.enemyOrbSpeedMin)) *
      orbSpeedMul;

    const cork = new CorkProjectile(
      this.renderer.scene,
      origin,
      direction,
      false,
      this.particles,
      {
        mode,
        speed: orbSpeed,
        gravity: isMortar ? 13.5 : 0,
        onMiss: () => {
          if (this.gameMode === 'classic' && isPrimary) {
            bot.onCorkMissed();
          }
        },
        listenerPosition: this.player.position,
        enableMagnetism: false,
      }
    );
    this.botCorks.push(cork);
  }

  private spawnVisualRing(
    origin: THREE.Vector3,
    maxRadius: number,
    speed: number,
    colorHex: number
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.fizzWaveGeo, mat);
    mesh.position.set(origin.x, Math.max(0.08, origin.y + 0.08), origin.z);
    mesh.scale.setScalar(0.5);
    mesh.raycast = NOOP_RAYCAST;
    this.renderer.scene.add(mesh);

    this.fizzWaves.push({
      origin: origin.clone(),
      radius: 0.5,
      maxRadius,
      speed,
      hasHitPlayer: true,
      isEnemyHazard: false,
      mesh,
      mat,
    });
  }

  private spawnEnforcerFizzWave(origin: THREE.Vector3, isBoss: boolean): void {
    const sp = audioSynth.computeSpatial(origin);
    if (sp.gain > 0.004) {
      audioSynth.playCoolerBurst(sp.gain, sp.pan);
    }
    this.particles.emitBreadcrumbBurst(origin, 14);

    const mat = new THREE.MeshBasicMaterial({
      color: GameConfig.colors.enforcerWaveColor,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.fizzWaveGeo, mat);
    mesh.position.set(origin.x, origin.y + 0.08, origin.z);
    mesh.scale.setScalar(0.7);
    mesh.raycast = NOOP_RAYCAST;
    this.renderer.scene.add(mesh);

    this.fizzWaves.push({
      origin: origin.clone(),
      radius: 0.7,
      maxRadius: GameConfig.combat.enforcerWaveRadius + (isBoss ? 1.5 : 0),
      speed: GameConfig.combat.enforcerWaveSpeed,
      hasHitPlayer: false,
      isEnemyHazard: true,
      mesh,
      mat,
    });
  }

  private updateFizzWaves(dt: number): void {
    for (let i = this.fizzWaves.length - 1; i >= 0; i--) {
      const wave = this.fizzWaves[i];
      wave.radius += wave.speed * dt;
      wave.mesh.scale.setScalar(wave.radius);
      const lifeRatio = Math.max(0, 1 - wave.radius / wave.maxRadius);
      wave.mat.opacity = 0.88 * lifeRatio;

      if (wave.isEnemyHazard && !wave.hasHitPlayer) {
        const distXZ = Math.hypot(
          this.player.position.x - wave.origin.x,
          this.player.position.z - wave.origin.z
        );
        if (Math.abs(distXZ - wave.radius) <= GameConfig.combat.enforcerWaveBandWidth) {
          const playerFeetApproxY =
            this.player.position.y -
            (this.player.isSliding ? 0.65 : GameConfig.player.cameraHeight);
          if (
            playerFeetApproxY - wave.origin.y <=
            GameConfig.combat.enforcerWaveJumpClearHeight
          ) {
            _waveOriginKnee.set(wave.origin.x, wave.origin.y + 0.45, wave.origin.z);
            _playerKnee.set(
              this.player.position.x,
              wave.origin.y + 0.45,
              this.player.position.z
            );
            if (this.hasLineOfSight(_waveOriginKnee, _playerKnee, distXZ)) {
              wave.hasHitPlayer = true;
              this.damagePlayer(GameConfig.combat.directDamage, false, false);
            }
          }
        }
      }

      if (wave.radius >= wave.maxRadius) {
        this.renderer.scene.remove(wave.mesh);
        wave.mat.dispose();
        this.fizzWaves.splice(i, 1);
      }
    }
  }

  private updateCorks(
    list: CorkProjectile[],
    dt: number,
    targets: readonly ProjectileTarget[]
  ): void {
    const colliders = this.level.colliderSet;
    for (let i = list.length - 1; i >= 0; i--) {
      if (i >= list.length) continue;
      const cork = list[i];
      if (!cork) continue;
      cork.update(dt, colliders, targets);
      if (cork.isDead) {
        this.homingCorks.delete(cork);
        const idx = list.indexOf(cork);
        if (idx !== -1) list.splice(idx, 1);
      }
    }
  }

  private spawnSingleGoldenFeather(at: THREE.Vector3): void {
    const feather = new GoldenFeather(this.renderer.scene, at, () => {
      audioSynth.playGoldenFeather();
      if (this.player.feathers < this.getPlayerMaxFeathers()) {
        this.player.feathers += 1;
        this.syncHudFeathers();
      } else {
        this.score += Math.round(
          150 * this.styleMultiplier * this.getWaveScoreMultiplier()
        );
        this.hud.updateScore(this.score);
        this.addStyleHeat(15);
      }
      const goldenRank = this.getPerkRank('golden_flock_frenzy');
      if (goldenRank > 0) {
        const dur = goldenRank === 2 ? 6.0 : 3.5;
        this.player.bottomlessFizzTimer = Math.max(this.player.bottomlessFizzTimer, dur);
        if (this.player.fizzPressure < GameConfig.combat.snapPopCost) {
          this.player.refundFizz(GameConfig.combat.snapPopCost);
        }
        this.triggerGoldProcFeedback('golden_flock_frenzy', this.player.position);
      }
    });
    this.goldenFeathers.push(feather);
  }

  private spawnGoldenFeather(at: THREE.Vector3): void {
    if (this.gameMode === 'classic') return;
    this.spawnSingleGoldenFeather(at);
    if (this.activeMutator?.id === 'bread_ambush' && !this.isSpawningDoubleFeather) {
      this.isSpawningDoubleFeather = true;
      try {
        const ang = Math.random() * Math.PI * 2;
        const offsetAt = at
          .clone()
          .add(new THREE.Vector3(Math.cos(ang) * 0.75, 0.12, Math.sin(ang) * 0.75));
        this.spawnSingleGoldenFeather(offsetAt);
      } finally {
        this.isSpawningDoubleFeather = false;
      }
    }
  }

  private applyRadialBlast(
    center: THREE.Vector3,
    radius: number,
    damage: number,
    source: KillSource,
    ignoreBoss?: BossBot
  ): number {
    const radiusSq = radius * radius;
    let killsFromBlast = 0;

    for (const bot of this.bots) {
      if (bot.isDead) continue;
      bot.getProjectileTarget().getTargetCenter(_botCenter);
      if (_botCenter.distanceToSquared(center) <= radiusSq) {
        this.recordPlayerHitOnBot(bot.id);
        const res = bot.applyDamage(damage, true);
        if (res.killed) {
          killsFromBlast += 1;
          const killPos = _botCenter.clone();
          this.registerKill(source, killPos, false);
          if (this.hasPerk('contagious_carbonation')) {
            this.triggerChainPop(killPos, bot.id);
          }
        } else {
          if (source === 'cooler') {
            const dx = _botCenter.x - center.x;
            const dz = _botCenter.z - center.z;
            const distXZ = Math.hypot(dx, dz);
            const nx = distXZ > 1e-3 ? dx / distXZ : Math.cos(Math.random() * Math.PI * 2);
            const nz = distXZ > 1e-3 ? dz / distXZ : Math.sin(Math.random() * Math.PI * 2);
            bot.launchAirborne(this.getBotAirborneLift(11.5));
            this.botKnockbackVels.set(
              bot.id,
              new THREE.Vector3(nx * 16.5, 0, nz * 16.5)
            );
          } else {
            bot.launchUpward(this.getBotAirborneLift(10.5));
          }
          this.registerArmorBreak(_botCenter);
          if (this.hasPerk('contagious_carbonation')) {
            bot.isCarbonated = true;
          }
        }
      }
    }

    for (const boss of this.activeBosses) {
      if (boss.isDead || boss === ignoreBoss) continue;
      boss.getTargetCenter(_botCenter);
      if (_botCenter.distanceToSquared(center) <= radiusSq) {
        const hitPos = _botCenter.clone();
        const res = boss.onHit(true, hitPos, 0, {
          mode: source === 'railgun' ? 'railgun' : undefined,
        });
        if (res.killed) {
          killsFromBlast += 1;
          this.registerKill(
            source,
            hitPos,
            false,
            (pts) => `BOSS DEFEATED // ${boss.title} +${pts}`
          );
          this.onBossKilledEffects(boss, hitPos);
        } else if (res.armorBroken) {
          this.registerArmorBreak(hitPos);
        }
      }
    }

    return killsFromBlast;
  }

  private handleOrbNuke(orb: CorkProjectile, hitPoint: THREE.Vector3): number {
    if (orb.isDead) return 0;
    const idx = this.botCorks.indexOf(orb);
    if (idx !== -1) {
      this.botCorks.splice(idx, 1);
    }
    orb.destroy(false);

    audioSynth.playParryTing();
    audioSynth.playCoolerBurst();
    this.particles.emitBreadcrumbBurst(hitPoint, 28);
    this.particles.emitBounceSpark(hitPoint, _wallNormal.set(0, 1, 0), 4);
    this.hud.showHitmarker('parry');
    this.addStyleHeat(24);

    if (this.hasPerk('fizz_orb_vortex')) {
      this.spawnFizzVortex(hitPoint);
    }

    const radius = GameConfig.combat.orbNukeRadius;
    const radiusSq = radius * radius;
    const killsFromBlast = this.applyRadialBlast(
      hitPoint,
      radius,
      GameConfig.combat.orbNukeDamage,
      'railgun'
    );

    // Chain-detonate any Fizz Coolers & Mini Kegs caught in the shrapnel burst
    this.detonateCoolersAndKegsInRadius(hitPoint, radiusSq);

    if (killsFromBlast > 0) {
      this.player.reloadInstant();
      audioSynth.playReload();
      this.spawnGoldenFeather(hitPoint);
      this.hitStopTimer = GameConfig.combat.hitStopDuration * 1.5;
    } else {
      this.hitStopTimer = GameConfig.combat.hitStopDuration * 1.1;
    }
    return killsFromBlast;
  }

  private detonateCoolersAndKegsInRadius(
    center: THREE.Vector3,
    radiusSq: number,
    ignoreCooler?: FizzCoolerToy,
    ignoreKeg?: MiniKeg
  ): void {
    for (const cooler of this.level.fizzCoolers) {
      if (!cooler.alive || cooler === ignoreCooler) continue;
      if (cooler.position.distanceToSquared(center) <= radiusSq) {
        cooler.explode();
        this.handleCoolerExplode(cooler);
      }
    }
    for (const keg of this.miniKegs) {
      if (!keg.alive || keg === ignoreKeg) continue;
      if (keg.position.distanceToSquared(center) <= radiusSq) {
        this.detonateMiniKeg(keg);
      }
    }
  }

  private scheduleCoolerChainDetonations(
    center: THREE.Vector3,
    chainRadius: number,
    ignoreCooler?: FizzCoolerToy,
    ignoreKeg?: MiniKeg
  ): void {
    const chainRadiusSq = chainRadius * chainRadius;
    let queuedCount = 0;

    for (const cooler of this.level.fizzCoolers) {
      if (!cooler.alive || cooler === ignoreCooler) continue;
      if (cooler.position.distanceToSquared(center) > chainRadiusSq) continue;
      const alreadyQueued = this.pendingCoolerChains.some((item) => item.cooler === cooler);
      if (alreadyQueued) continue;
      this.pendingCoolerChains.push({
        delay: 0.14 + queuedCount * 0.05,
        cooler,
      });
      queuedCount += 1;
    }

    for (const keg of this.miniKegs) {
      if (!keg.alive || keg === ignoreKeg) continue;
      if (keg.position.distanceToSquared(center) > chainRadiusSq) continue;
      const alreadyQueued = this.pendingCoolerChains.some((item) => item.keg === keg);
      if (alreadyQueued) continue;
      this.pendingCoolerChains.push({
        delay: 0.14 + queuedCount * 0.05,
        keg,
      });
      queuedCount += 1;
    }
  }

  private launchSurvivingBotsFromExplosion(
    center: THREE.Vector3,
    minRadius: number,
    maxRadius: number
  ): void {
    if (maxRadius <= minRadius) return;
    const minSq = minRadius * minRadius;
    const maxSq = maxRadius * maxRadius;
    for (const bot of this.bots) {
      if (bot.isDead) continue;
      bot.getProjectileTarget().getTargetCenter(_botCenter);
      const distSq = _botCenter.distanceToSquared(center);
      if (distSq <= minSq || distSq > maxSq) continue;
      this.recordPlayerHitOnBot(bot.id);
      const dx = _botCenter.x - center.x;
      const dz = _botCenter.z - center.z;
      const distXZ = Math.hypot(dx, dz);
      const nx = distXZ > 1e-3 ? dx / distXZ : Math.cos(Math.random() * Math.PI * 2);
      const nz = distXZ > 1e-3 ? dz / distXZ : Math.sin(Math.random() * Math.PI * 2);
      bot.launchAirborne(this.getBotAirborneLift(11.5));
      this.botKnockbackVels.set(bot.id, new THREE.Vector3(nx * 14.5, 0, nz * 14.5));
    }
  }

  private handleCoolerExplode(
    cooler: FizzCoolerToy,
    isChain: boolean = false
  ): void {
    const expressRank = this.getPerkRank('express_coolers');
    const expressOwned = expressRank > 0;
    if (expressOwned) {
      cooler.respawnTimer = Math.min(cooler.respawnTimer, expressRank === 2 ? 2.5 : 4.0);
      this.triggerGoldProcFeedback('express_coolers', cooler.position);
    } else if (this.activeMutator?.id === 'keg_blitz') {
      cooler.respawnTimer = Math.min(
        cooler.respawnTimer,
        GameConfig.combat.coolerRespawnSec
      );
    } else {
      cooler.respawnTimer = Math.min(
        cooler.respawnTimer,
        GameConfig.combat.coolerRespawnSec
      );
    }

    const blastRadius =
      GameConfig.combat.coolerBlastRadius *
      this.player.weaponUpgrades.coolerBlastMult *
      (expressOwned ? 1.6 : 1.0);

    audioSynth.playCoolerBurst();
    this.particles.emitKegExplosion(cooler.position, blastRadius);
    this.spawnVisualRing(cooler.position, blastRadius, 24.0, isChain ? 0xffd32a : 0x34d399);
    this.triggerCameraShake(isChain ? 0.28 : 0.15, isChain ? 0.34 : 0.2);

    if (isChain) {
      this.addStyleHeat(15);
      this.showStatusBanner('CHAIN BOOM!', 1400);
    }

    const killsFromBlast = this.applyRadialBlast(
      cooler.position,
      blastRadius,
      GameConfig.combat.ricochetDamage,
      'cooler'
    );
    this.launchSurvivingBotsFromExplosion(
      cooler.position,
      blastRadius,
      Math.max(blastRadius, 9.0)
    );

    const chainRadius =
      this.player.weaponUpgrades.coolerBlastMult > 1.0 || expressOwned
        ? Math.max(9.0, blastRadius)
        : 9.0;
    this.scheduleCoolerChainDetonations(cooler.position, chainRadius, cooler);

    if (killsFromBlast > 0) {
      this.player.reloadInstant();
      this.hitStopTimer = Math.max(
        this.hitStopTimer,
        GameConfig.combat.hitStopDuration * 1.4
      );
    }
  }

  private spawnMiniKeg(at: THREE.Vector3): MiniKeg {
    const assets = ensurePerkPropAssets();
    this.miniKegSerial += 1;
    const id = `mini_keg_${this.miniKegSerial}`;

    const group = new THREE.Group();
    group.position.set(at.x, 0.28, at.z);
    group.raycast = NOOP_RAYCAST;

    const body = new THREE.Mesh(assets.kegBodyGeo, assets.kegBodyMat);
    body.raycast = NOOP_RAYCAST;
    const bandTop = new THREE.Mesh(assets.kegBandGeo, assets.kegBandMat);
    bandTop.position.y = 0.14;
    bandTop.raycast = NOOP_RAYCAST;
    const bandBot = new THREE.Mesh(assets.kegBandGeo, assets.kegBandMat);
    bandBot.position.y = -0.14;
    bandBot.raycast = NOOP_RAYCAST;
    const cap = new THREE.Mesh(assets.kegCapGeo, assets.kegCapMat);
    cap.position.y = 0.31;
    cap.raycast = NOOP_RAYCAST;

    const hitProxy = new THREE.Mesh(assets.kegProxyGeo, assets.kegProxyMat);
    hitProxy.position.y = 0.06;

    group.add(body, bandTop, bandBot, cap, hitProxy);
    this.renderer.scene.add(group);

    const pos = new THREE.Vector3(at.x, 0.34, at.z);
    const keg: MiniKeg = {
      id,
      position: pos,
      mesh: group,
      hitProxy,
      alive: true,
      target: {
        id,
        mesh: hitProxy,
        getTargetCenter: (out: THREE.Vector3) => out.copy(pos),
        isAlive: () => keg.alive,
        onHit: (): DamageResult => {
          if (!keg.alive) return { killed: false, armorBroken: false };
          this.detonateMiniKeg(keg);
          return { killed: true, armorBroken: true };
        },
      },
    };
    this.miniKegs.push(keg);
    return keg;
  }

  private detonateMiniKeg(keg: MiniKeg, isChain: boolean = false): void {
    if (!keg.alive) return;
    keg.alive = false;
    this.renderer.scene.remove(keg.mesh);
    const idx = this.miniKegs.indexOf(keg);
    if (idx !== -1) {
      this.miniKegs.splice(idx, 1);
    }

    const expressRank = this.getPerkRank('express_coolers');
    if (expressRank === 2) {
      this.triggerGoldProcFeedback('express_coolers', keg.position);
    }
    const blastRadius =
      GameConfig.combat.coolerBlastRadius *
      this.player.weaponUpgrades.coolerBlastMult *
      (expressRank > 0 ? 1.6 : 1.0);

    audioSynth.playCoolerBurst();
    this.particles.emitKegExplosion(keg.position, blastRadius);
    this.spawnVisualRing(keg.position, blastRadius, 22.0, isChain ? 0xffd32a : 0x34d399);
    this.triggerCameraShake(isChain ? 0.28 : 0.15, isChain ? 0.34 : 0.2);

    if (isChain) {
      this.addStyleHeat(15);
      this.showStatusBanner('CHAIN BOOM!', 1400);
    }

    const killsFromBlast = this.applyRadialBlast(
      keg.position,
      blastRadius,
      GameConfig.combat.ricochetDamage,
      'cooler'
    );
    this.launchSurvivingBotsFromExplosion(
      keg.position,
      blastRadius,
      Math.max(blastRadius, 9.0)
    );
    this.scheduleCoolerChainDetonations(
      keg.position,
      Math.max(9.0, blastRadius),
      undefined,
      keg
    );

    if (killsFromBlast > 0) {
      this.player.reloadInstant();
      this.hitStopTimer = Math.max(
        this.hitStopTimer,
        GameConfig.combat.hitStopDuration * 1.3
      );
    }
  }

  private stunBot(bot: Bot, durationSec: number): void {
    if (bot.isDead) return;
    const prev = this.stunnedBots.get(bot.id) ?? 0;
    this.stunnedBots.set(bot.id, Math.max(prev, durationSec));
    bot.setDecoyTarget(bot.position);
  }

  private handleDrillShockwave(hitPoint: THREE.Vector3, dir: THREE.Vector3): void {
    const radius = 5.0;
    const radiusSq = radius * radius;
    this.spawnVisualRing(hitPoint, radius, 24.0, 0xffd32a);
    this.particles.emitBounceSpark(hitPoint, dir, 3);
    audioSynth.playDiveBombSlam();

    for (const bot of this.bots) {
      if (bot.isDead) continue;
      bot.getProjectileTarget().getTargetCenter(_botCenter);
      _tmpPerkDir.subVectors(_botCenter, hitPoint);
      const distSq = _tmpPerkDir.lengthSq();
      if (distSq > radiusSq || distSq < 0.04) continue;
      const dist = Math.sqrt(distSq);
      _tmpPerkDir.divideScalar(dist);
      if (dist > 2.2 && _tmpPerkDir.dot(dir) < -0.25) continue;

      this.recordPlayerHitOnBot(bot.id);
      const res = bot.applyDamage(GameConfig.combat.directDamage, true, {
        mode: 'railgun',
        pierceArmor: true,
      });
      if (res.killed) {
        const killPos = _botCenter.clone();
        this.registerKill('railgun', killPos, false);
        if (this.hasPerk('contagious_carbonation')) {
          this.triggerChainPop(killPos, bot.id);
        }
      } else {
        bot.launchAirborne(9.0);
        this.registerArmorBreak(_botCenter);
      }
    }

    for (const boss of this.activeBosses) {
      if (boss.isDead) continue;
      boss.getTargetCenter(_botCenter);
      _tmpPerkDir.subVectors(_botCenter, hitPoint);
      const distSq = _tmpPerkDir.lengthSq();
      if (distSq > radiusSq || distSq < 0.04) continue;
      const hitPos = _botCenter.clone();
      const res = boss.onHit(true, hitPos, 0, { mode: 'railgun' });
      if (res.killed) {
        this.registerKill(
          'railgun',
          hitPos,
          false,
          (pts) => `BOSS DEFEATED // ${boss.title} +${pts}`
        );
        this.onBossKilledEffects(boss, hitPos);
      } else if (res.armorBroken) {
        this.registerArmorBreak(hitPos);
      }
    }
  }

  private triggerTavernJackpot(hitPoint: THREE.Vector3, incomingVel: THREE.Vector3): void {
    const stunRadius = 5.0;
    const stunRadiusSq = stunRadius * stunRadius;
    this.spawnVisualRing(hitPoint, stunRadius, 20.0, 0xffd32a);
    audioSynth.playSignJackpotDing();

    // 5m brass stun ring
    for (const bot of this.bots) {
      if (bot.isDead) continue;
      bot.getProjectileTarget().getTargetCenter(_botCenter);
      if (_botCenter.distanceToSquared(hitPoint) <= stunRadiusSq) {
        this.recordPlayerHitOnBot(bot.id);
        bot.launchAirborne(4.5);
        this.stunBot(bot, 2.2);
      }
    }

    // 2 homing gold corks targeting nearest alive bots
    const candidates: { bot: Bot; distSq: number }[] = [];
    for (const bot of this.bots) {
      if (bot.isDead) continue;
      bot.getProjectileTarget().getTargetCenter(_botCenter);
      candidates.push({ bot, distSq: _botCenter.distanceToSquared(hitPoint) });
    }
    candidates.sort((a, b) => a.distSq - b.distSq);

    const spawnOrigin = _tmpPerkPos.copy(hitPoint);
    spawnOrigin.y = Math.max(0.85, spawnOrigin.y);
    const fallbackFwd =
      incomingVel.lengthSq() > 1e-4
        ? incomingVel.clone().normalize()
        : new THREE.Vector3(0, 0, -1);

    for (let i = 0; i < 2; i++) {
      let shotDir: THREE.Vector3;
      if (candidates.length > 0) {
        const pick = candidates[i % candidates.length].bot;
        pick.getProjectileTarget().getTargetCenter(_botCenter);
        shotDir = _botCenter.clone().sub(spawnOrigin).normalize();
      } else {
        const angle = i === 0 ? -0.35 : 0.35;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        shotDir = new THREE.Vector3(
          fallbackFwd.x * c - fallbackFwd.z * s,
          0.05,
          fallbackFwd.x * s + fallbackFwd.z * c
        ).normalize();
      }

      let splitCork!: CorkProjectile;
      splitCork = new CorkProjectile(
        this.renderer.scene,
        spawnOrigin.clone().addScaledVector(shotDir, 0.35),
        shotDir,
        true,
        this.particles,
        {
          mode: 'shrapnel',
          isShrapnel: true,
          speed: 44.0,
          maxBounces: 2,
          enableMagnetism: true,
          suppressSpawnAudio: true,
          audioCallback: (event, bounceIndex, pos) => {
            if (event === 'ricochet') {
              const sp = audioSynth.computeSpatial(pos);
              if (sp.gain > 0.004) {
                audioSynth.playRicochet(bounceIndex, sp.gain * 0.45, sp.pan);
              }
            }
          },
          onHit: (isRicochet, targetObj, bounceCount, hitPt, res, meta) =>
            this.handlePlayerCorkHit(
              isRicochet,
              hitPt,
              res,
              meta?.mode,
              bounceCount,
              splitCork,
              targetObj
            ),
        }
      );
      this.playerCorks.push(splitCork);
      this.homingCorks.add(splitCork);
    }
  }

  private spawnShrapnelBurst(hitPoint: THREE.Vector3, incomingVel?: THREE.Vector3): void {
    const origin = _tmpPerkPos.copy(hitPoint);
    origin.y = Math.max(0.7, origin.y);
    const baseAngle =
      incomingVel && incomingVel.lengthSq() > 1e-4
        ? Math.atan2(incomingVel.x, incomingVel.z)
        : Math.random() * Math.PI * 2;

    const count = this.getPerkRank('shrapnel_vintage') === 2 ? 5 : 3;
    this.triggerGoldProcFeedback('shrapnel_vintage', origin);
    audioSynth.playChainPop();
    for (let i = 0; i < count; i++) {
      const ang = baseAngle + (i * Math.PI * 2) / count;
      const dir = new THREE.Vector3(Math.sin(ang), 0.06, Math.cos(ang)).normalize();
      let shrapnel!: CorkProjectile;
      shrapnel = new CorkProjectile(
        this.renderer.scene,
        origin.clone().addScaledVector(dir, 0.35),
        dir,
        true,
        this.particles,
        {
          mode: 'shrapnel',
          isShrapnel: true,
          enableMagnetism: true,
          suppressSpawnAudio: true,
          audioCallback: (event, bounceIndex, pos) => {
            if (event === 'ricochet') {
              const sp = audioSynth.computeSpatial(pos);
              if (sp.gain > 0.004) {
                audioSynth.playRicochet(bounceIndex, sp.gain * 0.45, sp.pan);
              }
            }
          },
          onHit: (isRicochet, targetObj, bounceCount, hitPt, res, meta) =>
            this.handlePlayerCorkHit(
              isRicochet,
              hitPt,
              res,
              meta?.mode,
              bounceCount,
              shrapnel,
              targetObj
            ),
        }
      );
      this.playerCorks.push(shrapnel);
    }
  }

  private triggerChainPop(center: THREE.Vector3, originBotId?: string): void {
    if (this.chainPopDepth >= 3) return;
    if (originBotId) {
      if (this.chainPoppedBotIds.has(originBotId)) return;
      this.chainPoppedBotIds.add(originBotId);
    }

    const radius = this.getPerkRank('contagious_carbonation') === 2 ? 6.8 : 4.5;
    this.triggerGoldProcFeedback('contagious_carbonation', center);
    const radiusSq = radius * radius;
    this.chainPopDepth += 1;

    try {
      this.spawnVisualRing(center, radius, 22.0, 0x34d399);
      this.particles.emitBreadcrumbBurst(center, 18);
      this.particles.emitFeatherBurst(center, 12, 0x34d399);
      audioSynth.playChainPop();

      for (const bot of this.bots) {
        if (bot.isDead) continue;
        if (bot.id === originBotId || this.chainPoppedBotIds.has(bot.id)) continue;
        bot.getProjectileTarget().getTargetCenter(_botCenter);
        if (_botCenter.distanceToSquared(center) <= radiusSq) {
          this.recordPlayerHitOnBot(bot.id);
          bot.isCarbonated = true;
          const killPos = _botCenter.clone();
          const res = bot.applyDamage(GameConfig.combat.directDamage, true);
          if (res.killed) {
            this.registerKill('direct', killPos, false);
            this.triggerChainPop(killPos, bot.id);
          } else {
            bot.launchUpward(7.5);
            this.registerArmorBreak(killPos);
          }
        }
      }

      this.detonateCoolersAndKegsInRadius(center, radiusSq);
    } finally {
      this.chainPopDepth -= 1;
      if (this.chainPopDepth <= 0) {
        this.chainPopDepth = 0;
        this.chainPoppedBotIds.clear();
      }
    }
  }

  private handleDiveBombSlam(pos: THREE.Vector3): void {
    const radius = this.getPerkRank('meteor_dive_bomb') === 2 ? 8.0 : 5.5;
    this.triggerGoldProcFeedback('meteor_dive_bomb', pos);
    const radiusSq = radius * radius;
    audioSynth.playDiveBombSlam();
    this.spawnVisualRing(pos, radius, 26.0, 0xff9f1a);
    this.particles.emitBreadcrumbBurst(pos, 26);
    this.particles.emitFeatherBurst(pos, 16, 0xffd32a);
    this.addStyleHeat(16);

    let hitAny = false;
    for (const bot of this.bots) {
      if (bot.isDead) continue;
      bot.getProjectileTarget().getTargetCenter(_botCenter);
      const dx = _botCenter.x - pos.x;
      const dz = _botCenter.z - pos.z;
      if (dx * dx + dz * dz <= radiusSq && Math.abs(_botCenter.y - pos.y) <= 4.0) {
        this.recordPlayerHitOnBot(bot.id);
        bot.launchAirborne(13.5);
        hitAny = true;
      }
    }

    this.detonateCoolersAndKegsInRadius(pos, radiusSq);
    if (hitAny) {
      this.hud.showHitmarker('normal');
      audioSynth.playHitmarker(false);
    }
  }

  private handleAfterburnerBlast(pos: THREE.Vector3): void {
    const radius = this.getPerkRank('contagious_carbonation') === 2 ? 6.8 : 4.5;
    this.triggerGoldProcFeedback('contagious_carbonation', pos);
    const radiusSq = radius * radius;
    audioSynth.playAfterburnerJet();
    this.spawnVisualRing(pos, radius, 22.0, 0x38bdf8);
    this.particles.emitBreadcrumbBurst(pos, 18);
    this.particles.emitBounceSpark(pos, _wallNormal.set(0, -1, 0), 3);

    for (const bot of this.bots) {
      if (bot.isDead) continue;
      bot.getProjectileTarget().getTargetCenter(_botCenter);
      const dx = _botCenter.x - pos.x;
      const dz = _botCenter.z - pos.z;
      if (dx * dx + dz * dz <= radiusSq && _botCenter.y <= pos.y + 1.4) {
        this.recordPlayerHitOnBot(bot.id);
        const killPos = _botCenter.clone();
        const res = bot.applyDamage(GameConfig.combat.directDamage, true);
        if (res.killed) {
          this.registerKill('direct', killPos, false);
          if (this.hasPerk('contagious_carbonation')) {
            this.triggerChainPop(killPos, bot.id);
          }
        } else {
          bot.launchAirborne(9.5);
          this.registerArmorBreak(killPos);
          if (this.hasPerk('contagious_carbonation')) {
            bot.isCarbonated = true;
          }
        }
      }
    }

    this.detonateCoolersAndKegsInRadius(pos, radiusSq);
  }

  private trySpawnBaguetteDecoy(): void {
    if (!this.hasPerk('breadcrumb_decoy') || this.decoyCooldownTimer > 0) return;
    this.decoyCooldownTimer = 6.0;

    const assets = ensurePerkPropAssets();
    const pos = new THREE.Vector3(
      this.player.position.x,
      Math.max(0.28, this.player.position.y - GameConfig.player.cameraHeight + 0.28),
      this.player.position.z
    );

    const group = new THREE.Group();
    group.position.copy(pos);
    group.raycast = NOOP_RAYCAST;

    const loaf = new THREE.Mesh(assets.baguetteGeo, assets.baguetteMat);
    loaf.raycast = NOOP_RAYCAST;
    group.add(loaf);

    for (let i = -1; i <= 1; i++) {
      const stripe = new THREE.Mesh(assets.baguetteStripeGeo, assets.baguetteStripeMat);
      stripe.position.x = i * 0.16;
      stripe.raycast = NOOP_RAYCAST;
      group.add(stripe);
    }

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd32a,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.fizzWaveGeo, ringMat);
    ring.position.y = -0.22;
    ring.scale.setScalar(1.3);
    ring.raycast = NOOP_RAYCAST;
    group.add(ring);

    this.renderer.scene.add(group);
    this.baguetteDecoys.push({
      position: pos,
      timer: 2.2,
      mesh: group,
      ringMat,
    });
    audioSynth.playDecoyDrop();
  }

  private updateBaguetteDecoys(worldDt: number): void {
    if (this.decoyCooldownTimer > 0) {
      this.decoyCooldownTimer = Math.max(0, this.decoyCooldownTimer - worldDt);
    }
    if (this.baguetteDecoys.length === 0) return;

    const now = performance.now();
    for (let i = this.baguetteDecoys.length - 1; i >= 0; i--) {
      const decoy = this.baguetteDecoys[i];
      decoy.timer -= worldDt;
      decoy.mesh.rotation.y += worldDt * 3.2;
      decoy.ringMat.opacity = 0.45 + 0.35 * Math.sin(now * 0.015);

      for (let b = 0; b < this.bots.length; b++) {
        const bot = this.bots[b];
        if (!bot.isDead && !this.stunnedBots.has(bot.id)) {
          bot.setDecoyTarget(decoy.position);
        }
      }

      if (decoy.timer <= 0) {
        this.renderer.scene.remove(decoy.mesh);
        decoy.ringMat.dispose();
        this.baguetteDecoys.splice(i, 1);

        if (this.baguetteDecoys.length === 0) {
          for (let b = 0; b < this.bots.length; b++) {
            if (!this.stunnedBots.has(this.bots[b].id)) {
              this.bots[b].setDecoyTarget(null);
            }
          }
        }

        const radius = 5.5;
        audioSynth.playCoolerBurst();
        this.spawnVisualRing(decoy.position, radius, 22.0, 0xffd32a);
        this.particles.emitBreadcrumbBurst(decoy.position, 28);
        this.particles.emitFeatherBurst(decoy.position, 14, 0xffd32a);
        this.applyRadialBlast(
          decoy.position,
          radius,
          GameConfig.combat.ricochetDamage,
          'cooler'
        );
        this.detonateCoolersAndKegsInRadius(decoy.position, radius * radius);
      }
    }
  }

  private spawnFizzVortex(at: THREE.Vector3): void {
    const assets = ensurePerkPropAssets();
    const pos = at.clone();
    pos.y = Math.max(0.85, pos.y);

    const group = new THREE.Group();
    group.position.copy(pos);
    group.raycast = NOOP_RAYCAST;

    const core = new THREE.Mesh(assets.vortexCoreGeo, assets.vortexCoreMat);
    core.raycast = NOOP_RAYCAST;
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const swirl = new THREE.Mesh(assets.vortexSwirlGeo, ringMat);
    swirl.raycast = NOOP_RAYCAST;
    group.add(core, swirl);
    this.renderer.scene.add(group);

    this.fizzVortices.push({
      position: pos,
      timer: 2.0,
      mesh: group,
      ringMat,
    });
    audioSynth.playVortexPull();
  }

  private updateFizzVortices(worldDt: number): void {
    if (this.fizzVortices.length === 0) return;

    const pullRadiusSq = 12.0 * 12.0;
    const pullSpeed = 9.5;
    for (let i = this.fizzVortices.length - 1; i >= 0; i--) {
      const vortex = this.fizzVortices[i];
      vortex.timer -= worldDt;
      vortex.mesh.rotation.y += worldDt * 8.0;
      const pulse = 0.85 + Math.sin(performance.now() * 0.02) * 0.2;
      vortex.mesh.scale.setScalar(pulse);

      for (let b = 0; b < this.bots.length; b++) {
        const bot = this.bots[b];
        if (bot.isDead) continue;
        const dx = vortex.position.x - bot.position.x;
        const dz = vortex.position.z - bot.position.z;
        const dSq = dx * dx + dz * dz;
        if (dSq <= pullRadiusSq && dSq > 0.35 * 0.35) {
          const dist = Math.sqrt(dSq);
          const step = Math.min(dist - 0.3, pullSpeed * worldDt);
          bot.position.x += (dx / dist) * step;
          bot.position.z += (dz / dist) * step;
          bot.mesh.position.copy(bot.position);
          if (!this.stunnedBots.has(bot.id)) {
            bot.setDecoyTarget(vortex.position);
          }
        }
      }

      if (vortex.timer <= 0) {
        this.renderer.scene.remove(vortex.mesh);
        vortex.ringMat.dispose();
        this.fizzVortices.splice(i, 1);

        if (this.fizzVortices.length === 0 && this.baguetteDecoys.length === 0) {
          for (let b = 0; b < this.bots.length; b++) {
            if (!this.stunnedBots.has(this.bots[b].id)) {
              this.bots[b].setDecoyTarget(null);
            }
          }
        }

        const blastRadius = 6.5;
        audioSynth.playCoolerBurst();
        this.spawnVisualRing(vortex.position, blastRadius, 24.0, 0x38bdf8);
        this.particles.emitBreadcrumbBurst(vortex.position, 28);
        this.particles.emitBounceSpark(vortex.position, _wallNormal.set(0, 1, 0), 4);
        this.applyRadialBlast(
          vortex.position,
          blastRadius,
          GameConfig.combat.orbNukeDamage,
          'railgun'
        );
        this.detonateCoolersAndKegsInRadius(vortex.position, blastRadius * blastRadius);
      }
    }
  }

  private updateHomingCorks(worldDt: number): void {
    if (this.homingCorks.size === 0 || worldDt <= 0) return;

    const steerRate = Math.min(1, worldDt * 9.5);
    for (const cork of this.homingCorks) {
      if (cork.isDead) {
        this.homingCorks.delete(cork);
        continue;
      }
      let hasTarget = false;
      let nearestDistSq = 28 * 28;
      let targetX = 0;
      let targetY = 0;
      let targetZ = 0;

      for (let i = 0; i < this.bots.length; i++) {
        const bot = this.bots[i];
        if (bot.isDead) continue;
        bot.getProjectileTarget().getTargetCenter(_botCenter);
        const dSq = _botCenter.distanceToSquared(cork.mesh.position);
        if (dSq < nearestDistSq) {
          nearestDistSq = dSq;
          hasTarget = true;
          targetX = _botCenter.x;
          targetY = _botCenter.y;
          targetZ = _botCenter.z;
        }
      }
      for (let i = 0; i < this.activeBosses.length; i++) {
        const boss = this.activeBosses[i];
        if (boss.isDead) continue;
        boss.getTargetCenter(_botCenter);
        const dSq = _botCenter.distanceToSquared(cork.mesh.position);
        if (dSq < nearestDistSq) {
          nearestDistSq = dSq;
          hasTarget = true;
          targetX = _botCenter.x;
          targetY = _botCenter.y;
          targetZ = _botCenter.z;
        }
      }
      if (!hasTarget) continue;

      _botCenter.set(targetX, targetY, targetZ);
      _tmpPerkDir.subVectors(_botCenter, cork.mesh.position);
      if (_tmpPerkDir.lengthSq() <= 1e-4) continue;
      _tmpPerkDir.normalize();

      const speed = cork.velocity.length();
      if (speed <= 1e-4) continue;
      _tmpPerkPos.copy(cork.velocity).divideScalar(speed);
      _tmpPerkPos.lerp(_tmpPerkDir, steerRate).normalize();
      cork.velocity.copy(_tmpPerkPos).multiplyScalar(speed);
    }
  }

  // ---------------------------------------------------------------------------
  // Combat Resolution, Style Multiplier & Parry
  // ---------------------------------------------------------------------------

  private triggerGlacierCryoSplash(hitPoint: THREE.Vector3): void {
    const splashRadius = 4.5;
    const splashRadiusSq = splashRadius * splashRadius;
    this.spawnVisualRing(hitPoint, splashRadius, 24.0, 0x38bdf8);
    this.particles.emitBounceSpark(hitPoint, _wallNormal.set(0, 1, 0), 3);

    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      if (bot.isDead) continue;
      bot.getProjectileTarget().getTargetCenter(_botCenter);
      if (_botCenter.distanceToSquared(hitPoint) <= splashRadiusSq) {
        this.recordPlayerHitOnBot(bot.id);
        this.frozenBots.set(bot.id, 3.5);
        this.stunBot(bot, 3.5);
        bot.setThermalHighlight('infrared');
        this.particles.emitFeatherBurst(_botCenter, 5, 0x7dd3fc);
      }
    }
  }

  private triggerGlacierShatter(bot: Bot, hitPoint: THREE.Vector3): void {
    if (!this.frozenBots.has(bot.id)) return;
    this.frozenBots.delete(bot.id);
    this.stunnedBots.delete(bot.id);

    audioSynth.playChainPop();
    this.spawnVisualRing(hitPoint, 5.0, 30.0, 0xe0f2fe);
    this.particles.emitFeatherBurst(hitPoint, 14, 0x7dd3fc);

    if (!bot.isDead) {
      const shatterRes = bot.applyDamage(120, true);
      if (shatterRes.killed) {
        this.registerKill('ricochet', hitPoint, false);
        if (this.hasPerk('contagious_carbonation')) {
          this.triggerChainPop(hitPoint, bot.id);
        }
      }
    }

    // Burst 4 ricocheting ice shrapnel shards radially
    const shardDirs = [
      new THREE.Vector3(1, 0.08, 0).normalize(),
      new THREE.Vector3(-1, 0.08, 0).normalize(),
      new THREE.Vector3(0, 0.08, 1).normalize(),
      new THREE.Vector3(0, 0.08, -1).normalize(),
    ];
    for (let i = 0; i < shardDirs.length; i++) {
      let shard!: CorkProjectile;
      shard = new CorkProjectile(
        this.renderer.scene,
        hitPoint.clone(),
        shardDirs[i],
        true,
        this.particles,
        {
          mode: 'shrapnel',
          isShrapnel: true,
          maxBounces: 3,
          enableMagnetism: true,
          suppressSpawnAudio: true,
          audioCallback: (event, bounceIndex, pos) => {
            if (event === 'ricochet') {
              const sp = audioSynth.computeSpatial(pos);
              if (sp.gain > 0.004) {
                audioSynth.playRicochet(bounceIndex, sp.gain * 0.45, sp.pan);
              }
            }
          },
          onHit: (isRicochet, targetObj, bounceCount, hitPt, res, meta) =>
            this.handlePlayerCorkHit(
              isRicochet,
              hitPt,
              res,
              meta?.mode ?? 'shrapnel',
              bounceCount,
              shard,
              targetObj
            ),
        }
      );
      this.playerCorks.push(shard);
    }
  }

  private triggerPrismChainArc(
    hitPoint: THREE.Vector3,
    excludedTargetId?: string
  ): void {
    const maxRadius = 6.5;
    const maxRadiusSq = maxRadius * maxRadius;
    const candidates: Array<{
      distSq: number;
      center: THREE.Vector3;
      bot?: Bot;
      boss?: BossBot;
    }> = [];

    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      if (bot.isDead || bot.id === excludedTargetId) continue;
      bot.getProjectileTarget().getTargetCenter(_botCenter);
      const dSq = _botCenter.distanceToSquared(hitPoint);
      if (dSq <= maxRadiusSq) {
        candidates.push({ distSq: dSq, center: _botCenter.clone(), bot });
      }
    }
    for (let i = 0; i < this.activeBosses.length; i++) {
      const boss = this.activeBosses[i];
      if (boss.isDead || boss.id === excludedTargetId) continue;
      boss.getTargetCenter(_botCenter);
      const dSq = _botCenter.distanceToSquared(hitPoint);
      if (dSq <= maxRadiusSq) {
        candidates.push({ distSq: dSq, center: _botCenter.clone(), boss });
      }
    }

    if (candidates.length === 0) return;
    candidates.sort((a, b) => a.distSq - b.distSq);

    const arcCount = Math.min(2, candidates.length);
    audioSynth.playChainPop();
    this.spawnVisualRing(hitPoint, maxRadius, 28.0, 0xa855f7);

    for (let i = 0; i < arcCount; i++) {
      const target = candidates[i];
      const arcDir = target.center.clone().sub(hitPoint);
      if (arcDir.lengthSq() > 1e-6) {
        arcDir.normalize();
      } else {
        arcDir.set(0, 1, 0);
      }
      for (let s = 1; s <= 3; s++) {
        _tmpPerkPos.lerpVectors(hitPoint, target.center, s / 4);
        this.particles.emitBounceSpark(_tmpPerkPos, arcDir, 2);
      }
      this.particles.emitFeatherBurst(target.center, 8, 0x38bdf8);

      if (target.bot) {
        this.recordPlayerHitOnBot(target.bot.id);
        target.bot.isCarbonated = true;
        const res = target.bot.applyDamage(GameConfig.combat.directDamage, true);
        if (res.killed) {
          this.registerKill('ricochet', target.center, false);
          if (this.hasPerk('contagious_carbonation')) {
            this.triggerChainPop(target.center, target.bot.id);
          }
        } else {
          this.registerArmorBreak(target.center);
        }
      } else if (target.boss) {
        const res = target.boss.onHit(true, target.center, 1, {
          mode: 'prism_beam',
        });
        if (res.killed) {
          this.registerKill(
            'ricochet',
            target.center,
            false,
            (pts) => `BOSS DEFEATED // ${target.boss!.title} +${pts}`
          );
          this.onBossKilledEffects(target.boss, target.center);
        } else if (res.armorBroken) {
          this.registerArmorBreak(target.center);
        }
      }
    }
  }

  private projectWorldToScreen(worldPos: THREE.Vector3): {
    x: number;
    y: number;
    visible: boolean;
  } {
    const cam = this.renderer.camera;
    cam.updateMatrixWorld();
    _stragglerCam.copy(worldPos).applyMatrix4(cam.matrixWorldInverse);
    if (_stragglerCam.z >= -0.05) {
      return { x: 0.5, y: 0.5, visible: false };
    }
    _stragglerNdc.copy(worldPos).project(cam);
    return {
      x: THREE.MathUtils.clamp(0.5 + _stragglerNdc.x * 0.5, 0.06, 0.94),
      y: THREE.MathUtils.clamp(0.5 - _stragglerNdc.y * 0.5, 0.08, 0.88),
      visible: true,
    };
  }

  private collectCombatTargets(): ProjectileTarget[] {
    _combinedTargets.length = 0;
    for (let i = 0; i < this.botTargets.length; i++) {
      if (this.botTargets[i].isAlive()) {
        _combinedTargets.push(this.botTargets[i]);
      }
    }
    for (let i = 0; i < this.activeBosses.length; i++) {
      if (this.activeBosses[i].isAlive()) {
        _combinedTargets.push(this.activeBosses[i]);
      }
    }
    return _combinedTargets;
  }

  private processAbilitySplashHits(
    hits: ReadonlyArray<{ targetId: string; result: DamageResult; center: THREE.Vector3 }>,
    killSource: KillSource,
    isFreeze: boolean
  ): void {
    for (let i = 0; i < hits.length; i++) {
      const { targetId, result, center } = hits[i];
      const dmg = result.damageDealt ?? 0;
      const screen = this.projectWorldToScreen(center);
      if (screen.visible && (dmg > 0 || isFreeze || result.killed)) {
        this.hud.spawnDamagePopup(screen.x, screen.y, dmg, {
          isKill: result.killed,
          isFreeze,
        });
      }

      const bot = this.bots.find((b) => b.id === targetId);
      const boss = !bot ? this.activeBosses.find((b) => b.id === targetId) : undefined;
      if (bot) {
        this.recordPlayerHitOnBot(bot.id);
        if (isFreeze && !bot.isDead) {
          this.frozenBots.set(bot.id, 2.2);
          this.stunBot(bot, 1.8);
        }
      }

      if (result.killed) {
        if (boss) {
          this.registerKill(
            killSource,
            center,
            false,
            (pts) => `BOSS DEFEATED // ${boss.title} +${pts}`
          );
          this.onBossKilledEffects(boss, center);
        } else {
          this.registerKill(killSource, center, false);
          if (bot && this.hasPerk('contagious_carbonation')) {
            this.triggerChainPop(center, bot.id);
          }
        }
      } else if (result.armorBroken) {
        this.registerArmorBreak(center);
      }
    }
  }

  private handlePlayerCorkHit(
    isRicochet: boolean,
    hitPoint: THREE.Vector3,
    result: DamageResult | undefined,
    mode?: string,
    bounceCount: number = 0,
    cork?: CorkProjectile,
    targetObj?: THREE.Object3D,
    meta?: HitMeta
  ): void {
    const hitBot = targetObj ? this.findBotByMesh(targetObj) : null;
    const hitBoss = !hitBot && targetObj ? this.findBossByMesh(targetObj) : null;
    if (hitBot && !hitBot.isDead) {
      this.recordPlayerHitOnBot(hitBot.id);
    }
    if (!result) return;
    if (result.armorClanged) {
      this.hud.showHitmarker('armor_clang');
      this.particles.emitBounceSpark(hitPoint, _wallNormal.set(0, 1, 0), 1);
      return;
    }

    const isHeadshot = Boolean(result.isHeadshot ?? meta?.isHeadshot);
    const isWeakpoint = Boolean(result.isWeakpoint ?? meta?.isWeakpoint);
    const isRebound = isRicochet || bounceCount > 0;
    const isFreeze = Boolean(
      result.frozen || meta?.statusEffect === 'freeze' || mode === 'glacier_cryo'
    );
    const damageDealt = result.damageDealt ?? meta?.damage ?? 0;

    if (isHeadshot || isWeakpoint) {
      this.particles.spawnWeakpointCritBurst(hitPoint, isHeadshot);
    }

    const screenPos = this.projectWorldToScreen(hitPoint);
    if (
      screenPos.visible &&
      (damageDealt > 0 || isFreeze || isHeadshot || isWeakpoint || result.killed)
    ) {
      this.hud.spawnDamagePopup(screenPos.x, screenPos.y, damageDealt, {
        isHeadshot,
        isWeakpoint,
        isRebound,
        bounceCount,
        isKill: result.killed,
        isFreeze,
      });
    }

    if (
      hitBot &&
      !hitBot.isDead &&
      this.hasPerk('contagious_carbonation') &&
      (mode === 'snap' || mode === 'thrown_shiv' || !result.killed)
    ) {
      hitBot.isCarbonated = true;
    }

    if (mode === 'glacier_cryo' && !cork?.isParried) {
      this.triggerGlacierCryoSplash(hitPoint);
    } else if (
      hitBot &&
      this.frozenBots.has(hitBot.id) &&
      (mode === 'snap' || mode === 'railgun' || mode === 'thrown_shiv' || mode === 'prism_beam')
    ) {
      this.triggerGlacierShatter(hitBot, hitPoint);
    }

    if (mode === 'prism_beam' && !cork?.isParried) {
      this.triggerPrismChainArc(hitPoint, hitBot?.id ?? hitBoss?.id);
    }

    if (result.killed) {
      const src: KillSource =
        cork?.isParried ||
        mode === 'enemy_orb' ||
        mode === 'sniper_bolt' ||
        mode === 'boss_spear' ||
        mode === 'boss_chakram'
          ? 'parry'
          : mode === 'thrown_shiv'
            ? 'toothpick'
            : mode === 'railgun' || mode === 'archangel_beam'
              ? 'railgun'
              : isRicochet
                ? 'ricochet'
                : 'direct';

      const isCollateral = (cork?.killCount ?? 0) >= 2;
      const isSignOrBumper = Boolean(cork && (cork.hitTavernSign || cork.hitStreetBumper));
      const isBankShot =
        bounceCount >= 1 ||
        isRicochet ||
        (isRicochet && (mode === 'railgun' || mode === 'archangel_beam'));
      const isBankRefund = !isCollateral && !isSignOrBumper && isBankShot;
      const killOpts = {
        isHeadshot,
        isBank: isBankShot,
        originBotId: hitBot?.id,
        isBossKill: Boolean(hitBoss),
      };

      if (hitBoss) {
        if (isBankRefund) {
          this.player.refundFizz(GameConfig.combat.bankKillFizzRefund);
          audioSynth.playBankRefundChord();
        } else if (isHeadshot && src !== 'parry' && src !== 'toothpick') {
          this.player.refundFizz(50);
          audioSynth.playBankRefundChord();
        }
        this.registerKill(
          src,
          hitPoint,
          this.gameMode === 'classic',
          (pts) => `BOSS DEFEATED // ${hitBoss.title} +${pts}`,
          killOpts
        );
        this.onBossKilledEffects(hitBoss, hitPoint);
      } else if (isCollateral) {
        const totalKills = cork!.killCount;
        this.player.refundFizz(100);
        this.registerKill(
          src,
          hitPoint,
          this.gameMode === 'classic',
          (pts) => `COLLATERAL x${totalKills} +${pts} // 100% FIZZ!`,
          killOpts
        );
        audioSynth.playSignJackpotDing();
      } else if (isSignOrBumper) {
        this.player.refundFizz(GameConfig.combat.signKillFizzRefund);
        this.spawnGoldenFeather(hitPoint);
        this.registerKill(
          src,
          hitPoint,
          this.gameMode === 'classic',
          (pts) => `BUMPER JACKPOT +${pts} // 100% FIZZ!`,
          killOpts
        );
        audioSynth.playSignJackpotDing();
      } else if (isBankRefund) {
        this.player.refundFizz(GameConfig.combat.bankKillFizzRefund);
        if (isHeadshot && src !== 'parry' && src !== 'toothpick') {
          this.player.refundFizz(50);
        }
        this.player.onKillFocusGain();
        this.registerKill(src, hitPoint, this.gameMode === 'classic', undefined, killOpts);
        audioSynth.playBankRefundChord();
      } else {
        if (isHeadshot && src !== 'parry' && src !== 'toothpick') {
          this.player.refundFizz(50);
          this.player.onKillFocusGain();
          audioSynth.playBankRefundChord();
        }
        this.registerKill(src, hitPoint, this.gameMode === 'classic', undefined, killOpts);
      }

      if (result.frozen || (hitBot && this.frozenBots.has(hitBot.id))) {
        if (hitBot) {
          this.frozenBots.delete(hitBot.id);
          this.stunnedBots.delete(hitBot.id);
        }
        const shatterHits = triggerBossGlacierShatter(
          hitPoint,
          hitBot?.id ?? hitBoss?.id ?? '',
          this.collectCombatTargets(),
          this.particles
        );
        audioSynth.playIceShatter();
        this.processAbilitySplashHits(shatterHits, 'ricochet', true);
      }

      if (mode === 'archangel_beam') {
        const shockwaveHits = triggerArchangelKillShockwave(
          hitPoint,
          hitBot?.id ?? hitBoss?.id ?? '',
          this.collectCombatTargets(),
          this.particles
        );
        audioSynth.playCoolerBurst();
        this.processAbilitySplashHits(shockwaveHits, 'railgun', false);
      }

      if (
        this.hasPerk('shrapnel_vintage') &&
        mode !== 'shrapnel' &&
        (src === 'railgun' || src === 'ricochet')
      ) {
        this.spawnShrapnelBurst(hitPoint, cork?.velocity);
      }

      if (this.hasPerk('contagious_carbonation')) {
        this.triggerChainPop(hitPoint, hitBot?.id);
      }
    } else if (result.armorBroken) {
      this.registerArmorBreak(hitPoint);
      if (isHeadshot) {
        this.hud.showHitmarker('headshot');
      } else if (isWeakpoint) {
        this.hud.showHitmarker('weakpoint');
      } else if (cork?.isParried) {
        this.hud.showHitmarker('parry');
        audioSynth.playParryTing();
      }
      if (this.gameMode === 'classic') {
        this.player.onCorkMissed();
      }
    } else if (hitBoss || hitBot) {
      const hitKind: HitFeedbackKind = cork?.isParried
        ? 'parry'
        : isHeadshot
          ? 'headshot'
          : isWeakpoint
            ? 'weakpoint'
            : isFreeze
              ? 'freeze'
              : isRebound
                ? 'rebound'
                : 'normal';
      this.hud.showHitmarker(hitKind);
      audioSynth.playHitmarker(isHeadshot || isWeakpoint);
      this.addStyleHeat(
        (isRicochet ? 10 : 5) * this.getStyleHeatMultiplier(isRicochet || bounceCount > 0)
      );
    }
  }

  private handleToothpickStab(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    isWhirlwind: boolean = false
  ): void {
    if (this.isMultiplayerSession) {
      const room = this.mpController.getRoom();
      if (!room || room.state !== 'playing' || !this.mpController.isLocalPlayerAlive()) {
        return;
      }
      audioSynth.playToothpickStab();
      this.mpController.sendStab(origin, direction);
      const meleeRange = GameConfig.combat.toothpickRange + 0.85;
      const meleeCos = Math.cos(THREE.MathUtils.degToRad(GameConfig.combat.toothpickConeDeg));
      const remotes = this.mpController.getRemotePlayers();
      for (const rp of remotes) {
        if (!rp.isAlive()) continue;
        rp.getTargetCenter(_botCenter);
        _toBot.subVectors(_botCenter, origin);
        const dist = _toBot.length();
        if (dist > meleeRange) continue;
        if (dist > 0.001) {
          _toBot.divideScalar(dist);
          if (_toBot.dot(direction) < meleeCos) continue;
        }
        const res = rp.onHit(false, _botCenter, 0, { mode: 'thrown_shiv' });
        if (res.killed) {
          this.particles.emitFeatherBurst(_botCenter, 16, 0xffd32a);
          break;
        }
      }
      return;
    }
    if (
      this.introFlyInActive ||
      this.introFlyInJustSkippedTimer > 0 ||
      this.worldTransitionActive ||
      this.worldTransitionJustSkippedTimer > 0 ||
      this.bossIntroActive ||
      this.bossIntroJustSkippedTimer > 0
    ) {
      this.player.velocity.set(0, 0, 0);
      return;
    }
    audioSynth.playToothpickStab();

    const hasSonicParry = this.hasPerk('sonic_uncork_parry');
    const hasOliveSkewer = this.hasPerk('olive_skewer_dash');
    const hasThrowingShiv = this.hasPerk('throwing_toothpicks');
    const hasCarbonation = this.hasPerk('contagious_carbonation');

    const whirlwindRadius = this.getPerkRank('whirlwind_corkscrew') === 2 ? 5.2 : 3.8;

    if (isWhirlwind) {
      this.triggerGoldProcFeedback('whirlwind_corkscrew', origin);
      this.spawnVisualRing(
        new THREE.Vector3(
          this.player.position.x,
          Math.max(0.15, this.player.position.y - GameConfig.player.cameraHeight + 0.55),
          this.player.position.z
        ),
        whirlwindRadius,
        24.0,
        0xffd32a
      );
      this.particles.emitFeatherBurst(origin, 14, 0xffd32a);
      audioSynth.playSonicParry();
    }

    // 1. Toothpick Cork Parry: deflect incoming enemy orbs/bolts back into the flock!
    const baseParryRange = hasSonicParry ? 4.8 : GameConfig.combat.parryRange;
    const parryRange = isWhirlwind ? Math.max(baseParryRange, whirlwindRadius) : baseParryRange;
    const parryCos = Math.cos(THREE.MathUtils.degToRad(GameConfig.combat.parryConeDeg));
    let deflectedCount = 0;

    for (let i = this.botCorks.length - 1; i >= 0; i--) {
      const orb = this.botCorks[i];
      if (!orb || orb.isDead) continue;
      _toOrb.subVectors(orb.mesh.position, origin);
      const dist = _toOrb.length();
      const effectiveParryRange =
        orb.mode === 'boss_spear' || orb.mode === 'boss_chakram'
          ? parryRange + 1.1
          : parryRange;
      if (dist > effectiveParryRange) continue;
      if (dist > 1e-4) _toOrb.divideScalar(dist);
      if (!isWhirlwind && dist > 0.6 && direction.dot(_toOrb) < parryCos) continue;

      this.botCorks.splice(i, 1);
      const origMode = orb.mode;
      let deflectDir = direction;
      if (hasSonicParry) {
        let bestDistSq = 32 * 32;
        let hasAimTarget = false;
        const bestCenter = new THREE.Vector3();
        for (const bot of this.bots) {
          if (bot.isDead) continue;
          bot.getProjectileTarget().getTargetCenter(_botCenter);
          const dSq = _botCenter.distanceToSquared(origin);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestCenter.copy(_botCenter);
            hasAimTarget = true;
          }
        }
        for (const boss of this.activeBosses) {
          if (boss.isDead) continue;
          boss.getTargetCenter(_botCenter);
          const dSq = _botCenter.distanceToSquared(origin);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestCenter.copy(_botCenter);
            hasAimTarget = true;
          }
        }
        if (hasAimTarget) {
          deflectDir = bestCenter.sub(origin).normalize();
        }
      }

      orb.deflect(
        origin.clone().addScaledVector(deflectDir, 0.75),
        deflectDir,
        (isRicochet, targetObj, bounceCount, hitPt, res) => {
          let finalRes = res;
          if (hasSonicParry && finalRes && !finalRes.killed) {
            const hitBot = this.findBotByMesh(targetObj);
            if (hitBot && !hitBot.isDead) {
              finalRes = hitBot.applyDamage(GameConfig.combat.ricochetDamage, true, {
                isParried: true,
                pierceArmor: true,
              });
            }
          }
          this.handlePlayerCorkHit(
            isRicochet,
            hitPt,
            finalRes,
            origMode,
            bounceCount,
            orb,
            targetObj
          );
        }
      );
      if (hasSonicParry) {
        orb.velocity.multiplyScalar(1.35);
        this.homingCorks.add(orb);
      }
      this.playerCorks.push(orb);
      deflectedCount += 1;

      audioSynth.playParryTing();
      this.hud.showHitmarker('parry');
      this.particles.emitBounceSpark(orb.mesh.position, deflectDir, 3);
      this.player.reloadInstant();
      this.addStyleHeat(30);
      this.hitStopTimer = GameConfig.combat.hitStopDuration * 1.3;

      if (!hasSonicParry && !isWhirlwind) {
        return;
      }
    }

    if (deflectedCount > 0 && hasSonicParry) {
      this.spawnVisualRing(origin, 4.8, 22.0, 0x38bdf8);
      audioSynth.playSonicParry();
    }

    // 2. Check Fizz Coolers & Mini Kegs within melee reach
    const range = isWhirlwind ? whirlwindRadius : GameConfig.combat.toothpickRange;
    const halfCone = THREE.MathUtils.degToRad(GameConfig.combat.toothpickConeDeg);
    let hitProp = false;
    for (const cooler of this.level.fizzCoolers) {
      if (!cooler.alive) continue;
      _toBot.subVectors(cooler.position, origin);
      const dist = _toBot.length();
      if (
        dist <= range + 0.65 &&
        (isWhirlwind || dist <= 0.5 || direction.angleTo(_toBot.divideScalar(dist)) <= halfCone)
      ) {
        cooler.explode();
        this.handleCoolerExplode(cooler);
        hitProp = true;
        if (!isWhirlwind) return;
      }
    }
    for (let i = this.miniKegs.length - 1; i >= 0; i--) {
      const keg = this.miniKegs[i];
      if (!keg.alive) continue;
      _toBot.subVectors(keg.position, origin);
      const dist = _toBot.length();
      if (
        dist <= range + 0.65 &&
        (isWhirlwind || dist <= 0.5 || direction.angleTo(_toBot.divideScalar(dist)) <= halfCone)
      ) {
        this.detonateMiniKeg(keg);
        hitProp = true;
        if (!isWhirlwind) return;
      }
    }

    // 3. Melee target selection (360-deg on Whirlwind, multi-pierce on Olive Skewer, else best single target)
    const hitBots: Bot[] = [];
    const hitBosses: BossBot[] = [];
    let bestBot: Bot | null = null;
    let bestBoss: BossBot | null = null;
    let bestScore = Infinity;

    for (const bot of this.bots) {
      if (bot.isDead) continue;
      bot.getProjectileTarget().getTargetCenter(_botCenter);
      _toBot.subVectors(_botCenter, origin);
      const dist = _toBot.length();
      if (dist > range + GameConfig.combat.botRadius) continue;
      if (dist > 1e-4) _toBot.divideScalar(dist);
      const angle = dist > 1e-4 ? direction.angleTo(_toBot) : 0;
      if (!isWhirlwind && angle > halfCone) continue;
      if (!this.hasLineOfSight(origin, _botCenter, dist)) continue;

      if (isWhirlwind || hasOliveSkewer) {
        hitBots.push(bot);
      } else {
        const clashBonus = bot.isMidMeleeWindup() ? -2.0 : 0;
        const score = angle * 4 + dist + clashBonus;
        if (score < bestScore) {
          bestScore = score;
          bestBot = bot;
          bestBoss = null;
        }
      }
    }

    for (const boss of this.activeBosses) {
      if (boss.isDead) continue;
      boss.getTargetCenter(_botCenter);
      _toBot.subVectors(_botCenter, origin);
      const dist = _toBot.length();
      if (dist > range + 1.0) continue;
      if (dist > 1e-4) _toBot.divideScalar(dist);
      const angle = dist > 1e-4 ? direction.angleTo(_toBot) : 0;
      if (!isWhirlwind && angle > halfCone) continue;
      if (!this.hasLineOfSight(origin, _botCenter, dist)) continue;

      if (isWhirlwind || hasOliveSkewer) {
        hitBosses.push(boss);
      } else {
        const score = angle * 4 + dist;
        if (score < bestScore) {
          bestScore = score;
          bestBoss = boss;
          bestBot = null;
        }
      }
    }

    if (!isWhirlwind && !hasOliveSkewer) {
      if (bestBot) hitBots.push(bestBot);
      if (bestBoss) hitBosses.push(bestBoss);
    }

    if (hitBots.length === 0 && hitBosses.length === 0) {
      if (deflectedCount === 0 && !hitProp && hasThrowingShiv) {
        const javelinOrigin = origin.clone().addScaledVector(direction, 0.5);
        let javelin!: CorkProjectile;
        javelin = new CorkProjectile(
          this.renderer.scene,
          javelinOrigin,
          direction,
          true,
          this.particles,
          {
            mode: 'thrown_shiv',
            enableMagnetism: false,
            onHit: (isRicochet, targetObj, bounceCount, hitPt, res, meta) =>
              this.handlePlayerCorkHit(
                isRicochet,
                hitPt,
                res,
                meta?.mode ?? 'thrown_shiv',
                bounceCount,
                javelin,
                targetObj
              ),
          }
        );
        this.playerCorks.push(javelin);
        audioSynth.playJavelinThrow();
      }
      return;
    }

    for (const targetBot of hitBots) {
      if (targetBot.isDead) continue;
      this.recordPlayerHitOnBot(targetBot.id);
      targetBot.getProjectileTarget().getTargetCenter(_botCenter);
      const hitCenter = _botCenter.clone();
      const result = targetBot.applyDamage(GameConfig.combat.toothpickDamage, false);
      if (this.frozenBots.has(targetBot.id)) {
        this.triggerGlacierShatter(targetBot, hitCenter);
      }
      this.particles.emitBreadcrumbBurst(hitCenter, 8);
      if (hasCarbonation && !result.killed && !targetBot.isDead) {
        targetBot.isCarbonated = true;
      }
      if (result.killed) {
        this.registerKill('toothpick', hitCenter, true);
        this.spawnGoldenFeather(hitCenter);
        if (hasCarbonation) {
          this.triggerChainPop(hitCenter, targetBot.id);
        }
      } else if (result.armorBroken) {
        this.player.velocity.x *= 0.25;
        this.player.velocity.z *= 0.25;
        this.registerArmorBreak(hitCenter);
      }
    }

    for (const targetBoss of hitBosses) {
      if (targetBoss.isDead) continue;
      targetBoss.getTargetCenter(_botCenter);
      const hitCenter = _botCenter.clone();
      const result = targetBoss.onHit(false, hitCenter, 0);
      this.particles.emitBreadcrumbBurst(hitCenter, 10);
      if (result.killed) {
        this.registerKill(
          'toothpick',
          hitCenter,
          true,
          (pts) => `BOSS DEFEATED // ${targetBoss.title} +${pts}`
        );
        this.onBossKilledEffects(targetBoss, hitCenter);
      } else if (result.armorBroken) {
        this.player.velocity.x *= 0.25;
        this.player.velocity.z *= 0.25;
        this.registerArmorBreak(hitCenter);
      } else if (result.armorClanged) {
        this.hud.showHitmarker('armor_clang');
      } else {
        this.hud.showHitmarker('normal');
        audioSynth.playHitmarker(false);
        this.addStyleHeat(8);
      }
    }
  }

  private hasLineOfSight(from: THREE.Vector3, to: THREE.Vector3, dist: number): boolean {
    if (dist <= 0.2) return true;
    _losDir.subVectors(to, from).divideScalar(dist);
    _losRay.set(from, _losDir);
    _losRay.near = 0.05;
    _losRay.far = dist - 0.1;
    const hits = _losRay.intersectObjects(this.level.colliderSet.bankWalls, false);
    for (const hit of hits) {
      if (hit.object.userData?.isFloor) continue;
      return false;
    }
    return true;
  }

  private registerArmorBreak(at: THREE.Vector3): void {
    this.hud.showHitmarker('armor_break');
    audioSynth.playHitmarker(true);
    this.particles.emitFeatherBurst(at, 8);
    this.addStyleHeat(10);
  }

  private addStyleHeat(amount: number): void {
    this.styleHeat = Math.min(100, this.styleHeat + amount);
    this.syncStyleMultiplier();
  }

  private syncStyleMultiplier(): void {
    const nextMul =
      this.styleHeat >= 85
        ? 5
        : this.styleHeat >= 62
          ? 4
          : this.styleHeat >= 40
            ? 3
            : this.styleHeat >= 18
              ? 2
              : 1;
    this.styleMultiplier = nextMul;
    if (nextMul > this.maxStyleReached) {
      this.maxStyleReached = nextMul;
    }
    const rank = STYLE_RANKS[nextMul - 1];
    this.hud.updateStyle(nextMul, rank, this.styleHeat / 100);
  }

  private triggerFizzPopShockwave(
    center: THREE.Vector3,
    originBotId?: string
  ): void {
    if (this.fizzPopShockwaveDepth >= 1) return;
    const radius = 4.5;
    const radiusSq = radius * radius;
    this.fizzPopShockwaveDepth += 1;

    try {
      this.spawnVisualRing(center, radius, 24.0, 0xffd32a);
      this.particles.emitFizzPopShockwave(center, radius);
      audioSynth.playChainPop();

      for (const bot of this.bots) {
        if (bot.isDead || bot.id === originBotId) continue;
        bot.getProjectileTarget().getTargetCenter(_botCenter);
        if (_botCenter.distanceToSquared(center) > radiusSq) continue;

        this.recordPlayerHitOnBot(bot.id);
        const dx = _botCenter.x - center.x;
        const dz = _botCenter.z - center.z;
        const distXZ = Math.hypot(dx, dz);
        const nx = distXZ > 1e-3 ? dx / distXZ : Math.cos(Math.random() * Math.PI * 2);
        const nz = distXZ > 1e-3 ? dz / distXZ : Math.sin(Math.random() * Math.PI * 2);
        const killPos = _botCenter.clone();
        const res = bot.applyDamage(45, true);
        if (res.killed) {
          this.registerKill('direct', killPos, false, undefined, {
            skipFizzPopShockwave: true,
            originBotId: bot.id,
          });
        } else {
          bot.launchAirborne(this.getBotAirborneLift(7.5));
          this.botKnockbackVels.set(bot.id, new THREE.Vector3(nx * 12.5, 0, nz * 12.5));
        }
      }
    } finally {
      this.fizzPopShockwaveDepth = Math.max(0, this.fizzPopShockwaveDepth - 1);
    }
  }

  private registerKill(
    source: KillSource,
    at: THREE.Vector3,
    instantRepressurize: boolean,
    customNotification?: (pts: number) => string,
    opts?: {
      isHeadshot?: boolean;
      isBank?: boolean;
      originBotId?: string;
      skipFizzPopShockwave?: boolean;
      isBossKill?: boolean;
    }
  ): void {
    const isBank =
      source === 'ricochet' ||
      source === 'railgun' ||
      source === 'parry' ||
      Boolean(opts?.isBank);
    const baseStyleGain =
      source === 'parry'
        ? 35
        : source === 'railgun' || source === 'ricochet'
          ? 26
          : source === 'toothpick'
            ? 24
            : 14;
    this.addStyleHeat(baseStyleGain * this.getStyleHeatMultiplier(isBank));

    const pts = Math.round(
      KILL_SCORE[source] * this.styleMultiplier * this.getWaveScoreMultiplier()
    );

    this.score += pts;
    this.kills += 1;
    if (isBank) this.bankKills += 1;

    if (this.activeMutator?.id === 'bread_ambush' && source !== 'toothpick') {
      this.breadAmbushKillCounter += 1;
      if (this.breadAmbushKillCounter % 2 === 0) {
        this.spawnGoldenFeather(at);
      }
    }

    this.hud.updateScore(this.score);
    const label = customNotification ? customNotification(pts) : KILL_TEXT[source](pts);
    this.hud.showKillNotification(label, source);
    this.hud.showHitmarker(
      source === 'parry' ? 'parry' : isBank ? 'bank_kill' : 'kill'
    );
    audioSynth.playHitmarker(false);

    this.particles.emitFeatherBurst(at, isBank ? 24 : 16);
    this.particles.emitBreadcrumbBurst(at, isBank ? 14 : 9);

    if (source === 'toothpick' || source === 'parry') {
      this.player.refundFizz(100);
      if (!instantRepressurize) {
        audioSynth.playReload();
      }
    }

    if (instantRepressurize) {
      this.player.reloadInstant();
      audioSynth.playReload();
    }
    this.player.triggerKillKick(isBank);
    this.player.onKillFocusGain();
    if (this.hasPerk('time_freeze_hang') && !this.player.isGrounded) {
      this.player.onKillFocusGain(0.9);
    }
    if (source === 'toothpick' && this.hasPerk('olive_skewer_dash')) {
      this.player.resetShivCooldown();
    }

    // Multi-kill tracker (2+ kills within 1.2s)
    if (this.lastKillRunSec >= 0 && this.elapsedRunSec - this.lastKillRunSec <= 1.2) {
      this.multiKillCount += 1;
    } else {
      this.multiKillCount = 1;
    }
    this.lastKillRunSec = this.elapsedRunSec;

    if (this.multiKillCount >= 2) {
      this.hud.triggerMugshotMood('smug', 1800);
      this.spawnGoldenFeather(at);
      this.player.refundFizz(25);
      const multiLabel =
        this.multiKillCount === 2
          ? 'DOUBLE POP!'
          : this.multiKillCount === 3
            ? 'TRIPLE POP!'
            : 'PIGEON CHAOS!';
      this.showStatusBanner(multiLabel, 1250);
      audioSynth.playMultiKillBoom(this.multiKillCount);
    } else if (isBank) {
      this.hud.triggerMugshotMood('smug', 1800);
    }

    // Style-Powered Fizz Pop Shockwave (Railgun, Bank Shot, Parry, Headshot, or Style >= 3x)
    const qualifiesForFizzPop =
      !opts?.skipFizzPopShockwave &&
      !opts?.isBossKill &&
      (source === 'railgun' ||
        source === 'ricochet' ||
        source === 'parry' ||
        Boolean(opts?.isHeadshot) ||
        Boolean(opts?.isBank) ||
        this.styleMultiplier >= 3);
    if (qualifiesForFizzPop) {
      this.triggerFizzPopShockwave(at, opts?.originBotId);
    }

    const vampRank = this.getPerkRank('vampiric_aperitivo');
    if (vampRank > 0 && (source === 'toothpick' || source === 'parry')) {
      this.vampiricKillCounter += 1;
      const vampThreshold = vampRank === 2 ? 2 : 3;
      if (this.vampiricKillCounter >= vampThreshold) {
        this.vampiricKillCounter = 0;
        const maxOverheal = vampRank === 2 ? 5 : GameConfig.player.maxOverhealFeathers;
        if (this.player.feathers < maxOverheal) {
          this.player.feathers = Math.min(maxOverheal, this.player.feathers + 1);
          this.syncHudFeathers();
        }
        this.player.isRushActive = true;
        this.player.rushTimer = Math.max(this.player.rushTimer, 3.0);
        audioSynth.playVampiricHeal();
        audioSynth.playRushStart();
        this.triggerGoldProcFeedback('vampiric_aperitivo', at);
      }
    }
    const expressRank = this.getPerkRank('express_coolers');
    if (expressRank > 0) {
      this.kegKillCounter += 1;
      const kegThreshold = expressRank === 2 ? 2 : 4;
      if (this.kegKillCounter >= kegThreshold) {
        this.kegKillCounter = 0;
        this.spawnMiniKeg(at);
        this.triggerGoldProcFeedback('express_coolers', at);
      }
    }
    const baseHitStop = opts?.skipFizzPopShockwave
      ? 0.04
      : GameConfig.combat.hitStopDuration * (isBank ? 1.45 : 1);
    const multiHitStop = this.multiKillCount >= 2 ? 0.04 : 0;
    this.hitStopTimer = Math.max(this.hitStopTimer, baseHitStop, multiHitStop);
  }

  private damagePlayer(damage: number, isRicochet: boolean, isMelee: boolean): DamageResult {
    if (
      (import.meta.env.DEV && this.adminModeEnabled) ||
      this.introFlyInActive ||
      this.worldTransitionActive ||
      this.bossIntroActive
    ) {
      return { armorBroken: false, killed: false };
    }
    if (this.isGameOver || this.screen !== 'playing') {
      return { armorBroken: false, killed: true };
    }

    const result = this.player.takeDamage(damage, isRicochet);
    if (!result.armorBroken && !result.killed) {
      return result;
    }

    this.styleHeat = Math.max(0, this.styleHeat - 35);
    this.syncStyleMultiplier();
    audioSynth.playPlayerHurt();
    audioSynth.playFeatherBreak(0.8);
    this.hud.flashDamage(isMelee);
    this.syncHudFeathers();

    if (result.killed) {
      this.handlePlayerDeath();
    }
    return result;
  }

  private isAdReviveAvailable(): boolean {
    return (
      !this.reviveUsedThisRun &&
      this.gameMode === 'survival' &&
      rewardedAdService.isAvailable()
    );
  }

  private handlePlayerDeath(): void {
    if (import.meta.env.DEV && this.adminModeEnabled) {
      this.player.feathers = Math.max(this.player.feathers, GameConfig.player.maxFeathers);
      this.syncHudFeathers();
      return;
    }
    this.cancelIntroFlyIn();
    this.cancelWorldTransitionCutscene();
    this.cancelBossIntroCutscene();
    this.bossArenaEffects.setMode('none', this.renderer.scene);
    this.player.setGroundFrictionMultiplier(1.0);
    this.isGameOver = true;

    const deathFeetY = Math.max(0, this.player.position.y - GameConfig.player.cameraHeight);
    this.playerWorldModel.group.position.set(
      this.player.position.x,
      deathFeetY,
      this.player.position.z
    );
    this.playerWorldModel.group.rotation.set(0, this.player.yaw + Math.PI, 0);
    this.playerWorldModel.setAnimeEyes(false);
    this.playerWorldModel.setPose('death', 0);
    this.deathCamElapsed = 0;
    this.deathCamYaw = this.player.yaw + 0.55;

    const breadcrumbsEarned = Math.max(5, Math.floor(this.score / 250) + this.wave * 4);
    this.metaBreadcrumbs += breadcrumbsEarned;
    this.saveMetaProgress();
    this.syncMetaHud();

    const reviveAvailable = this.isAdReviveAvailable();
    this.releasePointerLockSafe();

    this.hud.showDeathScreen(
      this.wave,
      this.score,
      this.kills,
      this.bankKills,
      this.maxStyleReached,
      {
        reviveAvailable,
        breadcrumbsEarned,
        worldTitle: this.currentWorldId,
      }
    );
    this.setScreen('dead');
  }

  private async triggerAdRevive(): Promise<void> {
    if (
      this.reviveUsedThisRun ||
      this.gameMode !== 'survival' ||
      !rewardedAdService.isAvailable() ||
      rewardedAdService.isAdInProgress() ||
      pokiService.isCommercialBreakInProgress()
    ) {
      return;
    }

    pokiService.gameplayStop();
    this.hud.setAdReviveLoading(true);
    const result = await rewardedAdService.showRewardedAd({
      onPauseAudio: () => {
        audioSynth.setAdMuted(true);
      },
      onResumeAudio: () => {
        audioSynth.setAdMuted(false);
      },
    });
    this.hud.setAdReviveLoading(false);
    if (this.isDisposed) {
      return;
    }

    if (!result.rewarded) {
      return;
    }

    this.reviveUsedThisRun = true;
    this.isGameOver = false;

    for (const c of this.botCorks) c.destroy(false);
    this.botCorks.length = 0;

    // 10m Golden Feather Shockwave
    this.spawnVisualRing(this.player.position, 10.0, 28.0, 0xffd32a);
    this.particles.emitFeatherBurst(this.player.position, 32, 0xffd32a);
    this.particles.emitBreadcrumbBurst(this.player.position, 24);
    audioSynth.playCoolerBurst();
    audioSynth.playGoldenFeather();

    const vaporizeRadiusSq = 5.5 * 5.5;
    const blastRadiusSq = 10.0 * 10.0;
    for (const bot of this.bots) {
      if (bot.isDead) continue;
      bot.getProjectileTarget().getTargetCenter(_botCenter);
      const dx = _botCenter.x - this.player.position.x;
      const dz = _botCenter.z - this.player.position.z;
      const distSq = dx * dx + dz * dz;
      if (distSq > blastRadiusSq) continue;
      this.recordPlayerHitOnBot(bot.id);

      if (!bot.isBoss && distSq <= vaporizeRadiusSq) {
        const res = bot.applyDamage(GameConfig.combat.ricochetDamage, true, {
          mode: 'railgun',
          pierceArmor: true,
        });
        if (res.killed) {
          this.registerKill('cooler', _botCenter.clone(), false);
        }
      } else {
        const dist = Math.sqrt(distSq);
        const nx = dist > 1e-3 ? dx / dist : 0;
        const nz = dist > 1e-3 ? dz / dist : 1;
        bot.position.x += nx * 0.8;
        bot.position.z += nz * 0.8;
        bot.mesh.position.copy(bot.position);
        bot.launchAirborne(6.5);
        this.botKnockbackVels.set(bot.id, new THREE.Vector3(nx * 16.0, 0, nz * 16.0));
        this.stunBot(bot, 1.2);
      }
    }

    if (this.player.position.y < 0) {
      const safePos = this.getPlayerSafeSpawnPos();
      this.player.position.set(
        safePos.x,
        safePos.y + GameConfig.player.cameraHeight,
        safePos.z
      );
      this.player.velocity.set(0, 0, 0);
    }

    this.player.feathers = this.getPlayerMaxFeathers();
    this.player.fizzPressure = 100;
    this.player.hasCork = true;
    this.player.invulnTimer = 2.4;

    this.hud.hideDeathScreen();
    this.syncHudFeathers();
    this.enterGame();
    this.showStatusBanner('SECOND UNCORK // FIGHT ON!');
  }

  public dispose(): void {
    this.isDisposed = true;
    pokiService.gameplayStop();
    if (import.meta.env.DEV) {
      window.removeEventListener('keydown', this.handleAdminCodeKeyDown);
    }
    document.removeEventListener('click', this.handleUiButtonClick);
    window.removeEventListener('keydown', this.handleScoreboardKeyDown);
    window.removeEventListener('keyup', this.handleScoreboardKeyUp);
    window.removeEventListener('blur', this.handleScoreboardBlur);
    audioSynth.stopRailgunCharge();
    this.resetRailgunChargeAudioState();
    audioSynth.stopAmbience();
    this.cancelIntroFlyIn();
    this.cancelWorldTransitionCutscene();
    this.cancelBossIntroCutscene();
    this.cancelBossRewardOverlay();
    this.clearArenaEntities();
    this.bossArenaEffects.dispose();
    this.unmountParisLandmark();
    this.unmountNewYorkLandmark();
    this.unmountArchangelSkyArena();
    this.minorAngelHaloGeo?.dispose();
    this.minorAngelHaloGeo = null;
    this.minorAngelWingGeo?.dispose();
    this.minorAngelWingGeo = null;
    this.minorAngelGoldMat?.dispose();
    this.minorAngelGoldMat = null;
    this.minorAngelIvoryMat?.dispose();
    this.minorAngelIvoryMat = null;
    this.playerWorldModel.dispose();
    this.player.dispose();
    this.particles.dispose();
    this.input.dispose();
    this.level.dispose();
    this.renderer.dispose();
  }

  private clearArenaEntities(): void {
    audioSynth.stopRailgunCharge();
    this.resetRailgunChargeAudioState();
    this.cancelBossIntroCutscene();
    this.cancelBossRewardOverlay();
    this.unmountArchangelSkyArena();
    this.bossArenaEffects.setMode('none', this.renderer.scene);
    this.player.setGroundFrictionMultiplier(1.0);
    this.minorAngelBotIds.clear();
    for (const c of this.playerCorks) c.destroy(false);
    this.playerCorks.length = 0;
    for (const c of this.botCorks) c.destroy(false);
    this.botCorks.length = 0;
    this.homingCorks.clear();
    for (const b of this.bots) b.dispose();
    this.bots.length = 0;
    this.botTargets.length = 0;
    for (const boss of this.activeBosses) boss.dispose();
    this.activeBosses.length = 0;
    this.handledDeadBossIds.clear();
    this.waveBossInitialCount = 0;
    this.waveBossTotalMaxHp = 0;
    this.hud.updateBossHud(false);
    for (const f of this.goldenFeathers) f.dispose();
    this.goldenFeathers.length = 0;
    for (const w of this.fizzWaves) {
      this.renderer.scene.remove(w.mesh);
      w.mat.dispose();
    }
    this.fizzWaves.length = 0;
    for (const d of this.baguetteDecoys) {
      this.renderer.scene.remove(d.mesh);
      d.ringMat.dispose();
    }
    this.baguetteDecoys.length = 0;
    for (const v of this.fizzVortices) {
      this.renderer.scene.remove(v.mesh);
      v.ringMat.dispose();
    }
    this.fizzVortices.length = 0;
    for (const k of this.miniKegs) {
      this.renderer.scene.remove(k.mesh);
    }
    this.miniKegs.length = 0;
    this.stunnedBots.clear();
    this.frozenBots.clear();
    this.botKnockbackVels.clear();
    this.botLastPlayerHitSec.clear();
    this.chainPoppedBotIds.clear();
    this.chainPopDepth = 0;
    this.fizzPopShockwaveDepth = 0;
    this.lastKillRunSec = -10;
    this.multiKillCount = 0;
    this.cameraShakeTimer = 0;
    this.cameraShakeDuration = 0;
    this.cameraShakeAmp = 0;
    this.pendingCoolerChains.length = 0;
    this.activeAttackTokens.clear();
    this.currentPackBotIds.clear();
    this.warmupBankMarker.visible = false;
    this.perkDraftChoices = [];
    this.pendingSwapCard = null;
    this.isAwaitingPerkPick = false;
    this.player.setWeaponSwitchingBlocked(false);
    this.isIntermission = false;
    this.waveClearProcessed = false;
    this.waveStartGraceTimer = 0;
    this.waveSpawnTimer = 0;
    this.pendingInitialSquadCount = 0;
    this.decoyCooldownTimer = 0;
    this.mutatorKegIds.clear();
    this.resetWaveMutator(false);
    this.hud.hidePerkDraft();
    this.clearThermalHighlights();
    this.hud.updateInfraredVisor(false);
    if (this.input.isTouchDevice()) {
      _botPositions.length = 0;
      this.player.setMobileAssistTargets(_botPositions);
    }
  }

  private async retryOrRestartWithAd(initialWave: number): Promise<void> {
    if (
      pokiService.isCommercialBreakInProgress() ||
      rewardedAdService.isAdInProgress()
    ) {
      return;
    }
    this.releasePointerLockSafe();
    await pokiService.commercialBreak(
      () => audioSynth.setAdMuted(true),
      () => audioSynth.setAdMuted(false)
    );
    if (this.isDisposed) return;
    this.instantRestart(initialWave);
  }

  private async quitToTitleWithAd(): Promise<void> {
    if (
      pokiService.isCommercialBreakInProgress() ||
      rewardedAdService.isAdInProgress()
    ) {
      return;
    }
    this.releasePointerLockSafe();
    await pokiService.commercialBreak(
      () => audioSynth.setAdMuted(true),
      () => audioSynth.setAdMuted(false)
    );
    if (this.isDisposed) return;
    this.quitToTitle();
  }

  public restartGame(): void {
    void this.retryOrRestartWithAd(
      this.gameMode === 'survival' ? this.getStartWaveForWorld(this.selectedStartWorld) : 1
    );
  }

  private instantRestart(initialWave: number = 1): void {
    this.cancelIntroFlyIn();
    this.cancelWorldTransitionCutscene();
    this.cancelBossIntroCutscene();
    this.clearArenaEntities();
    this.resetEnvironmentFreezeEffects();
    this.switchWorldIfNeeded(initialWave > 0 ? initialWave : 1);
    this.level.resetToys();

    this.reviveUsedThisRun = false;
    this.lastMutatorId = null;
    this.equippedPerks = [];
    this.activePerks = [];
    this.pendingSwapCard = null;
    this.perkDraftChoices = [];
    this.vampiricKillCounter = 0;
    this.kegKillCounter = 0;
    this.perimeterEdgeCursor = 0;
    this.elapsedRunSec = 1.0;
    this.player.resetWeaponUpgrades();
    this.hud.hidePerkDraft();

    this.score = 0;
    this.kills = 0;
    this.bankKills = 0;
    this.styleHeat = 0;
    this.styleMultiplier = 1;
    this.maxStyleReached = 1;
    this.hitStopTimer = 0;
    this.lastFocusTimeScale = 1.0;
    this.canalWadeSplashTimer = 0;
    this.isGameOver = false;
    this.lastFeathersShown = -1;

    this.player.resetForRespawn(this.getPlayerSafeSpawnPos());
    if (this.glacierUnlocked) {
      this.player.unlockWeapon('glacier');
    }
    if (this.prismUnlocked) {
      this.player.unlockWeapon('prism');
    }
    if (this.archangelBeaten || isBrokenHaloUnlocked()) {
      this.player.unlockWeapon('archangel');
    }
    this.player.yaw = this.currentWorldId === 'venice' ? 0.92 : 0;
    this.player.pitch = 0;
    this.hud.hideDeathScreen();
    this.hud.resetStats();
    this.hud.updatePerkSlots([]);
    this.hud.updateWeaponStance(
      this.player.weaponSlot,
      this.player.quickShivReady,
      this.player.unlockedBottles
    );
    this.syncHudFeathers();
    this.startWave(initialWave, true);
    this.enterGame();
  }

  private syncActivePerksFromEquipped(): void {
    this.activePerks = this.equippedPerks.map((p) => p.id);
    this.player.setPerks(this.activePerks);
    this.hud.updatePerkSlots(this.equippedPerks);
  }

  private applyPerkStatOnAcquire(id: FizzPerkId, rank: 1 | 2): void {
    const upgrades = this.player.weaponUpgrades;
    switch (id) {
      case 'double_tap_uncork':
        this.player.applyWeaponUpgrade({
          snapPopSpreadCount: Math.max(rank === 2 ? 3 : 2, upgrades.snapPopSpreadCount + 1),
          snapPopBonusBounces: upgrades.snapPopBonusBounces + (rank === 2 ? 3 : 2),
        });
        break;
      case 'express_coolers': {
        const cap = rank === 2 ? 2.5 : 4.0;
        for (const cooler of this.level.fizzCoolers) {
          if (!cooler.alive && cooler.respawnTimer > cap) {
            cooler.respawnTimer = cap;
          }
        }
        break;
      }
      case 'split_cork':
        this.player.applyWeaponUpgrade({
          snapPopSpreadCount: upgrades.snapPopSpreadCount + 1,
          snapPopFireRateMult: upgrades.snapPopFireRateMult * 1.2,
        });
        break;
      case 'wide_bore':
        this.player.applyWeaponUpgrade({
          railgunBoreMult: upgrades.railgunBoreMult * 1.45,
        });
        break;
      case 'bouncy_snap':
        this.player.applyWeaponUpgrade({
          snapPopBonusBounces: upgrades.snapPopBonusBounces + 2,
        });
        break;
      case 'hyper_focus':
        this.player.applyWeaponUpgrade({
          focusRechargeMult: upgrades.focusRechargeMult * 1.5,
        });
        this.player.focusSlowMoRemaining = this.input.isTouchDevice()
          ? GameConfig.player.focusSlowMoDuration * GameConfig.mobile.focusSlowMoDurationMul
          : GameConfig.player.focusSlowMoDuration;
        break;
      case 'volatile_coolers':
        this.player.applyWeaponUpgrade({
          coolerBlastMult: upgrades.coolerBlastMult * 1.5,
        });
        break;
    }
  }

  private recomputeWeaponUpgradesFromEquippedPerks(): void {
    this.player.resetWeaponUpgrades();
    for (const perk of this.equippedPerks) {
      this.applyPerkStatOnAcquire(perk.id, perk.rank);
    }
  }

  private shuffleArray<T>(items: T[]): void {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = items[i];
      items[i] = items[j];
      items[j] = tmp;
    }
  }

  private startPerkDraft(): void {
    this.pendingSwapCard = null;
    const unownedPool: DraftCardView[] = FIZZ_PERK_CATALOG.filter(
      (card) => this.getPerkRank(card.id) === 0
    ).map((card) => ({ ...card }));

    const awakenPool: DraftCardView[] = [];
    for (const eq of this.equippedPerks) {
      if (eq.rank !== 1) continue;
      const meta = FIZZ_PERK_CATALOG.find((c) => c.id === eq.id);
      if (!meta) continue;
      awakenPool.push({
        ...meta,
        isAwaken: true,
        currentRank: 1,
        badge: 'RANK II ★',
      });
    }

    this.shuffleArray(unownedPool);
    this.shuffleArray(awakenPool);

    const waveInWorld = this.getWaveInWorld(this.wave);
    let choices: DraftCardView[];
    if (waveInWorld === 6 && awakenPool.length > 0) {
      const guaranteedAwaken = awakenPool.shift()!;
      const rest = [...unownedPool, ...awakenPool];
      this.shuffleArray(rest);
      choices = [guaranteedAwaken, ...rest.slice(0, 2)];
      this.shuffleArray(choices);
    } else {
      const combined = [...unownedPool, ...awakenPool];
      this.shuffleArray(combined);
      choices = combined.slice(0, 3);
    }

    this.perkDraftChoices = choices;
    if (this.perkDraftChoices.length > 0) {
      this.isAwaitingPerkPick = true;
      pokiService.gameplayStop();
      this.player.setWeaponSwitchingBlocked(true);
      this.hud.showPerkDraft(this.perkDraftChoices, this.equippedPerks);
      this.releasePointerLockSafe();
      this.syncActiveState();
    }
  }

  private showStatusBanner(text: string, durationMs: number = 1600): void {
    const bannerEl = document.getElementById('wave-banner');
    if (!bannerEl) return;
    if (this.perkBannerTimeoutId !== null) {
      window.clearTimeout(this.perkBannerTimeoutId);
    }
    bannerEl.classList.remove('has-mutator');
    bannerEl.style.removeProperty('--mutator-accent');
    bannerEl.textContent = text;
    bannerEl.classList.remove('show');
    void bannerEl.offsetWidth;
    bannerEl.classList.add('show');
    this.perkBannerTimeoutId = window.setTimeout(() => {
      bannerEl.classList.remove('show');
      this.perkBannerTimeoutId = null;
    }, durationMs);
  }

  private showPerkSelectedBanner(title: string): void {
    this.showStatusBanner(`PERK // ${title}`);
  }

  private completePerkDraftSelection(bannerTitle: string): void {
    const wasAwaiting = this.isAwaitingPerkPick;
    this.isAwaitingPerkPick = false;
    this.pendingSwapCard = null;
    this.perkDraftChoices = [];
    this.player.setWeaponSwitchingBlocked(false);
    this.hud.hidePerkDraft();
    this.hud.showHitmarker('parry');
    audioSynth.playPerkSelect();
    this.showPerkSelectedBanner(bannerTitle);

    if (wasAwaiting) {
      this.startWave(this.wave + 1, true, GameConfig.bots.waveStartGraceSec);
    }
    if (this.screen === 'playing' && !this.isGameOver) {
      pokiService.gameplayStart();
    }
    if (!this.input.isTouchDevice() && !this.input.isPointerLocked() && this.screen === 'playing') {
      this.input.requestLock();
    }
    this.syncActiveState();
  }

  private confirmPerkSwap(slotIdx: number): void {
    if (!this.pendingSwapCard) return;
    if (slotIdx < 0 || slotIdx >= this.equippedPerks.length) return;

    const card = this.pendingSwapCard;
    this.equippedPerks[slotIdx] = { id: card.id, rank: 1 };
    this.recomputeWeaponUpgradesFromEquippedPerks();
    this.syncActivePerksFromEquipped();
    this.completePerkDraftSelection(card.title);
  }

  private cancelPerkSwap(): void {
    if (!this.pendingSwapCard) return;
    this.pendingSwapCard = null;
    this.hud.showPerkDraft(this.perkDraftChoices, this.equippedPerks);
  }

  private selectPerk(index: number): void {
    if (this.perkDraftChoices.length === 0 || this.pendingSwapCard !== null) return;
    const card = this.perkDraftChoices[index] ?? this.perkDraftChoices[0];
    if (!card) return;

    if (card.isAwaken) {
      const existing = this.equippedPerks.find((p) => p.id === card.id);
      if (existing) {
        existing.rank = 2;
      } else if (this.equippedPerks.length < GameConfig.waves.perkSlotCap) {
        this.equippedPerks.push({ id: card.id, rank: 2 });
      }
      this.applyPerkStatOnAcquire(card.id, 2);
      this.syncActivePerksFromEquipped();
      this.completePerkDraftSelection(`${card.title} ★ II`);
      return;
    }

    if (this.equippedPerks.length < GameConfig.waves.perkSlotCap) {
      this.equippedPerks.push({ id: card.id, rank: 1 });
      this.applyPerkStatOnAcquire(card.id, 1);
      this.syncActivePerksFromEquipped();
      this.completePerkDraftSelection(card.title);
      return;
    }

    this.pendingSwapCard = card;
    this.hud.showPerkSwapSelector(
      card,
      this.equippedPerks,
      (slotIdx) => this.confirmPerkSwap(slotIdx),
      () => this.cancelPerkSwap()
    );
  }

  // ---------------------------------------------------------------------------
  // Main Loop & Step
  // ---------------------------------------------------------------------------

  private loop(now: number): void {
    const rawDt = Math.min(Math.max((now - this.lastTime) / 1000, 0), 0.1);
    this.lastTime = now;

    if (this.screen === 'title') {
      this.stepTitleDiorama(rawDt);
      this.particles.update(rawDt);
      this.renderer.render();
      this.input.endFrame();
      requestAnimationFrame((t) => this.loop(t));
      return;
    }

    if (this.screen === 'dead') {
      this.stepDeathCam(rawDt);
      this.particles.update(rawDt * 0.5);
      this.renderer.render();
      this.input.endFrame();
      requestAnimationFrame((t) => this.loop(t));
      return;
    }

    const active =
      this.input.isActive() &&
      this.screen === 'playing' &&
      !this.isGameOver &&
      !this.isAwaitingPerkPick;
    if (active !== this.wasActive) this.syncActiveState();

    if (active) {
      this.step(rawDt);
    }

    this.particles.update(active ? rawDt * this.lastFocusTimeScale : 0);
    let shakeOx = 0;
    let shakeOy = 0;
    if (active && this.cameraShakeTimer > 0) {
      this.cameraShakeTimer = Math.max(0, this.cameraShakeTimer - rawDt);
      const frac =
        this.cameraShakeDuration > 0
          ? this.cameraShakeTimer / this.cameraShakeDuration
          : 0;
      const amp = this.cameraShakeAmp * frac;
      const t = now * 0.001;
      shakeOx = Math.sin(t * 74) * amp;
      shakeOy = Math.cos(t * 91) * amp * 0.85;
      this.renderer.camera.position.x += shakeOx;
      this.renderer.camera.position.y += shakeOy;
      if (this.cameraShakeTimer <= 0) {
        this.cameraShakeAmp = 0;
        this.cameraShakeDuration = 0;
      }
    }
    this.renderer.render();
    if (shakeOx !== 0 || shakeOy !== 0) {
      this.renderer.camera.position.x -= shakeOx;
      this.renderer.camera.position.y -= shakeOy;
    }
    this.input.endFrame();

    requestAnimationFrame((t) => this.loop(t));
  }

  private stepTitleDiorama(dt: number): void {
    this.dioramaAngle += dt * 0.22;
    this.level.update(dt);
    this.renderer.updateAtmosphereEffects(dt);
    this.playerWorldModel.group.visible = false;

    // Clean, unobstructed architectural sweep of the selected city
    const cam = this.renderer.camera;
    if (this.currentWorldId === 'venice') {
      cam.position.set(
        18.0 + Math.sin(this.dioramaAngle * 0.45) * 14.0,
        13.5 + Math.sin(this.dioramaAngle * 0.6) * 1.1,
        -18.0 + Math.cos(this.dioramaAngle * 0.35) * 14.0
      );
      cam.lookAt(0, 4.2, 2.0);
    } else if (this.currentWorldId === 'paris') {
      cam.position.set(
        Math.sin(this.dioramaAngle * 0.4) * 26.0,
        15.5 + Math.sin(this.dioramaAngle * 0.55) * 1.4,
        34.0 + Math.cos(this.dioramaAngle * 0.4) * 8.0
      );
      cam.lookAt(0, 10.0, -48.0);
    } else {
      cam.position.set(
        Math.sin(this.dioramaAngle * 0.45) * 24.0,
        15.0 + Math.sin(this.dioramaAngle * 0.6) * 1.4,
        24.0 + Math.cos(this.dioramaAngle * 0.45) * 10.0
      );
      cam.lookAt(0, 5.5, -28.0);
    }

    _botPositions.length = 0;
    for (const bot of this.bots) {
      if (!bot.isDead) _botPositions.push(bot.position);
    }
    const anchor = _orbPos.set(0, 1.2, 0);
    for (const bot of this.bots) {
      bot.update(dt, anchor, this.level.colliderSet, undefined, undefined, _botPositions);
    }
  }

  private stepDeathCam(dt: number): void {
    this.deathCamElapsed += dt;
    this.deathCamYaw += dt * 0.35;
    this.level.update(dt * 0.5);
    this.renderer.updateAtmosphereEffects(dt);
    this.playerWorldModel.setPose('death', this.deathCamElapsed);

    const pPos = this.playerWorldModel.group.position;
    const radius = 3.6;
    const cam = this.renderer.camera;
    cam.position.set(
      pPos.x + Math.sin(this.deathCamYaw) * radius,
      pPos.y + 1.65 + Math.sin(this.deathCamElapsed * 0.7) * 0.12,
      pPos.z + Math.cos(this.deathCamYaw) * radius
    );
    cam.lookAt(pPos.x, pPos.y + 0.42, pPos.z);
  }

  private restoreCameraAndPointerLock(yaw: number, pitch: number): void {
    this.player.yaw = yaw;
    this.player.pitch = pitch;
    this.player.velocity.set(0, 0, 0);
    this.input.consumeDeltas();

    const cam = this.renderer.camera;
    cam.position.copy(this.player.position);
    cam.rotation.order = 'YXZ';
    cam.rotation.y = yaw;
    cam.rotation.x = pitch;
    cam.rotation.z = 0;

    if (!this.input.isPointerLocked() && !this.input.isTouchDevice() && this.screen === 'playing') {
      this.input.requestLock();
    }
  }

  private updateWaterFreezeRamp(dt: number): void {
    if (Math.abs(this.waterFreezeTarget - this.waterFreezeCurrent) <= 0.001) {
      return;
    }
    const alpha = 1 - Math.exp(-2.8 * Math.min(dt, 0.1));
    this.waterFreezeCurrent += (this.waterFreezeTarget - this.waterFreezeCurrent) * alpha;
    if (Math.abs(this.waterFreezeTarget - this.waterFreezeCurrent) <= 0.001) {
      this.waterFreezeCurrent = this.waterFreezeTarget;
    }
    this.level.setWaterFreezeAmount(this.waterFreezeCurrent);
  }

  private handleBossEnvironmentShift(
    state: 'freeze' | 'blizzard' | 'thaw',
    _bossPos: THREE.Vector3
  ): void {
    if (state === 'freeze') {
      this.renderer.setEnvironmentFreezeState('freeze');
      this.waterFreezeTarget = 1.0;
      this.particles.setSnowIntensity(0.6);
    } else if (state === 'blizzard') {
      this.renderer.setEnvironmentFreezeState('blizzard');
      this.waterFreezeTarget = 1.0;
      this.particles.setSnowIntensity(1.0);
      audioSynth.playIceShatter();
    } else {
      this.renderer.setEnvironmentFreezeState('thaw');
      this.waterFreezeTarget = 0.0;
      this.particles.setSnowIntensity(0);
    }
  }

  // ---------------------------------------------------------------------------
  // Intro Fly-In Cutscene (2.6s, Skippable)
  // ---------------------------------------------------------------------------

  private startIntroFlyIn(): void {
    if (this.screen !== 'playing' || this.isGameOver) return;

    this.introFlyInActive = true;
    this.introFlyInElapsed = 0;
    this.introFlyInJustSkippedTimer = 0;
    this.introFlyInSavedYaw = this.player.yaw;
    this.introFlyInSavedPitch = this.player.pitch;

    this.player.velocity.set(0, 0, 0);
    this.player.isChargingRailgun = false;
    this.player.isInfraredActive = false;
    this.player.railgunCharge = 0;
    this.hideRicochetPreview();
    this.hud.updateInfraredVisor(false);

    if (this.currentWorldId === 'paris') {
      const lm = PARIS_MAP_BLUEPRINT.landmark;
      if (lm) {
        this.introFlyInStartPos.set(lm.flyInStart.x, lm.flyInStart.y, lm.flyInStart.z);
        this.introFlyInLookAt.set(lm.flyInLookAt.x, lm.flyInLookAt.y, lm.flyInLookAt.z);
      } else {
        this.introFlyInStartPos.set(34, 24, 54);
        this.introFlyInLookAt.set(0, 16, -96);
      }
    } else if (this.currentWorldId === 'newyork') {
      const lm = NEW_YORK_MAP_BLUEPRINT.landmark;
      if (lm) {
        this.introFlyInStartPos.set(lm.flyInStart.x, lm.flyInStart.y, lm.flyInStart.z);
        this.introFlyInLookAt.set(lm.flyInLookAt.x, lm.flyInLookAt.y, lm.flyInLookAt.z);
      } else {
        this.introFlyInStartPos.set(-24, 24, 40);
        this.introFlyInLookAt.set(4, 14, -72);
      }
    } else {
      this.introFlyInStartPos.set(22, 18, -26);
      this.introFlyInLookAt.set(6, 2.5, 4);
    }

    const fwdX = -Math.sin(this.introFlyInSavedYaw);
    const fwdZ = -Math.cos(this.introFlyInSavedYaw);
    const feetY = Math.max(0, this.player.position.y - GameConfig.player.cameraHeight);

    this.playerWorldModel.group.position.set(
      this.player.position.x,
      feetY,
      this.player.position.z
    );
    this.playerWorldModel.group.rotation.set(0, this.introFlyInSavedYaw + Math.PI, 0);
    this.playerWorldModel.setAnimeEyes(false);
    this.playerWorldModel.setPose('idle', 0);

    this.introFlyInShoulderPos.set(
      this.player.position.x - fwdX * 3.1,
      feetY + 1.55,
      this.player.position.z - fwdZ * 3.1
    );
    this.introFlyInEndLookAt.set(
      this.player.position.x + fwdX * 14,
      this.player.position.y + Math.sin(this.introFlyInSavedPitch) * 14,
      this.player.position.z + fwdZ * 14
    );

    this.syncPlayerModelVisibility();
  }

  private stepIntroFlyIn(dt: number): boolean {
    if (
      this.input.keys.has('KeyW') ||
      this.input.keys.has('KeyA') ||
      this.input.keys.has('KeyS') ||
      this.input.keys.has('KeyD') ||
      this.input.keys.has('Space') ||
      this.input.keys.has('KeyG') ||
      Math.hypot(this.input.mouseDeltaX, this.input.mouseDeltaY) >= 4
    ) {
      this.skipIntroFlyIn();
      return false;
    }

    this.input.consumeDeltas();
    this.player.velocity.set(0, 0, 0);
    this.player.isChargingRailgun = false;
    this.player.isInfraredActive = false;
    this.player.railgunCharge = 0;

    this.level.update(dt);
    this.renderer.updateAtmosphereEffects(dt);
    this.updateWaterFreezeRamp(dt);
    this.updateWaveTrickleSpawner(dt);
    this.pruneDeadBots();

    this.introFlyInElapsed += dt;
    const u = Math.min(1, this.introFlyInElapsed / this.introFlyInDuration);
    this.playerWorldModel.setPose('idle', this.introFlyInElapsed);

    const pigeonCenter = _botCenter.set(
      this.playerWorldModel.group.position.x,
      this.playerWorldModel.group.position.y + 0.85,
      this.playerWorldModel.group.position.z
    );

    if (u < 0.72) {
      const p = u / 0.72;
      const ease = p * p * (3 - 2 * p);
      this._cutsceneCamPos.lerpVectors(
        this.introFlyInStartPos,
        this.introFlyInShoulderPos,
        ease
      );
      this._cutsceneCamPos.y += Math.sin(p * Math.PI) * 1.4;
      this._cutsceneLookPos.lerpVectors(this.introFlyInLookAt, pigeonCenter, ease);
    } else {
      const p = (u - 0.72) / 0.28;
      const ease = p * p * (3 - 2 * p);
      this._cutsceneCamPos.lerpVectors(
        this.introFlyInShoulderPos,
        this.player.position,
        ease
      );
      this._cutsceneLookPos.lerpVectors(pigeonCenter, this.introFlyInEndLookAt, ease);
    }

    const cam = this.renderer.camera;
    cam.position.copy(this._cutsceneCamPos);
    cam.lookAt(this._cutsceneLookPos);

    if (u >= 1) {
      this.endIntroFlyIn();
    }
    return true;
  }

  private skipIntroFlyIn(): void {
    if (!this.introFlyInActive) return;
    this.endIntroFlyIn();
  }

  private endIntroFlyIn(): void {
    if (!this.introFlyInActive) return;
    this.introFlyInActive = false;
    this.introFlyInElapsed = 0;
    this.restoreCameraAndPointerLock(this.introFlyInSavedYaw, this.introFlyInSavedPitch);
    this.syncPlayerModelVisibility();
  }

  private cancelIntroFlyIn(): void {
    if (!this.introFlyInActive) return;
    this.introFlyInActive = false;
    this.introFlyInElapsed = 0;
    this.syncPlayerModelVisibility();
  }

  // ---------------------------------------------------------------------------
  // Anime World-Transition Cutscene (~3.0s, Skippable)
  // ---------------------------------------------------------------------------

  private startWorldTransitionCutscene(
    nextBlueprint: WorldGridBlueprint,
    pendingWave: number,
    announce: boolean,
    graceSec: number
  ): void {
    this.cancelIntroFlyIn();
    this.cancelBossIntroCutscene();

    this.worldTransitionActive = true;
    this.worldTransitionElapsed = 0;
    this.worldTransitionJustSkippedTimer = 0;
    this.worldTransitionNextBlueprint = nextBlueprint;
    this.worldTransitionPendingWave = pendingWave;
    this.worldTransitionPendingAnnounce = announce;
    this.worldTransitionPendingGrace = graceSec;
    this.worldTransitionBlueprintApplied = false;
    this.worldTransitionSlamTriggered = false;
    this.worldTransitionLaunchBurstDone = false;
    this.worldTransitionNextTrailSec = 1.25;
    this.worldTransitionShakeTimer = 0;

    for (const c of this.playerCorks) c.destroy(false);
    this.playerCorks.length = 0;
    for (const c of this.botCorks) c.destroy(false);
    this.botCorks.length = 0;
    this.homingCorks.clear();
    for (const f of this.goldenFeathers) f.dispose();
    this.goldenFeathers.length = 0;
    for (const d of this.baguetteDecoys) {
      this.renderer.scene.remove(d.mesh);
      d.ringMat.dispose();
    }
    this.baguetteDecoys.length = 0;
    for (const v of this.fizzVortices) {
      this.renderer.scene.remove(v.mesh);
      v.ringMat.dispose();
    }
    this.fizzVortices.length = 0;
    for (const k of this.miniKegs) {
      this.renderer.scene.remove(k.mesh);
    }
    this.miniKegs.length = 0;

    const startFeetY = Math.max(0, this.player.position.y - GameConfig.player.cameraHeight);
    this.worldTransitionStartPos.set(
      this.player.position.x,
      startFeetY,
      this.player.position.z
    );
    this.worldTransitionSavedYaw = this.player.yaw;
    this.worldTransitionSavedPitch = 0;

    this.player.velocity.set(0, 0, 0);
    this.player.isChargingRailgun = false;
    this.player.isInfraredActive = false;
    this.player.railgunCharge = 0;
    this.hideRicochetPreview();
    this.hud.updateInfraredVisor(false);

    this.playerWorldModel.group.position.copy(this.worldTransitionStartPos);
    this.playerWorldModel.group.rotation.set(0, this.worldTransitionSavedYaw + Math.PI, 0);
    this.playerWorldModel.setAnimeEyes(true);
    this.playerWorldModel.setPose('idle', 0);
    this.hud.updateSpeedLines(0.85);
    this.syncPlayerModelVisibility();
  }

  private performWorldTransitionBlueprintSwap(): void {
    if (this.worldTransitionBlueprintApplied) return;
    this.worldTransitionBlueprintApplied = true;
    if (this.worldTransitionNextBlueprint) {
      this.applyWorldBlueprint(this.worldTransitionNextBlueprint);
    }
    this.botKnockbackVels.clear();
    this.botLastPlayerHitSec.clear();
    const safePos = this.getPlayerSafeSpawnPos();
    this.worldTransitionDestPos.copy(safePos);
    this.worldTransitionSavedYaw = 0;
    this.worldTransitionSavedPitch = 0;
    this.player.position.set(
      safePos.x,
      safePos.y + GameConfig.player.cameraHeight,
      safePos.z
    );
    this.player.velocity.set(0, 0, 0);
    this.playerWorldModel.group.rotation.set(0, Math.PI, 0);
  }

  private stepWorldTransitionCutscene(dt: number): void {
    this.input.consumeDeltas();
    this.player.velocity.set(0, 0, 0);
    this.player.isChargingRailgun = false;
    this.player.isInfraredActive = false;
    this.player.railgunCharge = 0;

    this.level.update(dt);
    this.renderer.updateAtmosphereEffects(dt);
    this.updateWaterFreezeRamp(dt);
    this.updateFizzWaves(dt);

    this.worldTransitionElapsed += dt;
    const t = this.worldTransitionElapsed;
    const cam = this.renderer.camera;

    const fwdX = -Math.sin(this.worldTransitionSavedYaw);
    const fwdZ = -Math.cos(this.worldTransitionSavedYaw);
    const rightX = Math.cos(this.worldTransitionSavedYaw);
    const rightZ = -Math.sin(this.worldTransitionSavedYaw);

    if (t < 1.0) {
      // Beat 1 (0.0 - 1.0s): Close-up Lock-In with determined anime eyes + speed lines
      const p = t / 1.0;
      const dist = THREE.MathUtils.lerp(2.0, 1.48, p * p * (3 - 2 * p));
      this.playerWorldModel.group.position.copy(this.worldTransitionStartPos);
      this.playerWorldModel.setAnimeEyes(true);
      this.playerWorldModel.setPose('idle', t);
      this.hud.updateSpeedLines(0.85);

      cam.position.set(
        this.worldTransitionStartPos.x + fwdX * dist + rightX * 0.45,
        this.worldTransitionStartPos.y + 0.96,
        this.worldTransitionStartPos.z + fwdZ * dist + rightZ * 0.45
      );
      cam.lookAt(
        this.worldTransitionStartPos.x,
        this.worldTransitionStartPos.y + 0.92,
        this.worldTransitionStartPos.z
      );
    } else if (t < 2.0) {
      // Beat 2 (1.0 - 2.0s): Crouch -> Skyward Launch + Feather/Fizz Burst + World Swap at 1.85s
      this.playerWorldModel.setAnimeEyes(true);
      this.hud.updateSpeedLines(1.0);

      if (t < 1.25) {
        this.playerWorldModel.group.position.copy(this.worldTransitionStartPos);
        this.playerWorldModel.setPose('crouch', t);
        cam.position.set(
          this.worldTransitionStartPos.x + fwdX * 1.9 + rightX * 0.85,
          this.worldTransitionStartPos.y + 0.55,
          this.worldTransitionStartPos.z + fwdZ * 1.9 + rightZ * 0.85
        );
        cam.lookAt(
          this.worldTransitionStartPos.x,
          this.worldTransitionStartPos.y + 0.72,
          this.worldTransitionStartPos.z
        );
      } else {
        if (!this.worldTransitionLaunchBurstDone) {
          this.worldTransitionLaunchBurstDone = true;
          this.particles.emitFeatherBurst(this.worldTransitionStartPos, 28, 0x38bdf8);
          this.particles.emitBreadcrumbBurst(this.worldTransitionStartPos, 18);
          this.spawnVisualRing(this.worldTransitionStartPos, 5.5, 24.0, 0x38bdf8);
          audioSynth.playAfterburnerJet();
        }
        if (t >= 1.85 && !this.worldTransitionBlueprintApplied) {
          this.performWorldTransitionBlueprintSwap();
        }
        const lp = (t - 1.25) / 0.75;
        const height = lp * lp * 28.0;
        const driftFwd = lp * 6.0;
        this.playerWorldModel.group.position.set(
          this.worldTransitionStartPos.x + fwdX * driftFwd,
          this.worldTransitionStartPos.y + height,
          this.worldTransitionStartPos.z + fwdZ * driftFwd
        );
        this.playerWorldModel.setPose('launch', t);

        if (t >= this.worldTransitionNextTrailSec) {
          this.worldTransitionNextTrailSec = t + 0.11;
          this.particles.emitFeatherBurst(this.playerWorldModel.group.position, 6, 0x7dd3fc);
        }

        cam.position.set(
          this.worldTransitionStartPos.x + rightX * 3.4 - fwdX * 2.2,
          this.worldTransitionStartPos.y + 1.2 + height * 0.35,
          this.worldTransitionStartPos.z + rightZ * 3.4 - fwdZ * 2.2
        );
        cam.lookAt(
          this.playerWorldModel.group.position.x,
          this.playerWorldModel.group.position.y + 0.6,
          this.playerWorldModel.group.position.z
        );
      }
    } else {
      // Beat 3 (2.0 - 3.0s): Plummet into new city -> Superhero Slam at 2.65s -> Snap to FP
      if (!this.worldTransitionBlueprintApplied) {
        this.performWorldTransitionBlueprintSwap();
      }
      const dest = this.worldTransitionDestPos;
      if (t < 2.65) {
        const dp = (t - 2.0) / 0.65;
        const yOffset = (1 - dp * dp) * 24.0;
        this.playerWorldModel.group.position.set(dest.x, dest.y + yOffset, dest.z);
        this.playerWorldModel.setPose('fly_in', t);
        this.hud.updateSpeedLines(0.95);

        cam.position.set(dest.x + 3.2, dest.y + 2.4 + yOffset * 0.25, dest.z + 4.4);
        cam.lookAt(dest.x, dest.y + yOffset * 0.7 + 0.6, dest.z);
      } else {
        if (!this.worldTransitionSlamTriggered) {
          this.worldTransitionSlamTriggered = true;
          this.worldTransitionShakeTimer = 0.24;
          this.spawnVisualRing(dest, 9.5, 26.0, 0xffd32a);
          this.particles.emitFeatherBurst(dest, 30, 0xffd32a);
          this.particles.emitBreadcrumbBurst(dest, 20);
          audioSynth.playDiveBombSlam();
        }
        this.playerWorldModel.group.position.copy(dest);
        this.playerWorldModel.setPose('slam', t);

        const sp = Math.min(1, (t - 2.65) / 0.35);
        const ease = sp * sp * (3 - 2 * sp);
        this.hud.updateSpeedLines(0.85 * (1 - ease));

        const heroCamX = dest.x + 2.6;
        const heroCamY = dest.y + 1.55;
        const heroCamZ = dest.z + 3.6;
        this._cutsceneCamPos.set(
          THREE.MathUtils.lerp(heroCamX, this.player.position.x, ease),
          THREE.MathUtils.lerp(heroCamY, this.player.position.y, ease),
          THREE.MathUtils.lerp(heroCamZ, this.player.position.z, ease)
        );
        if (this.worldTransitionShakeTimer > 0) {
          this.worldTransitionShakeTimer = Math.max(0, this.worldTransitionShakeTimer - dt);
          const amp = (this.worldTransitionShakeTimer / 0.24) * 0.14;
          this._cutsceneCamPos.x += Math.sin(t * 72) * amp;
          this._cutsceneCamPos.y += Math.cos(t * 88) * amp;
        }
        this._cutsceneLookPos.set(
          dest.x,
          THREE.MathUtils.lerp(dest.y + 0.85, this.player.position.y, ease),
          THREE.MathUtils.lerp(dest.z, this.player.position.z - 12, ease)
        );
        cam.position.copy(this._cutsceneCamPos);
        cam.lookAt(this._cutsceneLookPos);
      }
    }

    if (t >= this.worldTransitionDuration) {
      this.endWorldTransitionCutscene();
    }
  }

  private skipWorldTransitionCutscene(): void {
    if (!this.worldTransitionActive) return;
    this.worldTransitionJustSkippedTimer = 0.12;
    this.endWorldTransitionCutscene();
  }

  private endWorldTransitionCutscene(): void {
    if (!this.worldTransitionActive) return;
    this.performWorldTransitionBlueprintSwap();
    this.worldTransitionActive = false;
    this.worldTransitionElapsed = 0;

    const pendingWave = this.worldTransitionPendingWave;
    const pendingAnnounce = this.worldTransitionPendingAnnounce;
    const pendingGrace = this.worldTransitionPendingGrace;
    this.worldTransitionNextBlueprint = null;
    this.worldTransitionPendingWave = 0;

    this.playerWorldModel.setAnimeEyes(false);
    this.playerWorldModel.setPose('idle', 0);
    this.hud.updateSpeedLines(0);

    this.restoreCameraAndPointerLock(
      this.worldTransitionSavedYaw,
      this.worldTransitionSavedPitch
    );
    this.syncPlayerModelVisibility();

    if (pendingWave > 0) {
      this.startWave(pendingWave, pendingAnnounce, pendingGrace);
    }
  }

  private cancelWorldTransitionCutscene(): void {
    if (!this.worldTransitionActive) return;
    this.worldTransitionActive = false;
    this.worldTransitionElapsed = 0;
    this.worldTransitionNextBlueprint = null;
    this.worldTransitionPendingWave = 0;
    this.playerWorldModel.setAnimeEyes(false);
    this.playerWorldModel.setPose('idle', 0);
    this.hud.updateSpeedLines(0);
    this.syncPlayerModelVisibility();
  }

  private restorePlayerAmmoAfterBossIntro(): void {
    this.player.fizzPressure = this.bossIntroSavedFizz;
    this.player.hasCork = this.bossIntroSavedHasCork;
    this.player.isChargingRailgun = false;
    this.player.isInfraredActive = false;
    this.player.railgunCharge = 0;
  }

  private startBossIntroCutscene(): void {
    if (this.activeBosses.length === 0) return;
    this.cancelIntroFlyIn();

    this.bossIntroActive = true;
    this.bossIntroElapsed = 0;
    this.bossIntroLanded = false;
    this.bossIntroShakeTimer = 0;

    const lead = this.activeBosses[0];
    const isArchangelAscension =
      lead?.breed === 'archangel' && this.archangelSkyArenaMounted;

    this.bossIntroDuration = isArchangelAscension ? 3.2 : 2.4;
    this.bossIntroFlavor = isArchangelAscension ? 'archangel' : this.currentWorldId;

    this.bossIntroSavedFizz = this.player.fizzPressure;
    this.bossIntroSavedHasCork = this.player.hasCork;

    if (isArchangelAscension) {
      this.ascensionPlayerStartPos.set(
        THREE.MathUtils.clamp(this.player.position.x, -16, 16),
        0.05,
        THREE.MathUtils.clamp(this.player.position.z, 8, 22)
      );
      this.bossIntroSavedPos.set(
        0,
        42.0 + GameConfig.player.cameraHeight,
        16.5
      );
      this.bossIntroSavedYaw = 0;
      this.bossIntroSavedPitch = 0;
      this.bossIntroSavedLookAt.set(0, 42.0 + GameConfig.player.cameraHeight, -16.5);
      this.bossIntroKicker = 'HIGH-ALTITUDE SKY ARENA // 42M';

      // Blinding golden light column descending over New York
      const beamGeo = new THREE.CylinderGeometry(2.2, 4.4, 62, 16, 1, true);
      this.ascensionLightBeamMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.ascensionLightBeamMesh = new THREE.Mesh(beamGeo, this.ascensionLightBeamMat);
      this.ascensionLightBeamMesh.position.set(0, 31, -16.5);
      this.ascensionLightBeamMesh.raycast = NOOP_RAYCAST;
      this.renderer.scene.add(this.ascensionLightBeamMesh);

      this.playerWorldModel.group.position.copy(this.ascensionPlayerStartPos);
      this.playerWorldModel.group.rotation.set(0, Math.PI, 0);
      this.playerWorldModel.setAnimeEyes(true);
      this.playerWorldModel.setPose('idle', 0);
    } else {
      this.bossIntroSavedPos.copy(this.player.position);
      this.bossIntroSavedYaw = this.player.yaw;
      this.bossIntroSavedPitch = this.player.pitch;

      const fwdX = -Math.sin(this.bossIntroSavedYaw) * Math.cos(this.bossIntroSavedPitch);
      const fwdY = Math.sin(this.bossIntroSavedPitch);
      const fwdZ = -Math.cos(this.bossIntroSavedYaw) * Math.cos(this.bossIntroSavedPitch);
      this.bossIntroSavedLookAt.set(
        this.bossIntroSavedPos.x + fwdX * 14,
        this.bossIntroSavedPos.y + fwdY * 14,
        this.bossIntroSavedPos.z + fwdZ * 14
      );
      if (this.bossIntroFlavor === 'venice') {
        this.bossIntroKicker = 'VENICE CANAL DROP';
      } else if (this.bossIntroFlavor === 'paris') {
        this.bossIntroKicker = 'PARIS AWNING SLAM';
      } else {
        this.bossIntroKicker = 'NEW YORK SKYLINE DROP';
      }
    }

    this.player.velocity.set(0, 0, 0);
    this.player.isChargingRailgun = false;
    this.player.isInfraredActive = false;
    this.player.railgunCharge = 0;
    this.hideRicochetPreview();
    this.hud.updateInfraredVisor(false);
    this.hud.showBossIntroOverlay(false);
    this.syncPlayerModelVisibility();

    this.bossIntroBosses = [...this.activeBosses];
    const dropDuration = isArchangelAscension
      ? 1.15
      : this.bossIntroDuration * 0.45;

    for (let i = 0; i < this.bossIntroBosses.length; i++) {
      const boss = this.bossIntroBosses[i];
      _bossIntroLandingPos.copy(boss.position);

      if (isArchangelAscension) {
        _bossIntroStartPos.set(
          _bossIntroLandingPos.x,
          _bossIntroLandingPos.y + 22.0,
          _bossIntroLandingPos.z
        );
      } else {
        const toLandingX = _bossIntroLandingPos.x - this.bossIntroSavedPos.x;
        const toLandingZ = _bossIntroLandingPos.z - this.bossIntroSavedPos.z;
        const distXZ = Math.hypot(toLandingX, toLandingZ) || 1;
        const dirX = toLandingX / distXZ;
        const dirZ = toLandingZ / distXZ;
        const latX = -dirZ;
        const latZ = dirX;

        if (this.bossIntroFlavor === 'venice') {
          const twinLat = i % 2 === 1 ? 3.2 : 0;
          _bossIntroStartPos.set(
            _bossIntroLandingPos.x - 4.5 + dirX * 2.5 + latX * twinLat,
            _bossIntroLandingPos.y + 17.0,
            _bossIntroLandingPos.z - 3.5 + dirZ * 2.5 + latZ * twinLat
          );
        } else if (this.bossIntroFlavor === 'paris') {
          const lateralSign = i % 2 === 0 ? 1 : -1;
          _bossIntroStartPos.set(
            _bossIntroLandingPos.x + latX * 7.5 * lateralSign + dirX * 3.0,
            _bossIntroLandingPos.y + 11.0,
            _bossIntroLandingPos.z + latZ * 7.5 * lateralSign + dirZ * 3.0
          );
        } else {
          const spread =
            this.bossIntroBosses.length > 1 ? (i % 2 === 0 ? -3.2 : 3.2) : 0;
          _bossIntroStartPos.set(
            _bossIntroLandingPos.x + dirX * 6.5 + latX * spread,
            _bossIntroLandingPos.y + 16.0,
            _bossIntroLandingPos.z + dirZ * 6.5 + latZ * spread
          );
        }
      }

      boss.startIntroEntrance(_bossIntroStartPos, _bossIntroLandingPos, dropDuration);
      if (i === 0) {
        const heroTarget = boss.getBossIntroTarget();
        this.bossIntroHeroCamPos.copy(heroTarget.cameraPos);
        this.bossIntroHeroLookAt.copy(heroTarget.lookAt);
        // Shift hero camera & lookAt from startPos down to landingPos
        const deltaY = _bossIntroLandingPos.y - _bossIntroStartPos.y;
        const deltaX = _bossIntroLandingPos.x - _bossIntroStartPos.x;
        const deltaZ = _bossIntroLandingPos.z - _bossIntroStartPos.z;
        this.bossIntroHeroCamPos.x += deltaX;
        this.bossIntroHeroCamPos.y = Math.max(_bossIntroLandingPos.y + 1.1, this.bossIntroHeroCamPos.y + deltaY);
        this.bossIntroHeroCamPos.z += deltaZ;
        this.bossIntroHeroLookAt.x += deltaX;
        this.bossIntroHeroLookAt.y += deltaY;
        this.bossIntroHeroLookAt.z += deltaZ;
        this.resolveClearBossCamPos(
          this.bossIntroHeroLookAt,
          this.bossIntroHeroCamPos,
          this.bossIntroHeroCamPos
        );
      }
    }
  }

  /**
   * Raycasts from boss chest to desired cutscene camera position; if a building or arch
   * blocks the shot, sweeps 8 radial low-angle hero positions and picks the clearest view.
   */
  private resolveClearBossCamPos(
    lookAt: THREE.Vector3,
    desiredCamPos: THREE.Vector3,
    out: THREE.Vector3
  ): THREE.Vector3 {
    const colliders = this.level.colliderSet.moveColliders;
    const baseVec = new THREE.Vector3().subVectors(desiredCamPos, lookAt);
    const desiredDist = Math.max(4.5, Math.min(11.5, baseVec.length()));
    const baseYaw = Math.atan2(baseVec.x, baseVec.z);
    const raycaster = new THREE.Raycaster();
    const candDir = new THREE.Vector3();

    const testDirection = (dir: THREE.Vector3, maxDist: number): number => {
      raycaster.set(lookAt, dir);
      raycaster.near = 0.4;
      raycaster.far = maxDist;
      const hits = raycaster.intersectObjects(colliders, false);
      return hits.length > 0 ? hits[0].distance : maxDist;
    };

    // 1. Check original desired direction first
    if (desiredDist > 0.1) {
      candDir.copy(baseVec).normalize();
      const clearDist = testDirection(candDir, desiredDist);
      if (clearDist >= desiredDist - 0.35) {
        return out.copy(desiredCamPos);
      }
    }

    // 2. Sweep 8 radial hero low-angle shots around the boss and pick the cleanest unobstructed sightline
    const angleOffsets = [0, 0.65, -0.65, 1.3, -1.3, 2.0, -2.0, Math.PI];
    const probeDist = Math.max(6.2, Math.min(8.5, desiredDist));
    let bestClear = -1;
    let bestPos = desiredCamPos.clone();

    for (let i = 0; i < angleOffsets.length; i++) {
      const yaw = baseYaw + angleOffsets[i];
      const elev = i === 0 ? 1.4 : 1.0 + (i % 2) * 0.9;
      candDir.set(Math.sin(yaw) * probeDist, elev, Math.cos(yaw) * probeDist).normalize();
      const hitDist = testDirection(candDir, probeDist);
      const usable = Math.max(2.4, hitDist - 0.85);
      if (usable > bestClear) {
        bestClear = usable;
        bestPos.copy(lookAt).addScaledVector(candDir, usable);
        bestPos.y = Math.max(1.25, bestPos.y);
      }
      if (hitDist >= probeDist - 0.25) {
        break;
      }
    }

    return out.copy(bestPos);
  }

  private triggerBossIntroLanding(): void {
    if (this.bossIntroLanded) return;
    this.bossIntroLanded = true;
    this.bossIntroShakeTimer = 0.28;

    for (let i = 0; i < this.bossIntroBosses.length; i++) {
      const boss = this.bossIntroBosses[i];
      if (boss.isInIntro()) {
        boss.finishIntroImmediately();
      }
      _burstPos.copy(boss.position);
      _burstPos.y += 0.25;

      if (this.bossIntroFlavor === 'venice') {
        this.spawnVisualRing(_burstPos, 9.5, 24.0, 0x7dd3fc);
        this.particles.emitFeatherBurst(_burstPos, 20, 0x7dd3fc);
        this.particles.emitFeatherBurst(_burstPos, 14, 0xe0f2fe);
        this.particles.emitFeatherBurst(_burstPos, 18, 0xffd32a);
        this.particles.emitBreadcrumbBurst(_burstPos, 16);
      } else if (this.bossIntroFlavor === 'paris') {
        this.spawnVisualRing(_burstPos, 9.5, 24.0, 0xfbbf24);
        this.particles.emitBounceSpark(_burstPos, _wallNormal.set(0, 1, 0), 4);
        this.particles.emitFeatherBurst(_burstPos, 18, 0xfbbf24);
        this.particles.emitFeatherBurst(_burstPos, 14, 0xf97316);
        this.particles.emitBreadcrumbBurst(_burstPos, 16);
      } else if (this.bossIntroFlavor === 'archangel') {
        this.spawnVisualRing(_burstPos, 16.0, 28.0, 0xffd32a);
        this.particles.emitBounceSpark(_burstPos, _wallNormal.set(0, 1, 0), 5);
        this.particles.emitFeatherBurst(_burstPos, 36, 0xffd32a);
        this.particles.emitBreadcrumbBurst(_burstPos, 22);
      } else {
        this.spawnVisualRing(_burstPos, 10.5, 26.0, 0xffd32a);
        this.particles.emitBounceSpark(_burstPos, _wallNormal.set(0, 1, 0), 4);
        this.particles.emitFeatherBurst(_burstPos, 20, 0xffd32a);
        this.particles.emitFeatherBurst(_burstPos, 16, 0xe11d48);
        this.particles.emitBreadcrumbBurst(_burstPos, 18);
      }
    }

    audioSynth.playBossArrivalFrost();
    audioSynth.playDiveBombSlam();
    if (this.bossIntroFlavor === 'paris') {
      audioSynth.playAwningBounce();
    } else if (this.bossIntroFlavor === 'archangel') {
      audioSynth.playGoldenFeather();
      audioSynth.playBellDong();
    } else {
      audioSynth.playBellDong();
    }

    const leadBoss = this.bossIntroBosses[0];
    if (leadBoss) {
      const heroTarget = leadBoss.getBossIntroTarget();
      this.bossIntroHeroLookAt.copy(heroTarget.lookAt);
      this.resolveClearBossCamPos(
        this.bossIntroHeroLookAt,
        heroTarget.cameraPos,
        this.bossIntroHeroCamPos
      );
      this.bossIntroShakeTimer = 0.42;
      this.spawnVisualRing(leadBoss.position, 14.0, 26.0, 0xf59e0b);
      this.particles.emitFeatherBurst(leadBoss.position, 22, 0xfbbf24);
      const bossName =
        leadBoss.breed === 'twin_roller' && this.bossIntroBosses.length > 1
          ? 'TWIN ROLLER ELITES'
          : leadBoss.title;
      this.hud.showBossIntroOverlay(
        true,
        bossName,
        leadBoss.subtitle,
        this.bossIntroKicker
      );
    }
  }

  private stepBossIntroCutscene(dt: number): void {
    this.input.consumeDeltas();
    this.player.velocity.set(0, 0, 0);
    this.player.isChargingRailgun = false;
    this.player.isInfraredActive = false;
    this.player.railgunCharge = 0;

    this.level.update(dt);
    this.renderer.updateAtmosphereEffects(dt);
    this.updateWaterFreezeRamp(dt);
    this.updateArchangelSkyArena(dt);
    this.updateFizzWaves(dt);

    this.bossIntroElapsed += dt;
    const u = Math.min(1, this.bossIntroElapsed / Math.max(0.05, this.bossIntroDuration));

    let allLanded = true;
    for (let i = 0; i < this.bossIntroBosses.length; i++) {
      const res = this.bossIntroBosses[i].updateIntroEntrance(dt);
      if (!res.landed) {
        allLanded = false;
      }
    }

    if (this.bossIntroFlavor === 'archangel') {
      const t = this.bossIntroElapsed;
      const cam = this.renderer.camera;
      if (!this.bossIntroLanded && (allLanded || t >= 1.15)) {
        this.triggerBossIntroLanding();
      }
      if (this.ascensionLightBeamMat) {
        this.ascensionLightBeamMat.opacity =
          t < 1.35 ? 0.36 + 0.14 * Math.sin(t * 16) : Math.max(0, 0.36 * (1 - (t - 1.35) / 1.0));
      }

      if (t < 1.15) {
        // Beat 1: Archangel descends in blinding golden light column above New York
        const p = t / 1.15;
        const ease = p * p * (3 - 2 * p);
        this.playerWorldModel.group.position.copy(this.ascensionPlayerStartPos);
        this.playerWorldModel.setPose('crouch', t);
        this.hud.updateSpeedLines(0.45);
        this._cutsceneCamPos.set(
          this.ascensionPlayerStartPos.x + 2.8,
          THREE.MathUtils.lerp(2.0, 6.5, ease),
          this.ascensionPlayerStartPos.z + 3.8
        );
        const bossPos = this.bossIntroBosses[0]?.position ?? _burstPos.set(0, 42, -16.5);
        this._cutsceneLookPos.set(bossPos.x, bossPos.y + 1.5, bossPos.z);
      } else if (t < 2.55) {
        // Beat 2: Golden updraft lifts 3rd-person pigeon skyward to y = 42m Sky Arena
        const p = (t - 1.15) / 1.4;
        const ease = p * p * (3 - 2 * p);
        const px = THREE.MathUtils.lerp(this.ascensionPlayerStartPos.x, 0, ease);
        const py = THREE.MathUtils.lerp(this.ascensionPlayerStartPos.y, 42.0, ease);
        const pz = THREE.MathUtils.lerp(this.ascensionPlayerStartPos.z, 16.5, ease);
        this.playerWorldModel.group.position.set(px, py, pz);
        this.playerWorldModel.setPose(p < 0.45 ? 'launch' : 'fly_in', t);
        this.hud.updateSpeedLines(0.95);
        if (Math.random() < 0.55) {
          this.particles.emitFeatherBurst(this.playerWorldModel.group.position, 4, 0xffd32a);
        }

        this._cutsceneCamPos.set(
          px + 3.4 * (1 - ease * 0.4),
          py + 1.6 - (1 - ease) * 1.4,
          pz + 4.8
        );
        this._cutsceneLookPos.set(
          THREE.MathUtils.lerp(px, 0, ease * 0.65),
          THREE.MathUtils.lerp(py + 0.9, 43.2, ease * 0.5),
          THREE.MathUtils.lerp(pz, -16.5, ease * 0.55)
        );
      } else {
        // Beat 3: Land opposite The Archangel in Sky Arena & snap into first-person
        const p = Math.min(1, (t - 2.55) / 0.65);
        const ease = p * p * (3 - 2 * p);
        this.playerWorldModel.group.position.set(0, 42.0, 16.5);
        this.playerWorldModel.setPose('slam', t);
        this.hud.updateSpeedLines(0.85 * (1 - ease));

        this._cutsceneCamPos.set(
          THREE.MathUtils.lerp(2.2, this.bossIntroSavedPos.x, ease),
          THREE.MathUtils.lerp(42.0 + 1.45, this.bossIntroSavedPos.y, ease),
          THREE.MathUtils.lerp(19.2, this.bossIntroSavedPos.z, ease)
        );
        this._cutsceneLookPos.set(
          0,
          THREE.MathUtils.lerp(42.9, this.bossIntroSavedLookAt.y, ease),
          THREE.MathUtils.lerp(0, this.bossIntroSavedLookAt.z, ease)
        );
      }

      cam.position.copy(this._cutsceneCamPos);
      if (this.bossIntroShakeTimer > 0) {
        this.bossIntroShakeTimer = Math.max(0, this.bossIntroShakeTimer - dt);
        const shakeAmp = (this.bossIntroShakeTimer / 0.28) * 0.16;
        cam.position.x += Math.sin(t * 68) * shakeAmp;
        cam.position.y += Math.cos(t * 83) * shakeAmp * 0.85;
      }
      cam.lookAt(this._cutsceneLookPos);

      if (u >= 1) {
        this.endBossIntroCutscene();
      }
      return;
    }

    if (!this.bossIntroLanded && (allLanded || u >= 0.45)) {
      this.triggerBossIntroLanding();
    }

    const leadBoss = this.bossIntroBosses[0];
    if (leadBoss && this.bossIntroLanded) {
      const heroTarget = leadBoss.getBossIntroTarget();
      this.bossIntroHeroLookAt.copy(heroTarget.lookAt);
      this.resolveClearBossCamPos(
        this.bossIntroHeroLookAt,
        heroTarget.cameraPos,
        this.bossIntroHeroCamPos
      );
    }

    const cam = this.renderer.camera;
    const baseFov = this.player.getBaseFov();
    let targetIntroFov = baseFov;

    if (u < 0.35) {
      const p = u / 0.35;
      const ease = p * p * (3 - 2 * p);
      this._cutsceneCamPos.lerpVectors(
        this.bossIntroSavedPos,
        this.bossIntroHeroCamPos,
        ease
      );
      this._cutsceneLookPos.lerpVectors(
        this.bossIntroSavedLookAt,
        this.bossIntroHeroLookAt,
        ease
      );
      targetIntroFov = THREE.MathUtils.lerp(baseFov, Math.max(68, baseFov - 15), ease);
    } else if (u < 0.72) {
      const holdP = (u - 0.35) / 0.37;
      this._cutsceneCamPos.copy(this.bossIntroHeroCamPos);
      // Dramatic slow hero push-in toward the boss during title card hold
      this._cutsceneCamPos.lerp(this.bossIntroHeroLookAt, holdP * 0.14);
      this._cutsceneCamPos.y += Math.sin(holdP * Math.PI) * 0.22;
      this._cutsceneLookPos.copy(this.bossIntroHeroLookAt);
      targetIntroFov = Math.max(66, baseFov - 16 - holdP * 4);
    } else {
      const returnP = (u - 0.72) / 0.28;
      const easeBack = returnP * returnP * (3 - 2 * returnP);
      this._cutsceneCamPos.lerpVectors(
        this.bossIntroHeroCamPos,
        this.bossIntroSavedPos,
        easeBack
      );
      this._cutsceneLookPos.lerpVectors(
        this.bossIntroHeroLookAt,
        this.bossIntroSavedLookAt,
        easeBack
      );
      targetIntroFov = THREE.MathUtils.lerp(Math.max(66, baseFov - 18), baseFov, easeBack);
    }

    if (Math.abs(cam.fov - targetIntroFov) > 0.05) {
      cam.fov = THREE.MathUtils.lerp(cam.fov, targetIntroFov, Math.min(1, dt * 12));
      cam.updateProjectionMatrix();
    }

    cam.position.copy(this._cutsceneCamPos);
    if (this.bossIntroShakeTimer > 0) {
      this.bossIntroShakeTimer = Math.max(0, this.bossIntroShakeTimer - dt);
      const shakeFrac = this.bossIntroShakeTimer / 0.42;
      const shakeAmp = shakeFrac * 0.26;
      cam.position.x += Math.sin(this.bossIntroElapsed * 74) * shakeAmp;
      cam.position.y += Math.cos(this.bossIntroElapsed * 89) * shakeAmp * 0.9;
    }
    cam.lookAt(this._cutsceneLookPos);
    if (u >= 0.32 && u < 0.74) {
      cam.rotation.z += 0.045 * Math.sin(((u - 0.32) / 0.42) * Math.PI);
    }

    if (u >= 1) {
      this.endBossIntroCutscene();
    }
  }

  private skipBossIntroCutscene(): void {
    if (!this.bossIntroActive) return;
    for (let i = 0; i < this.bossIntroBosses.length; i++) {
      this.bossIntroBosses[i].finishIntroImmediately();
    }
    this.bossIntroJustSkippedTimer = 0.12;
    this.endBossIntroCutscene();
  }

  private endBossIntroCutscene(): void {
    const wasArchangel = this.bossIntroFlavor === 'archangel';
    this.bossIntroActive = false;
    this.bossIntroElapsed = 0;
    this.bossIntroLanded = false;
    this.bossIntroShakeTimer = 0;
    this.bossIntroBosses = [];
    this.hud.showBossIntroOverlay(false);

    if (this.ascensionLightBeamMesh) {
      this.renderer.scene.remove(this.ascensionLightBeamMesh);
      this.ascensionLightBeamMesh.geometry.dispose();
      this.ascensionLightBeamMesh = null;
    }
    if (this.ascensionLightBeamMat) {
      this.ascensionLightBeamMat.dispose();
      this.ascensionLightBeamMat = null;
    }

    if (wasArchangel) {
      this.player.position.copy(this.bossIntroSavedPos);
      this.player.velocity.set(0, 0, 0);
      this.player.isGrounded = true;
      this.playerWorldModel.setAnimeEyes(false);
      this.playerWorldModel.setPose('idle', 0);
      this.hud.updateSpeedLines(0);
    }

    this.restorePlayerAmmoAfterBossIntro();
    this.renderer.camera.fov = this.player.getBaseFov();
    this.renderer.camera.updateProjectionMatrix();
    this.restoreCameraAndPointerLock(this.bossIntroSavedYaw, this.bossIntroSavedPitch);
    this.syncPlayerModelVisibility();
  }

  private cancelBossIntroCutscene(): void {
    if (this.bossIntroActive) {
      for (let i = 0; i < this.bossIntroBosses.length; i++) {
        this.bossIntroBosses[i].finishIntroImmediately();
      }
      this.endBossIntroCutscene();
    } else {
      this.hud.showBossIntroOverlay(false);
    }
  }

  private stepBossRewardOverlay(dt: number): void {
    this.input.consumeDeltas();
    this.player.velocity.set(0, 0, 0);
    this.player.isChargingRailgun = false;
    this.player.isInfraredActive = false;
    this.player.railgunCharge = 0;

    this.level.update(dt);
    this.renderer.updateAtmosphereEffects(dt);
    this.updateWaterFreezeRamp(dt);
    this.updateArchangelSkyArena(dt);
    this.updateFizzWaves(dt);

    this.bossRewardElapsed += dt;
    this.bossRewardTimer = Math.max(0, this.bossRewardTimer - dt);
    this.hud.updateBossRewardProgress(this.bossRewardTimer / 3.8);

    if (this.bossRewardTimer <= 0) {
      this.dismissBossRewardOverlay();
    }
  }

  private dismissBossRewardOverlay(): void {
    if (!this.bossRewardActive) return;
    this.bossRewardActive = false;
    this.bossRewardTimer = 0;
    this.bossRewardElapsed = 0;
    this.hud.showBossRewardOverlay(false);

    const nextWave = this.bossRewardPendingWave;
    const draftDue = this.bossRewardPendingDraft;
    const wasArchangel = this.bossRewardWasArchangel;
    this.bossRewardPendingWave = 0;
    this.bossRewardPendingDraft = false;
    this.bossRewardWasArchangel = false;

    if (wasArchangel) {
      this.unmountArchangelSkyArena();
      const safePos = this.getPlayerSafeSpawnPos();
      this.player.position.set(
        safePos.x,
        safePos.y + GameConfig.player.cameraHeight,
        safePos.z
      );
      this.player.velocity.set(0, 0, 0);
      this.player.isGrounded = true;
      this.spawnVisualRing(safePos, 9.0, 24.0, 0xffd32a);
      this.particles.emitFeatherBurst(safePos, 24, 0xffd32a);
    }

    this.syncPlayerModelVisibility();

    if (draftDue) {
      this.startPerkDraft();
      if (this.perkDraftChoices.length > 0) {
        this.isAwaitingPerkPick = true;
        return;
      }
    }

    this.waveIntermissionTimer = 0;
    this.isIntermission = false;
    if (nextWave > 0) {
      this.startWave(nextWave, true);
    }
  }

  private cancelBossRewardOverlay(): void {
    if (!this.bossRewardActive) {
      this.hud.showBossRewardOverlay(false);
      return;
    }
    this.bossRewardActive = false;
    this.bossRewardTimer = 0;
    this.bossRewardElapsed = 0;
    this.bossRewardPendingWave = 0;
    this.bossRewardPendingDraft = false;
    this.bossRewardWasArchangel = false;
    this.hud.showBossRewardOverlay(false);
    this.syncPlayerModelVisibility();
  }

  private step(dt: number): void {
    if (this.introFlyInJustSkippedTimer > 0) {
      this.introFlyInJustSkippedTimer = Math.max(0, this.introFlyInJustSkippedTimer - dt);
    }
    if (this.worldTransitionJustSkippedTimer > 0) {
      this.worldTransitionJustSkippedTimer = Math.max(
        0,
        this.worldTransitionJustSkippedTimer - dt
      );
    }
    if (this.bossIntroJustSkippedTimer > 0) {
      this.bossIntroJustSkippedTimer = Math.max(0, this.bossIntroJustSkippedTimer - dt);
    }
    if (this.introFlyInActive) {
      audioSynth.stopRailgunCharge();
      this.resetRailgunChargeAudioState();
      if (this.stepIntroFlyIn(dt)) {
        return;
      }
    }
    if (this.worldTransitionActive) {
      audioSynth.stopRailgunCharge();
      this.resetRailgunChargeAudioState();
      this.stepWorldTransitionCutscene(dt);
      return;
    }
    if (this.bossIntroActive) {
      audioSynth.stopRailgunCharge();
      this.resetRailgunChargeAudioState();
      this.stepBossIntroCutscene(dt);
      return;
    }
    if (this.bossRewardActive) {
      audioSynth.stopRailgunCharge();
      this.resetRailgunChargeAudioState();
      this.stepBossRewardOverlay(dt);
      return;
    }

    const colliders = this.level.colliderSet;
    const isTouch = this.input.isTouchDevice();

    if (isTouch) {
      this.player.setMobileAssistTargets(this.collectLiveBotPositions());
    }

    // 1. Player Movement, Wing-Glide & Focus Slow-Mo (unscaled dt keeps look & input snappy)
    this.player.setWeaponSwitchingBlocked(
      this.perkDraftChoices.length > 0 || this.pendingSwapCard !== null
    );
    if (this.isMultiplayerSession) {
      this.player.setAllowSlowMo(false);
      this.lastFocusTimeScale = 1.0;
      const mpRoom = this.mpController.getRoom();
      const canMove =
        mpRoom?.state === 'playing' && this.mpController.isLocalPlayerAlive();
      if (canMove) {
        this.player.update(dt, colliders);
        this.handlePlayerHazards();
        audioSynth.updateListener(
          this.player.position.x,
          this.player.position.y,
          this.player.position.z,
          this.player.yaw
        );
        this.updateRailgunChargeAudio();
        const mpMoveRatio =
          Math.hypot(this.player.velocity.x, this.player.velocity.z) /
          Math.max(1, GameConfig.player.baseSpeed);
        this.hud.updateCrosshairDynamic(
          dt,
          mpMoveRatio,
          !this.player.isGrounded,
          this.player.isChargingRailgun,
          this.player.isSliding
        );
      } else {
        this.updateMultiplayerSpectatorCamera(dt);
        const cam = this.renderer.camera;
        audioSynth.updateListener(cam.position.x, cam.position.y, cam.position.z, cam.rotation.y);
      }
      this.mpController.update(dt);
      if (canMove) {
        this.mpController.sendLocalTransform(
          dt,
          this.player.position,
          this.player.velocity,
          this.player.yaw,
          this.player.pitch,
          this.player.isGrounded,
          this.player.isSliding,
          this.player.isRushActive,
          this.player.hasCork,
          this.player.weaponSlot
        );
      }
      if (mpRoom) {
        this.mpUI.updateMatchHud(mpRoom, this.mpController.getLocalPlayerId());
      }
      this.level.update(dt);
      this.renderer.updateAtmosphereEffects(dt);
      this.particles.update(dt);

      _combinedTargets.length = 0;
      const remotes = this.mpController.getRemotePlayers();
      for (let i = 0; i < remotes.length; i++) {
        if (remotes[i].isAlive()) {
          _combinedTargets.push(remotes[i]);
        }
      }
      this.updateCorks(this.playerCorks, dt, _combinedTargets);
      this.updateCorks(this.mpRemoteCorks, dt, []);
      this.updateRicochetPreview();
      return;
    }

    this.player.setAllowSlowMo(true);
    this.player.update(dt, colliders);
    audioSynth.updateListener(
      this.player.position.x,
      this.player.position.y,
      this.player.position.z,
      this.player.yaw
    );
    this.updateRailgunChargeAudio();
    const spMoveRatio =
      Math.hypot(this.player.velocity.x, this.player.velocity.z) /
      Math.max(1, GameConfig.player.baseSpeed);
    this.hud.updateCrosshairDynamic(
      dt,
      spMoveRatio,
      !this.player.isGrounded,
      this.player.isChargingRailgun,
      this.player.isSliding
    );
    this.updateRagdolls(dt);

    if (this.canalWadeSplashTimer > 0) {
      this.canalWadeSplashTimer = Math.max(0, this.canalWadeSplashTimer - dt);
    }
    if (this.currentWorldId === 'venice') {
      const footY = this.player.position.y - GameConfig.player.cameraHeight;
      if (
        footY < -0.24 &&
        this.player.isGrounded &&
        Math.hypot(this.player.velocity.x, this.player.velocity.z) > 2.5 &&
        this.canalWadeSplashTimer <= 0
      ) {
        this.canalWadeSplashTimer = 0.16;
        _burstPos.set(this.player.position.x, footY + 0.08, this.player.position.z);
        this.particles.emitFeatherBurst(_burstPos, 5, 0x7dd3fc);
        this.particles.emitFeatherBurst(_burstPos, 3, 0xe0f2fe);
      }
    }

    if (this.archangelSkyArenaMounted) {
      this.updateArchangelSkyArena(dt);
      const footY = this.player.position.y - GameConfig.player.cameraHeight;
      const distXZ = Math.hypot(this.player.position.x, this.player.position.z);
      if (footY < 33.0) {
        this.player.position.set(0, 42.0 + GameConfig.player.cameraHeight + 1.2, 14.0);
        this.player.velocity.set(0, 6.0, 0);
        this.particles.emitFeatherBurst(this.player.position, 14, 0xffd32a);
      } else if (footY < 39.2 || (distXZ > 26.8 && footY < 41.2)) {
        const invR = distXZ > 0.1 ? 1 / distXZ : 0;
        this.player.velocity.x = -this.player.position.x * invR * 12.0;
        this.player.velocity.z = -this.player.position.z * invR * 12.0;
        this.player.velocity.y = Math.max(this.player.velocity.y, 14.0);
        this.particles.emitFeatherBurst(this.player.position, 10, 0xffd32a);
      }
    } else {
      this.handlePlayerHazards();
    }

    const focusTimeScale = this.player.getWorldTimeScale();
    this.lastFocusTimeScale = focusTimeScale;
    let timeScale = focusTimeScale;
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      timeScale = Math.min(timeScale, HIT_STOP_TIME_SCALE);
    }
    const worldDt = dt * timeScale;
    this.elapsedRunSec += Math.max(worldDt, 0.0001);

    const arenaState = this.bossArenaEffects.update(worldDt, this.player.position);
    this.player.setGroundFrictionMultiplier(arenaState.groundFrictionMult);
    if (arenaState.hazardDamage > 0) {
      this.damagePlayer(arenaState.hazardDamage, false, false);
    }

    this.level.update(worldDt);
    if (this.activeMutator?.id === 'turbo_fever') {
      this.player.refundFizz(dt * 14.0);
    }
    if (this.activeMutator?.id === 'keg_blitz') {
      for (const cooler of this.level.fizzCoolers) {
        if (!cooler.alive && cooler.respawnTimer > 0) {
          cooler.respawnTimer = Math.max(0, cooler.respawnTimer - worldDt);
          if (cooler.respawnTimer <= 0) {
            cooler.respawn();
          }
        }
      }
    }
    for (let i = this.pendingCoolerChains.length - 1; i >= 0; i--) {
      const chain = this.pendingCoolerChains[i];
      chain.delay -= worldDt;
      if (chain.delay <= 0) {
        this.pendingCoolerChains.splice(i, 1);
        if (chain.cooler && chain.cooler.alive) {
          chain.cooler.explode();
          this.handleCoolerExplode(chain.cooler, true);
        } else if (chain.keg && chain.keg.alive) {
          this.detonateMiniKeg(chain.keg, true);
        }
      }
    }
    this.renderer.updateAtmosphereEffects(dt);
    this.updateWaterFreezeRamp(dt);

    // 2. Style Heat Decay
    if (this.styleHeat > 0) {
      this.styleHeat = Math.max(0, this.styleHeat - worldDt * 4.5);
      this.syncStyleMultiplier();
    }

    // 3. Bots (Role-coded AI + Attack Tokens + Anti-Camp Mortar + Stun, Knockback & Hazards)
    const botDt = isTouch ? worldDt * GameConfig.mobile.enemySpeedMul : worldDt;
    this.collectLiveBotPositions();
    for (const bot of this.bots) {
      const freezeTimer = this.frozenBots.get(bot.id);
      if (freezeTimer !== undefined) {
        const nextFreeze = freezeTimer - worldDt;
        if (nextFreeze <= 0) {
          this.frozenBots.delete(bot.id);
        } else {
          this.frozenBots.set(bot.id, nextFreeze);
        }
      }
      let stunTimer = this.stunnedBots.get(bot.id) ?? 0;
      if (stunTimer > 0) {
        stunTimer -= worldDt;
        if (stunTimer <= 0) {
          this.stunnedBots.delete(bot.id);
        this.frozenBots.delete(bot.id);
          if (this.baguetteDecoys.length === 0 && this.fizzVortices.length === 0) {
            bot.setDecoyTarget(null);
          }
        } else {
          this.stunnedBots.set(bot.id, stunTimer);
          bot.setDecoyTarget(bot.position);
          bot.update(botDt * 0.15, this.player.position, colliders, undefined, undefined, _botPositions);
        }
      } else {
        bot.update(
          botDt,
          this.player.position,
          colliders,
          (origin, dir, isMortar, modeOverride, isPrimary) =>
            this.spawnBotCork(bot, origin, dir, isMortar, modeOverride, isPrimary),
          (damage) => this.damagePlayer(damage, false, true),
          _botPositions,
          {
            requestAttackToken: this.requestAttackToken,
            releaseAttackToken: this.releaseAttackToken,
            playerElevatedCampTimer: this.player.elevatedCampTimer,
            isClassicMode: this.gameMode === 'classic',
            playerVelocity: this.player.velocity,
            onEnforcerSlam: (origin, isBoss) => this.spawnEnforcerFizzWave(origin, isBoss),
          }
        );
      }

      if (!bot.isDead) {
        const kv = this.botKnockbackVels.get(bot.id);
        if (kv) {
          bot.position.x += kv.x * worldDt;
          bot.position.z += kv.z * worldDt;
          bot.mesh.position.copy(bot.position);
          kv.multiplyScalar(Math.exp(-5.0 * worldDt));
          if (kv.lengthSq() < 0.25) {
            this.botKnockbackVels.delete(bot.id);
          }
        }

        const hz = this.level.queryHazardAt(bot.position);
        if (hz && hz.kind === 'rooftop_abyss') {
          const killPos = bot.position.clone();
          this.particles.emitFeatherBurst(killPos, 18, 0xe2e8f0);
          this.particles.emitBreadcrumbBurst(killPos, 10);
          this.player.refundFizz(25);
          this.addStyleHeat(22);

          const envMeta = { mode: 'railgun' as const, pierceArmor: true };
          const target = bot.getProjectileTarget();
          while (!bot.isDead) {
            target.onHit(true, bot.position, 1, envMeta);
          }

          const pts = Math.round(
            175 * this.styleMultiplier * this.getWaveScoreMultiplier()
          );
          this.score += pts;
          this.kills += 1;
          this.hud.updateScore(this.score);
          this.hud.showKillNotification(`ROOFTOP DROP +${pts}`, 'cooler');
          this.hud.showHitmarker('bank_kill');
          audioSynth.playHitmarker(false);
          this.player.onKillFocusGain();
          this.botKnockbackVels.delete(bot.id);
        } else if (hz && hz.kind === 'canal_water' && bot.position.y < 0.25) {
          const lastHitSec = this.botLastPlayerHitSec.get(bot.id) ?? -1;
          if (shouldTriggerCanalDunk(lastHitSec, this.elapsedRunSec, 1.5)) {
            const killPos = bot.position.clone();
            this.particles.emitFeatherBurst(killPos, 18, 0x7dd3fc);
            this.particles.emitBreadcrumbBurst(killPos, 10);
            this.player.refundFizz(25);
            this.addStyleHeat(22);

            const envMeta = { mode: 'railgun' as const, pierceArmor: true };
            const target = bot.getProjectileTarget();
            while (!bot.isDead) {
              target.onHit(true, bot.position, 1, envMeta);
            }

            const pts = Math.round(
              175 * this.styleMultiplier * this.getWaveScoreMultiplier()
            );
            this.score += pts;
            this.kills += 1;
            this.hud.updateScore(this.score);
            this.hud.showKillNotification(`CANAL DUNK +${pts}`, 'cooler');
            this.hud.showHitmarker('bank_kill');
            audioSynth.playHitmarker(false);
            this.player.onKillFocusGain();
            this.botKnockbackVels.delete(bot.id);
          } else {
            const dryBank = getNearestDryBankPoint(
              bot.position,
              colliders,
              this._dryBankPos
            );
            const dx = dryBank.x - bot.position.x;
            const dz = dryBank.z - bot.position.z;
            const dist = Math.hypot(dx, dz);
            const splashPos = _burstPos.copy(bot.position);
            splashPos.y = Math.max(0.05, splashPos.y);
            this.particles.emitFeatherBurst(splashPos, 6, 0x7dd3fc);
            if (dist > 0.05) {
              const nx = dx / dist;
              const nz = dz / dist;
              const pushStep = Math.min(dist, 0.9);
              bot.position.x += nx * pushStep;
              bot.position.z += nz * pushStep;
              this.botKnockbackVels.set(bot.id, new THREE.Vector3(nx * 7.5, 0, nz * 7.5));
            }
            bot.position.y = Math.max(bot.position.y, 0.3);
            bot.mesh.position.copy(bot.position);
            bot.launchUpward(6.2);
          }
        } else if (hz && hz.kind === 'metro_updraft') {
          bot.launchUpward(hz.updraftVelY ?? 14.5);
        } else if (hz && hz.kind === 'ladder') {
          bot.launchUpward(10.5);
        }
      }
    }

    // 3b. Phase 5 Rare-Pigeon Bosses
    if (this.waveStartGraceTimer <= 0) {
      for (let i = 0; i < this.activeBosses.length; i++) {
        const boss = this.activeBosses[i];
        if (boss.isDead) continue;
        boss.getTargetCenter(_botCenter);
        const distToPlayer = _botCenter.distanceTo(this.player.position);
        const hasLoS = this.hasLineOfSight(_botCenter, this.player.position, distToPlayer);
        boss.update(
          botDt,
          this.player.position,
          colliders,
          {
            onSpawnProjectile: (p) => this.spawnBossProjectile(p.origin, p.direction, p.mode),
            onGroundWave: (ev) => this.handleBossGroundWave(boss, ev),
            onMeleeHitPlayer: (damage) => this.damagePlayer(damage, false, true),
            onSummonDecoys: (positions) => this.handleBossSummonDecoys(boss, positions),
            onEnvironmentShift: (state, bossPos) =>
              this.handleBossEnvironmentShift(state, bossPos),
          },
          hasLoS,
          _botPositions
        );
      }
    }

    // 4. Projectiles, Decoys, Vortices & Ground Fizz-Waves (combine bots + bosses + Fizz Coolers + Mini Kegs)
    this.updateBaguetteDecoys(worldDt);
    this.updateFizzVortices(worldDt);
    this.updateHomingCorks(worldDt);

    _combinedTargets.length = 0;
    for (let i = 0; i < this.botTargets.length; i++) {
      _combinedTargets.push(this.botTargets[i]);
    }
    for (let i = 0; i < this.activeBosses.length; i++) {
      if (this.activeBosses[i].isAlive()) {
        _combinedTargets.push(this.activeBosses[i]);
      }
    }
    for (let i = 0; i < this.coolerTargets.length; i++) {
      if (this.coolerTargets[i].isAlive()) {
        _combinedTargets.push(this.coolerTargets[i]);
      }
    }
    for (let i = 0; i < this.miniKegs.length; i++) {
      if (this.miniKegs[i].alive) {
        _combinedTargets.push(this.miniKegs[i].target);
      }
    }

    this.updateCorks(this.playerCorks, worldDt, _combinedTargets);
    this.updateCorks(this.botCorks, worldDt, [this.playerTarget]);
    this.updateFizzWaves(worldDt);

    // 5. Magnetized Golden Feathers (3x magnet range with Golden Reserve)
    const hasGoldenFrenzy = this.hasPerk('golden_flock_frenzy');
    for (let i = this.goldenFeathers.length - 1; i >= 0; i--) {
      const f = this.goldenFeathers[i];
      f.update(dt, this.player.position);
      if (!f.isDead && hasGoldenFrenzy) {
        if (f.position.distanceTo(this.player.position) <= 3.45) {
          f.position.lerp(this.player.position, Math.min(1, dt * 24));
        }
        f.update(dt * 2, this.player.position);
      }
      if (f.isDead) {
        this.goldenFeathers.splice(i, 1);
      }
    }

    // 6. Lifecycle, Outer Perimeter Trickle Spawner & Safe Wave Breather / Checkpoints
    if (this.warmupBankMarker.visible) {
      const pulse = 1 + Math.sin(performance.now() * 0.006) * 0.07;
      this.warmupBankMarker.scale.setScalar(pulse);
    }
    this.pruneDeadBots();
    this.pruneDeadBosses();
    this.updateWaveTrickleSpawner(worldDt);

    if (this.activeBosses.length > 0) {
      let anyStaggered = false;
      let anyPhase2 = false;
      let anyShield = false;
      let totalHp = 0;
      for (let i = 0; i < this.activeBosses.length; i++) {
        const boss = this.activeBosses[i];
        if (boss.isDead) continue;
        totalHp += boss.hp;
        if (boss.isStaggered) anyStaggered = true;
        if (boss.phase === 2) anyPhase2 = true;
        if (boss.prismShieldActive) anyShield = true;
      }
      const leadBoss =
        this.activeBosses.find((b) => !b.isDead) ?? this.activeBosses[0];
      const bossName =
        leadBoss.breed === 'twin_roller' && this.activeBosses.length > 1
          ? 'TWIN ROLLER ELITES'
          : leadBoss.title;
      const phaseLabel = anyStaggered
        ? 'STAGGERED!'
        : anyPhase2
          ? 'PHASE II'
          : anyShield
            ? leadBoss.breed === 'ice_pigeon'
              ? 'FROST MANTLE'
              : 'PRISM SHIELD'
            : 'PHASE I';
      const hpRatio =
        this.waveBossTotalMaxHp > 0 ? totalHp / this.waveBossTotalMaxHp : 0;
      const cam = this.renderer.camera;
      cam.updateMatrixWorld();
      this.projectStragglerTarget(cam, leadBoss.position, this._bossHudIndicator);
      this.hud.updateBossHud(
        true,
        bossName,
        leadBoss.subtitle,
        hpRatio,
        phaseLabel,
        this._bossHudIndicator
      );
    } else {
      this.hud.updateBossHud(false);
    }

    const unspawned = Math.max(0, this.waveTotalToSpawn - this.waveSpawnedCount);
    const aliveBossCount = this.getAliveBossCount();
    const remaining = unspawned + this.bots.length + aliveBossCount;
    const totalWaveEntities = this.waveTotalToSpawn + this.waveBossInitialCount;
    const currentWaveInWorld = this.getWaveInWorld(this.wave);
    this.hud.updateWaveProgress(
      this.wave,
      remaining,
      totalWaveEntities,
      this.gameMode === 'survival' &&
        this.wave > 0 &&
        (this.wave % 5 === 0 || currentWaveInWorld === 12)
    );
    this.updateStragglerLocator(remaining);

    if (
      !this.adminExploreMode &&
      this.waveSpawnedCount >= this.waveTotalToSpawn &&
      this.bots.length === 0 &&
      this.activeBosses.length === 0
    ) {
      if (this.wave === 0) {
        this.writeStorage(WARMUP_DONE_STORAGE_KEY, '1');
        this.warmupBankMarker.visible = false;
        this.player.reloadInstant();
        this.startWave(1, true);
      } else if (!this.waveClearProcessed) {
        this.waveClearProcessed = true;
        this.isIntermission = true;
        this.resetWaveMutator();

        // Immediately clear stray enemy projectiles & ground fizz-waves on wave clear
        for (const orb of this.botCorks) orb.destroy(false);
        this.botCorks.length = 0;
        for (let i = this.fizzWaves.length - 1; i >= 0; i--) {
          const w = this.fizzWaves[i];
          if (w.isEnemyHazard) {
            this.renderer.scene.remove(w.mesh);
            w.mat.dispose();
            this.fizzWaves.splice(i, 1);
          }
        }

        // Heal feathers (full heal after 5th/12th Frenzy wave, +1 otherwise, preserving overheal)
        const maxFeathers = this.getPlayerMaxFeathers();
        if (this.wave > 0 && (this.wave % 5 === 0 || currentWaveInWorld === 12)) {
          this.player.feathers = Math.max(this.player.feathers, maxFeathers);
        } else if (this.player.feathers < maxFeathers) {
          this.player.feathers = Math.min(maxFeathers, this.player.feathers + 1);
        }
        this.syncHudFeathers();
        this.player.reloadInstant();

        // Boss Defeat Super-Gun Overcharge: 25s bottomless golden triple-spread super-cannon!
        if (this.wave % 12 === 0 || this.wave === 36) {
          this.player.bottomlessFizzTimer = Math.max(this.player.bottomlessFizzTimer, 25.0);
          this.player.applyWeaponUpgrade({
            snapPopFireRateMult: Math.max(this.player.weaponUpgrades.snapPopFireRateMult, 1.6),
            snapPopSpreadCount: Math.max(this.player.weaponUpgrades.snapPopSpreadCount, 3),
            snapPopBonusBounces: Math.max(this.player.weaponUpgrades.snapPopBonusBounces, 2),
          });
          if (this.wave === 12) {
            this.player.unlockWeapon('glacier');
            this.player.selectWeaponSlot('glacier');
          } else if (this.wave === 24) {
            this.player.unlockWeapon('prism');
            this.player.selectWeaponSlot('prism');
          } else if (this.wave === 36) {
            this.player.unlockWeapon('archangel');
            this.player.selectWeaponSlot('archangel');
          }
          this.hud.updateWeaponStance(
            this.player.weaponSlot,
            this.player.quickShivReady,
            this.player.unlockedBottles
          );
          this.showStatusBanner('BOSS SLAIN // SUPER-FIZZ OVERCHARGE (25s)!', 3000);
        }

        if (this.gameMode === 'survival') {
          if (this.wave === 12) {
            if (!this.unlockedWorlds.includes('paris')) {
              this.unlockedWorlds.push('paris');
            }
            if (!this.glacierUnlocked) {
              this.glacierUnlocked = true;
              this.player.unlockWeapon('glacier');
              this.player.selectWeaponSlot('glacier');
              this.hud.updateWeaponStance(
                this.player.weaponSlot,
                this.player.quickShivReady,
                this.player.unlockedBottles
              );
            }
            this.metaCrowns += 1;
            this.saveMetaProgress();
            this.syncMetaHud();
            this.showStatusBanner(
              'PARIS + [4] GLACIER ICE UNLOCKED! // +1 CROWN',
              2600
            );
          } else if (this.wave === 24) {
            if (!this.unlockedWorlds.includes('newyork')) {
              this.unlockedWorlds.push('newyork');
            }
            if (!this.prismUnlocked) {
              this.prismUnlocked = true;
              this.player.unlockWeapon('prism');
              this.player.selectWeaponSlot('prism');
              this.hud.updateWeaponStance(
                this.player.weaponSlot,
                this.player.quickShivReady,
                this.player.unlockedBottles
              );
            }
            this.metaCrowns += 1;
            this.saveMetaProgress();
            this.syncMetaHud();
            this.showStatusBanner(
              'NEW YORK + [5] NICOBAR PRISM UNLOCKED! // +1 CROWN',
              2800
            );
          } else if (this.wave === 36) {
            if (!this.unlockedWorlds.includes('venice')) {
              this.unlockedWorlds.push('venice');
            }
            if (!this.unlockedWorlds.includes('paris')) {
              this.unlockedWorlds.push('paris');
            }
            if (!this.unlockedWorlds.includes('newyork')) {
              this.unlockedWorlds.push('newyork');
            }
            const firstArchangelClear = !this.archangelBeaten;
            this.archangelBeaten = true;
            this.player.unlockWeapon('archangel');
            this.player.selectWeaponSlot('archangel');
            this.hud.updateWeaponStance(
              this.player.weaponSlot,
              this.player.quickShivReady,
              this.player.unlockedBottles
            );
            unlockBrokenHalo();
            this.mpUI?.setArchangelUnlocked(true);
            this.metaCrowns += 3;
            this.metaBreadcrumbs += 250;
            if (firstArchangelClear) {
              this.applyWardrobeLoadout(
                {
                  ...this.wardrobeLoadout,
                  popgun: 'champagne_cannon',
                  headwear: 'broken_halo',
                },
                true
              );
              this.hud.setWardrobeLoadout(this.wardrobeLoadout, this.unlockedWardrobeIds);
            }
            this.saveMetaProgress();
            this.syncMetaHud();
            this.showStatusBanner(
              'EUROPA UNCORKED! // ARCHANGEL HALO + BROKEN HALO UNLOCKED',
              3200
            );
          }
        }

        const draftDue =
          this.gameMode === 'survival' &&
          (currentWaveInWorld === 3 ||
            currentWaveInWorld === 6 ||
            currentWaveInWorld === 9);

        if (this.gameMode === 'survival' && this.waveBossInitialCount > 0) {
          let bossRewardData: {
            bossTitle: string;
            breadcrumbs: number;
            crowns: number;
            unlocks: string[];
            nextLabel: string;
          } | null = null;

          if (this.wave === 6) {
            this.metaBreadcrumbs += 75;
            bossRewardData = {
              bossTitle: 'THE JACOBIN ("IL CAPO")',
              breadcrumbs: 75,
              crowns: 0,
              unlocks: ['CHECKPOINT SAVED // WAVE 6'],
              nextLabel: 'NEXT: WAVE 7 + PERK DRAFT',
            };
          } else if (this.wave === 12) {
            this.metaBreadcrumbs += 150;
            bossRewardData = {
              bossTitle: 'THE ICE PIGEON',
              breadcrumbs: 150,
              crowns: 1,
              unlocks: ['GLACIER ICE [4]', 'PARIS UNLOCKED'],
              nextLabel: 'NEXT: PARIS ROOFTOPS (WAVE 13)',
            };
          } else if (this.wave === 18) {
            this.metaBreadcrumbs += 125;
            bossRewardData = {
              bossTitle: 'THE ENGLISH POUTER',
              breadcrumbs: 125,
              crowns: 0,
              unlocks: ['CHECKPOINT SAVED // WAVE 18'],
              nextLabel: 'NEXT: WAVE 19 + PERK DRAFT',
            };
          } else if (this.wave === 24) {
            this.metaBreadcrumbs += 200;
            bossRewardData = {
              bossTitle: 'THE NICOBAR — PRISM SOVEREIGN',
              breadcrumbs: 200,
              crowns: 1,
              unlocks: ['NICOBAR PRISM [5]', 'NEW YORK ROOFTOPS UNLOCKED'],
              nextLabel: 'NEXT: NEW YORK ROOFTOPS (WAVE 25)',
            };
          } else if (this.wave === 30) {
            this.metaBreadcrumbs += 150;
            bossRewardData = {
              bossTitle: 'TWIN ROLLER ELITES',
              breadcrumbs: 150,
              crowns: 0,
              unlocks: ['CHECKPOINT SAVED // WAVE 30'],
              nextLabel: 'NEXT: WAVE 31',
            };
          } else if (this.wave === 36) {
            bossRewardData = {
              bossTitle: 'THE ARCHANGEL',
              breadcrumbs: 250,
              crowns: 3,
              unlocks: [
                'ARCHANGEL HALO [1]',
                'BROKEN HALO COSMETIC',
                'CHAMPAGNE CORK-BLASTER',
                'ENDLESS HEAT UNLOCKED',
              ],
              nextLabel: 'NEXT: ENDLESS HEAT (WAVE 37)',
            };
          }

          if (bossRewardData) {
            this.saveMetaProgress();
            this.syncMetaHud();
            this.bossRewardActive = true;
            this.bossRewardTimer = 3.8;
            this.bossRewardElapsed = 0;
            this.bossRewardPendingWave = this.wave + 1;
            this.bossRewardPendingDraft = draftDue;
            this.bossRewardWasArchangel = this.wave === 36;
            this.syncPlayerModelVisibility();
            this.hud.showBossRewardOverlay(true, bossRewardData);
          }
        }

        if (!this.bossRewardActive) {
          if (draftDue) {
            this.startPerkDraft();
            if (this.perkDraftChoices.length > 0) {
              this.isAwaitingPerkPick = true;
            } else {
              this.waveIntermissionTimer = 1.8;
            }
          } else {
            this.waveIntermissionTimer = this.wave === 36 ? 3.2 : 1.8;
          }
        }
      } else if (!this.bossRewardActive && !this.isAwaitingPerkPick && this.waveIntermissionTimer > 0) {
        this.waveIntermissionTimer -= worldDt;
        if (this.waveIntermissionTimer <= 0) {
          this.waveIntermissionTimer = 0;
          this.isIntermission = false;
          this.startWave(this.wave + 1, true);
        }
      }
    }

    // 7. Gold Lock-On Multi-Bounce Ricochet Trajectory, Prada Infrared & Center-Locked HUD
    this.updateRicochetPreview();
    this.updateThreatChevrons();
    this.hud.updateInfraredVisor(this.player.isInfraredActive);

    const speed = Math.hypot(this.player.velocity.x, this.player.velocity.z);
    const speedLineIntensity =
      this.player.isRushActive || this.player.isSliding
        ? 0.85
        : Math.max(0, (speed - GameConfig.player.baseSpeed * 1.15) / 6.0);
    this.hud.updateSpeedLines(speedLineIntensity);

    this.hud.updateReticleArcs(
      this.player.fizzPressure,
      this.player.railgunCharge,
      this.player.isChargingRailgun,
      this.player.isRushActive,
      this.player.rushTimer,
      GameConfig.combat.rushDuration,
      this.player.wingGlideRemaining / GameConfig.player.wingGlideDuration,
      this.player.isGrounded,
      this.isGoldLockActive,
      this.player.getFocusSlowMoRatio(),
      this.player.isInfraredActive
    );

    const hasAliveBoss = this.activeBosses.some((b) => !b.isDead);
    const isAirborneMugshot =
      !this.player.isGrounded &&
      (this.player.isGliding || Math.abs(this.player.velocity.y) > 3.5);
    this.hud.setMugshotState({
      isRush: this.player.isRushActive,
      isCharging: this.player.isChargingRailgun,
      isAirborne: isAirborneMugshot,
      isBossActive: hasAliveBoss,
    });

    const quickShivReady = this.player.quickShivReady;
    const unlockedBottleCount = this.player.unlockedBottles.size;
    if (
      this.player.weaponSlot !== this.lastWeaponSlot ||
      quickShivReady !== this.lastQuickShivReady ||
      unlockedBottleCount !== this.lastUnlockedBottleCount
    ) {
      const slotChanged = this.player.weaponSlot !== this.lastWeaponSlot;
      this.lastWeaponSlot = this.player.weaponSlot;
      this.lastQuickShivReady = quickShivReady;
      this.lastUnlockedBottleCount = unlockedBottleCount;
      if (slotChanged && this.elapsedRunSec > 0.05) {
        const slotIdx = Math.max(
          0,
          this.player.getLoadoutSlots().indexOf(this.player.weaponSlot)
        );
        audioSynth.playWeaponSwitch(slotIdx);
      }
      this.hud.updateWeaponStance(
        this.player.weaponSlot,
        quickShivReady,
        this.player.unlockedBottles
      );
    }

    if (this.player.feathers !== this.lastFeathersShown) {
      this.syncHudFeathers();
    }
  }

  private initCoolerThermalCache(target: ProjectileTarget): void {
    const entries: CoolerThermalEntry[] = [];
    target.mesh.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      const mat = mesh.material;
      if (
        mat instanceof THREE.MeshLambertMaterial ||
        mat instanceof THREE.MeshStandardMaterial ||
        mat instanceof THREE.MeshBasicMaterial
      ) {
        const cloned = mat.clone();
        mesh.material = cloned;
        entries.push({
          mat: cloned,
          baseColor: cloned.color.clone(),
          baseEmissive: 'emissive' in cloned ? cloned.emissive.clone() : null,
          baseEmissiveIntensity:
            'emissiveIntensity' in cloned ? cloned.emissiveIntensity : 0,
          state: 'none',
        });
      }
    });
    if (entries.length > 0) {
      this.coolerThermalMap.set(target.id, entries);
    }
  }

  private setCoolerThermalHighlight(
    targetId: string,
    state: ThermalHighlightState
  ): void {
    const entries = this.coolerThermalMap.get(targetId);
    if (!entries) return;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (entry.state === state) continue;
      entry.state = state;

      if (state === 'none') {
        entry.mat.color.copy(entry.baseColor);
        if (entry.baseEmissive && 'emissive' in entry.mat) {
          entry.mat.emissive.copy(entry.baseEmissive);
          entry.mat.emissiveIntensity = entry.baseEmissiveIntensity;
        }
      } else if (state === 'locked') {
        entry.mat.color.setHex(0xffd32a);
        if ('emissive' in entry.mat) {
          entry.mat.emissive.setHex(0xff4500);
          entry.mat.emissiveIntensity = 1.65;
        }
      } else {
        entry.mat.color.setHex(0x7dd3fc);
        if ('emissive' in entry.mat) {
          entry.mat.emissive.setHex(0x00e5ff);
          entry.mat.emissiveIntensity = 1.35;
        }
      }
    }
  }

  private clearThermalHighlights(): void {
    for (let i = 0; i < this.bots.length; i++) {
      this.bots[i].setThermalHighlight('none');
    }
    for (let i = 0; i < this.activeBosses.length; i++) {
      this.activeBosses[i].applyThermalHighlight('none');
    }
    for (let i = 0; i < this.botCorks.length; i++) {
      this.botCorks[i].setThermalHighlight('none');
    }
    for (let i = 0; i < this.coolerTargets.length; i++) {
      this.setCoolerThermalHighlight(this.coolerTargets[i].id, 'none');
    }
  }

  private updateThermalHighlights(
    isRailgunPreview: boolean,
    hitTargetIds: ReadonlySet<string>,
    hitOrbs: readonly CorkProjectile[]
  ): void {
    const irActive = this.player.isInfraredActive;
    _lockedOrbSet.clear();
    if (isRailgunPreview) {
      for (let i = 0; i < hitOrbs.length; i++) {
        _lockedOrbSet.add(hitOrbs[i]);
      }
    }

    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      if (bot.isDead) continue;
      const state: ThermalHighlightState =
        isRailgunPreview && hitTargetIds.has(bot.id)
          ? 'locked'
          : irActive
            ? 'infrared'
            : 'none';
      bot.setThermalHighlight(state);
    }

    for (let i = 0; i < this.activeBosses.length; i++) {
      const boss = this.activeBosses[i];
      if (boss.isDead) continue;
      const state: ThermalHighlightState =
        isRailgunPreview && hitTargetIds.has(boss.id)
          ? 'locked'
          : irActive
            ? 'infrared'
            : 'none';
      boss.applyThermalHighlight(state);
    }

    for (let i = 0; i < this.botCorks.length; i++) {
      const orb = this.botCorks[i];
      if (orb.isDead) continue;
      const state: ThermalHighlightState =
        isRailgunPreview && _lockedOrbSet.has(orb)
          ? 'locked'
          : irActive
            ? 'infrared'
            : 'none';
      orb.setThermalHighlight(state);
    }

    for (let i = 0; i < this.coolerTargets.length; i++) {
      const ct = this.coolerTargets[i];
      const state: ThermalHighlightState = !ct.isAlive()
        ? 'none'
        : isRailgunPreview && hitTargetIds.has(ct.id)
          ? 'locked'
          : irActive
            ? 'infrared'
            : 'none';
      this.setCoolerThermalHighlight(ct.id, state);
    }
  }

  private hideRicochetPreview(): void {
    this.isGoldLockActive = false;
    this.previewEndMarker.visible = false;
    for (let i = 0; i < MAX_PREVIEW_POOL; i++) {
      this.previewRings[i].visible = false;
      this.previewLines[i].visible = false;
    }
  }

  private isAimingAtBankMirrorOrGuildSign(): boolean {
    const cam = this.renderer.camera;
    cam.getWorldDirection(_camDir);
    _losRay.set(cam.position, _camDir);
    _losRay.near = 0.4;
    _losRay.far = 55.0;
    const hits = _losRay.intersectObjects(this.level.colliderSet.bankWalls, false);
    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i];
      if (hit.object.userData?.isFloor) continue;
      const ud = hit.object.userData;
      if (
        ud?.targetPropKind === 'guild_sign' ||
        (ud?.isTavernSign &&
          ud?.targetPropKind !== 'chandelier' &&
          ud?.targetPropKind !== 'bronze_bell') ||
        (typeof ud?.colliderId === 'string' &&
          /bankboard|mirror|guild_sign/i.test(ud.colliderId))
      ) {
        return true;
      }
      return false;
    }
    return false;
  }

  private updateRicochetPreview(): void {
    const isChargingRailgun = this.player.isChargingRailgun;
    const aimingAtMirrorOrSign =
      this.player.hasCork && !isChargingRailgun && this.isAimingAtBankMirrorOrGuildSign();
    const showPreview =
      this.player.hasCork && (isChargingRailgun || aimingAtMirrorOrSign);
    if (!showPreview) {
      this.hideRicochetPreview();
      this.updateThermalHighlights(false, _emptyTargetIdSet, []);
      return;
    }

    const previewMode: CorkMode =
      this.gameMode === 'classic'
        ? 'classic'
        : this.player.isChargingRailgun
          ? 'railgun'
          : this.player.weaponSlot === 'glacier'
            ? 'glacier_cryo'
            : this.player.weaponSlot === 'prism'
              ? 'prism_beam'
              : this.player.weaponSlot === 'archangel'
                ? 'archangel_beam'
                : this.player.weaponSlot === 'scatter'
                  ? 'scatter_pellet'
                  : this.player.weaponSlot === 'seltzer'
                    ? 'seltzer_burst'
                    : 'snap';
    const mutatorBonusBounces =
      this.activeMutator?.id === 'pinball_overcharge' ? 2 : 0;
    const maxWallBounces =
      previewMode === 'railgun'
        ? this.hasPerk('pinball_wizard')
          ? 8 + mutatorBonusBounces
          : GameConfig.combat.railgunMaxBounces
        : previewMode === 'glacier_cryo' ||
            previewMode === 'prism_beam' ||
            previewMode === 'archangel_beam'
          ? this.hasPerk('pinball_wizard')
            ? 8 + mutatorBonusBounces
            : 3 + mutatorBonusBounces
          : previewMode === 'classic'
            ? GameConfig.combat.maxBounces
            : previewMode === 'scatter_pellet'
              ? 2 + mutatorBonusBounces
              : previewMode === 'seltzer_burst'
                ? 1 + mutatorBonusBounces
                : GameConfig.combat.snapPopMaxBounces;

    _combinedTargets.length = 0;
    if (this.isMultiplayerSession) {
      const remotes = this.mpController.getRemotePlayers();
      for (let i = 0; i < remotes.length; i++) {
        if (remotes[i].isAlive()) {
          _combinedTargets.push(remotes[i]);
        }
      }
    } else {
      for (let i = 0; i < this.botTargets.length; i++) {
        if (this.botTargets[i].isAlive()) {
          _combinedTargets.push(this.botTargets[i]);
        }
      }
    }
    for (let i = 0; i < this.activeBosses.length; i++) {
      if (this.activeBosses[i].isAlive()) {
        _combinedTargets.push(this.activeBosses[i]);
      }
    }
    for (let i = 0; i < this.coolerTargets.length; i++) {
      if (this.coolerTargets[i].isAlive()) {
        _combinedTargets.push(this.coolerTargets[i]);
      }
    }
    for (let i = 0; i < this.miniKegs.length; i++) {
      if (this.miniKegs[i].alive) {
        _combinedTargets.push(this.miniKegs[i].target);
      }
    }

    const cam = this.renderer.camera;
    cam.getWorldDirection(_camDir);
    _segStart.copy(cam.position).addScaledVector(_camDir, 0.4);

    const bonusWallBounces =
      previewMode === 'snap' || previewMode === 'prism_beam'
        ? this.player.weaponUpgrades.snapPopBonusBounces
        : 0;
    const sim = CorkProjectile.previewTrajectory(
      _segStart,
      _camDir,
      previewMode,
      maxWallBounces,
      this.level.colliderSet.bankWalls,
      _combinedTargets,
      _previewSteps,
      previewMode === 'railgun' ? this.botCorks : undefined,
      bonusWallBounces
    );

    const showFirstLegLine =
      previewMode === 'railgun' ||
      previewMode === 'classic' ||
      this.player.isInfraredActive ||
      aimingAtMirrorOrSign;
    if (showFirstLegLine) {
      _camRight.copy(_xAxis).applyQuaternion(cam.quaternion);
      _camUp.copy(_yAxis).applyQuaternion(cam.quaternion);
      _muzzleStart
        .copy(cam.position)
        .addScaledVector(_camRight, 0.20)
        .addScaledVector(_camUp, -0.15)
        .addScaledVector(_camDir, 0.45);
    }

    let ringIdx = 0;
    let lineIdx = 0;

    for (let s = 0; s < sim.stepCount; s++) {
      const st = _previewSteps[s];
      const isLastStep = s === sim.stepCount - 1;

      if ((s > 0 || showFirstLegLine) && lineIdx < MAX_PREVIEW_POOL) {
        const line = this.previewLines[lineIdx];
        const posAttr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
        const startPt = s === 0 ? _muzzleStart : st.segStart;
        posAttr.setXYZ(0, startPt.x, startPt.y, startPt.z);
        posAttr.setXYZ(1, st.segEnd.x, st.segEnd.y, st.segEnd.z);
        posAttr.needsUpdate = true;
        line.computeLineDistances();
        line.visible = true;
        lineIdx++;
      }

      if (st.hasHit && !isLastStep && ringIdx < MAX_PREVIEW_POOL) {
        const ring = this.previewRings[ringIdx];
        ring.position.copy(st.hitPoint).addScaledVector(st.hitNormal, 0.025);
        ring.quaternion.setFromUnitVectors(_zAxis, st.hitNormal);
        ring.visible = true;
        ringIdx++;
      }
    }

    for (let i = ringIdx; i < MAX_PREVIEW_POOL; i++) {
      this.previewRings[i].visible = false;
    }
    for (let i = lineIdx; i < MAX_PREVIEW_POOL; i++) {
      this.previewLines[i].visible = false;
    }

    // Place CS2-style glowing 3D X / bullseye marker at the final impact point
    if (sim.stepCount > 0) {
      const lastStep = _previewSteps[sim.stepCount - 1];
      if (lastStep.hasHit) {
        this.previewEndMarker.position
          .copy(lastStep.hitPoint)
          .addScaledVector(lastStep.hitNormal, 0.03);
        this.previewEndMarker.quaternion.setFromUnitVectors(_zAxis, lastStep.hitNormal);
      } else {
        this.previewEndMarker.position.copy(lastStep.segEnd);
        this.previewEndMarker.quaternion.copy(cam.quaternion);
      }
      const baseScale = previewMode === 'railgun' ? 1.15 : 0.9;
      const pulse = baseScale * (1 + Math.sin(performance.now() * 0.014) * 0.08);
      this.previewEndMarker.scale.setScalar(pulse);
      this.previewEndMarker.visible = true;
    } else {
      this.previewEndMarker.visible = false;
    }

    // Turn trajectory bright molten gold when locked onto an enemy, orb, or collateral!
    this.isGoldLockActive = sim.lockedOnTarget;
    const tint = sim.lockedOnTarget
      ? 0xffd32a
      : this.player.isChargingRailgun
        ? 0xfde68a
        : 0xffffff;
    for (let i = 0; i < MAX_PREVIEW_POOL; i++) {
      this.previewRingMats[i].color.setHex(tint);
      this.previewLineMats[i].color.setHex(tint);
    }

    if (sim.lockedOnTarget) {
      this.previewEndXMat.color.setHex(0xff3b1f);
      this.previewEndRingMat.color.setHex(0xffd32a);
      this.previewEndInnerMat.color.setHex(0xfff066);
    } else if (this.player.isChargingRailgun) {
      this.previewEndXMat.color.setHex(0xffd32a);
      this.previewEndRingMat.color.setHex(0xfde68a);
      this.previewEndInnerMat.color.setHex(0xffb703);
    } else {
      this.previewEndXMat.color.setHex(0xffffff);
      this.previewEndRingMat.color.setHex(0xe2e8f0);
      this.previewEndInnerMat.color.setHex(0xffffff);
    }

    this.updateThermalHighlights(
      previewMode === 'railgun',
      sim.hitTargetIds,
      sim.hitOrbs
    );
  }

  private updateThreatChevrons(): void {
    _threatAngles.length = 0;
    _threatIntensities.length = 0;

    const fwdX = -Math.sin(this.player.yaw);
    const fwdZ = -Math.cos(this.player.yaw);
    const rightX = Math.cos(this.player.yaw);
    const rightZ = -Math.sin(this.player.yaw);

    // 1. Incoming enemy orbs within 18m
    for (let i = 0; i < this.botCorks.length; i++) {
      const orb = this.botCorks[i];
      if (!orb || orb.isDead) continue;
      const dx = orb.mesh.position.x - this.player.position.x;
      const dz = orb.mesh.position.z - this.player.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 18 || dist < 0.2) continue;
      const angle = Math.atan2(dx * rightX + dz * rightZ, dx * fwdX + dz * fwdZ);
      _threatAngles.push(angle);
      _threatIntensities.push(1.0 - dist / 20);
    }

    // 2. Close behind-the-back Runners / Enforcers / Bosses within 8.5m
    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      if (bot.isDead) continue;
      const dx = bot.position.x - this.player.position.x;
      const dz = bot.position.z - this.player.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 8.5 || dist < 0.2) continue;
      const dotFwd = (dx * fwdX + dz * fwdZ) / dist;
      if (dotFwd < 0.35) {
        const angle = Math.atan2(dx * rightX + dz * rightZ, dx * fwdX + dz * fwdZ);
        _threatAngles.push(angle);
        _threatIntensities.push(0.9 - dist / 12);
      }
    }
    for (let i = 0; i < this.activeBosses.length; i++) {
      const boss = this.activeBosses[i];
      if (boss.isDead) continue;
      const dx = boss.position.x - this.player.position.x;
      const dz = boss.position.z - this.player.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 10.5 || dist < 0.2) continue;
      const dotFwd = (dx * fwdX + dz * fwdZ) / dist;
      if (dotFwd < 0.35) {
        const angle = Math.atan2(dx * rightX + dz * rightZ, dx * fwdX + dz * fwdZ);
        _threatAngles.push(angle);
        _threatIntensities.push(0.95 - dist / 14);
      }
    }

    this.hud.updateThreatChevrons(_threatAngles, _threatIntensities);
  }

  private projectStragglerTarget(
    cam: THREE.PerspectiveCamera,
    pos: THREE.Vector3,
    out: StragglerIndicator
  ): void {
    _stragglerWorld.set(pos.x, pos.y + 1.15, pos.z);
    const distanceMeters = cam.position.distanceTo(_stragglerWorld);
    _stragglerCam.copy(_stragglerWorld).applyMatrix4(cam.matrixWorldInverse);
    const inFront = _stragglerCam.z < -0.15;
    _stragglerNdc.copy(_stragglerWorld).project(cam);

    if (
      inFront &&
      Math.abs(_stragglerNdc.x) <= 0.80 &&
      Math.abs(_stragglerNdc.y) <= 0.76
    ) {
      out.screenX = 0.5 + _stragglerNdc.x * 0.5;
      out.screenY = Math.max(0.10, Math.min(0.88, 0.5 - _stragglerNdc.y * 0.5));
      out.angleRad = Math.PI;
      out.distanceMeters = distanceMeters;
      out.isOffscreen = false;
      return;
    }

    let dxScreen: number;
    let dyScreen: number;
    if (inFront) {
      dxScreen = _stragglerNdc.x;
      dyScreen = -_stragglerNdc.y;
    } else {
      dxScreen = Math.abs(_stragglerCam.x) > 1e-3 ? _stragglerCam.x : 0.01;
      dyScreen = 0.65;
    }
    const len = Math.hypot(dxScreen, dyScreen) || 1;
    out.screenX = 0.5 + (dxScreen / len) * 0.42;
    out.screenY = 0.5 + (dyScreen / len) * 0.39;
    out.angleRad = Math.atan2(dxScreen, -dyScreen);
    out.distanceMeters = distanceMeters;
    out.isOffscreen = true;
  }

  private updateStragglerLocator(remaining: number): void {
    if (
      this.screen !== 'playing' ||
      this.isGameOver ||
      this.wave <= 0 ||
      remaining <= 0 ||
      remaining > 3
    ) {
      this.hud.updateStragglerIndicators(_stragglerIndicators, 0);
      return;
    }

    const cam = this.renderer.camera;
    cam.updateMatrixWorld();

    let count = 0;
    for (let i = 0; i < this.bots.length && count < 3; i++) {
      const bot = this.bots[i];
      if (bot.isDead || bot.isPassive) continue;
      this.projectStragglerTarget(cam, bot.position, _stragglerIndicators[count]);
      count += 1;
    }
    for (let i = 0; i < this.activeBosses.length && count < 3; i++) {
      const boss = this.activeBosses[i];
      if (boss.isDead) continue;
      this.projectStragglerTarget(cam, boss.position, _stragglerIndicators[count]);
      count += 1;
    }

    this.hud.updateStragglerIndicators(_stragglerIndicators, count);
  }

  // ---------------------------------------------------------------------------
  // Read-only diagnostics for E2E / debugging
  // ---------------------------------------------------------------------------

  private installDebugSnapshot(): void {
    const getter = (): DoveDebugSnapshot => this.buildSnapshot();
    Object.defineProperty(window, '__DOVE_STATE__', {
      configurable: true,
      enumerable: false,
      get: getter,
    });
    Object.defineProperty(window, '__CORKED_STATE__', {
      configurable: true,
      enumerable: false,
      get: getter,
    });
  }

  private buildSnapshot(): DoveDebugSnapshot {
    const p = this.player;
    const cam = this.renderer.camera;
    const remaining =
      Math.max(0, this.waveTotalToSpawn - this.waveSpawnedCount) +
      this.bots.length +
      this.getAliveBossCount();
    return {
      active: this.input.isActive() && this.screen === 'playing',
      pointerLocked: this.input.isPointerLocked(),
      combatState: p.getCombatState(),
      mode: this.gameMode,
      screen: this.screen,
      wave: this.wave,
      waveRemaining: remaining,
      styleMultiplier: this.styleMultiplier,
      styleRank: STYLE_RANKS[this.styleMultiplier - 1],
      player: {
        x: p.position.x,
        y: p.position.y,
        z: p.position.z,
        vx: p.velocity.x,
        vy: p.velocity.y,
        vz: p.velocity.z,
        yaw: p.yaw,
        pitch: p.pitch,
        fov: cam.fov,
        baseFov: p.getBaseFov(),
        isGrounded: p.isGrounded,
        feathers: p.feathers,
        maxFeathers: this.getPlayerMaxFeathers(),
        hasCork: p.hasCork,
        isRushActive: p.isRushActive,
        rushRemaining: p.isRushActive ? Math.max(0, p.rushTimer) : 0,
        fizzPressure: p.fizzPressure,
        railgunCharge: p.railgunCharge,
        isChargingRailgun: p.isChargingRailgun,
        wingGlideRemaining: p.wingGlideRemaining,
        isGliding: p.isGliding,
        focusSlowMoRemaining: p.focusSlowMoRemaining,
        isInfraredActive: p.isInfraredActive,
        worldTimeScale: this.lastFocusTimeScale,
        focusSlowMoRatio: p.getFocusSlowMoRatio(),
        weaponSlot: p.weaponSlot,
      },
      bots: this.bots.map((b) => ({
        id: b.id,
        role: b.role,
        x: b.position.x,
        y: b.position.y,
        z: b.position.z,
        feathers: b.feathers,
        isDead: b.isDead,
        isRushing: b.isRushing,
      })),
      activeCorks: this.playerCorks.length + this.botCorks.length,
      score: this.score,
      kills: this.kills,
      bankKills: this.bankKills,
      districts: (this.level.colliderSet.districts ?? []).map((d) => d.id),
      perkDraftActive: this.perkDraftChoices.length > 0,
      activePerks: [...this.activePerks],
      weaponSlot: p.weaponSlot,
      checkpointWave: 0,
      isIntermission: this.isIntermission,
      worldId: this.currentWorldId,
      perkRanks: Object.fromEntries(this.equippedPerks.map((ep) => [ep.id, ep.rank])),
      reviveAvailable: this.isAdReviveAvailable(),
      breadcrumbs: this.metaBreadcrumbs,
      multiplayer: {
        connected: this.mpController.client.getStatus() === 'connected',
        roomCode: this.mpController.getRoom()?.code ?? null,
        mode: this.mpController.getRoom()?.config.mode ?? null,
        state: this.mpController.getRoom()?.state ?? null,
        playerCount: this.mpController.getRoom()?.players.length ?? 0,
      },
      audio: audioSynth.getDiagnostics(),
    };
  }
}
