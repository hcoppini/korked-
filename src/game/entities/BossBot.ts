import * as THREE from 'three';
import { audioSynth } from '../../engine/audio/AudioSynth.js';
import { BotSteering } from '../ai/BotSteering.js';
import type {
  BotRole,
  CorkMode,
  DamageResult,
  HitMeta,
  ProjectileTarget,
} from '../types/CombatTypes.js';
import type { IParticleSystem } from '../types/EffectsTypes.js';
import type { ColliderSet } from '../types/WorldTypes.js';

export type BossBreedId =
  | 'jacobin'
  | 'ice_pigeon'
  | 'english_pouter'
  | 'nicobar_prism'
  | 'twin_roller'
  | 'archangel';

export interface BossProjectileSpawn {
  origin: THREE.Vector3;
  direction: THREE.Vector3;
  mode: CorkMode;
}

export interface BossShockwaveEvent {
  origin: THREE.Vector3;
  radius: number;
  isPlayerFriendly?: boolean;
}

export interface BossUpdateCallbacks {
  onSpawnProjectile: (p: BossProjectileSpawn) => void;
  onGroundWave: (ev: BossShockwaveEvent) => void;
  onMeleeHitPlayer: (damage: number) => void;
  onSummonDecoys?: (positions: THREE.Vector3[]) => void;
  onEnvironmentShift?: (
    state: 'freeze' | 'blizzard' | 'thaw',
    bossPos: THREE.Vector3
  ) => void;
}

export interface BossBotOptions {
  id?: string;
  particles?: IParticleSystem;
  twinIndex?: number;
}

interface BossConfig {
  title: string;
  subtitle: string;
  maxHp: number;
  scale: number;
  walkSpeed: number;
  preferredRangeMin: number;
  preferredRangeMax: number;
  centerOffsetY: number;
  role: BotRole;
}

interface MaterialRecord {
  material: THREE.MeshLambertMaterial | THREE.MeshBasicMaterial;
  baseColor: number;
  baseEmissive: number;
  baseEmissiveIntensity: number;
  isWeakpointMat?: boolean;
}

interface WeakpointRecord {
  mesh: THREE.Object3D;
  name: string;
  mat: THREE.MeshLambertMaterial | null;
  hitRadiusLocal: number;
  ringRadiusLocal?: number;
  baseColor: number;
  baseEmissive: number;
  baseEmissiveIntensity: number;
  pulseBaseScale: number;
}

interface HackleRecord {
  mesh: THREE.Mesh;
  mat: THREE.MeshLambertMaterial;
  baseRotX: number;
  baseRotZ: number;
  phase: number;
  baseEmissiveIntensity: number;
}

const BOSS_CONFIGS: Record<BossBreedId, BossConfig> = {
  jacobin: {
    title: 'THE JACOBIN ("IL CAPO")',
    subtitle: 'Wave 6 Mini-Boss',
    maxHp: 950,
    scale: 1.55,
    walkSpeed: 3.4,
    preferredRangeMin: 6.5,
    preferredRangeMax: 13.0,
    centerOffsetY: 1.05,
    role: 'enforcer',
  },
  ice_pigeon: {
    title: 'THE ICE PIGEON',
    subtitle: 'Wave 12 World Boss',
    maxHp: 1950,
    scale: 1.75,
    walkSpeed: 3.8,
    preferredRangeMin: 10.0,
    preferredRangeMax: 18.0,
    centerOffsetY: 1.15,
    role: 'sniper',
  },
  english_pouter: {
    title: 'THE ENGLISH POUTER',
    subtitle: 'Wave 18 Mini-Boss',
    maxHp: 900,
    scale: 1.65,
    walkSpeed: 3.1,
    preferredRangeMin: 7.0,
    preferredRangeMax: 13.0,
    centerOffsetY: 1.15,
    role: 'enforcer',
  },
  nicobar_prism: {
    title: 'THE NICOBAR',
    subtitle: 'Wave 24 World Boss',
    maxHp: 1500,
    scale: 1.8,
    walkSpeed: 3.6,
    preferredRangeMin: 12.0,
    preferredRangeMax: 20.0,
    centerOffsetY: 1.15,
    role: 'sniper',
  },
  twin_roller: {
    title: 'TWIN ROLLER ELITE',
    subtitle: 'Wave 30 Mini-Boss',
    maxHp: 650,
    scale: 1.35,
    walkSpeed: 6.4,
    preferredRangeMin: 5.5,
    preferredRangeMax: 11.5,
    centerOffsetY: 0.85,
    role: 'runner',
  },
  archangel: {
    title: 'THE ARCHANGEL',
    subtitle: 'Wave 36 Final Boss',
    maxHp: 2400,
    scale: 2.0,
    walkSpeed: 4.2,
    preferredRangeMin: 10.0,
    preferredRangeMax: 18.0,
    centerOffsetY: 1.35,
    role: 'enforcer',
  },
};

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};
const DEG_TO_RAD = Math.PI / 180;
const GRAVITY = 24.0;
const BOSS_MELEE_RANGE = 2.6;
const POUTER_INHALE_DURATION = 2.2;
const POUTER_POP_THRESHOLD = 0.55;
const POUTER_POP_WAVE_RADIUS = 11.0;
const POUTER_EXHALE_WAVE_RADIUS = 10.5;
const ROLLER_DODGE_COOLDOWN = 2.8;
const ROLLER_BACKFLIP_DURATION = 0.65;
const ARCHANGEL_WAVE_RADIUS = 16.5;
const ARCHANGEL_PARRY_BONUS = 420;
const ARCHANGEL_STAGGER_DURATION = 3.2;
const ROLLER_DASH_COOLDOWN = 3.4;
const ROLLER_DASH_DURATION = 0.55;

let _nextBossId = 1;

// Scratch objects for zero-allocation update & hit logic
const _tmpToPlayer = new THREE.Vector3();
const _tmpAimDir = new THREE.Vector3();
const _tmpRotatedDir = new THREE.Vector3();
const _tmpOrigin = new THREE.Vector3();
const _tmpYAxis = new THREE.Vector3(0, 1, 0);
const _tmpWeakpointWorld = new THREE.Vector3();
const _tmpWeakpointLocal = new THREE.Vector3();
const _tmpFacetColor = new THREE.Color();
const _tmpTriA = new THREE.Vector3();
const _tmpTriB = new THREE.Vector3();
const _tmpTriC = new THREE.Vector3();

function getBaseHitDamage(
  isRicochet: boolean,
  bounceCount: number,
  meta?: HitMeta
): number {
  const extDamage = meta?.damage;
  if (typeof extDamage === 'number' && Number.isFinite(extDamage) && extDamage > 0) {
    return extDamage;
  }

  const banked = isRicochet || bounceCount > 0;
  const mode = meta?.mode;
  if (mode === 'prism_beam') {
    return banked ? 175 : 135;
  }
  if (mode === 'railgun') {
    return banked ? 250 : 180;
  }
  if (mode === 'thrown_shiv') {
    return 110;
  }
  if (mode === 'shrapnel') {
    return 65;
  }
  if (meta?.isParried) {
    return 180;
  }
  return banked ? 150 : 100;
}

/**
 * Phase 5 rare-pigeon Boss entity supporting English Pouter, Nicobar Prism,
 * Twin Roller Elite, and The Archangel.
 */
export class BossBot implements ProjectileTarget {
  public readonly id: string;
  public readonly breed: BossBreedId;
  public readonly title: string;
  public readonly subtitle: string;
  public readonly mesh: THREE.Group;
  public readonly role: BotRole;
  public position: THREE.Vector3;
  public velocity: THREE.Vector3;
  public hp: number;
  public maxHp: number;
  public phase: 1 | 2 = 1;
  public isDead: boolean = false;
  public isStaggered: boolean = false;

  // Exposed state for HUD / tests
  public inhaleProgress: number = 0;
  public prismShieldActive: boolean = false;
  public dodgeCooldown: number = 0;
  public haloFlare: number = 0;

  private readonly scene: THREE.Scene;
  private readonly cfg: BossConfig;
  private readonly particles: IParticleSystem | undefined;
  private readonly steering: BotSteering;
  private readonly visualRoot: THREE.Group;
  private readonly instanceGeometries: THREE.BufferGeometry[] = [];
  private readonly materialRecords: MaterialRecord[] = [];
  private readonly groundY: number;

  // Breed-specific animated parts
  private chestMesh: THREE.Mesh | null = null;
  private chestMat: THREE.MeshLambertMaterial | null = null;
  private capeMesh: THREE.Mesh | null = null;
  private iceShardRingGroup: THREE.Group | null = null;
  private prismOrbitGroup: THREE.Group | null = null;
  private readonly prismOctahedra: THREE.Mesh[] = [];
  private readonly prismOctaMats: THREE.MeshLambertMaterial[] = [];
  private prismAttackFlare: number = 0;
  private prismShieldMesh: THREE.Mesh | null = null;
  private prismShieldMat: THREE.MeshBasicMaterial | null = null;
  private haloMesh: THREE.Object3D | null = null;
  private haloMat: THREE.MeshLambertMaterial | null = null;
  private readonly archangelHaloRings: THREE.Object3D[] = [];
  private swordPivotGroup: THREE.Group | null = null;
  private swordBladeMat: THREE.MeshLambertMaterial | null = null;
  private readonly leftWings: THREE.Group[] = [];
  private readonly rightWings: THREE.Group[] = [];
  private readonly ribbonStreamers: THREE.Mesh[] = [];
  private readonly jetTrails: THREE.Mesh[] = [];
  private readonly weakpoints: WeakpointRecord[] = [];
  private readonly nicobarHackles: HackleRecord[] = [];
  private iceAuraMesh: THREE.Mesh | null = null;
  private iceAuraMat: THREE.MeshBasicMaterial | null = null;
  private frostNovaTelegraphMesh: THREE.Mesh | null = null;
  private frostNovaTelegraphMat: THREE.MeshBasicMaterial | null = null;

  // Runtime combat timers
  private animTime: number = 0;
  private attackTimer: number = 1.6;
  private meleeCooldown: number = 0;
  private staggerTimer: number = 0;
  private phaseTransitionTimer: number = 0;
  private hitFlashTimer: number = 0;
  private weakpointFlashTimer: number = 0;
  private wingFlareTimer: number = 0;
  private landingSquashTimer: number = 0;
  private thermalState: 'none' | 'infrared' | 'locked' = 'none';
  private lastCallbacks: BossUpdateCallbacks | null = null;
  private pendingFriendlyWaves: number = 0;
  private readonly pendingHostileWaves: BossShockwaveEvent[] = [];
  private envFreezeSent: boolean = false;
  private envThawSent: boolean = false;
  private pendingBlizzardShift: boolean = false;
  private readonly icePillars: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshLambertMaterial;
    targetY: number;
    age: number;
  }> = [];
  private icePillarGeo: THREE.BufferGeometry | null = null;
  private iceWindupTimer: number = 0;
  private iceSwoopTimer: number = 0;
  private iceSwoopCooldown: number = 5.5;
  private iceFrostNovaCooldown: number = 5.2;
  private iceFrostNovaTelegraphTimer: number = 0;
  private iceFrostNovaDuration: number = 0.75;
  private readonly iceSwoopDir = new THREE.Vector3();

  // Breed-specific AI state
  private isInhaling: boolean = false;
  private shieldStage: number = 0;
  private nicobarVolleyCount: number = 0;
  private backflipTimer: number = 0;
  private rollerDashTimer: number = 0;
  private rollerDashCooldown: number = 2.6;
  private readonly rollerDashDir = new THREE.Vector3();
  private dodgeSign: number = 1;
  private archangelCycleIndex: number = 0;
  private orbitalPhase: 'none' | 'ascend' | 'slam' = 'none';
  private orbitalTimer: number = 0;
  private spearVolleyRemaining: number = 0;
  private spearVolleyTotal: number = 3;
  private spearShotTimer: number = 0;
  private swordAttackPhase: 'none' | 'crescent_windup' | 'crescent_swing' = 'none';
  private swordAttackTimer: number = 0;
  private swordAttackDuration: number = 0.45;
  private swordHasFiredCrescent: boolean = false;
  private minorAngelCooldown: number = 4.5;

  // Intro cutscene entrance state
  private introActive: boolean = false;
  private introElapsed: number = 0;
  private introDuration: number = 1.0;
  private readonly introStartPos = new THREE.Vector3();
  private readonly introLandingPos = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    breed: BossBreedId,
    spawnPos: THREE.Vector3,
    idOrOptions?: string | BossBotOptions,
    particles?: IParticleSystem
  ) {
    this.scene = scene;
    this.breed = breed;
    this.cfg = BOSS_CONFIGS[breed];

    const opts =
      typeof idOrOptions === 'string'
        ? { id: idOrOptions }
        : (idOrOptions ?? {});
    this.id = opts.id ?? `boss_${breed}_${_nextBossId++}`;
    this.particles = opts.particles ?? particles;
    this.dodgeSign = (opts.twinIndex ?? 0) % 2 === 0 ? 1 : -1;

    this.title = this.cfg.title;
    this.subtitle = this.cfg.subtitle;
    this.role = this.cfg.role;
    this.maxHp = this.cfg.maxHp;
    this.hp = this.cfg.maxHp;

    this.position = spawnPos.clone();
    this.groundY = Number.isFinite(spawnPos.y) ? spawnPos.y : 0;
    this.velocity = new THREE.Vector3();
    this.steering = new BotSteering();
    this.steering.resetAnchor(this.position);

    this.mesh = new THREE.Group();
    this.mesh.position.copy(this.position);
    this.mesh.userData = {
      targetId: this.id,
      bossBreed: this.breed,
    };

    this.visualRoot = new THREE.Group();
    this.visualRoot.scale.setScalar(this.cfg.scale);
    this.mesh.add(this.visualRoot);

    this.buildBreedMesh(opts.twinIndex ?? 0);
    this.scene.add(this.mesh);
  }

  public getTargetCenter(out: THREE.Vector3): THREE.Vector3 {
    out.set(
      this.position.x,
      this.position.y + this.cfg.centerOffsetY,
      this.position.z
    );
    return out;
  }

  public isAlive(): boolean {
    return !this.isDead;
  }

  public isInIntro(): boolean {
    return this.introActive;
  }

  public getBossIntroTarget(): {
    bossPos: THREE.Vector3;
    cameraPos: THREE.Vector3;
    lookAt: THREE.Vector3;
  } {
    const bossPos = this.position.clone();
    const lookAt = new THREE.Vector3(
      bossPos.x,
      bossPos.y + this.cfg.centerOffsetY + 0.15 * this.cfg.scale,
      bossPos.z
    );
    const yaw = this.visualRoot.rotation.y;
    const forwardX = Math.sin(yaw);
    const forwardZ = Math.cos(yaw);
    const dist = 9.5;
    const cameraPos = new THREE.Vector3(
      bossPos.x + forwardX * dist,
      Math.max(this.groundY + 0.6, lookAt.y - 0.75),
      bossPos.z + forwardZ * dist
    );
    return { bossPos, cameraPos, lookAt };
  }

  public startIntroEntrance(
    startPos: THREE.Vector3,
    landingPos: THREE.Vector3,
    durationSec: number
  ): void {
    this.introActive = true;
    this.introElapsed = 0;
    this.introDuration = Math.max(0.05, durationSec);
    this.introStartPos.copy(startPos);
    this.introLandingPos.copy(landingPos);
    this.position.copy(startPos);
    this.velocity.set(0, 0, 0);
    this.mesh.position.copy(startPos);

    const dx = landingPos.x - startPos.x;
    const dz = landingPos.z - startPos.z;
    if (dx * dx + dz * dz > 1e-4) {
      this.visualRoot.rotation.y = Math.atan2(dx, dz);
    }
    this.visualRoot.rotation.x = 0.25;
  }

  public updateIntroEntrance(dt: number): { landed: boolean; progress: number } {
    if (!this.introActive) {
      return { landed: true, progress: 1 };
    }

    const stepDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
    this.animTime += stepDt;
    this.introElapsed += stepDt;

    const progress = Math.min(1, this.introElapsed / this.introDuration);
    if (progress >= 1) {
      this.finishIntroImmediately();
      return { landed: true, progress: 1 };
    }

    // Smooth horizontal swoop + quadratic ease-in vertical drop
    const horizT = progress * progress * (3 - 2 * progress);
    const dropT = progress * progress;

    this.position.x = THREE.MathUtils.lerp(
      this.introStartPos.x,
      this.introLandingPos.x,
      horizT
    );
    this.position.z = THREE.MathUtils.lerp(
      this.introStartPos.z,
      this.introLandingPos.z,
      horizT
    );
    this.position.y = THREE.MathUtils.lerp(
      this.introStartPos.y,
      this.introLandingPos.y,
      dropT
    );

    const dx = this.introLandingPos.x - this.introStartPos.x;
    const dz = this.introLandingPos.z - this.introStartPos.z;
    if (dx * dx + dz * dz > 1e-4) {
      this.visualRoot.rotation.y = Math.atan2(dx, dz);
    }
    this.visualRoot.rotation.x = Math.sin(progress * Math.PI) * 0.48;

    this.mesh.position.copy(this.position);
    this.updateBreedVisualAnimations(stepDt);

    return { landed: false, progress };
  }

  public finishIntroImmediately(): void {
    const wasInIntro = this.introActive;
    this.introActive = false;
    this.introElapsed = this.introDuration;
    this.position.copy(this.introLandingPos);
    this.velocity.set(0, 0, 0);
    this.mesh.position.copy(this.introLandingPos);
    this.visualRoot.rotation.x = 0;
    this.visualRoot.rotation.z = 0;
    this.steering.resetAnchor(this.position);

    if (wasInIntro) {
      this.landingSquashTimer = 0.28;
      this.wingFlareTimer = 0.45;
      if (this.breed === 'ice_pigeon') {
        this.particles?.emitFrostBurst?.(
          this.getTargetCenter(_tmpOrigin),
          22
        );
        if (this.lastCallbacks && !this.envFreezeSent) {
          this.envFreezeSent = true;
          this.lastCallbacks.onEnvironmentShift?.('freeze', this.position.clone());
        }
      } else {
        this.particles?.emitFeatherBurst(
          this.getTargetCenter(_tmpOrigin),
          22,
          0xffd32a
        );
      }
    }
  }

  public onHit(
    isRicochet: boolean,
    hitPoint: THREE.Vector3,
    bounceCount: number,
    meta?: HitMeta
  ): DamageResult {
    if (this.isDead || this.introActive) {
      return { killed: false, armorBroken: false };
    }

    if (this.phaseTransitionTimer > 0) {
      this.particles?.emitBounceSpark(
        hitPoint,
        new THREE.Vector3(0, 1, 0),
        2
      );
      return { killed: false, armorBroken: false, armorClanged: true };
    }

    const banked = isRicochet || bounceCount > 0;

    // Twin Roller: Mid-air 360° backflip dodge on unbanked Snap-Pop shots
    if (
      this.breed === 'twin_roller' &&
      this.dodgeCooldown <= 0 &&
      !banked &&
      meta?.mode === 'snap'
    ) {
      this.triggerRollerBackflip(meta.direction);
      return { killed: false, armorBroken: false, armorClanged: true };
    }

    let damage = getBaseHitDamage(isRicochet, bounceCount, meta);
    let armorBroken = false;
    let armorClanged = false;

    // Jacobin ("Il Capo"): tall feathered mob-boss hood blocks frontal unbanked Snap shots
    if (this.breed === 'jacobin') {
      const fromAbove = hitPoint.y > this.position.y + 1.65;
      const forwardX = Math.sin(this.visualRoot.rotation.y);
      const forwardZ = Math.cos(this.visualRoot.rotation.y);
      const hx = hitPoint.x - this.position.x;
      const hz = hitPoint.z - this.position.z;
      const hLen = Math.hypot(hx, hz) || 1;
      const frontalDot = (hx / hLen) * forwardX + (hz / hLen) * forwardZ;
      const bypassesHood =
        banked ||
        fromAbove ||
        Boolean(meta?.isParried) ||
        meta?.mode === 'railgun' ||
        meta?.mode === 'thrown_shiv' ||
        meta?.mode === 'glacier_cryo';
      if (!bypassesHood && frontalDot > 0.2) {
        damage *= 0.22;
        armorClanged = true;
        const sp = audioSynth.computeSpatial(this.position);
        if (sp.gain > 0.004) {
          audioSynth.playArmorClang(sp.gain, sp.pan);
        }
      } else {
        damage *= 1.45;
        armorBroken = true;
        this.particles?.emitBounceSpark(
          hitPoint,
          new THREE.Vector3(0, 1, 0),
          2
        );
      }
    }

    // Ice Pigeon: frost mirror mantle resists direct Snap fire; shatters on bank/railgun/parry
    if (this.breed === 'ice_pigeon' && this.prismShieldActive) {
      if (banked || meta?.isParried || meta?.mode === 'railgun') {
        this.prismShieldActive = false;
        if (this.prismShieldMesh) {
          this.prismShieldMesh.visible = false;
        }
        damage = damage * 1.5 + 180;
        this.isStaggered = true;
        this.staggerTimer = 2.0;
        armorBroken = true;
        {
          const sp = audioSynth.computeSpatial(this.position);
          if (sp.gain > 0.004) {
            audioSynth.playIceShatter(sp.gain, sp.pan);
          }
        }
        this.particles?.emitBounceSpark(
          hitPoint,
          new THREE.Vector3(0, 1, 0),
          3
        );
      } else {
        damage *= 0.45;
        armorClanged = true;
        const sp = audioSynth.computeSpatial(this.position);
        if (sp.gain > 0.004) {
          audioSynth.playArmorClang(sp.gain, sp.pan);
        }
      }
    }

    // English Pouter: hitting swollen pressurized chest pops it for 2.2x + friendly blast
    if (
      this.breed === 'english_pouter' &&
      this.isInhaling &&
      this.inhaleProgress > POUTER_POP_THRESHOLD
    ) {
      damage *= 2.2;
      armorBroken = true;
      this.isInhaling = false;
      this.inhaleProgress = 0;
      this.isStaggered = true;
      this.staggerTimer = 1.6;
      this.attackTimer = this.phase === 2 ? 2.2 : 3.2;
      this.syncChestVisual();
      {
        const sp = audioSynth.computeSpatial(this.position);
        if (sp.gain > 0.004) {
          audioSynth.playFeatherBreak(sp.gain, sp.pan);
        }
      }

      if (this.lastCallbacks) {
        this.lastCallbacks.onGroundWave({
          origin: this.position.clone(),
          radius: POUTER_POP_WAVE_RADIUS,
          isPlayerFriendly: true,
        });
      } else {
        this.pendingFriendlyWaves++;
      }
      this.particles?.emitBounceSpark(
        hitPoint,
        new THREE.Vector3(0, 1, 0),
        2
      );
    }

    // Nicobar Prism: shimmering shield reduces direct hits to 0.35x, shatters on bank/parry
    if (this.breed === 'nicobar_prism' && this.prismShieldActive) {
      if (banked || meta?.isParried) {
        this.prismShieldActive = false;
        if (this.prismShieldMesh) {
          this.prismShieldMesh.visible = false;
        }
        damage = damage * 1.5 + 220;
        this.isStaggered = true;
        this.staggerTimer = 2.5;
        armorBroken = true;
        {
          const sp = audioSynth.computeSpatial(this.position);
          if (sp.gain > 0.004) {
            audioSynth.playIceShatter(sp.gain, sp.pan);
          }
        }
        this.particles?.emitBounceSpark(
          hitPoint,
          new THREE.Vector3(0, 1, 0),
          3
        );
      } else {
        damage *= 0.35;
        armorClanged = true;
        const sp = audioSynth.computeSpatial(this.position);
        if (sp.gain > 0.004) {
          audioSynth.playArmorClang(sp.gain, sp.pan);
        }
      }
    }

    // Archangel: staggered bonus & parry Halo crack
    if (this.breed === 'archangel') {
      if (this.isStaggered) {
        damage *= 1.75;
      }
      if (meta?.isParried) {
        damage += ARCHANGEL_PARRY_BONUS;
        this.isStaggered = true;
        this.staggerTimer = ARCHANGEL_STAGGER_DURATION;
        this.orbitalPhase = 'none';
        this.swordAttackPhase = 'none';
        this.spearVolleyRemaining = 0;
        this.haloFlare = 0;
        armorBroken = true;
        {
          const sp = audioSynth.computeSpatial(this.position);
          if (sp.gain > 0.004) {
            audioSynth.playFeatherBreak(sp.gain, sp.pan);
          }
        }
        this.particles?.emitBounceSpark(
          hitPoint,
          new THREE.Vector3(0, 1, 0),
          4
        );
      }
    }

    // Enforce per-hit damage cap so bosses cannot be 1-2 shot, while preserving 2.0x weakpoint crits
    const isWeakpoint = this.isHitOnWeakpoint(hitPoint, meta);
    if (isWeakpoint) {
      damage *= 2.0;
      this.weakpointFlashTimer = 0.24;
      this.particles?.emitBounceSpark(
        hitPoint,
        new THREE.Vector3(0, 1, 0),
        3
      );
    }

    const maxSingleHitDamage = Math.max(
      1,
      Math.round(this.maxHp * (isWeakpoint ? 0.24 : 0.14))
    );
    damage = Math.min(damage, maxSingleHitDamage);

    const prevHp = this.hp;
    const targetDamage = Math.max(0, Math.round(damage));
    this.hp = Math.max(0, prevHp - targetDamage);
    const damageDealt = prevHp - this.hp;

    this.hitFlashTimer = 0.12;
    this.particles?.emitFeatherBurst(
      hitPoint,
      isWeakpoint ? 18 : armorBroken ? 16 : 7,
      isWeakpoint ? 0x67e8f9 : 0xffd32a
    );

    this.evaluatePhaseAndShieldThresholds();

    if (this.hp <= 0) {
      this.isDead = true;
      this.isStaggered = false;
      this.prismShieldActive = false;
      if (this.prismShieldMesh) {
        this.prismShieldMesh.visible = false;
      }
      if (this.frostNovaTelegraphMesh) {
        this.frostNovaTelegraphMesh.visible = false;
      }
      this.particles?.emitFeatherBurst(hitPoint, 24, 0xffd32a);
      if (this.breed === 'ice_pigeon') {
        this.particles?.emitFrostBurst?.(hitPoint, 26);
        this.shatterIcePillars(true);
        this.fireThawShift();
      }
      this.scene.remove(this.mesh);
      return {
        killed: true,
        armorBroken,
        armorClanged,
        isWeakpoint,
        damageDealt,
        remainingHp: 0,
        maxHp: this.maxHp,
      };
    }

    return {
      killed: false,
      armorBroken,
      armorClanged,
      isWeakpoint,
      damageDealt,
      remainingHp: this.hp,
      maxHp: this.maxHp,
    };
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    colliders: ColliderSet | THREE.Object3D[],
    callbacks: BossUpdateCallbacks,
    hasLineOfSight: boolean = true,
    otherPositions?: readonly THREE.Vector3[]
  ): void {
    this.lastCallbacks = callbacks;
    if (this.breed === 'ice_pigeon' && !this.envFreezeSent && !this.isDead) {
      this.envFreezeSent = true;
      callbacks.onEnvironmentShift?.('freeze', this.position.clone());
    }
    if (this.pendingBlizzardShift) {
      this.pendingBlizzardShift = false;
      callbacks.onEnvironmentShift?.('blizzard', this.position.clone());
    }
    while (this.pendingHostileWaves.length > 0) {
      const ev = this.pendingHostileWaves.shift()!;
      callbacks.onGroundWave(ev);
    }
    while (this.pendingFriendlyWaves > 0) {
      this.pendingFriendlyWaves--;
      callbacks.onGroundWave({
        origin: this.position.clone(),
        radius: POUTER_POP_WAVE_RADIUS,
        isPlayerFriendly: true,
      });
    }

    if (this.isDead || this.introActive || !Number.isFinite(dt) || dt <= 0) {
      return;
    }

    const stepDt = Math.min(dt, 0.05);
    this.animTime += stepDt;
    this.updateIcePillars(stepDt);
    if (this.meleeCooldown > 0) this.meleeCooldown = Math.max(0, this.meleeCooldown - stepDt);
    if (this.dodgeCooldown > 0) this.dodgeCooldown = Math.max(0, this.dodgeCooldown - stepDt);
    if (this.rollerDashCooldown > 0) this.rollerDashCooldown = Math.max(0, this.rollerDashCooldown - stepDt);
    if (this.hitFlashTimer > 0) this.hitFlashTimer = Math.max(0, this.hitFlashTimer - stepDt);
    if (this.weakpointFlashTimer > 0) this.weakpointFlashTimer = Math.max(0, this.weakpointFlashTimer - stepDt);
    if (this.wingFlareTimer > 0) this.wingFlareTimer = Math.max(0, this.wingFlareTimer - stepDt);
    if (this.landingSquashTimer > 0) this.landingSquashTimer = Math.max(0, this.landingSquashTimer - stepDt);
    if (this.prismAttackFlare > 0) this.prismAttackFlare = Math.max(0, this.prismAttackFlare - stepDt * 1.4);
    if (this.haloFlare > 0 && this.spearVolleyRemaining <= 0 && this.swordAttackPhase === 'none') {
      this.haloFlare = Math.max(0, this.haloFlare - stepDt * 1.8);
    }

    // Face player horizontally unless mid-backflip or barrel-roll dash
    const dx = playerPos.x - this.position.x;
    const dz = playerPos.z - this.position.z;
    const horizDistSq = dx * dx + dz * dz;
    if (horizDistSq > 1e-4 && this.backflipTimer <= 0 && this.rollerDashTimer <= 0) {
      const targetYaw = Math.atan2(dx, dz);
      this.visualRoot.rotation.y = targetYaw;
    }

    // Brief phase-transition invulnerability so Phase 2 is never skipped
    if (this.phaseTransitionTimer > 0) {
      this.phaseTransitionTimer = Math.max(0, this.phaseTransitionTimer - stepDt);
      this.velocity.x = 0;
      this.velocity.z = 0;
      this.integrateVerticalGravity(stepDt);
      this.visualRoot.rotation.z = Math.sin(this.animTime * 18) * 0.08;
      if (this.phaseTransitionTimer <= 0) {
        this.visualRoot.rotation.z = 0;
      }
      this.updateBreedVisualAnimations(stepDt);
      this.mesh.position.copy(this.position);
      return;
    }

    // Stagger state: halt attacks and settle to ground
    if (this.isStaggered) {
      this.staggerTimer -= stepDt;
      this.velocity.x = 0;
      this.velocity.z = 0;
      this.integrateVerticalGravity(stepDt);
      if (this.staggerTimer <= 0) {
        this.isStaggered = false;
        this.staggerTimer = 0;
        this.visualRoot.rotation.z = 0;
        this.visualRoot.rotation.x = 0;
      } else {
        this.visualRoot.rotation.z = Math.sin(this.animTime * 14) * 0.16;
      }
      this.updateBreedVisualAnimations(stepDt);
      this.mesh.position.copy(this.position);
      return;
    }

    // Movement integration (preserving vertical physics over BotSteering)
    if (this.breed === 'twin_roller' && this.backflipTimer > 0) {
      this.updateBackflipMotion(stepDt, colliders);
    } else if (this.breed === 'twin_roller' && this.rollerDashTimer > 0) {
      this.updateRollerDashMotion(stepDt, colliders);
    } else if (this.breed === 'ice_pigeon' && this.iceSwoopTimer > 0) {
      this.updateIcePigeonSwoopMotion(stepDt, colliders, callbacks);
    } else if (this.breed === 'archangel' && this.orbitalPhase !== 'none') {
      this.updateArchangelOrbitalDive(stepDt, callbacks);
    } else {
      const savedY = this.position.y;
      const savedVy = this.velocity.y;
      const speedMult = this.phase === 2 ? 1.22 : 1.0;

      this.steering.update({
        pos: this.position,
        velocity: this.velocity,
        playerPos,
        colliders,
        dt: stepDt,
        isRushing: this.phase === 2,
        hasLineOfSight,
        otherBotPositions: otherPositions,
        walkSpeed: this.cfg.walkSpeed * speedMult,
        preferredRangeMin: this.cfg.preferredRangeMin,
        preferredRangeMax: this.cfg.preferredRangeMax,
      });

      this.position.y = savedY;
      this.velocity.y = savedVy;
      this.integrateVerticalGravity(stepDt);
    }

    // Keep high-altitude Sky Arena bosses safely on the circular platform
    if (this.groundY >= 30) {
      const rSq = this.position.x * this.position.x + this.position.z * this.position.z;
      const maxSkyR = 23.0;
      if (rSq > maxSkyR * maxSkyR) {
        const r = Math.sqrt(rSq);
        this.position.x = (this.position.x / r) * maxSkyR;
        this.position.z = (this.position.z / r) * maxSkyR;
      }
    }

    // Melee strike when close and grounded
    if (
      this.orbitalPhase === 'none' &&
      this.meleeCooldown <= 0 &&
      horizDistSq <= BOSS_MELEE_RANGE * BOSS_MELEE_RANGE &&
      Math.abs(playerPos.y - this.position.y) <= 2.4
    ) {
      this.meleeCooldown = this.phase === 2 ? 0.95 : 1.3;
      const sp = audioSynth.computeSpatial(this.position);
      if (sp.gain > 0.004) {
        audioSynth.playToothpickStab(sp.gain, sp.pan);
      }
      callbacks.onMeleeHitPlayer(1);
    }

    // Breed-specific attack logic
    this.updateBreedAttacks(stepDt, playerPos, callbacks);
    this.updateBreedVisualAnimations(stepDt);
    this.mesh.position.copy(this.position);
  }

  public applyThermalHighlight(state: 'none' | 'infrared' | 'locked'): void {
    if (this.thermalState === state) return;
    this.thermalState = state;

    for (let i = 0; i < this.materialRecords.length; i++) {
      const rec = this.materialRecords[i];
      const mat = rec.material;
      if (state === 'none') {
        mat.color.setHex(rec.baseColor);
        if (mat instanceof THREE.MeshLambertMaterial) {
          mat.emissive.setHex(rec.baseEmissive);
          mat.emissiveIntensity = rec.baseEmissiveIntensity;
        }
      } else if (state === 'infrared') {
        mat.color.setHex(0xff3b6b);
        if (mat instanceof THREE.MeshLambertMaterial) {
          mat.emissive.setHex(0xff1e56);
          mat.emissiveIntensity = 0.75;
        }
      } else {
        mat.color.setHex(0xffd32a);
        if (mat instanceof THREE.MeshLambertMaterial) {
          mat.emissive.setHex(0xff471a);
          mat.emissiveIntensity = 0.95;
        }
      }
    }
  }

  public dispose(): void {
    this.shatterIcePillars(false);
    this.icePillarGeo?.dispose();
    this.icePillarGeo = null;
    if (this.breed === 'ice_pigeon' && this.envFreezeSent && !this.envThawSent) {
      this.fireThawShift();
    }
    this.scene.remove(this.mesh);
    for (let i = 0; i < this.instanceGeometries.length; i++) {
      this.instanceGeometries[i].dispose();
    }
    this.instanceGeometries.length = 0;
    for (let i = 0; i < this.materialRecords.length; i++) {
      this.materialRecords[i].material.dispose();
    }
    this.materialRecords.length = 0;
    this.prismShieldMat?.dispose();
    this.prismShieldMat = null;
    this.iceAuraMat?.dispose();
    this.iceAuraMat = null;
    this.frostNovaTelegraphMat?.dispose();
    this.frostNovaTelegraphMat = null;
  }

  private emitHostileWave(ev: BossShockwaveEvent): void {
    if (this.lastCallbacks) {
      this.lastCallbacks.onGroundWave(ev);
    } else {
      this.pendingHostileWaves.push(ev);
    }
  }

  private fireBlizzardShift(): void {
    if (this.lastCallbacks) {
      this.lastCallbacks.onEnvironmentShift?.('blizzard', this.position.clone());
    } else {
      this.pendingBlizzardShift = true;
    }
  }

  private fireThawShift(): void {
    if (this.envThawSent) return;
    this.envThawSent = true;
    this.lastCallbacks?.onEnvironmentShift?.('thaw', this.position.clone());
  }

  private spawnIcePillars(): void {
    if (this.icePillars.length > 0) return;
    if (!this.icePillarGeo) {
      this.icePillarGeo = new THREE.CylinderGeometry(0.42, 0.72, 3.2, 6);
    }
    const pillarCount = 4;
    const radius = 4.5;
    for (let i = 0; i < pillarCount; i++) {
      const angle = (i / pillarCount) * Math.PI * 2 + Math.PI * 0.25;
      const mat = new THREE.MeshLambertMaterial({
        color: 0xbae6fd,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.9,
        flatShading: true,
      });
      const pillar = new THREE.Mesh(this.icePillarGeo, mat);
      const px = this.position.x + Math.cos(angle) * radius;
      const pz = this.position.z + Math.sin(angle) * radius;
      const targetY = this.groundY + 1.55;
      pillar.position.set(px, this.groundY - 1.6, pz);
      pillar.rotation.y = angle;
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      this.scene.add(pillar);
      this.icePillars.push({ mesh: pillar, mat, targetY, age: 0 });
    }
  }

  private updateIcePillars(stepDt: number): void {
    for (let i = 0; i < this.icePillars.length; i++) {
      const rec = this.icePillars[i];
      rec.age += stepDt;
      const riseT = Math.min(1, rec.age / 0.35);
      const smooth = 1 - Math.pow(1 - riseT, 3);
      rec.mesh.position.y = THREE.MathUtils.lerp(this.groundY - 1.6, rec.targetY, smooth);
      rec.mat.emissiveIntensity = 0.38 + 0.16 * Math.sin(this.animTime * 4.5 + i);
    }
  }

  private shatterIcePillars(emitParticles: boolean): void {
    for (let i = 0; i < this.icePillars.length; i++) {
      const rec = this.icePillars[i];
      if (emitParticles) {
        this.particles?.emitFrostBurst?.(rec.mesh.position, 14);
      }
      this.scene.remove(rec.mesh);
      rec.mat.dispose();
    }
    this.icePillars.length = 0;
  }

  private evaluatePhaseAndShieldThresholds(): void {
    if (this.breed === 'ice_pigeon') {
      if (this.shieldStage < 1 && this.hp <= this.maxHp * 0.75) {
        this.shieldStage = 1;
        this.activatePrismShield();
      }
      if (this.phase === 1 && this.hp > 0 && this.hp <= this.maxHp * 0.5) {
        this.shieldStage = Math.max(this.shieldStage, 2);
        this.phase = 2;
        this.phaseTransitionTimer = 1.6;
        this.iceWindupTimer = 0;
        this.iceSwoopTimer = 0;
        this.iceFrostNovaTelegraphTimer = 0;
        if (this.frostNovaTelegraphMesh) {
          this.frostNovaTelegraphMesh.visible = false;
        }
        this.activatePrismShield();
        this.emitHostileWave({
          origin: this.position.clone(),
          radius: 13.0,
          isPlayerFriendly: false,
        });
        this.particles?.emitFrostBurst?.(
          this.getTargetCenter(_tmpOrigin),
          28
        );
        this.fireBlizzardShift();
        this.spawnIcePillars();
      }
      return;
    }

    if (this.breed === 'nicobar_prism') {
      if (this.shieldStage < 1 && this.hp <= this.maxHp * 0.7) {
        this.shieldStage = 1;
        this.activatePrismShield();
      }
      if (this.shieldStage < 2 && this.hp <= this.maxHp * 0.35) {
        this.shieldStage = 2;
        this.activatePrismShield();
      }
      if (this.phase === 1 && this.hp > 0 && this.hp <= this.maxHp * 0.5) {
        this.phase = 2;
        this.phaseTransitionTimer = 1.6;
        const sp = audioSynth.computeSpatial(this.position);
        if (sp.gain > 0.004) {
          audioSynth.playBossTelegraph('phase2', sp.gain, sp.pan);
        }
      }
      return;
    }

    if (this.phase === 1 && this.hp > 0 && this.hp <= this.maxHp * 0.5) {
      this.phase = 2;
      this.phaseTransitionTimer = 1.6;
      const sp = audioSynth.computeSpatial(this.position);
      if (sp.gain > 0.004) {
        audioSynth.playBossTelegraph('phase2', sp.gain, sp.pan);
      }
    }
  }

  private activatePrismShield(): void {
    this.prismShieldActive = true;
    if (this.prismShieldMesh) {
      this.prismShieldMesh.visible = true;
    }
  }

  private triggerRollerBackflip(shotDir?: THREE.Vector3): void {
    this.dodgeCooldown = ROLLER_DODGE_COOLDOWN;
    this.backflipTimer = ROLLER_BACKFLIP_DURATION;
    this.velocity.y = 9.5;
    if (this.position.y <= this.groundY + 0.01) {
      this.position.y = this.groundY + 0.05;
    }

    if (shotDir && shotDir.lengthSq() > 1e-6) {
      // Lateral dash perpendicular to incoming Snap-Pop trajectory
      const perpX = -shotDir.z * this.dodgeSign;
      const perpZ = shotDir.x * this.dodgeSign;
      const len = Math.hypot(perpX, perpZ) || 1;
      this.velocity.x = (perpX / len) * 11.5;
      this.velocity.z = (perpZ / len) * 11.5;
    } else {
      this.velocity.x = this.dodgeSign * 10.5;
      this.velocity.z = 0;
    }
    this.dodgeSign *= -1;
    {
      const sp = audioSynth.computeSpatial(this.position);
      if (sp.gain > 0.004) {
        audioSynth.playBossTelegraph('dash', sp.gain, sp.pan);
      }
    }
    this.particles?.emitFeatherBurst(
      this.getTargetCenter(_tmpOrigin),
      8,
      0xe11d48
    );
  }

  private integrateVerticalGravity(stepDt: number): void {
    if (this.position.y > this.groundY || this.velocity.y > 0) {
      this.velocity.y -= GRAVITY * stepDt;
      this.position.y += this.velocity.y * stepDt;
      if (this.position.y <= this.groundY) {
        this.position.y = this.groundY;
        this.velocity.y = 0;
      }
    } else {
      this.position.y = this.groundY;
      this.velocity.y = 0;
    }
  }

  private updateBackflipMotion(
    stepDt: number,
    colliders: ColliderSet | THREE.Object3D[]
  ): void {
    this.position.x += this.velocity.x * stepDt;
    this.position.z += this.velocity.z * stepDt;
    const savedY = this.position.y;
    const savedVy = this.velocity.y;
    this.steering.resolveCollisions(this.position, this.velocity, colliders);
    this.position.y = savedY;
    this.velocity.y = savedVy;
    this.integrateVerticalGravity(stepDt);

    this.backflipTimer = Math.max(0, this.backflipTimer - stepDt);
    const progress =
      1 - this.backflipTimer / ROLLER_BACKFLIP_DURATION;
    this.visualRoot.rotation.x = -progress * Math.PI * 2;
    if (this.backflipTimer <= 0) {
      this.visualRoot.rotation.x = 0;
    }
  }

  private updateRollerDashMotion(
    stepDt: number,
    colliders: ColliderSet | THREE.Object3D[]
  ): void {
    const dashSpeed = this.phase === 2 ? 17.5 : 14.5;
    this.velocity.x = this.rollerDashDir.x * dashSpeed;
    this.velocity.z = this.rollerDashDir.z * dashSpeed;
    this.position.x += this.velocity.x * stepDt;
    this.position.z += this.velocity.z * stepDt;
    const savedY = this.position.y;
    const savedVy = this.velocity.y;
    this.steering.resolveCollisions(this.position, this.velocity, colliders);
    this.position.y = savedY;
    this.velocity.y = savedVy;
    this.integrateVerticalGravity(stepDt);

    this.rollerDashTimer = Math.max(0, this.rollerDashTimer - stepDt);
    const progress = 1 - this.rollerDashTimer / ROLLER_DASH_DURATION;
    this.visualRoot.rotation.z = this.dodgeSign * progress * Math.PI * 2;
    this.visualRoot.rotation.x = 0.22;
    if (this.rollerDashTimer <= 0) {
      this.visualRoot.rotation.z = 0;
      this.visualRoot.rotation.x = 0;
      this.dodgeSign *= -1;
    }
  }

  private updateIcePigeonSwoopMotion(
    stepDt: number,
    colliders: ColliderSet | THREE.Object3D[],
    callbacks: BossUpdateCallbacks
  ): void {
    const dashSpeed = this.phase === 2 ? 15.5 : 13.0;
    this.velocity.x = this.iceSwoopDir.x * dashSpeed;
    this.velocity.z = this.iceSwoopDir.z * dashSpeed;
    this.position.x += this.velocity.x * stepDt;
    this.position.z += this.velocity.z * stepDt;
    const savedY = this.position.y;
    const savedVy = this.velocity.y;
    this.steering.resolveCollisions(this.position, this.velocity, colliders);
    this.position.y = savedY;
    this.velocity.y = savedVy;
    this.integrateVerticalGravity(stepDt);

    this.iceSwoopTimer = Math.max(0, this.iceSwoopTimer - stepDt);
    this.visualRoot.rotation.x = 0.28;
    if (this.iceSwoopTimer <= 0 || (this.position.y <= this.groundY + 0.01 && this.velocity.y <= 0)) {
      this.iceSwoopTimer = 0;
      this.visualRoot.rotation.x = 0;
      this.particles?.emitFrostBurst?.(this.position, 18);
      if (this.phase === 2) {
        callbacks.onGroundWave({
          origin: this.position.clone(),
          radius: 9.0,
          isPlayerFriendly: false,
        });
      }
    }
  }

  private updateArchangelOrbitalDive(
    stepDt: number,
    callbacks: BossUpdateCallbacks
  ): void {
    if (this.orbitalPhase === 'ascend') {
      this.orbitalTimer -= stepDt;
      this.haloFlare = 1.0;
      const targetHoverY = this.groundY + 3.6;
      this.position.y += (targetHoverY - this.position.y) * Math.min(1, stepDt * 6.5);
      this.velocity.set(0, 0, 0);
      if (this.orbitalTimer <= 0) {
        this.orbitalPhase = 'slam';
        this.velocity.y = -24.0;
      }
      return;
    }

    // Heaven's Judgment Plunge slam down
    this.velocity.y -= GRAVITY * 1.6 * stepDt;
    this.position.y += this.velocity.y * stepDt;
    if (this.position.y <= this.groundY) {
      this.position.y = this.groundY;
      this.velocity.y = 0;
      this.orbitalPhase = 'none';
      this.landingSquashTimer = 0.32;
      this.wingFlareTimer = 0.45;
      callbacks.onGroundWave({
        origin: this.position.clone(),
        radius: ARCHANGEL_WAVE_RADIUS,
        isPlayerFriendly: false,
      });
      this.particles?.emitFeatherBurst(
        this.getTargetCenter(_tmpOrigin),
        32,
        0xffd32a
      );
      this.particles?.emitBounceSpark(
        this.position,
        new THREE.Vector3(0, 1, 0),
        4
      );
    }
  }

  private updateBreedAttacks(
    stepDt: number,
    playerPos: THREE.Vector3,
    callbacks: BossUpdateCallbacks
  ): void {
    if (this.breed === 'jacobin') {
      this.attackTimer -= stepDt;
      if (this.attackTimer <= 0.35 && this.wingFlareTimer <= 0) {
        this.wingFlareTimer = 0.35;
        const sp = audioSynth.computeSpatial(this.position);
        if (sp.gain > 0.004) {
          audioSynth.playPigeonCoo(0.72, sp.gain * 0.75, sp.pan);
        }
      }
      if (this.attackTimer <= 0) {
        this.attackTimer = this.phase === 2 ? 1.5 : 2.3;
        this.wingFlareTimer = 0.42;
        this.emitSpreadVolley(
          playerPos,
          callbacks,
          'enemy_orb',
          this.phase === 2 ? [-18, -6, 6, 18] : [-14, 0, 14]
        );
      }
      return;
    }

    if (this.breed === 'ice_pigeon') {
      if (this.iceSwoopTimer > 0) return;

      // Periodic Frost-Nova ring telegraph
      if (this.iceFrostNovaTelegraphTimer > 0) {
        this.iceFrostNovaTelegraphTimer = Math.max(
          0,
          this.iceFrostNovaTelegraphTimer - stepDt
        );
        this.haloFlare = 1.0;
        this.wingFlareTimer = Math.max(this.wingFlareTimer, 0.25);
        if (this.iceFrostNovaTelegraphTimer <= 0) {
          if (this.frostNovaTelegraphMesh) {
            this.frostNovaTelegraphMesh.visible = false;
          }
          const novaRadius = this.phase === 2 ? 12.5 : 9.5;
          callbacks.onGroundWave({
            origin: this.position.clone(),
            radius: novaRadius,
            isPlayerFriendly: false,
          });
          this.particles?.emitFrostBurst?.(
            this.getTargetCenter(_tmpOrigin),
            20
          );
          this.iceFrostNovaCooldown = this.phase === 2 ? 4.6 : 6.4;
        }
        return;
      }

      if (this.iceWindupTimer > 0) {
        this.iceWindupTimer = Math.max(0, this.iceWindupTimer - stepDt);
        this.haloFlare = 1.0;
        this.wingFlareTimer = Math.max(this.wingFlareTimer, 0.25);
        if (this.iceWindupTimer <= 0) {
          this.nicobarVolleyCount++;
          const angles =
            this.phase === 2 ? [-28, -14, 0, 14, 28] : [-18, 0, 18];
          this.emitSpreadVolley(playerPos, callbacks, 'boss_ice_shard', angles);
          this.particles?.emitFrostBurst?.(
            this.getTargetCenter(_tmpOrigin),
            14
          );
        }
        return;
      }

      this.iceFrostNovaCooldown = Math.max(
        0,
        this.iceFrostNovaCooldown - stepDt
      );
      if (this.iceFrostNovaCooldown <= 0) {
        this.iceFrostNovaDuration = this.phase === 2 ? 0.65 : 0.8;
        this.iceFrostNovaTelegraphTimer = this.iceFrostNovaDuration;
        if (this.frostNovaTelegraphMesh) {
          this.frostNovaTelegraphMesh.visible = true;
          this.frostNovaTelegraphMesh.scale.setScalar(1.0);
        }
        const sp = audioSynth.computeSpatial(this.position);
        if (sp.gain > 0.004) {
          audioSynth.playBossTelegraph('frost', sp.gain, sp.pan);
        }
        this.particles?.emitFrostBurst?.(
          this.getTargetCenter(_tmpOrigin),
          10
        );
        return;
      }

      this.iceSwoopCooldown = Math.max(0, this.iceSwoopCooldown - stepDt);
      if (this.iceSwoopCooldown <= 0) {
        const dx = playerPos.x - this.position.x;
        const dz = playerPos.z - this.position.z;
        const distSq = dx * dx + dz * dz;
        if (distSq > 16 && distSq < 400) {
          const dist = Math.sqrt(distSq);
          this.iceSwoopDir.set(dx / dist, 0, dz / dist);
          this.iceSwoopTimer = 0.7;
          this.iceSwoopCooldown = this.phase === 2 ? 4.4 : 6.2;
          this.velocity.y = 7.2;
          this.position.y = Math.max(this.position.y, this.groundY + 0.06);
          const sp = audioSynth.computeSpatial(this.position);
          if (sp.gain > 0.004) {
            audioSynth.playBossTelegraph('dash', sp.gain, sp.pan);
          }
          this.particles?.emitFrostBurst?.(this.position, 12);
          return;
        }
      }

      this.attackTimer -= stepDt;
      if (this.attackTimer <= 0) {
        this.attackTimer = this.phase === 2 ? 1.65 : 2.35;
        this.iceWindupTimer = this.phase === 2 ? 0.38 : 0.55;
        const sp = audioSynth.computeSpatial(this.position);
        if (sp.gain > 0.004) {
          audioSynth.playBossTelegraph('frost', sp.gain * 0.85, sp.pan);
        }
      }
      return;
    }

    if (this.breed === 'english_pouter') {
      if (this.isInhaling) {
        const inhaleRate = this.phase === 2 ? 1.25 : 1.0;
        this.inhaleProgress = Math.min(
          1,
          this.inhaleProgress + (stepDt * inhaleRate) / POUTER_INHALE_DURATION
        );
        this.wingFlareTimer = Math.max(this.wingFlareTimer, 0.2);
        if (this.inhaleProgress >= 1) {
          this.isInhaling = false;
          this.inhaleProgress = 0;
          this.landingSquashTimer = 0.25;
          this.attackTimer = this.phase === 2 ? 2.1 : 3.0;
          this.emitSpreadVolley(
            playerPos,
            callbacks,
            'enemy_orb',
            [-24, -12, 0, 12, 24]
          );
          callbacks.onGroundWave({
            origin: this.position.clone(),
            radius: POUTER_EXHALE_WAVE_RADIUS,
            isPlayerFriendly: false,
          });
        }
      } else {
        this.attackTimer -= stepDt;
        if (this.attackTimer <= 0) {
          this.isInhaling = true;
          this.inhaleProgress = 0;
          const sp = audioSynth.computeSpatial(this.position);
          if (sp.gain > 0.004) {
            audioSynth.playBossTelegraph('inhale', sp.gain, sp.pan);
          }
        }
      }
      return;
    }

    if (this.breed === 'nicobar_prism') {
      this.attackTimer -= stepDt;
      if (this.attackTimer <= 0.4 && this.wingFlareTimer <= 0) {
        this.wingFlareTimer = 0.4;
        this.prismAttackFlare = Math.max(this.prismAttackFlare, 0.75);
        const sp = audioSynth.computeSpatial(this.position);
        if (sp.gain > 0.004) {
          audioSynth.playBossTelegraph('prism', sp.gain, sp.pan);
        }
      }
      if (this.attackTimer <= 0) {
        this.attackTimer = this.phase === 2 ? 1.8 : 2.45;
        this.nicobarVolleyCount++;
        this.prismAttackFlare = 1.0;
        this.wingFlareTimer = 0.52;
        const isEven = this.nicobarVolleyCount % 2 === 0;
        const fanAngles =
          this.phase === 2
            ? isEven
              ? [-30, -18, -6, 6, 18, 30]
              : [-24, -12, 0, 12, 24]
            : isEven
              ? [-20, -7, 7, 20]
              : [-15, 0, 15];
        this.emitSpreadVolley(
          playerPos,
          callbacks,
          'boss_prism_bolt',
          fanAngles
        );
        this.particles?.emitBounceSpark(
          this.getTargetCenter(_tmpOrigin),
          new THREE.Vector3(0, 1, 0),
          2
        );
      }
      return;
    }

    if (this.breed === 'twin_roller') {
      if (this.backflipTimer > 0 || this.rollerDashTimer > 0) return;

      if (this.rollerDashCooldown <= 0) {
        const dx = playerPos.x - this.position.x;
        const dz = playerPos.z - this.position.z;
        const dist = Math.hypot(dx, dz) || 1;
        // Diagonal lateral barrel-roll dash
        const perpX = (-dz / dist) * this.dodgeSign;
        const perpZ = (dx / dist) * this.dodgeSign;
        this.rollerDashDir
          .set(perpX * 0.85 + (dx / dist) * 0.35, 0, perpZ * 0.85 + (dz / dist) * 0.35)
          .normalize();
        this.rollerDashTimer = ROLLER_DASH_DURATION;
        this.rollerDashCooldown = this.phase === 2 ? 2.5 : ROLLER_DASH_COOLDOWN;
        this.velocity.y = 5.5;
        this.position.y = Math.max(this.position.y, this.groundY + 0.05);
        const sp = audioSynth.computeSpatial(this.position);
        if (sp.gain > 0.004) {
          audioSynth.playBossTelegraph('dash', sp.gain, sp.pan);
        }
        this.particles?.emitFeatherBurst(
          this.getTargetCenter(_tmpOrigin),
          8,
          0xfbbf24
        );
        return;
      }

      this.attackTimer -= stepDt;
      if (this.attackTimer <= 0) {
        this.attackTimer = this.phase === 2 ? 1.35 : 2.0;
        this.wingFlareTimer = 0.32;
        this.emitSpreadVolley(playerPos, callbacks, 'enemy_orb', [-7, 7]);
      }
      return;
    }

    // THE ARCHANGEL: Golden Sword Attacks + Halo Chakrams + Spear Volley + Minor Angels
    if (this.swordAttackPhase === 'crescent_windup') {
      this.haloFlare = 1.0;
      this.wingFlareTimer = Math.max(this.wingFlareTimer, 0.25);
      this.swordAttackTimer += stepDt;
      if (this.swordAttackTimer >= this.swordAttackDuration) {
        this.swordAttackPhase = 'crescent_swing';
        this.swordAttackTimer = 0;
        this.swordAttackDuration = 0.34;
        this.swordHasFiredCrescent = false;
      }
      return;
    }

    if (this.swordAttackPhase === 'crescent_swing') {
      this.haloFlare = 1.0;
      this.swordAttackTimer += stepDt;
      if (!this.swordHasFiredCrescent && this.swordAttackTimer >= 0.08) {
        this.swordHasFiredCrescent = true;
        const crescentAngles =
          this.phase === 2
            ? [-36, -24, -12, 0, 12, 24, 36]
            : [-28, -14, 0, 14, 28];
        this.emitSpreadVolley(
          playerPos,
          callbacks,
          'boss_divine_lance',
          crescentAngles
        );
        this.particles?.emitFeatherBurst(
          this.getTargetCenter(_tmpOrigin),
          18,
          0xffd32a
        );
      }
      if (this.swordAttackTimer >= this.swordAttackDuration) {
        this.swordAttackPhase = 'none';
        this.swordAttackTimer = 0;
      }
      return;
    }

    if (this.spearVolleyRemaining > 0) {
      this.haloFlare = 1.0;
      this.spearShotTimer -= stepDt;
      if (this.spearShotTimer <= 0) {
        this.spearShotTimer = this.phase === 2 ? 0.14 : 0.19;
        const shotIdx = this.spearVolleyTotal - this.spearVolleyRemaining;
        const halfSpan = this.phase === 2 ? 22 : 14;
        const t =
          this.spearVolleyTotal > 1
            ? (shotIdx / (this.spearVolleyTotal - 1)) * 2 - 1
            : 0;
        const sweepDeg = t * halfSpan;
        this.spearVolleyRemaining--;
        this.emitSpreadVolley(playerPos, callbacks, 'boss_divine_lance', [
          sweepDeg,
        ]);
      }
      return;
    }

    if (this.orbitalPhase !== 'none') {
      return;
    }

    // Periodic Minor Angel Summon during Phase 1 & Phase 2
    if (callbacks.onSummonDecoys) {
      this.minorAngelCooldown -= stepDt;
      if (this.minorAngelCooldown <= 0) {
        this.minorAngelCooldown = this.phase === 2 ? 8.5 : 11.5;
        this.wingFlareTimer = 0.65;
        this.haloFlare = 1.0;
        const count = this.phase === 2 ? 3 : 2;
        const summonPositions: THREE.Vector3[] = [];
        for (let i = 0; i < count; i++) {
          const ang = this.animTime + (i / count) * Math.PI * 2;
          let sx = this.position.x + Math.cos(ang) * 5.2;
          let sz = this.position.z + Math.sin(ang) * 5.2;
          if (this.groundY >= 30) {
            const r = Math.hypot(sx, sz);
            if (r > 21.5) {
              sx = (sx / r) * 21.5;
              sz = (sz / r) * 21.5;
            }
          }
          summonPositions.push(new THREE.Vector3(sx, this.groundY, sz));
        }
        callbacks.onSummonDecoys(summonPositions);
        {
          const sp = audioSynth.computeSpatial(this.position);
          if (sp.gain > 0.004) {
            audioSynth.playPigeonCoo(0.82, sp.gain * 0.8, sp.pan);
          }
        }
        this.particles?.emitFeatherBurst(
          this.getTargetCenter(_tmpOrigin),
          20,
          0xffd32a
        );
      }
    }

    this.attackTimer -= stepDt;
    if (this.attackTimer <= 0) {
      const cycle = this.archangelCycleIndex;
      this.archangelCycleIndex = (this.archangelCycleIndex + 1) % 4;
      this.attackTimer = this.phase === 2 ? 1.45 : 2.25;

      if (cycle === 0) {
        // Signature Sword Attack 1: Golden Crescent Slash
        this.swordAttackPhase = 'crescent_windup';
        this.swordAttackTimer = 0;
        this.swordAttackDuration = this.phase === 2 ? 0.36 : 0.48;
        this.swordHasFiredCrescent = false;
        this.haloFlare = 1.0;
        this.wingFlareTimer = 0.6;
        const sp = audioSynth.computeSpatial(this.position);
        if (sp.gain > 0.004) {
          audioSynth.playBossTelegraph('divine', sp.gain, sp.pan);
        }
      } else if (cycle === 1) {
        // Spinning Golden Halo Chakrams
        this.wingFlareTimer = 0.45;
        const sp = audioSynth.computeSpatial(this.position);
        if (sp.gain > 0.004) {
          audioSynth.playBossTelegraph('prism', sp.gain, sp.pan);
        }
        const angles = this.phase === 2 ? [-26, 0, 26] : [-18, 18];
        this.emitSpreadVolley(playerPos, callbacks, 'boss_chakram', angles);
      } else if (cycle === 2) {
        // Signature Sword Attack 2: Heaven's Judgment Plunge
        this.orbitalPhase = 'ascend';
        this.orbitalTimer = 0.85;
        this.haloFlare = 1.0;
        this.wingFlareTimer = 0.9;
        const sp = audioSynth.computeSpatial(this.position);
        if (sp.gain > 0.004) {
          audioSynth.playFlap(sp.gain, sp.pan);
          audioSynth.playBossTelegraph('divine', sp.gain * 0.85, sp.pan);
        }
      } else {
        // Sweeping Golden Divine Lance Volley (parry window!)
        this.spearVolleyTotal = this.phase === 2 ? 5 : 3;
        this.spearVolleyRemaining = this.spearVolleyTotal;
        this.spearShotTimer = 0;
        this.haloFlare = 1.0;
        this.wingFlareTimer = 0.5;
        const sp = audioSynth.computeSpatial(this.position);
        if (sp.gain > 0.004) {
          audioSynth.playBossTelegraph('divine', sp.gain * 0.9, sp.pan);
        }
      }
    }
  }

  private emitSpreadVolley(
    playerPos: THREE.Vector3,
    callbacks: BossUpdateCallbacks,
    mode: CorkMode,
    anglesDeg: readonly number[]
  ): void {
    this.getTargetCenter(_tmpOrigin);
    _tmpToPlayer.set(
      playerPos.x - _tmpOrigin.x,
      playerPos.y + 0.9 - _tmpOrigin.y,
      playerPos.z - _tmpOrigin.z
    );
    if (_tmpToPlayer.lengthSq() > 1e-6) {
      _tmpAimDir.copy(_tmpToPlayer).normalize();
    } else {
      _tmpAimDir.set(0, 0, 1);
    }

    const spawnOriginBase = _tmpOrigin.clone().addScaledVector(_tmpAimDir, 0.9);
    for (let i = 0; i < anglesDeg.length; i++) {
      _tmpRotatedDir
        .copy(_tmpAimDir)
        .applyAxisAngle(_tmpYAxis, anglesDeg[i] * DEG_TO_RAD)
        .normalize();
      callbacks.onSpawnProjectile({
        origin: spawnOriginBase.clone(),
        direction: _tmpRotatedDir.clone(),
        mode,
      });
    }
  }

  private syncChestVisual(): void {
    if (!this.chestMesh || !this.chestMat) return;
    const scale = 1.0 + 1.28 * this.inhaleProgress;
    this.chestMesh.scale.set(
      scale * (1 + 0.06 * Math.sin(this.animTime * 9)),
      scale * (1 - 0.04 * Math.sin(this.animTime * 9)),
      scale
    );
    if (this.thermalState === 'none') {
      const iridHex = this.inhaleProgress > 0.45 ? 0xf59e0b : 0x2dd4bf;
      this.chestMat.emissive.setHex(iridHex);
      this.chestMat.emissiveIntensity = 0.18 + this.inhaleProgress * 1.35;
    }
  }

  private updateBreedVisualAnimations(stepDt: number): void {
    const speedSq =
      this.velocity.x * this.velocity.x + this.velocity.z * this.velocity.z;
    const isMoving = speedSq > 0.6;
    const isRage = this.phase === 2 && !this.isStaggered;
    const isFlaring = this.wingFlareTimer > 0;

    // Dedicated swagger / stomp / aerial hover bob / Phase-2 rage posture
    if (!this.introActive) {
      let bodyBobY = 0;
      let rageLeanX = isRage ? 0.14 : 0;
      let swaggerRollZ = 0;

      if (this.landingSquashTimer > 0) {
        const squashT = this.landingSquashTimer / 0.28;
        bodyBobY -= Math.sin(squashT * Math.PI) * 0.16;
      }

      if (this.breed === 'archangel') {
        bodyBobY += 0.18 + Math.sin(this.animTime * 3.1) * 0.11;
      } else if (this.breed === 'english_pouter') {
        if (isMoving) {
          const stompPhase = this.animTime * (isRage ? 9.5 : 7.0);
          bodyBobY += Math.abs(Math.sin(stompPhase)) * 0.14;
          swaggerRollZ = Math.sin(stompPhase) * 0.11;
        } else {
          bodyBobY += Math.sin(this.animTime * 2.8) * 0.03;
        }
      } else if (this.breed === 'jacobin') {
        const swagRate = isMoving ? 7.2 : 3.2;
        bodyBobY += Math.abs(Math.sin(this.animTime * swagRate)) * (isMoving ? 0.09 : 0.03);
        swaggerRollZ = Math.sin(this.animTime * swagRate * 0.5) * (isMoving ? 0.12 : 0.04);
      } else if (this.breed === 'nicobar_prism') {
        bodyBobY += Math.sin(this.animTime * 3.8) * 0.05;
      }

      this.visualRoot.position.y = bodyBobY;

      if (
        !this.isStaggered &&
        this.phaseTransitionTimer <= 0 &&
        this.backflipTimer <= 0 &&
        this.rollerDashTimer <= 0 &&
        this.iceSwoopTimer <= 0
      ) {
        this.visualRoot.rotation.x = rageLeanX;
        this.visualRoot.rotation.z = swaggerRollZ;
      }
    } else {
      this.visualRoot.position.y = 0;
    }

    const flapSpeed = this.introActive
      ? 16
      : this.orbitalPhase !== 'none'
        ? 14
        : isMoving
          ? (this.breed === 'jacobin' ? 7.5 : 9.2)
          : this.breed === 'archangel'
            ? 4.2
            : 3.5;
    const flapAmp =
      this.introActive || this.orbitalPhase !== 'none'
        ? 0.58
        : isFlaring
          ? 0.44
          : isRage
            ? 0.34
            : 0.25;
    const flareLift = isFlaring ? 0.42 : 0;

    for (let i = 0; i < this.leftWings.length; i++) {
      const staggerDroop = this.isStaggered ? -0.45 : 0;
      const phaseOffset = this.breed === 'archangel' ? i * -0.85 : i * 0.22;
      const cadence =
        this.breed === 'jacobin'
          ? Math.sin(this.animTime * flapSpeed + 0.35)
          : Math.sin(this.animTime * flapSpeed + phaseOffset);
      const flapAngle = cadence * flapAmp;
      const spreadOffset = i * 0.2;
      this.leftWings[i].rotation.z =
        0.25 + spreadOffset + flapAngle + flareLift + staggerDroop;
      this.leftWings[i].rotation.y = isFlaring ? -0.35 : isRage ? -0.15 : 0;
    }
    for (let i = 0; i < this.rightWings.length; i++) {
      const staggerDroop = this.isStaggered ? 0.45 : 0;
      const phaseOffset = this.breed === 'archangel' ? i * -0.85 : i * 0.22;
      const cadence =
        this.breed === 'jacobin'
          ? Math.sin(this.animTime * flapSpeed - 0.15)
          : Math.sin(this.animTime * flapSpeed + phaseOffset);
      const flapAngle = cadence * flapAmp;
      const spreadOffset = -i * 0.2;
      this.rightWings[i].rotation.z =
        -0.25 + spreadOffset - flapAngle - flareLift + staggerDroop;
      this.rightWings[i].rotation.y = isFlaring ? 0.35 : isRage ? 0.15 : 0;
    }

    if (this.capeMesh) {
      const capeFlutter = isMoving ? 0.42 : 0.16;
      this.capeMesh.rotation.x =
        0.24 + (isMoving ? 0.22 : 0) + Math.sin(this.animTime * 8.5) * capeFlutter * 0.35;
      this.capeMesh.rotation.z = Math.sin(this.animTime * 5.2) * 0.08;
    }

    if (this.iceShardRingGroup) {
      const shardSpin = this.phase === 2 ? 4.8 : 1.8;
      this.iceShardRingGroup.rotation.y += stepDt * (shardSpin + this.haloFlare * 3.5);
      this.iceShardRingGroup.rotation.z = Math.sin(this.animTime * 2.6) * 0.16;
      const ringScale =
        1.0 +
        (this.iceWindupTimer > 0 || this.iceFrostNovaTelegraphTimer > 0 ? 0.24 : 0) +
        (this.phase === 2 ? 0.12 : 0);
      this.iceShardRingGroup.scale.setScalar(ringScale);
    }

    if (this.iceAuraMesh && this.iceAuraMat) {
      this.iceAuraMesh.rotation.y -= stepDt * (this.phase === 2 ? 2.4 : 1.2);
      const auraPulse = 1.0 + Math.sin(this.animTime * 4.2) * 0.08 + (this.phase === 2 ? 0.14 : 0);
      this.iceAuraMesh.scale.setScalar(auraPulse);
      this.iceAuraMat.opacity =
        (this.phase === 2 ? 0.34 : 0.22) + 0.08 * Math.sin(this.animTime * 5.0);
    }

    if (this.frostNovaTelegraphMesh && this.frostNovaTelegraphMat) {
      if (this.iceFrostNovaTelegraphTimer > 0) {
        const dur = Math.max(0.05, this.iceFrostNovaDuration);
        const progress = 1 - this.iceFrostNovaTelegraphTimer / dur;
        const targetRadius = this.phase === 2 ? 12.5 : 9.5;
        const curRadius = THREE.MathUtils.lerp(1.4, targetRadius, progress);
        this.frostNovaTelegraphMesh.visible = true;
        this.frostNovaTelegraphMesh.scale.setScalar(curRadius);
        this.frostNovaTelegraphMesh.rotation.z += stepDt * 3.5;
        this.frostNovaTelegraphMat.opacity = 0.35 + 0.55 * progress;
      } else {
        this.frostNovaTelegraphMesh.visible = false;
      }
    }

    if (this.nicobarHackles.length > 0) {
      const flare = Math.max(
        this.prismAttackFlare,
        this.wingFlareTimer > 0 ? 0.6 : 0,
        this.phase === 2 ? 0.25 : 0
      );
      const flutterFreq = isMoving ? 9.5 : 4.4;
      for (let i = 0; i < this.nicobarHackles.length; i++) {
        const h = this.nicobarHackles[i];
        const wave = Math.sin(this.animTime * flutterFreq + h.phase);
        const shimmer = 0.5 + 0.5 * Math.sin(this.animTime * 5.2 + h.phase * 1.3);
        h.mesh.rotation.x = h.baseRotX + wave * 0.08 - flare * 0.14;
        h.mesh.rotation.z = h.baseRotZ + Math.cos(this.animTime * flutterFreq * 0.7 + h.phase) * 0.06;
        if (this.thermalState === 'none' && this.hitFlashTimer <= 0) {
          h.mat.emissiveIntensity =
            h.baseEmissiveIntensity + shimmer * 0.34 + flare * 0.72;
        }
      }
    }

    if (this.prismOrbitGroup) {
      const flare = Math.max(this.prismAttackFlare, this.prismShieldActive ? 0.85 : 0);
      this.prismOrbitGroup.rotation.y += stepDt * (2.2 + flare * 4.5);
      const orbitScale = 1.0 + flare * 0.28;
      this.prismOrbitGroup.scale.setScalar(orbitScale);
      for (let i = 0; i < this.prismOctahedra.length; i++) {
        const oct = this.prismOctahedra[i];
        oct.rotation.x += stepDt * (2.5 + flare * 4.0);
        oct.rotation.y += stepDt * (3.1 + flare * 4.0);
        oct.scale.setScalar(1.0 + flare * 0.35);
      }
      if (this.thermalState === 'none') {
        for (let i = 0; i < this.prismOctaMats.length; i++) {
          this.prismOctaMats[i].emissiveIntensity = 0.55 + flare * 1.15;
        }
      }
    }

    if (this.breed === 'english_pouter') {
      this.syncChestVisual();
    }

    if (this.prismShieldMesh && this.prismShieldMat) {
      this.prismShieldMesh.visible = this.prismShieldActive;
      if (this.prismShieldActive) {
        this.prismShieldMesh.rotation.y += stepDt * 1.6;
        this.prismShieldMesh.rotation.x += stepDt * 0.7;
        this.prismShieldMat.opacity =
          0.26 + 0.12 * Math.sin(this.animTime * 6.0);
      }
    }

    for (let i = 0; i < this.ribbonStreamers.length; i++) {
      const ribbon = this.ribbonStreamers[i];
      const sign = i % 2 === 0 ? 1 : -1;
      ribbon.rotation.x =
        0.25 + Math.sin(this.animTime * 11 + i) * 0.35;
      ribbon.rotation.z =
        sign * (0.15 + Math.cos(this.animTime * 9 + i) * 0.22);
    }

    for (let i = 0; i < this.jetTrails.length; i++) {
      const trail = this.jetTrails[i];
      const dashing = this.rollerDashTimer > 0 || this.backflipTimer > 0;
      const pulse = 0.85 + Math.sin(this.animTime * 24 + i) * 0.22;
      trail.scale.set(
        dashing ? 1.35 : 0.9,
        dashing ? 1.85 * pulse : 1.0 * pulse,
        dashing ? 1.35 : 0.9
      );
    }

    if (this.haloMesh && this.haloMat) {
      const ringSpeed = (this.phase === 2 ? 2.8 : 1.5) + this.haloFlare * 5.0;
      this.haloMesh.rotation.z += stepDt * ringSpeed;
      for (let i = 0; i < this.archangelHaloRings.length; i++) {
        const subRing = this.archangelHaloRings[i];
        subRing.rotation.z -= stepDt * ringSpeed * (1.3 + i * 0.4);
        subRing.rotation.x = (i % 2 === 0 ? 0.35 : -0.35) + Math.sin(this.animTime * 2.2 + i) * 0.14;
      }

      if (this.isStaggered) {
        this.haloMesh.rotation.x = Math.PI / 2 + 0.42;
        this.haloMesh.position.y = 1.4;
        if (this.thermalState === 'none') {
          this.haloMat.color.setHex(0x78350f);
          this.haloMat.emissiveIntensity = 0.1;
        }
      } else {
        this.haloMesh.rotation.x = Math.PI / 2;
        this.haloMesh.position.y =
          1.56 + Math.sin(this.animTime * 3.5) * 0.05;
        const flareScale = 1.0 + this.haloFlare * 0.35;
        this.haloMesh.scale.setScalar(flareScale);
        if (this.thermalState === 'none') {
          this.haloMat.color.setHex(
            this.haloFlare > 0.2 ? 0xfef08a : 0xffd32a
          );
          this.haloMat.emissiveIntensity = 0.75 + this.haloFlare * 1.4;
        }
      }
    }

    // Archangel Golden Greatsword articulation (idle / intro / crescent slash / plunge)
    if (this.swordPivotGroup) {
      if (this.isStaggered) {
        this.swordPivotGroup.rotation.set(0.95, 0.2, -0.3);
      } else if (this.introActive) {
        // Raised heroically during Sky Ascension entrance
        this.swordPivotGroup.rotation.set(-0.95, -0.25, -0.35);
      } else if (this.orbitalPhase === 'ascend') {
        // Heaven's Judgment Plunge windup: raise greatsword high overhead
        this.swordPivotGroup.rotation.set(-1.45, 0, -0.15);
      } else if (this.orbitalPhase === 'slam') {
        // Heaven's Judgment Plunge slam: thrust straight downward
        this.swordPivotGroup.rotation.set(1.38, 0, 0.1);
      } else if (this.swordAttackPhase === 'crescent_windup') {
        const p = Math.min(1, this.swordAttackTimer / Math.max(0.05, this.swordAttackDuration));
        const ease = p * p * (3 - 2 * p);
        this.swordPivotGroup.rotation.set(
          THREE.MathUtils.lerp(0.15, -0.75, ease),
          THREE.MathUtils.lerp(0.15, -1.35, ease),
          THREE.MathUtils.lerp(-0.22, -0.85, ease)
        );
      } else if (this.swordAttackPhase === 'crescent_swing') {
        const p = Math.min(1, this.swordAttackTimer / Math.max(0.05, this.swordAttackDuration));
        const swingEase = 1 - Math.pow(1 - p, 3);
        this.swordPivotGroup.rotation.set(
          THREE.MathUtils.lerp(-0.75, 0.42, swingEase),
          THREE.MathUtils.lerp(-1.35, 1.48, swingEase),
          THREE.MathUtils.lerp(-0.85, 1.05, swingEase)
        );
      } else {
        // Majestic hover guard pose
        this.swordPivotGroup.rotation.set(
          0.18 + Math.sin(this.animTime * 3.1) * 0.08,
          0.14,
          -0.25 + Math.cos(this.animTime * 2.4) * 0.06
        );
      }

      if (this.swordBladeMat && this.thermalState === 'none') {
        const swordGlow =
          this.swordAttackPhase !== 'none' || this.orbitalPhase !== 'none'
            ? 1.55
            : this.phase === 2
              ? 0.95
              : 0.65;
        this.swordBladeMat.emissiveIntensity = swordGlow;
      }
    }

    // Subtle white hit flash or icy windup / phase-transition telegraph glow
    if (this.thermalState === 'none' && this.hitFlashTimer > 0) {
      const ratio = this.hitFlashTimer / 0.12;
      for (let i = 0; i < this.materialRecords.length; i++) {
        const mat = this.materialRecords[i].material;
        if (mat instanceof THREE.MeshLambertMaterial) {
          mat.emissive.setHex(0xffffff);
          mat.emissiveIntensity = ratio * 0.65;
        }
      }
    } else if (
      this.thermalState === 'none' &&
      (this.phaseTransitionTimer > 0 ||
        (this.breed === 'ice_pigeon' &&
          (this.iceWindupTimer > 0 || this.iceFrostNovaTelegraphTimer > 0)) ||
        (this.breed === 'archangel' &&
          (this.swordAttackPhase === 'crescent_windup' || this.orbitalPhase === 'ascend')))
    ) {
      const pulse = 0.65 + 0.35 * Math.sin(this.animTime * 16);
      const glowHex = this.breed === 'ice_pigeon' ? 0x7dd3fc : 0xffd32a;
      for (let i = 0; i < this.materialRecords.length; i++) {
        const mat = this.materialRecords[i].material;
        if (mat instanceof THREE.MeshLambertMaterial) {
          mat.emissive.setHex(glowHex);
          mat.emissiveIntensity = pulse;
        }
      }
    } else if (this.thermalState === 'none' && this.hitFlashTimer <= 0) {
      for (let i = 0; i < this.materialRecords.length; i++) {
        const rec = this.materialRecords[i];
        if (
          rec.material === this.chestMat ||
          rec.material === this.haloMat ||
          rec.material === this.swordBladeMat ||
          rec.isWeakpointMat
        ) {
          continue;
        }
        if (rec.material instanceof THREE.MeshLambertMaterial) {
          rec.material.emissive.setHex(rec.baseEmissive);
          rec.material.emissiveIntensity = rec.baseEmissiveIntensity;
        }
      }
    }

    // Weakpoint pulsing & bright weakpoint hit flash
    if (this.weakpoints.length > 0) {
      const wpFlashRatio = this.weakpointFlashTimer > 0 ? this.weakpointFlashTimer / 0.24 : 0;
      const wpPulse = 0.5 + 0.5 * Math.sin(this.animTime * 5.6);
      for (let i = 0; i < this.weakpoints.length; i++) {
        const wp = this.weakpoints[i];
        if (wp.ringRadiusLocal === undefined) {
          const s = wp.pulseBaseScale * (1 + wpPulse * 0.09 + wpFlashRatio * 0.36);
          wp.mesh.scale.setScalar(s);
        }
        if (wp.mat && this.thermalState === 'none') {
          if (wpFlashRatio > 0) {
            wp.mat.color.setHex(0xffffff);
            wp.mat.emissive.setHex(0xffffff);
            wp.mat.emissiveIntensity = 1.4 + wpFlashRatio * 1.6;
          } else if (!(this.isStaggered && wp.name === 'cracked_halo')) {
            wp.mat.color.setHex(wp.baseColor);
            wp.mat.emissive.setHex(wp.baseEmissive);
            wp.mat.emissiveIntensity = wp.baseEmissiveIntensity + wpPulse * 0.55;
          }
        }
      }
    }
  }

  private isHitOnWeakpoint(hitPoint: THREE.Vector3, meta?: HitMeta): boolean {
    if (meta?.isWeakpoint) {
      return true;
    }
    if (this.weakpoints.length === 0) {
      return false;
    }
    this.mesh.updateMatrixWorld(true);
    for (let i = 0; i < this.weakpoints.length; i++) {
      const wp = this.weakpoints[i];
      if (wp.ringRadiusLocal !== undefined) {
        _tmpWeakpointLocal.copy(hitPoint);
        wp.mesh.worldToLocal(_tmpWeakpointLocal);
        const radial = Math.hypot(_tmpWeakpointLocal.x, _tmpWeakpointLocal.y);
        const tubeDist =
          Math.hypot(radial - wp.ringRadiusLocal, _tmpWeakpointLocal.z) *
          this.cfg.scale;
        if (tubeDist <= wp.hitRadiusLocal * this.cfg.scale) {
          return true;
        }
      } else {
        wp.mesh.getWorldPosition(_tmpWeakpointWorld);
        const thresh = wp.hitRadiusLocal * this.cfg.scale;
        if (hitPoint.distanceToSquared(_tmpWeakpointWorld) <= thresh * thresh) {
          return true;
        }
      }
    }
    return false;
  }

  private registerWeakpoint(
    mesh: THREE.Object3D,
    name: string,
    mat: THREE.MeshLambertMaterial | null,
    hitRadiusLocal: number,
    ringRadiusLocal?: number
  ): void {
    mesh.userData.isWeakpoint = true;
    mesh.userData.weakpointName = name;
    if (mat) {
      for (let i = 0; i < this.materialRecords.length; i++) {
        if (this.materialRecords[i].material === mat) {
          this.materialRecords[i].isWeakpointMat = true;
          break;
        }
      }
    }
    const baseRec = mat
      ? this.materialRecords.find((r) => r.material === mat)
      : undefined;
    this.weakpoints.push({
      mesh,
      name,
      mat,
      hitRadiusLocal,
      ringRadiusLocal,
      baseColor: baseRec?.baseColor ?? 0xffffff,
      baseEmissive: baseRec?.baseEmissive ?? 0xffffff,
      baseEmissiveIntensity: baseRec?.baseEmissiveIntensity ?? 0.9,
      pulseBaseScale: mesh.scale.x || 1.0,
    });
  }

  private trackGeometry<T extends THREE.BufferGeometry>(geo: T): T {
    this.instanceGeometries.push(geo);
    return geo;
  }

  private createFacetedMat(
    color: number,
    emissive: number = 0x000000,
    emissiveIntensity: number = 0.22,
    options?: {
      transparent?: boolean;
      opacity?: number;
      vertexColors?: boolean;
      side?: THREE.Side;
    }
  ): THREE.MeshLambertMaterial {
    const material = new THREE.MeshLambertMaterial({
      color,
      emissive,
      emissiveIntensity,
      transparent: options?.transparent ?? false,
      opacity: options?.opacity ?? 1.0,
      flatShading: true,
      vertexColors: options?.vertexColors ?? false,
      side: options?.side ?? THREE.FrontSide,
    });
    this.materialRecords.push({
      material,
      baseColor: color,
      baseEmissive: emissive,
      baseEmissiveIntensity: emissiveIntensity,
    });
    return material;
  }

  private colorizeFacetedGeometry(
    srcGeo: THREE.BufferGeometry,
    palette: readonly number[],
    seedOffset: number = 0
  ): THREE.BufferGeometry {
    const geo = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo;
    if (srcGeo.index) {
      srcGeo.dispose();
    }
    geo.computeVertexNormals();
    const pos = geo.getAttribute('position');
    const triCount = Math.floor(pos.count / 3);
    const colors = new Float32Array(pos.count * 3);
    for (let t = 0; t < triCount; t++) {
      const i0 = t * 3;
      _tmpTriA.fromBufferAttribute(pos, i0);
      _tmpTriB.fromBufferAttribute(pos, i0 + 1);
      _tmpTriC.fromBufferAttribute(pos, i0 + 2);
      const cx = (_tmpTriA.x + _tmpTriB.x + _tmpTriC.x) / 3;
      const cy = (_tmpTriA.y + _tmpTriB.y + _tmpTriC.y) / 3;
      const cz = (_tmpTriA.z + _tmpTriB.z + _tmpTriC.z) / 3;
      const hash = Math.abs(
        Math.floor(
          Math.sin(cx * 19.3 + cy * 31.7 + cz * 47.1 + t * 1.13 + seedOffset) *
            43758.5453
        )
      );
      const hex = palette[hash % palette.length];
      _tmpFacetColor.setHex(hex);
      for (let v = 0; v < 3; v++) {
        const base = (i0 + v) * 3;
        colors[base] = _tmpFacetColor.r;
        colors[base + 1] = _tmpFacetColor.g;
        colors[base + 2] = _tmpFacetColor.b;
      }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return this.trackGeometry(geo);
  }

  private addArmoredTalonPair(
    tarsusMat: THREE.Material,
    clawMat: THREE.Material,
    thighMat: THREE.Material,
    legX: number = 0.12,
    legHeight: number = 0.4
  ): void {
    const thighGeo = this.trackGeometry(new THREE.ConeGeometry(0.068, 0.16, 6));
    const tarsusGeo = this.trackGeometry(
      new THREE.CylinderGeometry(0.036, 0.03, legHeight, 6)
    );
    const jointGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.044, 0));
    const toeGeo = this.trackGeometry(new THREE.CylinderGeometry(0.016, 0.012, 0.14, 5));
    toeGeo.rotateX(Math.PI / 2);
    const clawGeo = this.trackGeometry(new THREE.ConeGeometry(0.016, 0.07, 4));
    clawGeo.rotateX(Math.PI * 0.62);

    const toeAngles = [-0.48, 0, 0.48];
    for (const side of [-1, 1] as const) {
      const footGroup = new THREE.Group();
      footGroup.position.set(side * legX, 0, 0.02);

      const thigh = this.addBodyPart(
        footGroup,
        thighGeo,
        thighMat,
        0,
        legHeight + 0.04,
        0,
        true
      );
      thigh.rotation.x = Math.PI;

      this.addBodyPart(
        footGroup,
        tarsusGeo,
        tarsusMat,
        0,
        legHeight * 0.52,
        0
      );
      this.addBodyPart(footGroup, jointGeo, tarsusMat, 0, 0.045, 0.01, true);

      // 3 front splayed toes + claws
      for (let t = 0; t < toeAngles.length; t++) {
        const ang = toeAngles[t] + side * 0.08;
        const toePivot = new THREE.Group();
        toePivot.position.set(0, 0.024, 0.01);
        toePivot.rotation.y = ang;
        this.addBodyPart(toePivot, toeGeo, tarsusMat, 0, 0, 0.07, true);
        this.addBodyPart(toePivot, clawGeo, clawMat, 0, -0.012, 0.155, true);
        footGroup.add(toePivot);
      }

      // 1 rear hallux spur toe + claw
      const rearPivot = new THREE.Group();
      rearPivot.position.set(0, 0.028, -0.01);
      rearPivot.rotation.y = Math.PI;
      this.addBodyPart(rearPivot, toeGeo, tarsusMat, 0, 0, 0.055, true);
      this.addBodyPart(rearPivot, clawGeo, clawMat, 0, -0.012, 0.13, true);
      footGroup.add(rearPivot);

      this.visualRoot.add(footGroup);
    }
  }

  private addBodyPart(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    noRaycast: boolean = false
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (noRaycast) {
      mesh.raycast = NOOP_RAYCAST;
    }
    parent.add(mesh);
    return mesh;
  }

  private buildBreedMesh(twinIndex: number): void {
    const beakMat = this.createFacetedMat(0xf59e0b, 0x92400e, 0.28);
    const eyeMat = this.createFacetedMat(0xffb703, 0xf59e0b, 1.3);
    const legMat = this.createFacetedMat(0xbe123c, 0x4c0519, 0.22);

    const beakGeo = this.trackGeometry(new THREE.ConeGeometry(0.056, 0.18, 4));
    beakGeo.rotateX(Math.PI / 2);
    const eyeGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.036, 0));

    if (this.breed === 'jacobin') {
      const capoPalette = [0x111827, 0x1e293b, 0x0f172a, 0x334155];
      const capoMosaicMat = this.createFacetedMat(0xffffff, 0x0f172a, 0.22, {
        vertexColors: true,
      });
      const capoMat = this.createFacetedMat(0x1e293b, 0x0f172a, 0.24);
      const hoodMat = this.createFacetedMat(0xf8fafc, 0x94a3b8, 0.2);
      const hoodTipMat = this.createFacetedMat(0x334155, 0x1e293b, 0.22);
      const crimsonCapeMat = this.createFacetedMat(0x991b1b, 0x450a0a, 0.34);
      const crimsonTrimMat = this.createFacetedMat(0xdc2626, 0x7f1d1d, 0.38);
      const goldChainMat = this.createFacetedMat(0xfacc15, 0xca8a04, 0.52);
      const coreGlowMat = this.createFacetedMat(0xfbbf24, 0xf59e0b, 1.25);

      this.addArmoredTalonPair(legMat, goldChainMat, capoMat, 0.11, 0.42);

      // Bold faceted octahedral/angular tuxedo torso
      const rawTorso = new THREE.IcosahedronGeometry(0.31, 0);
      rawTorso.scale(1.02, 1.08, 1.24);
      const torsoGeo = this.colorizeFacetedGeometry(rawTorso, capoPalette, 2.1);
      this.addBodyPart(this.visualRoot, torsoGeo, capoMosaicMat, 0, 0.64, 0);

      // Crisp ivory tuxedo breastplate + glowing gold/crimson capo tie-diamond core
      const shirtGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.21, 0));
      shirtGeo.scale(0.84, 1.12, 0.58);
      this.addBodyPart(this.visualRoot, shirtGeo, hoodMat, 0, 0.68, 0.21);

      const coreGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.088, 0));
      coreGeo.scale(0.68, 1.38, 0.55);
      this.addBodyPart(this.visualRoot, coreGeo, coreGlowMat, 0, 0.68, 0.32, true);

      // Sculpted angular shoulder lapels / mantle plates
      const shoulderGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.145, 0));
      shoulderGeo.scale(1.25, 0.6, 1.1);
      for (const side of [-1, 1] as const) {
        const lapel = this.addBodyPart(
          this.visualRoot,
          shoulderGeo,
          capoMat,
          side * 0.24,
          0.83,
          0.06,
          true
        );
        lapel.rotation.z = -side * 0.28;
        lapel.rotation.y = side * 0.2;
      }

      // Gold-trimmed flared crimson cape draped behind shoulders
      const capeGeo = this.trackGeometry(
        new THREE.CylinderGeometry(0.26, 0.42, 0.76, 4, 1)
      );
      capeGeo.rotateY(Math.PI / 4);
      capeGeo.scale(1.24, 1.0, 0.12);
      capeGeo.translate(0, -0.36, 0);
      this.capeMesh = this.addBodyPart(
        this.visualRoot,
        capeGeo,
        crimsonCapeMat,
        0,
        0.86,
        -0.22,
        true
      );
      this.capeMesh.rotation.x = 0.26;

      const capeGoldHemGeo = this.trackGeometry(new THREE.BoxGeometry(0.76, 0.07, 0.085));
      const capeTrim = this.addBodyPart(
        this.capeMesh,
        capeGoldHemGeo,
        goldChainMat,
        0,
        -0.71,
        0,
        true
      );
      capeTrim.castShadow = false;

      const capeSideTrimGeo = this.trackGeometry(new THREE.BoxGeometry(0.055, 0.74, 0.08));
      for (const side of [-1, 1] as const) {
        const sideRail = this.addBodyPart(
          this.capeMesh,
          capeSideTrimGeo,
          goldChainMat,
          side * 0.3,
          -0.36,
          0,
          true
        );
        sideRail.rotation.z = side * 0.16;
        sideRail.castShadow = false;
      }

      const claspGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.062, 0));
      this.addBodyPart(this.visualRoot, claspGeo, goldChainMat, -0.22, 0.85, 0.1, true);
      this.addBodyPart(this.visualRoot, claspGeo, goldChainMat, 0.22, 0.85, 0.1, true);

      // Gold Capo chain V-drape across chest
      const chainGeo = this.trackGeometry(new THREE.TorusGeometry(0.21, 0.022, 4, 8));
      const chainMesh = this.addBodyPart(this.visualRoot, chainGeo, goldChainMat, 0, 0.72, 0.15);
      chainMesh.rotation.x = Math.PI * 0.36;

      // Dramatic layered crimson-and-ivory flared fan-ruff collar
      const outerRuffGeo = this.trackGeometry(
        new THREE.CylinderGeometry(0.4, 0.23, 0.4, 8, 1, true)
      );
      this.addBodyPart(this.visualRoot, outerRuffGeo, hoodMat, 0, 0.96, 0.04);

      const innerRuffGeo = this.trackGeometry(
        new THREE.CylinderGeometry(0.36, 0.2, 0.36, 8, 1, true)
      );
      this.addBodyPart(this.visualRoot, innerRuffGeo, crimsonCapeMat, 0, 0.95, 0.05, true);

      const finGeo = this.trackGeometry(new THREE.ConeGeometry(0.072, 0.38, 4));
      finGeo.scale(0.55, 1.0, 1.38);
      for (let i = 0; i < 12; i++) {
        const angle = (i / 12) * Math.PI * 2;
        if (Math.cos(angle) > 0.68) continue; // Keep front sightline open around beak
        const finMat = i % 3 === 0 ? crimsonTrimMat : i % 2 === 0 ? hoodMat : hoodTipMat;
        const fin = this.addBodyPart(
          this.visualRoot,
          finGeo,
          finMat,
          Math.sin(angle) * 0.35,
          1.08,
          0.02 + Math.cos(angle) * 0.25,
          true
        );
        fin.rotation.z = -Math.sin(angle) * 0.72;
        fin.rotation.x = Math.cos(angle) * 0.52;
      }

      // Faceted head, sharp beak & glowing amber visor eyes
      const headGeo = this.trackGeometry(new THREE.IcosahedronGeometry(0.15, 0));
      headGeo.scale(0.96, 0.96, 1.15);
      this.addBodyPart(this.visualRoot, headGeo, capoMat, 0, 0.99, 0.16);
      this.addBodyPart(this.visualRoot, beakGeo, beakMat, 0, 0.965, 0.32);

      // Glowing amber visor eyes + angled brow plates
      const visorBarGeo = this.trackGeometry(new THREE.BoxGeometry(0.088, 0.028, 0.05));
      for (const side of [-1, 1] as const) {
        const visor = this.addBodyPart(
          this.visualRoot,
          visorBarGeo,
          eyeMat,
          side * 0.068,
          1.015,
          0.275,
          true
        );
        visor.rotation.z = side * 0.22;
        visor.rotation.y = -side * 0.24;
        this.addBodyPart(this.visualRoot, eyeGeo, eyeMat, side * 0.072, 1.01, 0.28, true);
      }

      // Brass monocle
      const monocleGeo = this.trackGeometry(new THREE.TorusGeometry(0.046, 0.01, 4, 8));
      this.addBodyPart(this.visualRoot, monocleGeo, goldChainMat, 0.078, 1.01, 0.3, true);

      // Sleek tilted mob-boss brimmed hat/crown with gold hatband
      const hatGroup = new THREE.Group();
      hatGroup.position.set(0, 1.15, 0.15);
      hatGroup.rotation.set(-0.12, 0.08, -0.18);
      const brimGeo = this.trackGeometry(new THREE.CylinderGeometry(0.28, 0.3, 0.026, 8));
      this.addBodyPart(hatGroup, brimGeo, capoMat, 0, 0, 0, true);
      const hatCrownGeo = this.trackGeometry(new THREE.CylinderGeometry(0.13, 0.175, 0.16, 6));
      this.addBodyPart(hatGroup, hatCrownGeo, capoMat, 0, 0.09, 0, true);
      const bandGeo = this.trackGeometry(new THREE.CylinderGeometry(0.174, 0.182, 0.042, 6));
      this.addBodyPart(hatGroup, bandGeo, goldChainMat, 0, 0.036, 0, true);
      const hatFeatherGeo = this.trackGeometry(new THREE.ConeGeometry(0.035, 0.2, 4));
      hatFeatherGeo.scale(0.5, 1.0, 1.3);
      const hatFeather = this.addBodyPart(hatGroup, hatFeatherGeo, crimsonTrimMat, -0.15, 0.13, 0.02, true);
      hatFeather.rotation.z = 0.45;
      hatFeather.rotation.x = -0.25;
      this.visualRoot.add(hatGroup);

      // Angular tail fan
      const tailBladeGeo = this.trackGeometry(new THREE.ConeGeometry(0.058, 0.52, 4));
      tailBladeGeo.scale(1.25, 1.0, 0.3);
      for (let i = 0; i < 5; i++) {
        const fan = (i - 2) * 0.22;
        const tail = this.addBodyPart(
          this.visualRoot,
          tailBladeGeo,
          i % 2 === 0 ? capoMat : crimsonCapeMat,
          Math.sin(fan) * 0.2,
          0.54 + Math.cos(fan) * 0.06,
          -0.4,
          true
        );
        tail.rotation.x = -Math.PI * 0.65;
        tail.rotation.z = -fan * 0.78;
      }

      this.buildStandardWingPair(capoMat, crimsonTrimMat, 0.64, goldChainMat);
      return;
    }

    if (this.breed === 'ice_pigeon') {
      this.buildIcePigeonMesh();
      return;
    }

    if (this.breed === 'english_pouter') {
      const coatPalette = [0x1e293b, 0x0f172a, 0x1e3a8a, 0x334155];
      const coatMosaicMat = this.createFacetedMat(0xffffff, 0x0f172a, 0.2, {
        vertexColors: true,
      });
      const bodyMat = this.createFacetedMat(0x1e293b, 0x0f172a, 0.22);
      const royalCrimsonMat = this.createFacetedMat(0x9f1239, 0x4c0519, 0.28);
      const collarMat = this.createFacetedMat(0xf8fafc, 0x475569, 0.18);
      const cropMat = this.createFacetedMat(0xa7f3d0, 0x2dd4bf, 0.42);
      const brassEpauletMat = this.createFacetedMat(0xfbbf24, 0xb45309, 0.55);
      this.chestMat = cropMat;

      // Tall aristocratic armored boots & talons
      this.addArmoredTalonPair(legMat, brassEpauletMat, bodyMat, 0.13, 0.56);

      // Crisp faceted golden-belted royal coat torso
      const rawTorso = new THREE.CylinderGeometry(0.25, 0.2, 0.74, 7);
      const torsoGeo = this.colorizeFacetedGeometry(rawTorso, coatPalette, 4.7);
      const torso = this.addBodyPart(this.visualRoot, torsoGeo, coatMosaicMat, 0, 0.76, -0.04);
      torso.rotation.x = 0.22;

      // Flared royal coat-tails
      const coatSkirtGeo = this.trackGeometry(
        new THREE.CylinderGeometry(0.21, 0.32, 0.3, 7, 1, true, Math.PI * 0.45, Math.PI * 1.1)
      );
      const coatSkirt = this.addBodyPart(this.visualRoot, coatSkirtGeo, royalCrimsonMat, 0, 0.52, -0.1, true);
      coatSkirt.rotation.x = 0.26;

      // Crisp golden belt & octagonal buckle
      const beltGeo = this.trackGeometry(new THREE.CylinderGeometry(0.242, 0.232, 0.085, 7));
      const belt = this.addBodyPart(this.visualRoot, beltGeo, brassEpauletMat, 0, 0.62, -0.01, true);
      belt.rotation.x = 0.22;
      const buckleGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.072, 0));
      buckleGeo.scale(1.1, 1.1, 0.45);
      this.addBodyPart(this.visualRoot, buckleGeo, brassEpauletMat, 0, 0.62, 0.21, true);

      // Bold oversized faceted glowing brass-banded chest-globe (animated by syncChestVisual)
      const cropGeo = this.trackGeometry(new THREE.IcosahedronGeometry(0.36, 1));
      cropGeo.scale(1.06, 1.02, 1.12);
      this.chestMesh = this.addBodyPart(
        this.visualRoot,
        cropGeo,
        cropMat,
        0,
        0.82,
        0.26
      );

      const bandHorizGeo = this.trackGeometry(new THREE.TorusGeometry(0.368, 0.022, 4, 8));
      const bandHoriz = this.addBodyPart(this.chestMesh, bandHorizGeo, brassEpauletMat, 0, 0, 0, true);
      bandHoriz.rotation.x = Math.PI / 2;
      const bandVertGeo = this.trackGeometry(new THREE.TorusGeometry(0.368, 0.02, 4, 8));
      this.addBodyPart(this.chestMesh, bandVertGeo, brassEpauletMat, 0, 0, 0, true);
      const chestSealGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.075, 0));
      chestSealGeo.scale(1.0, 1.2, 0.55);
      this.addBodyPart(this.chestMesh, chestSealGeo, brassEpauletMat, 0, 0, 0.37, true);

      // Sculpted shoulder epaulets with faceted brass shoulder shields & tassels
      const epauletBaseGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.14, 0));
      epauletBaseGeo.scale(1.35, 0.5, 1.25);
      const tasselGeo = this.trackGeometry(new THREE.ConeGeometry(0.022, 0.14, 4));
      tasselGeo.rotateX(Math.PI);
      for (const side of [-1, 1] as const) {
        const ep = this.addBodyPart(
          this.visualRoot,
          epauletBaseGeo,
          brassEpauletMat,
          side * 0.3,
          0.98,
          0.02,
          true
        );
        ep.rotation.z = -side * 0.25;
        for (let t = -1; t <= 1; t++) {
          this.addBodyPart(
            ep,
            tasselGeo,
            brassEpauletMat,
            side * 0.12,
            -0.08,
            t * 0.075,
            true
          );
        }
      }

      // High gold-trimmed regal collar framing neck & head
      const highCollarGeo = this.trackGeometry(
        new THREE.CylinderGeometry(0.31, 0.22, 0.28, 7, 1, true, Math.PI * 0.35, Math.PI * 1.3)
      );
      this.addBodyPart(this.visualRoot, highCollarGeo, collarMat, 0, 1.15, 0.05, true);
      const collarRimGeo = this.trackGeometry(
        new THREE.TorusGeometry(0.3, 0.022, 4, 7, Math.PI * 1.3)
      );
      const collarRim = this.addBodyPart(this.visualRoot, collarRimGeo, brassEpauletMat, 0, 1.29, 0.05, true);
      collarRim.rotation.x = Math.PI / 2;
      collarRim.rotation.z = -Math.PI * 0.85;

      // Faceted head, beak, glowing eyes & monocle
      const headGeo = this.trackGeometry(new THREE.IcosahedronGeometry(0.16, 0));
      headGeo.scale(0.96, 0.98, 1.15);
      this.addBodyPart(this.visualRoot, headGeo, bodyMat, 0, 1.22, 0.12);
      this.addBodyPart(this.visualRoot, beakGeo, beakMat, 0, 1.2, 0.28);
      this.addBodyPart(this.visualRoot, eyeGeo, eyeMat, -0.09, 1.25, 0.23);
      this.addBodyPart(this.visualRoot, eyeGeo, eyeMat, 0.09, 1.25, 0.23);

      const monocleGeo = this.trackGeometry(new THREE.TorusGeometry(0.048, 0.011, 4, 8));
      this.addBodyPart(this.visualRoot, monocleGeo, brassEpauletMat, 0.1, 1.25, 0.25, true);

      // Tall plumed crown crest (faceted golden coronet + 3 sweeping royal plumes)
      const coronetGeo = this.trackGeometry(new THREE.CylinderGeometry(0.135, 0.105, 0.1, 6));
      this.addBodyPart(this.visualRoot, coronetGeo, brassEpauletMat, 0, 1.39, 0.11, true);
      const crownPointGeo = this.trackGeometry(new THREE.ConeGeometry(0.032, 0.1, 4));
      for (let c = 0; c < 6; c++) {
        const ang = (c / 6) * Math.PI * 2;
        this.addBodyPart(
          this.visualRoot,
          crownPointGeo,
          brassEpauletMat,
          Math.sin(ang) * 0.115,
          1.47,
          0.11 + Math.cos(ang) * 0.115,
          true
        );
      }
      const royalPlumeGeo = this.trackGeometry(new THREE.ConeGeometry(0.055, 0.34, 4));
      royalPlumeGeo.scale(0.65, 1.0, 1.35);
      for (let p = -1; p <= 1; p++) {
        const plume = this.addBodyPart(
          this.visualRoot,
          royalPlumeGeo,
          p === 0 ? royalCrimsonMat : collarMat,
          p * 0.06,
          1.56 - Math.abs(p) * 0.04,
          0.08,
          true
        );
        plume.rotation.x = -0.32;
        plume.rotation.z = -p * 0.26;
      }

      // Faceted tail fan & layered golden-trimmed wings
      const tailBladeGeo = this.trackGeometry(new THREE.ConeGeometry(0.066, 0.56, 4));
      tailBladeGeo.scale(1.25, 1.0, 0.32);
      for (let i = 0; i < 5; i++) {
        const fan = (i - 2) * 0.22;
        const tail = this.addBodyPart(
          this.visualRoot,
          tailBladeGeo,
          i % 2 === 0 ? collarMat : royalCrimsonMat,
          Math.sin(fan) * 0.22,
          0.46 + Math.cos(fan) * 0.06,
          -0.38,
          true
        );
        tail.rotation.x = -Math.PI * 0.62;
        tail.rotation.z = -fan * 0.8;
      }
      this.buildStandardWingPair(bodyMat, brassEpauletMat, 0.8, collarMat);
      return;
    }

    if (this.breed === 'nicobar_prism') {
      this.buildNicobarMesh();
      return;
    }

    if (this.breed === 'twin_roller') {
      const isAlphaTwin = twinIndex % 2 === 0;
      const stealthPalette = isAlphaTwin
        ? [0xf8fafc, 0xe2e8f0, 0x334155, 0x1e293b]
        : [0x1e293b, 0x0f172a, 0x334155, 0xcbd5e1];
      const fuselageMat = this.createFacetedMat(0xffffff, 0x1e293b, 0.2, {
        vertexColors: true,
      });
      const stealthArmorMat = this.createFacetedMat(
        isAlphaTwin ? 0x1e293b : 0x0f172a,
        0x020617,
        0.24
      );
      const wingPrimaryMat = this.createFacetedMat(
        isAlphaTwin ? 0xf8fafc : 0x334155,
        0x1e293b,
        0.22
      );
      const neonAccentMat = this.createFacetedMat(
        isAlphaTwin ? 0xf43f5e : 0x06b6d4,
        isAlphaTwin ? 0xe11d48 : 0x0891b2,
        1.1
      );
      const jetFlameMat = this.createFacetedMat(
        isAlphaTwin ? 0xfbbf24 : 0x67e8f9,
        isAlphaTwin ? 0xf97316 : 0x06b6d4,
        1.35,
        { transparent: true, opacity: 0.9 }
      );

      this.addArmoredTalonPair(legMat, neonAccentMat, stealthArmorMat, 0.1, 0.38);

      // Sleek angular stealth-jet fuselage torso
      const rawFuselage = new THREE.OctahedronGeometry(0.27, 0);
      rawFuselage.scale(0.96, 0.72, 1.68);
      const fuselageGeo = this.colorizeFacetedGeometry(rawFuselage, stealthPalette, 6.4);
      this.addBodyPart(this.visualRoot, fuselageGeo, fuselageMat, 0, 0.56, 0);

      // Dorsal intake spine & glowing twin-reactor chest core
      const spineGeo = this.trackGeometry(new THREE.BoxGeometry(0.12, 0.11, 0.54));
      this.addBodyPart(this.visualRoot, spineGeo, stealthArmorMat, 0, 0.72, -0.02, true);

      const reactorGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.13, 0));
      reactorGeo.scale(1.12, 0.72, 0.88);
      this.addBodyPart(this.visualRoot, reactorGeo, neonAccentMat, 0, 0.58, 0.22, true);

      // Sharp stealth head, wedge nose/beak & wrap-around glowing neon visor
      const jetHeadGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.145, 0));
      jetHeadGeo.scale(0.95, 0.78, 1.38);
      this.addBodyPart(this.visualRoot, jetHeadGeo, wingPrimaryMat, 0, 0.82, 0.25);

      const wedgeBeakGeo = this.trackGeometry(new THREE.ConeGeometry(0.068, 0.24, 4));
      wedgeBeakGeo.rotateX(Math.PI / 2);
      wedgeBeakGeo.scale(1.18, 0.7, 1.0);
      this.addBodyPart(this.visualRoot, wedgeBeakGeo, stealthArmorMat, 0, 0.81, 0.44);

      const visorGeo = this.trackGeometry(
        new THREE.CylinderGeometry(0.138, 0.148, 0.045, 6, 1, false, -Math.PI * 0.42, Math.PI * 0.84)
      );
      this.addBodyPart(this.visualRoot, visorGeo, neonAccentMat, 0, 0.84, 0.28, true);

      const headCrestGeo = this.trackGeometry(new THREE.ConeGeometry(0.04, 0.22, 4));
      headCrestGeo.scale(0.45, 1.0, 1.4);
      const headCrest = this.addBodyPart(this.visualRoot, headCrestGeo, neonAccentMat, 0, 0.94, 0.16, true);
      headCrest.rotation.x = -0.85;

      // Swept-back angular delta wings with bright neon racing chevrons & jet-thruster cones
      const deltaWingGeo = this.trackGeometry(new THREE.ConeGeometry(0.24, 0.68, 4));
      deltaWingGeo.scale(0.15, 1.0, 1.45);
      const chevronBarGeo = this.trackGeometry(new THREE.BoxGeometry(0.44, 0.024, 0.075));
      const canardGeo = this.trackGeometry(new THREE.BoxGeometry(0.28, 0.024, 0.12));
      const nacelleGeo = this.trackGeometry(new THREE.CylinderGeometry(0.056, 0.068, 0.24, 6));
      nacelleGeo.rotateX(Math.PI / 2);
      const jetConeGeo = this.trackGeometry(new THREE.ConeGeometry(0.056, 0.46, 6));
      jetConeGeo.rotateX(-Math.PI / 2);

      for (const side of [-1, 1] as const) {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.2, 0.6, 0.04);

        // Swept-back delta primary wing
        const deltaWing = new THREE.Mesh(deltaWingGeo, wingPrimaryMat);
        deltaWing.position.set(side * 0.34, 0.03, -0.08);
        deltaWing.rotation.z = -side * Math.PI * 0.5;
        deltaWing.rotation.y = side * 0.34;
        pivot.add(deltaWing);

        // Bright neon racing chevron on top of delta wing
        const chevron = new THREE.Mesh(chevronBarGeo, neonAccentMat);
        chevron.position.set(side * 0.32, 0.052, -0.04);
        chevron.rotation.y = -side * 0.38;
        chevron.raycast = NOOP_RAYCAST;
        pivot.add(chevron);

        // Lower stealth canard wing
        const canard = new THREE.Mesh(canardGeo, stealthArmorMat);
        canard.position.set(side * 0.2, -0.07, 0.06);
        canard.rotation.y = -side * 0.34;
        pivot.add(canard);

        // Thruster nacelle + glowing jet cone
        const nacelle = new THREE.Mesh(nacelleGeo, stealthArmorMat);
        nacelle.position.set(side * 0.26, 0.02, -0.2);
        nacelle.raycast = NOOP_RAYCAST;
        pivot.add(nacelle);

        const jet = new THREE.Mesh(jetConeGeo, jetFlameMat);
        jet.position.set(side * 0.26, 0.02, -0.46);
        jet.raycast = NOOP_RAYCAST;
        pivot.add(jet);
        this.jetTrails.push(jet);

        this.visualRoot.add(pivot);
        if (side < 0) this.leftWings.push(pivot);
        else this.rightWings.push(pivot);
      }

      // Twin canted V-tail stealth stabilizers
      const vTailGeo = this.trackGeometry(new THREE.BoxGeometry(0.028, 0.24, 0.26));
      for (const side of [-1, 1] as const) {
        const vTail = this.addBodyPart(
          this.visualRoot,
          vTailGeo,
          neonAccentMat,
          side * 0.14,
          0.7,
          -0.36,
          true
        );
        vTail.rotation.x = -0.35;
        vTail.rotation.z = -side * 0.42;
      }

      // Acrobat ribbon streamers
      const ribbonGeo = this.trackGeometry(new THREE.BoxGeometry(0.052, 0.018, 0.72));
      const leftRibbon = this.addBodyPart(
        this.visualRoot,
        ribbonGeo,
        jetFlameMat,
        -0.44,
        0.58,
        -0.42,
        true
      );
      const rightRibbon = this.addBodyPart(
        this.visualRoot,
        ribbonGeo,
        jetFlameMat,
        0.44,
        0.58,
        -0.42,
        true
      );
      this.ribbonStreamers.push(leftRibbon, rightRibbon);
      return;
    }

    // THE ARCHANGEL (Wave 36 Final Boss)
    this.buildArchangelMesh();
  }

  /**
   * World 1: Venice — Ice Pigeon / Glacier Sovereign
   * Towering jagged crystalline glacier monarch with faceted crystal torso plates,
   * multi-tiered jagged ice crown, glowing cyan diamond core weakpoint,
   * sleek ice-blade wings, and floating faceted crystal obelisks.
   */
  private buildIcePigeonMesh(): void {
    const carapacePalette = [0xe0f2fe, 0xbae6fd, 0x7dd3fc, 0x93c5fd, 0xcffafe];
    const iceCarapaceMat = this.createFacetedMat(0xffffff, 0x0284c7, 0.26, {
      vertexColors: true,
    });
    const cryoArmorMat = this.createFacetedMat(0x0c4a6e, 0x0369a1, 0.34);
    const iceCrystalMat = this.createFacetedMat(0xbae6fd, 0x38bdf8, 0.76, {
      transparent: true,
      opacity: 0.85,
    });
    const talonMat = this.createFacetedMat(0x38bdf8, 0x0c4a6e, 0.28);
    const clawMat = this.createFacetedMat(0xe0f2fe, 0x7dd3fc, 0.55);
    const cryoEyeMat = this.createFacetedMat(0x22d3ee, 0x06b6d4, 1.38);
    const frozenHeartMat = this.createFacetedMat(0x67e8f9, 0x06b6d4, 1.25);

    this.addArmoredTalonPair(talonMat, clawMat, cryoArmorMat, 0.13, 0.44);

    // Towering jagged glacier carapace torso
    const rawTorso = new THREE.IcosahedronGeometry(0.34, 1);
    rawTorso.scale(1.0, 1.04, 1.34);
    const torsoGeo = this.colorizeFacetedGeometry(rawTorso, carapacePalette, 1.1);
    this.addBodyPart(this.visualRoot, torsoGeo, iceCarapaceMat, 0, 0.68, 0);

    // Angular cryo-navy shoulder & dorsal crystal armor mantle + dorsal glacier spines
    const mantleGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.26, 0));
    mantleGeo.scale(1.25, 0.68, 1.18);
    const mantle = this.addBodyPart(this.visualRoot, mantleGeo, cryoArmorMat, 0, 0.84, -0.04);
    mantle.rotation.x = -0.2;

    const shoulderShardGeo = this.trackGeometry(new THREE.ConeGeometry(0.085, 0.34, 4));
    for (const side of [-1, 1] as const) {
      const shard = this.addBodyPart(
        this.visualRoot,
        shoulderShardGeo,
        iceCrystalMat,
        side * 0.32,
        0.96,
        -0.02,
        true
      );
      shard.rotation.z = -side * 0.58;
      shard.rotation.x = -0.22;
    }

    const dorsalSpineGeo = this.trackGeometry(new THREE.ConeGeometry(0.065, 0.32, 4));
    for (let d = 0; d < 3; d++) {
      const spine = this.addBodyPart(
        this.visualRoot,
        dorsalSpineGeo,
        d === 0 ? iceCrystalMat : cryoArmorMat,
        0,
        0.92 - d * 0.12,
        -0.2 - d * 0.11,
        true
      );
      spine.rotation.x = -0.68 - d * 0.12;
    }

    // Framing angular chest armor plates around the Frozen Heart Core
    const chestCollarGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.15, 0));
    chestCollarGeo.scale(0.72, 1.22, 0.65);
    for (const side of [-1, 1] as const) {
      const chestArmor = this.addBodyPart(
        this.visualRoot,
        chestCollarGeo,
        cryoArmorMat,
        side * 0.19,
        0.72,
        0.24,
        true
      );
      chestArmor.rotation.set(0.2, -side * 0.38, -side * 0.28);
    }

    // Weakpoint: Exposed glowing cyan Diamond Core in chest
    const heartGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.175, 0));
    heartGeo.scale(0.95, 1.32, 0.85);
    const frozenHeart = this.addBodyPart(
      this.visualRoot,
      heartGeo,
      frozenHeartMat,
      0,
      0.7,
      0.34,
      false
    );
    this.registerWeakpoint(frozenHeart, 'frozen_heart_core', frozenHeartMat, 0.26);

    const innerDiamondGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.088, 0));
    this.addBodyPart(frozenHeart, innerDiamondGeo, cryoEyeMat, 0, 0, 0.05, true);

    // Faceted crystalline head, sharp crystal beak & fierce glowing cyan eyes
    const rawHead = new THREE.IcosahedronGeometry(0.17, 1);
    rawHead.scale(0.95, 0.96, 1.15);
    const headGeo = this.colorizeFacetedGeometry(rawHead, carapacePalette, 2.7);
    this.addBodyPart(this.visualRoot, headGeo, iceCarapaceMat, 0, 1.06, 0.2);

    const iceBeakGeo = this.trackGeometry(new THREE.ConeGeometry(0.058, 0.2, 4));
    iceBeakGeo.rotateX(Math.PI / 2);
    this.addBodyPart(this.visualRoot, iceBeakGeo, iceCrystalMat, 0, 1.04, 0.37);

    const eyeGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.038, 0));
    this.addBodyPart(this.visualRoot, eyeGeo, cryoEyeMat, -0.088, 1.08, 0.32, true);
    this.addBodyPart(this.visualRoot, eyeGeo, cryoEyeMat, 0.088, 1.08, 0.32, true);

    // Multi-tiered jagged glacier monarch ice crown
    const crownBandGeo = this.trackGeometry(new THREE.CylinderGeometry(0.175, 0.145, 0.068, 6));
    this.addBodyPart(this.visualRoot, crownBandGeo, cryoArmorMat, 0, 1.2, 0.18, true);

    const mainCrownGeo = this.trackGeometry(new THREE.ConeGeometry(0.056, 0.4, 4));
    const midCrownGeo = this.trackGeometry(new THREE.ConeGeometry(0.044, 0.3, 4));
    const crownSpecs = [
      { x: 0, y: 1.38, z: 0.18, rx: -0.14, rz: 0, geo: mainCrownGeo, mat: frozenHeartMat },
      { x: -0.11, y: 1.32, z: 0.17, rx: -0.16, rz: 0.36, geo: midCrownGeo, mat: iceCrystalMat },
      { x: 0.11, y: 1.32, z: 0.17, rx: -0.16, rz: -0.36, geo: midCrownGeo, mat: iceCrystalMat },
      { x: -0.14, y: 1.26, z: 0.07, rx: -0.45, rz: 0.56, geo: midCrownGeo, mat: iceCrystalMat },
      { x: 0.14, y: 1.26, z: 0.07, rx: -0.45, rz: -0.56, geo: midCrownGeo, mat: iceCrystalMat },
      { x: -0.065, y: 1.24, z: 0.02, rx: -0.62, rz: 0.24, geo: midCrownGeo, mat: cryoArmorMat },
      { x: 0.065, y: 1.24, z: 0.02, rx: -0.62, rz: -0.24, geo: midCrownGeo, mat: cryoArmorMat },
      { x: 0, y: 1.21, z: -0.04, rx: -0.82, rz: 0, geo: mainCrownGeo, mat: iceCrystalMat },
    ];
    for (const spec of crownSpecs) {
      const spike = this.addBodyPart(
        this.visualRoot,
        spec.geo,
        spec.mat,
        spec.x,
        spec.y,
        spec.z,
        true
      );
      spike.rotation.set(spec.rx, 0.3, spec.rz);
    }

    // Faceted tail crystal fan
    const tailShardGeo = this.trackGeometry(new THREE.ConeGeometry(0.072, 0.6, 4));
    tailShardGeo.scale(1.25, 1.0, 0.38);
    for (let i = 0; i < 5; i++) {
      const fan = (i - 2) * 0.24;
      const tail = this.addBodyPart(
        this.visualRoot,
        tailShardGeo,
        i % 2 === 0 ? iceCrystalMat : cryoArmorMat,
        Math.sin(fan) * 0.22,
        0.6 + Math.cos(fan) * 0.08,
        -0.46,
        true
      );
      tail.rotation.x = -Math.PI * 0.65;
      tail.rotation.z = -fan * 0.75;
    }

    // Sleek ice-blade wings (sculpted pauldron + tapered cryo-plate + 4 crystal flight blades)
    const icePauldronGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.125, 0));
    icePauldronGeo.scale(1.35, 0.55, 1.15);
    const wingBladePlateGeo = this.trackGeometry(new THREE.CylinderGeometry(0.06, 0.16, 0.52, 4));
    wingBladePlateGeo.rotateY(Math.PI / 4);
    wingBladePlateGeo.scale(0.22, 1.0, 1.2);
    const frostTipGeo = this.trackGeometry(new THREE.ConeGeometry(0.066, 0.42, 4));
    frostTipGeo.scale(0.35, 1.0, 1.35);
    const crystalTipGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.082, 0));
    crystalTipGeo.scale(0.45, 2.35, 0.65);

    for (const side of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.24, 0.74, 0);

      const pauldron = new THREE.Mesh(icePauldronGeo, cryoArmorMat);
      pauldron.position.set(side * 0.08, 0.05, 0.03);
      pauldron.rotation.z = -side * 0.2;
      pivot.add(pauldron);

      const plate = new THREE.Mesh(wingBladePlateGeo, cryoArmorMat);
      plate.position.set(side * 0.28, 0.01, 0);
      plate.rotation.z = -side * Math.PI * 0.5;
      pivot.add(plate);

      for (let f = 0; f < 4; f++) {
        const useOct = f % 2 === 0;
        const jagged = new THREE.Mesh(
          useOct ? crystalTipGeo : frostTipGeo,
          f === 1 ? cryoArmorMat : iceCrystalMat
        );
        jagged.position.set(
          side * (0.52 + (f === 1 || f === 2 ? 0.14 : 0.02)),
          0,
          -0.12 + f * 0.08
        );
        jagged.rotation.z = -side * Math.PI * 0.5;
        jagged.rotation.y = side * (f - 1.5) * 0.22;
        pivot.add(jagged);
      }

      this.visualRoot.add(pivot);
      if (side < 0) this.leftWings.push(pivot);
      else this.rightWings.push(pivot);
    }

    // Orbiting floating faceted crystal obelisks on iceShardRingGroup
    this.iceShardRingGroup = new THREE.Group();
    this.iceShardRingGroup.position.set(0, 0.76, 0.04);
    const obeliskBodyGeo = this.trackGeometry(new THREE.CylinderGeometry(0.028, 0.082, 0.34, 4));
    const obeliskBaseGeo = this.trackGeometry(new THREE.ConeGeometry(0.082, 0.14, 4));
    obeliskBaseGeo.rotateX(Math.PI);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const ox = Math.cos(ang) * 0.84;
      const oy = Math.sin(ang * 2) * 0.1;
      const oz = Math.sin(ang) * 0.84;
      const obeliskMat = i % 2 === 0 ? iceCrystalMat : frozenHeartMat;
      const spire = this.addBodyPart(
        this.iceShardRingGroup,
        obeliskBodyGeo,
        obeliskMat,
        ox,
        oy,
        oz,
        true
      );
      spire.rotation.set(0.22, ang, 0.18);
      this.addBodyPart(spire, obeliskBaseGeo, cryoArmorMat, 0, -0.23, 0, true);
    }
    this.visualRoot.add(this.iceShardRingGroup);

    // Glowing cyan frost aura shell around Ice Pigeon
    const auraGeo = this.trackGeometry(new THREE.RingGeometry(0.56, 0.78, 12));
    auraGeo.rotateX(-Math.PI / 2);
    this.iceAuraMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.iceAuraMesh = this.addBodyPart(
      this.visualRoot,
      auraGeo,
      this.iceAuraMat,
      0,
      0.06,
      0,
      true
    );

    // Frost-nova ground telegraph ring (attached to this.mesh for 1:1 meter radius)
    const novaGeo = this.trackGeometry(new THREE.RingGeometry(0.86, 1.0, 24));
    novaGeo.rotateX(-Math.PI / 2);
    this.frostNovaTelegraphMat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.7,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.frostNovaTelegraphMesh = this.addBodyPart(
      this.mesh,
      novaGeo,
      this.frostNovaTelegraphMat,
      0,
      0.08,
      0,
      true
    );
    this.frostNovaTelegraphMesh.visible = false;

    // Frost-Mirror Mantle Sphere (visible when frost armor active)
    const shieldGeo = this.trackGeometry(new THREE.IcosahedronGeometry(0.88, 1));
    this.prismShieldMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.45,
    });
    this.prismShieldMesh = this.addBodyPart(
      this.visualRoot,
      shieldGeo,
      this.prismShieldMat,
      0,
      0.7,
      0.04,
      true
    );
    this.prismShieldMesh.visible = false;
  }

  /**
   * World 2: Paris — The Nicobar
   * Iridescent geometric shard-emperor with angular obsidian-and-emerald faceted body,
   * radiating sharp diamond-blade neck hackles, floating geometric prism obelisks,
   * crystalline crest crown, and glowing prismatic chest core weakpoint.
   */
  private buildNicobarMesh(): void {
    const bodyPalette = [0x0f172a, 0x064e3b, 0x10b981, 0x1e293b, 0x0d9488, 0x6d28d9];
    const wingPalette = [0x0f172a, 0x064e3b, 0x10b981, 0x6d28d9, 0x1e293b];
    const headPalette = [0x0f172a, 0x064e3b, 0x10b981, 0x6d28d9];

    const bodyMosaicMat = this.createFacetedMat(0xffffff, 0x064e3b, 0.24, {
      vertexColors: true,
    });
    const wingMosaicMat = this.createFacetedMat(0xffffff, 0x0f172a, 0.24, {
      vertexColors: true,
    });
    const obsidianMat = this.createFacetedMat(0x0f172a, 0x020617, 0.22);
    const emeraldArmorMat = this.createFacetedMat(0x065f46, 0x047857, 0.34);

    // Armored Golden Talons
    const goldenTalonMat = this.createFacetedMat(0xc8922a, 0x6b4415, 0.28);
    const clawTipMat = this.createFacetedMat(0x5c3a14, 0x2c1b08, 0.2);
    this.addArmoredTalonPair(goldenTalonMat, clawTipMat, obsidianMat, 0.13, 0.42);

    // Angular obsidian-and-emerald faceted body
    const rawTorso = new THREE.IcosahedronGeometry(0.33, 1);
    rawTorso.scale(0.96, 0.92, 1.38);
    const torsoGeo = this.colorizeFacetedGeometry(rawTorso, bodyPalette, 3.3);
    this.addBodyPart(this.visualRoot, torsoGeo, bodyMosaicMat, 0, 0.63, 0);

    // Angular obsidian dorsal mantle, shoulder shards & breast keel
    const rawBack = new THREE.OctahedronGeometry(0.25, 0);
    rawBack.scale(1.18, 0.66, 1.24);
    const backGeo = this.colorizeFacetedGeometry(rawBack, bodyPalette, 7.1);
    const backPlate = this.addBodyPart(this.visualRoot, backGeo, bodyMosaicMat, 0, 0.77, -0.06);
    backPlate.rotation.x = -0.22;

    const keelGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.21, 0));
    keelGeo.scale(0.92, 0.85, 1.15);
    this.addBodyPart(this.visualRoot, keelGeo, emeraldArmorMat, 0, 0.56, 0.1);

    // Sleek faceted head with curved beak & glowing amber eyes
    const rawHead = new THREE.IcosahedronGeometry(0.165, 1);
    rawHead.scale(0.92, 0.94, 1.18);
    const headGeo = this.colorizeFacetedGeometry(rawHead, headPalette, 11.4);
    this.addBodyPart(this.visualRoot, headGeo, bodyMosaicMat, 0, 1.0, 0.28);

    const neckBridgeGeo = this.trackGeometry(new THREE.CylinderGeometry(0.14, 0.21, 0.28, 6));
    const neckBridge = this.addBodyPart(this.visualRoot, neckBridgeGeo, obsidianMat, 0, 0.85, 0.2);
    neckBridge.rotation.x = 0.25;

    // Pale cere & dark obsidian curved beak
    const cereGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.044, 0));
    cereGeo.scale(1.15, 0.75, 1.05);
    const cereMat = this.createFacetedMat(0xd8dee9, 0x64748b, 0.15);
    this.addBodyPart(this.visualRoot, cereGeo, cereMat, 0, 1.01, 0.42, true);

    const beakUpperMat = this.createFacetedMat(0x1e293b, 0x0f172a, 0.2);
    const upperBeakGeo = this.trackGeometry(new THREE.ConeGeometry(0.046, 0.16, 4));
    upperBeakGeo.rotateX(Math.PI * 0.56);
    this.addBodyPart(this.visualRoot, upperBeakGeo, beakUpperMat, 0, 0.985, 0.48);

    const hookTipGeo = this.trackGeometry(new THREE.ConeGeometry(0.022, 0.06, 4));
    hookTipGeo.rotateX(Math.PI * 0.82);
    this.addBodyPart(this.visualRoot, hookTipGeo, beakUpperMat, 0, 0.958, 0.538, true);

    // Fierce glowing amber eyes with angled obsidian brow ridges
    const amberEyeMat = this.createFacetedMat(0xffaa00, 0xff8800, 1.3);
    const amberEyeGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.036, 0));
    this.addBodyPart(this.visualRoot, amberEyeGeo, amberEyeMat, -0.092, 1.03, 0.37, true);
    this.addBodyPart(this.visualRoot, amberEyeGeo, amberEyeMat, 0.092, 1.03, 0.37, true);

    const browGeo = this.trackGeometry(new THREE.BoxGeometry(0.058, 0.02, 0.075));
    for (const side of [-1, 1] as const) {
      const brow = this.addBodyPart(
        this.visualRoot,
        browGeo,
        obsidianMat,
        side * 0.094,
        1.062,
        0.37,
        true
      );
      brow.rotation.z = side * 0.28;
    }

    // Crystalline crest crown (5 radiating sharp diamond crystal spires)
    const crestSpikeColors = [0x10b981, 0x2ee6c5, 0x9b4dff, 0xf5b82e, 0xd946ef];
    const crestMats = crestSpikeColors.map((hex) =>
      this.createFacetedMat(hex, hex, 0.55)
    );
    const crownBandGeo = this.trackGeometry(new THREE.CylinderGeometry(0.145, 0.125, 0.05, 6));
    this.addBodyPart(this.visualRoot, crownBandGeo, obsidianMat, 0, 1.12, 0.26, true);

    const crestShardGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.048, 0));
    crestShardGeo.scale(0.58, 3.2, 0.38);
    for (let i = 0; i < 5; i++) {
      const offset = i - 2;
      const spike = this.addBodyPart(
        this.visualRoot,
        crestShardGeo,
        crestMats[i % crestMats.length],
        offset * 0.052,
        1.22 - Math.abs(offset) * 0.03,
        0.2 - Math.abs(offset) * 0.03,
        true
      );
      spike.rotation.x = -0.58 - Math.abs(offset) * 0.1;
      spike.rotation.z = -offset * 0.26;
    }

    // Dramatic radiating sharp diamond-blade neck hackles (3 concentric tiers)
    const hackleColors = [0x9b4dff, 0x2ee6c5, 0x10b981, 0xf5b82e, 0xd946ef];
    const hackleMats = hackleColors.map((hex) =>
      this.createFacetedMat(hex, hex, 0.48)
    );
    const diamondBladeGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.068, 0));
    diamondBladeGeo.scale(0.55, 2.9, 0.32);
    diamondBladeGeo.translate(0, 0.14, 0);

    const ringSpecs = [
      { count: 10, y: 0.91, zCenter: 0.22, radius: 0.18, scale: 0.85, tiltOut: 0.86, skipFrontArc: 0.38 },
      { count: 12, y: 0.8, zCenter: 0.2, radius: 0.24, scale: 1.05, tiltOut: 1.0, skipFrontArc: 0.48 },
      { count: 10, y: 0.69, zCenter: 0.21, radius: 0.28, scale: 1.15, tiltOut: 1.12, skipFrontArc: 0.62 },
    ];
    for (let r = 0; r < ringSpecs.length; r++) {
      const ring = ringSpecs[r];
      for (let i = 0; i < ring.count; i++) {
        const angle = (i / ring.count) * Math.PI * 2 + r * 0.24;
        if (Math.cos(angle) > ring.skipFrontArc) continue;
        const mat = hackleMats[(i + r * 2) % hackleMats.length];
        const sx = Math.sin(angle) * ring.radius;
        const sz = ring.zCenter + Math.cos(angle) * ring.radius * 0.86;
        const blade = this.addBodyPart(
          this.visualRoot,
          diamondBladeGeo,
          mat,
          sx,
          ring.y,
          sz,
          true
        );
        blade.scale.setScalar(ring.scale);
        const rotX = Math.cos(angle) * ring.tiltOut - 0.18;
        const rotZ = -Math.sin(angle) * ring.tiltOut;
        blade.rotation.set(rotX, angle * 0.25, rotZ);
        this.nicobarHackles.push({
          mesh: blade,
          mat,
          baseRotX: rotX,
          baseRotZ: rotZ,
          phase: i * 0.75 + r * 1.4,
          baseEmissiveIntensity: 0.48,
        });
      }
    }

    // Weakpoint: Glowing iridescent Chest Prism core
    const chestPrismMat = this.createFacetedMat(0x2ee6c5, 0xd946ef, 1.15);
    const chestPrismGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.175, 0));
    chestPrismGeo.scale(0.95, 1.32, 0.85);
    const chestPrism = this.addBodyPart(
      this.visualRoot,
      chestPrismGeo,
      chestPrismMat,
      0,
      0.72,
      0.34,
      false
    );
    this.registerWeakpoint(chestPrism, 'chest_prism', chestPrismMat, 0.26);

    const innerPrismMat = this.createFacetedMat(0xf5b82e, 0xf5b82e, 1.35);
    const innerPrismGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.09, 0));
    this.addBodyPart(chestPrism, innerPrismGeo, innerPrismMat, 0, 0, 0.06, true);

    const frameRingGeo = this.trackGeometry(new THREE.TorusGeometry(0.21, 0.018, 4, 6));
    const frameRing = this.addBodyPart(
      this.visualRoot,
      frameRingGeo,
      hackleMats[0],
      0,
      0.72,
      0.32,
      true
    );
    frameRing.rotation.z = Math.PI / 6;

    // Faceted Tail Plumes (2 layered fans in obsidian, emerald, violet, cyan)
    const tailColors = [0x0f172a, 0x065f46, 0x6c3fa8, 0x2ee6c5, 0x10b981];
    const tailMats = tailColors.map((hex) =>
      this.createFacetedMat(hex, hex, 0.3)
    );
    const tailBladeGeo = this.trackGeometry(new THREE.ConeGeometry(0.064, 0.7, 4));
    tailBladeGeo.scale(1.35, 1.0, 0.3);
    for (let layer = 0; layer < 2; layer++) {
      const count = layer === 0 ? 7 : 5;
      const lenScale = layer === 0 ? 1.0 : 0.72;
      for (let i = 0; i < count; i++) {
        const fan = (i - (count - 1) * 0.5) * 0.21;
        const plume = this.addBodyPart(
          this.visualRoot,
          tailBladeGeo,
          tailMats[(i + layer) % tailMats.length],
          Math.sin(fan) * 0.26,
          0.62 + layer * 0.07 + Math.cos(fan) * 0.06,
          -0.46,
          true
        );
        plume.scale.setScalar(lenScale);
        plume.rotation.x = -Math.PI * (0.64 - layer * 0.06);
        plume.rotation.z = -fan * 0.85;
      }
    }

    // Articulated Faceted Wings with obsidian pauldrons, emerald-mosaic coverts & splayed shard blades
    const rawCovert = new THREE.CylinderGeometry(0.07, 0.16, 0.48, 4);
    rawCovert.rotateY(Math.PI / 4);
    rawCovert.scale(0.24, 1.0, 1.25);
    const covertGeo = this.colorizeFacetedGeometry(rawCovert, wingPalette, 19.2);
    const primaryBladeGeo = this.trackGeometry(new THREE.ConeGeometry(0.058, 0.54, 4));
    primaryBladeGeo.scale(0.38, 1.0, 1.45);
    const shoulderGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.125, 0));
    shoulderGeo.scale(1.35, 0.55, 1.15);

    for (const side of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.22, 0.68, 0.02);

      const covert = new THREE.Mesh(covertGeo, wingMosaicMat);
      covert.position.set(side * 0.26, 0.01, -0.02);
      covert.rotation.z = -side * Math.PI * 0.5;
      covert.rotation.y = -side * 0.14;
      pivot.add(covert);

      const shoulder = new THREE.Mesh(shoulderGeo, hackleMats[1]);
      shoulder.position.set(side * 0.1, 0.045, 0.05);
      shoulder.rotation.z = -side * 0.2;
      pivot.add(shoulder);

      for (let f = 0; f < 5; f++) {
        const blade = new THREE.Mesh(
          primaryBladeGeo,
          f % 2 === 0 ? obsidianMat : tailMats[f % tailMats.length]
        );
        blade.position.set(
          side * (0.5 + (4 - f) * 0.03),
          -0.01,
          -0.14 + f * 0.065
        );
        blade.rotation.z = -side * (Math.PI * 0.5 + (f - 2) * 0.05);
        blade.rotation.y = side * (f - 2) * 0.18;
        pivot.add(blade);
      }

      this.visualRoot.add(pivot);
      if (side < 0) this.leftWings.push(pivot);
      else this.rightWings.push(pivot);
    }

    // Floating spinning geometric prism obelisks around wings
    this.prismOrbitGroup = new THREE.Group();
    this.prismOrbitGroup.position.set(0, 0.72, 0.02);
    const octGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.11, 0));
    octGeo.scale(0.68, 1.95, 0.68);
    const octColors: Array<[number, number]> = [
      [0x2ee6c5, 0x0d9488],
      [0x9b4dff, 0x6d28d9],
      [0x10b981, 0x059669],
      [0xf5b82e, 0xd97706],
      [0xd946ef, 0xa21caf],
      [0x38bdf8, 0x0284c7],
    ];
    for (let i = 0; i < octColors.length; i++) {
      const ang = (i / octColors.length) * Math.PI * 2;
      const [col, em] = octColors[i];
      const octMat = this.createFacetedMat(col, em, 0.72);
      this.prismOctaMats.push(octMat);
      const oct = this.addBodyPart(
        this.prismOrbitGroup,
        octGeo,
        octMat,
        Math.cos(ang) * 0.88,
        (i % 2 === 0 ? 1 : -1) * 0.18,
        Math.sin(ang) * 0.88,
        true
      );
      this.prismOctahedra.push(oct);
    }
    this.visualRoot.add(this.prismOrbitGroup);

    // Shimmering Prism Shield sphere (hidden until 70% / 35% thresholds)
    const shieldGeo = this.trackGeometry(new THREE.IcosahedronGeometry(0.95, 1));
    this.prismShieldMat = new THREE.MeshBasicMaterial({
      color: 0x2ee6c5,
      transparent: true,
      opacity: 0.34,
      wireframe: true,
    });
    this.prismShieldMesh = this.addBodyPart(
      this.visualRoot,
      shieldGeo,
      this.prismShieldMat,
      0,
      0.68,
      0,
      true
    );
    this.prismShieldMesh.visible = false;
  }

  /**
   * World 3: NYC — The Archangel
   * Monumental golden-white seraphic titan with crisp sculpted white-marble & brushed-gold
   * angular armor torso, glowing solar octahedron chest core, 6 towering sharp gold-edged
   * geometric wings (3 pairs), triple-ring concentric fractured golden halos, and a dramatic
   * glowing angular greatsword.
   */
  private buildArchangelMesh(): void {
    const marblePalette = [0xffffff, 0xf8fafc, 0xfefce8, 0xf1f5f9];
    const ivoryMosaicMat = this.createFacetedMat(0xffffff, 0xfef08a, 0.2, {
      vertexColors: true,
    });
    const ivoryMat = this.createFacetedMat(0xf8fafc, 0xfef08a, 0.22);
    const bronzeTrimMat = this.createFacetedMat(0x92400e, 0x451a03, 0.3);
    const holyGoldMat = this.createFacetedMat(0xffd32a, 0xf59e0b, 0.85);
    const solarEyeMat = this.createFacetedMat(0xfffbeb, 0xfef08a, 1.45);
    const chestCrestMat = this.createFacetedMat(0xfef08a, 0xffd32a, 1.25);
    const clawGoldMat = this.createFacetedMat(0xf59e0b, 0x92400e, 0.38);
    this.haloMat = holyGoldMat;

    // Armored Golden Seraphim Talons
    this.addArmoredTalonPair(holyGoldMat, clawGoldMat, ivoryMat, 0.14, 0.46);

    // Towering sculpted white-marble & brushed-gold angular armor torso
    const rawTorso = new THREE.IcosahedronGeometry(0.36, 1);
    rawTorso.scale(1.0, 1.1, 1.32);
    const torsoGeo = this.colorizeFacetedGeometry(rawTorso, marblePalette, 5.5);
    this.addBodyPart(this.visualRoot, torsoGeo, ivoryMosaicMat, 0, 0.74, 0);

    // Sculpted angular gold-and-bronze breastplate + waist faulds
    const chestPlateGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.27, 0));
    chestPlateGeo.scale(1.12, 1.16, 0.72);
    this.addBodyPart(this.visualRoot, chestPlateGeo, bronzeTrimMat, 0, 0.78, 0.18);

    const tassetGeo = this.trackGeometry(new THREE.ConeGeometry(0.11, 0.26, 4));
    tassetGeo.scale(1.1, 1.0, 0.45);
    tassetGeo.rotateX(Math.PI);
    for (const side of [-1, 1] as const) {
      const tasset = this.addBodyPart(
        this.visualRoot,
        tassetGeo,
        holyGoldMat,
        side * 0.17,
        0.52,
        0.16,
        true
      );
      tasset.rotation.z = side * 0.18;
    }

    // Weakpoint 1: Glowing Solar Octahedron chest core + gold starburst blades
    const crestCoreGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.18, 0));
    crestCoreGeo.scale(1.02, 1.32, 0.8);
    const chestCrest = this.addBodyPart(
      this.visualRoot,
      crestCoreGeo,
      chestCrestMat,
      0,
      0.8,
      0.36,
      false
    );
    this.registerWeakpoint(chestCrest, 'radiant_chest_crest', chestCrestMat, 0.26);

    const crestRayGeo = this.trackGeometry(new THREE.ConeGeometry(0.038, 0.24, 4));
    for (let r = 0; r < 4; r++) {
      const ang = (r / 4) * Math.PI * 2 + Math.PI / 4;
      const ray = this.addBodyPart(
        chestCrest,
        crestRayGeo,
        holyGoldMat,
        Math.cos(ang) * 0.16,
        Math.sin(ang) * 0.18,
        0,
        true
      );
      ray.rotation.z = ang - Math.PI / 2;
    }

    // Sculpted layered golden shoulder pauldrons + upward seraphic shoulder fins
    const pauldronGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.16, 0));
    pauldronGeo.scale(1.35, 0.65, 1.2);
    const shoulderFinGeo = this.trackGeometry(new THREE.ConeGeometry(0.055, 0.3, 4));
    shoulderFinGeo.scale(0.5, 1.0, 1.3);
    for (const side of [-1, 1] as const) {
      const pauldron = this.addBodyPart(
        this.visualRoot,
        pauldronGeo,
        holyGoldMat,
        side * 0.31,
        0.96,
        0.04,
        true
      );
      pauldron.rotation.z = -side * 0.22;
      const fin = this.addBodyPart(
        this.visualRoot,
        shoulderFinGeo,
        holyGoldMat,
        side * 0.36,
        1.1,
        0.02,
        true
      );
      fin.rotation.z = -side * 0.45;
    }

    // Faceted marble head, golden beak, radiant eyes & sunburst golden crown
    const rawHead = new THREE.IcosahedronGeometry(0.18, 1);
    rawHead.scale(0.95, 0.98, 1.12);
    const headGeo = this.colorizeFacetedGeometry(rawHead, marblePalette, 9.2);
    this.addBodyPart(this.visualRoot, headGeo, ivoryMosaicMat, 0, 1.16, 0.22);

    const archBeakGeo = this.trackGeometry(new THREE.ConeGeometry(0.058, 0.19, 4));
    archBeakGeo.rotateX(Math.PI / 2);
    this.addBodyPart(this.visualRoot, archBeakGeo, holyGoldMat, 0, 1.14, 0.4);

    const solarEyeGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.04, 0));
    this.addBodyPart(this.visualRoot, solarEyeGeo, solarEyeMat, -0.095, 1.18, 0.34, true);
    this.addBodyPart(this.visualRoot, solarEyeGeo, solarEyeMat, 0.095, 1.18, 0.34, true);

    const crownCrestGeo = this.trackGeometry(new THREE.ConeGeometry(0.048, 0.28, 4));
    crownCrestGeo.scale(0.65, 1.0, 1.25);
    for (let c = -2; c <= 2; c++) {
      const crest = this.addBodyPart(
        this.visualRoot,
        crownCrestGeo,
        c === 0 ? solarEyeMat : holyGoldMat,
        c * 0.052,
        1.37 - Math.abs(c) * 0.03,
        0.18 - Math.abs(c) * 0.02,
        true
      );
      crest.rotation.x = -0.32;
      crest.rotation.z = -c * 0.26;
    }

    // Faceted Seraphic tail plumes
    const archTailGeo = this.trackGeometry(new THREE.ConeGeometry(0.074, 0.68, 4));
    archTailGeo.scale(1.3, 1.0, 0.32);
    for (let i = 0; i < 5; i++) {
      const fan = (i - 2) * 0.22;
      const tail = this.addBodyPart(
        this.visualRoot,
        archTailGeo,
        i % 2 === 0 ? ivoryMat : holyGoldMat,
        Math.sin(fan) * 0.26,
        0.64 + Math.cos(fan) * 0.08,
        -0.46,
        true
      );
      tail.rotation.x = -Math.PI * 0.65;
      tail.rotation.z = -fan * 0.8;
    }

    // Weakpoint 2: Triple-ring concentric fractured golden halos
    const haloGroup = new THREE.Group();
    haloGroup.position.set(0, 1.56, 0.16);
    haloGroup.rotation.x = Math.PI / 2;
    this.visualRoot.add(haloGroup);
    this.haloMesh = haloGroup;

    // Ring 1 (Primary cracked golden ring: 3 fractured arc segments)
    const crackedArcConfigs = [
      { start: 0.18, arc: Math.PI * 0.58 },
      { start: Math.PI * 0.92, arc: Math.PI * 0.52 },
      { start: Math.PI * 1.58, arc: Math.PI * 0.44 },
    ];
    for (let a = 0; a < crackedArcConfigs.length; a++) {
      const cfg = crackedArcConfigs[a];
      const segGeo = this.trackGeometry(
        new THREE.TorusGeometry(0.46, 0.044, 4, 8, cfg.arc)
      );
      const segMesh = new THREE.Mesh(segGeo, holyGoldMat);
      segMesh.rotation.z = cfg.start;
      segMesh.castShadow = true;
      segMesh.userData.isWeakpoint = true;
      segMesh.userData.weakpointName = 'cracked_halo';
      haloGroup.add(segMesh);
    }

    // Ring 2 & Ring 3 (Counter-rotating concentric fractured rings pushed to archangelHaloRings)
    const innerRingGroup = new THREE.Group();
    const innerArcGeo = this.trackGeometry(
      new THREE.TorusGeometry(0.29, 0.025, 4, 7, Math.PI * 0.78)
    );
    for (let k = 0; k < 2; k++) {
      const arc = this.addBodyPart(innerRingGroup, innerArcGeo, solarEyeMat, 0, 0, 0, false);
      arc.rotation.z = k * Math.PI + 0.2;
      arc.userData.isWeakpoint = true;
      arc.userData.weakpointName = 'cracked_halo';
    }
    haloGroup.add(innerRingGroup);
    this.archangelHaloRings.push(innerRingGroup);

    const outerRingGroup = new THREE.Group();
    const outerArcGeo = this.trackGeometry(
      new THREE.TorusGeometry(0.6, 0.022, 4, 8, Math.PI * 0.46)
    );
    for (let k = 0; k < 3; k++) {
      const arc = this.addBodyPart(outerRingGroup, outerArcGeo, bronzeTrimMat, 0, 0, 0, false);
      arc.rotation.z = (k / 3) * Math.PI * 2 + 0.3;
      arc.userData.isWeakpoint = true;
      arc.userData.weakpointName = 'cracked_halo';
    }
    haloGroup.add(outerRingGroup);
    this.archangelHaloRings.push(outerRingGroup);

    // Floating cracked golden shards in the halo fracture gaps
    const haloShardGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.056, 0));
    haloShardGeo.scale(0.85, 1.7, 0.65);
    const shardAngles = [0.05, Math.PI * 0.82, Math.PI * 1.48, Math.PI * 1.98];
    for (let n = 0; n < shardAngles.length; n++) {
      const ang = shardAngles[n];
      const shard = this.addBodyPart(
        haloGroup,
        haloShardGeo,
        n % 2 === 0 ? solarEyeMat : holyGoldMat,
        Math.cos(ang) * 0.46,
        Math.sin(ang) * 0.46,
        (n % 2 === 0 ? 1 : -1) * 0.04,
        false
      );
      shard.rotation.set(0.3, n * 0.9, ang + 0.4);
      shard.userData.isWeakpoint = true;
      shard.userData.weakpointName = 'cracked_halo';
    }

    this.registerWeakpoint(haloGroup, 'cracked_halo', holyGoldMat, 0.22, 0.45);

    // 6 Towering Sharp Gold-Edged Geometric Wings (3 Seraphim Pairs)
    const primaryBladeGeo = this.trackGeometry(new THREE.CylinderGeometry(0.075, 0.16, 0.88, 4));
    primaryBladeGeo.rotateY(Math.PI / 4);
    primaryBladeGeo.scale(0.22, 1.0, 1.35);
    const goldEdgeTrimGeo = this.trackGeometry(new THREE.BoxGeometry(0.86, 0.032, 0.05));
    const featherTipGeo = this.trackGeometry(new THREE.ConeGeometry(0.062, 0.48, 4));
    featherTipGeo.scale(0.36, 1.0, 1.45);

    const seraphWingConfigs = [
      { y: 1.02, z: -0.04, span: 1.12 },
      { y: 0.8, z: -0.11, span: 0.95 },
      { y: 0.58, z: -0.18, span: 0.78 },
    ];
    for (let i = 0; i < seraphWingConfigs.length; i++) {
      const cfg = seraphWingConfigs[i];
      for (const side of [-1, 1] as const) {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.26, cfg.y, cfg.z);

        const main = new THREE.Mesh(primaryBladeGeo, ivoryMat);
        main.scale.y = cfg.span;
        main.position.x = side * 0.44 * cfg.span;
        main.rotation.z = -side * Math.PI * 0.5;
        main.raycast = NOOP_RAYCAST;
        pivot.add(main);

        const edgeTrim = new THREE.Mesh(goldEdgeTrimGeo, holyGoldMat);
        edgeTrim.scale.x = cfg.span;
        edgeTrim.position.set(side * 0.44 * cfg.span, 0.024, 0.11);
        edgeTrim.raycast = NOOP_RAYCAST;
        pivot.add(edgeTrim);

        for (let b = 0; b < 3; b++) {
          const tip = new THREE.Mesh(
            featherTipGeo,
            b === 1 ? ivoryMat : holyGoldMat
          );
          tip.position.set(
            side * (0.88 * cfg.span + (b === 1 ? 0.1 : 0)),
            0.012,
            -0.09 + b * 0.09
          );
          tip.rotation.z = -side * Math.PI * 0.5;
          tip.rotation.y = side * (b - 1) * 0.2;
          tip.raycast = NOOP_RAYCAST;
          pivot.add(tip);
        }

        this.visualRoot.add(pivot);
        if (side < 0) this.leftWings.push(pivot);
        else this.rightWings.push(pivot);
      }
    }

    // Dramatic glowing angular Golden Greatsword held in right wing
    this.swordPivotGroup = new THREE.Group();
    this.swordPivotGroup.position.set(0.46, 0.86, 0.26);
    this.visualRoot.add(this.swordPivotGroup);

    this.swordBladeMat = this.createFacetedMat(0xfef08a, 0xffd32a, 0.92);
    const gripGeo = this.trackGeometry(new THREE.CylinderGeometry(0.032, 0.036, 0.32, 6));
    this.addBodyPart(this.swordPivotGroup, gripGeo, bronzeTrimMat, 0, 0.02, 0, true);

    const pommelGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.068, 0));
    this.addBodyPart(this.swordPivotGroup, pommelGeo, holyGoldMat, 0, -0.17, 0, true);

    const guardGeo = this.trackGeometry(new THREE.BoxGeometry(0.38, 0.055, 0.09));
    this.addBodyPart(this.swordPivotGroup, guardGeo, holyGoldMat, 0, 0.2, 0, true);
    const quillonGeo = this.trackGeometry(new THREE.ConeGeometry(0.042, 0.16, 4));
    for (const side of [-1, 1] as const) {
      const quillon = this.addBodyPart(
        this.swordPivotGroup,
        quillonGeo,
        holyGoldMat,
        side * 0.22,
        0.24,
        0,
        true
      );
      quillon.rotation.z = -side * 0.72;
    }

    // Faceted diamond-section angular greatsword blade + central fuller ridge + sharp tip
    const bladeGeo = this.trackGeometry(new THREE.CylinderGeometry(0.078, 0.052, 1.32, 4));
    bladeGeo.rotateY(Math.PI / 4);
    bladeGeo.scale(1.18, 1.0, 0.3);
    this.addBodyPart(this.swordPivotGroup, bladeGeo, this.swordBladeMat, 0, 0.88, 0, true);

    const fullerGeo = this.trackGeometry(new THREE.BoxGeometry(0.034, 1.18, 0.055));
    this.addBodyPart(this.swordPivotGroup, fullerGeo, holyGoldMat, 0, 0.82, 0, true);

    const bladeTipGeo = this.trackGeometry(new THREE.ConeGeometry(0.088, 0.34, 4));
    bladeTipGeo.rotateY(Math.PI / 4);
    bladeTipGeo.scale(1.05, 1.0, 0.3);
    this.addBodyPart(this.swordPivotGroup, bladeTipGeo, this.swordBladeMat, 0, 1.71, 0, true);
  }

  private buildStandardWingPair(
    primaryMat: THREE.Material,
    tipMat: THREE.Material,
    yPos: number,
    accentMat: THREE.Material = tipMat
  ): void {
    const pauldronGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.115, 0));
    pauldronGeo.scale(1.32, 0.52, 1.15);

    const primaryBladeGeo = this.trackGeometry(new THREE.CylinderGeometry(0.065, 0.155, 0.48, 4));
    primaryBladeGeo.rotateY(Math.PI / 4);
    primaryBladeGeo.scale(0.22, 1.0, 1.2);

    const trimBarGeo = this.trackGeometry(new THREE.BoxGeometry(0.42, 0.024, 0.048));
    const tipBladeGeo = this.trackGeometry(new THREE.ConeGeometry(0.056, 0.36, 4));
    tipBladeGeo.scale(0.34, 1.0, 1.35);

    for (const side of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.22, yPos, 0);

      // Sculpted upper shoulder pauldron
      const pauldron = new THREE.Mesh(pauldronGeo, accentMat);
      pauldron.position.set(side * 0.08, 0.048, 0.02);
      pauldron.rotation.z = -side * 0.2;
      pivot.add(pauldron);

      // Main stepped angular wing-blade plate
      const mainPlate = new THREE.Mesh(primaryBladeGeo, primaryMat);
      mainPlate.position.set(side * 0.27, 0.015, 0);
      mainPlate.rotation.z = -side * Math.PI * 0.5;
      pivot.add(mainPlate);

      // Stepped secondary lower blade
      const subPlate = new THREE.Mesh(primaryBladeGeo, tipMat);
      subPlate.scale.set(0.85, 0.82, 0.85);
      subPlate.position.set(side * 0.24, -0.025, -0.075);
      subPlate.rotation.z = -side * Math.PI * 0.5;
      pivot.add(subPlate);

      // Contrasting leading-edge wing trim
      const trim = new THREE.Mesh(trimBarGeo, accentMat);
      trim.position.set(side * 0.27, 0.032, 0.095);
      trim.raycast = NOOP_RAYCAST;
      pivot.add(trim);

      // 3 splayed faceted primary flight blade tips
      for (let b = 0; b < 3; b++) {
        const tip = new THREE.Mesh(
          tipBladeGeo,
          b === 1 ? primaryMat : tipMat
        );
        tip.position.set(
          side * (0.51 + (b === 1 ? 0.08 : 0)),
          0,
          -0.085 + b * 0.085
        );
        tip.rotation.z = -side * Math.PI * 0.5;
        tip.rotation.y = side * (b - 1) * 0.18;
        pivot.add(tip);
      }

      this.visualRoot.add(pivot);
      if (side < 0) this.leftWings.push(pivot);
      else this.rightWings.push(pivot);
    }
  }
}
