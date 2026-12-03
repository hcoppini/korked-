import * as THREE from 'three';
import { Renderer } from '../engine/renderer/Renderer.js';
import { InputManager } from '../engine/input/InputManager.js';
import { audioSynth } from '../engine/audio/AudioSynth.js';
import { AlleyLevel, type FizzCoolerToy } from './world/AlleyLevel.js';
import { Player } from './entities/Player.js';
import { Bot, type ThermalHighlightState } from './entities/Bot.js';
import { CorkProjectile, type CorkPreviewStep } from './entities/CorkProjectile.js';
import { GoldenFeather } from './entities/GoldenFeather.js';
import { ParticleSystem } from './vfx/ParticleSystem.js';
import { WeaponViewmodel } from './combat/WeaponViewmodel.js';
import { HUD } from './ui/HUD.js';
import { GameConfig } from './config/GameConfig.js';
import {
  FIZZ_PERK_CATALOG,
  type BotRole,
  type CorkMode,
  type DamageResult,
  type DoveDebugSnapshot,
  type FizzPerkCard,
  type FizzPerkId,
  type GameMode,
  type GameScreen,
  type KillSource,
  type ProjectileTarget,
  type WardrobeFinish,
} from './types/CombatTypes.js';
import type { DistrictId } from './types/WorldTypes.js';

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

/** If real pointer lock has not engaged this long after click, fall back to unlocked play. */
const POINTER_LOCK_FALLBACK_MS = 280;
/** Simulation time-scale applied to the world (not player camera) during kill hit-stop. */
const HIT_STOP_TIME_SCALE = 0.08;
const MAX_PREVIEW_POOL = 8;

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
const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

interface GroundFizzWave {
  origin: THREE.Vector3;
  radius: number;
  maxRadius: number;
  speed: number;
  hasHitPlayer: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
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

export class GameApp {
  private readonly renderer: Renderer;
  private readonly input: InputManager;
  private readonly level: AlleyLevel;
  private readonly particles: ParticleSystem;
  private readonly viewmodel: WeaponViewmodel;
  private readonly player: Player;
  private readonly playerTarget: ProjectileTarget;
  private readonly hud: HUD;

  private readonly playerCorks: CorkProjectile[] = [];
  private readonly botCorks: CorkProjectile[] = [];
  private readonly bots: Bot[] = [];
  private readonly botTargets: ProjectileTarget[] = [];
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
  private perkDraftChoices: FizzPerkCard[] = [];
  private perkDraftTimer = 0;
  private activePerks: FizzPerkId[] = [];
  private perkBannerTimeoutId: number | null = null;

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

  private score = 0;
  private kills = 0;
  private bankKills = 0;
  private wave = 1;
  private waveTotalToSpawn = 0;
  private waveSpawnedCount = 0;
  private currentPackStartSize = 0;
  private waveIntermissionTimer = 0;

  private styleHeat = 0; // 0..100
  private styleMultiplier = 1;
  private maxStyleReached = 1;
  private isGoldLockActive = false;

  private isGameOver = false;
  private botSerial = 0;
  private hitStopTimer = 0;
  private lastFocusTimeScale = 1.0;
  private lastTime = 0;
  private dioramaAngle = 0.4;
  private fallbackTimerId: number | null = null;
  private wasActive = false;
  private lastFeathersShown = -1;

  constructor(container: HTMLElement) {
    this.renderer = new Renderer(container);
    this.input = new InputManager(container);
    this.hud = new HUD();
    this.level = new AlleyLevel(this.renderer.scene);
    this.particles = new ParticleSystem(this.renderer.scene);
    this.viewmodel = new WeaponViewmodel(this.renderer.camera);
    this.fizzWaveGeo = new THREE.RingGeometry(0.76, 1.0, 36);
    this.fizzWaveGeo.rotateX(-Math.PI / 2);

    // Wire Fizz Cooler interactive targets & cache per-cooler materials for Infrared highlights
    for (const cooler of this.level.fizzCoolers) {
      const target = cooler.getTarget((c) => this.handleCoolerExplode(c));
      this.coolerTargets.push(target);
      this.initCoolerThermalCache(target);
    }

    this.player = new Player(this.renderer.camera, this.renderer.scene, this.input, {
      viewmodel: this.viewmodel,
      callbacks: {
        onFireCork: (origin, dir, mode) => this.spawnPlayerCork(origin, dir, mode),
        onToothpickStab: (origin, dir) => this.handleToothpickStab(origin, dir),
        onRushStart: () => audioSynth.playRushStart(),
      },
      events: {
        onJump: () => audioSynth.playJump(),
        onFlap: () => {
          audioSynth.playFlap();
          _burstPos.copy(this.player.position);
          _burstPos.y -= GameConfig.player.cameraHeight * 0.6;
          this.particles.emitFeatherBurst(_burstPos, 4);
        },
        onLand: (impactSpeed) =>
          audioSynth.playLand(Math.min(1.5, impactSpeed / GameConfig.player.jumpForce)),
        onSlide: () => audioSynth.playSlide(),
        onAirDodge: () => audioSynth.playAirDodge(),
        onAwningBounce: (padId) => {
          audioSynth.playAwningBounce();
          this.level.triggerAwningBounce(padId);
          this.addStyleHeat(12);
        },
        onWingGlideStart: () => audioSynth.playFlap(),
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

    this.lastTime = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  // ---------------------------------------------------------------------------
  // Controls, Pointer Lock, Settings & Screen State Machine
  // ---------------------------------------------------------------------------

  private bindControls(container: HTMLElement): void {
    this.input.onLockChange((locked) => {
      if (locked) {
        this.clearFallbackTimer();
        this.input.setFallbackActive(false);
        audioSynth.unlock();
        if (this.screen === 'paused') {
          this.setScreen('playing');
        }
      } else {
        this.input.setFallbackActive(false);
        if (this.screen === 'playing' && !this.isGameOver) {
          this.setScreen('paused');
        }
      }
      this.syncActiveState();
    });

    // Clicking canvas while paused resumes play
    container.addEventListener('click', () => {
      if (this.screen === 'paused') {
        this.enterGame();
      }
    });

    // Ghostrunner 0.2s Instant Restart on R or LMB while dead
    this.input.onKeyAction('KeyR', () => {
      if (this.screen === 'dead') {
        this.instantRestart();
      }
    });
    this.input.onRawMouseDown((button) => {
      if (button === 0 && this.screen === 'dead') {
        this.instantRestart();
      }
    });

    // Escape toggles Pause <-> Playing (works in both pointer-locked and fallback modes) and unlocks cursor on Death screen
    this.input.onKeyAction('Escape', () => {
      if (this.screen === 'playing') {
        this.input.setFallbackActive(false);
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

    // Load persisted preferences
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

    const storedFinish = this.readStorage(WARDROBE_STORAGE_KEY) as WardrobeFinish | null;
    this.wardrobeFinish =
      storedFinish === 'oro' || storedFinish === 'verde' ? storedFinish : 'rosso';
    this.player.setWardrobeFinish(this.wardrobeFinish);
    this.level.setDioramaFinish(this.wardrobeFinish);

    // Warmup Wave 0 Skip shortcuts (G or Tab)
    this.input.onKeyAction('KeyG', () => {
      this.skipWarmupToWave1();
    });
    this.input.onKeyAction('Tab', () => {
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

    const toggleMute = () => {
      const muted = audioSynth.toggleMute();
      this.hud.setMuted(muted);
      this.writeStorage(MUTE_STORAGE_KEY, muted ? '1' : '0');
    };
    this.input.onKeyAction('KeyM', toggleMute);

    // Zero-friction Fizz Perk Draft hotkeys [1], [2], [3] (no pointer unlock)
    this.input.onKeyAction('Digit1', () => {
      if (this.screen === 'playing' && !this.isGameOver && this.perkDraftChoices.length === 3) {
        this.selectPerk(0);
      }
    });
    this.input.onKeyAction('Digit2', () => {
      if (this.screen === 'playing' && !this.isGameOver && this.perkDraftChoices.length === 3) {
        this.selectPerk(1);
      }
    });
    this.input.onKeyAction('Digit3', () => {
      if (this.screen === 'playing' && !this.isGameOver && this.perkDraftChoices.length === 3) {
        this.selectPerk(2);
      }
    });

    this.hud.bindMenuActions(
      {
        onPlaySurvival: () => this.startNewRun('survival'),
        onPlayClassic: () => this.startNewRun('classic'),
        onSkipWarmup: () => this.skipWarmupToWave1(),
        onResume: () => this.enterGame(),
        onRestart: () =>
          this.instantRestart(this.wave === 0 && this.gameMode === 'survival' ? 0 : 1),
        onQuitToTitle: () => this.quitToTitle(),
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
          this.wardrobeFinish = finish;
          this.player.setWardrobeFinish(finish);
          this.level.setDioramaFinish(finish);
          this.writeStorage(WARDROBE_STORAGE_KEY, finish);
        },
      },
      {
        fov: initialFov,
        sens: initialSens,
        volume: initialVol,
        muted: storedMute,
        finish: this.wardrobeFinish,
      }
    );
  }

  private setScreen(next: GameScreen): void {
    this.screen = next;
    this.viewmodel.setVisible(next !== 'title');
    this.hud.setScreen(next, this.input.isPointerLocked());
    if (next !== 'playing') {
      this.hud.updateInfraredVisor(false);
      this.clearThermalHighlights();
    }
  }

  private setupTitleDiorama(): void {
    this.clearArenaEntities();
    this.level.setDioramaVisible(true);
    this.level.resetToys();
    this.isGameOver = false;
    this.setScreen('title');
    this.hideRicochetPreview();

    // Ambient distant pigeons waddling in the sunlit piazza below
    const ambientPos = [
      new THREE.Vector3(-4.5, 0, -2.5),
      new THREE.Vector3(5.2, 0, 3.0),
      new THREE.Vector3(-3.0, 0, 6.0),
    ];
    const roles: BotRole[] = ['runner', 'lobber', 'runner'];
    for (let i = 0; i < ambientPos.length; i++) {
      this.createBot(ambientPos[i], roles[i], false);
    }
  }

  private startNewRun(mode: GameMode): void {
    this.gameMode = mode;
    this.player.setGameMode(mode);
    this.level.setDioramaVisible(false);
    this.instantRestart(mode === 'survival' ? 0 : 1);
  }

  private quitToTitle(): void {
    this.input.setFallbackActive(false);
    if (this.input.isPointerLocked() && typeof document.exitPointerLock === 'function') {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore
      }
    }
    this.setupTitleDiorama();
  }

  private enterGame(): void {
    audioSynth.unlock();
    this.setScreen('playing');
    this.input.requestLock();
    this.clearFallbackTimer();
    this.fallbackTimerId = window.setTimeout(() => {
      this.fallbackTimerId = null;
      if (!this.input.isPointerLocked() && this.screen === 'playing') {
        this.input.setFallbackActive(true);
        this.syncActiveState();
      }
    }, POINTER_LOCK_FALLBACK_MS);
  }

  private clearFallbackTimer(): void {
    if (this.fallbackTimerId !== null) {
      window.clearTimeout(this.fallbackTimerId);
      this.fallbackTimerId = null;
    }
  }

  private syncActiveState(): void {
    const active = this.input.isActive() && this.screen === 'playing';
    this.hud.setScreen(this.screen, this.input.isPointerLocked());
    if (!active) {
      this.hud.updateInfraredVisor(false);
      this.clearThermalHighlights();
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
    const minPlayerDist = Math.max(10.0, GameConfig.bots.minSpawnDistanceFromPlayer);
    const activeDistrict = this.getPlayerDistrict();
    this.populateHeatDistricts(activeDistrict);

    const selectPerch = (
      onlyHeatDistricts: boolean,
      minBand?: number,
      maxBand?: number
    ): SniperPerch | null => {
      let best: SniperPerch | null = null;
      let bestScore = -Infinity;
      for (let i = 0; i < this.sniperPerches.length; i++) {
        const perch = this.sniperPerches[i];
        if (onlyHeatDistricts && !_heatDistrictSet.has(perch.district)) continue;
        const pDist = Math.hypot(
          perch.pos.x - playerPos.x,
          perch.pos.z - playerPos.z
        );
        if (pDist < minPlayerDist) continue;
        if (minBand !== undefined && pDist < minBand) continue;
        if (maxBand !== undefined && pDist > maxBand) continue;

        let occupied = false;
        for (let j = 1; j < avoid.length; j++) {
          if (perch.pos.distanceToSquared(avoid[j]) < 2.6 * 2.6) {
            occupied = true;
            break;
          }
        }
        if (occupied) continue;

        const activeBonus = perch.district === activeDistrict ? 0.45 : 0.0;
        const score = perch.pos.y * 0.35 + activeBonus + Math.random() * 1.2;
        if (score > bestScore) {
          bestScore = score;
          best = perch;
        }
      }
      return best;
    };

    if (Math.random() < 0.85) {
      const heatPick =
        selectPerch(true, 12.0, 34.0) ??
        selectPerch(true);
      if (heatPick) return heatPick;
    }

    return selectPerch(false, 12.0, 34.0) ?? selectPerch(false);
  }

  private getWaveMaxConcurrent(): number {
    if (this.gameMode === 'classic') return Math.min(8, 4 + this.wave);
    const isFrenzy = this.wave > 0 && this.wave % 5 === 0;
    return Math.min(16, 6 + this.wave * 2 + (isFrenzy ? 2 : 0));
  }

  private getPackSize(): number {
    if (this.gameMode === 'classic') return 4;
    return this.wave >= 3 || (this.wave > 0 && this.wave % 5 === 0) ? 6 : 5;
  }

  private pickRoleForWave(spawnIndex: number): BotRole {
    if (this.gameMode === 'classic') {
      return 'lobber';
    }
    if (this.wave <= 1) {
      // Wave 1: 80% Runners + 20% Lobbers
      return spawnIndex % 5 === 3 ? 'lobber' : 'runner';
    }
    if (this.wave === 2) {
      return spawnIndex % 4 === 2 ? 'lobber' : 'runner';
    }
    // Wave 3+: ~60% Runners, ~20% Lobbers, ~10% Armored Enforcers, ~10% Sniper Gulls (capped at 2 alive)
    let aliveSnipers = 0;
    for (let i = 0; i < this.bots.length; i++) {
      if (!this.bots[i].isDead && this.bots[i].role === 'sniper') {
        aliveSnipers++;
      }
    }
    const roll = spawnIndex % 10;
    if (roll === 9) return 'enforcer';
    if (roll === 4 && aliveSnipers < 2) return 'sniper';
    if (roll === 2 || roll === 7) return 'lobber';
    return 'runner';
  }

  private spawnPack(packSize: number, isFrenzyBossPack: boolean = false): void {
    const remaining = this.waveTotalToSpawn - this.waveSpawnedCount;
    const freeSlots = this.getWaveMaxConcurrent() - this.bots.length;
    const count = Math.min(packSize, remaining, freeSlots);
    if (count <= 0) return;

    this.currentPackBotIds.clear();
    const avoid: THREE.Vector3[] = [this.player.position];
    for (const b of this.bots) {
      if (!b.isDead) avoid.push(b.position);
    }

    for (let i = 0; i < count; i++) {
      const isBoss = isFrenzyBossPack && i === 0;
      let role: BotRole = isBoss ? 'enforcer' : this.pickRoleForWave(this.waveSpawnedCount);
      let spawnPos: THREE.Vector3;
      let perchBounds: THREE.Box3 | undefined;

      if (role === 'sniper') {
        const perch = this.pickSniperPerch(avoid);
        if (perch) {
          spawnPos = perch.pos.clone();
          perchBounds = perch.bounds;
        } else {
          role = 'lobber';
          spawnPos = this.pickArchitecturalSpawn(avoid, true);
        }
      } else {
        spawnPos = this.pickArchitecturalSpawn(avoid, role !== 'enforcer');
      }

      const bot = this.createBot(spawnPos, role, isBoss, perchBounds);
      avoid.push(bot.position);
      this.currentPackBotIds.add(bot.id);
      this.waveSpawnedCount += 1;
    }

    this.currentPackStartSize = this.currentPackBotIds.size;
  }

  private startWave(waveNum: number, announce: boolean = true): void {
    this.wave = Math.max(0, waveNum);
    if (this.wave === 0) {
      this.startWarmupWave(announce);
      return;
    }

    this.warmupBankMarker.visible = false;
    const isFrenzy = this.gameMode === 'survival' && this.wave > 0 && this.wave % 5 === 0;
    this.waveTotalToSpawn =
      this.gameMode === 'classic'
        ? 5 + this.wave * 2
        : isFrenzy
          ? 14 + this.wave * 3
          : 8 + this.wave * 4;
    this.waveSpawnedCount = 0;
    this.currentPackBotIds.clear();
    this.currentPackStartSize = 0;
    this.waveIntermissionTimer = 0;
    this.activeAttackTokens.clear();

    this.hud.updateWaveProgress(
      this.wave,
      this.waveTotalToSpawn,
      this.waveTotalToSpawn,
      isFrenzy
    );

    if (announce) {
      this.hud.showWaveBanner(this.wave, isFrenzy);
      audioSynth.playWaveStart();
    }

    this.spawnPack(this.getPackSize(), isFrenzy);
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

    const angles = [0.44, -0.44, 0.28, -0.28, 0.58, -0.58, 0.16, -0.16];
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
      _losRay.far = 20.0;
      const hits = _losRay.intersectObjects(this.level.colliderSet.bankWalls, false);

      for (let h = 0; h < hits.length; h++) {
        const hit = hits[h];
        if (hit.object.userData?.isFloor) continue;
        if (hit.distance < 4.5 || hit.distance > 18.0 || !hit.face) continue;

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
    this.waveTotalToSpawn = 2;
    this.waveSpawnedCount = 2;
    this.currentPackBotIds.clear();
    this.currentPackStartSize = 2;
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
    if (announce) {
      this.hud.showWaveBanner(0, false);
    }
  }

  private skipWarmupToWave1(): void {
    if (this.screen !== 'playing' || this.isGameOver || this.wave !== 0) return;
    for (const b of this.bots) b.dispose();
    this.bots.length = 0;
    this.botTargets.length = 0;
    this.activeAttackTokens.clear();
    this.currentPackBotIds.clear();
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

  private pruneDeadBots(): void {
    for (let i = this.bots.length - 1; i >= 0; i--) {
      const bot = this.bots[i];
      if (bot.isDead) {
        this.activeAttackTokens.delete(bot.id);
        this.currentPackBotIds.delete(bot.id);
        bot.dispose();
        this.bots.splice(i, 1);
        this.botTargets.splice(i, 1);
      }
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

  private spawnPlayerCork(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    mode: 'snap' | 'railgun' | 'classic'
  ): void {
    if (mode === 'railgun') {
      audioSynth.playRailgunFire();
    }

    // Player.tryShoot already fans snapPopSpreadCount calls to onFireCork without extra Fizz cost.
    const snapMaxBounces =
      mode === 'snap'
        ? GameConfig.combat.snapPopMaxBounces + this.player.weaponUpgrades.snapPopBonusBounces
        : undefined;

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
        boreMult:
          mode === 'railgun' ? this.player.weaponUpgrades.railgunBoreMult : 1.0,
        onMiss: () => {
          if (this.gameMode === 'classic') {
            this.player.onCorkMissed();
          }
        },
        onHit: (isRicochet, _target, bounceCount, hitPoint, result, meta) =>
          this.handlePlayerCorkHit(
            isRicochet,
            hitPoint,
            result,
            meta?.mode,
            bounceCount,
            cork
          ),
        onTavernSignHit: (hitPoint, signId) => {
          audioSynth.playBellDong();
          this.level.triggerSignSwing(signId);
          this.particles.emitBounceSpark(hitPoint, _wallNormal.set(0, -1, 0), 3);
          this.addStyleHeat(16);
        },
        onCollateral: (_killCount, hitPoint) => {
          // 2+ Bird Collateral -> 100% Fizz Pressure + Golden Feather Drop!
          this.player.refundFizz(GameConfig.combat.signKillFizzRefund);
          this.spawnGoldenFeather(hitPoint);
          this.addStyleHeat(28);
        },
        enableMagnetism: mode !== 'snap',
        enemyOrbs: mode === 'railgun' ? this.botCorks : undefined,
        onOrbNuke:
          mode === 'railgun'
            ? (orb, hitPoint) => this.handleOrbNuke(orb, hitPoint)
            : undefined,
      }
    );
    this.playerCorks.push(cork);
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
    const orbSpeed =
      mode === 'sniper_bolt'
        ? GameConfig.combat.sniperBoltSpeed
        : GameConfig.combat.enemyOrbSpeedMin +
          Math.random() *
            (GameConfig.combat.enemyOrbSpeedMax - GameConfig.combat.enemyOrbSpeedMin);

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

  private spawnEnforcerFizzWave(origin: THREE.Vector3, isBoss: boolean): void {
    audioSynth.playCoolerBurst();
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

      if (!wave.hasHitPlayer) {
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
        const idx = list.indexOf(cork);
        if (idx !== -1) list.splice(idx, 1);
      }
    }
  }

  private spawnGoldenFeather(at: THREE.Vector3): void {
    if (this.gameMode === 'classic') return;
    const feather = new GoldenFeather(this.renderer.scene, at, () => {
      audioSynth.playGoldenFeather();
      if (this.player.feathers < GameConfig.player.maxFeathers) {
        this.player.feathers += 1;
        this.hud.updateFeathers(this.player.feathers, GameConfig.player.maxFeathers);
      } else {
        this.score += 150 * this.styleMultiplier;
        this.hud.updateScore(this.score);
        this.addStyleHeat(15);
      }
    });
    this.goldenFeathers.push(feather);
  }

  private applyRadialBlast(
    center: THREE.Vector3,
    radius: number,
    damage: number,
    source: KillSource
  ): number {
    const radiusSq = radius * radius;
    let killsFromBlast = 0;

    for (const bot of this.bots) {
      if (bot.isDead) continue;
      bot.getProjectileTarget().getTargetCenter(_botCenter);
      if (_botCenter.distanceToSquared(center) <= radiusSq) {
        const res = bot.applyDamage(damage, true);
        if (res.killed) {
          killsFromBlast += 1;
          this.registerKill(source, _botCenter, false);
        } else {
          bot.launchUpward(10.5);
          this.registerArmorBreak(_botCenter);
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

    const radius = GameConfig.combat.orbNukeRadius;
    const radiusSq = radius * radius;
    const killsFromBlast = this.applyRadialBlast(
      hitPoint,
      radius,
      GameConfig.combat.orbNukeDamage,
      'railgun'
    );

    // Chain-detonate any Fizz Coolers caught in the shrapnel burst
    for (const cooler of this.level.fizzCoolers) {
      if (!cooler.alive) continue;
      if (cooler.position.distanceToSquared(hitPoint) <= radiusSq) {
        cooler.explode();
        this.handleCoolerExplode(cooler);
      }
    }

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

  private handleCoolerExplode(cooler: FizzCoolerToy): void {
    audioSynth.playCoolerBurst();
    this.particles.emitBreadcrumbBurst(cooler.position, 22);
    this.particles.emitBounceSpark(cooler.position, _wallNormal.set(0, 1, 0), 3);

    const blastRadius =
      GameConfig.combat.coolerBlastRadius * this.player.weaponUpgrades.coolerBlastMult;
    const killsFromBlast = this.applyRadialBlast(
      cooler.position,
      blastRadius,
      GameConfig.combat.ricochetDamage,
      'cooler'
    );

    // Volatile Coolers perk enables chain-detonating nearby coolers
    if (this.player.weaponUpgrades.coolerBlastMult > 1.0) {
      const blastRadiusSq = blastRadius * blastRadius;
      for (const other of this.level.fizzCoolers) {
        if (!other.alive || other === cooler) continue;
        if (other.position.distanceToSquared(cooler.position) <= blastRadiusSq) {
          other.explode();
          this.handleCoolerExplode(other);
        }
      }
    }

    if (killsFromBlast > 0) {
      this.player.reloadInstant();
      this.hitStopTimer = GameConfig.combat.hitStopDuration * 1.4;
    }
  }

  // ---------------------------------------------------------------------------
  // Combat Resolution, Style Multiplier & Parry
  // ---------------------------------------------------------------------------

  private handlePlayerCorkHit(
    isRicochet: boolean,
    hitPoint: THREE.Vector3,
    result: DamageResult | undefined,
    mode?: string,
    bounceCount: number = 0,
    cork?: CorkProjectile
  ): void {
    if (!result) return;
    if (result.armorClanged) {
      this.hud.showHitmarker('armor_clang');
      this.particles.emitBounceSpark(hitPoint, _wallNormal.set(0, 1, 0), 1);
      return;
    }
    if (result.killed) {
      const src: KillSource =
        mode === 'enemy_orb'
          ? 'parry'
          : mode === 'railgun'
            ? 'railgun'
            : isRicochet
              ? 'ricochet'
              : 'direct';

      const isCollateral = (cork?.killCount ?? 0) >= 2;
      const isSignOrBumper = Boolean(cork && (cork.hitTavernSign || cork.hitStreetBumper));
      const isBankRefund =
        !isCollateral &&
        !isSignOrBumper &&
        (bounceCount >= 1 || (isRicochet && mode === 'railgun'));

      if (isCollateral) {
        const totalKills = cork!.killCount;
        this.registerKill(
          src,
          hitPoint,
          this.gameMode === 'classic',
          (pts) => `COLLATERAL x${totalKills} +${pts} // 100% FIZZ!`
        );
        audioSynth.playSignJackpotDing();
      } else if (isSignOrBumper) {
        this.player.refundFizz(GameConfig.combat.signKillFizzRefund);
        this.spawnGoldenFeather(hitPoint);
        this.registerKill(
          src,
          hitPoint,
          this.gameMode === 'classic',
          (pts) => `BUMPER JACKPOT +${pts} // 100% FIZZ!`
        );
        audioSynth.playSignJackpotDing();
      } else if (isBankRefund) {
        this.player.refundFizz(GameConfig.combat.bankKillFizzRefund);
        this.player.onKillFocusGain();
        this.registerKill(src, hitPoint, this.gameMode === 'classic');
        audioSynth.playBankRefundChord();
      } else {
        this.registerKill(src, hitPoint, this.gameMode === 'classic');
      }
    } else if (result.armorBroken) {
      this.registerArmorBreak(hitPoint);
      if (this.gameMode === 'classic') {
        this.player.onCorkMissed();
      }
    }
  }

  private handleToothpickStab(origin: THREE.Vector3, direction: THREE.Vector3): void {
    audioSynth.playToothpickStab();

    // 1. Toothpick Cork Parry: deflect slow incoming enemy orbs back into the flock!
    const parryRange = GameConfig.combat.parryRange;
    const parryCos = Math.cos(THREE.MathUtils.degToRad(GameConfig.combat.parryConeDeg));
    for (let i = this.botCorks.length - 1; i >= 0; i--) {
      const orb = this.botCorks[i];
      if (!orb || orb.isDead) continue;
      _toOrb.subVectors(orb.mesh.position, origin);
      const dist = _toOrb.length();
      if (dist > parryRange) continue;
      if (dist > 1e-4) _toOrb.divideScalar(dist);
      if (dist > 0.6 && direction.dot(_toOrb) < parryCos) continue;

      this.botCorks.splice(i, 1);
      orb.deflect(
        origin.clone().addScaledVector(direction, 0.75),
        direction,
        (isRicochet, _t, _b, hitPt, res) =>
          this.handlePlayerCorkHit(isRicochet, hitPt, res, 'enemy_orb')
      );
      this.playerCorks.push(orb);

      audioSynth.playParryTing();
      this.hud.showHitmarker('parry');
      this.particles.emitBounceSpark(orb.mesh.position, direction, 3);
      this.player.reloadInstant();
      this.addStyleHeat(30);
      this.hitStopTimer = GameConfig.combat.hitStopDuration * 1.3;
      return;
    }

    // 2. Check Fizz Coolers within melee reach
    const range = GameConfig.combat.toothpickRange;
    const halfCone = THREE.MathUtils.degToRad(GameConfig.combat.toothpickConeDeg);
    for (const cooler of this.level.fizzCoolers) {
      if (!cooler.alive) continue;
      _toBot.subVectors(cooler.position, origin);
      const dist = _toBot.length();
      if (dist <= range + 0.65 && (dist <= 0.5 || direction.angleTo(_toBot.divideScalar(dist)) <= halfCone)) {
        cooler.explode();
        this.handleCoolerExplode(cooler);
        return;
      }
    }

    // 3. Melee target selection (prioritizes bots mid-windup for clash priority!)
    let best: Bot | null = null;
    let bestScore = Infinity;

    for (const bot of this.bots) {
      if (bot.isDead) continue;
      bot.getProjectileTarget().getTargetCenter(_botCenter);
      _toBot.subVectors(_botCenter, origin);
      const dist = _toBot.length();
      if (dist > range + GameConfig.combat.botRadius) continue;
      if (dist > 1e-4) _toBot.divideScalar(dist);
      const angle = dist > 1e-4 ? direction.angleTo(_toBot) : 0;
      if (angle > halfCone) continue;
      if (!this.hasLineOfSight(origin, _botCenter, dist)) continue;
      const clashBonus = bot.isMidMeleeWindup() ? -2.0 : 0;
      const score = angle * 4 + dist + clashBonus;
      if (score < bestScore) {
        bestScore = score;
        best = bot;
      }
    }

    if (!best) return;
    best.getProjectileTarget().getTargetCenter(_botCenter);
    const result = best.applyDamage(GameConfig.combat.toothpickDamage, false);
    this.particles.emitBreadcrumbBurst(_botCenter, 8);
    if (result.killed) {
      this.registerKill('toothpick', _botCenter, true);
      this.spawnGoldenFeather(_botCenter);
    } else if (result.armorBroken) {
      this.player.velocity.x *= 0.25;
      this.player.velocity.z *= 0.25;
      this.registerArmorBreak(_botCenter);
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

  private registerKill(
    source: KillSource,
    at: THREE.Vector3,
    instantRepressurize: boolean,
    customNotification?: (pts: number) => string
  ): void {
    const styleGain =
      source === 'parry'
        ? 35
        : source === 'railgun' || source === 'ricochet'
          ? 26
          : source === 'toothpick'
            ? 24
            : 14;
    this.addStyleHeat(styleGain);

    const pts = KILL_SCORE[source] * this.styleMultiplier;
    const isBank = source === 'ricochet' || source === 'railgun' || source === 'parry';

    this.score += pts;
    this.kills += 1;
    if (isBank) this.bankKills += 1;

    this.hud.updateScore(this.score);
    const label = customNotification ? customNotification(pts) : KILL_TEXT[source](pts);
    this.hud.showKillNotification(label, source);
    this.hud.showHitmarker(
      source === 'parry' ? 'parry' : isBank ? 'bank_kill' : 'kill'
    );
    audioSynth.playHitmarker(false);

    this.particles.emitFeatherBurst(at, isBank ? 24 : 16);
    this.particles.emitBreadcrumbBurst(at, isBank ? 14 : 9);

    if (instantRepressurize) {
      this.player.reloadInstant();
      audioSynth.playReload();
    }
    this.player.triggerKillKick(isBank);
    this.player.onKillFocusGain();
    this.hitStopTimer = GameConfig.combat.hitStopDuration * (isBank ? 1.45 : 1);
  }

  private damagePlayer(damage: number, isRicochet: boolean, isMelee: boolean): DamageResult {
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
    this.hud.updateFeathers(this.player.feathers, GameConfig.player.maxFeathers);

    if (result.killed) {
      this.handlePlayerDeath();
    }
    return result;
  }

  private handlePlayerDeath(): void {
    this.isGameOver = true;
    // Keep pointer lock intact for Ghostrunner <0.2s [R] / [LMB] instant retry!
    this.hud.showDeathScreen(
      this.wave,
      this.score,
      this.kills,
      this.bankKills,
      this.maxStyleReached
    );
    this.setScreen('dead');
  }

  private clearArenaEntities(): void {
    for (const c of this.playerCorks) c.destroy(false);
    this.playerCorks.length = 0;
    for (const c of this.botCorks) c.destroy(false);
    this.botCorks.length = 0;
    for (const b of this.bots) b.dispose();
    this.bots.length = 0;
    this.botTargets.length = 0;
    for (const f of this.goldenFeathers) f.dispose();
    this.goldenFeathers.length = 0;
    for (const w of this.fizzWaves) {
      this.renderer.scene.remove(w.mesh);
      w.mat.dispose();
    }
    this.fizzWaves.length = 0;
    this.activeAttackTokens.clear();
    this.currentPackBotIds.clear();
    this.currentPackStartSize = 0;
    this.warmupBankMarker.visible = false;
    this.perkDraftChoices = [];
    this.perkDraftTimer = 0;
    this.hud.hidePerkDraft();
    this.clearThermalHighlights();
    this.hud.updateInfraredVisor(false);
  }

  public restartGame(): void {
    this.instantRestart(1);
  }

  private instantRestart(initialWave: number = 1): void {
    this.clearArenaEntities();
    this.level.resetToys();

    this.activePerks = [];
    this.perkDraftChoices = [];
    this.perkDraftTimer = 0;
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
    this.isGameOver = false;
    this.lastFeathersShown = -1;

    this.player.resetForRespawn(new THREE.Vector3(0, 0, 7.5));
    this.player.yaw = 0;
    this.player.pitch = 0;
    this.hud.hideDeathScreen();
    this.hud.resetStats();
    this.startWave(initialWave, true);
    this.enterGame();
  }

  private startPerkDraft(): void {
    const pool = [...FIZZ_PERK_CATALOG];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    this.perkDraftChoices = pool.slice(0, 3);
    this.perkDraftTimer = 8.0;
    this.hud.showPerkDraft(this.perkDraftChoices, 8.0);
  }

  private showPerkSelectedBanner(title: string): void {
    const bannerEl = document.getElementById('wave-banner');
    if (!bannerEl) return;
    if (this.perkBannerTimeoutId !== null) {
      window.clearTimeout(this.perkBannerTimeoutId);
    }
    bannerEl.textContent = `PERK // ${title}`;
    bannerEl.classList.remove('show');
    void bannerEl.offsetWidth;
    bannerEl.classList.add('show');
    this.perkBannerTimeoutId = window.setTimeout(() => {
      bannerEl.classList.remove('show');
      this.perkBannerTimeoutId = null;
    }, 1600);
  }

  private selectPerk(index: number): void {
    if (this.perkDraftChoices.length === 0) return;
    const card = this.perkDraftChoices[index] ?? this.perkDraftChoices[0];
    if (!card) return;

    const upgrades = this.player.weaponUpgrades;
    switch (card.id) {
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
        this.player.focusSlowMoRemaining = GameConfig.player.focusSlowMoDuration;
        break;
      case 'volatile_coolers':
        this.player.applyWeaponUpgrade({
          coolerBlastMult: upgrades.coolerBlastMult * 1.5,
        });
        break;
    }

    this.activePerks.push(card.id);
    this.perkDraftChoices = [];
    this.perkDraftTimer = 0;
    this.hud.hidePerkDraft();
    this.hud.showHitmarker('parry');
    audioSynth.playPerkSelect();
    this.showPerkSelectedBanner(card.title);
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

    const active = this.input.isActive() && this.screen === 'playing' && !this.isGameOver;
    if (active !== this.wasActive) this.syncActiveState();

    if (active) {
      this.step(rawDt);
    }

    this.particles.update(active ? rawDt * this.lastFocusTimeScale : 0);
    this.renderer.render();
    this.input.endFrame();

    requestAnimationFrame((t) => this.loop(t));
  }

  private stepTitleDiorama(dt: number): void {
    this.dioramaAngle += dt * 0.22;
    this.level.update(dt);

    // Gentle camera orbit framing the Hero Pigeon perched on North Arch looking over the fountain piazza
    const cam = this.renderer.camera;
    const radius = 8.2;
    const targetX = 0;
    const targetY = 5.4;
    const targetZ = -11.5;
    cam.position.set(
      targetX + Math.sin(this.dioramaAngle) * radius,
      targetY + 1.5 + Math.sin(this.dioramaAngle * 0.7) * 0.35,
      targetZ + Math.cos(this.dioramaAngle) * radius
    );
    cam.lookAt(0, 3.6, -5.5);

    _botPositions.length = 0;
    for (const bot of this.bots) {
      if (!bot.isDead) _botPositions.push(bot.position);
    }
    const anchor = _orbPos.set(0, 1.2, 0);
    for (const bot of this.bots) {
      bot.update(dt, anchor, this.level.colliderSet, undefined, undefined, _botPositions);
    }
  }

  private step(dt: number): void {
    const colliders = this.level.colliderSet;

    // 1. Player Movement, Wing-Glide & Focus Slow-Mo (unscaled dt keeps look & input snappy)
    this.player.update(dt, colliders);

    const focusTimeScale = this.player.getWorldTimeScale();
    this.lastFocusTimeScale = focusTimeScale;
    let timeScale = focusTimeScale;
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      timeScale = Math.min(timeScale, HIT_STOP_TIME_SCALE);
    }
    const worldDt = dt * timeScale;

    this.level.update(worldDt);

    // 2. Style Heat Decay
    if (this.styleHeat > 0) {
      this.styleHeat = Math.max(0, this.styleHeat - worldDt * 4.5);
      this.syncStyleMultiplier();
    }

    // 3. Bots (Role-coded AI + Attack Tokens + Anti-Camp Mortar)
    _botPositions.length = 0;
    for (const bot of this.bots) {
      if (!bot.isDead) _botPositions.push(bot.position);
    }
    for (const bot of this.bots) {
      bot.update(
        worldDt,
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

    // 4. Projectiles & Ground Fizz-Waves (combine bots + Fizz Coolers as shootable targets)
    _combinedTargets.length = 0;
    for (let i = 0; i < this.botTargets.length; i++) {
      _combinedTargets.push(this.botTargets[i]);
    }
    for (let i = 0; i < this.coolerTargets.length; i++) {
      if (this.coolerTargets[i].isAlive()) {
        _combinedTargets.push(this.coolerTargets[i]);
      }
    }

    this.updateCorks(this.playerCorks, worldDt, _combinedTargets);
    this.updateCorks(this.botCorks, worldDt, [this.playerTarget]);
    this.updateFizzWaves(worldDt);

    // 5. Magnetized Golden Feathers
    for (let i = this.goldenFeathers.length - 1; i >= 0; i--) {
      const f = this.goldenFeathers[i];
      f.update(dt, this.player.position);
      if (f.isDead) {
        this.goldenFeathers.splice(i, 1);
      }
    }

    // 6. Lifecycle & Wave Progression
    if (this.warmupBankMarker.visible) {
      const pulse = 1 + Math.sin(performance.now() * 0.006) * 0.07;
      this.warmupBankMarker.scale.setScalar(pulse);
    }
    this.pruneDeadBots();
    const unspawned = Math.max(0, this.waveTotalToSpawn - this.waveSpawnedCount);
    const remaining = unspawned + this.bots.length;
    this.hud.updateWaveProgress(
      this.wave,
      remaining,
      this.waveTotalToSpawn,
      this.gameMode === 'survival' && this.wave > 0 && this.wave % 5 === 0
    );

    if (this.waveSpawnedCount < this.waveTotalToSpawn) {
      const maxConcurrent = this.getWaveMaxConcurrent();
      const freeSlots = maxConcurrent - this.bots.length;
      const packDead = this.currentPackStartSize - this.currentPackBotIds.size;
      const halfPackDead =
        this.currentPackStartSize > 0 &&
        packDead >= Math.ceil(this.currentPackStartSize * 0.5);
      if (
        freeSlots > 0 &&
        (this.bots.length === 0 ||
          (halfPackDead &&
            (freeSlots >= Math.min(3, unspawned) || this.bots.length < 10)))
      ) {
        this.spawnPack(
          this.getPackSize(),
          this.gameMode === 'survival' && this.wave > 0 && this.wave % 5 === 0
        );
      }
    } else if (this.bots.length === 0) {
      if (this.wave === 0) {
        this.warmupBankMarker.visible = false;
        this.player.reloadInstant();
        this.startWave(1, true);
      } else if (this.waveIntermissionTimer <= 0) {
        this.waveIntermissionTimer = 1.8;
      } else {
        this.waveIntermissionTimer -= worldDt;
        if (this.waveIntermissionTimer <= 0) {
          // Fountain Bread-Feast full heal after every 5th Flock Frenzy wave, +1 feather otherwise
          if (this.wave > 0 && this.wave % 5 === 0) {
            this.player.feathers = GameConfig.player.maxFeathers;
          } else if (this.player.feathers < GameConfig.player.maxFeathers) {
            this.player.feathers = Math.min(
              GameConfig.player.maxFeathers,
              this.player.feathers + 1
            );
          }
          this.hud.updateFeathers(this.player.feathers, GameConfig.player.maxFeathers);
          if (this.gameMode === 'survival' && this.wave >= 2 && this.wave % 2 === 0) {
            this.startPerkDraft();
          }
          this.startWave(this.wave + 1, true);
        }
      }
    }

    if (this.perkDraftChoices.length > 0) {
      this.perkDraftTimer = Math.max(0, this.perkDraftTimer - dt);
      this.hud.updatePerkDraftTimer(this.perkDraftTimer);
      if (this.perkDraftTimer <= 0) {
        this.selectPerk(0);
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

    if (this.player.feathers !== this.lastFeathersShown) {
      this.lastFeathersShown = this.player.feathers;
      this.hud.updateFeathers(this.player.feathers, GameConfig.player.maxFeathers);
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

  private updateRicochetPreview(): void {
    const showPreview =
      this.player.hasCork &&
      (this.player.isChargingRailgun || this.gameMode === 'classic' || this.player.fizzPressure > 0);
    if (!showPreview) {
      this.hideRicochetPreview();
      this.updateThermalHighlights(false, _emptyTargetIdSet, []);
      return;
    }

    const previewMode: 'railgun' | 'classic' | 'snap' =
      this.gameMode === 'classic'
        ? 'classic'
        : this.player.isChargingRailgun
          ? 'railgun'
          : 'snap';
    const maxWallBounces =
      previewMode === 'railgun'
        ? GameConfig.combat.railgunMaxBounces
        : previewMode === 'classic'
          ? 2
          : 0;

    _combinedTargets.length = 0;
    for (let i = 0; i < this.botTargets.length; i++) {
      if (this.botTargets[i].isAlive()) {
        _combinedTargets.push(this.botTargets[i]);
      }
    }
    for (let i = 0; i < this.coolerTargets.length; i++) {
      if (this.coolerTargets[i].isAlive()) {
        _combinedTargets.push(this.coolerTargets[i]);
      }
    }

    const cam = this.renderer.camera;
    cam.getWorldDirection(_camDir);
    _segStart.copy(cam.position).addScaledVector(_camDir, 0.4);

    const bonusWallBounces =
      previewMode === 'snap' ? this.player.weaponUpgrades.snapPopBonusBounces : 0;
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
      this.player.isInfraredActive;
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

    // 2. Close behind-the-back Runners / Enforcers within 8.5m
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

    this.hud.updateThreatChevrons(_threatAngles, _threatIntensities);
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
      Math.max(0, this.waveTotalToSpawn - this.waveSpawnedCount) + this.bots.length;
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
      audio: audioSynth.getDiagnostics(),
    };
  }
}
