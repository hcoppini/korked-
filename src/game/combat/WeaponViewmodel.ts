import * as THREE from 'three';
import { GameConfig } from '../config/GameConfig.js';
import type {
  IWeaponViewmodel,
  WardrobeFinish,
  WeaponSlot,
  WeaponViewmodelState,
} from '../types/CombatTypes.js';

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

const POPGUN_REST_X = 0.27;
const POPGUN_REST_Y = -0.20;
const POPGUN_REST_Z = -0.43;

const TOOTHPICK_REST_X = 0.20;
const TOOTHPICK_REST_Y = -0.17;
const TOOTHPICK_REST_Z = -0.40;
const TOOTHPICK_ROT_X = 0.24;
const TOOTHPICK_ROT_Y = 0.24;
const TOOTHPICK_ROT_Z = 0.34;

const CORK_REST_Z = -0.32;

const FINISH_PALETTE: Record<
  WardrobeFinish,
  { glass: number; glassEmissive: number; stripe: number; foil: number }
> = {
  rosso: {
    glass: 0x1e5631,
    glassEmissive: 0x0a2614,
    stripe: 0xc2410c,
    foil: 0xf1c40f,
  },
  oro: {
    glass: 0x7c5812,
    glassEmissive: 0x422c04,
    stripe: 0xd97706,
    foil: 0xfff3a1,
  },
  verde: {
    glass: 0x14532d,
    glassEmissive: 0x064e3b,
    stripe: 0x0f766e,
    foil: 0xf59e0b,
  },
};

export class WeaponViewmodel implements IWeaponViewmodel {
  private readonly camera: THREE.Camera;
  private readonly root: THREE.Group;
  private readonly swayGroup: THREE.Group;
  private readonly popgunGroup: THREE.Group;
  private readonly toothpickGroup: THREE.Group;
  private readonly corkPlugMesh: THREE.Mesh;
  private readonly muzzleFlashMesh: THREE.Mesh;

  // Diegetic Bottle Gauge elements
  private readonly fizzGaugeMesh: THREE.Mesh;
  private readonly fizzGaugeMat: THREE.MeshBasicMaterial;
  private readonly chargeRingMesh: THREE.Mesh;
  private readonly chargeRingMat: THREE.MeshBasicMaterial;
  private readonly bubbles: THREE.Mesh[] = [];
  private readonly bubblePhases: number[] = [0.0, 0.27, 0.54, 0.81];

  // Wardrobe-tintable & reactive fizz-glow materials
  private glassMat!: THREE.MeshLambertMaterial;
  private stripeMat!: THREE.MeshLambertMaterial;
  private foilMat!: THREE.MeshLambertMaterial;
  private crestGlowMat!: THREE.MeshLambertMaterial;
  private baseGlassEmissive: number = 0x0a2614;
  private readonly glowColorScratch = new THREE.Color();
  private readonly goldGlowColor = new THREE.Color(0xfbbf24);
  private lastFinish: WardrobeFinish | null = null;

  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly materials = new Set<THREE.Material>();
  private readonly textures = new Set<THREE.Texture>();

  private disposed: boolean = false;
  private groundedWeight: number = 1.0;
  private speedWeight: number = 0.0;
  private rushBlend: number = 0.0;
  private chargeBlend: number = 0.0;
  private glideBlend: number = 0.0;
  private fireKick: number = 0.0;
  private reloadPop: number = 0.0;
  private flashTimer: number = 0.0;
  private bubbleClock: number = 0.0;
  private localStabProgress: number = 0.0;
  private localStabActive: boolean = false;

  constructor(camera: THREE.Camera) {
    this.camera = camera;

    this.root = new THREE.Group();
    this.swayGroup = new THREE.Group();
    this.popgunGroup = new THREE.Group();
    this.toothpickGroup = new THREE.Group();

    this.root.add(this.swayGroup);
    this.swayGroup.add(this.popgunGroup);
    this.swayGroup.add(this.toothpickGroup);

    const { corkPlug, muzzleFlash, fizzGauge, fizzGaugeMat, chargeRing, chargeRingMat } =
      this.buildPopgun();
    this.corkPlugMesh = corkPlug;
    this.muzzleFlashMesh = muzzleFlash;
    this.fizzGaugeMesh = fizzGauge;
    this.fizzGaugeMat = fizzGaugeMat;
    this.chargeRingMesh = chargeRing;
    this.chargeRingMat = chargeRingMat;
    this.buildToothpick();

    this.popgunGroup.position.set(POPGUN_REST_X, POPGUN_REST_Y, POPGUN_REST_Z);
    this.toothpickGroup.position.set(
      TOOTHPICK_REST_X,
      TOOTHPICK_REST_Y,
      TOOTHPICK_REST_Z
    );
    this.toothpickGroup.rotation.set(
      TOOTHPICK_ROT_X,
      TOOTHPICK_ROT_Y,
      TOOTHPICK_ROT_Z
    );

    this.toothpickGroup.visible = false;
    this.muzzleFlashMesh.visible = false;

    this.camera.add(this.root);
  }

  private addPart(
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    material: THREE.Material
  ): THREE.Mesh {
    this.geometries.add(geometry);
    this.materials.add(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.raycast = NOOP_RAYCAST;
    parent.add(mesh);
    return mesh;
  }

  private createCorkedLabelTexture(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') {
      return null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return null;
    }

    // Warm vintage cream parchment base
    ctx.fillStyle = '#f7ebd2';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle vertical parchment grain bands
    ctx.fillStyle = 'rgba(180, 130, 70, 0.08)';
    for (let x = 0; x < canvas.width; x += 24) {
      ctx.fillRect(x, 0, 8, canvas.height);
    }

    // Top & bottom gilded champagne foil trim rules
    ctx.fillStyle = '#d97706';
    ctx.fillRect(0, 10, canvas.width, 10);
    ctx.fillRect(0, canvas.height - 20, canvas.width, 10);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(0, 22, canvas.width, 4);
    ctx.fillRect(0, canvas.height - 26, canvas.width, 4);

    // Vintage crest stripe along bottom third
    ctx.fillStyle = '#9a3412';
    ctx.fillRect(0, canvas.height - 68, canvas.width, 28);

    // Stamp crisp CORKED vintage emblem at upper-top & upper-left bottle facets
    const centers = [145, 345];
    for (const cx of centers) {
      ctx.save();
      ctx.translate(cx, 118);
      ctx.rotate(-Math.PI / 2);

      // Gold diamond crest border
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 4;
      ctx.strokeRect(-72, -46, 144, 92);

      ctx.fillStyle = '#29170b';
      ctx.font = 'bold 34px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('CORKED', 0, -6);

      ctx.fillStyle = '#b45309';
      ctx.font = 'bold 13px Georgia, serif';
      ctx.fillText('VINTAGE FIZZ • ROMA', 0, 24);
      ctx.restore();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    this.textures.add(texture);
    return texture;
  }

  private buildPopgun(): {
    corkPlug: THREE.Mesh;
    muzzleFlash: THREE.Mesh;
    fizzGauge: THREE.Mesh;
    fizzGaugeMat: THREE.MeshBasicMaterial;
    chargeRing: THREE.Mesh;
    chargeRingMat: THREE.MeshBasicMaterial;
  } {
    this.glassMat = new THREE.MeshLambertMaterial({
      color: 0x1e5631,
      emissive: 0x0a2614,
      emissiveIntensity: 0.35,
    });
    const labelTex = this.createCorkedLabelTexture();
    const labelCreamMat = new THREE.MeshLambertMaterial({
      color: labelTex ? 0xffffff : 0xf7ebd2,
      map: labelTex ?? undefined,
    });
    this.stripeMat = new THREE.MeshLambertMaterial({ color: 0xc2410c });
    this.foilMat = new THREE.MeshLambertMaterial({
      color: 0xf1c40f,
      emissive: 0x78350f,
      emissiveIntensity: 0.18,
    });
    const goldTrimMat = new THREE.MeshLambertMaterial({
      color: 0xfbbf24,
      emissive: 0x92400e,
      emissiveIntensity: 0.25,
    });
    this.crestGlowMat = new THREE.MeshLambertMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.2,
    });
    const puntMat = new THREE.MeshLambertMaterial({ color: 0x12351e });
    const corkMat = new THREE.MeshLambertMaterial({
      color: GameConfig.colors.cork,
      emissive: 0x3b220a,
      emissiveIntensity: 0.25,
    });
    const flashMat = new THREE.MeshBasicMaterial({
      color: GameConfig.colors.muzzleColor,
      transparent: true,
      opacity: 0.9,
    });
    const fizzGaugeMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.95,
    });
    const fizzSlotMat = new THREE.MeshBasicMaterial({
      color: 0x0b1610,
    });
    const chargeRingMat = new THREE.MeshBasicMaterial({
      color: 0xffd32a,
      transparent: true,
      opacity: 0.0,
    });
    const bubbleMat = new THREE.MeshBasicMaterial({
      color: 0xfff3a1,
      transparent: true,
      opacity: 0.9,
    });

    // Bottle base / punt
    const baseGeo = new THREE.CylinderGeometry(0.068, 0.066, 0.03, 12);
    baseGeo.rotateX(Math.PI / 2);
    const base = this.addPart(this.popgunGroup, baseGeo, puntMat);
    base.position.set(0, -0.008, 0.085);

    // Main bottle body
    const bodyGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.22, 12);
    bodyGeo.rotateX(Math.PI / 2);
    const body = this.addPart(this.popgunGroup, bodyGeo, this.glassMat);
    body.position.set(0, -0.008, -0.035);

    // Cream-and-gold vintage CORKED label wrap + gilded border rings + embossed crest badge
    const labelGeo = new THREE.CylinderGeometry(0.0705, 0.0705, 0.13, 16);
    labelGeo.rotateX(Math.PI / 2);
    const label = this.addPart(this.popgunGroup, labelGeo, labelCreamMat);
    label.position.set(0, -0.008, -0.03);

    const labelTrimGeo = new THREE.CylinderGeometry(0.0715, 0.0715, 0.008, 16);
    labelTrimGeo.rotateX(Math.PI / 2);
    const labelTrimFront = this.addPart(this.popgunGroup, labelTrimGeo, goldTrimMat);
    labelTrimFront.position.set(0, -0.008, -0.094);
    const labelTrimBack = this.addPart(this.popgunGroup, labelTrimGeo, goldTrimMat);
    labelTrimBack.position.set(0, -0.008, 0.034);

    const stripeGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.024, 16);
    stripeGeo.rotateX(Math.PI / 2);
    const stripe = this.addPart(this.popgunGroup, stripeGeo, this.stripeMat);
    stripe.position.set(0, -0.008, -0.056);

    // Embossed gold & cream CORKED crest badge on visible upper bottle flank
    const crestFrameGeo = new THREE.BoxGeometry(0.034, 0.008, 0.066);
    const crestFrame = this.addPart(this.popgunGroup, crestFrameGeo, goldTrimMat);
    crestFrame.position.set(0.042, 0.042, -0.025);
    crestFrame.rotation.z = -0.78;

    const crestSealGeo = new THREE.BoxGeometry(0.024, 0.011, 0.052);
    const crestSeal = this.addPart(this.popgunGroup, crestSealGeo, this.crestGlowMat);
    crestSeal.position.set(0.044, 0.044, -0.025);
    crestSeal.rotation.z = -0.78;

    const crestWaxGeo = new THREE.CylinderGeometry(0.010, 0.010, 0.013, 8);
    const crestWax = this.addPart(this.popgunGroup, crestWaxGeo, this.stripeMat);
    crestWax.position.set(0.045, 0.045, -0.025);
    crestWax.rotation.z = -0.78;

    // Diegetic Fizz-Pressure Sight-Glass Strip along top-left bottle spine (visible to FPS eye)
    const slotGeo = new THREE.BoxGeometry(0.016, 0.014, 0.17);
    const slot = this.addPart(this.popgunGroup, slotGeo, fizzSlotMat);
    slot.position.set(-0.028, 0.056, -0.035);

    const gaugeGeo = new THREE.BoxGeometry(0.011, 0.014, 0.16);
    const fizzGauge = this.addPart(this.popgunGroup, gaugeGeo, fizzGaugeMat);
    fizzGauge.position.set(-0.028, 0.060, -0.035);

    // 4 rising fizz bubbles along the spine sight-glass
    const bubbleGeo = new THREE.SphereGeometry(0.007, 6, 5);
    for (let i = 0; i < 4; i++) {
      const b = this.addPart(this.popgunGroup, bubbleGeo, bubbleMat);
      b.position.set(-0.028 + (i % 2 === 0 ? -0.003 : 0.003), 0.066, 0.03 - i * 0.04);
      this.bubbles.push(b);
    }

    // Tapered wine bottle shoulder
    const shoulderGeo = new THREE.CylinderGeometry(0.028, 0.068, 0.075, 12);
    shoulderGeo.rotateX(Math.PI / 2);
    const shoulder = this.addPart(this.popgunGroup, shoulderGeo, this.glassMat);
    shoulder.position.set(0, 0.0, -0.175);

    // Bottle neck
    const neckGeo = new THREE.CylinderGeometry(0.026, 0.028, 0.11, 10);
    neckGeo.rotateX(Math.PI / 2);
    const neck = this.addPart(this.popgunGroup, neckGeo, this.glassMat);
    neck.position.set(0, 0.006, -0.255);

    // Gilded champagne neck foil collar, tapered skirt & muselet wire-hood rings
    const foilGeo = new THREE.CylinderGeometry(0.029, 0.030, 0.054, 12);
    foilGeo.rotateX(Math.PI / 2);
    const foil = this.addPart(this.popgunGroup, foilGeo, this.foilMat);
    foil.position.set(0, 0.006, -0.245);

    const foilSkirtGeo = new THREE.CylinderGeometry(0.030, 0.041, 0.032, 12);
    foilSkirtGeo.rotateX(Math.PI / 2);
    const foilSkirt = this.addPart(this.popgunGroup, foilSkirtGeo, this.foilMat);
    foilSkirt.position.set(0, 0.004, -0.205);

    const foilLipRingGeo = new THREE.TorusGeometry(0.032, 0.0042, 6, 14);
    const foilLipRing = this.addPart(this.popgunGroup, foilLipRingGeo, goldTrimMat);
    foilLipRing.position.set(0, 0.006, -0.284);

    const museletRingGeo = new THREE.TorusGeometry(0.024, 0.0032, 6, 12);
    const museletRing = this.addPart(this.popgunGroup, museletRingGeo, goldTrimMat);
    museletRing.position.set(0, 0.008, -0.308);

    // Railgun charge halo ring around muzzle neck
    const chargeRingGeo = new THREE.TorusGeometry(0.038, 0.006, 6, 16);
    const chargeRing = this.addPart(this.popgunGroup, chargeRingGeo, chargeRingMat);
    chargeRing.position.set(0, 0.006, -0.295);

    const lipGeo = new THREE.CylinderGeometry(0.034, 0.032, 0.018, 10);
    lipGeo.rotateX(Math.PI / 2);
    const lip = this.addPart(this.popgunGroup, lipGeo, this.glassMat);
    lip.position.set(0, 0.006, -0.295);

    // Seated champagne cork protruding from bottle neck
    const corkGeo = new THREE.CylinderGeometry(0.024, 0.020, 0.068, 9);
    corkGeo.rotateX(Math.PI / 2);
    const corkPlug = this.addPart(this.popgunGroup, corkGeo, corkMat);
    corkPlug.position.set(0, 0.008, CORK_REST_Z);

    // Muzzle flash burst at neck tip
    const flashGeo = new THREE.OctahedronGeometry(0.065, 0);
    const muzzleFlash = this.addPart(this.popgunGroup, flashGeo, flashMat);
    muzzleFlash.position.set(0, 0.008, -0.36);

    return {
      corkPlug,
      muzzleFlash,
      fizzGauge,
      fizzGaugeMat,
      chargeRing,
      chargeRingMat,
    };
  }

  private buildToothpick(): void {
    const shaftMat = new THREE.MeshLambertMaterial({
      color: GameConfig.colors.toothpick,
    });
    const tipMat = new THREE.MeshBasicMaterial({
      color: GameConfig.colors.muzzleColor,
    });
    const wrapMat = new THREE.MeshLambertMaterial({ color: 0xe74c3c });
    const trimMat = new THREE.MeshLambertMaterial({ color: 0xf1c40f });
    const oliveMat = new THREE.MeshLambertMaterial({
      color: 0x6b8e23,
      emissive: 0x1b2a08,
      emissiveIntensity: 0.2,
    });
    const pimentoMat = new THREE.MeshLambertMaterial({ color: 0xd9480f });

    const shaftGeo = new THREE.CylinderGeometry(0.003, 0.02, 0.42, 6);
    shaftGeo.rotateX(-Math.PI / 2);
    const shaft = this.addPart(this.toothpickGroup, shaftGeo, shaftMat);
    shaft.position.set(0, 0, -0.09);

    const oliveGeo = new THREE.SphereGeometry(0.046, 10, 8);
    oliveGeo.scale(1.0, 0.96, 1.32);
    const olive = this.addPart(this.toothpickGroup, oliveGeo, oliveMat);
    olive.position.set(0, 0, -0.205);

    const pimentoGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.018, 8);
    pimentoGeo.rotateX(-Math.PI / 2);
    const pimento = this.addPart(this.toothpickGroup, pimentoGeo, pimentoMat);
    pimento.position.set(0, 0, -0.258);

    const tipGeo = new THREE.ConeGeometry(0.008, 0.085, 6);
    tipGeo.rotateX(-Math.PI / 2);
    const tip = this.addPart(this.toothpickGroup, tipGeo, tipMat);
    tip.position.set(0, 0, -0.315);

    const wrapGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.09, 6);
    wrapGeo.rotateX(-Math.PI / 2);
    const wrap = this.addPart(this.toothpickGroup, wrapGeo, wrapMat);
    wrap.position.set(0, 0, 0.06);

    const trimGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.014, 6);
    trimGeo.rotateX(-Math.PI / 2);
    const trimFront = this.addPart(this.toothpickGroup, trimGeo, trimMat);
    trimFront.position.set(0, 0, 0.015);

    const trimBack = this.addPart(this.toothpickGroup, trimGeo, trimMat);
    trimBack.position.set(0, 0, 0.105);
  }

  private applyWardrobeFinish(finish: WardrobeFinish): void {
    if (finish === this.lastFinish) return;
    this.lastFinish = finish;
    const pal = FINISH_PALETTE[finish] ?? FINISH_PALETTE.rosso;
    this.baseGlassEmissive = pal.glassEmissive;
    this.glassMat.color.setHex(pal.glass);
    this.glassMat.emissive.setHex(pal.glassEmissive);
    this.stripeMat.color.setHex(pal.stripe);
    this.foilMat.color.setHex(pal.foil);
  }

  public triggerFireKick(): void {
    if (this.disposed) return;
    this.fireKick = 1.0;
    this.flashTimer = 0.065;
  }

  public triggerStab(): void {
    if (this.disposed) return;
    this.localStabActive = true;
    this.localStabProgress = 0.0;
  }

  public triggerReloadPop(): void {
    if (this.disposed) return;
    this.reloadPop = 1.0;
  }

  public setVisible(visible: boolean): void {
    if (this.disposed) return;
    this.root.visible = visible;
  }

  public update(
    dt: number,
    state: WeaponViewmodelState & { weaponSlot?: WeaponSlot }
  ): void {
    if (this.disposed || !Number.isFinite(dt) || dt <= 0) {
      return;
    }

    const step = Math.min(dt, 0.05);
    const isBulletTime =
      Boolean(state.isInfraredActive) && (state.focusSlowMoRatio ?? 0) > 0.01;
    this.bubbleClock += step * (1.4 + state.railgunCharge * 5.0 + (isBulletTime ? 1.8 : 0));

    if (state.wardrobeFinish) {
      this.applyWardrobeFinish(state.wardrobeFinish);
    }

    // 1. Modal weapon & seated cork visibility
    const showToothpick =
      state.isRush || state.isStabbing || state.weaponSlot === 'shiv';
    this.popgunGroup.visible = !showToothpick;
    this.toothpickGroup.visible = showToothpick;
    this.corkPlugMesh.visible = !showToothpick && state.hasCork;

    // 2. Smooth locomotion weights
    const targetGrounded = state.isGrounded ? 1.0 : 0.22;
    const targetSpeed = Math.min(Math.max(state.moveSpeedRatio, 0), 1.5);
    const targetRush = state.isRush || state.weaponSlot === 'shiv' ? 1.0 : 0.0;
    const targetCharge = state.isChargingRailgun ? state.railgunCharge : 0.0;
    const targetGlide = state.isGliding ? 1.0 : 0.0;

    this.groundedWeight +=
      (targetGrounded - this.groundedWeight) * (1 - Math.exp(-10 * step));
    this.speedWeight +=
      (targetSpeed - this.speedWeight) * (1 - Math.exp(-12 * step));
    this.rushBlend += (targetRush - this.rushBlend) * (1 - Math.exp(-14 * step));
    this.chargeBlend += (targetCharge - this.chargeBlend) * (1 - Math.exp(-18 * step));
    this.glideBlend += (targetGlide - this.glideBlend) * (1 - Math.exp(-10 * step));

    // Figure-8 movement sway + air float + rush/glide tilt
    const swayAmt = this.speedWeight * this.groundedWeight * (1 - this.chargeBlend * 0.65);
    const airLift = state.isGrounded ? 0 : 0.012;
    this.swayGroup.position.set(
      Math.cos(state.bobPhase * 0.5) * 0.014 * swayAmt,
      Math.abs(Math.sin(state.bobPhase)) * -0.012 * swayAmt + airLift,
      0
    );
    this.swayGroup.rotation.z =
      Math.cos(state.bobPhase * 0.5) * -0.025 * swayAmt -
      0.04 * this.rushBlend +
      0.06 * this.glideBlend;

    // 3. Popgun fire kick, muzzle flash, diegetic fizz gauge & charge vibration
    this.fireKick *= Math.exp(-16 * step);
    if (this.fireKick < 0.001) this.fireKick = 0;

    this.reloadPop *= Math.exp(-14 * step);
    if (this.reloadPop < 0.001) this.reloadPop = 0;

    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - step);
    }

    this.muzzleFlashMesh.visible = !showToothpick && this.flashTimer > 0;
    if (this.muzzleFlashMesh.visible) {
      const flashScale = 0.75 + (this.flashTimer / 0.065) * 0.6;
      this.muzzleFlashMesh.scale.setScalar(flashScale);
      this.muzzleFlashMesh.rotation.z += step * 28;
    }

    // Diegetic Fizz-Pressure Gauge scale & color + reactive fizz glow (Railgun charge / Bullet-Time)
    const pressureFrac = THREE.MathUtils.clamp(state.fizzPressure, 0, 1);
    const bulletTimePulse = isBulletTime
      ? 0.55 + 0.25 * Math.sin(this.bubbleClock * 3.2)
      : 0;
    const fizzGlowLevel = Math.max(
      state.isChargingRailgun ? state.railgunCharge : 0,
      bulletTimePulse
    );

    this.glowColorScratch.setHex(this.baseGlassEmissive);
    if (fizzGlowLevel > 0.01) {
      this.glowColorScratch.lerp(this.goldGlowColor, Math.min(0.72, fizzGlowLevel * 0.72));
    }
    this.glassMat.emissive.copy(this.glowColorScratch);
    this.glassMat.emissiveIntensity = 0.35 + fizzGlowLevel * 0.95;
    this.foilMat.emissiveIntensity = 0.18 + fizzGlowLevel * 0.75;
    this.crestGlowMat.emissiveIntensity = 0.20 + fizzGlowLevel * 1.1;

    this.fizzGaugeMesh.visible = pressureFrac > 0.01;
    this.fizzGaugeMesh.scale.z = Math.max(0.02, pressureFrac);
    this.fizzGaugeMesh.position.z = 0.045 - pressureFrac * 0.08;
    if (state.isChargingRailgun) {
      this.fizzGaugeMat.color.setHex(0xffd32a);
    } else if (isBulletTime) {
      this.fizzGaugeMat.color.setHex(0x7dd3fc);
    } else if (pressureFrac <= 0.26) {
      this.fizzGaugeMat.color.setHex(0xf97316);
    } else {
      this.fizzGaugeMat.color.setHex(0x34d399);
    }

    // Rising fizz bubbles along bottle spine
    for (let i = 0; i < this.bubbles.length; i++) {
      const b = this.bubbles[i];
      b.visible = pressureFrac > 0.05;
      if (b.visible) {
        const phase = (this.bubbleClock * 0.45 + this.bubblePhases[i]) % 1.0;
        const span = 0.14 * pressureFrac;
        b.position.z = 0.035 - phase * span;
        const pulse = 0.7 + 0.5 * Math.sin(phase * Math.PI);
        b.scale.setScalar(pulse * (1 + fizzGlowLevel * 0.45));
      }
    }

    // Golden charge halo around bottle neck (dims warm amber while warming up, bright gold when LMB-ready)
    if (state.isChargingRailgun) {
      this.chargeRingMat.color.setHex(
        state.railgunCharge >= 0.99
          ? 0xfff59d
          : state.railgunCharge >= GameConfig.combat.railgunMinCharge
            ? 0xffd32a
            : 0xf59e0b
      );
      this.chargeRingMat.opacity = 0.25 + state.railgunCharge * 0.75;
    } else if (isBulletTime) {
      this.chargeRingMat.color.setHex(0x7dd3fc);
      this.chargeRingMat.opacity = 0.28 + bulletTimePulse * 0.35;
    } else {
      this.chargeRingMat.opacity = 0;
    }
    this.chargeRingMesh.scale.setScalar(1 + state.railgunCharge * 0.35);

    // Tactile vibration & aim-pull during Railgun charge
    const vibX =
      state.isChargingRailgun && state.railgunCharge > 0.3
        ? Math.sin(this.bubbleClock * 36) * 0.0038 * state.railgunCharge
        : 0;
    const vibY =
      state.isChargingRailgun && state.railgunCharge > 0.3
        ? Math.cos(this.bubbleClock * 44) * 0.0032 * state.railgunCharge
        : 0;

    this.popgunGroup.position.set(
      POPGUN_REST_X - this.chargeBlend * 0.065 + vibX,
      POPGUN_REST_Y + this.fireKick * 0.015 + this.chargeBlend * 0.025 + vibY,
      POPGUN_REST_Z + this.fireKick * 0.07 + this.chargeBlend * 0.04
    );
    this.popgunGroup.rotation.set(
      0.08 + this.fireKick * 0.24 + Math.sin(this.reloadPop * Math.PI) * 0.08,
      0.14 - this.chargeBlend * 0.08,
      -0.06
    );

    const corkScale = 1 + this.reloadPop * 0.45;
    this.corkPlugMesh.scale.setScalar(corkScale);
    const creep = state.isChargingRailgun ? state.railgunCharge * 0.045 : 0;
    this.corkPlugMesh.position.z = CORK_REST_Z - this.reloadPop * 0.05 - creep;

    // 4. Toothpick shiv rush posture & stab thrust
    let stabP = 0;
    if (state.isStabbing) {
      this.localStabActive = false;
      this.localStabProgress = 0;
      stabP = THREE.MathUtils.clamp(state.stabProgress, 0, 1);
    } else if (this.localStabActive) {
      this.localStabProgress += step / 0.18;
      if (this.localStabProgress >= 1) {
        this.localStabActive = false;
        this.localStabProgress = 0;
        stabP = 0;
      } else {
        stabP = this.localStabProgress;
      }
    }

    const thrust = stabP > 0 ? Math.pow(Math.sin(stabP * Math.PI), 0.7) : 0;
    const rushBreath =
      state.isRush || state.weaponSlot === 'shiv'
        ? Math.sin(state.bobPhase * 0.5) * 0.008
        : 0;

    this.toothpickGroup.position.set(
      TOOTHPICK_REST_X - thrust * 0.09,
      TOOTHPICK_REST_Y + thrust * 0.03 + rushBreath,
      TOOTHPICK_REST_Z - thrust * 0.3
    );
    this.toothpickGroup.rotation.set(
      TOOTHPICK_ROT_X - thrust * 0.26,
      TOOTHPICK_ROT_Y + thrust * 0.14,
      TOOTHPICK_ROT_Z + thrust * 0.55
    );
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.camera.remove(this.root);

    this.geometries.forEach((geo) => geo.dispose());
    this.materials.forEach((mat) => mat.dispose());
    this.textures.forEach((tex) => tex.dispose());
    this.geometries.clear();
    this.materials.clear();
    this.textures.clear();
    this.bubbles.length = 0;
  }
}
