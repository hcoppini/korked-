import * as THREE from 'three';
import { GameConfig } from '../config/GameConfig.js';
import type {
  IWeaponViewmodel,
  PopgunVariantId,
  ShivVariantId,
  WardrobeFinish,
  WardrobeLoadout,
  WeaponSlot,
  WeaponViewmodelState,
  WingBlingId,
} from '../types/CombatTypes.js';

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

// Shoulder/forearm anchor at the bottom-right edge of the first-person frame.
// Combined with WRIST_BASE_POS (-0.17, 0.15, -0.22), the resting weapon sits at (0.27, -0.20, -0.43).
const WING_PIVOT_REST_X = 0.44;
const WING_PIVOT_REST_Y = -0.35;
const WING_PIVOT_REST_Z = -0.21;

const WRIST_BASE_X = -0.17;
const WRIST_BASE_Y = 0.15;
const WRIST_BASE_Z = -0.22;

const POPGUN_LOCAL_X = 0.0;
const POPGUN_LOCAL_Y = 0.0;
const POPGUN_LOCAL_Z = 0.0;
const POPGUN_ROT_X = 0.08;
const POPGUN_ROT_Y = 0.14;
const POPGUN_ROT_Z = -0.06;

const TOOTHPICK_LOCAL_X = 0.012;
const TOOTHPICK_LOCAL_Y = -0.018;
const TOOTHPICK_LOCAL_Z = -0.035;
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

interface PrimaryFeatherNode {
  mesh: THREE.Mesh;
  baseRx: number;
  baseRy: number;
  baseRz: number;
}

export class WeaponViewmodel implements IWeaponViewmodel {
  private readonly camera: THREE.Camera;
  private readonly root: THREE.Group;
  private readonly swayGroup: THREE.Group;

  // Single visible right-side pigeon wing rig
  protected readonly wingPivotGroup: THREE.Group;
  protected readonly wingArmGroup: THREE.Group;
  protected readonly wingWristGroup: THREE.Group;
  protected readonly wingAccessoryMount: THREE.Group;
  protected readonly wingFanGroup: THREE.Group;

  // Weapon mounts cradled directly by the wrist & grip feathers
  protected readonly popgunGroup: THREE.Group;
  protected readonly popgunSkinMount: THREE.Group;
  protected readonly toothpickGroup: THREE.Group;
  protected readonly shivSkinMount: THREE.Group;

  private readonly corkPlugMesh: THREE.Mesh;
  private readonly muzzleFlashMesh: THREE.Mesh;

  // Diegetic Bottle Gauge elements (kept directly on popgunGroup across skin swaps)
  private readonly fizzGaugeMesh: THREE.Mesh;
  private readonly fizzGaugeMat: THREE.MeshBasicMaterial;
  private readonly chargeRingMesh: THREE.Mesh;
  private readonly chargeRingMat: THREE.MeshBasicMaterial;
  private readonly bubbles: THREE.Mesh[] = [];
  private readonly bubblePhases: number[] = [0.0, 0.27, 0.54, 0.81];
  private readonly primaryFeathers: PrimaryFeatherNode[] = [];

  // Wardrobe-tintable & reactive fizz-glow materials
  protected glassMat!: THREE.MeshLambertMaterial;
  protected stripeMat!: THREE.MeshLambertMaterial;
  protected foilMat!: THREE.MeshLambertMaterial;
  protected crestGlowMat!: THREE.MeshLambertMaterial;
  private corkedLabelMat!: THREE.MeshLambertMaterial;
  private goldTrimMat!: THREE.MeshLambertMaterial;
  private baseGlassEmissive: number = 0x0a2614;
  private readonly glowColorScratch = new THREE.Color();
  private readonly goldGlowColor = new THREE.Color(0xfbbf24);
  private readonly prismVioletColor = new THREE.Color(0x9333ea);
  private lastFinish: WardrobeFinish | null = null;
  private lastBottleSlot: WeaponSlot | null = null;
  private lastPopgunVariant: PopgunVariantId | null = null;
  private activeBottleSlot: WeaponSlot = 'popgun';
  private activePopgunVariant: PopgunVariantId = 'classic_bottle';
  private activeShivVariant: ShivVariantId = 'classic_toothpick';
  private activeWingBling: WingBlingId = 'none';
  private breadCharmPivot: THREE.Group | null = null;

  // Resource tracking for leak-free disposal & Plan 4 swappable mount cleanup
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly materials = new Set<THREE.Material>();
  private readonly textures = new Set<THREE.Texture>();
  private readonly persistentMaterials = new Set<THREE.Material>();
  private readonly mountGeometries = new Map<THREE.Group, Set<THREE.BufferGeometry>>();
  private readonly mountMaterials = new Map<THREE.Group, Set<THREE.Material>>();
  private readonly mountTextures = new Map<THREE.Group, Set<THREE.Texture>>();

  private disposed: boolean = false;
  private groundedWeight: number = 1.0;
  private speedWeight: number = 0.0;
  private rushBlend: number = 0.0;
  private chargeBlend: number = 0.0;
  private glideBlend: number = 0.0;
  private wingBrakeBlend: number = 0.0;
  private fireKick: number = 0.0;
  private reloadPop: number = 0.0;
  private parryFlash: number = 0.0;
  private flashTimer: number = 0.0;
  private bubbleClock: number = 0.0;
  private wingFlutterClock: number = 0.0;
  private shivTwirlClock: number = 0.0;
  private shivTwirlAngle: number = 0.0;
  private localStabProgress: number = 0.0;
  private localStabActive: boolean = false;

  protected wingCovertMat!: THREE.MeshLambertMaterial;
  protected wingTipMat!: THREE.MeshLambertMaterial;
  protected wingBarMat!: THREE.MeshLambertMaterial;
  protected wingIridescentMat!: THREE.MeshLambertMaterial;

  constructor(camera: THREE.Camera) {
    this.camera = camera;

    this.root = new THREE.Group();
    this.swayGroup = new THREE.Group();

    this.wingPivotGroup = new THREE.Group();
    this.wingArmGroup = new THREE.Group();
    this.wingWristGroup = new THREE.Group();
    this.wingAccessoryMount = new THREE.Group();
    this.wingFanGroup = new THREE.Group();

    this.popgunGroup = new THREE.Group();
    this.popgunSkinMount = new THREE.Group();
    this.toothpickGroup = new THREE.Group();
    this.shivSkinMount = new THREE.Group();

    this.root.add(this.swayGroup);
    this.swayGroup.add(this.wingPivotGroup);

    this.wingPivotGroup.add(this.wingArmGroup);
    this.wingPivotGroup.add(this.wingWristGroup);

    this.wingWristGroup.add(this.wingAccessoryMount);
    this.wingWristGroup.add(this.wingFanGroup);
    this.wingWristGroup.add(this.popgunGroup);
    this.wingWristGroup.add(this.toothpickGroup);

    this.popgunGroup.add(this.popgunSkinMount);
    this.toothpickGroup.add(this.shivSkinMount);

    this.wingPivotGroup.position.set(
      WING_PIVOT_REST_X,
      WING_PIVOT_REST_Y,
      WING_PIVOT_REST_Z
    );
    this.wingWristGroup.position.set(WRIST_BASE_X, WRIST_BASE_Y, WRIST_BASE_Z);
    // Shifted outward (+X) & back (+Z) along the forearm covert cuff so no wingBling
    // ever intersects the champagne bottle, soda can, shiv handle, or bottom-left corner.
    this.wingAccessoryMount.position.set(0.098, -0.058, 0.128);
    this.wingAccessoryMount.rotation.set(0.06, 0.10, -0.14);

    const { corkPlug, muzzleFlash, fizzGauge, fizzGaugeMat, chargeRing, chargeRingMat } =
      this.buildPopgun();
    this.corkPlugMesh = corkPlug;
    this.muzzleFlashMesh = muzzleFlash;
    this.fizzGaugeMesh = fizzGauge;
    this.fizzGaugeMat = fizzGaugeMat;
    this.chargeRingMesh = chargeRing;
    this.chargeRingMat = chargeRingMat;

    this.rebuildShivSkin();
    this.rebuildWingBling();
    this.initWingMaterials();
    this.buildSingleRightWing();
    this.applyBottleStyle('rosso', 'popgun', true);

    this.popgunGroup.position.set(POPGUN_LOCAL_X, POPGUN_LOCAL_Y, POPGUN_LOCAL_Z);
    this.popgunGroup.rotation.set(POPGUN_ROT_X, POPGUN_ROT_Y, POPGUN_ROT_Z);

    this.toothpickGroup.position.set(
      TOOTHPICK_LOCAL_X,
      TOOTHPICK_LOCAL_Y,
      TOOTHPICK_LOCAL_Z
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

  protected addPart(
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

  /**
   * Registers geometry/material onto a swappable skin or accessory mount so Plan 4
   * can swap cosmetics without leaking Three.js buffers or disposing shared materials.
   */
  protected addMountPart(
    mount: THREE.Group,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    parent: THREE.Object3D = mount
  ): THREE.Mesh {
    let geos = this.mountGeometries.get(mount);
    if (!geos) {
      geos = new Set<THREE.BufferGeometry>();
      this.mountGeometries.set(mount, geos);
    }
    geos.add(geometry);

    if (!this.persistentMaterials.has(material)) {
      let mats = this.mountMaterials.get(mount);
      if (!mats) {
        mats = new Set<THREE.Material>();
        this.mountMaterials.set(mount, mats);
      }
      mats.add(material);
    }

    return this.addPart(parent, geometry, material);
  }

  protected addMountTexture(
    mount: THREE.Group,
    texture: THREE.Texture
  ): THREE.Texture {
    this.textures.add(texture);
    let texs = this.mountTextures.get(mount);
    if (!texs) {
      texs = new Set<THREE.Texture>();
      this.mountTextures.set(mount, texs);
    }
    texs.add(texture);
    return texture;
  }

  /**
   * Removes all children from a swappable mount group and disposes any
   * mount-owned geometries, materials, and textures.
   */
  protected clearMount(mount: THREE.Group): void {
    mount.clear();

    const geos = this.mountGeometries.get(mount);
    if (geos) {
      geos.forEach((geo) => {
        geo.dispose();
        this.geometries.delete(geo);
      });
      geos.clear();
    }

    const mats = this.mountMaterials.get(mount);
    if (mats) {
      mats.forEach((mat) => {
        if (!this.persistentMaterials.has(mat)) {
          mat.dispose();
          this.materials.delete(mat);
        }
      });
      mats.clear();
    }

    const texs = this.mountTextures.get(mount);
    if (texs) {
      texs.forEach((tex) => {
        tex.dispose();
        this.textures.delete(tex);
      });
      texs.clear();
    }
  }

  private registerPersistentMaterial<T extends THREE.Material>(material: T): T {
    this.persistentMaterials.add(material);
    this.materials.add(material);
    return material;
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
    this.glassMat = this.registerPersistentMaterial(
      new THREE.MeshLambertMaterial({
        color: 0x1e5631,
        emissive: 0x0a2614,
        emissiveIntensity: 0.35,
      })
    );
    const labelTex = this.createCorkedLabelTexture();
    this.corkedLabelMat = this.registerPersistentMaterial(
      new THREE.MeshLambertMaterial({
        color: labelTex ? 0xffffff : 0xf7ebd2,
        map: labelTex ?? undefined,
      })
    );
    this.stripeMat = this.registerPersistentMaterial(
      new THREE.MeshLambertMaterial({ color: 0xc2410c })
    );
    this.foilMat = this.registerPersistentMaterial(
      new THREE.MeshLambertMaterial({
        color: 0xf1c40f,
        emissive: 0x78350f,
        emissiveIntensity: 0.18,
      })
    );
    this.goldTrimMat = this.registerPersistentMaterial(
      new THREE.MeshLambertMaterial({
        color: 0xfbbf24,
        emissive: 0x92400e,
        emissiveIntensity: 0.25,
      })
    );
    this.crestGlowMat = this.registerPersistentMaterial(
      new THREE.MeshLambertMaterial({
        color: 0xfef3c7,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.2,
      })
    );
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

    // Swappable bottle skin parts live inside popgunSkinMount
    this.rebuildPopgunSkin();

    // Diegetic Fizz-Pressure Sight-Glass Strip along top-left bottle spine (persistent on popgunGroup)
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

    // Railgun charge halo ring around muzzle neck
    const chargeRingGeo = new THREE.TorusGeometry(0.038, 0.006, 6, 16);
    const chargeRing = this.addPart(this.popgunGroup, chargeRingGeo, chargeRingMat);
    chargeRing.position.set(0, 0.006, -0.295);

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

  public applyWardrobeLoadout(loadout: WardrobeLoadout): void {
    if (this.disposed) return;

    if (loadout.popgun !== this.activePopgunVariant) {
      this.activePopgunVariant = loadout.popgun;
      this.rebuildPopgunSkin();
      this.applyBottleStyle(
        this.lastFinish ?? 'rosso',
        this.activeBottleSlot,
        true
      );
    }

    if (loadout.shiv !== this.activeShivVariant) {
      this.activeShivVariant = loadout.shiv;
      this.rebuildShivSkin();
    }

    if (loadout.wingBling !== this.activeWingBling) {
      this.activeWingBling = loadout.wingBling;
      this.rebuildWingBling();
    }
  }

  private rebuildPopgunSkin(): void {
    this.clearMount(this.popgunSkinMount);
    switch (this.activePopgunVariant) {
      case 'crushed_soda_can':
        this.buildCrushedSodaCanSkin();
        break;
      case 'taped_street_bottle':
        this.buildTapedStreetBottleSkin();
        break;
      case 'champagne_cannon':
        this.buildChampagneCannonSkin();
        break;
      case 'classic_bottle':
      default:
        this.buildClassicBottleSkin();
        break;
    }
  }

  private rebuildShivSkin(): void {
    this.clearMount(this.shivSkinMount);
    switch (this.activeShivVariant) {
      case 'rusty_tin_shiv':
        this.buildRustyTinShivSkin();
        break;
      case 'pretzel_stick':
        this.buildPretzelStickSkin();
        break;
      case 'bent_fork':
        this.buildBentForkSkin();
        break;
      case 'classic_toothpick':
      default:
        this.buildClassicToothpickSkin();
        break;
    }
  }

  private rebuildWingBling(): void {
    this.breadCharmPivot = null;
    this.clearMount(this.wingAccessoryMount);
    switch (this.activeWingBling) {
      case 'bottle_cap_ring':
        this.buildBottleCapRingBling();
        break;
      case 'rubber_band_bracelet':
        this.buildRubberBandBraceletBling();
        break;
      case 'bread_crust_charm':
        this.buildBreadCrustCharmBling();
        break;
      case 'foil_cuff':
        this.buildFoilCuffBling();
        break;
      case 'golden_halo':
        this.buildGoldenHaloBling();
        break;
      case 'none':
      default:
        break;
    }
  }

  private buildClassicBottleSkin(): void {
    const puntMat = new THREE.MeshLambertMaterial({ color: 0x12351e });

    // Bottle base / punt
    const baseGeo = new THREE.CylinderGeometry(0.068, 0.066, 0.03, 12);
    baseGeo.rotateX(Math.PI / 2);
    const base = this.addMountPart(this.popgunSkinMount, baseGeo, puntMat);
    base.position.set(0, -0.008, 0.085);

    // Main bottle body
    const bodyGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.22, 12);
    bodyGeo.rotateX(Math.PI / 2);
    const body = this.addMountPart(this.popgunSkinMount, bodyGeo, this.glassMat);
    body.position.set(0, -0.008, -0.035);

    // Cream-and-gold vintage CORKED label wrap + gilded border rings + embossed crest badge
    const labelGeo = new THREE.CylinderGeometry(0.0705, 0.0705, 0.13, 16);
    labelGeo.rotateX(Math.PI / 2);
    const label = this.addMountPart(
      this.popgunSkinMount,
      labelGeo,
      this.corkedLabelMat
    );
    label.position.set(0, -0.008, -0.03);

    const labelTrimGeo = new THREE.CylinderGeometry(0.0715, 0.0715, 0.008, 16);
    labelTrimGeo.rotateX(Math.PI / 2);
    const labelTrimFront = this.addMountPart(
      this.popgunSkinMount,
      labelTrimGeo,
      this.goldTrimMat
    );
    labelTrimFront.position.set(0, -0.008, -0.094);
    const labelTrimBack = this.addMountPart(
      this.popgunSkinMount,
      labelTrimGeo,
      this.goldTrimMat
    );
    labelTrimBack.position.set(0, -0.008, 0.034);

    const stripeGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.024, 16);
    stripeGeo.rotateX(Math.PI / 2);
    const stripe = this.addMountPart(this.popgunSkinMount, stripeGeo, this.stripeMat);
    stripe.position.set(0, -0.008, -0.056);

    // Embossed gold & cream CORKED crest badge on visible upper bottle flank
    const crestFrameGeo = new THREE.BoxGeometry(0.034, 0.008, 0.066);
    const crestFrame = this.addMountPart(
      this.popgunSkinMount,
      crestFrameGeo,
      this.goldTrimMat
    );
    crestFrame.position.set(0.042, 0.042, -0.025);
    crestFrame.rotation.z = -0.78;

    const crestSealGeo = new THREE.BoxGeometry(0.024, 0.011, 0.052);
    const crestSeal = this.addMountPart(
      this.popgunSkinMount,
      crestSealGeo,
      this.crestGlowMat
    );
    crestSeal.position.set(0.044, 0.044, -0.025);
    crestSeal.rotation.z = -0.78;

    const crestWaxGeo = new THREE.CylinderGeometry(0.010, 0.010, 0.013, 8);
    const crestWax = this.addMountPart(this.popgunSkinMount, crestWaxGeo, this.stripeMat);
    crestWax.position.set(0.045, 0.045, -0.025);
    crestWax.rotation.z = -0.78;

    // Tapered wine bottle shoulder
    const shoulderGeo = new THREE.CylinderGeometry(0.028, 0.068, 0.075, 12);
    shoulderGeo.rotateX(Math.PI / 2);
    const shoulder = this.addMountPart(this.popgunSkinMount, shoulderGeo, this.glassMat);
    shoulder.position.set(0, 0.0, -0.175);

    // Bottle neck
    const neckGeo = new THREE.CylinderGeometry(0.026, 0.028, 0.11, 10);
    neckGeo.rotateX(Math.PI / 2);
    const neck = this.addMountPart(this.popgunSkinMount, neckGeo, this.glassMat);
    neck.position.set(0, 0.006, -0.255);

    // Gilded champagne neck foil collar, tapered skirt & muselet wire-hood rings
    const foilGeo = new THREE.CylinderGeometry(0.029, 0.030, 0.054, 12);
    foilGeo.rotateX(Math.PI / 2);
    const foil = this.addMountPart(this.popgunSkinMount, foilGeo, this.foilMat);
    foil.position.set(0, 0.006, -0.245);

    const foilSkirtGeo = new THREE.CylinderGeometry(0.030, 0.041, 0.032, 12);
    foilSkirtGeo.rotateX(Math.PI / 2);
    const foilSkirt = this.addMountPart(
      this.popgunSkinMount,
      foilSkirtGeo,
      this.foilMat
    );
    foilSkirt.position.set(0, 0.004, -0.205);

    const foilLipRingGeo = new THREE.TorusGeometry(0.032, 0.0042, 6, 14);
    const foilLipRing = this.addMountPart(
      this.popgunSkinMount,
      foilLipRingGeo,
      this.goldTrimMat
    );
    foilLipRing.position.set(0, 0.006, -0.284);

    const museletRingGeo = new THREE.TorusGeometry(0.024, 0.0032, 6, 12);
    const museletRing = this.addMountPart(
      this.popgunSkinMount,
      museletRingGeo,
      this.goldTrimMat
    );
    museletRing.position.set(0, 0.008, -0.308);

    const lipGeo = new THREE.CylinderGeometry(0.034, 0.032, 0.018, 10);
    lipGeo.rotateX(Math.PI / 2);
    const lip = this.addMountPart(this.popgunSkinMount, lipGeo, this.glassMat);
    lip.position.set(0, 0.006, -0.295);
  }

  private buildCrushedSodaCanSkin(): void {
    const darkAluminumMat = new THREE.MeshLambertMaterial({
      color: 0x374151,
      emissive: 0x111827,
      emissiveIntensity: 0.2,
    });
    const scuffMat = new THREE.MeshLambertMaterial({ color: 0x4b5563 });

    // Crimped silver bottom rim + concave dark base
    const bottomRimGeo = new THREE.CylinderGeometry(0.062, 0.054, 0.022, 14);
    bottomRimGeo.rotateX(Math.PI / 2);
    const bottomRim = this.addMountPart(
      this.popgunSkinMount,
      bottomRimGeo,
      this.foilMat
    );
    bottomRim.position.set(0, -0.006, 0.078);

    const bottomLidGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.010, 12);
    bottomLidGeo.rotateX(Math.PI / 2);
    const bottomLid = this.addMountPart(
      this.popgunSkinMount,
      bottomLidGeo,
      darkAluminumMat
    );
    bottomLid.position.set(0, -0.006, 0.088);

    // Rear aluminum can segment
    const rearBodyGeo = new THREE.CylinderGeometry(0.066, 0.063, 0.072, 14);
    rearBodyGeo.rotateX(Math.PI / 2);
    const rearBody = this.addMountPart(
      this.popgunSkinMount,
      rearBodyGeo,
      this.glassMat
    );
    rearBody.position.set(0, -0.006, 0.032);

    // Crushed / dented middle waist segment (asymmetrically squished & tilted)
    const waistGeo = new THREE.CylinderGeometry(0.053, 0.066, 0.072, 12);
    waistGeo.rotateX(Math.PI / 2);
    const waist = this.addMountPart(this.popgunSkinMount, waistGeo, this.glassMat);
    waist.position.set(-0.004, -0.008, -0.034);
    waist.scale.set(1.10, 0.85, 1.0);
    waist.rotation.z = 0.14;

    // Scuffed graphic cola stripe wrapping across the crushed waist
    const stripeGeo = new THREE.CylinderGeometry(0.057, 0.065, 0.036, 12);
    stripeGeo.rotateX(Math.PI / 2);
    const stripe = this.addMountPart(
      this.popgunSkinMount,
      stripeGeo,
      this.stripeMat
    );
    stripe.position.set(-0.004, -0.008, -0.031);
    stripe.scale.set(1.12, 0.87, 1.0);
    stripe.rotation.z = 0.14;

    // Scuff scrape marks on the graphic stripe
    const scuffGeo = new THREE.BoxGeometry(0.018, 0.008, 0.052);
    const scuff = this.addMountPart(this.popgunSkinMount, scuffGeo, scuffMat);
    scuff.position.set(0.044, 0.024, -0.045);
    scuff.rotation.set(0.08, -0.15, -0.78);

    // Reactive metallic cola badge on upper-right flank
    const badgeGeo = new THREE.BoxGeometry(0.026, 0.008, 0.048);
    const badge = this.addMountPart(
      this.popgunSkinMount,
      badgeGeo,
      this.crestGlowMat
    );
    badge.position.set(0.041, 0.036, -0.092);
    badge.rotation.z = -0.72;

    // Forward crumpled can segment
    const frontBodyGeo = new THREE.CylinderGeometry(0.067, 0.054, 0.082, 12);
    frontBodyGeo.rotateX(Math.PI / 2);
    const frontBody = this.addMountPart(
      this.popgunSkinMount,
      frontBodyGeo,
      this.glassMat
    );
    frontBody.position.set(0.003, -0.004, -0.106);
    frontBody.scale.set(0.95, 1.06, 1.0);
    frontBody.rotation.z = -0.10;

    // Tapered crimped aluminum shoulder & top lid
    const shoulderGeo = new THREE.CylinderGeometry(0.055, 0.066, 0.044, 14);
    shoulderGeo.rotateX(Math.PI / 2);
    const shoulder = this.addMountPart(
      this.popgunSkinMount,
      shoulderGeo,
      this.foilMat
    );
    shoulder.position.set(0, 0.002, -0.166);

    const topRimGeo = new THREE.TorusGeometry(0.054, 0.0055, 6, 16);
    const topRim = this.addMountPart(this.popgunSkinMount, topRimGeo, this.foilMat);
    topRim.position.set(0, 0.004, -0.188);

    const topLidGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.010, 14);
    topLidGeo.rotateX(Math.PI / 2);
    const topLid = this.addMountPart(
      this.popgunSkinMount,
      topLidGeo,
      darkAluminumMat
    );
    topLid.position.set(0, 0.004, -0.187);

    // Crimped aluminum barrel spout meeting the cork plug at z=-0.30
    const spoutGeo = new THREE.CylinderGeometry(0.027, 0.041, 0.095, 12);
    spoutGeo.rotateX(Math.PI / 2);
    const spout = this.addMountPart(this.popgunSkinMount, spoutGeo, this.foilMat);
    spout.position.set(0, 0.006, -0.236);

    const muzzleCollarGeo = new THREE.CylinderGeometry(0.031, 0.029, 0.024, 12);
    muzzleCollarGeo.rotateX(Math.PI / 2);
    const muzzleCollar = this.addMountPart(
      this.popgunSkinMount,
      muzzleCollarGeo,
      this.glassMat
    );
    muzzleCollar.position.set(0, 0.007, -0.278);

    const muzzleLipGeo = new THREE.TorusGeometry(0.028, 0.0042, 6, 14);
    const muzzleLip = this.addMountPart(
      this.popgunSkinMount,
      muzzleLipGeo,
      this.foilMat
    );
    muzzleLip.position.set(0, 0.007, -0.296);

    // Bent aluminum pull-tab iron sight perched near the muzzle
    const tabBaseGeo = new THREE.BoxGeometry(0.015, 0.005, 0.026);
    const tabBase = this.addMountPart(
      this.popgunSkinMount,
      tabBaseGeo,
      this.foilMat
    );
    tabBase.position.set(0, 0.038, -0.246);
    tabBase.rotation.x = 0.16;

    const pullTabGeo = new THREE.TorusGeometry(0.013, 0.0036, 6, 12);
    const pullTab = this.addMountPart(
      this.popgunSkinMount,
      pullTabGeo,
      this.foilMat
    );
    pullTab.position.set(0, 0.052, -0.258);
    pullTab.scale.set(1.0, 1.28, 0.85);
    pullTab.rotation.x = -0.18;

    const sightPipGeo = new THREE.BoxGeometry(0.005, 0.007, 0.005);
    const sightPip = this.addMountPart(
      this.popgunSkinMount,
      sightPipGeo,
      this.crestGlowMat
    );
    sightPip.position.set(0, 0.068, -0.260);
  }

  private createHazardStripTexture(
    mount: THREE.Group
  ): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') {
      return null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return null;
    }

    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#111827';
    for (let x = -64; x < canvas.width + 64; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 16, 0);
      ctx.lineTo(x + 48, canvas.height);
      ctx.lineTo(x + 32, canvas.height);
      ctx.closePath();
      ctx.fill();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.repeat.set(3, 1);
    texture.needsUpdate = true;
    this.addMountTexture(mount, texture);
    return texture;
  }

  private buildTapedStreetBottleSkin(): void {
    const puntMat = new THREE.MeshLambertMaterial({ color: 0x1e260c });
    const tapeDarkMat = new THREE.MeshLambertMaterial({
      color: 0x7b8694,
      emissive: 0x111827,
      emissiveIntensity: 0.12,
    });
    const hazardTex = this.createHazardStripTexture(this.popgunSkinMount);
    const hazardMat = new THREE.MeshLambertMaterial({
      color: hazardTex ? 0xffffff : 0xfacc15,
      map: hazardTex ?? undefined,
    });

    // Scuffed street bottle core
    const baseGeo = new THREE.CylinderGeometry(0.067, 0.064, 0.032, 10);
    baseGeo.rotateX(Math.PI / 2);
    const base = this.addMountPart(this.popgunSkinMount, baseGeo, puntMat);
    base.position.set(0, -0.008, 0.084);

    const bodyGeo = new THREE.CylinderGeometry(0.067, 0.067, 0.215, 11);
    bodyGeo.rotateX(Math.PI / 2);
    const body = this.addMountPart(this.popgunSkinMount, bodyGeo, this.glassMat);
    body.position.set(0, -0.008, -0.032);

    const shoulderGeo = new THREE.CylinderGeometry(0.029, 0.067, 0.075, 11);
    shoulderGeo.rotateX(Math.PI / 2);
    const shoulder = this.addMountPart(
      this.popgunSkinMount,
      shoulderGeo,
      this.glassMat
    );
    shoulder.position.set(0, 0.0, -0.172);

    const neckGeo = new THREE.CylinderGeometry(0.026, 0.029, 0.11, 10);
    neckGeo.rotateX(Math.PI / 2);
    const neck = this.addMountPart(this.popgunSkinMount, neckGeo, this.glassMat);
    neck.position.set(0, 0.006, -0.252);

    const lipGeo = new THREE.CylinderGeometry(0.033, 0.031, 0.018, 10);
    lipGeo.rotateX(Math.PI / 2);
    const lip = this.addMountPart(this.popgunSkinMount, lipGeo, this.glassMat);
    lip.position.set(0, 0.006, -0.295);

    // Angled overlapping matte silver duct-tape bands
    const tapeSpecs: Array<{
      rTop: number;
      rBot: number;
      len: number;
      y: number;
      z: number;
      rx: number;
      ry: number;
      mat: THREE.Material;
    }> = [
      {
        rTop: 0.070,
        rBot: 0.070,
        len: 0.044,
        y: -0.008,
        z: 0.032,
        rx: 0.12,
        ry: -0.08,
        mat: this.foilMat,
      },
      {
        rTop: 0.072,
        rBot: 0.072,
        len: 0.048,
        y: -0.008,
        z: -0.005,
        rx: -0.15,
        ry: 0.10,
        mat: tapeDarkMat,
      },
      {
        rTop: 0.0715,
        rBot: 0.0715,
        len: 0.042,
        y: -0.008,
        z: -0.102,
        rx: 0.14,
        ry: 0.09,
        mat: this.foilMat,
      },
      {
        rTop: 0.041,
        rBot: 0.066,
        len: 0.046,
        y: 0.0,
        z: -0.165,
        rx: -0.10,
        ry: 0.06,
        mat: tapeDarkMat,
      },
      {
        rTop: 0.031,
        rBot: 0.032,
        len: 0.046,
        y: 0.006,
        z: -0.246,
        rx: 0.10,
        ry: -0.08,
        mat: this.foilMat,
      },
    ];
    for (const spec of tapeSpecs) {
      const tGeo = new THREE.CylinderGeometry(spec.rTop, spec.rBot, spec.len, 14);
      tGeo.rotateX(Math.PI / 2);
      const band = this.addMountPart(this.popgunSkinMount, tGeo, spec.mat);
      band.position.set(0, spec.y, spec.z);
      band.rotation.set(spec.rx, spec.ry, 0);
    }

    // Folded duct-tape ear sticking out slightly on the right flank
    const tapeEarGeo = new THREE.BoxGeometry(0.012, 0.022, 0.024);
    const tapeEar = this.addMountPart(
      this.popgunSkinMount,
      tapeEarGeo,
      this.foilMat
    );
    tapeEar.position.set(0.068, 0.018, -0.002);
    tapeEar.rotation.set(0.22, -0.15, -0.45);

    // Bright yellow-black hazard strip wrapped around mid-bottle
    const hazardGeo = new THREE.CylinderGeometry(0.073, 0.073, 0.036, 16);
    hazardGeo.rotateX(Math.PI / 2);
    const hazardBand = this.addMountPart(
      this.popgunSkinMount,
      hazardGeo,
      hazardMat
    );
    hazardBand.position.set(0, -0.008, -0.058);
    hazardBand.rotation.x = 0.07;

    // Reactive hazard yellow neck collar & street-tag badge
    const collarStripeGeo = new THREE.CylinderGeometry(0.034, 0.036, 0.016, 14);
    collarStripeGeo.rotateX(Math.PI / 2);
    const collarStripe = this.addMountPart(
      this.popgunSkinMount,
      collarStripeGeo,
      this.stripeMat
    );
    collarStripe.position.set(0, 0.005, -0.214);

    const tagGeo = new THREE.BoxGeometry(0.022, 0.008, 0.040);
    const tag = this.addMountPart(this.popgunSkinMount, tagGeo, this.crestGlowMat);
    tag.position.set(0.044, 0.044, -0.058);
    tag.rotation.z = -0.78;
  }

  private buildChampagneCannonSkin(): void {
    const puntMat = new THREE.MeshLambertMaterial({ color: 0x022c22 });
    const labelObsidianMat = new THREE.MeshLambertMaterial({
      color: 0x18181b,
      emissive: 0x09090b,
      emissiveIntensity: 0.15,
    });

    // Wide-shouldered magnum base & gilded punt trim
    const baseGeo = new THREE.CylinderGeometry(0.076, 0.073, 0.028, 16);
    baseGeo.rotateX(Math.PI / 2);
    const base = this.addMountPart(this.popgunSkinMount, baseGeo, puntMat);
    base.position.set(0, -0.008, 0.088);

    const baseRingGeo = new THREE.CylinderGeometry(0.078, 0.077, 0.012, 16);
    baseRingGeo.rotateX(Math.PI / 2);
    const baseRing = this.addMountPart(
      this.popgunSkinMount,
      baseRingGeo,
      this.goldTrimMat
    );
    baseRing.position.set(0, -0.008, 0.074);

    // Wide emerald magnum body
    const bodyGeo = new THREE.CylinderGeometry(0.077, 0.076, 0.195, 16);
    bodyGeo.rotateX(Math.PI / 2);
    const body = this.addMountPart(this.popgunSkinMount, bodyGeo, this.glassMat);
    body.position.set(0, -0.008, -0.018);

    // Obsidian & gold magnum label band
    const labelGeo = new THREE.CylinderGeometry(0.0785, 0.0785, 0.11, 16);
    labelGeo.rotateX(Math.PI / 2);
    const label = this.addMountPart(
      this.popgunSkinMount,
      labelGeo,
      labelObsidianMat
    );
    label.position.set(0, -0.008, -0.022);

    const sashGeo = new THREE.CylinderGeometry(0.0795, 0.0795, 0.024, 16);
    sashGeo.rotateX(Math.PI / 2);
    const sash = this.addMountPart(this.popgunSkinMount, sashGeo, this.stripeMat);
    sash.position.set(0, -0.008, -0.056);

    const trimGeo = new THREE.CylinderGeometry(0.080, 0.080, 0.008, 16);
    trimGeo.rotateX(Math.PI / 2);
    const trimFront = this.addMountPart(
      this.popgunSkinMount,
      trimGeo,
      this.goldTrimMat
    );
    trimFront.position.set(0, -0.008, -0.076);
    const trimBack = this.addMountPart(
      this.popgunSkinMount,
      trimGeo,
      this.goldTrimMat
    );
    trimBack.position.set(0, -0.008, 0.032);

    // Bold gilded crest shield on visible upper-right magnum flank
    const crestBackGeo = new THREE.BoxGeometry(0.044, 0.010, 0.078);
    const crestBack = this.addMountPart(
      this.popgunSkinMount,
      crestBackGeo,
      this.foilMat
    );
    crestBack.position.set(0.048, 0.046, -0.018);
    crestBack.rotation.z = -0.78;

    const crestMedallionGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.012, 8);
    const crestMedallion = this.addMountPart(
      this.popgunSkinMount,
      crestMedallionGeo,
      this.crestGlowMat
    );
    crestMedallion.position.set(0.050, 0.048, -0.018);
    crestMedallion.rotation.z = -0.78;

    const crestCrownGeo = new THREE.BoxGeometry(0.016, 0.014, 0.022);
    const crestCrown = this.addMountPart(
      this.popgunSkinMount,
      crestCrownGeo,
      this.stripeMat
    );
    crestCrown.position.set(0.051, 0.049, -0.044);
    crestCrown.rotation.z = -0.78;

    // Broad sweeping champagne magnum shoulder
    const shoulderGeo = new THREE.CylinderGeometry(0.034, 0.077, 0.10, 16);
    shoulderGeo.rotateX(Math.PI / 2);
    const shoulder = this.addMountPart(
      this.popgunSkinMount,
      shoulderGeo,
      this.glassMat
    );
    shoulder.position.set(0, 0.0, -0.162);

    // Thick magnum neck
    const neckGeo = new THREE.CylinderGeometry(0.028, 0.034, 0.095, 14);
    neckGeo.rotateX(Math.PI / 2);
    const neck = this.addMountPart(this.popgunSkinMount, neckGeo, this.glassMat);
    neck.position.set(0, 0.006, -0.252);

    // Gleaming gold foil neck & shoulder skirt
    const foilSkirtGeo = new THREE.CylinderGeometry(0.035, 0.056, 0.062, 16);
    foilSkirtGeo.rotateX(Math.PI / 2);
    const foilSkirt = this.addMountPart(
      this.popgunSkinMount,
      foilSkirtGeo,
      this.foilMat
    );
    foilSkirt.position.set(0, 0.003, -0.192);

    const neckRibbonGeo = new THREE.CylinderGeometry(0.057, 0.059, 0.014, 16);
    neckRibbonGeo.rotateX(Math.PI / 2);
    const neckRibbon = this.addMountPart(
      this.popgunSkinMount,
      neckRibbonGeo,
      this.stripeMat
    );
    neckRibbon.position.set(0, 0.002, -0.165);

    const foilSleeveGeo = new THREE.CylinderGeometry(0.030, 0.035, 0.080, 14);
    foilSleeveGeo.rotateX(Math.PI / 2);
    const foilSleeve = this.addMountPart(
      this.popgunSkinMount,
      foilSleeveGeo,
      this.foilMat
    );
    foilSleeve.position.set(0, 0.006, -0.255);

    // Magnum lip & gold muselet rings
    const lipGeo = new THREE.CylinderGeometry(0.035, 0.032, 0.018, 12);
    lipGeo.rotateX(Math.PI / 2);
    const lip = this.addMountPart(this.popgunSkinMount, lipGeo, this.glassMat);
    lip.position.set(0, 0.007, -0.295);

    const lowerCageRingGeo = new THREE.TorusGeometry(0.032, 0.0038, 6, 16);
    const lowerCageRing = this.addMountPart(
      this.popgunSkinMount,
      lowerCageRingGeo,
      this.foilMat
    );
    lowerCageRing.position.set(0, 0.006, -0.280);

    const upperCageRingGeo = new THREE.TorusGeometry(0.025, 0.0035, 6, 16);
    const upperCageRing = this.addMountPart(
      this.popgunSkinMount,
      upperCageRingGeo,
      this.foilMat
    );
    upperCageRing.position.set(0, 0.008, -0.312);

    // Criss-cross gold wire muselet cage bars bridging collar to cork crown
    const cageBarGeo = new THREE.CylinderGeometry(0.0028, 0.0028, 0.044, 6);
    cageBarGeo.rotateX(Math.PI / 2);
    const cageAngles = [0.25, -0.25];
    for (let i = 0; i < 4; i++) {
      const theta = (i * Math.PI) / 2 + Math.PI / 4;
      const r = 0.028;
      const barA = this.addMountPart(
        this.popgunSkinMount,
        cageBarGeo,
        this.goldTrimMat
      );
      barA.position.set(
        Math.cos(theta) * r,
        0.007 + Math.sin(theta) * r,
        -0.296
      );
      barA.rotation.set(
        cageAngles[i % 2] * Math.sin(theta),
        cageAngles[i % 2] * Math.cos(theta),
        0
      );

      const barB = this.addMountPart(
        this.popgunSkinMount,
        cageBarGeo,
        this.foilMat
      );
      barB.position.set(
        Math.cos(theta) * r * 0.96,
        0.007 + Math.sin(theta) * r * 0.96,
        -0.296
      );
      barB.rotation.set(
        -cageAngles[i % 2] * Math.sin(theta),
        -cageAngles[i % 2] * Math.cos(theta),
        0
      );
    }
  }

  private buildClassicToothpickSkin(): void {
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
    const shaft = this.addMountPart(this.shivSkinMount, shaftGeo, shaftMat);
    shaft.position.set(0, 0, -0.09);

    const oliveGeo = new THREE.SphereGeometry(0.046, 10, 8);
    oliveGeo.scale(1.0, 0.96, 1.32);
    const olive = this.addMountPart(this.shivSkinMount, oliveGeo, oliveMat);
    olive.position.set(0, 0, -0.205);

    const pimentoGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.018, 8);
    pimentoGeo.rotateX(-Math.PI / 2);
    const pimento = this.addMountPart(this.shivSkinMount, pimentoGeo, pimentoMat);
    pimento.position.set(0, 0, -0.258);

    const tipGeo = new THREE.ConeGeometry(0.008, 0.085, 6);
    tipGeo.rotateX(-Math.PI / 2);
    const tip = this.addMountPart(this.shivSkinMount, tipGeo, tipMat);
    tip.position.set(0, 0, -0.315);

    const wrapGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.09, 6);
    wrapGeo.rotateX(-Math.PI / 2);
    const wrap = this.addMountPart(this.shivSkinMount, wrapGeo, wrapMat);
    wrap.position.set(0, 0, 0.06);

    const trimGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.014, 6);
    trimGeo.rotateX(-Math.PI / 2);
    const trimFront = this.addMountPart(this.shivSkinMount, trimGeo, trimMat);
    trimFront.position.set(0, 0, 0.015);

    const trimBack = this.addMountPart(this.shivSkinMount, trimGeo, trimMat);
    trimBack.position.set(0, 0, 0.105);
  }

  private buildRustyTinShivSkin(): void {
    const tinMat = new THREE.MeshLambertMaterial({
      color: 0x94a3b8,
      emissive: 0x1e293b,
      emissiveIntensity: 0.16,
    });
    const tinEdgeMat = new THREE.MeshLambertMaterial({ color: 0xcbd5e1 });
    const rustMat = new THREE.MeshLambertMaterial({ color: 0x9a3412 });
    const rustDeepMat = new THREE.MeshLambertMaterial({ color: 0x7c2d12 });
    const tapeMat = new THREE.MeshLambertMaterial({
      color: 0x18181b,
      emissive: 0x09090b,
      emissiveIntensity: 0.15,
    });

    // Black electrical-tape wrapped grip (overlapping uneven wraps + loose stub)
    const tangGeo = new THREE.BoxGeometry(0.028, 0.010, 0.13);
    this.addMountPart(this.shivSkinMount, tangGeo, tinMat).position.set(
      0,
      0,
      0.065
    );

    const tapeWrapSpecs = [
      { z: 0.022, r: 0.024, rx: 0.08, ry: 0.04 },
      { z: 0.046, r: 0.026, rx: -0.09, ry: -0.05 },
      { z: 0.072, r: 0.025, rx: 0.06, ry: -0.06 },
      { z: 0.098, r: 0.024, rx: -0.07, ry: 0.05 },
    ];
    for (const spec of tapeWrapSpecs) {
      const wrapGeo = new THREE.CylinderGeometry(spec.r, spec.r, 0.030, 8);
      wrapGeo.rotateX(-Math.PI / 2);
      const wrap = this.addMountPart(this.shivSkinMount, wrapGeo, tapeMat);
      wrap.position.set(0, 0, spec.z);
      wrap.rotation.set(spec.rx, spec.ry, 0);
    }

    const tapeTailGeo = new THREE.BoxGeometry(0.014, 0.005, 0.028);
    const tapeTail = this.addMountPart(this.shivSkinMount, tapeTailGeo, tapeMat);
    tapeTail.position.set(0.020, 0.014, 0.030);
    tapeTail.rotation.set(0.24, 0.25, -0.35);

    // Folded sardine-tin rim guard
    const guardGeo = new THREE.BoxGeometry(0.056, 0.016, 0.016);
    const guard = this.addMountPart(this.shivSkinMount, guardGeo, tinEdgeMat);
    guard.position.set(0, 0, 0.002);

    // Flattened tin-can blade + sharpened chisel tip
    const bladeGeo = new THREE.BoxGeometry(0.044, 0.008, 0.22);
    const blade = this.addMountPart(this.shivSkinMount, bladeGeo, tinMat);
    blade.position.set(0, 0, -0.115);

    const tipGeo = new THREE.ConeGeometry(0.024, 0.115, 4);
    tipGeo.rotateX(-Math.PI / 2);
    tipGeo.rotateZ(Math.PI / 4);
    const tip = this.addMountPart(this.shivSkinMount, tipGeo, tinEdgeMat);
    tip.position.set(0, 0, -0.28);
    tip.scale.set(1.25, 0.24, 1.0);

    // Jagged serrated tin teeth along the upper-right edge
    const toothGeo = new THREE.BoxGeometry(0.012, 0.007, 0.018);
    for (let i = 0; i < 5; i++) {
      const tooth = this.addMountPart(this.shivSkinMount, toothGeo, tinEdgeMat);
      tooth.position.set(0.023, 0, -0.045 - i * 0.038);
      tooth.rotation.y = 0.45;
    }

    // Oxidized rust patches on both blade faces
    const rustPatchSpecs = [
      { x: -0.008, y: 0.0048, z: -0.075, w: 0.024, d: 0.052, mat: rustMat },
      { x: 0.010, y: -0.0046, z: -0.135, w: 0.022, d: 0.048, mat: rustDeepMat },
      { x: -0.004, y: 0.0048, z: -0.195, w: 0.020, d: 0.042, mat: rustDeepMat },
      { x: 0.006, y: 0.0048, z: -0.255, w: 0.014, d: 0.034, mat: rustMat },
    ];
    for (const p of rustPatchSpecs) {
      const pGeo = new THREE.BoxGeometry(p.w, 0.002, p.d);
      const patch = this.addMountPart(this.shivSkinMount, pGeo, p.mat);
      patch.position.set(p.x, p.y, p.z);
    }
  }

  private buildPretzelStickSkin(): void {
    const pretzelMat = new THREE.MeshLambertMaterial({ color: 0xa6632b });
    const pretzelDarkMat = new THREE.MeshLambertMaterial({ color: 0x7c4318 });
    const crumbMat = new THREE.MeshLambertMaterial({ color: 0xf3d5a5 });
    const saltMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const napkinMat = new THREE.MeshLambertMaterial({ color: 0xf3efe6 });
    const napkinBandMat = new THREE.MeshLambertMaterial({ color: 0xdc2626 });

    // Crumpled café paper napkin grip wrap
    const napkinSpecs = [
      { z: 0.025, rTop: 0.028, rBot: 0.026, rx: 0.08, rz: 0.06 },
      { z: 0.062, rTop: 0.026, rBot: 0.030, rx: -0.07, rz: -0.08 },
      { z: 0.098, rTop: 0.029, rBot: 0.025, rx: 0.05, rz: -0.05 },
    ];
    for (const spec of napkinSpecs) {
      const nGeo = new THREE.CylinderGeometry(spec.rTop, spec.rBot, 0.044, 7);
      nGeo.rotateX(-Math.PI / 2);
      const nMesh = this.addMountPart(this.shivSkinMount, nGeo, napkinMat);
      nMesh.position.set(0, 0, spec.z);
      nMesh.rotation.set(spec.rx, 0, spec.rz);
    }

    const napkinFlapGeo = new THREE.BoxGeometry(0.046, 0.012, 0.038);
    const napkinFlap = this.addMountPart(
      this.shivSkinMount,
      napkinFlapGeo,
      napkinMat
    );
    napkinFlap.position.set(0.018, 0.020, 0.032);
    napkinFlap.rotation.set(0.28, -0.18, -0.52);

    const bandGeo = new THREE.CylinderGeometry(0.029, 0.029, 0.012, 8);
    bandGeo.rotateX(-Math.PI / 2);
    this.addMountPart(this.shivSkinMount, bandGeo, napkinBandMat).position.set(
      0,
      0,
      0.060
    );

    // Baked-brown pretzel rod shaft + snapped crusty spike tip
    const rodGeo = new THREE.CylinderGeometry(0.014, 0.018, 0.30, 9);
    rodGeo.rotateX(-Math.PI / 2);
    this.addMountPart(this.shivSkinMount, rodGeo, pretzelMat).position.set(
      0,
      0,
      -0.13
    );

    const knotCollarGeo = new THREE.CylinderGeometry(0.019, 0.017, 0.022, 8);
    knotCollarGeo.rotateX(-Math.PI / 2);
    this.addMountPart(
      this.shivSkinMount,
      knotCollarGeo,
      pretzelDarkMat
    ).position.set(0, 0, -0.02);

    const snappedTipGeo = new THREE.ConeGeometry(0.014, 0.068, 7);
    snappedTipGeo.rotateX(-Math.PI / 2);
    const snappedTip = this.addMountPart(
      this.shivSkinMount,
      snappedTipGeo,
      crumbMat
    );
    snappedTip.position.set(0, 0, -0.312);

    // Tiny white coarse salt crystal cubes studded spirally along the shaft
    const saltGeo = new THREE.BoxGeometry(0.010, 0.010, 0.010);
    for (let i = 0; i < 9; i++) {
      const z = -0.032 - i * 0.028;
      const angle = i * 1.65;
      const r = 0.016 - i * 0.0004;
      const salt = this.addMountPart(this.shivSkinMount, saltGeo, saltMat);
      salt.position.set(Math.cos(angle) * r, Math.sin(angle) * r, z);
      salt.rotation.set(angle, angle * 0.7, angle * 0.4);
    }
  }

  private buildBentForkSkin(): void {
    const steelMat = new THREE.MeshLambertMaterial({
      color: 0xcbd5e1,
      emissive: 0x1e293b,
      emissiveIntensity: 0.16,
    });
    const steelShadowMat = new THREE.MeshLambertMaterial({ color: 0x64748b });

    // Flared espresso-fork handle + shadow groove
    const handleGeo = new THREE.BoxGeometry(0.034, 0.008, 0.125);
    this.addMountPart(this.shivSkinMount, handleGeo, steelMat).position.set(
      0,
      0,
      0.065
    );

    const handleStripeGeo = new THREE.BoxGeometry(0.014, 0.0095, 0.095);
    this.addMountPart(
      this.shivSkinMount,
      handleStripeGeo,
      steelShadowMat
    ).position.set(0, 0, 0.068);

    // Slim neck & flared tine bridge
    const neckGeo = new THREE.BoxGeometry(0.016, 0.007, 0.085);
    this.addMountPart(this.shivSkinMount, neckGeo, steelMat).position.set(
      0,
      0,
      -0.036
    );

    const bridgeGeo = new THREE.BoxGeometry(0.054, 0.007, 0.032);
    this.addMountPart(this.shivSkinMount, bridgeGeo, steelMat).position.set(
      0,
      0,
      -0.092
    );

    // Center prong straightened dead-sharp forward
    const centerProngGeo = new THREE.BoxGeometry(0.009, 0.006, 0.195);
    this.addMountPart(
      this.shivSkinMount,
      centerProngGeo,
      steelMat
    ).position.set(0, 0, -0.205);

    const centerTipGeo = new THREE.ConeGeometry(0.0055, 0.048, 4);
    centerTipGeo.rotateX(-Math.PI / 2);
    const centerTip = this.addMountPart(
      this.shivSkinMount,
      centerTipGeo,
      steelMat
    );
    centerTip.position.set(0, 0, -0.324);
    centerTip.scale.set(1.0, 0.7, 1.0);

    // Left outer prong splayed outward & bent
    const outerProngGeo = new THREE.BoxGeometry(0.008, 0.0055, 0.145);
    const leftProng = this.addMountPart(
      this.shivSkinMount,
      outerProngGeo,
      steelMat
    );
    leftProng.position.set(-0.025, 0.005, -0.172);
    leftProng.rotation.set(0.06, 0.13, 0);

    const outerTipGeo = new THREE.ConeGeometry(0.0045, 0.042, 4);
    outerTipGeo.rotateX(-Math.PI / 2);
    const leftTip = this.addMountPart(
      this.shivSkinMount,
      outerTipGeo,
      steelShadowMat
    );
    leftTip.position.set(-0.040, 0.012, -0.258);
    leftTip.rotation.set(0.12, 0.28, 0);

    // Right outer prong splayed outward & bent opposite way
    const rightProng = this.addMountPart(
      this.shivSkinMount,
      outerProngGeo,
      steelMat
    );
    rightProng.position.set(0.026, -0.004, -0.172);
    rightProng.rotation.set(-0.05, -0.15, 0);

    const rightTip = this.addMountPart(
      this.shivSkinMount,
      outerTipGeo,
      steelShadowMat
    );
    rightTip.position.set(0.042, -0.010, -0.256);
    rightTip.rotation.set(-0.10, -0.26, 0);
  }

  private createWristCuffAlignGroup(): THREE.Group {
    const cuffAlign = new THREE.Group();
    cuffAlign.position.set(0.0, 0.0, 0.0);
    cuffAlign.rotation.set(0.46, 0.48, 0.0);
    this.wingAccessoryMount.add(cuffAlign);
    return cuffAlign;
  }

  private buildBottleCapRingBling(): void {
    const cuffAlign = this.createWristCuffAlignGroup();
    const goldMat = new THREE.MeshLambertMaterial({
      color: 0xfbbf24,
      emissive: 0x78350f,
      emissiveIntensity: 0.25,
    });
    const capRedMat = new THREE.MeshLambertMaterial({ color: 0xc2410c });

    // Tightened gold forearm cuff ring hugging the covert sleeve
    const ringGeo = new THREE.TorusGeometry(0.034, 0.0042, 6, 16);
    const ring = this.addMountPart(
      this.wingAccessoryMount,
      ringGeo,
      goldMat,
      cuffAlign
    );
    ring.scale.set(1.06, 0.78, 1.0);

    // Compact crimped red & gold soda bottle-cap signet perched on the visible upper-outer cuff
    const capRimGeo = new THREE.CylinderGeometry(0.018, 0.020, 0.006, 12);
    const capRim = this.addMountPart(
      this.wingAccessoryMount,
      capRimGeo,
      goldMat,
      cuffAlign
    );
    capRim.position.set(0.004, 0.029, 0.0);
    capRim.rotation.z = -0.18;

    const capFaceGeo = new THREE.CylinderGeometry(0.015, 0.016, 0.0075, 12);
    const capFace = this.addMountPart(
      this.wingAccessoryMount,
      capFaceGeo,
      capRedMat,
      cuffAlign
    );
    capFace.position.set(0.005, 0.031, 0.0);
    capFace.rotation.z = -0.18;

    const crestPipGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.0085, 6);
    const crestPip = this.addMountPart(
      this.wingAccessoryMount,
      crestPipGeo,
      goldMat,
      cuffAlign
    );
    crestPip.position.set(0.005, 0.0315, 0.0);
    crestPip.rotation.z = -0.18;
  }

  private buildRubberBandBraceletBling(): void {
    const cuffAlign = this.createWristCuffAlignGroup();
    const bandSpecs = [
      { color: 0xe63946, z: -0.010, rx: 0.07, ry: -0.05 },
      { color: 0xfacc15, z: 0.0, rx: -0.05, ry: 0.06 },
      { color: 0x2563eb, z: 0.010, rx: 0.06, ry: 0.05 },
    ];
    const bandGeo = new THREE.TorusGeometry(0.034, 0.0038, 6, 18);

    for (const spec of bandSpecs) {
      const mat = new THREE.MeshLambertMaterial({ color: spec.color });
      const band = this.addMountPart(
        this.wingAccessoryMount,
        bandGeo,
        mat,
        cuffAlign
      );
      band.position.set(0, 0, spec.z);
      band.rotation.set(spec.rx, spec.ry, 0);
      band.scale.set(1.06, 0.78, 1.0);
    }
  }

  private buildBreadCrustCharmBling(): void {
    const cuffAlign = this.createWristCuffAlignGroup();
    const twineMat = new THREE.MeshLambertMaterial({ color: 0xc2a378 });
    const crustMat = new THREE.MeshLambertMaterial({ color: 0xd4924c });
    const crumbMat = new THREE.MeshLambertMaterial({ color: 0xf3d5a5 });
    const scoreMat = new THREE.MeshLambertMaterial({ color: 0x8c5222 });

    // Tightened twine loop around the forearm cuff
    const twineGeo = new THREE.TorusGeometry(0.034, 0.003, 5, 16);
    const loopA = this.addMountPart(
      this.wingAccessoryMount,
      twineGeo,
      twineMat,
      cuffAlign
    );
    loopA.position.set(0, 0, -0.004);
    loopA.scale.set(1.06, 0.78, 1.0);

    const loopB = this.addMountPart(
      this.wingAccessoryMount,
      twineGeo,
      twineMat,
      cuffAlign
    );
    loopB.position.set(0, 0, 0.004);
    loopB.rotation.set(0.07, -0.05, 0);
    loopB.scale.set(1.06, 0.78, 1.0);

    // Knot & compact dangling baguette-crust charm anchored on the outer cuff edge
    const pivot = new THREE.Group();
    pivot.position.set(0.026, -0.008, -0.004);
    this.wingAccessoryMount.add(pivot);
    this.breadCharmPivot = pivot;

    const knotGeo = new THREE.SphereGeometry(0.0045, 6, 5);
    this.addMountPart(this.wingAccessoryMount, knotGeo, twineMat, pivot);

    const stringGeo = new THREE.CylinderGeometry(0.0015, 0.0015, 0.016, 5);
    const stringMesh = this.addMountPart(
      this.wingAccessoryMount,
      stringGeo,
      twineMat,
      pivot
    );
    stringMesh.position.set(0, -0.009, 0);

    const crustGeo = new THREE.CylinderGeometry(0.009, 0.011, 0.026, 8);
    const crust = this.addMountPart(
      this.wingAccessoryMount,
      crustGeo,
      crustMat,
      pivot
    );
    crust.position.set(0, -0.024, 0);
    crust.rotation.set(0.16, 0.22, -0.14);

    const crumbFaceGeo = new THREE.CylinderGeometry(0.0085, 0.0085, 0.0035, 8);
    const crumbFace = this.addMountPart(
      this.wingAccessoryMount,
      crumbFaceGeo,
      crumbMat,
      pivot
    );
    crumbFace.position.set(-0.0015, -0.036, 0.002);
    crumbFace.rotation.set(0.16, 0.22, -0.14);

    const scoreGeo = new THREE.BoxGeometry(0.014, 0.0032, 0.004);
    const score = this.addMountPart(
      this.wingAccessoryMount,
      scoreGeo,
      scoreMat,
      pivot
    );
    score.position.set(0.003, -0.022, 0.0085);
    score.rotation.set(0.16, 0.22, 0.32);
  }

  private buildFoilCuffBling(): void {
    const cuffAlign = this.createWristCuffAlignGroup();
    const foilCuffMat = new THREE.MeshLambertMaterial({
      color: 0xd8dee9,
      emissive: 0x334155,
      emissiveIntensity: 0.24,
      flatShading: true,
    });
    const foilHighlightMat = new THREE.MeshLambertMaterial({
      color: 0xf8fafc,
      emissive: 0x94a3b8,
      emissiveIntensity: 0.22,
      flatShading: true,
    });

    // Tightened faceted aluminum-foil cuff sleeve hugging the forearm covert
    const sleeveGeo = new THREE.CylinderGeometry(0.036, 0.035, 0.044, 9);
    sleeveGeo.rotateX(Math.PI / 2);
    const sleeve = this.addMountPart(
      this.wingAccessoryMount,
      sleeveGeo,
      foilCuffMat,
      cuffAlign
    );
    sleeve.scale.set(1.06, 0.78, 1.0);

    // Compact crinkled foil facet plates around the outer cuff surface
    const facetGeo = new THREE.BoxGeometry(0.016, 0.006, 0.026);
    const facetAngles = [-0.45, 0.0, 0.45, 0.90, 1.35];
    for (let i = 0; i < facetAngles.length; i++) {
      const a = facetAngles[i];
      const mat = i % 2 === 0 ? foilHighlightMat : foilCuffMat;
      const facet = this.addMountPart(
        this.wingAccessoryMount,
        facetGeo,
        mat,
        cuffAlign
      );
      facet.position.set(
        Math.sin(a) * 0.037,
        Math.cos(a) * 0.027,
        i % 2 === 0 ? -0.004 : 0.005
      );
      facet.rotation.set(
        i % 2 === 0 ? 0.12 : -0.10,
        0.06 * (i - 2),
        -a + (i % 2 === 0 ? 0.10 : -0.08)
      );
    }
  }

  private buildGoldenHaloBling(): void {
    const haloMat = new THREE.MeshLambertMaterial({
      color: 0xffd32a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.72,
    });
    const ringGeo = new THREE.TorusGeometry(0.036, 0.0065, 8, 20);
    ringGeo.rotateX(Math.PI * 0.5);
    const ring = this.addMountPart(this.wingAccessoryMount, ringGeo, haloMat);
    ring.position.set(0.006, 0.045, -0.02);
  }

  private initWingMaterials(): void {
    this.wingCovertMat = this.registerPersistentMaterial(
      new THREE.MeshLambertMaterial({ color: 0x64748b })
    );
    this.wingTipMat = this.registerPersistentMaterial(
      new THREE.MeshLambertMaterial({ color: 0x1e293b })
    );
    this.wingBarMat = this.registerPersistentMaterial(
      new THREE.MeshLambertMaterial({
        color: 0xf1f5f9,
        emissive: 0x334155,
        emissiveIntensity: 0.12,
      })
    );
    this.wingIridescentMat = this.registerPersistentMaterial(
      new THREE.MeshLambertMaterial({
        color: 0x3b6e64,
        emissive: 0x2e1f47,
        emissiveIntensity: 0.22,
      })
    );
  }

  private buildSingleRightWing(): void {
    // 1. Sleek tapered pigeon wing forearm extending seamlessly from shoulder (0,0,0) to wrist
    const wristOffset = new THREE.Vector3(WRIST_BASE_X, WRIST_BASE_Y, WRIST_BASE_Z);
    const armLen = wristOffset.length();
    const armDir = wristOffset.clone().normalize();
    const armAlign = new THREE.Group();
    armAlign.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), armDir);
    this.wingArmGroup.add(armAlign);

    // Tapered organic forearm core (flattened oval cylinder — zero blocky brick edges)
    const armCoreGeo = new THREE.CylinderGeometry(0.034, 0.052, armLen + 0.07, 10);
    armCoreGeo.rotateX(Math.PI * 0.5);
    armCoreGeo.scale(1.18, 0.68, 1.0);
    const armCore = this.addPart(armAlign, armCoreGeo, this.wingCovertMat);
    armCore.position.set(0.012, -0.006, -armLen * 0.5);

    // Sculpted upper covert mantle curving smoothly over the forearm
    const mantleGeo = new THREE.SphereGeometry(0.058, 10, 8);
    mantleGeo.scale(1.15, 0.42, (armLen + 0.04) / 0.116);
    const mantle = this.addPart(armAlign, mantleGeo, this.wingCovertMat);
    mantle.position.set(0.024, 0.014, -armLen * 0.48);
    mantle.rotation.z = -0.18;

    // Subtle iridescent green-teal shoulder plumage sheen blended flush onto upper wing
    const sheenGeo = new THREE.SphereGeometry(0.042, 8, 6);
    sheenGeo.scale(1.05, 0.34, (armLen * 0.48) / 0.084);
    const sheen = this.addPart(armAlign, sheenGeo, this.wingIridescentMat);
    sheen.position.set(0.018, 0.024, -armLen * 0.24);
    sheen.rotation.z = -0.14;

    // Classic Rock Dove double wing-bar flush across upper forearm covert
    const barWhiteGeo = new THREE.CylinderGeometry(0.008, 0.011, 0.098, 6);
    barWhiteGeo.rotateZ(Math.PI * 0.5);
    barWhiteGeo.scale(1.0, 0.55, 1.0);
    const barWhite = this.addPart(armAlign, barWhiteGeo, this.wingBarMat);
    barWhite.position.set(0.028, 0.024, -armLen * 0.56);
    barWhite.rotation.set(0.04, -0.22, -0.18);

    const barDarkGeo = new THREE.CylinderGeometry(0.007, 0.009, 0.096, 6);
    barDarkGeo.rotateZ(Math.PI * 0.5);
    barDarkGeo.scale(1.0, 0.55, 1.0);
    const barDark = this.addPart(armAlign, barDarkGeo, this.wingTipMat);
    barDark.position.set(0.031, 0.023, -armLen * 0.65);
    barDark.rotation.set(0.04, -0.22, -0.18);

    // Helper for sleek pointed feather blades (tapered flattened cylinders — zero boxy planks)
    const makeFeatherGeo = (len: number, width: number): THREE.BufferGeometry => {
      const g = new THREE.CylinderGeometry(width * 0.14, width * 0.52, len, 6);
      g.rotateZ(-Math.PI * 0.5);
      g.scale(1.0, 0.26, 1.0);
      g.translate(len * 0.5, 0, 0);
      return g;
    };

    // Overlapping secondary covert feathers tucked snugly along the outer forearm
    const secondarySpecs = [
      { zFrac: 0.32, x: 0.032, y: 0.004, len: 0.11, width: 0.034, ry: -0.42, mat: this.wingCovertMat },
      { zFrac: 0.52, x: 0.036, y: 0.002, len: 0.122, width: 0.034, ry: -0.50, mat: this.wingCovertMat },
      { zFrac: 0.72, x: 0.038, y: 0.000, len: 0.132, width: 0.032, ry: -0.58, mat: this.wingTipMat },
    ];
    for (const spec of secondarySpecs) {
      const sec = this.addPart(armAlign, makeFeatherGeo(spec.len, spec.width), spec.mat);
      sec.position.set(spec.x, spec.y, -armLen * spec.zFrac);
      sec.rotation.set(0, spec.ry, -0.22);
    }

    // 2. Seamless wrist joint & curved grip feathers hugging the bottle/shiv (zero floating detached parts)
    const wristJointGeo = new THREE.SphereGeometry(0.046, 10, 8);
    wristJointGeo.scale(1.05, 0.78, 1.35);
    const wristJoint = this.addPart(this.wingWristGroup, wristJointGeo, this.wingCovertMat);
    wristJoint.position.set(0.032, -0.042, 0.042);

    // Curved carpal cradle directly beneath the grip
    const cradlePadGeo = new THREE.CylinderGeometry(0.032, 0.038, 0.11, 8);
    cradlePadGeo.rotateX(Math.PI * 0.5);
    cradlePadGeo.scale(1.15, 0.52, 1.0);
    const cradlePad = this.addPart(this.wingWristGroup, cradlePadGeo, this.wingCovertMat);
    cradlePad.position.set(0.018, -0.056, 0.016);
    cradlePad.rotation.set(POPGUN_ROT_X, POPGUN_ROT_Y, -0.14);

    // Outer carpal clasp & alula thumb pinion neatly curled onto the grip
    const outerGripGeo = new THREE.SphereGeometry(0.036, 8, 6);
    outerGripGeo.scale(0.55, 0.85, 1.55);
    const outerGrip = this.addPart(this.wingWristGroup, outerGripGeo, this.wingCovertMat);
    outerGrip.position.set(0.056, -0.022, 0.024);
    outerGrip.rotation.set(POPGUN_ROT_X, POPGUN_ROT_Y, 0.18);

    const alula = this.addPart(this.wingWristGroup, makeFeatherGeo(0.058, 0.022), this.wingTipMat);
    alula.position.set(0.048, 0.006, 0.044);
    alula.rotation.set(0.14, 2.55, -0.35);

    // 3. Layered tapered primary flight feathers on wingFanGroup (fan out on glide/brake/parry)
    this.wingFanGroup.position.set(0.052, -0.028, 0.028);

    const featherSpecs: Array<{
      len: number;
      width: number;
      x: number;
      y: number;
      z: number;
      rx: number;
      ry: number;
      rz: number;
      mat: THREE.Material;
    }> = [
      {
        len: 0.115,
        width: 0.030,
        x: 0.0,
        y: 0.004,
        z: 0.020,
        rx: 0.04,
        ry: -0.92,
        rz: -0.34,
        mat: this.wingCovertMat,
      },
      {
        len: 0.138,
        width: 0.029,
        x: 0.003,
        y: 0.001,
        z: 0.006,
        rx: 0.03,
        ry: -0.78,
        rz: -0.28,
        mat: this.wingCovertMat,
      },
      {
        len: 0.162,
        width: 0.027,
        x: 0.006,
        y: -0.002,
        z: -0.008,
        rx: 0.02,
        ry: -0.64,
        rz: -0.22,
        mat: this.wingTipMat,
      },
      {
        len: 0.184,
        width: 0.025,
        x: 0.008,
        y: -0.005,
        z: -0.022,
        rx: 0.01,
        ry: -0.50,
        rz: -0.16,
        mat: this.wingTipMat,
      },
      {
        len: 0.198,
        width: 0.023,
        x: 0.010,
        y: -0.008,
        z: -0.036,
        rx: 0.0,
        ry: -0.36,
        rz: -0.11,
        mat: this.wingTipMat,
      },
      {
        len: 0.180,
        width: 0.021,
        x: 0.010,
        y: -0.011,
        z: -0.050,
        rx: 0.0,
        ry: -0.24,
        rz: -0.07,
        mat: this.wingTipMat,
      },
    ];

    for (const spec of featherSpecs) {
      const feather = this.addPart(
        this.wingFanGroup,
        makeFeatherGeo(spec.len, spec.width),
        spec.mat
      );
      feather.position.set(spec.x, spec.y, spec.z);
      feather.rotation.set(spec.rx, spec.ry, spec.rz);
      this.primaryFeathers.push({
        mesh: feather,
        baseRx: spec.rx,
        baseRy: spec.ry,
        baseRz: spec.rz,
      });
    }
  }

  private applyBottleStyle(
    finish: WardrobeFinish,
    slot?: WeaponSlot,
    force: boolean = false
  ): void {
    const effectiveSlot: WeaponSlot =
      slot === 'glacier' || slot === 'prism' || slot === 'popgun'
        ? slot
        : this.activeBottleSlot;
    this.activeBottleSlot = effectiveSlot;

    if (
      !force &&
      finish === this.lastFinish &&
      effectiveSlot === this.lastBottleSlot &&
      this.activePopgunVariant === this.lastPopgunVariant
    ) {
      return;
    }
    this.lastFinish = finish;
    this.lastBottleSlot = effectiveSlot;
    this.lastPopgunVariant = this.activePopgunVariant;

    if (effectiveSlot === 'glacier') {
      this.baseGlassEmissive = 0x06b6d4;
      this.glassMat.color.setHex(0x0e7490);
      this.glassMat.emissive.setHex(0x06b6d4);
      this.stripeMat.color.setHex(0x38bdf8);
      this.foilMat.color.setHex(0xe0f2fe);
      this.foilMat.emissive.setHex(0x0284c7);
      this.crestGlowMat.color.setHex(0xe0f2fe);
      this.crestGlowMat.emissive.setHex(0x38bdf8);
      return;
    }

    if (effectiveSlot === 'prism') {
      this.baseGlassEmissive = 0x9333ea;
      this.glassMat.color.setHex(0x6d28d9);
      this.glassMat.emissive.setHex(0x9333ea);
      this.stripeMat.color.setHex(0xc084fc);
      this.foilMat.color.setHex(0xfde047);
      this.foilMat.emissive.setHex(0x7e22ce);
      this.crestGlowMat.color.setHex(0xfef08a);
      this.crestGlowMat.emissive.setHex(0xf59e0b);
      return;
    }

    switch (this.activePopgunVariant) {
      case 'crushed_soda_can':
        this.baseGlassEmissive = 0x3b0808;
        this.glassMat.color.setHex(0xd62828);
        this.glassMat.emissive.setHex(0x3b0808);
        this.stripeMat.color.setHex(0xf8fafc);
        this.foilMat.color.setHex(0xcfd8dc);
        this.foilMat.emissive.setHex(0x334155);
        this.crestGlowMat.color.setHex(0xfef3c7);
        this.crestGlowMat.emissive.setHex(0xf59e0b);
        return;

      case 'taped_street_bottle':
        this.baseGlassEmissive = 0x162208;
        this.glassMat.color.setHex(0x3f4f1c);
        this.glassMat.emissive.setHex(0x162208);
        this.stripeMat.color.setHex(0xfacc15);
        this.foilMat.color.setHex(0x9aa5b1);
        this.foilMat.emissive.setHex(0x1e293b);
        this.crestGlowMat.color.setHex(0xfde047);
        this.crestGlowMat.emissive.setHex(0xeab308);
        return;

      case 'champagne_cannon':
        this.baseGlassEmissive = 0x042f2e;
        this.glassMat.color.setHex(0x064e3b);
        this.glassMat.emissive.setHex(0x042f2e);
        this.stripeMat.color.setHex(0x9f1239);
        this.foilMat.color.setHex(0xfbbf24);
        this.foilMat.emissive.setHex(0x78350f);
        this.crestGlowMat.color.setHex(0xfffbeb);
        this.crestGlowMat.emissive.setHex(0xfbbf24);
        return;

      case 'classic_bottle':
      default: {
        const pal = FINISH_PALETTE[finish] ?? FINISH_PALETTE.rosso;
        this.baseGlassEmissive = pal.glassEmissive;
        this.glassMat.color.setHex(pal.glass);
        this.glassMat.emissive.setHex(pal.glassEmissive);
        this.stripeMat.color.setHex(pal.stripe);
        this.foilMat.color.setHex(pal.foil);
        this.foilMat.emissive.setHex(0x78350f);
        this.crestGlowMat.color.setHex(0xfef3c7);
        this.crestGlowMat.emissive.setHex(0xf59e0b);
        return;
      }
    }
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

  public triggerParrySlap(): void {
    if (this.disposed) return;
    this.parryFlash = 1.0;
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
    const isWingBraking = Boolean(state.isWingBraking);
    const isWingSpread = Boolean(state.isGliding || isWingBraking);

    this.bubbleClock += step * (1.4 + state.railgunCharge * 5.0 + (isBulletTime ? 1.8 : 0));
    this.wingFlutterClock += step * (isWingSpread ? 18.0 : 4.0);

    if (state.wardrobeLoadout) {
      this.applyWardrobeLoadout(state.wardrobeLoadout);
    }

    const activeFinish = state.wardrobeFinish ?? this.lastFinish ?? 'rosso';
    this.applyBottleStyle(activeFinish, state.weaponSlot);

    // 1. Modal weapon & seated cork visibility
    const showToothpick =
      state.isRush || state.isStabbing || state.weaponSlot === 'shiv';
    this.popgunGroup.visible = !showToothpick;
    this.toothpickGroup.visible = showToothpick;
    this.corkPlugMesh.visible = !showToothpick && state.hasCork;

    // 2. Smooth locomotion weights
    const targetGrounded = state.isGrounded ? 1.0 : 0.22;
    const targetSpeed = Math.min(Math.max(state.moveSpeedRatio, 0), 1.5);
    const targetRush = showToothpick ? 1.0 : 0.0;
    const targetCharge = state.isChargingRailgun ? state.railgunCharge : 0.0;
    const targetGlide = state.isGliding ? 1.0 : 0.0;
    const targetWingBrake = isWingBraking ? 1.0 : 0.0;

    this.groundedWeight +=
      (targetGrounded - this.groundedWeight) * (1 - Math.exp(-10 * step));
    this.speedWeight +=
      (targetSpeed - this.speedWeight) * (1 - Math.exp(-12 * step));
    this.rushBlend += (targetRush - this.rushBlend) * (1 - Math.exp(-14 * step));
    this.chargeBlend += (targetCharge - this.chargeBlend) * (1 - Math.exp(-18 * step));
    this.glideBlend += (targetGlide - this.glideBlend) * (1 - Math.exp(-10 * step));
    this.wingBrakeBlend +=
      (targetWingBrake - this.wingBrakeBlend) * (1 - Math.exp(-14 * step));

    const wingSpreadBlend = Math.min(1, Math.max(this.glideBlend, this.wingBrakeBlend));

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
      0.03 * this.rushBlend +
      0.05 * this.glideBlend;

    // 3. Fire kick, reload pop, parry slap & muzzle flash timers
    this.fireKick *= Math.exp(-16 * step);
    if (this.fireKick < 0.001) this.fireKick = 0;

    this.reloadPop *= Math.exp(-14 * step);
    if (this.reloadPop < 0.001) this.reloadPop = 0;

    if (state.parryFlash !== undefined && state.parryFlash > this.parryFlash) {
      this.parryFlash = Math.min(1, state.parryFlash);
    }
    this.parryFlash *= Math.exp(-11 * step);
    if (this.parryFlash < 0.001) this.parryFlash = 0;

    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - step);
    }

    this.muzzleFlashMesh.visible = !showToothpick && this.flashTimer > 0;
    if (this.muzzleFlashMesh.visible) {
      const flashScale = 0.75 + (this.flashTimer / 0.065) * 0.6;
      this.muzzleFlashMesh.scale.setScalar(flashScale);
      this.muzzleFlashMesh.rotation.z += step * 28;
    }

    // Diegetic Fizz-Pressure Gauge scale & color + reactive fizz glow
    const pressureFrac = THREE.MathUtils.clamp(state.fizzPressure, 0, 1);
    const bulletTimePulse = isBulletTime
      ? 0.55 + 0.25 * Math.sin(this.bubbleClock * 3.2)
      : 0;
    const fizzGlowLevel = Math.max(
      state.isChargingRailgun ? state.railgunCharge : 0,
      bulletTimePulse
    );

    this.glowColorScratch.setHex(this.baseGlassEmissive);
    if (this.activeBottleSlot === 'prism') {
      const prismCycle = 0.5 + 0.5 * Math.sin(this.bubbleClock * 2.4);
      this.glowColorScratch
        .copy(this.prismVioletColor)
        .lerp(this.goldGlowColor, prismCycle * 0.65);
    }
    if (fizzGlowLevel > 0.01) {
      this.glowColorScratch.lerp(
        this.goldGlowColor,
        Math.min(0.72, fizzGlowLevel * 0.72)
      );
    }
    const baseEmissiveBoost =
      this.activeBottleSlot === 'prism'
        ? 0.65
        : this.activeBottleSlot === 'glacier'
          ? 0.55
          : 0.35;
    this.glassMat.emissive.copy(this.glowColorScratch);
    this.glassMat.emissiveIntensity = baseEmissiveBoost + fizzGlowLevel * 0.95;
    this.foilMat.emissiveIntensity = 0.18 + fizzGlowLevel * 0.75;
    this.crestGlowMat.emissiveIntensity = 0.2 + fizzGlowLevel * 1.1;

    this.fizzGaugeMesh.visible = pressureFrac > 0.01;
    this.fizzGaugeMesh.scale.z = Math.max(0.02, pressureFrac);
    this.fizzGaugeMesh.position.z = 0.045 - pressureFrac * 0.08;
    if (state.isChargingRailgun) {
      this.fizzGaugeMat.color.setHex(0xffd32a);
    } else if (isBulletTime) {
      this.fizzGaugeMat.color.setHex(0x7dd3fc);
    } else if (pressureFrac <= 0.26) {
      this.fizzGaugeMat.color.setHex(0xf97316);
    } else if (this.activeBottleSlot === 'glacier') {
      this.fizzGaugeMat.color.setHex(0x67e8f9);
    } else if (this.activeBottleSlot === 'prism') {
      this.fizzGaugeMat.color.setHex(0xd8b4fe);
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

    // Golden charge halo around bottle neck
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

    // Cork plug pop & railgun pressure creep
    const corkScale = 1 + this.reloadPop * 0.45;
    this.corkPlugMesh.scale.setScalar(corkScale);
    const creep = state.isChargingRailgun ? state.railgunCharge * 0.045 : 0;
    this.corkPlugMesh.position.z = CORK_REST_Z - this.reloadPop * 0.05 - creep;

    // 4. Toothpick shiv stab progress & twirl flourish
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
    const isShivSlot = state.weaponSlot === 'shiv';
    if (isShivSlot && stabP === 0) {
      this.shivTwirlClock += step * (1.0 + this.speedWeight * 1.8);
      if (this.speedWeight > 0.7) {
        this.shivTwirlAngle = (this.shivTwirlAngle + step * 9.5) % (Math.PI * 2);
      } else {
        const idleTwirlTarget = Math.sin(this.shivTwirlClock * 2.6) * 0.44;
        this.shivTwirlAngle +=
          (idleTwirlTarget - this.shivTwirlAngle) * (1 - Math.exp(-10 * step));
      }
    } else {
      this.shivTwirlAngle *= Math.exp(-18 * step);
      if (Math.abs(this.shivTwirlAngle) < 0.001) this.shivTwirlAngle = 0;
    }

    // 5. Drive weapons & feathers through the single right-side wing rig
    const vibStrength =
      state.isChargingRailgun && state.railgunCharge > 0.3 ? state.railgunCharge : 0;
    const vibX = vibStrength > 0 ? Math.sin(this.bubbleClock * 36) * 0.0038 * vibStrength : 0;
    const vibY = vibStrength > 0 ? Math.cos(this.bubbleClock * 44) * 0.0032 * vibStrength : 0;

    const flutter = Math.sin(this.wingFlutterClock) * wingSpreadBlend;
    const reloadArc = this.reloadPop > 0 ? Math.sin(this.reloadPop * Math.PI) : 0;
    const reloadTwist =
      this.reloadPop > 0 ? Math.sin(this.reloadPop * Math.PI * 2.0) * this.reloadPop : 0;
    const parryArc = this.parryFlash > 0 ? Math.sin(this.parryFlash * Math.PI) : 0;
    const rushBreath =
      state.isRush || isShivSlot ? Math.sin(state.bobPhase * 0.5) * 0.006 : 0;
    const idleBreath = Math.sin(this.bubbleClock * 1.35) * 0.003;

    // Shoulder/forearm pivot moves the connected wing + weapon across stances & lunges
    const pivotX =
      WING_PIVOT_REST_X -
      this.chargeBlend * 0.062 -
      this.rushBlend * 0.070 -
      thrust * 0.055 -
      parryArc * 0.21 +
      wingSpreadBlend * 0.042;
    const pivotY =
      WING_PIVOT_REST_Y +
      idleBreath +
      this.fireKick * 0.012 +
      this.chargeBlend * 0.024 +
      this.rushBlend * 0.030 +
      rushBreath +
      thrust * 0.025 +
      parryArc * 0.075 -
      wingSpreadBlend * 0.014 +
      flutter * 0.018;
    const pivotZ =
      WING_PIVOT_REST_Z +
      this.fireKick * 0.048 +
      this.chargeBlend * 0.036 +
      this.rushBlend * 0.030 -
      thrust * 0.165 -
      parryArc * 0.125;

    this.wingPivotGroup.position.set(pivotX, pivotY, pivotZ);
    this.wingPivotGroup.rotation.set(
      this.fireKick * 0.06 - thrust * 0.06 + flutter * 0.08 - parryArc * 0.08,
      parryArc * 0.52 - wingSpreadBlend * 0.08,
      parryArc * 0.34 - wingSpreadBlend * 0.10 + flutter * 0.06
    );

    // Wrist joint stays physically anchored at the end of the forearm while driving
    // recoil pitch, charge brace, reload cork-seating roll, shiv twist, and parry whip
    this.wingWristGroup.position.set(
      WRIST_BASE_X + vibX - reloadArc * 0.018,
      WRIST_BASE_Y + vibY + this.fireKick * 0.006 - reloadArc * 0.014,
      WRIST_BASE_Z + this.fireKick * 0.022 - thrust * 0.095
    );

    const wristTwist =
      Math.sin(this.shivTwirlAngle) * 0.22 * this.rushBlend +
      reloadArc * 0.36 +
      reloadTwist * 0.14 +
      thrust * 0.26 +
      parryArc * 0.36 -
      this.chargeBlend * 0.05;

    this.wingWristGroup.rotation.set(
      this.fireKick * 0.24 +
        reloadArc * 0.16 -
        thrust * 0.26 -
        parryArc * 0.22 +
        flutter * 0.05,
      -this.chargeBlend * 0.08 +
        reloadArc * 0.22 +
        thrust * 0.14 +
        parryArc * 0.44,
      wristTwist
    );

    // Keep bottle / shiv aligned inside the wrist grip while allowing shiv spin flourish
    this.popgunGroup.position.set(POPGUN_LOCAL_X, POPGUN_LOCAL_Y, POPGUN_LOCAL_Z);
    this.popgunGroup.rotation.set(POPGUN_ROT_X, POPGUN_ROT_Y, POPGUN_ROT_Z);

    this.toothpickGroup.position.set(
      TOOTHPICK_LOCAL_X,
      TOOTHPICK_LOCAL_Y,
      TOOTHPICK_LOCAL_Z - thrust * 0.04
    );
    this.toothpickGroup.rotation.set(
      TOOTHPICK_ROT_X + Math.sin(this.shivTwirlAngle) * 0.06,
      TOOTHPICK_ROT_Y,
      TOOTHPICK_ROT_Z + thrust * 0.28 + this.shivTwirlAngle
    );

    // Fan & flutter primary flight feathers while keeping the weapon cradled
    const fanSpread = Math.min(1, Math.max(wingSpreadBlend, parryArc * 0.95));
    const featherRuffle = this.fireKick * 0.09 + reloadArc * 0.06;
    const chargeTense = this.chargeBlend * (1 - fanSpread) * 0.09;

    this.wingFanGroup.scale.set(0.84 + fanSpread * 0.44, 1, 1);
    this.wingFanGroup.rotation.set(
      flutter * 0.08 + featherRuffle * 0.5,
      -0.34 * fanSpread + flutter * 0.10 + chargeTense,
      flutter * 0.09
    );

    for (let i = 0; i < this.primaryFeathers.length; i++) {
      const pf = this.primaryFeathers[i];
      const frac = i / Math.max(1, this.primaryFeathers.length - 1);
      const wave = Math.sin(this.wingFlutterClock - i * 0.34) * wingSpreadBlend;
      const tremor =
        vibStrength > 0
          ? Math.sin(this.bubbleClock * 42 + i * 1.3) * 0.025 * vibStrength
          : 0;
      pf.mesh.rotation.set(
        pf.baseRx + wave * 0.06 + tremor,
        pf.baseRy +
          fanSpread * (0.28 + frac * 0.42) +
          featherRuffle * (0.6 + frac * 0.5) -
          chargeTense * (0.5 + frac * 0.4),
        pf.baseRz + fanSpread * (0.22 + frac * 0.18) + wave * 0.10
      );
    }

    // Subtle pendulum sway on dangling baguette-crust charm when equipped
    if (this.breadCharmPivot) {
      const swayAmp = 0.08 + this.speedWeight * 0.12 + wingSpreadBlend * 0.14;
      const swayX =
        Math.sin(this.bubbleClock * 2.1) * swayAmp +
        this.fireKick * 0.35 -
        thrust * 0.42;
      const swayZ =
        Math.cos(this.bubbleClock * 1.65) * swayAmp * 0.85 +
        parryArc * 0.38;
      this.breadCharmPivot.rotation.set(swayX, 0, swayZ);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.camera.remove(this.root);

    this.breadCharmPivot = null;
    this.clearMount(this.popgunSkinMount);
    this.clearMount(this.shivSkinMount);
    this.clearMount(this.wingAccessoryMount);

    this.geometries.forEach((geo) => geo.dispose());
    this.materials.forEach((mat) => mat.dispose());
    this.textures.forEach((tex) => tex.dispose());
    this.geometries.clear();
    this.materials.clear();
    this.textures.clear();
    this.persistentMaterials.clear();
    this.mountGeometries.clear();
    this.mountMaterials.clear();
    this.mountTextures.clear();
    this.primaryFeathers.length = 0;
    this.bubbles.length = 0;
  }
}

export type PlayerWorldModelPose =
  | 'idle'
  | 'run'
  | 'fly_in'
  | 'crouch'
  | 'launch'
  | 'slam'
  | 'death';

export interface PlayerWorldModelHandle {
  group: THREE.Group;
  applyWardrobeLoadout(loadout: WardrobeLoadout, finish?: WardrobeFinish): void;
  setAnimeEyes(active: boolean): void;
  setPose(pose: PlayerWorldModelPose, timeSec?: number): void;
  setLayer(layer: number): void;
  dispose(): void;
}

/**
 * Builds a stylized, low-poly 3rd-person Player Pigeon Rig wearing the full Trash Wardrobe.
 * Ready for Intro Fly-In, World Transitions, Death Cam, Title Diorama, and future multiplayer.
 */
export function createPlayerWorldModel(
  loadout: WardrobeLoadout,
  finish: WardrobeFinish = 'rosso'
): PlayerWorldModelHandle {
  const group = new THREE.Group();
  group.name = 'player_world_model';

  const visualRoot = new THREE.Group();
  group.add(visualRoot);

  const ownedGeometries = new Set<THREE.BufferGeometry>();
  const ownedMaterials = new Set<THREE.Material>();
  const mountGeometries = new Map<THREE.Group, Set<THREE.BufferGeometry>>();
  const mountMaterials = new Map<THREE.Group, Set<THREE.Material>>();

  let disposed = false;
  let currentLayer = 0;
  let currentLoadout: WardrobeLoadout = { ...loadout };
  let currentFinish: WardrobeFinish = finish;
  let breadCharmPivot3P: THREE.Group | null = null;
  let haloMesh3P: THREE.Mesh | null = null;

  const trackPart = (
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    castShadow = true
  ): THREE.Mesh => {
    ownedGeometries.add(geometry);
    ownedMaterials.add(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = false;
    mesh.raycast = NOOP_RAYCAST;
    mesh.layers.set(currentLayer);
    parent.add(mesh);
    return mesh;
  };

  const trackMountPart = (
    mount: THREE.Group,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    parent: THREE.Object3D = mount
  ): THREE.Mesh => {
    let geos = mountGeometries.get(mount);
    if (!geos) {
      geos = new Set<THREE.BufferGeometry>();
      mountGeometries.set(mount, geos);
    }
    geos.add(geometry);

    let mats = mountMaterials.get(mount);
    if (!mats) {
      mats = new Set<THREE.Material>();
      mountMaterials.set(mount, mats);
    }
    mats.add(material);

    return trackPart(parent, geometry, material, true);
  };

  const clearWorldMount = (mount: THREE.Group): void => {
    mount.clear();
    const geos = mountGeometries.get(mount);
    if (geos) {
      geos.forEach((g) => {
        g.dispose();
        ownedGeometries.delete(g);
      });
      geos.clear();
    }
    const mats = mountMaterials.get(mount);
    if (mats) {
      mats.forEach((m) => {
        m.dispose();
        ownedMaterials.delete(m);
      });
      mats.clear();
    }
  };

  // --- Plumage & Anatomy Materials ---
  const bodyMat = new THREE.MeshLambertMaterial({ color: 0x7c8590 });
  const breastMat = new THREE.MeshLambertMaterial({ color: 0x9aa3ae });
  const headMat = new THREE.MeshLambertMaterial({ color: 0x646e7a });
  const wingMat = new THREE.MeshLambertMaterial({ color: 0x747e8a });
  const wingTipMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
  const wingBarLightMat = new THREE.MeshLambertMaterial({ color: 0xf1f5f9 });
  const tailMat = new THREE.MeshLambertMaterial({ color: 0x5f6874 });
  const neckEmeraldMat = new THREE.MeshLambertMaterial({
    color: 0x3f7d6b,
    emissive: 0x1e473c,
    emissiveIntensity: 0.24,
  });
  const neckVioletMat = new THREE.MeshLambertMaterial({
    color: 0x7e4c94,
    emissive: 0x3b1e54,
    emissiveIntensity: 0.24,
  });
  const beakMat = new THREE.MeshLambertMaterial({ color: 0x262b33 });
  const cereMat = new THREE.MeshLambertMaterial({ color: 0xf1e6df });
  const footMat = new THREE.MeshLambertMaterial({ color: 0xf06d5b });
  const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  const animeGlowMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    toneMapped: false,
  });
  const animeCoreMat = new THREE.MeshBasicMaterial({
    color: 0xfffbeb,
    toneMapped: false,
  });
  const animeBrowMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });

  // --- 1. Plump Slate-Grey Body & Breast ---
  const bodyGeo = new THREE.SphereGeometry(0.35, 10, 8);
  bodyGeo.scale(1.0, 1.22, 1.36);
  const body = trackPart(visualRoot, bodyGeo, bodyMat);
  body.position.set(0, 0.50, 0);

  const breastGeo = new THREE.SphereGeometry(0.23, 8, 7);
  breastGeo.scale(0.95, 1.15, 0.74);
  const breast = trackPart(visualRoot, breastGeo, breastMat);
  breast.position.set(0, 0.52, 0.23);

  // --- 2. Iridescent Emerald / Violet Neck Sheen ---
  const neckGeo = new THREE.CylinderGeometry(0.20, 0.25, 0.22, 10);
  const neck = trackPart(visualRoot, neckGeo, neckEmeraldMat);
  neck.position.set(0, 0.76, 0.18);

  const violetCollarGeo = new THREE.TorusGeometry(0.215, 0.030, 6, 14);
  violetCollarGeo.rotateX(Math.PI / 2);
  const violetCollar = trackPart(visualRoot, violetCollarGeo, neckVioletMat);
  violetCollar.position.set(0, 0.79, 0.19);

  const emeraldCollarGeo = new THREE.TorusGeometry(0.225, 0.022, 6, 14);
  emeraldCollarGeo.rotateX(Math.PI / 2);
  const emeraldCollar = trackPart(visualRoot, emeraldCollarGeo, neckEmeraldMat);
  emeraldCollar.position.set(0, 0.73, 0.19);

  // --- 3. Expressive Head + Beak + Normal Eyes + Toggleable Anime Eyes ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.96, 0.24);
  visualRoot.add(headGroup);

  const headGeo = new THREE.SphereGeometry(0.205, 9, 8);
  trackPart(headGroup, headGeo, headMat);

  const beakGeo = new THREE.ConeGeometry(0.064, 0.19, 6);
  beakGeo.rotateX(Math.PI / 2);
  const beak = trackPart(headGroup, beakGeo, beakMat);
  beak.position.set(0, -0.025, 0.215);

  const cereGeo = new THREE.SphereGeometry(0.042, 6, 5);
  cereGeo.scale(1.12, 0.72, 0.85);
  const cere = trackPart(headGroup, cereGeo, cereMat);
  cere.position.set(0, 0.002, 0.155);

  // Normal Eyes
  const normalEyesGroup = new THREE.Group();
  headGroup.add(normalEyesGroup);

  const eyeGeo = new THREE.SphereGeometry(0.050, 7, 7);
  const pupilGeo = new THREE.SphereGeometry(0.027, 6, 6);
  for (const side of [-1, 1] as const) {
    const eye = trackPart(normalEyesGroup, eyeGeo, eyeWhiteMat, false);
    eye.position.set(side * 0.125, 0.038, 0.118);

    const pupil = trackPart(normalEyesGroup, pupilGeo, pupilMat, false);
    pupil.position.set(side * 0.136, 0.038, 0.154);
  }

  // Determined Anime Eyes & Angled Brow (hidden until setAnimeEyes(true))
  const animeEyesGroup = new THREE.Group();
  animeEyesGroup.visible = false;
  headGroup.add(animeEyesGroup);

  const animeFrameGeo = new THREE.BoxGeometry(0.095, 0.046, 0.032);
  const animeIrisGeo = new THREE.BoxGeometry(0.072, 0.032, 0.036);
  const animeSlitGeo = new THREE.BoxGeometry(0.020, 0.030, 0.040);
  const animeSparkGeo = new THREE.BoxGeometry(0.020, 0.016, 0.042);
  const animeBrowGeo = new THREE.BoxGeometry(0.115, 0.022, 0.036);
  const animeFlareGeo = new THREE.OctahedronGeometry(0.022, 0);

  for (const side of [-1, 1] as const) {
    const eyePivot = new THREE.Group();
    eyePivot.position.set(side * 0.115, 0.034, 0.145);
    eyePivot.rotation.set(0, side * 0.36, -side * 0.24);
    animeEyesGroup.add(eyePivot);

    trackPart(eyePivot, animeFrameGeo, animeBrowMat, false);
    const iris = trackPart(eyePivot, animeIrisGeo, animeGlowMat, false);
    iris.position.set(-side * 0.004, 0, 0.004);

    const slit = trackPart(eyePivot, animeSlitGeo, animeBrowMat, false);
    slit.position.set(-side * 0.008, 0, 0.006);

    const spark = trackPart(eyePivot, animeSparkGeo, animeCoreMat, false);
    spark.position.set(side * 0.018, 0.006, 0.008);

    const brow = trackPart(eyePivot, animeBrowGeo, animeBrowMat, false);
    brow.position.set(side * 0.008, 0.036, 0.004);
    brow.rotation.z = -side * 0.18;

    const flare = trackPart(eyePivot, animeFlareGeo, animeGlowMat, false);
    flare.position.set(side * 0.068, 0.044, 0.004);
  }

  // --- 4. Tail Fan ---
  const tailGroup = new THREE.Group();
  tailGroup.position.set(0, 0.38, -0.44);
  visualRoot.add(tailGroup);

  const tailMainGeo = new THREE.BoxGeometry(0.28, 0.055, 0.36);
  const tailMain = trackPart(tailGroup, tailMainGeo, tailMat);
  tailMain.rotation.x = 0.40;

  const tailBandGeo = new THREE.BoxGeometry(0.29, 0.060, 0.095);
  const tailBand = trackPart(tailGroup, tailBandGeo, wingTipMat);
  tailBand.position.set(0, -0.052, -0.12);
  tailBand.rotation.x = 0.40;

  const tailTrimGeo = new THREE.BoxGeometry(0.30, 0.048, 0.04);
  const tailTrim = trackPart(tailGroup, tailTrimGeo, wingBarLightMat);
  tailTrim.position.set(0, -0.072, -0.168);
  tailTrim.rotation.x = 0.40;

  // --- 5. Coral Feet & Feathered Legs ---
  const createLeg = (x: number): THREE.Group => {
    const legGroup = new THREE.Group();
    legGroup.position.set(x, 0.24, 0.02);
    visualRoot.add(legGroup);

    const thighGeo = new THREE.CylinderGeometry(0.052, 0.036, 0.11, 7);
    const thigh = trackPart(legGroup, thighGeo, bodyMat);
    thigh.position.set(0, -0.04, 0);

    const tarsusGeo = new THREE.CylinderGeometry(0.020, 0.018, 0.14, 6);
    const tarsus = trackPart(legGroup, tarsusGeo, footMat);
    tarsus.position.set(0, -0.15, 0.01);

    const toeGeo = new THREE.BoxGeometry(0.022, 0.018, 0.11);
    for (const spread of [-0.36, 0, 0.36]) {
      const toe = trackPart(legGroup, toeGeo, footMat);
      toe.position.set(Math.sin(spread) * 0.035, -0.228, 0.055);
      toe.rotation.y = spread;
    }
    const backToeGeo = new THREE.BoxGeometry(0.020, 0.018, 0.06);
    const backToe = trackPart(legGroup, backToeGeo, footMat);
    backToe.position.set(0, -0.228, -0.03);
    return legGroup;
  };
  const leftLegGroup = createLeg(-0.11);
  const rightLegGroup = createLeg(0.11);

  // --- 6. Articulated Left & Right Wings with Double Rock Dove Wing-Bars ---
  const createWing = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.34, 0.58, 0.02);
    visualRoot.add(pivot);

    const covertGeo = new THREE.BoxGeometry(0.10, 0.32, 0.46);
    const covert = trackPart(pivot, covertGeo, wingMat);
    covert.position.set(side * 0.04, -0.04, -0.04);

    // Classic Rock Dove double dark wing-bars + pale covert edge
    const barGeo = new THREE.BoxGeometry(0.114, 0.27, 0.046);
    for (const barZ of [0.04, -0.09]) {
      const bar = trackPart(pivot, barGeo, wingTipMat);
      bar.position.set(side * 0.042, -0.04, barZ);
      bar.rotation.x = 0.14;
    }

    const whiteBarGeo = new THREE.BoxGeometry(0.112, 0.24, 0.030);
    const whiteBar = trackPart(pivot, whiteBarGeo, wingBarLightMat);
    whiteBar.position.set(side * 0.042, -0.035, -0.025);
    whiteBar.rotation.x = 0.14;

    const tipGeo = new THREE.BoxGeometry(0.075, 0.22, 0.20);
    const tip = trackPart(pivot, tipGeo, wingTipMat);
    tip.position.set(side * 0.036, -0.05, -0.32);
    tip.rotation.x = 0.08;

    return pivot;
  };
  const wingLeftPivot = createWing(-1);
  const wingRightPivot = createWing(1);

  // --- 7. Trash Wardrobe Accessory Mounts ---
  const rightPopgunMount = new THREE.Group();
  rightPopgunMount.position.set(0.115, -0.11, 0.14);
  rightPopgunMount.rotation.set(0.06, -0.06, 0);
  wingRightPivot.add(rightPopgunMount);

  const leftShivMount = new THREE.Group();
  leftShivMount.position.set(-0.105, -0.10, 0.10);
  leftShivMount.rotation.set(0.22, 0.08, -0.16);
  wingLeftPivot.add(leftShivMount);

  const wingBlingMount = new THREE.Group();
  wingBlingMount.position.set(0.045, -0.04, 0.05);
  wingRightPivot.add(wingBlingMount);

  const rebuildWorldPopgun = (): void => {
    clearWorldMount(rightPopgunMount);
    const pal = FINISH_PALETTE[currentFinish] ?? FINISH_PALETTE.rosso;
    const corkMat = new THREE.MeshLambertMaterial({ color: GameConfig.colors.cork });

    switch (currentLoadout.popgun) {
      case 'crushed_soda_can': {
        const canMat = new THREE.MeshLambertMaterial({ color: 0xd62828 });
        const aluMat = new THREE.MeshLambertMaterial({ color: 0xcfd8dc });
        const stripeMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });

        const rearGeo = new THREE.CylinderGeometry(0.056, 0.054, 0.10, 10);
        rearGeo.rotateX(Math.PI / 2);
        trackMountPart(rightPopgunMount, rearGeo, canMat).position.set(0, 0, -0.06);

        const waistGeo = new THREE.CylinderGeometry(0.056, 0.045, 0.09, 10);
        waistGeo.rotateX(Math.PI / 2);
        const waist = trackMountPart(rightPopgunMount, waistGeo, stripeMat);
        waist.position.set(0, 0, 0.02);
        waist.scale.set(1.10, 0.84, 1.0);

        const frontGeo = new THREE.CylinderGeometry(0.044, 0.055, 0.08, 10);
        frontGeo.rotateX(Math.PI / 2);
        trackMountPart(rightPopgunMount, frontGeo, aluMat).position.set(0, 0, 0.095);

        const spoutGeo = new THREE.CylinderGeometry(0.022, 0.032, 0.06, 8);
        spoutGeo.rotateX(Math.PI / 2);
        trackMountPart(rightPopgunMount, spoutGeo, aluMat).position.set(0, 0.005, 0.155);

        const tabGeo = new THREE.TorusGeometry(0.012, 0.0035, 5, 10);
        trackMountPart(rightPopgunMount, tabGeo, aluMat).position.set(0, 0.045, 0.145);

        const corkGeo = new THREE.CylinderGeometry(0.020, 0.017, 0.048, 8);
        corkGeo.rotateX(Math.PI / 2);
        trackMountPart(rightPopgunMount, corkGeo, corkMat).position.set(0, 0.005, 0.195);
        break;
      }
      case 'taped_street_bottle': {
        const glassMat = new THREE.MeshLambertMaterial({ color: 0x3f4f1c });
        const tapeMat = new THREE.MeshLambertMaterial({ color: 0x9aa5b1 });
        const hazardMat = new THREE.MeshLambertMaterial({ color: 0xfacc15 });

        const bodyGeo = new THREE.CylinderGeometry(0.056, 0.056, 0.18, 10);
        bodyGeo.rotateX(Math.PI / 2);
        trackMountPart(rightPopgunMount, bodyGeo, glassMat).position.set(0, 0, 0);

        const tapeGeo = new THREE.CylinderGeometry(0.060, 0.060, 0.045, 10);
        tapeGeo.rotateX(Math.PI / 2);
        const tapeA = trackMountPart(rightPopgunMount, tapeGeo, tapeMat);
        tapeA.position.set(0, 0, -0.04);
        tapeA.rotation.x = 0.14;
        const tapeB = trackMountPart(rightPopgunMount, tapeGeo, hazardMat);
        tapeB.position.set(0, 0, 0.035);
        tapeB.rotation.x = -0.12;

        const neckGeo = new THREE.CylinderGeometry(0.022, 0.054, 0.11, 10);
        neckGeo.rotateX(Math.PI / 2);
        trackMountPart(rightPopgunMount, neckGeo, glassMat).position.set(0, 0.004, 0.14);

        const neckTapeGeo = new THREE.CylinderGeometry(0.027, 0.029, 0.042, 10);
        neckTapeGeo.rotateX(Math.PI / 2);
        trackMountPart(rightPopgunMount, neckTapeGeo, tapeMat).position.set(0, 0.004, 0.165);

        const corkGeo = new THREE.CylinderGeometry(0.020, 0.017, 0.05, 8);
        corkGeo.rotateX(Math.PI / 2);
        trackMountPart(rightPopgunMount, corkGeo, corkMat).position.set(0, 0.005, 0.21);
        break;
      }
      case 'champagne_cannon': {
        const glassMat = new THREE.MeshLambertMaterial({ color: 0x064e3b });
        const labelMat = new THREE.MeshLambertMaterial({ color: 0x18181b });
        const sashMat = new THREE.MeshLambertMaterial({ color: 0x9f1239 });
        const goldMat = new THREE.MeshLambertMaterial({
          color: 0xfbbf24,
          emissive: 0x78350f,
          emissiveIntensity: 0.22,
        });

        const bodyGeo = new THREE.CylinderGeometry(0.066, 0.065, 0.18, 12);
        bodyGeo.rotateX(Math.PI / 2);
        trackMountPart(rightPopgunMount, bodyGeo, glassMat).position.set(0, 0, 0);

        const labelGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.095, 12);
        labelGeo.rotateX(Math.PI / 2);
        trackMountPart(rightPopgunMount, labelGeo, labelMat).position.set(0, 0, 0.01);

        const sashGeo = new THREE.CylinderGeometry(0.070, 0.070, 0.024, 12);
        sashGeo.rotateX(Math.PI / 2);
        trackMountPart(rightPopgunMount, sashGeo, sashMat).position.set(0, 0, 0.04);

        const foilSkirtGeo = new THREE.CylinderGeometry(0.028, 0.058, 0.11, 12);
        foilSkirtGeo.rotateX(Math.PI / 2);
        trackMountPart(rightPopgunMount, foilSkirtGeo, goldMat).position.set(0, 0.004, 0.14);

        const cageRingGeo = new THREE.TorusGeometry(0.027, 0.004, 6, 12);
        trackMountPart(rightPopgunMount, cageRingGeo, goldMat).position.set(0, 0.005, 0.205);

        const corkGeo = new THREE.CylinderGeometry(0.023, 0.019, 0.055, 8);
        corkGeo.rotateX(Math.PI / 2);
        trackMountPart(rightPopgunMount, corkGeo, corkMat).position.set(0, 0.005, 0.22);
        break;
      }
      case 'classic_bottle':
      default: {
        const glassMat = new THREE.MeshLambertMaterial({
          color: pal.glass,
          emissive: pal.glassEmissive,
          emissiveIntensity: 0.28,
        });
        const labelMat = new THREE.MeshLambertMaterial({ color: 0xf7ebd2 });
        const stripeMat = new THREE.MeshLambertMaterial({ color: pal.stripe });
        const foilMat = new THREE.MeshLambertMaterial({ color: pal.foil });

        const bodyGeo = new THREE.CylinderGeometry(0.056, 0.056, 0.18, 10);
        bodyGeo.rotateX(Math.PI / 2);
        trackMountPart(rightPopgunMount, bodyGeo, glassMat).position.set(0, 0, 0);

        const labelGeo = new THREE.CylinderGeometry(0.059, 0.059, 0.10, 12);
        labelGeo.rotateX(Math.PI / 2);
        trackMountPart(rightPopgunMount, labelGeo, labelMat).position.set(0, 0, 0.005);

        const stripeGeo = new THREE.CylinderGeometry(0.0605, 0.0605, 0.024, 12);
        stripeGeo.rotateX(Math.PI / 2);
        trackMountPart(rightPopgunMount, stripeGeo, stripeMat).position.set(0, 0, 0.032);

        const shoulderGeo = new THREE.CylinderGeometry(0.024, 0.056, 0.075, 10);
        shoulderGeo.rotateX(Math.PI / 2);
        trackMountPart(rightPopgunMount, shoulderGeo, glassMat).position.set(0, 0.003, 0.125);

        const foilGeo = new THREE.CylinderGeometry(0.025, 0.027, 0.065, 10);
        foilGeo.rotateX(Math.PI / 2);
        trackMountPart(rightPopgunMount, foilGeo, foilMat).position.set(0, 0.005, 0.18);

        const corkGeo = new THREE.CylinderGeometry(0.020, 0.017, 0.05, 8);
        corkGeo.rotateX(Math.PI / 2);
        trackMountPart(rightPopgunMount, corkGeo, corkMat).position.set(0, 0.005, 0.22);
        break;
      }
    }
  };

  const rebuildWorldShiv = (): void => {
    clearWorldMount(leftShivMount);

    switch (currentLoadout.shiv) {
      case 'rusty_tin_shiv': {
        const tinMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
        const rustMat = new THREE.MeshLambertMaterial({ color: 0x9a3412 });
        const tapeMat = new THREE.MeshLambertMaterial({ color: 0x18181b });

        const gripGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.11, 8);
        gripGeo.rotateX(Math.PI / 2);
        trackMountPart(leftShivMount, gripGeo, tapeMat).position.set(0, 0, -0.05);

        const guardGeo = new THREE.BoxGeometry(0.050, 0.014, 0.016);
        trackMountPart(leftShivMount, guardGeo, tinMat).position.set(0, 0, 0.01);

        const bladeGeo = new THREE.BoxGeometry(0.040, 0.008, 0.20);
        trackMountPart(leftShivMount, bladeGeo, tinMat).position.set(0, 0, 0.115);

        const rustGeo = new THREE.BoxGeometry(0.022, 0.010, 0.065);
        trackMountPart(leftShivMount, rustGeo, rustMat).position.set(0.006, 0, 0.14);

        const tipGeo = new THREE.ConeGeometry(0.022, 0.09, 4);
        tipGeo.rotateX(Math.PI / 2);
        tipGeo.rotateZ(Math.PI / 4);
        const tip = trackMountPart(leftShivMount, tipGeo, tinMat);
        tip.position.set(0, 0, 0.255);
        tip.scale.set(1.2, 0.25, 1.0);
        break;
      }
      case 'pretzel_stick': {
        const pretzelMat = new THREE.MeshLambertMaterial({ color: 0xa6632b });
        const crumbMat = new THREE.MeshLambertMaterial({ color: 0xf3d5a5 });
        const napkinMat = new THREE.MeshLambertMaterial({ color: 0xf3efe6 });
        const bandMat = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
        const saltMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

        const gripGeo = new THREE.CylinderGeometry(0.024, 0.026, 0.10, 7);
        gripGeo.rotateX(Math.PI / 2);
        trackMountPart(leftShivMount, gripGeo, napkinMat).position.set(0, 0, -0.04);

        const bandGeo = new THREE.CylinderGeometry(0.027, 0.027, 0.014, 8);
        bandGeo.rotateX(Math.PI / 2);
        trackMountPart(leftShivMount, bandGeo, bandMat).position.set(0, 0, -0.04);

        const rodGeo = new THREE.CylinderGeometry(0.016, 0.013, 0.26, 8);
        rodGeo.rotateX(Math.PI / 2);
        trackMountPart(leftShivMount, rodGeo, pretzelMat).position.set(0, 0, 0.13);

        const tipGeo = new THREE.ConeGeometry(0.013, 0.06, 7);
        tipGeo.rotateX(Math.PI / 2);
        trackMountPart(leftShivMount, tipGeo, crumbMat).position.set(0, 0, 0.285);

        const saltGeo = new THREE.BoxGeometry(0.010, 0.010, 0.010);
        for (let i = 0; i < 4; i++) {
          const salt = trackMountPart(leftShivMount, saltGeo, saltMat);
          salt.position.set((i % 2 === 0 ? 1 : -1) * 0.014, 0.010, 0.06 + i * 0.048);
        }
        break;
      }
      case 'bent_fork': {
        const steelMat = new THREE.MeshLambertMaterial({ color: 0xcbd5e1 });
        const shadowMat = new THREE.MeshLambertMaterial({ color: 0x64748b });

        const handleGeo = new THREE.BoxGeometry(0.030, 0.008, 0.12);
        trackMountPart(leftShivMount, handleGeo, steelMat).position.set(0, 0, -0.04);

        const neckGeo = new THREE.BoxGeometry(0.015, 0.007, 0.08);
        trackMountPart(leftShivMount, neckGeo, steelMat).position.set(0, 0, 0.055);

        const bridgeGeo = new THREE.BoxGeometry(0.052, 0.008, 0.028);
        trackMountPart(leftShivMount, bridgeGeo, steelMat).position.set(0, 0, 0.105);

        const centerGeo = new THREE.BoxGeometry(0.008, 0.006, 0.17);
        trackMountPart(leftShivMount, centerGeo, steelMat).position.set(0, 0, 0.20);

        const sideGeo = new THREE.BoxGeometry(0.007, 0.0055, 0.13);
        const leftTine = trackMountPart(leftShivMount, sideGeo, shadowMat);
        leftTine.position.set(-0.024, 0.005, 0.175);
        leftTine.rotation.y = -0.14;

        const rightTine = trackMountPart(leftShivMount, sideGeo, shadowMat);
        rightTine.position.set(0.024, -0.004, 0.175);
        rightTine.rotation.y = 0.14;
        break;
      }
      case 'classic_toothpick':
      default: {
        const woodMat = new THREE.MeshLambertMaterial({ color: GameConfig.colors.toothpick });
        const wrapMat = new THREE.MeshLambertMaterial({ color: 0xe74c3c });
        const oliveMat = new THREE.MeshLambertMaterial({ color: 0x6b8e23 });
        const pimentoMat = new THREE.MeshLambertMaterial({ color: 0xd9480f });

        const wrapGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.085, 7);
        wrapGeo.rotateX(Math.PI / 2);
        trackMountPart(leftShivMount, wrapGeo, wrapMat).position.set(0, 0, -0.04);

        const shaftGeo = new THREE.CylinderGeometry(0.018, 0.004, 0.34, 6);
        shaftGeo.rotateX(Math.PI / 2);
        trackMountPart(leftShivMount, shaftGeo, woodMat).position.set(0, 0, 0.12);

        const oliveGeo = new THREE.SphereGeometry(0.042, 8, 7);
        oliveGeo.scale(1.0, 0.96, 1.28);
        trackMountPart(leftShivMount, oliveGeo, oliveMat).position.set(0, 0, 0.205);

        const pimentoGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.016, 7);
        pimentoGeo.rotateX(Math.PI / 2);
        trackMountPart(leftShivMount, pimentoGeo, pimentoMat).position.set(0, 0, 0.252);
        break;
      }
    }
  };

  const rebuildWorldWingBling = (): void => {
    breadCharmPivot3P = null;
    if (haloMesh3P) {
      haloMesh3P.removeFromParent();
      haloMesh3P.geometry.dispose();
      (haloMesh3P.material as THREE.Material).dispose();
      haloMesh3P = null;
    }
    clearWorldMount(wingBlingMount);

    switch (currentLoadout.wingBling) {
      case 'bottle_cap_ring': {
        const goldMat = new THREE.MeshLambertMaterial({
          color: 0xfbbf24,
          emissive: 0x78350f,
          emissiveIntensity: 0.24,
        });
        const capRedMat = new THREE.MeshLambertMaterial({ color: 0xc2410c });

        const bandGeo = new THREE.TorusGeometry(0.105, 0.014, 6, 16);
        const band = trackMountPart(wingBlingMount, bandGeo, goldMat);
        band.scale.set(0.68, 1.38, 1.0);

        const capRimGeo = new THREE.CylinderGeometry(0.048, 0.052, 0.016, 12);
        capRimGeo.rotateZ(Math.PI / 2);
        trackMountPart(wingBlingMount, capRimGeo, goldMat).position.set(0.068, 0.03, 0);

        const capFaceGeo = new THREE.CylinderGeometry(0.040, 0.042, 0.018, 12);
        capFaceGeo.rotateZ(Math.PI / 2);
        trackMountPart(wingBlingMount, capFaceGeo, capRedMat).position.set(0.072, 0.03, 0);
        break;
      }
      case 'rubber_band_bracelet': {
        const bandGeo = new THREE.TorusGeometry(0.104, 0.012, 6, 16);
        const colors = [0xe63946, 0xfacc15, 0x2563eb];
        for (let i = 0; i < colors.length; i++) {
          const mat = new THREE.MeshLambertMaterial({ color: colors[i] });
          const band = trackMountPart(wingBlingMount, bandGeo, mat);
          band.position.set(0, 0, (i - 1) * 0.032);
          band.rotation.x = (i - 1) * 0.08;
          band.scale.set(0.68, 1.38, 1.0);
        }
        break;
      }
      case 'bread_crust_charm': {
        const twineMat = new THREE.MeshLambertMaterial({ color: 0xc2a378 });
        const crustMat = new THREE.MeshLambertMaterial({ color: 0xd4924c });
        const crumbMat = new THREE.MeshLambertMaterial({ color: 0xf3d5a5 });

        const twineGeo = new THREE.TorusGeometry(0.104, 0.010, 5, 16);
        const loop = trackMountPart(wingBlingMount, twineGeo, twineMat);
        loop.scale.set(0.68, 1.38, 1.0);

        const pivot = new THREE.Group();
        pivot.position.set(0.055, -0.145, 0.0);
        wingBlingMount.add(pivot);
        breadCharmPivot3P = pivot;

        const stringGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.055, 5);
        trackMountPart(wingBlingMount, stringGeo, twineMat, pivot).position.set(0, -0.028, 0);

        const crustGeo = new THREE.CylinderGeometry(0.028, 0.032, 0.075, 8);
        trackMountPart(wingBlingMount, crustGeo, crustMat, pivot).position.set(0, -0.082, 0);

        const crumbGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.012, 8);
        trackMountPart(wingBlingMount, crumbGeo, crumbMat, pivot).position.set(0, -0.122, 0);
        break;
      }
      case 'foil_cuff': {
        const foilMat = new THREE.MeshLambertMaterial({
          color: 0xd8dee9,
          emissive: 0x334155,
          emissiveIntensity: 0.24,
          flatShading: true,
        });
        const highlightMat = new THREE.MeshLambertMaterial({
          color: 0xf8fafc,
          emissive: 0x94a3b8,
          emissiveIntensity: 0.22,
          flatShading: true,
        });

        const sleeveGeo = new THREE.BoxGeometry(0.128, 0.29, 0.14);
        trackMountPart(wingBlingMount, sleeveGeo, foilMat);

        const facetGeo = new THREE.BoxGeometry(0.024, 0.095, 0.11);
        for (let i = 0; i < 3; i++) {
          const facet = trackMountPart(
            wingBlingMount,
            facetGeo,
            i % 2 === 0 ? highlightMat : foilMat
          );
          facet.position.set(0.068, (i - 1) * 0.075, (i - 1) * 0.012);
          facet.rotation.set(0.1 * (i - 1), 0.08, 0.12 * (i - 1));
        }
        break;
      }
      case 'golden_halo': {
        const haloMat = new THREE.MeshLambertMaterial({
          color: 0xffd32a,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.85,
        });
        const haloGeo = new THREE.TorusGeometry(0.24, 0.032, 8, 22);
        haloGeo.rotateX(Math.PI * 0.5);
        const halo = new THREE.Mesh(haloGeo, haloMat);
        halo.position.set(0, 0.42, 0.02);
        halo.raycast = NOOP_RAYCAST;
        halo.layers.set(headGroup.layers.mask === 1 ? 0 : 1);
        headGroup.add(halo);
        haloMesh3P = halo;
        break;
      }
      case 'none':
      default:
        break;
    }
  };

  const applyWardrobeLoadout = (
    nextLoadout: WardrobeLoadout,
    nextFinish?: WardrobeFinish,
    force = false
  ): void => {
    if (disposed) return;
    const resolvedFinish = nextFinish ?? currentFinish;
    const popgunChanged =
      force ||
      nextLoadout.popgun !== currentLoadout.popgun ||
      resolvedFinish !== currentFinish;
    const shivChanged = force || nextLoadout.shiv !== currentLoadout.shiv;
    const blingChanged = force || nextLoadout.wingBling !== currentLoadout.wingBling;

    currentLoadout = { ...nextLoadout };
    currentFinish = resolvedFinish;

    if (popgunChanged) {
      rebuildWorldPopgun();
    }
    if (shivChanged) {
      rebuildWorldShiv();
    }
    if (blingChanged) {
      rebuildWorldWingBling();
    }
  };

  const setAnimeEyes = (active: boolean): void => {
    if (disposed) return;
    normalEyesGroup.visible = !active;
    animeEyesGroup.visible = active;
  };

  const setPose = (pose: PlayerWorldModelPose, timeSec = 0): void => {
    if (disposed) return;
    const t = Number.isFinite(timeSec) ? timeSec : 0;

    // Reset baseline transforms before applying pose
    visualRoot.position.set(0, 0, 0);
    visualRoot.rotation.set(0, 0, 0);
    headGroup.position.set(0, 0.96, 0.24);
    headGroup.rotation.set(0, 0, 0);
    wingLeftPivot.rotation.set(0, 0, 0);
    wingRightPivot.rotation.set(0, 0, 0);
    tailGroup.rotation.set(0, 0, 0);
    leftLegGroup.rotation.set(0, 0, 0);
    rightLegGroup.rotation.set(0, 0, 0);

    switch (pose) {
      case 'fly_in': {
        const flap = Math.sin(t * 14.0);
        visualRoot.position.y = Math.sin(t * 5.5) * 0.05;
        visualRoot.rotation.set(0.24, 0, Math.sin(t * 2.2) * 0.08);
        headGroup.rotation.set(-0.20, 0, 0);
        wingLeftPivot.rotation.set(0.18, 0.12, 1.05 + flap * 0.42);
        wingRightPivot.rotation.set(0.18, -0.12, -1.05 - flap * 0.42);
        tailGroup.rotation.set(-0.18, 0, 0);
        leftLegGroup.rotation.set(0.95, 0, 0);
        rightLegGroup.rotation.set(0.95, 0, 0);
        break;
      }
      case 'crouch': {
        const tremble = Math.sin(t * 28.0) * 0.015;
        visualRoot.position.set(tremble, -0.22, 0);
        visualRoot.rotation.set(0.34, 0, 0);
        headGroup.position.set(0, 0.92, 0.27);
        headGroup.rotation.set(-0.30, 0, 0);
        wingLeftPivot.rotation.set(-0.32, 0.26, 0.36);
        wingRightPivot.rotation.set(-0.32, -0.26, -0.36);
        tailGroup.rotation.set(-0.28, 0, 0);
        leftLegGroup.rotation.set(-0.42, 0, 0);
        rightLegGroup.rotation.set(-0.42, 0, 0);
        break;
      }
      case 'launch': {
        visualRoot.rotation.set(-0.68, 0, Math.sin(t * 18.0) * 0.04);
        headGroup.rotation.set(0.24, 0, 0);
        wingLeftPivot.rotation.set(-0.55, 0.42, 0.25);
        wingRightPivot.rotation.set(-0.55, -0.42, -0.25);
        tailGroup.rotation.set(0.22, 0, 0);
        leftLegGroup.rotation.set(1.05, 0, 0);
        rightLegGroup.rotation.set(1.05, 0, 0);
        break;
      }
      case 'slam': {
        const settle = Math.sin(t * 16.0) * 0.025;
        visualRoot.position.set(0, -0.16, 0);
        visualRoot.rotation.set(0.28 + settle, 0, 0);
        headGroup.rotation.set(-0.24, 0, 0);
        wingLeftPivot.rotation.set(0.12, -0.18, 1.18);
        wingRightPivot.rotation.set(0.12, 0.18, -1.18);
        tailGroup.rotation.set(-0.22, 0, 0);
        leftLegGroup.rotation.set(-0.32, 0, 0);
        rightLegGroup.rotation.set(-0.32, 0, 0);
        break;
      }
      case 'death': {
        visualRoot.position.set(0, 0.26, 0);
        visualRoot.rotation.set(0.28, 0.15, 1.46);
        headGroup.rotation.set(0.18, -0.25, 0.22);
        wingLeftPivot.rotation.set(0.12, 0.08, 0.92);
        wingRightPivot.rotation.set(-0.14, -0.10, -0.68);
        leftLegGroup.rotation.set(-0.35, 0, -0.15);
        rightLegGroup.rotation.set(-0.20, 0, 0.20);
        break;
      }
      case 'run': {
        const stride = Math.sin(t * 14.0);
        const bounce = Math.abs(stride);
        visualRoot.position.y = bounce * 0.09;
        visualRoot.rotation.set(0.18, 0, stride * 0.14);
        headGroup.position.set(0, 0.96 + bounce * 0.02, 0.24 + Math.sin(t * 14.0 - 0.6) * 0.065);
        headGroup.rotation.set(-0.10 + stride * 0.08, 0, -stride * 0.08);
        wingLeftPivot.rotation.set(0.1, 0, 0.22 + bounce * 0.28);
        wingRightPivot.rotation.set(0.1, 0, -0.22 - bounce * 0.28);
        tailGroup.rotation.x = -0.14 + bounce * 0.14;
        leftLegGroup.rotation.set(stride * 0.85, 0, 0);
        rightLegGroup.rotation.set(-stride * 0.85, 0, 0);
        break;
      }
      case 'idle':
      default: {
        const breath = Math.sin(t * 2.8);
        const lookSnap = Math.sin(t * 1.4) + Math.sin(t * 3.1) * 0.25;
        visualRoot.position.y = Math.abs(breath) * 0.025;
        headGroup.position.set(0, 0.96, 0.24 + Math.max(0, Math.sin(t * 2.8)) * 0.025);
        headGroup.rotation.set(breath * 0.06, lookSnap * 0.22, Math.sin(t * 1.9) * 0.07);
        wingLeftPivot.rotation.set(0, 0, 0.09 + breath * 0.045);
        wingRightPivot.rotation.set(0, 0, -0.09 - breath * 0.045);
        tailGroup.rotation.x = breath * 0.06;
        break;
      }
    }

    if (haloMesh3P) {
      haloMesh3P.position.y = 0.42 + Math.sin(t * 3.6) * 0.035;
      haloMesh3P.rotation.z = Math.sin(t * 2.0) * 0.08;
    }

    if (breadCharmPivot3P) {
      breadCharmPivot3P.rotation.set(
        Math.sin(t * 3.2) * 0.14,
        0,
        Math.cos(t * 2.4) * 0.12
      );
    }
  };

  const setLayer = (layer: number): void => {
    if (disposed) return;
    currentLayer = layer;
    group.traverse((obj) => {
      obj.layers.set(layer);
    });
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    group.parent?.remove(group);
    breadCharmPivot3P = null;

    clearWorldMount(rightPopgunMount);
    clearWorldMount(leftShivMount);
    clearWorldMount(wingBlingMount);

    ownedGeometries.forEach((g) => g.dispose());
    ownedMaterials.forEach((m) => m.dispose());
    ownedGeometries.clear();
    ownedMaterials.clear();
    mountGeometries.clear();
    mountMaterials.clear();
  };

  // Build initial equipped wardrobe & default idle pose
  applyWardrobeLoadout(loadout, finish, true);
  setPose('idle', 0);

  return {
    group,
    applyWardrobeLoadout: (nextLoadout: WardrobeLoadout, nextFinish?: WardrobeFinish) =>
      applyWardrobeLoadout(nextLoadout, nextFinish, false),
    setAnimeEyes,
    setPose,
    setLayer,
    dispose,
  };
}
