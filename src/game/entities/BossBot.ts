import * as THREE from 'three';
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

function getBaseHitDamage(
  isRicochet: boolean,
  bounceCount: number,
  meta?: HitMeta
): number {
  const extDamage = (meta as (HitMeta & { damage?: number }) | undefined)
    ?.damage;
  if (typeof extDamage === 'number' && Number.isFinite(extDamage)) {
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
  private haloMesh: THREE.Mesh | null = null;
  private haloMat: THREE.MeshLambertMaterial | null = null;
  private readonly archangelHaloRings: THREE.Mesh[] = [];
  private swordPivotGroup: THREE.Group | null = null;
  private swordBladeMat: THREE.MeshLambertMaterial | null = null;
  private readonly leftWings: THREE.Group[] = [];
  private readonly rightWings: THREE.Group[] = [];
  private readonly ribbonStreamers: THREE.Mesh[] = [];
  private readonly jetTrails: THREE.Mesh[] = [];

  // Runtime combat timers
  private animTime: number = 0;
  private attackTimer: number = 1.6;
  private meleeCooldown: number = 0;
  private staggerTimer: number = 0;
  private phaseTransitionTimer: number = 0;
  private hitFlashTimer: number = 0;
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
        this.particles?.emitBounceSpark(
          hitPoint,
          new THREE.Vector3(0, 1, 0),
          3
        );
      } else {
        damage *= 0.45;
        armorClanged = true;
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
        this.particles?.emitBounceSpark(
          hitPoint,
          new THREE.Vector3(0, 1, 0),
          3
        );
      } else {
        damage *= 0.35;
        armorClanged = true;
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
        this.particles?.emitBounceSpark(
          hitPoint,
          new THREE.Vector3(0, 1, 0),
          4
        );
      }
    }

    // Enforce per-hit damage cap so bosses cannot be 1-2 shot
    const maxSingleHitDamage = Math.max(1, Math.round(this.maxHp * 0.14));
    damage = Math.min(damage, maxSingleHitDamage);

    this.hp = Math.max(0, this.hp - damage);
    this.hitFlashTimer = 0.12;
    this.particles?.emitFeatherBurst(hitPoint, armorBroken ? 16 : 7, 0xffd32a);

    this.evaluatePhaseAndShieldThresholds();

    if (this.hp <= 0) {
      this.isDead = true;
      this.isStaggered = false;
      this.prismShieldActive = false;
      if (this.prismShieldMesh) {
        this.prismShieldMesh.visible = false;
      }
      this.particles?.emitFeatherBurst(hitPoint, 24, 0xffd32a);
      if (this.breed === 'ice_pigeon') {
        this.particles?.emitFrostBurst?.(hitPoint, 26);
        this.shatterIcePillars(true);
        this.fireThawShift();
      }
      this.scene.remove(this.mesh);
      return { killed: true, armorBroken, armorClanged };
    }

    return { killed: false, armorBroken, armorClanged };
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
      }
      return;
    }

    if (this.phase === 1 && this.hp > 0 && this.hp <= this.maxHp * 0.5) {
      this.phase = 2;
      this.phaseTransitionTimer = 1.6;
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

      if (this.iceWindupTimer > 0) {
        this.iceWindupTimer = Math.max(0, this.iceWindupTimer - stepDt);
        this.haloFlare = 1.0;
        this.wingFlareTimer = Math.max(this.wingFlareTimer, 0.25);
        if (this.iceWindupTimer <= 0) {
          this.nicobarVolleyCount++;
          const angles =
            this.phase === 2 ? [-24, -12, 0, 12, 24] : [-16, 0, 16];
          this.emitSpreadVolley(playerPos, callbacks, 'boss_spear', angles);
          this.particles?.emitFrostBurst?.(
            this.getTargetCenter(_tmpOrigin),
            12
          );
          if (this.phase === 2 && this.nicobarVolleyCount % 2 === 0) {
            callbacks.onGroundWave({
              origin: this.position.clone(),
              radius: 11.5,
              isPlayerFriendly: false,
            });
          }
        }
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
          this.particles?.emitFrostBurst?.(this.position, 12);
          return;
        }
      }

      this.attackTimer -= stepDt;
      if (this.attackTimer <= 0) {
        this.attackTimer = this.phase === 2 ? 1.65 : 2.35;
        this.iceWindupTimer = this.phase === 2 ? 0.38 : 0.55;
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
        }
      }
      return;
    }

    if (this.breed === 'nicobar_prism') {
      this.attackTimer -= stepDt;
      if (this.attackTimer <= 0.4 && this.wingFlareTimer <= 0) {
        this.wingFlareTimer = 0.4;
        this.prismAttackFlare = Math.max(this.prismAttackFlare, 0.65);
      }
      if (this.attackTimer <= 0) {
        this.attackTimer = this.phase === 2 ? 1.85 : 2.6;
        this.nicobarVolleyCount++;
        this.prismAttackFlare = 1.0;
        this.wingFlareTimer = 0.5;
        const usePrismMix =
          this.phase === 2 && this.nicobarVolleyCount % 2 === 0;
        if (usePrismMix) {
          this.emitSpreadVolley(playerPos, callbacks, 'prism_beam', [-16, 16]);
          this.emitSpreadVolley(playerPos, callbacks, 'sniper_bolt', [0]);
        } else {
          this.emitSpreadVolley(
            playerPos,
            callbacks,
            'sniper_bolt',
            [-14, 0, 14]
          );
        }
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
        this.emitSpreadVolley(playerPos, callbacks, 'boss_spear', crescentAngles);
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
        this.spearShotTimer = this.phase === 2 ? 0.17 : 0.22;
        this.spearVolleyRemaining--;
        this.emitSpreadVolley(playerPos, callbacks, 'boss_spear', [0]);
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
      } else if (cycle === 1) {
        // Spinning Golden Halo Chakrams
        this.wingFlareTimer = 0.45;
        const angles = this.phase === 2 ? [-24, 0, 24] : [-16, 16];
        this.emitSpreadVolley(playerPos, callbacks, 'boss_chakram', angles);
      } else if (cycle === 2) {
        // Signature Sword Attack 2: Heaven's Judgment Plunge
        this.orbitalPhase = 'ascend';
        this.orbitalTimer = 0.85;
        this.haloFlare = 1.0;
        this.wingFlareTimer = 0.9;
      } else {
        // Golden Spear Volley (3-spear parry window!)
        this.spearVolleyRemaining = 3;
        this.spearShotTimer = 0;
        this.haloFlare = 1.0;
        this.wingFlareTimer = 0.5;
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
      const ringScale = 1.0 + (this.iceWindupTimer > 0 ? 0.24 : 0) + (this.phase === 2 ? 0.1 : 0);
      this.iceShardRingGroup.scale.setScalar(ringScale);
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
        (this.breed === 'ice_pigeon' && this.iceWindupTimer > 0) ||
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
          rec.material === this.swordBladeMat
        ) {
          continue;
        }
        if (rec.material instanceof THREE.MeshLambertMaterial) {
          rec.material.emissive.setHex(rec.baseEmissive);
          rec.material.emissiveIntensity = rec.baseEmissiveIntensity;
        }
      }
    }
  }

  private trackGeometry<T extends THREE.BufferGeometry>(geo: T): T {
    this.instanceGeometries.push(geo);
    return geo;
  }

  private createLambertMat(
    color: number,
    emissive: number = 0x000000,
    emissiveIntensity: number = 0.2,
    transparent: boolean = false,
    opacity: number = 1.0
  ): THREE.MeshLambertMaterial {
    const material = new THREE.MeshLambertMaterial({
      color,
      emissive,
      emissiveIntensity,
      transparent,
      opacity,
    });
    this.materialRecords.push({
      material,
      baseColor: color,
      baseEmissive: emissive,
      baseEmissiveIntensity: emissiveIntensity,
    });
    return material;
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
    const beakMat = this.createLambertMat(0xf59e0b, 0x78350f, 0.25);
    const eyeMat = this.createLambertMat(0x111827, 0xffd32a, 0.35);
    const legMat = this.createLambertMat(0xbe123c, 0x4c0519, 0.2);

    const legGeo = this.trackGeometry(new THREE.CylinderGeometry(0.032, 0.028, 0.42, 6));
    const beakGeo = this.trackGeometry(new THREE.ConeGeometry(0.055, 0.16, 6));
    beakGeo.rotateX(Math.PI / 2);
    const eyeGeo = this.trackGeometry(new THREE.SphereGeometry(0.032, 6, 6));

    if (this.breed === 'jacobin') {
      const capoMat = this.createLambertMat(0x1f2937, 0x111827, 0.25);
      const hoodMat = this.createLambertMat(0xf8fafc, 0x94a3b8, 0.2);
      const hoodTipMat = this.createLambertMat(0x334155, 0x1e293b, 0.2);
      const crimsonCapeMat = this.createLambertMat(0x991b1b, 0x450a0a, 0.32);
      const crimsonTrimMat = this.createLambertMat(0xdc2626, 0x7f1d1d, 0.35);
      const goldChainMat = this.createLambertMat(0xfacc15, 0xca8a04, 0.45);

      this.addBodyPart(this.visualRoot, legGeo, legMat, -0.1, 0.22, 0);
      this.addBodyPart(this.visualRoot, legGeo, legMat, 0.1, 0.22, 0);

      const torsoGeo = this.trackGeometry(new THREE.SphereGeometry(0.28, 10, 8));
      torsoGeo.scale(0.95, 1.0, 1.3);
      this.addBodyPart(this.visualRoot, torsoGeo, capoMat, 0, 0.6, 0);

      // Crimson velvet mafia cape draped behind shoulders
      const capeGeo = this.trackGeometry(new THREE.BoxGeometry(0.68, 0.68, 0.055));
      capeGeo.translate(0, -0.32, 0);
      this.capeMesh = this.addBodyPart(
        this.visualRoot,
        capeGeo,
        crimsonCapeMat,
        0,
        0.84,
        -0.24,
        true
      );
      this.capeMesh.rotation.x = 0.26;
      const capeTrimGeo = this.trackGeometry(new THREE.BoxGeometry(0.7, 0.08, 0.065));
      const capeTrim = this.addBodyPart(
        this.capeMesh,
        capeTrimGeo,
        crimsonTrimMat,
        0,
        -0.62,
        0,
        true
      );
      capeTrim.castShadow = false;
      const claspGeo = this.trackGeometry(new THREE.SphereGeometry(0.055, 8, 6));
      this.addBodyPart(this.visualRoot, claspGeo, goldChainMat, -0.22, 0.84, 0.04, true);
      this.addBodyPart(this.visualRoot, claspGeo, goldChainMat, 0.22, 0.84, 0.04, true);

      // Gold Capo chain across chest
      const chainGeo = this.trackGeometry(new THREE.TorusGeometry(0.21, 0.025, 6, 14));
      const chainMesh = this.addBodyPart(this.visualRoot, chainGeo, goldChainMat, 0, 0.68, 0.14);
      chainMesh.rotation.x = Math.PI * 0.35;

      // Dramatic flared feather hood collar framing head
      const hoodRuffGeo = this.trackGeometry(
        new THREE.CylinderGeometry(0.36, 0.24, 0.44, 14, 1, true)
      );
      this.addBodyPart(this.visualRoot, hoodRuffGeo, hoodMat, 0, 0.96, 0.04);

      const plumeGeo = this.trackGeometry(new THREE.ConeGeometry(0.07, 0.34, 5));
      for (let i = 0; i < 12; i++) {
        const angle = (i / 12) * Math.PI * 2;
        if (Math.cos(angle) > 0.72) continue; // Keep front sightline open around beak
        const plume = this.addBodyPart(
          this.visualRoot,
          plumeGeo,
          i % 2 === 0 ? hoodMat : hoodTipMat,
          Math.sin(angle) * 0.32,
          1.06,
          0.02 + Math.cos(angle) * 0.24,
          true
        );
        plume.rotation.z = -Math.sin(angle) * 0.68;
        plume.rotation.x = Math.cos(angle) * 0.55;
      }

      const headGeo = this.trackGeometry(new THREE.SphereGeometry(0.14, 10, 8));
      this.addBodyPart(this.visualRoot, headGeo, capoMat, 0, 0.98, 0.14);
      this.addBodyPart(this.visualRoot, beakGeo, beakMat, 0, 0.96, 0.28);
      this.addBodyPart(this.visualRoot, eyeGeo, eyeMat, -0.07, 1.0, 0.24);
      this.addBodyPart(this.visualRoot, eyeGeo, eyeMat, 0.07, 1.0, 0.24);

      // Brass monocle & feathered mob-boss crest
      const monocleGeo = this.trackGeometry(new THREE.TorusGeometry(0.045, 0.009, 6, 12));
      this.addBodyPart(this.visualRoot, monocleGeo, goldChainMat, 0.075, 1.0, 0.265, true);
      const crestGeo = this.trackGeometry(new THREE.ConeGeometry(0.055, 0.24, 6));
      const crest = this.addBodyPart(this.visualRoot, crestGeo, crimsonTrimMat, 0, 1.18, 0.12, true);
      crest.rotation.x = -0.35;

      this.buildStandardWingPair(capoMat, crimsonTrimMat, 0.62);
      return;
    }

    if (this.breed === 'ice_pigeon') {
      const glacierWhiteMat = this.createLambertMat(0xe0f2fe, 0x38bdf8, 0.28);
      const cryoNavyMat = this.createLambertMat(0x0c4a6e, 0x0284c7, 0.32);
      const iceCrystalMat = this.createLambertMat(0xbae6fd, 0x38bdf8, 0.72, true, 0.84);

      this.addBodyPart(this.visualRoot, legGeo, legMat, -0.11, 0.22, 0);
      this.addBodyPart(this.visualRoot, legGeo, legMat, 0.11, 0.22, 0);

      const torsoGeo = this.trackGeometry(new THREE.SphereGeometry(0.3, 12, 10));
      torsoGeo.scale(0.95, 1.0, 1.32);
      this.addBodyPart(this.visualRoot, torsoGeo, glacierWhiteMat, 0, 0.64, 0);

      const mantleGeo = this.trackGeometry(new THREE.SphereGeometry(0.24, 10, 8));
      this.addBodyPart(this.visualRoot, mantleGeo, cryoNavyMat, 0, 0.72, 0.14);

      const headGeo = this.trackGeometry(new THREE.SphereGeometry(0.16, 10, 8));
      this.addBodyPart(this.visualRoot, headGeo, glacierWhiteMat, 0, 1.0, 0.2);
      this.addBodyPart(this.visualRoot, beakGeo, iceCrystalMat, 0, 0.98, 0.35);
      this.addBodyPart(this.visualRoot, eyeGeo, eyeMat, -0.08, 1.02, 0.3);
      this.addBodyPart(this.visualRoot, eyeGeo, eyeMat, 0.08, 1.02, 0.3);

      // Jagged translucent glacial crystal crown
      const mainCrownGeo = this.trackGeometry(new THREE.ConeGeometry(0.058, 0.32, 4));
      const sideCrownGeo = this.trackGeometry(new THREE.ConeGeometry(0.042, 0.24, 4));
      const crownSpecs = [
        { x: 0, y: 1.25, z: 0.16, rx: -0.15, rz: 0, geo: mainCrownGeo },
        { x: -0.1, y: 1.2, z: 0.14, rx: -0.1, rz: 0.35, geo: sideCrownGeo },
        { x: 0.1, y: 1.2, z: 0.14, rx: -0.1, rz: -0.35, geo: sideCrownGeo },
        { x: -0.06, y: 1.18, z: 0.06, rx: -0.45, rz: 0.22, geo: sideCrownGeo },
        { x: 0.06, y: 1.18, z: 0.06, rx: -0.45, rz: -0.22, geo: sideCrownGeo },
      ];
      for (const spec of crownSpecs) {
        const spike = this.addBodyPart(
          this.visualRoot,
          spec.geo,
          iceCrystalMat,
          spec.x,
          spec.y,
          spec.z,
          true
        );
        spike.rotation.set(spec.rx, 0.3, spec.rz);
      }

      // Frost-tipped jagged wings
      const iceWingMainGeo = this.trackGeometry(new THREE.BoxGeometry(0.54, 0.045, 0.28));
      const frostTipGeo = this.trackGeometry(new THREE.ConeGeometry(0.07, 0.32, 4));
      for (const side of [-1, 1] as const) {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.22, 0.66, 0);
        const main = new THREE.Mesh(iceWingMainGeo, glacierWhiteMat);
        main.position.x = side * 0.27;
        pivot.add(main);
        for (let f = 0; f < 3; f++) {
          const jagged = new THREE.Mesh(frostTipGeo, f === 1 ? cryoNavyMat : iceCrystalMat);
          jagged.position.set(side * (0.52 + (f === 1 ? 0.1 : 0.02)), 0, -0.09 + f * 0.09);
          jagged.rotation.z = -side * Math.PI * 0.5;
          jagged.rotation.y = side * (f - 1) * 0.18;
          pivot.add(jagged);
        }
        this.visualRoot.add(pivot);
        if (side < 0) this.leftWings.push(pivot);
        else this.rightWings.push(pivot);
      }

      // Orbiting glacial ice shard ring (spins faster in Phase 2)
      this.iceShardRingGroup = new THREE.Group();
      this.iceShardRingGroup.position.set(0, 0.72, 0.04);
      const orbitShardGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.095, 0));
      orbitShardGeo.scale(0.65, 1.75, 0.65);
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const shard = this.addBodyPart(
          this.iceShardRingGroup,
          orbitShardGeo,
          iceCrystalMat,
          Math.cos(ang) * 0.76,
          Math.sin(ang * 2) * 0.08,
          Math.sin(ang) * 0.76,
          true
        );
        shard.rotation.set(0.25, ang, 0.22);
      }
      this.visualRoot.add(this.iceShardRingGroup);

      // Frost-Mirror Mantle Sphere (visible when frost armor active)
      const shieldGeo = this.trackGeometry(new THREE.IcosahedronGeometry(0.86, 1));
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
        0.68,
        0.04,
        true
      );
      this.prismShieldMesh.visible = false;
      return;
    }

    if (this.breed === 'english_pouter') {
      const bodyMat = this.createLambertMat(0x1e293b, 0x0f172a, 0.2);
      const collarMat = this.createLambertMat(0xf8fafc, 0x334155, 0.15);
      const cropMat = this.createLambertMat(0xecfdf5, 0x2dd4bf, 0.22);
      const brassEpauletMat = this.createLambertMat(0xfbbf24, 0xb45309, 0.5);
      this.chestMat = cropMat;

      // Upright Victorian Pouter legs & tall torso
      const tallLegGeo = this.trackGeometry(new THREE.CylinderGeometry(0.038, 0.032, 0.56, 6));
      this.addBodyPart(this.visualRoot, tallLegGeo, legMat, -0.12, 0.28, 0);
      this.addBodyPart(this.visualRoot, tallLegGeo, legMat, 0.12, 0.28, 0);

      const torsoGeo = this.trackGeometry(new THREE.CylinderGeometry(0.24, 0.18, 0.72, 10));
      const torso = this.addBodyPart(this.visualRoot, torsoGeo, bodyMat, 0, 0.76, -0.04);
      torso.rotation.x = 0.24;

      // Massive puffed iridescent chest crop sphere
      const cropGeo = this.trackGeometry(new THREE.SphereGeometry(0.36, 16, 14));
      cropGeo.scale(1.06, 1.02, 1.12);
      this.chestMesh = this.addBodyPart(
        this.visualRoot,
        cropGeo,
        cropMat,
        0,
        0.8,
        0.26
      );

      // Gilded brass epaulets on shoulders
      const epauletBaseGeo = this.trackGeometry(new THREE.BoxGeometry(0.22, 0.06, 0.24));
      const tasselGeo = this.trackGeometry(new THREE.CylinderGeometry(0.018, 0.014, 0.12, 5));
      for (const side of [-1, 1] as const) {
        const ep = this.addBodyPart(
          this.visualRoot,
          epauletBaseGeo,
          brassEpauletMat,
          side * 0.28,
          0.95,
          0.02,
          true
        );
        ep.rotation.z = -side * 0.22;
        for (let t = -1; t <= 1; t++) {
          this.addBodyPart(
            ep,
            tasselGeo,
            brassEpauletMat,
            side * 0.1,
            -0.08,
            t * 0.07,
            true
          );
        }
      }

      const headGeo = this.trackGeometry(new THREE.SphereGeometry(0.16, 10, 8));
      this.addBodyPart(this.visualRoot, headGeo, bodyMat, 0, 1.2, 0.1);
      this.addBodyPart(this.visualRoot, beakGeo, beakMat, 0, 1.18, 0.26);
      this.addBodyPart(this.visualRoot, eyeGeo, eyeMat, -0.09, 1.23, 0.21);
      this.addBodyPart(this.visualRoot, eyeGeo, eyeMat, 0.09, 1.23, 0.21);

      // Monocle ring & aristocratic crest
      const monocleGeo = this.trackGeometry(new THREE.TorusGeometry(0.048, 0.01, 6, 12));
      this.addBodyPart(this.visualRoot, monocleGeo, brassEpauletMat, 0.1, 1.23, 0.23, true);
      const crestGeo = this.trackGeometry(new THREE.ConeGeometry(0.06, 0.22, 6));
      this.addBodyPart(this.visualRoot, crestGeo, collarMat, 0, 1.4, 0.06, true);

      // Tail & folded wings
      const tailGeo = this.trackGeometry(new THREE.BoxGeometry(0.28, 0.05, 0.45));
      const tail = this.addBodyPart(this.visualRoot, tailGeo, collarMat, 0, 0.45, -0.34);
      tail.rotation.x = 0.45;
      this.buildStandardWingPair(bodyMat, brassEpauletMat, 0.78);
      return;
    }

    if (this.breed === 'nicobar_prism') {
      const darkTealMat = this.createLambertMat(0x0f3d3e, 0x064e3b, 0.35);
      const emeraldMat = this.createLambertMat(0x10b981, 0x059669, 0.42);
      const violetMat = this.createLambertMat(0x8b5cf6, 0x6d28d9, 0.48);
      const magentaMat = this.createLambertMat(0xec4899, 0xbe185d, 0.48);
      const copperMat = this.createLambertMat(0xf59e0b, 0xd97706, 0.45);
      const cyanCrystalMat = this.createLambertMat(0x38bdf8, 0x0284c7, 0.62);

      this.addBodyPart(this.visualRoot, legGeo, legMat, -0.11, 0.21, 0);
      this.addBodyPart(this.visualRoot, legGeo, legMat, 0.11, 0.21, 0);

      const torsoGeo = this.trackGeometry(new THREE.SphereGeometry(0.3, 12, 10));
      torsoGeo.scale(0.92, 0.85, 1.38);
      this.addBodyPart(this.visualRoot, torsoGeo, darkTealMat, 0, 0.62, 0);

      const headGeo = this.trackGeometry(new THREE.SphereGeometry(0.16, 10, 8));
      this.addBodyPart(this.visualRoot, headGeo, violetMat, 0, 0.96, 0.28);
      this.addBodyPart(this.visualRoot, beakGeo, beakMat, 0, 0.95, 0.44);
      this.addBodyPart(this.visualRoot, eyeGeo, eyeMat, -0.09, 0.99, 0.38);
      this.addBodyPart(this.visualRoot, eyeGeo, eyeMat, 0.09, 0.99, 0.38);

      // Iridescent hackle collar feathers
      const hackleGeo = this.trackGeometry(new THREE.ConeGeometry(0.075, 0.34, 5));
      const hackleMats = [emeraldMat, violetMat, copperMat, cyanCrystalMat];
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const spike = this.addBodyPart(
          this.visualRoot,
          hackleGeo,
          hackleMats[i % hackleMats.length],
          Math.sin(angle) * 0.22,
          0.78,
          0.16 + Math.cos(angle) * 0.18,
          true
        );
        spike.rotation.z = -Math.sin(angle) * 0.8;
        spike.rotation.x = Math.cos(angle) * 0.7;
      }

      // Iridescent rainbow-plumage tail fan (9 fanned feathers)
      const tailFeatherGeo = this.trackGeometry(new THREE.BoxGeometry(0.11, 0.025, 0.68));
      const rainbowMats = [
        emeraldMat,
        cyanCrystalMat,
        violetMat,
        magentaMat,
        copperMat,
        magentaMat,
        violetMat,
        cyanCrystalMat,
        emeraldMat,
      ];
      for (let i = 0; i < rainbowMats.length; i++) {
        const fan = (i - 4) * 0.22;
        const feather = this.addBodyPart(
          this.visualRoot,
          tailFeatherGeo,
          rainbowMats[i],
          Math.sin(fan) * 0.32,
          0.72 + Math.cos(fan) * 0.1,
          -0.46,
          true
        );
        feather.rotation.x = 0.65;
        feather.rotation.y = -fan * 0.85;
        feather.rotation.z = -fan * 0.45;
      }

      this.buildStandardWingPair(emeraldMat, violetMat, 0.66);

      // Floating spinning prism octahedra around wings
      this.prismOrbitGroup = new THREE.Group();
      this.prismOrbitGroup.position.set(0, 0.72, 0.02);
      const octGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.11, 0));
      const octColors: Array<[number, number]> = [
        [0x38bdf8, 0x0284c7],
        [0xa855f7, 0x7e22ce],
        [0x10b981, 0x047857],
        [0xf59e0b, 0xb45309],
        [0xec4899, 0xbe185d],
        [0x22d3ee, 0x0891b2],
      ];
      for (let i = 0; i < octColors.length; i++) {
        const ang = (i / octColors.length) * Math.PI * 2;
        const [col, em] = octColors[i];
        const octMat = this.createLambertMat(col, em, 0.65);
        this.prismOctaMats.push(octMat);
        const oct = this.addBodyPart(
          this.prismOrbitGroup,
          octGeo,
          octMat,
          Math.cos(ang) * 0.84,
          (i % 2 === 0 ? 1 : -1) * 0.16,
          Math.sin(ang) * 0.84,
          true
        );
        this.prismOctahedra.push(oct);
      }
      this.visualRoot.add(this.prismOrbitGroup);

      // Shimmering Prism Shield sphere (hidden until 70% / 35% thresholds)
      const shieldGeo = this.trackGeometry(new THREE.IcosahedronGeometry(0.95, 1));
      this.prismShieldMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.32,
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
      return;
    }

    if (this.breed === 'twin_roller') {
      const pearlMat = this.createLambertMat(0xf8fafc, 0x94a3b8, 0.2);
      const rubyMat = this.createLambertMat(
        twinIndex % 2 === 0 ? 0xe11d48 : 0xf43f5e,
        0x881337,
        0.35
      );
      const amberJetMat = this.createLambertMat(0xfbbf24, 0xf97316, 1.1, true, 0.86);

      this.addBodyPart(this.visualRoot, legGeo, legMat, -0.09, 0.21, 0);
      this.addBodyPart(this.visualRoot, legGeo, legMat, 0.09, 0.21, 0);

      const torsoGeo = this.trackGeometry(new THREE.SphereGeometry(0.24, 10, 8));
      torsoGeo.scale(0.88, 0.88, 1.38);
      this.addBodyPart(this.visualRoot, torsoGeo, pearlMat, 0, 0.56, 0);

      const breastGeo = this.trackGeometry(new THREE.SphereGeometry(0.18, 10, 8));
      this.addBodyPart(this.visualRoot, breastGeo, rubyMat, 0, 0.58, 0.16);

      const headGeo = this.trackGeometry(new THREE.SphereGeometry(0.14, 10, 8));
      this.addBodyPart(this.visualRoot, headGeo, pearlMat, 0, 0.84, 0.22);
      this.addBodyPart(this.visualRoot, beakGeo, beakMat, 0, 0.83, 0.36);
      this.addBodyPart(this.visualRoot, eyeGeo, eyeMat, -0.07, 0.86, 0.31);
      this.addBodyPart(this.visualRoot, eyeGeo, eyeMat, 0.07, 0.86, 0.31);

      // Sleek aerobatic twin-wing silhouettes + tail fin
      const mainSweepGeo = this.trackGeometry(new THREE.BoxGeometry(0.6, 0.036, 0.22));
      const subSweepGeo = this.trackGeometry(new THREE.BoxGeometry(0.42, 0.028, 0.15));
      const jetConeGeo = this.trackGeometry(new THREE.ConeGeometry(0.052, 0.42, 7));
      jetConeGeo.rotateX(-Math.PI / 2);

      for (const side of [-1, 1] as const) {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.2, 0.6, 0.04);

        const mainWing = new THREE.Mesh(mainSweepGeo, pearlMat);
        mainWing.position.set(side * 0.28, 0.04, -0.04);
        mainWing.rotation.y = -side * 0.26;
        pivot.add(mainWing);

        const subWing = new THREE.Mesh(subSweepGeo, rubyMat);
        subWing.position.set(side * 0.22, -0.08, -0.1);
        subWing.rotation.y = -side * 0.32;
        pivot.add(subWing);

        const jet = new THREE.Mesh(jetConeGeo, amberJetMat);
        jet.position.set(side * 0.46, 0.02, -0.28);
        jet.raycast = NOOP_RAYCAST;
        pivot.add(jet);
        this.jetTrails.push(jet);

        this.visualRoot.add(pivot);
        if (side < 0) this.leftWings.push(pivot);
        else this.rightWings.push(pivot);
      }

      const finGeo = this.trackGeometry(new THREE.BoxGeometry(0.032, 0.22, 0.26));
      const tailFin = this.addBodyPart(this.visualRoot, finGeo, rubyMat, 0, 0.72, -0.34, true);
      tailFin.rotation.x = -0.32;

      // Acrobat ribbon streamers
      const ribbonGeo = this.trackGeometry(new THREE.BoxGeometry(0.05, 0.018, 0.68));
      const leftRibbon = this.addBodyPart(
        this.visualRoot,
        ribbonGeo,
        amberJetMat,
        -0.38,
        0.58,
        -0.38,
        true
      );
      const rightRibbon = this.addBodyPart(
        this.visualRoot,
        ribbonGeo,
        amberJetMat,
        0.38,
        0.58,
        -0.38,
        true
      );
      this.ribbonStreamers.push(leftRibbon, rightRibbon);
      return;
    }

    // THE ARCHANGEL (Wave 36 Final Boss) — Towering Golden & Ivory Seraphim Pigeon
    const ivoryMat = this.createLambertMat(0xfefce8, 0xfef08a, 0.22);
    const bronzeTrimMat = this.createLambertMat(0x92400e, 0x451a03, 0.28);
    const holyGoldMat = this.createLambertMat(0xffd32a, 0xf59e0b, 0.8);
    const solarEyeMat = this.createLambertMat(0xfffbeb, 0xfef08a, 1.5);
    this.haloMat = holyGoldMat;

    this.addBodyPart(this.visualRoot, legGeo, holyGoldMat, -0.12, 0.22, 0);
    this.addBodyPart(this.visualRoot, legGeo, holyGoldMat, 0.12, 0.22, 0);

    const torsoGeo = this.trackGeometry(new THREE.SphereGeometry(0.34, 14, 12));
    torsoGeo.scale(0.98, 1.08, 1.32);
    this.addBodyPart(this.visualRoot, torsoGeo, ivoryMat, 0, 0.72, 0);

    // Gilded Seraphim breastplate & shoulder pauldrons
    const chestPlateGeo = this.trackGeometry(new THREE.SphereGeometry(0.25, 12, 10));
    chestPlateGeo.scale(1.05, 1.15, 0.8);
    this.addBodyPart(this.visualRoot, chestPlateGeo, holyGoldMat, 0, 0.76, 0.2);

    const pauldronGeo = this.trackGeometry(new THREE.SphereGeometry(0.14, 8, 8));
    pauldronGeo.scale(1.25, 0.85, 1.15);
    this.addBodyPart(this.visualRoot, pauldronGeo, holyGoldMat, -0.29, 0.92, 0.04, true);
    this.addBodyPart(this.visualRoot, pauldronGeo, holyGoldMat, 0.29, 0.92, 0.04, true);

    const headGeo = this.trackGeometry(new THREE.SphereGeometry(0.18, 12, 10));
    this.addBodyPart(this.visualRoot, headGeo, ivoryMat, 0, 1.14, 0.22);
    this.addBodyPart(this.visualRoot, beakGeo, holyGoldMat, 0, 1.12, 0.39);

    // Glowing solar eyes
    const solarEyeGeo = this.trackGeometry(new THREE.SphereGeometry(0.038, 8, 8));
    this.addBodyPart(this.visualRoot, solarEyeGeo, solarEyeMat, -0.095, 1.16, 0.34, true);
    this.addBodyPart(this.visualRoot, solarEyeGeo, solarEyeMat, 0.095, 1.16, 0.34, true);

    // Seraphim crown crest
    const crownCrestGeo = this.trackGeometry(new THREE.ConeGeometry(0.055, 0.24, 6));
    const crestCenter = this.addBodyPart(this.visualRoot, crownCrestGeo, holyGoldMat, 0, 1.36, 0.2, true);
    crestCenter.rotation.x = -0.2;

    // Multi-ring spinning golden halo (outer + 2 counter-rotating inner/tilted rings)
    const outerHaloGeo = this.trackGeometry(new THREE.TorusGeometry(0.42, 0.038, 8, 28));
    this.haloMesh = this.addBodyPart(
      this.visualRoot,
      outerHaloGeo,
      holyGoldMat,
      0,
      1.56,
      0.16,
      true
    );
    this.haloMesh.rotation.x = Math.PI / 2;

    const midHaloGeo = this.trackGeometry(new THREE.TorusGeometry(0.3, 0.024, 8, 22));
    const midRing = this.addBodyPart(this.haloMesh, midHaloGeo, solarEyeMat, 0, 0, 0, true);
    this.archangelHaloRings.push(midRing);

    const innerHaloGeo = this.trackGeometry(new THREE.TorusGeometry(0.52, 0.02, 6, 24));
    const innerRing = this.addBodyPart(this.haloMesh, innerHaloGeo, bronzeTrimMat, 0, 0, 0, true);
    this.archangelHaloRings.push(innerRing);

    const haloNodeGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.045, 0));
    for (let n = 0; n < 4; n++) {
      const ang = (n / 4) * Math.PI * 2;
      this.addBodyPart(
        this.haloMesh,
        haloNodeGeo,
        solarEyeMat,
        Math.cos(ang) * 0.42,
        Math.sin(ang) * 0.42,
        0,
        true
      );
    }

    // 4 Articulated Angelic Wings (2 upper + 2 lower Seraphim pairs)
    const primaryBladeGeo = this.trackGeometry(new THREE.BoxGeometry(0.92, 0.038, 0.28));
    const featherPlumeGeo = this.trackGeometry(new THREE.BoxGeometry(0.48, 0.028, 0.16));
    const lowerWingConfigs = [
      { y: 0.92, z: -0.04, span: 1.0 },
      { y: 0.68, z: -0.14, span: 0.82 },
    ];
    for (let i = 0; i < lowerWingConfigs.length; i++) {
      const cfg = lowerWingConfigs[i];
      for (const side of [-1, 1] as const) {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.26, cfg.y, cfg.z);

        const main = new THREE.Mesh(primaryBladeGeo, ivoryMat);
        main.scale.x = cfg.span;
        main.position.x = side * 0.44 * cfg.span;
        main.raycast = NOOP_RAYCAST;
        pivot.add(main);

        const goldEdge = new THREE.Mesh(featherPlumeGeo, holyGoldMat);
        goldEdge.position.set(side * 0.78 * cfg.span, 0.015, -0.05);
        goldEdge.rotation.y = -side * 0.22;
        goldEdge.raycast = NOOP_RAYCAST;
        pivot.add(goldEdge);

        this.visualRoot.add(pivot);
        if (side < 0) this.leftWings.push(pivot);
        else this.rightWings.push(pivot);
      }
    }

    // Large articulated Golden Greatsword held in right wing
    this.swordPivotGroup = new THREE.Group();
    this.swordPivotGroup.position.set(0.44, 0.84, 0.24);
    this.visualRoot.add(this.swordPivotGroup);

    this.swordBladeMat = this.createLambertMat(0xfef08a, 0xffd32a, 0.85);
    const gripGeo = this.trackGeometry(new THREE.CylinderGeometry(0.032, 0.036, 0.32, 8));
    this.addBodyPart(this.swordPivotGroup, gripGeo, bronzeTrimMat, 0, 0.02, 0, true);

    const pommelGeo = this.trackGeometry(new THREE.OctahedronGeometry(0.06, 0));
    this.addBodyPart(this.swordPivotGroup, pommelGeo, holyGoldMat, 0, -0.16, 0, true);

    const guardGeo = this.trackGeometry(new THREE.BoxGeometry(0.36, 0.055, 0.09));
    this.addBodyPart(this.swordPivotGroup, guardGeo, holyGoldMat, 0, 0.2, 0, true);

    const bladeGeo = this.trackGeometry(new THREE.BoxGeometry(0.11, 1.32, 0.036));
    this.addBodyPart(this.swordPivotGroup, bladeGeo, this.swordBladeMat, 0, 0.88, 0, true);

    const bladeTipGeo = this.trackGeometry(new THREE.ConeGeometry(0.075, 0.28, 4));
    const tipMesh = this.addBodyPart(
      this.swordPivotGroup,
      bladeTipGeo,
      this.swordBladeMat,
      0,
      1.68,
      0,
      true
    );
    tipMesh.rotation.y = Math.PI / 4;
  }

  private buildStandardWingPair(
    primaryMat: THREE.Material,
    tipMat: THREE.Material,
    yPos: number
  ): void {
    const wingGeo = this.trackGeometry(new THREE.BoxGeometry(0.52, 0.045, 0.28));
    const tipGeo = this.trackGeometry(new THREE.BoxGeometry(0.18, 0.038, 0.22));

    const leftPivot = new THREE.Group();
    leftPivot.position.set(-0.22, yPos, 0);
    const lMain = new THREE.Mesh(wingGeo, primaryMat);
    lMain.position.x = -0.26;
    const lTip = new THREE.Mesh(tipGeo, tipMat);
    lTip.position.x = -0.54;
    leftPivot.add(lMain, lTip);
    this.visualRoot.add(leftPivot);
    this.leftWings.push(leftPivot);

    const rightPivot = new THREE.Group();
    rightPivot.position.set(0.22, yPos, 0);
    const rMain = new THREE.Mesh(wingGeo, primaryMat);
    rMain.position.x = 0.26;
    const rTip = new THREE.Mesh(tipGeo, tipMat);
    rTip.position.x = 0.54;
    rightPivot.add(rMain, rTip);
    this.visualRoot.add(rightPivot);
    this.rightWings.push(rightPivot);
  }
}
