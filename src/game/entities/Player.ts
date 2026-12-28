import * as THREE from 'three';
import { DEFAULT_WARDROBE_LOADOUT, GameConfig } from '../config/GameConfig.js';
import { InputManager } from '../../engine/input/InputManager.js';
import { audioSynth } from '../../engine/audio/AudioSynth.js';
import { toColliderSet } from '../types/WorldTypes.js';
import type { ArenaBox, ColliderSet } from '../types/WorldTypes.js';
import { evalRampSurfaceY, getRampMeta, sampleRampSurfaceY } from '../world/AlleyLevel.js';
import type {
  CombatState,
  DamageResult,
  FizzPerkId,
  GameMode,
  IWeaponViewmodel,
  MovementEvents,
  ProjectileTarget,
  WardrobeFinish,
  WardrobeLoadout,
  WeaponActionCallbacks,
  WeaponSlot,
  WeaponUpgradeStats,
  WeaponViewmodelState,
} from '../types/CombatTypes.js';

const WEAPON_SLOT_ORDER: readonly WeaponSlot[] = [
  'popgun',
  'scatter',
  'seltzer',
  'glacier',
  'prism',
  'archangel',
  'shiv',
];

const SCATTER_PELLET_COUNT = 6;
const SCATTER_CONE_RAD = THREE.MathUtils.degToRad(3.0);
const SELTZER_BURST_SHOTS = 3;
const SELTZER_BURST_INTERVAL = 0.065;

export interface PlayerMovementEvents extends MovementEvents {
  onDiveBombSlam?: (pos: THREE.Vector3) => void;
  onAfterburnerBlast?: (pos: THREE.Vector3) => void;
}

export interface PlayerOptions {
  callbacks?: WeaponActionCallbacks;
  events?: PlayerMovementEvents;
  viewmodel?: IWeaponViewmodel;
}

export class Player {
  public position: THREE.Vector3 = new THREE.Vector3(0, GameConfig.player.cameraHeight, 0);
  public yaw: number = 0;
  public pitch: number = 0;
  public velocity: THREE.Vector3 = new THREE.Vector3();
  public isGrounded: boolean = true;

  // Combat State
  public gameMode: GameMode = 'survival';
  public weaponSlot: WeaponSlot = 'popgun';
  public unlockedBottles: Set<WeaponSlot> = new Set([
    'popgun',
    'shiv',
  ]);
  private lastBottleSlot: WeaponSlot = 'popgun';
  public hasCork: boolean = true;
  public isRushActive: boolean = false;
  public rushTimer: number = 0;
  public feathers: number = GameConfig.player.maxFeathers;
  public invulnTimer: number = 0;
  public fizzPressure: number = 100;
  public railgunCharge: number = 0;
  public isChargingRailgun: boolean = false;
  public wingGlideRemaining: number = GameConfig.player.wingGlideDuration;
  public isGliding: boolean = false;
  public focusSlowMoRemaining: number = GameConfig.player.focusSlowMoDuration;
  public isInfraredActive: boolean = false;
  public worldTimeScale: number = 1.0;
  private allowSlowMo: boolean = true;
  private weaponSwitchingBlocked: boolean = false;
  private explicitLaunchCapY: number = 0;
  public weaponUpgrades: WeaponUpgradeStats = { ...GameConfig.weaponUpgrades };
  public activePerks: Set<FizzPerkId> = new Set();
  public bottomlessFizzTimer: number = 0;
  public elevatedCampTimer: number = 0;
  public wardrobeFinish: WardrobeFinish = 'rosso';
  public wardrobeLoadout: WardrobeLoadout = { ...DEFAULT_WARDROBE_LOADOUT };

  // Viewmodel (Popgun & Toothpick fallback + optional external IWeaponViewmodel)
  public weaponPivot: THREE.Group;
  private popgunMesh: THREE.Group;
  private toothpickMesh: THREE.Group;
  private viewmodel: IWeaponViewmodel | null = null;
  private stabProgress: number = 0;
  private isStabbing: boolean = false;
  private canChainStab: boolean = false;
  private toothpickCooldownTimer: number = 0;
  private snapPopCooldownTimer: number = 0;
  private seltzerBurstRemaining: number = 0;
  private seltzerBurstTimer: number = 0;
  private groundFrictionMultiplier: number = 1.0;
  private userBaseFov: number = GameConfig.player.baseFov;
  private wasGliding: boolean = false;
  private consecutiveAwningBounces: number = 0;

  // Movement & Camera Feel State
  private headBobTimer: number = 0;
  private bobWeight: number = 0;
  private coyoteTimer: number = GameConfig.player.coyoteTime;
  private jumpBufferTimer: number = 0;
  private airFlapsRemaining: number = GameConfig.player.maxAirFlaps;
  private prevSpaceDown: boolean = false;

  private recoilPitch: number = 0;
  private killKickPitch: number = 0;
  private killKickRoll: number = 0;
  private stabKickPitch: number = 0;
  private landDipOffset: number = 0;
  private strafeTiltAngle: number = 0;

  // Momentum Crouch-Slide State
  public isSliding: boolean = false;
  private slideTimer: number = 0;
  private slideCooldownTimer: number = 0;
  private slideDirX: number = 0;
  private slideDirZ: number = -1;
  private slideEyeOffset: number = 0;
  private slideTiltAngle: number = 0;
  private prevSlideDown: boolean = false;

  // Skill Bhop & Air-Dodge State
  private landedTimer: number = 1.0;
  private timedBhopTimer: number = 0;
  private airDodgesRemaining: number = 1;
  private airDodgeTimer: number = 0;
  private airDodgeTilt: number = 0;
  private shivChargeCooldownTimer: number = 0;
  private shivChargeLungeTimer: number = 0;
  private isDiveBombing: boolean = false;
  private canalUpdraftCooldown: number = 0;

  // Core Refs & Callbacks
  private camera: THREE.PerspectiveCamera;
  private scene: THREE.Scene;
  private input: InputManager;
  private callbacks: WeaponActionCallbacks | null = null;
  private events: PlayerMovementEvents | null = null;
  private legacyOnFireCork: ((startPos: THREE.Vector3, direction: THREE.Vector3) => void) | null = null;
  private legacyOnToothpickStab: ((hitTarget: THREE.Object3D | null) => void) | null = null;

  // Body Hitbox Mesh (isolated in scene, not camera or level colliders)
  private bodyMesh: THREE.Mesh;
  private bodyGeometry: THREE.CylinderGeometry;
  private bodyMaterial: THREE.MeshBasicMaterial;
  private disposed: boolean = false;

  // Cached ColliderSet Conversion (zero per-frame Box3 allocations)
  private lastRawCollidersRef: THREE.Object3D[] | null = null;
  private lastRawCollidersLen: number = -1;
  private cachedColliderSet: ColliderSet | null = null;

  // Cached Floor Bounds from ColliderSet (zero hot-loop allocations)
  private lastFloorCheckColliderSet: ColliderSet | null = null;
  private lastFloorCheckBankLen: number = -1;
  private lastFloorCheckMoveLen: number = -1;
  private floorBoxes: THREE.Box3[] = [];
  private hasFloorBounds: boolean = false;
  private floorTopY: number = 0;

  // Pre-allocated Scratch Objects (zero hot-loop allocations)
  private static readonly MOBILE_AIM_ASSIST_CONE_RAD = THREE.MathUtils.degToRad(
    GameConfig.mobile.aimAssistConeDeg
  );
  private static readonly MOBILE_AIM_ASSIST_COS = Math.cos(
    THREE.MathUtils.degToRad(GameConfig.mobile.aimAssistConeDeg)
  );
  private static readonly MOBILE_AUTO_FIRE_COS = Math.cos(
    THREE.MathUtils.degToRad(3.2)
  );

  private readonly tmpDir: THREE.Vector3 = new THREE.Vector3();
  private readonly tmpOrigin: THREE.Vector3 = new THREE.Vector3();
  private readonly tmpRight: THREE.Vector3 = new THREE.Vector3();
  private readonly tmpUp: THREE.Vector3 = new THREE.Vector3();
  private readonly tmpConeDir: THREE.Vector3 = new THREE.Vector3();
  private mobileAssistTargets: THREE.Vector3[] = [];
  private mobileAssistTargetCount: number = 0;
  private mobileAimDragTimer: number = 0;
  private wasTouchMode: boolean = false;
  private readonly viewmodelState: WeaponViewmodelState = {
    hasCork: true,
    isRush: false,
    isStabbing: false,
    stabProgress: 0,
    moveSpeedRatio: 0,
    isGrounded: true,
    bobPhase: 0,
    fizzPressure: 1,
    railgunCharge: 0,
    isChargingRailgun: false,
    isGliding: false,
    wardrobeFinish: 'rosso',
    wardrobeLoadout: { ...DEFAULT_WARDROBE_LOADOUT },
    isInfraredActive: false,
    focusSlowMoRatio: 1,
    weaponSlot: 'popgun',
    isWingBraking: false,
  };

  constructor(
    camera: THREE.PerspectiveCamera,
    scene: THREE.Scene,
    input: InputManager,
    onFireCork: (startPos: THREE.Vector3, direction: THREE.Vector3) => void,
    onToothpickStab: (hitTarget: THREE.Object3D | null) => void,
    options?: PlayerOptions
  );
  constructor(
    camera: THREE.PerspectiveCamera,
    scene: THREE.Scene,
    input: InputManager,
    options: PlayerOptions
  );
  constructor(
    camera: THREE.PerspectiveCamera,
    scene: THREE.Scene,
    input: InputManager,
    callbacksOrOnFire:
      | ((startPos: THREE.Vector3, direction: THREE.Vector3) => void)
      | PlayerOptions,
    onToothpickStab?: (hitTarget: THREE.Object3D | null) => void,
    options?: PlayerOptions
  ) {
    this.camera = camera;
    this.scene = scene;
    this.input = input;

    this.wasTouchMode = this.isTouchMode();
    this.feathers = this.getMaxFeathers();
    this.focusSlowMoRemaining = this.getMaxFocusSlowMoDuration();

    let resolvedOptions: PlayerOptions | undefined;
    if (typeof callbacksOrOnFire === 'function') {
      this.legacyOnFireCork = callbacksOrOnFire;
      this.legacyOnToothpickStab = onToothpickStab ?? null;
      resolvedOptions = options;
      this.callbacks = options?.callbacks ?? null;
    } else {
      resolvedOptions = callbacksOrOnFire;
      this.callbacks = callbacksOrOnFire.callbacks ?? null;
    }

    this.events = resolvedOptions?.events ?? null;
    this.viewmodel = resolvedOptions?.viewmodel ?? null;

    // Lock Euler order to 'YXZ' so pitch/yaw/roll never gimbal-warp
    this.camera.rotation.order = 'YXZ';
    this.camera.position.copy(this.position);

    this.weaponPivot = new THREE.Group();
    this.camera.add(this.weaponPivot);
    if (this.camera.parent !== this.scene) {
      this.scene.add(this.camera);
    }

    this.popgunMesh = this.createPopgunMesh();
    this.toothpickMesh = this.createToothpickMesh();

    this.weaponPivot.add(this.popgunMesh);
    this.weaponPivot.add(this.toothpickMesh);

    // Invisible raycastable player body hitbox (placed in scene, not camera)
    this.bodyGeometry = new THREE.CylinderGeometry(
      GameConfig.player.playerRadius,
      GameConfig.player.playerRadius,
      GameConfig.player.bodyHeight,
      8
    );
    this.bodyMaterial = new THREE.MeshBasicMaterial({ visible: false });
    this.bodyMesh = new THREE.Mesh(this.bodyGeometry, this.bodyMaterial);
    this.bodyMesh.name = 'player_body_hitbox';
    this.bodyMesh.castShadow = false;
    this.bodyMesh.receiveShadow = false;
    this.scene.add(this.bodyMesh);
    this.syncBodyMesh();

    this.updateWeaponVisibility();

    // Bind left click to Shoot/Stab, right click to Railgun charge (or Shiv Charge in Classic/Rush)
    this.input.onShoot(() => {
      if (!this.disposed) {
        this.tryShoot();
      }
    });
    this.input.onAltFire(() => {
      if (!this.disposed) {
        this.handleAltFireStart();
      }
    });
    this.input.onAltFireRelease(() => {
      if (!this.disposed) {
        this.handleAltFireRelease();
      }
    });
  }

  public setBaseFov(fov: number): void {
    if (!Number.isFinite(fov)) return;
    this.userBaseFov = Math.max(
      GameConfig.player.minFov,
      Math.min(GameConfig.player.maxFov, fov)
    );
  }

  public getBaseFov(): number {
    return this.userBaseFov;
  }

  public setGameMode(mode: GameMode): void {
    this.gameMode = mode;
  }

  public setWardrobeFinish(finish: WardrobeFinish): void {
    this.wardrobeFinish = finish;
  }

  public setWardrobeLoadout(loadout: WardrobeLoadout): void {
    this.wardrobeLoadout = { ...loadout };
    this.viewmodelState.wardrobeLoadout = this.wardrobeLoadout;
    const vm = this.viewmodel as (IWeaponViewmodel & {
      applyWardrobeLoadout?: (loadout: WardrobeLoadout) => void;
    }) | null;
    vm?.applyWardrobeLoadout?.(this.wardrobeLoadout);
  }

  public setAllowSlowMo(allow: boolean): void {
    this.allowSlowMo = allow;
    if (!allow) {
      this.worldTimeScale = 1.0;
    }
  }

  public setWeaponSwitchingBlocked(blocked: boolean): void {
    this.weaponSwitchingBlocked = blocked;
  }

  public applyUpwardLaunch(velY: number): void {
    if (!Number.isFinite(velY)) return;
    this.velocity.y = Math.max(this.velocity.y, velY);
    this.explicitLaunchCapY = Math.max(this.explicitLaunchCapY, this.velocity.y);
    this.isGrounded = false;
    this.isDiveBombing = false;
  }

  public getWorldTimeScale(): number {
    if (!this.allowSlowMo) {
      this.worldTimeScale = 1.0;
    }
    return this.worldTimeScale;
  }

  public isTouchMode(): boolean {
    return this.input.isTouchDevice();
  }

  private getMaxFeathers(): number {
    return this.isTouchMode()
      ? GameConfig.mobile.maxFeathers
      : GameConfig.player.maxFeathers;
  }

  private getMaxFocusSlowMoDuration(): number {
    return this.isTouchMode()
      ? GameConfig.player.focusSlowMoDuration * GameConfig.mobile.focusSlowMoDurationMul
      : GameConfig.player.focusSlowMoDuration;
  }

  public setMobileAssistTargets(targets: readonly THREE.Vector3[]): void {
    if (this.disposed) return;
    let count = 0;
    for (let i = 0; i < targets.length; i++) {
      const src = targets[i];
      if (!src || !Number.isFinite(src.x) || !Number.isFinite(src.y) || !Number.isFinite(src.z)) {
        continue;
      }
      if (count >= this.mobileAssistTargets.length) {
        this.mobileAssistTargets.push(src.clone());
      } else {
        this.mobileAssistTargets[count].copy(src);
      }
      count++;
    }
    this.mobileAssistTargetCount = count;
  }

  public onKillFocusGain(
    amount: number = GameConfig.player.focusKillRechargeBonus
  ): void {
    if (this.disposed) return;
    const bonus = Math.max(0, amount) * this.weaponUpgrades.focusRechargeMult;
    this.focusSlowMoRemaining = Math.min(
      this.getMaxFocusSlowMoDuration(),
      this.focusSlowMoRemaining + bonus
    );
  }

  public refundFocusOnKill(
    amount: number = GameConfig.player.focusKillRechargeBonus
  ): void {
    this.onKillFocusGain(amount);
  }

  public resetWeaponUpgrades(): void {
    this.weaponUpgrades = { ...GameConfig.weaponUpgrades };
  }

  public get quickShivReady(): boolean {
    return (
      !this.disposed &&
      this.shivChargeCooldownTimer <= 0 &&
      (!this.isStabbing || this.canChainStab)
    );
  }

  public get hasOliveSkewerDash(): boolean {
    return this.activePerks.has('olive_skewer_dash');
  }

  public set hasOliveSkewerDash(enabled: boolean) {
    if (enabled) this.activePerks.add('olive_skewer_dash');
    else this.activePerks.delete('olive_skewer_dash');
  }

  public get hasWhirlwindCorkscrew(): boolean {
    return this.activePerks.has('whirlwind_corkscrew');
  }

  public set hasWhirlwindCorkscrew(enabled: boolean) {
    if (enabled) this.activePerks.add('whirlwind_corkscrew');
    else this.activePerks.delete('whirlwind_corkscrew');
  }

  public get hasMeteorDiveBomb(): boolean {
    return this.activePerks.has('meteor_dive_bomb');
  }

  public set hasMeteorDiveBomb(enabled: boolean) {
    if (enabled) this.activePerks.add('meteor_dive_bomb');
    else this.activePerks.delete('meteor_dive_bomb');
  }

  public get hasJetFizzAfterburner(): boolean {
    return this.activePerks.has('jet_fizz_afterburner');
  }

  public set hasJetFizzAfterburner(enabled: boolean) {
    const had = this.activePerks.has('jet_fizz_afterburner');
    if (enabled) {
      this.activePerks.add('jet_fizz_afterburner');
      if (!had) {
        this.airFlapsRemaining += 2;
      }
    } else {
      this.activePerks.delete('jet_fizz_afterburner');
      this.airFlapsRemaining = Math.min(this.airFlapsRemaining, GameConfig.player.maxAirFlaps);
    }
  }

  public get hasChronoPerch(): boolean {
    return this.activePerks.has('time_freeze_hang');
  }

  public set hasChronoPerch(enabled: boolean) {
    if (enabled) this.activePerks.add('time_freeze_hang');
    else this.activePerks.delete('time_freeze_hang');
  }

  public setPerks(perks: Iterable<FizzPerkId>): void {
    const hadAfterburner = this.hasJetFizzAfterburner;
    this.activePerks.clear();
    for (const perk of perks) {
      this.activePerks.add(perk);
    }
    if (!hadAfterburner && this.hasJetFizzAfterburner) {
      this.airFlapsRemaining += 2;
    } else if (hadAfterburner && !this.hasJetFizzAfterburner) {
      this.airFlapsRemaining = Math.min(this.airFlapsRemaining, GameConfig.player.maxAirFlaps);
    }
  }

  public resetPerks(): void {
    this.activePerks.clear();
    this.bottomlessFizzTimer = 0;
    this.isDiveBombing = false;
    this.airFlapsRemaining = Math.min(this.airFlapsRemaining, GameConfig.player.maxAirFlaps);
  }

  public resetShivCooldown(): void {
    this.shivChargeCooldownTimer = 0;
    this.toothpickCooldownTimer = 0;
    this.canChainStab = true;
  }

  public setGroundFrictionMultiplier(mult: number): void {
    if (!Number.isFinite(mult)) return;
    this.groundFrictionMultiplier = Math.max(0.05, Math.min(5.0, mult));
  }

  public getGroundFrictionMultiplier(): number {
    return this.groundFrictionMultiplier;
  }

  public unlockWeapon(slot: WeaponSlot): void {
    if (this.disposed) return;
    this.unlockedBottles.add(slot);
  }

  public isWeaponUnlocked(slot: WeaponSlot): boolean {
    return slot === 'shiv' || this.unlockedBottles.has(slot);
  }

  public getLoadoutSlots(): [WeaponSlot, WeaponSlot, WeaponSlot, 'shiv'] {
    return [
      this.unlockedBottles.has('archangel') ? 'archangel' : 'popgun',
      this.unlockedBottles.has('glacier') ? 'glacier' : 'scatter',
      this.unlockedBottles.has('prism') ? 'prism' : 'seltzer',
      'shiv',
    ];
  }

  public getUnlockedWeapons(): WeaponSlot[] {
    return WEAPON_SLOT_ORDER.filter((slot) => this.isWeaponUnlocked(slot));
  }

  public selectWeaponSlot(slot: WeaponSlot): boolean {
    if (this.disposed) return false;
    if (!this.isWeaponUnlocked(slot)) {
      return false;
    }
    if (this.weaponSlot !== slot) {
      this.seltzerBurstRemaining = 0;
      this.seltzerBurstTimer = 0;
    }
    this.weaponSlot = slot;
    if (slot === 'shiv') {
      this.isChargingRailgun = false;
      this.isInfraredActive = false;
      this.railgunCharge = 0;
    } else {
      this.lastBottleSlot = slot;
    }
    this.updateWeaponVisibility();
    return true;
  }

  public cycleWeaponSlot(step: number): WeaponSlot {
    const [slot0, slot1, slot2] = this.getLoadoutSlots();
    const gunSlots = [slot0, slot1, slot2].filter((slot) =>
      this.isWeaponUnlocked(slot)
    );
    if (gunSlots.length === 0) return this.weaponSlot;
    const curIdx = gunSlots.indexOf(this.weaponSlot);
    const dir = step >= 0 ? 1 : -1;
    let nextIdx: number;
    if (curIdx >= 0) {
      nextIdx = (curIdx + dir + gunSlots.length) % gunSlots.length;
    } else {
      const lastIdx = gunSlots.indexOf(this.lastBottleSlot);
      nextIdx =
        lastIdx >= 0
          ? (lastIdx + dir + gunSlots.length) % gunSlots.length
          : dir >= 0
            ? 0
            : gunSlots.length - 1;
    }
    const nextSlot = gunSlots[nextIdx];
    this.selectWeaponSlot(nextSlot);
    return nextSlot;
  }

  public toggleWeaponSlot(): void {
    if (this.disposed) return;
    if (this.weaponSlot === 'shiv') {
      const fallback =
        this.lastBottleSlot !== 'shiv' && this.unlockedBottles.has(this.lastBottleSlot)
          ? this.lastBottleSlot
          : 'popgun';
      this.selectWeaponSlot(fallback);
    } else {
      this.selectWeaponSlot('shiv');
    }
  }

  private getMaxAirFlaps(): number {
    return GameConfig.player.maxAirFlaps + (this.hasJetFizzAfterburner ? 2 : 0);
  }

  public applyWeaponUpgrade(patch: Partial<WeaponUpgradeStats>): void {
    if (patch.snapPopFireRateMult !== undefined && Number.isFinite(patch.snapPopFireRateMult)) {
      this.weaponUpgrades.snapPopFireRateMult = Math.max(0.1, patch.snapPopFireRateMult);
    }
    if (patch.snapPopSpreadCount !== undefined && Number.isFinite(patch.snapPopSpreadCount)) {
      this.weaponUpgrades.snapPopSpreadCount = Math.max(1, Math.round(patch.snapPopSpreadCount));
    }
    if (patch.railgunBoreMult !== undefined && Number.isFinite(patch.railgunBoreMult)) {
      this.weaponUpgrades.railgunBoreMult = Math.max(0.1, patch.railgunBoreMult);
    }
    if (patch.focusRechargeMult !== undefined && Number.isFinite(patch.focusRechargeMult)) {
      this.weaponUpgrades.focusRechargeMult = Math.max(0.1, patch.focusRechargeMult);
    }
    if (patch.snapPopBonusBounces !== undefined && Number.isFinite(patch.snapPopBonusBounces)) {
      this.weaponUpgrades.snapPopBonusBounces = Math.max(0, Math.round(patch.snapPopBonusBounces));
    }
    if (patch.coolerBlastMult !== undefined && Number.isFinite(patch.coolerBlastMult)) {
      this.weaponUpgrades.coolerBlastMult = Math.max(0.5, patch.coolerBlastMult);
    }
  }

  public getFocusSlowMoRatio(): number {
    return Math.max(
      0,
      Math.min(
        1,
        this.focusSlowMoRemaining / Math.max(0.01, this.getMaxFocusSlowMoDuration())
      )
    );
  }

  public refundFizz(amount: number): void {
    if (this.disposed || !Number.isFinite(amount) || amount <= 0) return;
    this.fizzPressure = Math.max(0, Math.min(100, this.fizzPressure + amount));
    this.hasCork = this.fizzPressure > 0;
    if (this.isRushActive && this.fizzPressure >= GameConfig.combat.snapPopCost) {
      this.isRushActive = false;
      this.rushTimer = 0;
      this.isStabbing = false;
      this.stabProgress = 0;
      this.toothpickMesh.position.z = -0.38;
      this.updateWeaponVisibility();
      this.viewmodel?.triggerReloadPop();
      this.callbacks?.onRushEnd?.();
    } else {
      this.updateWeaponVisibility();
    }
  }

  private createPopgunMesh(): THREE.Group {
    const group = new THREE.Group();
    const barrelGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.45, 8);
    barrelGeo.rotateX(Math.PI / 2);
    const barrelMat = new THREE.MeshLambertMaterial({ color: 0x8b5a2b });
    const barrel = new THREE.Mesh(barrelGeo, barrelMat);

    const ringGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.06, 8);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshLambertMaterial({ color: 0xf1c40f });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.z = -0.22;

    group.add(barrel);
    group.add(ring);
    group.position.set(0.22, -0.2, -0.45);
    return group;
  }

  private createToothpickMesh(): THREE.Group {
    const group = new THREE.Group();
    const pickGeo = new THREE.ConeGeometry(0.018, 0.5, 6);
    pickGeo.rotateX(-Math.PI / 2);
    const pickMat = new THREE.MeshLambertMaterial({ color: GameConfig.colors.toothpick });
    const pick = new THREE.Mesh(pickGeo, pickMat);

    group.add(pick);
    group.position.set(0.18, -0.16, -0.38);
    return group;
  }

  public setViewmodel(vm: IWeaponViewmodel): void {
    this.viewmodel = vm;
    this.updateWeaponVisibility();
  }

  private updateWeaponVisibility(): void {
    if (this.viewmodel) {
      this.popgunMesh.visible = false;
      this.toothpickMesh.visible = false;
      return;
    }
    const showToothpick =
      this.isRushActive || this.isStabbing || this.weaponSlot === 'shiv';
    this.popgunMesh.visible = !showToothpick && this.hasCork;
    this.toothpickMesh.visible = showToothpick;
  }

  private syncBodyMesh(): void {
    const footY = this.position.y - GameConfig.player.cameraHeight;
    this.bodyMesh.position.set(
      this.position.x,
      footY + GameConfig.player.bodyHeight * 0.5,
      this.position.z
    );
    this.bodyMesh.updateMatrixWorld(true);
  }

  private resolveColliderSet(input: ColliderSet | THREE.Object3D[]): ColliderSet {
    if (!Array.isArray(input)) {
      return input;
    }
    if (
      this.cachedColliderSet !== null &&
      this.lastRawCollidersRef === input &&
      this.lastRawCollidersLen === input.length
    ) {
      return this.cachedColliderSet;
    }
    this.lastRawCollidersRef = input;
    this.lastRawCollidersLen = input.length;
    this.cachedColliderSet = toColliderSet(input);
    return this.cachedColliderSet;
  }

  private updateFloorBounds(colliderSet: ColliderSet): void {
    const bankWalls = colliderSet.bankWalls;
    const moveColliders = colliderSet.moveColliders;
    if (
      this.lastFloorCheckColliderSet === colliderSet &&
      this.lastFloorCheckBankLen === bankWalls.length &&
      this.lastFloorCheckMoveLen === moveColliders.length
    ) {
      return;
    }

    this.lastFloorCheckColliderSet = colliderSet;
    this.lastFloorCheckBankLen = bankWalls.length;
    this.lastFloorCheckMoveLen = moveColliders.length;
    this.floorBoxes.length = 0;
    this.hasFloorBounds = false;
    this.floorTopY = 0;

    const seen = new Set<THREE.Object3D>();
    const collectFloorsIn = (list: THREE.Object3D[]): void => {
      for (let i = 0; i < list.length; i++) {
        const obj = list[i];
        if (!obj.userData?.isFloor || seen.has(obj)) continue;
        seen.add(obj);
        obj.updateWorldMatrix(true, true);
        const box = new THREE.Box3().setFromObject(obj);
        if (!box.isEmpty()) {
          this.floorBoxes.push(box);
          if (!this.hasFloorBounds || box.max.y > this.floorTopY) {
            this.floorTopY = box.max.y;
          }
          this.hasFloorBounds = true;
        }
      }
    };

    collectFloorsIn(bankWalls);
    collectFloorsIn(moveColliders);
  }

  private canAffordRailgun(): boolean {
    return (
      this.bottomlessFizzTimer > 0 ||
      this.fizzPressure >= GameConfig.combat.railgunFizzCost
    );
  }

  private handleAltFireStart(): void {
    if (this.disposed) return;
    if (this.gameMode === 'classic' || this.isRushActive) {
      this.tryShivCharge();
      return;
    }
    if (this.weaponSlot === 'shiv') {
      const fallback =
        this.lastBottleSlot !== 'shiv' && this.unlockedBottles.has(this.lastBottleSlot)
          ? this.lastBottleSlot
          : 'popgun';
      this.selectWeaponSlot(fallback);
    }
    if (this.canAffordRailgun()) {
      this.isChargingRailgun = true;
      this.isInfraredActive = true;
      this.railgunCharge = Math.max(this.railgunCharge, 0.05);
    }
  }

  private handleAltFireRelease(): void {
    if (this.disposed || (!this.isChargingRailgun && !this.isInfraredActive)) return;
    if (
      this.isChargingRailgun &&
      this.railgunCharge >= GameConfig.combat.railgunMinCharge &&
      this.canAffordRailgun()
    ) {
      this.fireRailgun();
      return;
    }
    // Releasing RMB before minCharge cancels aim/charge cleanly at zero fizz cost
    this.isChargingRailgun = false;
    this.isInfraredActive = false;
    this.railgunCharge = 0;
  }

  private enterOverdrive(): void {
    const wasRushing = this.isRushActive;
    this.hasCork = false;
    this.isRushActive = true;
    this.rushTimer = GameConfig.combat.rushDuration;
    this.isChargingRailgun = false;
    this.isInfraredActive = false;
    this.railgunCharge = 0;
    this.seltzerBurstRemaining = 0;
    this.seltzerBurstTimer = 0;
    this.updateWeaponVisibility();
    if (!wasRushing) {
      this.callbacks?.onRushStart?.();
    }
  }

  private fireRailgun(): void {
    if (!this.canAffordRailgun()) {
      this.isChargingRailgun = false;
      this.isInfraredActive = false;
      this.railgunCharge = 0;
      return;
    }
    const railCost =
      this.bottomlessFizzTimer > 0 ? 0 : GameConfig.combat.railgunFizzCost;
    this.fizzPressure = Math.max(0, this.fizzPressure - railCost);
    this.hasCork = this.fizzPressure > 0;
    this.isChargingRailgun = false;
    this.isInfraredActive = false;
    this.railgunCharge = 0;
    this.recoilPitch = Math.min(0.14, this.recoilPitch + 0.085);
    this.viewmodel?.triggerFireKick();

    this.camera.updateMatrixWorld();
    this.camera.getWorldDirection(this.tmpDir);
    this.tmpOrigin.copy(this.camera.position).addScaledVector(this.tmpDir, 0.4);

    if (this.callbacks) {
      this.callbacks.onFireCork(this.tmpOrigin.clone(), this.tmpDir.clone(), 'railgun');
    } else if (this.legacyOnFireCork) {
      this.legacyOnFireCork(this.tmpOrigin.clone(), this.tmpDir.clone());
    }

    if (this.fizzPressure <= 0) {
      // Zero IN_FLIGHT dead-clicks: immediately enter Toothpick Overdrive when tank hits 0
      this.enterOverdrive();
    } else {
      this.updateWeaponVisibility();
    }
  }

  public tryShoot(): boolean {
    if (this.disposed) return false;

    if (this.isRushActive || this.weaponSlot === 'shiv') {
      const canStab = !this.isStabbing || this.canChainStab;
      if (canStab && this.toothpickCooldownTimer <= 0) {
        this.isStabbing = true;
        this.stabProgress = 0;
        this.canChainStab = false;
        this.toothpickCooldownTimer = GameConfig.combat.toothpickCooldown;
        this.stabKickPitch = -0.035;
        this.updateWeaponVisibility();

        // Forward horizontal lunge micro-impulse along look heading
        const fwdX = -Math.sin(this.yaw);
        const fwdZ = -Math.cos(this.yaw);
        const lungeMul = this.hasOliveSkewerDash ? 2.0 : 1.0;
        this.velocity.x += fwdX * GameConfig.player.lungeImpulse * lungeMul;
        this.velocity.z += fwdZ * GameConfig.player.lungeImpulse * lungeMul;
        if (this.hasOliveSkewerDash) {
          this.shivChargeLungeTimer = Math.max(this.shivChargeLungeTimer, 0.22);
        }

        this.viewmodel?.triggerStab();

        this.camera.updateMatrixWorld();
        this.camera.getWorldDirection(this.tmpDir);
        this.tmpOrigin.copy(this.camera.position);

        const isWhirlwind =
          this.hasWhirlwindCorkscrew && (this.isSliding || !this.isGrounded);

        if (this.callbacks) {
          this.callbacks.onToothpickStab(
            this.tmpOrigin.clone(),
            this.tmpDir.clone(),
            isWhirlwind
          );
        } else {
          audioSynth.playToothpickStab();
          if (this.legacyOnToothpickStab) {
            this.legacyOnToothpickStab(null);
          }
        }
        return true;
      }
      return false;
    }

    if (this.gameMode === 'classic') {
      if (this.hasCork) {
        this.hasCork = false;
        this.fizzPressure = 0;
        this.updateWeaponVisibility();
        this.triggerFireRecoil();
        this.viewmodel?.triggerFireKick();

        this.camera.updateMatrixWorld();
        this.camera.getWorldDirection(this.tmpDir);
        this.tmpOrigin.copy(this.camera.position).addScaledVector(this.tmpDir, 0.4);

        if (this.callbacks) {
          this.callbacks.onFireCork(this.tmpOrigin.clone(), this.tmpDir.clone(), 'classic');
        } else if (this.legacyOnFireCork) {
          this.legacyOnFireCork(this.tmpOrigin.clone(), this.tmpDir.clone());
        }
        return true;
      }
      return false;
    }

    // Survival Mode: Dual-Function Champagne Popgun (hold RMB to aim/charge, click LMB to fire Railgun)
    if (this.isChargingRailgun || (this.input.isRightMouseDown() && this.canAffordRailgun())) {
      if (
        this.isChargingRailgun &&
        this.railgunCharge >= GameConfig.combat.railgunMinCharge &&
        this.canAffordRailgun()
      ) {
        this.fireRailgun();
        return true;
      }
      return false;
    }

    return this.tryFireSnapPop();
  }

  private getPrimaryFireCooldown(): number {
    switch (this.weaponSlot) {
      case 'scatter':
        return 0.55;
      case 'seltzer':
        return 0.42;
      case 'glacier':
        return 0.28;
      case 'prism':
        return 0.32;
      case 'archangel':
        return 0.45;
      default:
        return GameConfig.combat.snapPopCooldown;
    }
  }

  private fireSingleSeltzerShot(): void {
    this.recoilPitch = Math.min(0.12, this.recoilPitch + 0.024);
    this.viewmodel?.triggerFireKick();
    this.camera.updateMatrixWorld();
    this.camera.getWorldDirection(this.tmpDir);
    this.tmpOrigin.copy(this.camera.position).addScaledVector(this.tmpDir, 0.4);
    if (this.callbacks) {
      this.callbacks.onFireCork(this.tmpOrigin.clone(), this.tmpDir.clone(), 'seltzer');
    } else if (this.legacyOnFireCork) {
      this.legacyOnFireCork(this.tmpOrigin.clone(), this.tmpDir.clone());
    }
  }

  public tryFireSnapPop(): boolean {
    if (
      this.disposed ||
      this.isRushActive ||
      this.weaponSlot === 'shiv' ||
      this.isChargingRailgun ||
      this.gameMode === 'classic'
    ) {
      return false;
    }

    if (
      this.fizzPressure > 0 &&
      this.snapPopCooldownTimer <= 0 &&
      this.seltzerBurstRemaining <= 0
    ) {
      const snapCost =
        this.bottomlessFizzTimer > 0 ? 0 : GameConfig.combat.snapPopCost;
      this.fizzPressure = Math.max(0, this.fizzPressure - snapCost);
      this.snapPopCooldownTimer =
        this.getPrimaryFireCooldown() /
        Math.max(0.1, this.weaponUpgrades.snapPopFireRateMult);
      this.isChargingRailgun = false;
      this.isInfraredActive = false;
      this.railgunCharge = 0;

      if (this.weaponSlot === 'seltzer') {
        this.fireSingleSeltzerShot();
        this.seltzerBurstRemaining = SELTZER_BURST_SHOTS - 1;
        this.seltzerBurstTimer = SELTZER_BURST_INTERVAL;
        this.hasCork = true;
        this.updateWeaponVisibility();
        return true;
      }

      this.triggerFireRecoil();
      this.viewmodel?.triggerFireKick();

      this.camera.updateMatrixWorld();
      this.camera.getWorldDirection(this.tmpDir);
      this.tmpOrigin.copy(this.camera.position).addScaledVector(this.tmpDir, 0.4);

      if (this.weaponSlot === 'scatter') {
        this.tmpRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
        this.tmpUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
        const tanCone = Math.tan(SCATTER_CONE_RAD);
        for (let i = 0; i < SCATTER_PELLET_COUNT; i++) {
          if (i === 0) {
            this.tmpConeDir.copy(this.tmpDir);
          } else {
            const angle = ((i - 1) * Math.PI * 2) / (SCATTER_PELLET_COUNT - 1);
            this.tmpConeDir
              .copy(this.tmpDir)
              .addScaledVector(this.tmpRight, Math.cos(angle) * tanCone)
              .addScaledVector(this.tmpUp, Math.sin(angle) * tanCone)
              .normalize();
          }
          if (this.callbacks) {
            this.callbacks.onFireCork(
              this.tmpOrigin.clone(),
              this.tmpConeDir.clone(),
              'scatter'
            );
          } else if (this.legacyOnFireCork) {
            this.legacyOnFireCork(this.tmpOrigin.clone(), this.tmpConeDir.clone());
          }
        }
      } else {
        const fireMode: 'snap' | 'glacier' | 'prism' | 'archangel' =
          this.weaponSlot === 'glacier'
            ? 'glacier'
            : this.weaponSlot === 'prism'
              ? 'prism'
              : this.weaponSlot === 'archangel'
                ? 'archangel'
                : 'snap';
        const spreadCount = Math.max(
          1,
          Math.round(this.weaponUpgrades.snapPopSpreadCount)
        );
        if (this.callbacks) {
          if (spreadCount === 1) {
            this.callbacks.onFireCork(
              this.tmpOrigin.clone(),
              this.tmpDir.clone(),
              fireMode
            );
          } else {
            const stepRad = 0.032;
            const halfSpan = (spreadCount - 1) * stepRad * 0.5;
            for (let i = 0; i < spreadCount; i++) {
              const angle = i * stepRad - halfSpan;
              const shotDir = this.tmpDir.clone();
              if (angle !== 0) {
                const cosA = Math.cos(angle);
                const sinA = Math.sin(angle);
                const nx = shotDir.x * cosA - shotDir.z * sinA;
                const nz = shotDir.x * sinA + shotDir.z * cosA;
                shotDir.x = nx;
                shotDir.z = nz;
                shotDir.normalize();
              }
              this.callbacks.onFireCork(this.tmpOrigin.clone(), shotDir, fireMode);
            }
          }
        } else if (this.legacyOnFireCork) {
          this.legacyOnFireCork(this.tmpOrigin.clone(), this.tmpDir.clone());
        }
      }

      if (this.fizzPressure <= 0) {
        this.enterOverdrive();
      } else {
        this.hasCork = true;
        this.updateWeaponVisibility();
      }
      return true;
    }

    return false;
  }

  public tryShivCharge(): boolean {
    const canStab = !this.isStabbing || this.canChainStab;
    if (this.disposed || !canStab || this.shivChargeCooldownTimer > 0) {
      return false;
    }

    this.isStabbing = true;
    this.stabProgress = 0;
    this.canChainStab = false;
    this.shivChargeCooldownTimer = GameConfig.player.quickShivCooldown;
    this.shivChargeLungeTimer = 0.22;
    this.toothpickCooldownTimer = Math.max(
      this.toothpickCooldownTimer,
      GameConfig.player.quickShivCooldown
    );
    this.stabKickPitch = -0.048;
    this.updateWeaponVisibility();

    // Directional horizontal burst along aim heading (capped at max momentum speed)
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const lungeMul = this.hasOliveSkewerDash ? 2.0 : 1.0;
    const impulse = GameConfig.player.shivChargeImpulse * lungeMul;
    this.velocity.x += fwdX * impulse;
    this.velocity.z += fwdZ * impulse;

    const horizCap =
      GameConfig.player.baseSpeed * GameConfig.player.maxMomentumSpeedMul * lungeMul;
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (horizSpeed > horizCap) {
      const scale = horizCap / horizSpeed;
      this.velocity.x *= scale;
      this.velocity.z *= scale;
    }

    if (!this.isGrounded && !this.isGliding && this.velocity.y < -1.5) {
      this.velocity.y = -1.5;
    }

    this.viewmodel?.triggerStab();

    this.camera.updateMatrixWorld();
    this.camera.getWorldDirection(this.tmpDir);
    this.tmpOrigin.copy(this.camera.position);

    const isWhirlwind =
      this.hasWhirlwindCorkscrew && (this.isSliding || !this.isGrounded);

    if (this.callbacks) {
      this.callbacks.onToothpickStab(
        this.tmpOrigin.clone(),
        this.tmpDir.clone(),
        isWhirlwind
      );
    } else {
      audioSynth.playToothpickStab();
      if (this.legacyOnToothpickStab) {
        this.legacyOnToothpickStab(null);
      }
    }
    return true;
  }

  public triggerFireRecoil(): void {
    this.recoilPitch = Math.min(0.12, this.recoilPitch + 0.045);
  }

  public triggerKillKick(isBankShot: boolean = false): void {
    this.killKickPitch = isBankShot ? 0.055 : 0.032;
    this.killKickRoll = isBankShot ? 0.045 : 0.022;
  }

  public onCorkMissed(): void {
    this.enterOverdrive();
  }

  public reloadInstant(): void {
    const wasRushing = this.isRushActive;
    this.fizzPressure = 100;
    this.hasCork = true;
    this.isRushActive = false;
    this.rushTimer = 0;
    this.isChargingRailgun = false;
    this.isInfraredActive = false;
    this.railgunCharge = 0;
    this.seltzerBurstRemaining = 0;
    this.seltzerBurstTimer = 0;
    this.isStabbing = false;
    this.stabProgress = 0;
    this.toothpickMesh.position.z = -0.38;
    this.updateWeaponVisibility();
    this.viewmodel?.triggerReloadPop();
    if (wasRushing) {
      this.callbacks?.onRushEnd?.();
    }
  }

  public takeDamage(): boolean;
  public takeDamage(damage: number, isRicochet: boolean): DamageResult;
  public takeDamage(damage?: number, isRicochet?: boolean): boolean | DamageResult {
    const isLegacyCall = damage === undefined;
    if (this.invulnTimer > 0 || this.feathers <= 0) {
      return isLegacyCall ? false : { killed: false, armorBroken: false };
    }

    let killed = false;
    let armorBroken = false;

    // Fair Chaos: cap any enemy hit at 1 Feather max (even in Classic One-in-the-Chamber so you don't get instant-wiped)
    const effectiveDamage = damage ?? GameConfig.combat.directDamage;
    if (effectiveDamage > 0 || isRicochet) {
      this.feathers = Math.max(0, this.feathers - 1);
      armorBroken = true;
      killed = this.feathers <= 0;
    }

    this.invulnTimer =
      this.gameMode === 'classic'
        ? Math.max(1.35, GameConfig.player.invulnDuration)
        : GameConfig.player.invulnDuration;

    if (isLegacyCall || !this.callbacks) {
      audioSynth.playFeatherBreak();
    }

    if (isLegacyCall) {
      return killed;
    }
    return { killed, armorBroken };
  }

  public getCombatState(): CombatState {
    if (this.hasCork) return 'LOADED';
    if (this.isRushActive) return 'RUSH';
    return 'IN_FLIGHT';
  }

  public getPosition(out?: THREE.Vector3): THREE.Vector3 {
    return (out ?? new THREE.Vector3()).copy(this.position);
  }

  public getHeadPosition(out?: THREE.Vector3): THREE.Vector3 {
    return (out ?? new THREE.Vector3()).copy(this.camera.position);
  }

  public getBodyTarget(onHit: ProjectileTarget['onHit']): ProjectileTarget {
    return {
      id: 'player',
      mesh: this.bodyMesh,
      getTargetCenter: (out: THREE.Vector3) => out.copy(this.bodyMesh.position),
      isAlive: () => this.feathers > 0,
      onHit,
    };
  }

  public resetForRespawn(spawnPos: THREE.Vector3): void {
    this.position.set(
      spawnPos.x,
      spawnPos.y + GameConfig.player.cameraHeight,
      spawnPos.z
    );
    this.velocity.set(0, 0, 0);
    this.isGrounded = true;
    this.coyoteTimer = GameConfig.player.coyoteTime;
    this.jumpBufferTimer = 0;
    this.airFlapsRemaining = GameConfig.player.maxAirFlaps;
    this.prevSpaceDown = false;
    this.wasTouchMode = this.isTouchMode();
    this.feathers = this.getMaxFeathers();
    this.invulnTimer = 0;
    this.toothpickCooldownTimer = 0;
    this.recoilPitch = 0;
    this.killKickPitch = 0;
    this.killKickRoll = 0;
    this.stabKickPitch = 0;
    this.landDipOffset = 0;
    this.strafeTiltAngle = 0;
    this.isSliding = false;
    this.slideTimer = 0;
    this.slideCooldownTimer = 0;
    this.slideEyeOffset = 0;
    this.slideTiltAngle = 0;
    this.prevSlideDown = false;
    this.landedTimer = 1.0;
    this.timedBhopTimer = 0;
    this.airDodgesRemaining = 1;
    this.airDodgeTimer = 0;
    this.airDodgeTilt = 0;
    this.shivChargeCooldownTimer = 0;
    this.shivChargeLungeTimer = 0;
    this.canalUpdraftCooldown = 0;
    this.isStabbing = false;
    this.stabProgress = 0;
    this.snapPopCooldownTimer = 0;
    this.seltzerBurstRemaining = 0;
    this.seltzerBurstTimer = 0;
    this.groundFrictionMultiplier = 1.0;
    this.wingGlideRemaining = GameConfig.player.wingGlideDuration;
    this.isGliding = false;
    this.wasGliding = false;
    this.focusSlowMoRemaining = this.getMaxFocusSlowMoDuration();
    this.mobileAimDragTimer = 0;
    this.isInfraredActive = false;
    this.worldTimeScale = 1.0;
    this.weaponSwitchingBlocked = false;
    this.explicitLaunchCapY = 0;
    this.resetWeaponUpgrades();
    this.resetPerks();
    this.weaponSlot = 'popgun';
    this.lastBottleSlot = 'popgun';
    this.canChainStab = false;
    this.isDiveBombing = false;
    this.airFlapsRemaining = this.getMaxAirFlaps();
    this.consecutiveAwningBounces = 0;
    this.elevatedCampTimer = 0;
    this.bobWeight = 0;
    this.reloadInstant();
    this.syncBodyMesh();
    this.camera.position.copy(this.position);
    this.camera.rotation.z = 0;
    if (Math.abs(this.camera.fov - this.userBaseFov) > 1e-4) {
      this.camera.fov = this.userBaseFov;
      this.camera.updateProjectionMatrix();
    }
  }

  public update(dt: number, levelColliders: ColliderSet | THREE.Object3D[]): void {
    if (this.disposed) return;

    const clampedDt = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.1)) : 0;

    const touchMode = this.isTouchMode();
    if (touchMode && !this.wasTouchMode) {
      this.wasTouchMode = true;
      if (this.feathers === GameConfig.player.maxFeathers) {
        this.feathers = this.getMaxFeathers();
      }
      if (this.focusSlowMoRemaining >= GameConfig.player.focusSlowMoDuration - 1e-4) {
        this.focusSlowMoRemaining = this.getMaxFocusSlowMoDuration();
      }
    }

    // 1. Mouse / Touch Look (zoom-matched sensitivity when FOV narrows during Railgun aim)
    const { dx, dy } = this.input.consumeDeltas();
    let zoomSensScale = 1.0;
    if (this.camera.fov < this.userBaseFov && this.userBaseFov > 1) {
      zoomSensScale =
        Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5)) /
        Math.tan(THREE.MathUtils.degToRad(this.userBaseFov * 0.5));
    }
    const effectiveSensitivity = GameConfig.player.mouseSensitivity * zoomSensScale;
    this.yaw -= dx * effectiveSensitivity;
    this.pitch -= dy * effectiveSensitivity;
    const maxPitch = Math.PI / 2.2;
    this.pitch = Math.max(-maxPitch, Math.min(maxPitch, this.pitch));

    if (Math.abs(dx) > 1e-4 || Math.abs(dy) > 1e-4) {
      this.mobileAimDragTimer = 0.06;
    } else if (this.mobileAimDragTimer > 0) {
      this.mobileAimDragTimer = Math.max(0, this.mobileAimDragTimer - clampedDt);
    }

    if (touchMode && this.mobileAimDragTimer > 0) {
      this.applyMobileAimAssist(clampedDt);
    }

    // 2. Combat & Cooldown Timers
    if (this.isRushActive) {
      this.rushTimer -= clampedDt;
      if (this.rushTimer <= 0) {
        this.reloadInstant();
      }
    }

    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - clampedDt);
    }

    if (this.toothpickCooldownTimer > 0) {
      this.toothpickCooldownTimer = Math.max(0, this.toothpickCooldownTimer - clampedDt);
    }

    if (this.snapPopCooldownTimer > 0) {
      this.snapPopCooldownTimer = Math.max(0, this.snapPopCooldownTimer - clampedDt);
    }

    if (this.bottomlessFizzTimer > 0) {
      this.bottomlessFizzTimer = Math.max(0, this.bottomlessFizzTimer - clampedDt);
    }

    if (
      this.seltzerBurstRemaining > 0 &&
      !this.isRushActive &&
      this.gameMode !== 'classic'
    ) {
      this.seltzerBurstTimer -= clampedDt;
      while (this.seltzerBurstTimer <= 0 && this.seltzerBurstRemaining > 0) {
        this.seltzerBurstRemaining -= 1;
        this.seltzerBurstTimer += SELTZER_BURST_INTERVAL;
        this.fireSingleSeltzerShot();
        if (this.seltzerBurstRemaining === 0 && this.fizzPressure <= 0) {
          this.enterOverdrive();
          break;
        }
      }
    }

    // Compact 4-slot arcade switching ([1]..[3] guns, [4]/[Q] Shiv; wheel cycles guns only)
    const loadoutSlots = this.getLoadoutSlots();
    if (this.weaponSwitchingBlocked) {
      this.input.consumeKeyPress('Digit1');
      this.input.consumeKeyPress('Digit2');
      this.input.consumeKeyPress('Digit3');
      this.input.consumeKeyPress('Digit4');
    } else if (this.input.consumeKeyPress('Digit1')) {
      this.selectWeaponSlot(loadoutSlots[0]);
    } else if (this.input.consumeKeyPress('Digit2')) {
      if (this.isWeaponUnlocked(loadoutSlots[1])) {
        this.selectWeaponSlot(loadoutSlots[1]);
      }
    } else if (this.input.consumeKeyPress('Digit3')) {
      if (this.isWeaponUnlocked(loadoutSlots[2])) {
        this.selectWeaponSlot(loadoutSlots[2]);
      }
    } else if (this.input.consumeKeyPress('Digit4')) {
      this.toggleWeaponSlot();
    } else if (this.input.consumeKeyPress('Digit5')) {
      this.selectWeaponSlot('prism');
    } else if (this.input.consumeKeyPress('Digit6')) {
      this.selectWeaponSlot('archangel');
    } else if (this.input.consumeKeyPress('Digit7')) {
      this.selectWeaponSlot('shiv');
    }

    const wheelDelta = this.input.consumeWheelDelta();
    if (this.input.consumeKeyPress('KeyQ')) {
      this.toggleWeaponSlot();
    } else if (wheelDelta !== 0) {
      this.cycleWeaponSlot(wheelDelta > 0 ? 1 : -1);
    }

    // Railgun charge progression + Prada Infrared + instant melee shortcut (F / V / E / Middle Mouse)
    if (this.gameMode === 'survival' && !this.isRushActive && this.canAffordRailgun()) {
      if (this.input.isRightMouseDown()) {
        if (this.weaponSlot === 'shiv') {
          const fallback =
            this.lastBottleSlot !== 'shiv' && this.unlockedBottles.has(this.lastBottleSlot)
              ? this.lastBottleSlot
              : 'popgun';
          this.selectWeaponSlot(fallback);
        }
        this.isChargingRailgun = true;
        this.isInfraredActive = true;
        this.railgunCharge = Math.min(
          1.0,
          this.railgunCharge + clampedDt / GameConfig.combat.railgunChargeTime
        );
      } else if (this.isChargingRailgun || this.isInfraredActive) {
        this.handleAltFireRelease();
      }
    } else {
      this.isChargingRailgun = false;
      this.isInfraredActive = false;
      this.railgunCharge = 0;
    }

    if (
      this.input.consumeKeyPress('KeyF') ||
      this.input.consumeKeyPress('KeyV') ||
      this.input.consumeKeyPress('KeyE') ||
      this.input.consumeMiddleMousePress()
    ) {
      this.tryShivCharge();
    }

    if (this.slideCooldownTimer > 0) {
      this.slideCooldownTimer = Math.max(0, this.slideCooldownTimer - clampedDt);
    }

    if (this.shivChargeCooldownTimer > 0) {
      this.shivChargeCooldownTimer = Math.max(0, this.shivChargeCooldownTimer - clampedDt);
    }

    if (this.shivChargeLungeTimer > 0) {
      this.shivChargeLungeTimer = Math.max(0, this.shivChargeLungeTimer - clampedDt);
    }

    if (this.airDodgeTimer > 0) {
      this.airDodgeTimer = Math.max(0, this.airDodgeTimer - clampedDt);
    }

    if (this.canalUpdraftCooldown > 0) {
      this.canalUpdraftCooldown = Math.max(0, this.canalUpdraftCooldown - clampedDt);
    }

    // 3. Expressive Ground & Air Kinematics (Zero Vector3 allocations)
    const moveAxes = this.input.getMoveAxes();
    const forwardInput = Number.isFinite(moveAxes.y)
      ? Math.max(-1, Math.min(1, moveAxes.y))
      : 0;
    const strafeInput = Number.isFinite(moveAxes.x)
      ? Math.max(-1, Math.min(1, moveAxes.x))
      : 0;

    const inputLen = Math.hypot(forwardInput, strafeInput);
    const hasMoveInput = inputLen > 1e-4;
    const moveAnalog = hasMoveInput ? Math.min(1, inputLen) : 0;
    let wishX = 0;
    let wishZ = 0;

    if (hasMoveInput) {
      const normFwd = forwardInput / inputLen;
      const normStrafe = strafeInput / inputLen;

      const sinYaw = Math.sin(this.yaw);
      const cosYaw = Math.cos(this.yaw);
      wishX = normStrafe * cosYaw - normFwd * sinYaw;
      wishZ = -normStrafe * sinYaw - normFwd * cosYaw;
    }

    const speedMul = this.isRushActive
      ? GameConfig.player.rushSpeedMul
      : this.weaponSlot === 'shiv'
        ? GameConfig.player.shivStanceSpeedMul
        : 1.0;
    const maxSpeed = GameConfig.player.baseSpeed * speedMul;
    const groundFriction = this.isGrounded ? this.groundFrictionMultiplier : 1.0;
    const accel = this.isGrounded
      ? GameConfig.player.groundAccel *
        (groundFriction < 1.0 ? 0.35 + 0.65 * groundFriction : 1.0)
      : GameConfig.player.airAccel;
    const decel = this.isGrounded
      ? GameConfig.player.groundDecel * groundFriction
      : GameConfig.player.airDecel;

    // Pre-read jump timing so a fresh Space press on touchdown skips ground friction (skill bhop)
    const spaceDown = this.input.isKeyDown('Space');
    const spaceJustPressed =
      this.input.consumeKeyPress('Space') || (spaceDown && !this.prevSpaceDown);
    this.prevSpaceDown = spaceDown;

    if (this.isGrounded) {
      this.landedTimer += clampedDt;
      this.coyoteTimer = GameConfig.player.coyoteTime;
      this.airFlapsRemaining = this.getMaxAirFlaps();
      this.airDodgesRemaining = 1;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - clampedDt);
    }

    if (spaceJustPressed) {
      this.jumpBufferTimer = GameConfig.player.jumpBufferTime;
      this.timedBhopTimer = GameConfig.player.bhopWindow;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - clampedDt);
      this.timedBhopTimer = Math.max(0, this.timedBhopTimer - clampedDt);
    }

    const willTimedBhop =
      this.isGrounded &&
      this.jumpBufferTimer > 0 &&
      this.timedBhopTimer > 0 &&
      this.landedTimer <= GameConfig.player.bhopWindow;

    // 3b. Momentum Crouch-Slide (Shift / C / Ctrl grounded) & Mid-Air Dodge (airborne)
    const slideDown =
      this.input.isKeyDown('ShiftLeft') ||
      this.input.isKeyDown('ShiftRight') ||
      this.input.isKeyDown('KeyC') ||
      this.input.isKeyDown('ControlLeft');
    const slideJustPressed =
      this.input.consumeKeyPress('ShiftLeft') ||
      this.input.consumeKeyPress('ShiftRight') ||
      this.input.consumeKeyPress('KeyC') ||
      this.input.consumeKeyPress('ControlLeft') ||
      (slideDown && !this.prevSlideDown);
    this.prevSlideDown = slideDown;

    const currentHorizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const footY = this.position.y - GameConfig.player.cameraHeight;
    if (
      slideJustPressed &&
      !this.isGrounded &&
      this.hasMeteorDiveBomb &&
      this.pitch < -0.45 &&
      footY > 1.6
    ) {
      this.isDiveBombing = true;
      this.isGliding = false;
      this.velocity.y = -28;
    } else if (
      slideJustPressed &&
      !this.isGrounded &&
      this.airDodgesRemaining > 0
    ) {
      this.airDodgesRemaining -= 1;
      this.airDodgeTimer = 0.22;
      this.airDodgeTilt = strafeInput !== 0 ? -strafeInput * 0.08 : 0.05;
      this.isGliding = false;

      const dodgeDirX = hasMoveInput ? wishX : -Math.sin(this.yaw);
      const dodgeDirZ = hasMoveInput ? wishZ : -Math.cos(this.yaw);
      const maxMomentumSpeed =
        GameConfig.player.baseSpeed * GameConfig.player.maxMomentumSpeedMul;
      const dodgeSpeed = Math.min(
        maxMomentumSpeed,
        Math.max(currentHorizSpeed, maxSpeed * GameConfig.player.airDodgeSpeedMul)
      );
      this.velocity.x = dodgeDirX * dodgeSpeed;
      this.velocity.z = dodgeDirZ * dodgeSpeed;
      // Air-dodge is strictly horizontal: never grant upward vertical lift (prevents Shift+Glide flying)
      if (!this.wasGliding && this.velocity.y < -1.5) {
        this.velocity.y = -1.5;
      }
      this.events?.onAirDodge?.();
    } else if (
      slideJustPressed &&
      this.isGrounded &&
      !this.isSliding &&
      this.slideCooldownTimer <= 0 &&
      currentHorizSpeed > 2.5
    ) {
      this.isSliding = true;
      this.slideTimer = GameConfig.player.slideDuration;
      if (hasMoveInput) {
        this.slideDirX = wishX;
        this.slideDirZ = wishZ;
      } else {
        this.slideDirX = this.velocity.x / currentHorizSpeed;
        this.slideDirZ = this.velocity.z / currentHorizSpeed;
      }
      const boostSpeed = Math.max(
        currentHorizSpeed * 1.15,
        maxSpeed * GameConfig.player.slideSpeedMul
      );
      this.velocity.x = this.slideDirX * boostSpeed;
      this.velocity.z = this.slideDirZ * boostSpeed;
      this.events?.onSlide?.();
    }

    if (this.isSliding) {
      this.slideTimer -= clampedDt;
      if (!this.isGrounded || this.slideTimer <= 0) {
        this.isSliding = false;
        this.slideCooldownTimer = GameConfig.player.slideCooldown;
      } else {
        // Gradual slide friction + slight lateral steerability
        const slideFrac = Math.max(0, this.slideTimer / GameConfig.player.slideDuration);
        const targetSlideSpeed =
          maxSpeed * (0.72 + (GameConfig.player.slideSpeedMul - 0.72) * slideFrac);
        const rightX = Math.cos(this.yaw);
        const rightZ = -Math.sin(this.yaw);
        const steer = strafeInput * 3.5 * clampedDt;
        const nextDirX = this.slideDirX + rightX * steer;
        const nextDirZ = this.slideDirZ + rightZ * steer;
        const dirLen = Math.hypot(nextDirX, nextDirZ);
        if (dirLen > 1e-4) {
          this.slideDirX = nextDirX / dirLen;
          this.slideDirZ = nextDirZ / dirLen;
        }
        this.velocity.x = this.slideDirX * targetSlideSpeed;
        this.velocity.z = this.slideDirZ * targetSlideSpeed;
      }
    } else if (!this.isGrounded) {
      // Quake/Source-style directional air acceleration preserves excess horizontal momentum
      if (hasMoveInput) {
        const airWishCap = maxSpeed * 1.1;
        const currentAlongWish = this.velocity.x * wishX + this.velocity.z * wishZ;
        const addSpeed = airWishCap - currentAlongWish;
        if (addSpeed > 0) {
          const accelSpeed = Math.min(addSpeed, accel * clampedDt);
          this.velocity.x += wishX * accelSpeed;
          this.velocity.z += wishZ * accelSpeed;
        }
      } else if (currentHorizSpeed > 0) {
        const nextSpeed = Math.max(0, currentHorizSpeed - decel * clampedDt);
        const ratio = nextSpeed / currentHorizSpeed;
        this.velocity.x *= ratio;
        this.velocity.z *= ratio;
      }
    } else if (
      willTimedBhop ||
      (this.landedTimer <= GameConfig.player.bhopWindow && currentHorizSpeed > maxSpeed)
    ) {
      // Preserve incoming landing momentum during the brief bhop timing grace window
      if (hasMoveInput && currentHorizSpeed <= maxSpeed * 1.02) {
        const airWishCap = maxSpeed;
        const currentAlongWish = this.velocity.x * wishX + this.velocity.z * wishZ;
        const addSpeed = airWishCap - currentAlongWish;
        if (addSpeed > 0) {
          const accelSpeed = Math.min(addSpeed, accel * clampedDt);
          this.velocity.x += wishX * accelSpeed;
          this.velocity.z += wishZ * accelSpeed;
        }
      }
    } else if (this.shivChargeLungeTimer > 0) {
      // Carry forward lunge impulse cleanly instead of instant ground-brake clamp
      if (currentHorizSpeed > 0) {
        const lungeDrag = 10.0 * clampedDt;
        const nextSpeed = Math.max(0, currentHorizSpeed - lungeDrag);
        const ratio = nextSpeed / currentHorizSpeed;
        this.velocity.x *= ratio;
        this.velocity.z *= ratio;
      }
    } else if (hasMoveInput) {
      const targetVx = wishX * maxSpeed * moveAnalog;
      const targetVz = wishZ * maxSpeed * moveAnalog;
      const dvx = targetVx - this.velocity.x;
      const dvz = targetVz - this.velocity.z;
      const dvLen = Math.hypot(dvx, dvz);
      const maxStepVel = accel * clampedDt;

      if (dvLen <= maxStepVel || dvLen === 0) {
        this.velocity.x = targetVx;
        this.velocity.z = targetVz;
      } else {
        const ratio = maxStepVel / dvLen;
        this.velocity.x += dvx * ratio;
        this.velocity.z += dvz * ratio;
      }
    } else {
      const horizSpeedSq = this.velocity.x * this.velocity.x + this.velocity.z * this.velocity.z;
      if (horizSpeedSq > 0) {
        const horizSpeed = Math.sqrt(horizSpeedSq);
        const nextSpeed = Math.max(0, horizSpeed - decel * clampedDt);
        const ratio = nextSpeed / horizSpeed;
        this.velocity.x *= ratio;
        this.velocity.z *= ratio;
      }
    }

    // 4. Jump Buffer, Coyote Time, Skill Bhop & Mid-Air Pigeon Flap
    if (this.jumpBufferTimer > 0 && (this.isGrounded || this.coyoteTimer > 0)) {
      if (this.isSliding) {
        this.isSliding = false;
        this.slideCooldownTimer = GameConfig.player.slideCooldown;
      }
      if (willTimedBhop) {
        const preJumpSpeed = Math.hypot(this.velocity.x, this.velocity.z);
        if (preJumpSpeed >= maxSpeed * 0.85) {
          const maxMomentumSpeed =
            GameConfig.player.baseSpeed * GameConfig.player.maxMomentumSpeedMul;
          const boosted = Math.min(
            maxMomentumSpeed,
            preJumpSpeed * GameConfig.player.bhopBoostMul
          );
          const scale = boosted / preJumpSpeed;
          this.velocity.x *= scale;
          this.velocity.z *= scale;
        }
      }
      this.velocity.y = GameConfig.player.jumpForce;
      this.isGrounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.timedBhopTimer = 0;
      this.events?.onJump?.();
    } else if (
      spaceJustPressed &&
      !this.isGrounded &&
      this.coyoteTimer <= 0 &&
      this.airFlapsRemaining > 0
    ) {
      this.isDiveBombing = false;
      this.velocity.y = Math.max(this.velocity.y, GameConfig.player.flapForce);
      this.airFlapsRemaining--;
      this.jumpBufferTimer = 0;
      this.events?.onFlap?.();
      if (this.hasJetFizzAfterburner) {
        this.events?.onAfterburnerBlast?.(
          new THREE.Vector3(
            this.position.x,
            this.position.y - GameConfig.player.cameraHeight,
            this.position.z
          )
        );
      }
    }

    // Apex-Only Mid-Air Wing-Glide & Personal Wing-Brake Hover (SP Focus Slow-Mo; 1.0 in MP)
    // Rule: Gliding/Wing-Brake NEVER add upward velocity or reduce upward gravity when vy > 0.
    const isAiming = this.isChargingRailgun;
    const isWingBraking =
      !this.isGrounded && isAiming && this.focusSlowMoRemaining > 0;
    if (isWingBraking) {
      const drainRate = this.hasChronoPerch ? 0.5 : 1.0;
      this.focusSlowMoRemaining = Math.max(
        0,
        this.focusSlowMoRemaining - clampedDt * drainRate
      );
    }
    if (isWingBraking && this.velocity.y <= 0) {
      this.isDiveBombing = false;
      this.isGliding = false;
      if (this.velocity.y < 0) {
        this.velocity.y *= Math.pow(
          GameConfig.player.wingBrakeFallMultiplier,
          clampedDt * 18
        );
      }
      this.velocity.y -=
        GameConfig.player.gravity *
        GameConfig.player.wingBrakeGravityScale *
        clampedDt;
      const maxWingBrakeFall = this.hasChronoPerch ? -0.45 : -1.35;
      this.velocity.y = Math.min(0, Math.max(this.velocity.y, maxWingBrakeFall));
    } else if (
      !this.isGrounded &&
      !this.isDiveBombing &&
      !slideDown &&
      this.velocity.y < 0 &&
      spaceDown &&
      this.wingGlideRemaining > 0
    ) {
      this.isGliding = true;
      if (!this.wasGliding) {
        this.events?.onWingGlideStart?.();
      }
      this.wingGlideRemaining = Math.max(0, this.wingGlideRemaining - clampedDt);
      this.velocity.y -= GameConfig.player.wingGlideGravity * clampedDt;
      this.velocity.y = Math.min(
        0,
        Math.max(this.velocity.y, GameConfig.player.wingGlideMaxFallSpeed)
      );
    } else {
      this.isGliding = false;
      if (!this.isGrounded) {
        this.velocity.y -= GameConfig.player.gravity * clampedDt;
      }
    }
    this.wasGliding = this.isGliding;

    const effectiveMaxUpwardVelY = Math.max(
      GameConfig.player.maxUpwardVelY,
      this.explicitLaunchCapY
    );
    if (this.velocity.y > effectiveMaxUpwardVelY) {
      this.velocity.y = effectiveMaxUpwardVelY;
    }
    if (this.velocity.y <= GameConfig.player.maxUpwardVelY) {
      this.explicitLaunchCapY = 0;
    }

    // 5. Corner-Safe Cylinder-vs-AABB Sliding & Vertical Prop / Perch / Bounce-Pad Collision
    const colliderSet = this.resolveColliderSet(levelColliders);
    this.integrateAndCollide(clampedDt, colliderSet);
    this.syncBodyMesh();

    // 5b. Aggression-Tied Wing-Brake Stamina Recharge & SP Focus Slow-Mo worldTimeScale
    const maxFocusDuration = this.getMaxFocusSlowMoDuration();
    if (!isWingBraking && this.focusSlowMoRemaining < maxFocusDuration) {
      const speedForFocus = Math.hypot(this.velocity.x, this.velocity.z);
      const isHighSpeed =
        this.isSliding ||
        this.isGliding ||
        this.airDodgeTimer > 0 ||
        speedForFocus >= GameConfig.player.baseSpeed * GameConfig.player.focusHighSpeedThresholdMul;
      const speedMult = isHighSpeed ? GameConfig.player.focusHighSpeedRechargeMul : 1.0;
      const recharge =
        GameConfig.player.focusPassiveRechargeRate *
        speedMult *
        this.weaponUpgrades.focusRechargeMult *
        clampedDt;
      this.focusSlowMoRemaining = Math.min(
        maxFocusDuration,
        this.focusSlowMoRemaining + recharge
      );
    }

    if (this.allowSlowMo) {
      const targetTimeScale = isWingBraking
        ? this.hasChronoPerch
          ? GameConfig.player.chronoPerchSlowMoScale
          : GameConfig.player.focusSlowMoScale
        : 1.0;
      const lerpAlpha = Math.min(
        1,
        clampedDt * GameConfig.player.focusTimeScaleLerpSpeed
      );
      this.worldTimeScale = THREE.MathUtils.lerp(
        this.worldTimeScale,
        targetTimeScale,
        lerpAlpha
      );
      if (Math.abs(this.worldTimeScale - targetTimeScale) < 0.005) {
        this.worldTimeScale = targetTimeScale;
      }
    } else {
      this.worldTimeScale = 1.0;
    }

    // Anti-camp elevated perch tracker
    const postFootY = this.position.y - GameConfig.player.cameraHeight;
    const postSpeedForCamp = Math.hypot(this.velocity.x, this.velocity.z);
    if (postFootY >= 2.5 && postSpeedForCamp < 2.8) {
      this.elevatedCampTimer += clampedDt;
    } else {
      this.elevatedCampTimer = Math.max(0, this.elevatedCampTimer - clampedDt * 2.5);
    }

    // 6. Head-Bob, Waddle, Crouch-Slide Camera Drop & Camera Kick Decay
    const postHorizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const targetBobWeight =
      this.isGrounded && !this.isSliding && postHorizSpeed > 0.25
        ? Math.min(1, postHorizSpeed / GameConfig.player.baseSpeed)
        : 0;

    const bobLerp = Math.min(1, clampedDt * 12);
    this.bobWeight = THREE.MathUtils.lerp(this.bobWeight, targetBobWeight, bobLerp);
    if (this.bobWeight < 1e-4 && targetBobWeight === 0) {
      this.bobWeight = 0;
    }

    if (this.isGrounded && !this.isSliding && postHorizSpeed > 0.25) {
      const prevStep = Math.floor(this.headBobTimer / Math.PI);
      const bobFreq =
        GameConfig.player.headBobSpeed * (this.isRushActive ? 1.5 : 1.0);
      this.headBobTimer += clampedDt * bobFreq;
      const nextStep = Math.floor(this.headBobTimer / Math.PI);
      if (nextStep !== prevStep) {
        this.events?.onStep?.(this.isRushActive);
      }
    }

    const bobOffset =
      Math.sin(this.headBobTimer) * GameConfig.player.headBobAmount * this.bobWeight;
    const waddleOffset =
      Math.cos(this.headBobTimer * 0.5) * GameConfig.player.pigeonWalkWaddle * this.bobWeight;

    const targetSlideEye = this.isSliding
      ? -(GameConfig.player.cameraHeight - GameConfig.player.slideHeight)
      : 0;
    this.slideEyeOffset = THREE.MathUtils.lerp(
      this.slideEyeOffset,
      targetSlideEye,
      Math.min(1, clampedDt * 16)
    );
    if (Math.abs(this.slideEyeOffset) < 1e-4 && targetSlideEye === 0) {
      this.slideEyeOffset = 0;
    }

    const targetSlideTilt = this.isSliding ? 0.055 : 0;
    this.slideTiltAngle = THREE.MathUtils.lerp(
      this.slideTiltAngle,
      targetSlideTilt,
      Math.min(1, clampedDt * 14)
    );
    if (Math.abs(this.slideTiltAngle) < 1e-4 && targetSlideTilt === 0) {
      this.slideTiltAngle = 0;
    }

    const kickDecay = Math.min(1, clampedDt * 16);
    this.recoilPitch = this.decayToZero(this.recoilPitch, kickDecay);
    this.killKickPitch = this.decayToZero(this.killKickPitch, kickDecay);
    this.killKickRoll = this.decayToZero(this.killKickRoll, kickDecay);
    this.stabKickPitch = this.decayToZero(this.stabKickPitch, kickDecay);
    this.airDodgeTilt = this.decayToZero(this.airDodgeTilt, Math.min(1, clampedDt * 12));
    this.landDipOffset = this.decayToZero(this.landDipOffset, Math.min(1, clampedDt * 14));

    const targetStrafeTilt = -strafeInput * GameConfig.player.strafeTilt;
    this.strafeTiltAngle = THREE.MathUtils.lerp(
      this.strafeTiltAngle,
      targetStrafeTilt,
      Math.min(1, clampedDt * 12)
    );
    if (Math.abs(this.strafeTiltAngle) < 1e-4 && targetStrafeTilt === 0) {
      this.strafeTiltAngle = 0;
    }

    this.camera.position.set(
      this.position.x,
      this.position.y + bobOffset + this.landDipOffset + this.slideEyeOffset,
      this.position.z
    );

    const maxEffectivePitch = Math.PI / 2 - 0.01;
    const effectivePitch = Math.max(
      -maxEffectivePitch,
      Math.min(
        maxEffectivePitch,
        this.pitch + this.recoilPitch + this.killKickPitch + this.stabKickPitch
      )
    );
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = effectivePitch;
    this.camera.rotation.z =
      waddleOffset +
      this.strafeTiltAngle +
      this.killKickRoll +
      this.slideTiltAngle +
      this.airDodgeTilt;

    // 6b. COD-Mobile Simple-Mode Auto-Fire (touch device, popgun ready, target within 3.2 deg & 30m)
    if (touchMode) {
      this.tryMobileAutoFire();
    }

    // 7. Dirty-Gated Rush + Slide + Air Dodge + Wing-Glide Focus FOV Kick
    const targetFov =
      this.userBaseFov +
      (this.isRushActive ? GameConfig.player.rushFovBonus : 0) +
      (this.isSliding ? GameConfig.player.slideFovBonus : 0) +
      (this.airDodgeTimer > 0 ? GameConfig.player.airDodgeFovBonus : 0) +
      (this.isChargingRailgun
        ? GameConfig.player.wingGlideFovOffset * Math.max(0.35, this.railgunCharge)
        : 0);
    if (this.camera.fov !== targetFov) {
      let nextFov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, clampedDt * 10));
      if (Math.abs(targetFov - nextFov) <= 1e-3) {
        nextFov = targetFov;
      }
      if (nextFov !== this.camera.fov) {
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }
    }

    // 8. Toothpick Stab Animation & Viewmodel Seam
    if (this.isStabbing) {
      this.stabProgress += clampedDt * 7.0;
      if (!this.viewmodel) {
        const lunge = Math.sin(Math.min(1, this.stabProgress) * Math.PI) * 0.35;
        this.toothpickMesh.position.z = -0.38 - lunge;
      }
      if (this.stabProgress >= 1.0) {
        this.isStabbing = false;
        this.stabProgress = 0;
        this.canChainStab = false;
        this.toothpickMesh.position.z = -0.38;
        this.updateWeaponVisibility();
      }
    }

    if (this.viewmodel) {
      this.viewmodelState.hasCork = this.hasCork;
      this.viewmodelState.isRush = this.isRushActive;
      this.viewmodelState.isStabbing = this.isStabbing;
      this.viewmodelState.stabProgress = this.stabProgress;
      this.viewmodelState.moveSpeedRatio =
        maxSpeed > 0 ? Math.min(1.5, postHorizSpeed / maxSpeed) : 0;
      this.viewmodelState.isGrounded = this.isGrounded;
      this.viewmodelState.bobPhase = this.headBobTimer;
      this.viewmodelState.fizzPressure = this.fizzPressure / 100;
      this.viewmodelState.railgunCharge = this.railgunCharge;
      this.viewmodelState.isChargingRailgun = this.isChargingRailgun;
      this.viewmodelState.isGliding = this.isGliding;
      this.viewmodelState.wardrobeFinish = this.wardrobeFinish;
      this.viewmodelState.wardrobeLoadout = this.wardrobeLoadout;
      this.viewmodelState.isInfraredActive = this.isInfraredActive;
      this.viewmodelState.focusSlowMoRatio = this.getFocusSlowMoRatio();
      this.viewmodelState.weaponSlot = this.weaponSlot;
      this.viewmodelState.isWingBraking =
        !this.isGrounded && isAiming && this.focusSlowMoRemaining > 0;
      this.viewmodel.update(clampedDt, this.viewmodelState);
    }
  }

  private applyMobileAimAssist(dt: number): void {
    if (this.mobileAssistTargetCount <= 0 || dt <= 0) return;

    const cosPitch = Math.cos(this.pitch);
    const fwdX = -cosPitch * Math.sin(this.yaw);
    const fwdY = Math.sin(this.pitch);
    const fwdZ = -cosPitch * Math.cos(this.yaw);

    let bestDot = Player.MOBILE_AIM_ASSIST_COS;
    let bestDirX = 0;
    let bestDirY = 0;
    let bestDirZ = 0;
    let found = false;

    for (let i = 0; i < this.mobileAssistTargetCount; i++) {
      const target = this.mobileAssistTargets[i];
      const vx = target.x - this.position.x;
      const vy = target.y - this.position.y;
      const vz = target.z - this.position.z;
      const distSq = vx * vx + vy * vy + vz * vz;
      if (distSq < 1e-6) continue;

      const invDist = 1 / Math.sqrt(distSq);
      const dirX = vx * invDist;
      const dirY = vy * invDist;
      const dirZ = vz * invDist;
      const dot = fwdX * dirX + fwdY * dirY + fwdZ * dirZ;
      if (dot >= bestDot) {
        bestDot = dot;
        bestDirX = dirX;
        bestDirY = dirY;
        bestDirZ = dirZ;
        found = true;
      }
    }

    if (!found) return;

    const targetYaw = Math.atan2(-bestDirX, -bestDirZ);
    const targetPitch = Math.asin(THREE.MathUtils.clamp(bestDirY, -1, 1));

    let deltaYaw = targetYaw - this.yaw;
    while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
    while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
    const deltaPitch = targetPitch - this.pitch;

    const angleRad = Math.acos(THREE.MathUtils.clamp(bestDot, -1, 1));
    const coneFrac = Math.min(1, angleRad / Math.max(1e-4, Player.MOBILE_AIM_ASSIST_CONE_RAD));
    const strength = 1 - coneFrac * 0.5;
    const pullAlpha = Math.min(0.35, dt * 6.0 * strength);

    this.yaw += deltaYaw * pullAlpha;
    const maxPitch = Math.PI / 2.2;
    this.pitch = Math.max(-maxPitch, Math.min(maxPitch, this.pitch + deltaPitch * pullAlpha));
  }

  private tryMobileAutoFire(): void {
    if (
      !this.isTouchMode() ||
      this.feathers <= 0 ||
      this.gameMode === 'classic' ||
      this.isRushActive ||
      this.weaponSlot === 'shiv' ||
      this.fizzPressure <= 0 ||
      this.isChargingRailgun ||
      this.input.isRightMouseDown() ||
      this.snapPopCooldownTimer > 0 ||
      this.mobileAssistTargetCount <= 0
    ) {
      return;
    }

    this.camera.updateMatrixWorld();
    this.camera.getWorldDirection(this.tmpDir);

    const maxRangeSq =
      GameConfig.mobile.autoFireMaxRange * GameConfig.mobile.autoFireMaxRange;
    const camPos = this.camera.position;

    for (let i = 0; i < this.mobileAssistTargetCount; i++) {
      const target = this.mobileAssistTargets[i];
      const vx = target.x - camPos.x;
      const vy = target.y - camPos.y;
      const vz = target.z - camPos.z;
      const distSq = vx * vx + vy * vy + vz * vz;
      if (distSq <= 1e-6 || distSq > maxRangeSq) continue;

      const dot =
        (vx * this.tmpDir.x + vy * this.tmpDir.y + vz * this.tmpDir.z) /
        Math.sqrt(distSq);
      if (dot >= Player.MOBILE_AUTO_FIRE_COS) {
        this.tryFireSnapPop();
        return;
      }
    }
  }

  private decayToZero(value: number, alpha: number): number {
    if (value === 0) return 0;
    const next = THREE.MathUtils.lerp(value, 0, alpha);
    return Math.abs(next) < 1e-4 ? 0 : next;
  }

  private integrateAndCollide(dt: number, colliderSet: ColliderSet): void {
    const cameraHeight = GameConfig.player.cameraHeight;
    const radius = GameConfig.player.playerRadius;
    const bodyHeight = GameConfig.player.bodyHeight;
    const radiusSq = radius * radius;
    const boxes = colliderSet.arenaBoxes;

    const prevFootY = this.position.y - cameraHeight;
    const prevHeadY = prevFootY + bodyHeight;
    const stepUpHeight = 0.28;

    let curX = this.position.x;
    let curZ = this.position.z;

    const totalDx = this.velocity.x * dt;
    const totalDz = this.velocity.z * dt;
    const moveDist = Math.hypot(totalDx, totalDz);
    const maxStep = Math.min(radius * 0.35, 0.14);
    const subSteps = Math.min(32, Math.max(1, Math.ceil(moveDist / maxStep)));
    const stepDx = totalDx / subSteps;
    const stepDz = totalDz / subSteps;

    // Soft-to-hard arena perimeter containment boundary
    const boundLimit = Math.max(1, (colliderSet.halfSize ?? GameConfig.arena.halfSize) - radius);
    const softBound = Math.max(0.5, boundLimit - 1.0);

    // Horizontal sub-stepped cylinder-vs-AABB sliding collision
    for (let s = 0; s < subSteps; s++) {
      curX += stepDx;
      curZ += stepDz;

      for (let iter = 0; iter < 6; iter++) {
        for (let i = 0; i < boxes.length; i++) {
          const arenaBox = boxes[i];
          const box = arenaBox.box;
          const rampMeta = getRampMeta(arenaBox);
          if (rampMeta || arenaBox.isWalkable) {
            const surfaceY = rampMeta
              ? evalRampSurfaceY(arenaBox, rampMeta, curX, curZ)
              : box.max.y;
            if (rampMeta && arenaBox.isBridge) {
              const deckBottomY = surfaceY - (rampMeta.deckThickness ?? 0.55);
              if (prevHeadY <= deckBottomY) {
                continue;
              }
            }
            if (prevFootY + 0.85 >= surfaceY) {
              continue;
            }
          }
          const stepMargin =
            (arenaBox.isLowProp || arenaBox.isWalkable) && !arenaBox.isBankWall
              ? stepUpHeight
              : 0;
          if (box.max.y <= prevFootY + stepMargin || box.min.y >= prevHeadY) {
            continue;
          }

          const cx = Math.max(box.min.x, Math.min(curX, box.max.x));
          const cz = Math.max(box.min.z, Math.min(curZ, box.max.z));
          const dx = curX - cx;
          const dz = curZ - cz;
          const distSq = dx * dx + dz * dz;

          if (distSq >= radiusSq) {
            continue;
          }

          let nx = 0;
          let nz = 0;

          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            nx = dx / dist;
            nz = dz / dist;
            const penetration = radius - dist;
            curX += nx * penetration;
            curZ += nz * penetration;
          } else {
            if (arenaBox.isFloor) {
              continue;
            }
            // Inside-box nearest-face fallback
            const dLeft = Math.abs(curX - box.min.x);
            const dRight = Math.abs(box.max.x - curX);
            const dFront = Math.abs(curZ - box.min.z);
            const dBack = Math.abs(box.max.z - curZ);

            if (dLeft <= dRight && dLeft <= dFront && dLeft <= dBack) {
              nx = -1;
              nz = 0;
              curX = box.min.x - radius;
            } else if (dRight <= dFront && dRight <= dBack) {
              nx = 1;
              nz = 0;
              curX = box.max.x + radius;
            } else if (dFront <= dBack) {
              nx = 0;
              nz = -1;
              curZ = box.min.z - radius;
            } else {
              nx = 0;
              nz = 1;
              curZ = box.max.z + radius;
            }
          }

          // Project horizontal velocity onto wall tangent
          const vn = this.velocity.x * nx + this.velocity.z * nz;
          if (vn < 0) {
            this.velocity.x -= vn * nx;
            this.velocity.z -= vn * nz;
          }
        }

        // Soft pushback + hard arena perimeter containment clamp
        if (curX < -softBound) {
          const t = Math.min(1, (-softBound - curX) / Math.max(0.01, boundLimit - softBound));
          this.velocity.x += t * 18.0 * dt;
        } else if (curX > softBound) {
          const t = Math.min(1, (curX - softBound) / Math.max(0.01, boundLimit - softBound));
          this.velocity.x -= t * 18.0 * dt;
        }
        if (curZ < -softBound) {
          const t = Math.min(1, (-softBound - curZ) / Math.max(0.01, boundLimit - softBound));
          this.velocity.z += t * 18.0 * dt;
        } else if (curZ > softBound) {
          const t = Math.min(1, (curZ - softBound) / Math.max(0.01, boundLimit - softBound));
          this.velocity.z -= t * 18.0 * dt;
        }

        if (curX < -boundLimit) {
          curX = -boundLimit;
          if (this.velocity.x < 0) this.velocity.x = 0;
        } else if (curX > boundLimit) {
          curX = boundLimit;
          if (this.velocity.x > 0) this.velocity.x = 0;
        }
        if (curZ < -boundLimit) {
          curZ = -boundLimit;
          if (this.velocity.z < 0) this.velocity.z = 0;
        } else if (curZ > boundLimit) {
          curZ = boundLimit;
          if (this.velocity.z > 0) this.velocity.z = 0;
        }
      }
    }

    // Vertical swept support & ceiling check
    let nextFootY = prevFootY + this.velocity.y * dt;
    let nextHeadY = nextFootY + bodyHeight;
    const vertSkinRadius = Math.max(0.05, radius - 0.01);
    const vertSkinRadiusSq = vertSkinRadius * vertSkinRadius;

    if (this.velocity.y > 0) {
      for (let i = 0; i < boxes.length; i++) {
        const arenaBox = boxes[i];
        if (arenaBox.isFloor) continue;
        const box = arenaBox.box;
        const cx = Math.max(box.min.x, Math.min(curX, box.max.x));
        const cz = Math.max(box.min.z, Math.min(curZ, box.max.z));
        const dx = curX - cx;
        const dz = curZ - cz;
        if (dx * dx + dz * dz >= vertSkinRadiusSq) continue;

        const rampMeta = getRampMeta(arenaBox);
        const ceilingMinY =
          rampMeta && arenaBox.isBridge
            ? evalRampSurfaceY(arenaBox, rampMeta, curX, curZ) -
              (rampMeta.deckThickness ?? 0.55)
            : box.min.y;

        if (prevHeadY <= ceilingMinY + 0.05 && nextHeadY > ceilingMinY) {
          nextHeadY = ceilingMinY;
          nextFootY = nextHeadY - bodyHeight;
          this.velocity.y = 0;
        }
      }
      if (nextHeadY > GameConfig.arena.safetyCeilingY) {
        nextHeadY = GameConfig.arena.safetyCeilingY;
        nextFootY = nextHeadY - bodyHeight;
        this.velocity.y = 0;
      }
      this.isGrounded = false;
    } else {
      const groundEpsilon = 1e-4;
      const stepDownHeight = 0.24;
      this.updateFloorBounds(colliderSet);
      let supportY = -Infinity;
      let stepDownSupportY = -Infinity;
      let fallbackFloorY = -Infinity;
      if (!this.hasFloorBounds) {
        supportY = 0;
        stepDownSupportY = 0;
      } else {
        for (let i = 0; i < this.floorBoxes.length; i++) {
          const fBox = this.floorBoxes[i];
          const floorCx = Math.max(fBox.min.x, Math.min(curX, fBox.max.x));
          const floorCz = Math.max(fBox.min.z, Math.min(curZ, fBox.max.z));
          const floorDx = curX - floorCx;
          const floorDz = curZ - floorCz;
          if (floorDx * floorDx + floorDz * floorDz < vertSkinRadiusSq) {
            if (fBox.max.y > fallbackFloorY) {
              fallbackFloorY = fBox.max.y;
            }
            if (prevFootY >= fBox.max.y - stepUpHeight && fBox.max.y > supportY) {
              supportY = fBox.max.y;
            }
            if (
              fBox.max.y <= prevFootY + groundEpsilon &&
              nextFootY - fBox.max.y <= stepDownHeight &&
              fBox.max.y > stepDownSupportY
            ) {
              stepDownSupportY = fBox.max.y;
            }
          }
        }
      }

      let landedBox: ArenaBox | null = null;
      for (let i = 0; i < boxes.length; i++) {
        const arenaBox = boxes[i];
        if (
          !arenaBox.isLowProp &&
          !arenaBox.isWalkable &&
          !arenaBox.isBouncePad &&
          !arenaBox.isWire &&
          !arenaBox.isFloor
        ) {
          continue;
        }

        const box = arenaBox.box;
        const wireSlack = arenaBox.isWire ? 0.35 : 0;
        const cx = Math.max(box.min.x - wireSlack, Math.min(curX, box.max.x + wireSlack));
        const cz = Math.max(box.min.z - wireSlack, Math.min(curZ, box.max.z + wireSlack));
        const dx = curX - cx;
        const dz = curZ - cz;
        if (dx * dx + dz * dz >= vertSkinRadiusSq) continue;

        const rampMeta = getRampMeta(arenaBox);
        const boxTopY = rampMeta
          ? evalRampSurfaceY(arenaBox, rampMeta, curX, curZ)
          : box.max.y;
        const effStepUp = rampMeta || arenaBox.isWalkable ? 0.85 : stepUpHeight;
        const effStepDown = rampMeta ? 0.65 : stepDownHeight;

        if (prevFootY >= boxTopY - effStepUp && nextFootY <= boxTopY + groundEpsilon) {
          if (boxTopY > supportY) {
            supportY = boxTopY;
            landedBox = arenaBox;
          }
        }
        if (
          !arenaBox.isBouncePad &&
          !arenaBox.isWire &&
          boxTopY <= prevFootY + (rampMeta ? 0.15 : groundEpsilon) &&
          nextFootY - boxTopY <= effStepDown &&
          boxTopY > stepDownSupportY
        ) {
          stepDownSupportY = boxTopY;
        }
      }

      const sampledRampY = sampleRampSurfaceY(curX, curZ, prevFootY, colliderSet, 0.45);
      if (sampledRampY !== null) {
        if (prevFootY >= sampledRampY - 0.85 && nextFootY <= sampledRampY + groundEpsilon) {
          if (sampledRampY > supportY) {
            supportY = sampledRampY;
            landedBox = null;
          }
        }
        if (
          sampledRampY <= prevFootY + 0.15 &&
          nextFootY - sampledRampY <= 0.65 &&
          sampledRampY > stepDownSupportY
        ) {
          stepDownSupportY = sampledRampY;
        }
      }

      if (supportY === -Infinity && fallbackFloorY > -Infinity && nextFootY <= fallbackFloorY + groundEpsilon) {
        supportY = fallbackFloorY;
      }

      if (nextFootY <= supportY + groundEpsilon) {
        if (landedBox?.isBouncePad) {
          nextFootY = supportY + 0.05;
          const diminishScale = Math.max(0.65, 1.0 - this.consecutiveAwningBounces * 0.12);
          const hasExplicitBounce = typeof landedBox.bounceVelocity === 'number';
          const rawBounce =
            (landedBox.bounceVelocity ?? GameConfig.player.awningBounceVelY) * diminishScale;
          if (hasExplicitBounce) {
            this.velocity.y = rawBounce;
            this.explicitLaunchCapY = Math.max(
              GameConfig.player.maxUpwardVelY,
              rawBounce
            );
          } else {
            this.velocity.y = Math.min(GameConfig.player.maxUpwardVelY, rawBounce);
          }
          this.isGrounded = false;
          this.isSliding = false;
          this.isDiveBombing = false;
          this.airFlapsRemaining = this.getMaxAirFlaps();
          this.airDodgesRemaining = 1;
          this.consecutiveAwningBounces += 1;
          if (this.consecutiveAwningBounces <= 2) {
            this.wingGlideRemaining = GameConfig.player.wingGlideDuration;
          }
          this.events?.onAwningBounce?.(landedBox.id);
          if (this.hasJetFizzAfterburner) {
            this.events?.onAfterburnerBlast?.(
              new THREE.Vector3(curX, nextFootY, curZ)
            );
          }
        } else {
          const wasGrounded = this.isGrounded;
          const impactSpeed = Math.abs(this.velocity.y);
          nextFootY = supportY;
          this.velocity.y = 0;
          this.isGrounded = true;
          this.consecutiveAwningBounces = 0;

          if (!wasGrounded) {
            this.landedTimer = 0;
            this.airDodgesRemaining = 1;
            this.wingGlideRemaining = GameConfig.player.wingGlideDuration;
            if (this.isDiveBombing) {
              this.isDiveBombing = false;
              this.events?.onDiveBombSlam?.(
                new THREE.Vector3(curX, nextFootY, curZ)
              );
            }
            if (impactSpeed > 1.5) {
              this.landDipOffset = -Math.min(
                GameConfig.player.landDipAmount,
                impactSpeed * 0.012
              );
              this.events?.onLand?.(impactSpeed);
            }
          } else {
            this.isDiveBombing = false;
          }
        }
      } else if (
        this.isGrounded &&
        this.velocity.y <= 0 &&
        stepDownSupportY > -Infinity
      ) {
        nextFootY = stepDownSupportY;
        this.velocity.y = 0;
        this.isGrounded = true;
        this.isDiveBombing = false;
      } else {
        this.isGrounded = false;
        if (nextFootY < -18) {
          curX = 0;
          curZ = 2.5;
          nextFootY = Math.max(this.floorTopY, 1.6);
          this.velocity.set(0, 0, 0);
          this.isGrounded = true;
          this.isDiveBombing = false;
          this.consecutiveAwningBounces = 0;
          this.wingGlideRemaining = GameConfig.player.wingGlideDuration;
        }
      }
    }

    this.position.set(curX, nextFootY + cameraHeight, curZ);
  }

  public applyCanalUpdraft(pushX: number, liftY: number): boolean {
    if (this.canalUpdraftCooldown > 0) return false;
    this.canalUpdraftCooldown = 0.65;

    const pushMag = Math.max(9.0, Math.abs(pushX));
    // Bounce back toward the nearest quay/piazza bank (canal spine centers near x ≈ +2m)
    if (this.position.x >= 2.0) {
      this.velocity.x = Math.max(this.velocity.x, pushMag);
    } else {
      this.velocity.x = Math.min(this.velocity.x, -pushMag);
    }
    // Near North/South canal water-gates, also push inward toward the arena center
    if (Math.abs(this.position.z) > 58) {
      const inwardZ = -Math.sign(this.position.z) * pushMag * 0.75;
      this.velocity.z =
        this.position.z > 0
          ? Math.min(this.velocity.z, inwardZ)
          : Math.max(this.velocity.z, inwardZ);
    }

    this.velocity.y = Math.min(
      GameConfig.player.maxUpwardVelY,
      Math.max(this.velocity.y, Math.max(liftY, 11.5))
    );
    this.isGrounded = false;
    this.isDiveBombing = false;
    this.airFlapsRemaining = this.getMaxAirFlaps();
    this.events?.onJump?.();
    return true;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.scene.remove(this.bodyMesh);
    this.bodyGeometry.dispose();
    this.bodyMaterial.dispose();

    this.disposeGroupResources(this.popgunMesh);
    this.disposeGroupResources(this.toothpickMesh);
    this.camera.remove(this.weaponPivot);

    this.viewmodel?.dispose();
    this.viewmodel = null;
    this.lastRawCollidersRef = null;
    this.cachedColliderSet = null;
    this.lastFloorCheckColliderSet = null;
    this.mobileAssistTargets.length = 0;
    this.mobileAssistTargetCount = 0;
  }

  private disposeGroupResources(group: THREE.Group): void {
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) {
        mesh.geometry.dispose();
      }
      if (mesh.material) {
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material.dispose();
        }
      }
    });
  }
}
