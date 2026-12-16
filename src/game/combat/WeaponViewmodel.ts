import * as THREE from 'three';
import { GameConfig } from '../config/GameConfig.js';
import type { HeadwearId, PlumageId } from '../../shared/MultiplayerTypes.js';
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

export type ViewmodelWeaponSlot = WeaponSlot | 'scatter' | 'seltzer' | 'archangel';

export interface PlumagePalette {
  body: number;
  breast: number;
  head: number;
  wingCovert: number;
  wingTip: number;
  wingBar: number;
  wingBarEmissive: number;
  tail: number;
  iridescentPrimary: number;
  iridescentPrimaryEmissive: number;
  iridescentSecondary: number;
  iridescentSecondaryEmissive: number;
  wingIridescent: number;
  wingIridescentEmissive: number;
  talon: number;
  claw: number;
  beak: number;
  cere: number;
}

export const PLUMAGE_PALETTES: Record<PlumageId, PlumagePalette> = {
  street_grey: {
    body: 0x7c8590,
    breast: 0x9aa3ae,
    head: 0x646e7a,
    wingCovert: 0x6b7582,
    wingTip: 0x1e293b,
    wingBar: 0xf1f5f9,
    wingBarEmissive: 0x334155,
    tail: 0x5f6874,
    iridescentPrimary: 0x3f7d6b,
    iridescentPrimaryEmissive: 0x1e473c,
    iridescentSecondary: 0x7e4c94,
    iridescentSecondaryEmissive: 0x3b1e54,
    wingIridescent: 0x3b6e64,
    wingIridescentEmissive: 0x2e1f47,
    talon: 0xf06d5b,
    claw: 0x1e293b,
    beak: 0x262b33,
    cere: 0xf1e6df,
  },
  ivory_dove: {
    body: 0xf4eee4,
    breast: 0xfcf9f2,
    head: 0xf7f2e8,
    wingCovert: 0xe6dccb,
    wingTip: 0xc5b293,
    wingBar: 0xf3d488,
    wingBarEmissive: 0x7c5f24,
    tail: 0xd9cdb8,
    iridescentPrimary: 0xe6c87a,
    iridescentPrimaryEmissive: 0x6b4f1b,
    iridescentSecondary: 0xf3e2b6,
    iridescentSecondaryEmissive: 0x5c4720,
    wingIridescent: 0xe4c682,
    wingIridescentEmissive: 0x6e531e,
    talon: 0xe88974,
    claw: 0x4b3b31,
    beak: 0x7c6756,
    cere: 0xfcf4e8,
  },
  paris_indigo: {
    body: 0x1e2a4a,
    breast: 0x2b3a67,
    head: 0x17213c,
    wingCovert: 0x24335a,
    wingTip: 0x0f172a,
    wingBar: 0xd4a64a,
    wingBarEmissive: 0x5c4110,
    tail: 0x182340,
    iridescentPrimary: 0x2563eb,
    iridescentPrimaryEmissive: 0x1e3a8a,
    iridescentSecondary: 0xd9a441,
    iridescentSecondaryEmissive: 0x6b4710,
    wingIridescent: 0x29599c,
    wingIridescentEmissive: 0x172554,
    talon: 0xd97757,
    claw: 0x0f172a,
    beak: 0x1e293b,
    cere: 0xe2e8f0,
  },
  nicobar_prism: {
    body: 0x125e57,
    breast: 0x157a70,
    head: 0x1b4d5c,
    wingCovert: 0x0f8b7d,
    wingTip: 0x4c1d95,
    wingBar: 0x2dd4bf,
    wingBarEmissive: 0x115e59,
    tail: 0x134e5e,
    iridescentPrimary: 0x10b981,
    iridescentPrimaryEmissive: 0x065f46,
    iridescentSecondary: 0xc026d3,
    iridescentSecondaryEmissive: 0x581c87,
    wingIridescent: 0x14b8a6,
    wingIridescentEmissive: 0x701a75,
    talon: 0xe05d72,
    claw: 0x1e1b4b,
    beak: 0x1e1b4b,
    cere: 0xd8b4fe,
  },
  obsidian_crow: {
    body: 0x18181b,
    breast: 0x27272a,
    head: 0x121215,
    wingCovert: 0x202025,
    wingTip: 0x09090b,
    wingBar: 0x991b1b,
    wingBarEmissive: 0x450a0a,
    tail: 0x141418,
    iridescentPrimary: 0x7f1d1d,
    iridescentPrimaryEmissive: 0x3f0a0a,
    iridescentSecondary: 0x581c87,
    iridescentSecondaryEmissive: 0x2e1065,
    wingIridescent: 0x4c1d4b,
    wingIridescentEmissive: 0x3b071e,
    talon: 0x3f3f46,
    claw: 0x09090b,
    beak: 0x09090b,
    cere: 0x3f3f46,
  },
};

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
  protected readonly talonGripGroup: THREE.Group;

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
  private readonly rainbowColorScratch = new THREE.Color();
  private readonly goldGlowColor = new THREE.Color(0xfbbf24);
  private readonly prismVioletColor = new THREE.Color(0x9333ea);
  private lastFinish: WardrobeFinish | null = null;
  private lastBottleSlot: ViewmodelWeaponSlot | null = null;
  private lastPopgunVariant: PopgunVariantId | null = null;
  private activeBottleSlot: ViewmodelWeaponSlot = 'popgun';
  private activePopgunVariant: PopgunVariantId = 'classic_bottle';
  private activeShivVariant: ShivVariantId = 'classic_toothpick';
  private activeWingBling: WingBlingId = 'none';
  private activePlumage: PlumageId = 'street_grey';
  private breadCharmPivot: THREE.Group | null = null;

  // Animated sub-parts for bespoke boss/special weapon skins (cleared in clearMount/dispose)
  private glacierFrostSpecks: Array<{
    mesh: THREE.Mesh;
    radius: number;
    speed: number;
    phase: number;
    z: number;
    yBias: number;
  }> = [];
  private prismFloatingShards: Array<{
    mesh: THREE.Mesh;
    basePos: THREE.Vector3;
    phase: number;
    speed: number;
  }> = [];
  private prismShardMat: THREE.MeshLambertMaterial | null = null;
  private archangelHaloPivot: THREE.Group | null = null;
  private archangelHaloShards: Array<{
    mesh: THREE.Mesh;
    basePos: THREE.Vector3;
    phase: number;
  }> = [];
  private archangelSunCoreMat: THREE.MeshBasicMaterial | null = null;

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
  private equipPop: number = 0.0;
  private lastSeenWeaponSlot: ViewmodelWeaponSlot | null = null;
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
  protected wingTalonMat!: THREE.MeshLambertMaterial;
  protected wingClawMat!: THREE.MeshLambertMaterial;

  constructor(camera: THREE.Camera) {
    this.camera = camera;

    this.root = new THREE.Group();
    this.swayGroup = new THREE.Group();

    this.wingPivotGroup = new THREE.Group();
    this.wingArmGroup = new THREE.Group();
    this.wingWristGroup = new THREE.Group();
    this.wingAccessoryMount = new THREE.Group();
    this.wingFanGroup = new THREE.Group();
    this.talonGripGroup = new THREE.Group();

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
    this.wingWristGroup.add(this.talonGripGroup);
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

    // Align wingAccessoryMount directly along the forearm axis (~42% back from wrist)
    // so wingBling wraps cleanly around the forearm covert with zero clipping.
    const wristOffset = new THREE.Vector3(WRIST_BASE_X, WRIST_BASE_Y, WRIST_BASE_Z);
    const armLen = wristOffset.length();
    const armDir = wristOffset.clone().normalize();
    const armQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, -1),
      armDir
    );
    const cuffCenterOffset = new THREE.Vector3(0.015, -0.002, -armLen * 0.58)
      .applyQuaternion(armQuat)
      .sub(wristOffset);
    this.wingAccessoryMount.position.copy(cuffCenterOffset);
    this.wingAccessoryMount.quaternion.copy(armQuat);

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

  public applyWardrobeLoadout(
    loadout: WardrobeLoadout & { plumage?: PlumageId; headwear?: HeadwearId }
  ): void {
    if (this.disposed) return;

    if (loadout.plumage && loadout.plumage !== this.activePlumage) {
      this.setPlumage(loadout.plumage);
    }

    if (loadout.popgun !== this.activePopgunVariant) {
      this.activePopgunVariant = loadout.popgun;
      if (this.activeBottleSlot === 'popgun') {
        this.rebuildPopgunSkin();
      }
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

  private resetPopgunSkinAnimations(): void {
    this.glacierFrostSpecks.length = 0;
    this.prismFloatingShards.length = 0;
    this.prismShardMat = null;
    this.archangelHaloPivot = null;
    this.archangelHaloShards.length = 0;
    this.archangelSunCoreMat = null;
  }

  private rebuildPopgunSkin(): void {
    this.resetPopgunSkinAnimations();
    this.clearMount(this.popgunSkinMount);

    switch (this.activeBottleSlot) {
      case 'scatter':
        this.buildScattergunSkin();
        return;
      case 'seltzer':
        this.buildSeltzerSkin();
        return;
      case 'glacier':
        this.buildGlacierSkin();
        return;
      case 'prism':
        this.buildPrismCarafeSkin();
        return;
      case 'archangel':
        this.buildArchangelCannonSkin();
        return;
      case 'popgun':
      default:
        break;
    }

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

  private buildScattergunSkin(): void {
    const brassMat = new THREE.MeshLambertMaterial({
      color: 0xd99b26,
      emissive: 0x5c3a06,
      emissiveIntensity: 0.24,
      flatShading: true,
    });
    const darkSteelMat = new THREE.MeshLambertMaterial({
      color: 0x27272a,
      emissive: 0x09090b,
      emissiveIntensity: 0.16,
      flatShading: true,
    });
    const pumpRubberMat = new THREE.MeshLambertMaterial({
      color: 0x18181b,
      flatShading: true,
    });

    // Heavy reinforced brass-rimmed stubby magnum base
    const baseGeo = new THREE.CylinderGeometry(0.072, 0.068, 0.026, 12);
    baseGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, baseGeo, darkSteelMat).position.set(
      0,
      -0.008,
      0.088
    );

    const baseRingGeo = new THREE.CylinderGeometry(0.075, 0.074, 0.012, 12);
    baseRingGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, baseRingGeo, brassMat).position.set(
      0,
      -0.008,
      0.073
    );

    // Wide flared pressure body
    const bodyGeo = new THREE.CylinderGeometry(0.078, 0.068, 0.165, 12);
    bodyGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, bodyGeo, this.glassMat).position.set(
      0,
      -0.008,
      -0.012
    );

    // Bold scatter sash & riveted brass pressure bands
    const sashGeo = new THREE.CylinderGeometry(0.079, 0.073, 0.044, 12);
    sashGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, sashGeo, this.stripeMat).position.set(
      0,
      -0.008,
      -0.014
    );

    const bandGeo = new THREE.CylinderGeometry(0.080, 0.079, 0.010, 12);
    bandGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, bandGeo, brassMat).position.set(
      0,
      -0.008,
      -0.056
    );
    this.addMountPart(this.popgunSkinMount, bandGeo, brassMat).position.set(
      0,
      -0.008,
      0.026
    );

    // Side brass pressure relief valve & emblem badge on right flank
    const valveGeo = new THREE.CylinderGeometry(0.014, 0.016, 0.018, 8);
    valveGeo.rotateZ(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, valveGeo, brassMat).position.set(
      0.075,
      -0.004,
      -0.024
    );

    const crestGeo = new THREE.BoxGeometry(0.032, 0.010, 0.056);
    const crest = this.addMountPart(this.popgunSkinMount, crestGeo, this.crestGlowMat);
    crest.position.set(0.046, 0.044, -0.020);
    crest.rotation.z = -0.76;

    // Stubby tapered bottle shoulder into rugged pump collar
    const shoulderGeo = new THREE.CylinderGeometry(0.046, 0.078, 0.052, 12);
    shoulderGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, shoulderGeo, this.glassMat).position.set(
      0,
      -0.002,
      -0.116
    );

    // Rugged ribbed pump-action forend collar
    const pumpCoreGeo = new THREE.CylinderGeometry(0.048, 0.050, 0.068, 12);
    pumpCoreGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, pumpCoreGeo, pumpRubberMat).position.set(
      0,
      0.002,
      -0.156
    );

    const ribGeo = new THREE.TorusGeometry(0.050, 0.0045, 6, 14);
    for (let i = 0; i < 4; i++) {
      this.addMountPart(this.popgunSkinMount, ribGeo, darkSteelMat).position.set(
        0,
        0.002,
        -0.132 - i * 0.016
      );
    }

    const pumpCapGeo = new THREE.CylinderGeometry(0.045, 0.050, 0.014, 12);
    pumpCapGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, pumpCapGeo, brassMat).position.set(
      0,
      0.003,
      -0.194
    );

    // Twin side-by-side brass-banded stubby magnum barrels
    const barrelGeo = new THREE.CylinderGeometry(0.020, 0.023, 0.125, 10);
    barrelGeo.rotateX(Math.PI / 2);
    const barrelBandGeo = new THREE.TorusGeometry(0.0225, 0.0038, 6, 12);
    const muzzleFlareGeo = new THREE.CylinderGeometry(0.025, 0.021, 0.016, 10);
    muzzleFlareGeo.rotateX(Math.PI / 2);
    const boreGeo = new THREE.CylinderGeometry(0.013, 0.013, 0.006, 8);
    boreGeo.rotateX(Math.PI / 2);

    for (const side of [-1, 1] as const) {
      const bx = side * 0.023;
      this.addMountPart(this.popgunSkinMount, barrelGeo, darkSteelMat).position.set(
        bx,
        0.008,
        -0.244
      );
      this.addMountPart(this.popgunSkinMount, barrelBandGeo, brassMat).position.set(
        bx,
        0.008,
        -0.225
      );
      this.addMountPart(this.popgunSkinMount, barrelBandGeo, brassMat).position.set(
        bx,
        0.008,
        -0.272
      );
      this.addMountPart(this.popgunSkinMount, muzzleFlareGeo, brassMat).position.set(
        bx,
        0.008,
        -0.302
      );
      this.addMountPart(this.popgunSkinMount, boreGeo, pumpRubberMat).position.set(
        bx,
        0.008,
        -0.309
      );
    }

    // Central brass barrel clamp bridge & twin front sight beads
    const bridgeGeo = new THREE.BoxGeometry(0.056, 0.022, 0.026);
    this.addMountPart(this.popgunSkinMount, bridgeGeo, brassMat).position.set(
      0,
      0.008,
      -0.252
    );

    const sightBeadGeo = new THREE.BoxGeometry(0.007, 0.010, 0.008);
    this.addMountPart(this.popgunSkinMount, sightBeadGeo, this.crestGlowMat).position.set(
      0,
      0.030,
      -0.296
    );
  }

  private buildSeltzerSkin(): void {
    const chromeMat = new THREE.MeshLambertMaterial({
      color: 0xe2e8f0,
      emissive: 0x334155,
      emissiveIntensity: 0.26,
    });
    const darkChromeMat = new THREE.MeshLambertMaterial({
      color: 0x475569,
      emissive: 0x0f172a,
      emissiveIntensity: 0.2,
    });
    const wireMeshMat = new THREE.MeshLambertMaterial({
      color: 0xcbd5e1,
      emissive: 0x475569,
      emissiveIntensity: 0.22,
    });
    const dialFaceMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const dialNeedleMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

    // Chrome base boot & pressurized glass core tank
    const baseCapGeo = new THREE.CylinderGeometry(0.058, 0.054, 0.024, 14);
    baseCapGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, baseCapGeo, darkChromeMat).position.set(
      0,
      -0.008,
      0.082
    );

    const bodyGeo = new THREE.CylinderGeometry(0.056, 0.056, 0.19, 14);
    bodyGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, bodyGeo, this.glassMat).position.set(
      0,
      -0.008,
      -0.022
    );

    // Sleek metallic waist band & chrome tank shoulder dome
    const waistGeo = new THREE.CylinderGeometry(0.058, 0.058, 0.016, 14);
    waistGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, waistGeo, chromeMat).position.set(
      0,
      -0.008,
      -0.022
    );

    const domeGeo = new THREE.CylinderGeometry(0.032, 0.057, 0.048, 14);
    domeGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, domeGeo, chromeMat).position.set(
      0,
      -0.002,
      -0.138
    );

    // Criss-cross wire-mesh protective cage wrapping the siphon tank
    const cageRingGeo = new THREE.TorusGeometry(0.060, 0.0030, 6, 16);
    for (const zPos of [0.062, -0.022, -0.106]) {
      this.addMountPart(this.popgunSkinMount, cageRingGeo, wireMeshMat).position.set(
        0,
        -0.008,
        zPos
      );
    }

    const wireStrutGeo = new THREE.CylinderGeometry(0.0022, 0.0022, 0.172, 5);
    wireStrutGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const theta = (i * Math.PI) / 4;
      const r = 0.060;
      const strutA = this.addMountPart(this.popgunSkinMount, wireStrutGeo, wireMeshMat);
      strutA.position.set(Math.cos(theta) * r, -0.008 + Math.sin(theta) * r, -0.022);
      strutA.rotation.set(
        0.24 * Math.sin(theta),
        -0.24 * Math.cos(theta),
        0
      );

      const strutB = this.addMountPart(this.popgunSkinMount, wireStrutGeo, wireMeshMat);
      strutB.position.set(Math.cos(theta) * r, -0.008 + Math.sin(theta) * r, -0.022);
      strutB.rotation.set(
        -0.24 * Math.sin(theta),
        0.24 * Math.cos(theta),
        0
      );
    }

    // Machined chrome siphon valve head
    const headCollarGeo = new THREE.CylinderGeometry(0.036, 0.038, 0.052, 12);
    headCollarGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, headCollarGeo, chromeMat).position.set(
      0,
      0.004,
      -0.184
    );

    const headRibGeo = new THREE.CylinderGeometry(0.041, 0.041, 0.012, 12);
    headRibGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, headRibGeo, darkChromeMat).position.set(
      0,
      0.004,
      -0.172
    );

    // Curved chrome trigger lever arching back over the siphon shoulder
    const leverPivotGeo = new THREE.BoxGeometry(0.012, 0.026, 0.018);
    const leverPivot = this.addMountPart(this.popgunSkinMount, leverPivotGeo, chromeMat);
    leverPivot.position.set(0.016, 0.042, -0.178);
    leverPivot.rotation.x = 0.25;

    const leverArmGeo = new THREE.BoxGeometry(0.010, 0.010, 0.072);
    const leverArm = this.addMountPart(this.popgunSkinMount, leverArmGeo, chromeMat);
    leverArm.position.set(0.018, 0.056, -0.140);
    leverArm.rotation.set(-0.22, -0.08, 0);

    const leverPaddleGeo = new THREE.BoxGeometry(0.014, 0.008, 0.028);
    const leverPaddle = this.addMountPart(
      this.popgunSkinMount,
      leverPaddleGeo,
      darkChromeMat
    );
    leverPaddle.position.set(0.020, 0.048, -0.104);
    leverPaddle.rotation.set(-0.46, -0.10, 0);

    // Miniature pressure dial mounted visibly on upper-left siphon head
    const dialGroup = new THREE.Group();
    dialGroup.position.set(-0.036, 0.032, -0.176);
    dialGroup.rotation.set(0.18, 0.52, 0.24);
    this.popgunSkinMount.add(dialGroup);

    const bezelGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.010, 12);
    bezelGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, bezelGeo, darkChromeMat, dialGroup);

    const faceGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.0115, 12);
    faceGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, faceGeo, dialFaceMat, dialGroup);

    const needleGeo = new THREE.BoxGeometry(0.003, 0.012, 0.003);
    const needle = this.addMountPart(
      this.popgunSkinMount,
      needleGeo,
      dialNeedleMat,
      dialGroup
    );
    needle.position.set(0.002, 0.003, 0.006);
    needle.rotation.z = -0.58;

    // Narrow high-velocity chrome precision nozzle + cooling fins
    const nozzleGeo = new THREE.CylinderGeometry(0.010, 0.017, 0.105, 10);
    nozzleGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, nozzleGeo, chromeMat).position.set(
      0,
      0.007,
      -0.256
    );

    const finGeo = new THREE.TorusGeometry(0.018, 0.0032, 6, 12);
    for (let i = 0; i < 3; i++) {
      this.addMountPart(this.popgunSkinMount, finGeo, darkChromeMat).position.set(
        0,
        0.007,
        -0.222 - i * 0.018
      );
    }

    const tipRingGeo = new THREE.TorusGeometry(0.013, 0.0035, 6, 12);
    this.addMountPart(this.popgunSkinMount, tipRingGeo, this.crestGlowMat).position.set(
      0,
      0.008,
      -0.304
    );
  }

  private buildGlacierSkin(): void {
    const iceShellMat = new THREE.MeshLambertMaterial({
      color: 0xe0f2fe,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.42,
      transparent: true,
      opacity: 0.78,
      flatShading: true,
    });
    const shardMat = new THREE.MeshLambertMaterial({
      color: 0xbae6fd,
      emissive: 0x0284c7,
      emissiveIntensity: 0.52,
      transparent: true,
      opacity: 0.84,
      flatShading: true,
    });
    const cryoCoreMat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.88,
    });
    const speckMat = new THREE.MeshBasicMaterial({
      color: 0xa5f3fc,
      transparent: true,
      opacity: 0.9,
    });

    // Glowing cyan cryo core inside the bottle
    const coreGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.22, 6);
    coreGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, coreGeo, cryoCoreMat).position.set(
      0,
      -0.004,
      -0.055
    );

    // Frosted faceted 6-sided crystal bottle body & shoulder
    const baseGeo = new THREE.CylinderGeometry(0.062, 0.056, 0.032, 6);
    baseGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, baseGeo, iceShellMat).position.set(
      0,
      -0.008,
      0.084
    );

    const bodyGeo = new THREE.CylinderGeometry(0.066, 0.062, 0.20, 6);
    bodyGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, bodyGeo, this.glassMat).position.set(
      0,
      -0.008,
      -0.026
    );

    const frostWrapGeo = new THREE.CylinderGeometry(0.069, 0.065, 0.14, 6);
    frostWrapGeo.rotateX(Math.PI / 2);
    const frostWrap = this.addMountPart(
      this.popgunSkinMount,
      frostWrapGeo,
      iceShellMat
    );
    frostWrap.position.set(0, -0.008, -0.024);
    frostWrap.rotation.z = Math.PI / 6;

    const shoulderGeo = new THREE.CylinderGeometry(0.028, 0.066, 0.082, 6);
    shoulderGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, shoulderGeo, this.glassMat).position.set(
      0,
      0.0,
      -0.165
    );

    const neckGeo = new THREE.CylinderGeometry(0.024, 0.028, 0.095, 6);
    neckGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, neckGeo, iceShellMat).position.set(
      0,
      0.006,
      -0.252
    );

    const muzzleCrownGeo = new THREE.CylinderGeometry(0.034, 0.028, 0.020, 6);
    muzzleCrownGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, muzzleCrownGeo, shardMat).position.set(
      0,
      0.007,
      -0.296
    );

    // Jagged translucent ice shards jutting from base & shoulder
    const iceShardSpecs = [
      // Base cluster
      { pos: [0.056, 0.018, 0.072], rot: [-0.45, 0.28, -0.72], r: 0.022, len: 0.11 },
      { pos: [-0.054, -0.014, 0.068], rot: [-0.35, -0.22, 0.95], r: 0.020, len: 0.095 },
      { pos: [0.024, -0.058, 0.076], rot: [0.42, 0.15, -2.5], r: 0.019, len: 0.09 },
      // Shoulder spikes jutting forward-outward
      { pos: [0.054, 0.024, -0.148], rot: [-0.95, 0.25, -0.58], r: 0.024, len: 0.125 },
      { pos: [-0.052, 0.022, -0.155], rot: [-0.90, -0.32, 0.62], r: 0.022, len: 0.115 },
      { pos: [0.044, -0.038, -0.142], rot: [-0.78, 0.18, -1.95], r: 0.018, len: 0.095 },
      { pos: [-0.022, 0.046, -0.185], rot: [-1.10, -0.15, 0.28], r: 0.016, len: 0.088 },
    ];
    for (const s of iceShardSpecs) {
      const shardGeo = new THREE.ConeGeometry(s.r, s.len, 4);
      const shard = this.addMountPart(this.popgunSkinMount, shardGeo, shardMat);
      shard.position.set(s.pos[0], s.pos[1], s.pos[2]);
      shard.rotation.set(s.rot[0], s.rot[1], s.rot[2]);
    }

    // Orbiting frost crystal specks animated in update()
    const speckGeo = new THREE.OctahedronGeometry(0.0085, 0);
    for (let i = 0; i < 7; i++) {
      const speck = this.addMountPart(this.popgunSkinMount, speckGeo, speckMat);
      const z = -0.14 - (i % 4) * 0.042;
      const radius = 0.062 + (i % 3) * 0.014;
      const phase = (i * Math.PI * 2) / 7;
      speck.position.set(Math.cos(phase) * radius, Math.sin(phase) * radius, z);
      this.glacierFrostSpecks.push({
        mesh: speck,
        radius,
        speed: 1.6 + (i % 3) * 0.45,
        phase,
        z,
        yBias: 0.004,
      });
    }
  }

  private buildPrismCarafeSkin(): void {
    const prismBodyMat = new THREE.MeshLambertMaterial({
      color: 0x7c3aed,
      emissive: 0x14b8a6,
      emissiveIntensity: 0.58,
      flatShading: true,
    });
    const shardMat = new THREE.MeshLambertMaterial({
      color: 0xc084fc,
      emissive: 0x2dd4bf,
      emissiveIntensity: 0.78,
      transparent: true,
      opacity: 0.90,
      flatShading: true,
    });
    this.prismShardMat = shardMat;

    // Faceted crystal base pedestal
    const baseGeo = new THREE.CylinderGeometry(0.056, 0.064, 0.028, 8);
    baseGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, baseGeo, this.goldTrimMat).position.set(
      0,
      -0.008,
      0.084
    );

    // Diamond-cut multi-faceted crystal carafe belly (twin opposing faceted cones)
    const lowerCutGeo = new THREE.CylinderGeometry(0.075, 0.054, 0.095, 8);
    lowerCutGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, lowerCutGeo, this.glassMat).position.set(
      0,
      -0.008,
      0.022
    );

    const upperCutGeo = new THREE.CylinderGeometry(0.050, 0.075, 0.115, 8);
    upperCutGeo.rotateX(Math.PI / 2);
    const upperCut = this.addMountPart(
      this.popgunSkinMount,
      upperCutGeo,
      prismBodyMat
    );
    upperCut.position.set(0, -0.005, -0.080);
    upperCut.rotation.z = Math.PI / 8;

    // Golden filigree waist & shoulder rings + 4 filigree ribs
    const filigreeRingGeo = new THREE.TorusGeometry(0.074, 0.0042, 6, 16);
    this.addMountPart(
      this.popgunSkinMount,
      filigreeRingGeo,
      this.goldTrimMat
    ).position.set(0, -0.008, -0.024);

    const ribGeo = new THREE.BoxGeometry(0.008, 0.008, 0.16);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const rib = this.addMountPart(this.popgunSkinMount, ribGeo, this.goldTrimMat);
      rib.position.set(Math.cos(a) * 0.064, -0.006 + Math.sin(a) * 0.064, -0.032);
      rib.rotation.z = a;
    }

    // Tapered diamond-cut crystal shoulder & filigree collar
    const shoulderGeo = new THREE.CylinderGeometry(0.028, 0.052, 0.065, 8);
    shoulderGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, shoulderGeo, this.glassMat).position.set(
      0,
      0.001,
      -0.168
    );

    const collarFiligreeGeo = new THREE.CylinderGeometry(0.032, 0.036, 0.044, 8);
    collarFiligreeGeo.rotateX(Math.PI / 2);
    this.addMountPart(
      this.popgunSkinMount,
      collarFiligreeGeo,
      this.foilMat
    ).position.set(0, 0.004, -0.218);

    // Flared crystal carafe neck & prism muzzle lip
    const neckGeo = new THREE.CylinderGeometry(0.025, 0.028, 0.062, 8);
    neckGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, neckGeo, prismBodyMat).position.set(
      0,
      0.006,
      -0.264
    );

    const lipGeo = new THREE.CylinderGeometry(0.036, 0.026, 0.020, 8);
    lipGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, lipGeo, this.goldTrimMat).position.set(
      0,
      0.007,
      -0.298
    );

    // Crest prism jewel on upper-right facet
    const gemGeo = new THREE.OctahedronGeometry(0.022, 0);
    gemGeo.scale(0.85, 0.55, 1.45);
    const gem = this.addMountPart(this.popgunSkinMount, gemGeo, this.crestGlowMat);
    gem.position.set(0.046, 0.042, -0.026);
    gem.rotation.z = -0.78;

    // Floating prism crystal shards hovering around carafe waist & shoulder
    const shardGeo = new THREE.OctahedronGeometry(0.013, 0);
    shardGeo.scale(0.65, 1.75, 0.65);
    const shardPositions = [
      new THREE.Vector3(0.088, 0.026, -0.095),
      new THREE.Vector3(-0.086, 0.018, -0.115),
      new THREE.Vector3(0.068, -0.056, -0.155),
      new THREE.Vector3(-0.058, 0.062, -0.178),
      new THREE.Vector3(0.052, 0.052, -0.220),
    ];
    for (let i = 0; i < shardPositions.length; i++) {
      const shard = this.addMountPart(this.popgunSkinMount, shardGeo, shardMat);
      shard.position.copy(shardPositions[i]);
      shard.rotation.set(0.4 * i, 0.7 * i, 0.3);
      this.prismFloatingShards.push({
        mesh: shard,
        basePos: shardPositions[i].clone(),
        phase: i * 1.25,
        speed: 2.1 + (i % 2) * 0.55,
      });
    }
  }

  private buildArchangelCannonSkin(): void {
    const alabasterMat = new THREE.MeshLambertMaterial({
      color: 0xf7f3ea,
      emissive: 0x44403c,
      emissiveIntensity: 0.14,
      flatShading: true,
    });
    const relicGoldMat = new THREE.MeshLambertMaterial({
      color: 0xfbbf24,
      emissive: 0x92400e,
      emissiveIntensity: 0.34,
      flatShading: true,
    });
    const sunCoreMat = new THREE.MeshBasicMaterial({
      color: 0xfffbeb,
      toneMapped: false,
    });
    const sunAuraMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.32,
      toneMapped: false,
    });
    this.archangelSunCoreMat = sunCoreMat;

    // Ornate white-marble & brushed-gold reliquary rear cap
    const rearCapGeo = new THREE.CylinderGeometry(0.068, 0.062, 0.028, 8);
    rearCapGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, rearCapGeo, relicGoldMat).position.set(
      0,
      -0.008,
      0.084
    );

    // Octagonal alabaster reliquary body
    const bodyGeo = new THREE.CylinderGeometry(0.068, 0.066, 0.185, 8);
    bodyGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, bodyGeo, alabasterMat).position.set(
      0,
      -0.008,
      -0.020
    );

    // Radiant sunlit core windows embedded along reliquary flanks
    const sunWindowGeo = new THREE.CylinderGeometry(0.070, 0.070, 0.088, 8);
    sunWindowGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, sunWindowGeo, sunCoreMat).position.set(
      0,
      -0.008,
      -0.020
    );

    // Gold reliquary frame bars & arch bands framing the sunlit core
    const frameRingGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.014, 8);
    frameRingGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, frameRingGeo, relicGoldMat).position.set(
      0,
      -0.008,
      0.028
    );
    this.addMountPart(this.popgunSkinMount, frameRingGeo, relicGoldMat).position.set(
      0,
      -0.008,
      -0.068
    );

    const railGeo = new THREE.BoxGeometry(0.011, 0.011, 0.175);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const rail = this.addMountPart(this.popgunSkinMount, railGeo, relicGoldMat);
      rail.position.set(Math.cos(a) * 0.069, -0.008 + Math.sin(a) * 0.069, -0.020);
      rail.rotation.z = a;
    }

    // Golden cathedral fins flaring cleanly around the reliquary shoulder
    const finGeo = new THREE.BoxGeometry(0.008, 0.044, 0.095);
    const finAngles = [0.65, -0.65, 2.48, -2.48];
    for (const a of finAngles) {
      const fin = this.addMountPart(this.popgunSkinMount, finGeo, relicGoldMat);
      fin.position.set(Math.sin(a) * 0.066, Math.cos(a) * 0.066, -0.108);
      fin.rotation.set(0.18, 0, -a);
    }

    // Radiant sunlit inner barrel core
    const innerCoreGeo = new THREE.CylinderGeometry(0.020, 0.024, 0.185, 8);
    innerCoreGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, innerCoreGeo, sunCoreMat).position.set(
      0,
      0.005,
      -0.205
    );

    // Fluted alabaster barrel ribs surrounding the sunlit core
    const fluteGeo = new THREE.CylinderGeometry(0.0085, 0.011, 0.180, 6);
    fluteGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const flute = this.addMountPart(this.popgunSkinMount, fluteGeo, alabasterMat);
      flute.position.set(Math.cos(a) * 0.025, 0.005 + Math.sin(a) * 0.025, -0.205);
    }

    // Brushed-gold cathedral muzzle crown
    const crownCollarGeo = new THREE.CylinderGeometry(0.036, 0.032, 0.022, 8);
    crownCollarGeo.rotateX(Math.PI / 2);
    this.addMountPart(this.popgunSkinMount, crownCollarGeo, relicGoldMat).position.set(
      0,
      0.007,
      -0.294
    );

    // Miniature spinning broken golden halo orbiting the fluted barrel
    const haloPivot = new THREE.Group();
    haloPivot.position.set(0, 0.006, -0.228);
    this.popgunSkinMount.add(haloPivot);
    this.archangelHaloPivot = haloPivot;

    const arcGeo = new THREE.TorusGeometry(0.066, 0.0052, 6, 14, Math.PI * 0.74);
    const arcA = this.addMountPart(
      this.popgunSkinMount,
      arcGeo,
      relicGoldMat,
      haloPivot
    );
    arcA.rotation.z = 0.22;

    const arcB = this.addMountPart(
      this.popgunSkinMount,
      arcGeo,
      relicGoldMat,
      haloPivot
    );
    arcB.rotation.z = Math.PI + 0.22;

    const auraGeo = new THREE.TorusGeometry(0.066, 0.011, 6, 18);
    this.addMountPart(this.popgunSkinMount, auraGeo, sunAuraMat, haloPivot);

    // Floating gold shards suspended in the cracked halo gaps
    const haloShardGeo = new THREE.OctahedronGeometry(0.0075, 0);
    const gapAngles = [-0.08, 2.75, 3.06, 5.90];
    for (let i = 0; i < gapAngles.length; i++) {
      const a = gapAngles[i];
      const basePos = new THREE.Vector3(Math.cos(a) * 0.068, Math.sin(a) * 0.068, 0);
      const shard = this.addMountPart(
        this.popgunSkinMount,
        haloShardGeo,
        relicGoldMat,
        haloPivot
      );
      shard.position.copy(basePos);
      shard.rotation.set(i * 0.7, i * 1.1, 0.4);
      this.archangelHaloShards.push({
        mesh: shard,
        basePos,
        phase: i * 1.5,
      });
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
    cuffAlign.rotation.set(0.0, 0.0, -0.14);
    this.wingAccessoryMount.add(cuffAlign);
    return cuffAlign;
  }

  private buildBottleCapRingBling(): void {
    const cuffAlign = this.createWristCuffAlignGroup();
    const goldMat = new THREE.MeshLambertMaterial({
      color: 0xfbbf24,
      emissive: 0x78350f,
      emissiveIntensity: 0.25,
      flatShading: true,
    });
    const capRedMat = new THREE.MeshLambertMaterial({
      color: 0xc2410c,
      flatShading: true,
    });

    // Tightened gold forearm cuff ring hugging the faceted covert sleeve
    const ringGeo = new THREE.TorusGeometry(0.049, 0.0044, 6, 16);
    const ring = this.addMountPart(
      this.wingAccessoryMount,
      ringGeo,
      goldMat,
      cuffAlign
    );
    ring.scale.set(1.16, 0.84, 1.0);

    // Compact crimped red & gold soda bottle-cap signet perched on the visible upper-outer cuff
    const capRimGeo = new THREE.CylinderGeometry(0.018, 0.020, 0.006, 12);
    const capRim = this.addMountPart(
      this.wingAccessoryMount,
      capRimGeo,
      goldMat,
      cuffAlign
    );
    capRim.position.set(0.006, 0.043, 0.0);
    capRim.rotation.z = -0.14;

    const capFaceGeo = new THREE.CylinderGeometry(0.015, 0.016, 0.0075, 12);
    const capFace = this.addMountPart(
      this.wingAccessoryMount,
      capFaceGeo,
      capRedMat,
      cuffAlign
    );
    capFace.position.set(0.007, 0.045, 0.0);
    capFace.rotation.z = -0.14;

    const crestPipGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.0085, 6);
    const crestPip = this.addMountPart(
      this.wingAccessoryMount,
      crestPipGeo,
      goldMat,
      cuffAlign
    );
    crestPip.position.set(0.007, 0.0455, 0.0);
    crestPip.rotation.z = -0.14;
  }

  private buildRubberBandBraceletBling(): void {
    const cuffAlign = this.createWristCuffAlignGroup();
    const bandSpecs = [
      { color: 0xe63946, z: -0.011, rx: 0.06, ry: -0.04 },
      { color: 0xfacc15, z: 0.0, rx: -0.04, ry: 0.05 },
      { color: 0x2563eb, z: 0.011, rx: 0.05, ry: 0.04 },
    ];
    const bandGeo = new THREE.TorusGeometry(0.049, 0.0040, 6, 18);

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
      band.scale.set(1.16, 0.84, 1.0);
    }
  }

  private buildBreadCrustCharmBling(): void {
    const cuffAlign = this.createWristCuffAlignGroup();
    const twineMat = new THREE.MeshLambertMaterial({ color: 0xc2a378 });
    const crustMat = new THREE.MeshLambertMaterial({
      color: 0xd4924c,
      flatShading: true,
    });
    const crumbMat = new THREE.MeshLambertMaterial({
      color: 0xf3d5a5,
      flatShading: true,
    });
    const scoreMat = new THREE.MeshLambertMaterial({ color: 0x8c5222 });

    // Tightened twine loop around the forearm cuff
    const twineGeo = new THREE.TorusGeometry(0.049, 0.0032, 5, 16);
    const loopA = this.addMountPart(
      this.wingAccessoryMount,
      twineGeo,
      twineMat,
      cuffAlign
    );
    loopA.position.set(0, 0, -0.004);
    loopA.scale.set(1.16, 0.84, 1.0);

    const loopB = this.addMountPart(
      this.wingAccessoryMount,
      twineGeo,
      twineMat,
      cuffAlign
    );
    loopB.position.set(0, 0, 0.004);
    loopB.rotation.set(0.06, -0.04, 0);
    loopB.scale.set(1.16, 0.84, 1.0);

    // Knot & compact dangling baguette-crust charm anchored on the outer-lower cuff edge
    const pivot = new THREE.Group();
    pivot.position.set(0.046, -0.022, -0.004);
    cuffAlign.add(pivot);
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
    const sleeveGeo = new THREE.CylinderGeometry(0.050, 0.049, 0.046, 9);
    sleeveGeo.rotateX(Math.PI / 2);
    const sleeve = this.addMountPart(
      this.wingAccessoryMount,
      sleeveGeo,
      foilCuffMat,
      cuffAlign
    );
    sleeve.scale.set(1.16, 0.84, 1.0);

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
        Math.sin(a) * 0.056,
        Math.cos(a) * 0.041,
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
      flatShading: true,
    });
    const ringGeo = new THREE.TorusGeometry(0.038, 0.0065, 8, 20);
    ringGeo.rotateX(Math.PI * 0.5);
    const ring = this.addMountPart(this.wingAccessoryMount, ringGeo, haloMat);
    ring.position.set(0.004, 0.068, -0.024);
  }

  private initWingMaterials(): void {
    const pal = PLUMAGE_PALETTES[this.activePlumage] ?? PLUMAGE_PALETTES.street_grey;
    this.wingCovertMat = this.registerPersistentMaterial(
      new THREE.MeshLambertMaterial({ color: pal.wingCovert, flatShading: true })
    );
    this.wingTipMat = this.registerPersistentMaterial(
      new THREE.MeshLambertMaterial({ color: pal.wingTip, flatShading: true })
    );
    this.wingBarMat = this.registerPersistentMaterial(
      new THREE.MeshLambertMaterial({
        color: pal.wingBar,
        emissive: pal.wingBarEmissive,
        emissiveIntensity: 0.14,
        flatShading: true,
      })
    );
    this.wingIridescentMat = this.registerPersistentMaterial(
      new THREE.MeshLambertMaterial({
        color: pal.wingIridescent,
        emissive: pal.wingIridescentEmissive,
        emissiveIntensity: 0.24,
        flatShading: true,
      })
    );
    this.wingTalonMat = this.registerPersistentMaterial(
      new THREE.MeshLambertMaterial({ color: pal.talon, flatShading: true })
    );
    this.wingClawMat = this.registerPersistentMaterial(
      new THREE.MeshLambertMaterial({ color: pal.claw, flatShading: true })
    );
  }

  public setPlumage(plumage: PlumageId): void {
    if (this.disposed) return;
    const resolved: PlumageId = PLUMAGE_PALETTES[plumage] ? plumage : 'street_grey';
    this.activePlumage = resolved;
    const pal = PLUMAGE_PALETTES[resolved];
    this.wingCovertMat.color.setHex(pal.wingCovert);
    this.wingTipMat.color.setHex(pal.wingTip);
    this.wingBarMat.color.setHex(pal.wingBar);
    this.wingBarMat.emissive.setHex(pal.wingBarEmissive);
    this.wingIridescentMat.color.setHex(pal.wingIridescent);
    this.wingIridescentMat.emissive.setHex(pal.wingIridescentEmissive);
    this.wingTalonMat.color.setHex(pal.talon);
    this.wingClawMat.color.setHex(pal.claw);
  }

  private buildSingleRightWing(): void {
    // 1. Cohesive faceted low-poly pigeon wing forearm extending from shoulder (0,0,0) to wrist
    const wristOffset = new THREE.Vector3(WRIST_BASE_X, WRIST_BASE_Y, WRIST_BASE_Z);
    const armLen = wristOffset.length();
    const armDir = wristOffset.clone().normalize();
    const armAlign = new THREE.Group();
    armAlign.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), armDir);
    this.wingArmGroup.add(armAlign);

    // Tapered faceted forearm core (6-sided oval prism for crisp stylized facets)
    const armCoreGeo = new THREE.CylinderGeometry(0.034, 0.052, armLen + 0.07, 6);
    armCoreGeo.rotateX(Math.PI * 0.5);
    armCoreGeo.scale(1.16, 0.68, 1.0);
    const armCore = this.addPart(armAlign, armCoreGeo, this.wingCovertMat);
    armCore.position.set(0.012, -0.006, -armLen * 0.5);

    // Sculpted faceted upper covert mantle curving over the forearm
    const mantleGeo = new THREE.SphereGeometry(0.056, 7, 5);
    mantleGeo.scale(1.14, 0.44, (armLen + 0.04) / 0.112);
    const mantle = this.addPart(armAlign, mantleGeo, this.wingCovertMat);
    mantle.position.set(0.022, 0.015, -armLen * 0.48);
    mantle.rotation.z = -0.18;

    // Iridescent shoulder plumage sheen blended onto upper wing
    const sheenGeo = new THREE.SphereGeometry(0.042, 6, 5);
    sheenGeo.scale(1.06, 0.36, (armLen * 0.48) / 0.084);
    const sheen = this.addPart(armAlign, sheenGeo, this.wingIridescentMat);
    sheen.position.set(0.018, 0.025, -armLen * 0.24);
    sheen.rotation.z = -0.14;

    // Classic Rock Dove double wing-bar across upper forearm covert
    const barWhiteGeo = new THREE.CylinderGeometry(0.008, 0.011, 0.098, 5);
    barWhiteGeo.rotateZ(Math.PI * 0.5);
    barWhiteGeo.scale(1.0, 0.55, 1.0);
    const barWhite = this.addPart(armAlign, barWhiteGeo, this.wingBarMat);
    barWhite.position.set(0.028, 0.025, -armLen * 0.55);
    barWhite.rotation.set(0.04, -0.22, -0.18);

    const barDarkGeo = new THREE.CylinderGeometry(0.007, 0.009, 0.096, 5);
    barDarkGeo.rotateZ(Math.PI * 0.5);
    barDarkGeo.scale(1.0, 0.55, 1.0);
    const barDark = this.addPart(armAlign, barDarkGeo, this.wingTipMat);
    barDark.position.set(0.031, 0.024, -armLen * 0.65);
    barDark.rotation.set(0.04, -0.22, -0.18);

    // Helper for crisp faceted pointed feather blades
    const makeFeatherGeo = (len: number, width: number): THREE.BufferGeometry => {
      const g = new THREE.CylinderGeometry(width * 0.12, width * 0.50, len, 5);
      g.rotateZ(-Math.PI * 0.5);
      g.scale(1.0, 0.26, 1.0);
      g.translate(len * 0.5, 0, 0);
      return g;
    };

    // Layered secondary covert feathers tucked snugly along the outer forearm
    const secondarySpecs = [
      { zFrac: 0.28, x: 0.030, y: 0.005, len: 0.112, width: 0.035, ry: -0.40, mat: this.wingCovertMat },
      { zFrac: 0.48, x: 0.035, y: 0.003, len: 0.124, width: 0.035, ry: -0.49, mat: this.wingCovertMat },
      { zFrac: 0.66, x: 0.038, y: 0.001, len: 0.134, width: 0.033, ry: -0.56, mat: this.wingTipMat },
      { zFrac: 0.82, x: 0.039, y: -0.001, len: 0.130, width: 0.030, ry: -0.62, mat: this.wingTipMat },
    ];
    for (const spec of secondarySpecs) {
      const sec = this.addPart(armAlign, makeFeatherGeo(spec.len, spec.width), spec.mat);
      sec.position.set(spec.x, spec.y, -armLen * spec.zFrac);
      sec.rotation.set(0, spec.ry, -0.22);
    }

    // 2. Seamless carpal wrist joint & curved grip cradle hugging the weapon
    const wristJointGeo = new THREE.SphereGeometry(0.046, 7, 5);
    wristJointGeo.scale(1.05, 0.78, 1.32);
    const wristJoint = this.addPart(this.wingWristGroup, wristJointGeo, this.wingCovertMat);
    wristJoint.position.set(0.032, -0.044, 0.042);

    const cradlePadGeo = new THREE.CylinderGeometry(0.030, 0.036, 0.105, 6);
    cradlePadGeo.rotateX(Math.PI * 0.5);
    cradlePadGeo.scale(1.15, 0.50, 1.0);
    const cradlePad = this.addPart(this.wingWristGroup, cradlePadGeo, this.wingCovertMat);
    cradlePad.position.set(0.020, -0.062, 0.016);
    cradlePad.rotation.set(POPGUN_ROT_X, POPGUN_ROT_Y, -0.14);

    const outerGripGeo = new THREE.SphereGeometry(0.034, 6, 5);
    outerGripGeo.scale(0.54, 0.82, 1.48);
    const outerGrip = this.addPart(this.wingWristGroup, outerGripGeo, this.wingCovertMat);
    outerGrip.position.set(0.058, -0.026, 0.026);
    outerGrip.rotation.set(POPGUN_ROT_X, POPGUN_ROT_Y, 0.18);

    const alula = this.addPart(this.wingWristGroup, makeFeatherGeo(0.056, 0.022), this.wingTipMat);
    alula.position.set(0.048, 0.004, 0.046);
    alula.rotation.set(0.14, 2.55, -0.35);

    // 2b. Articulated Talon Fingers (3 curved forward digits + opposable thumb talon)
    const talonSocket = new THREE.Group();
    talonSocket.position.set(0, -0.008, -0.015);
    talonSocket.rotation.set(POPGUN_ROT_X, POPGUN_ROT_Y, POPGUN_ROT_Z);
    this.talonGripGroup.add(talonSocket);

    const upAxis = new THREE.Vector3(0, 1, 0);
    const placeTalonSegment = (
      pA: THREE.Vector3,
      pB: THREE.Vector3,
      rTop: number,
      rBot: number,
      mat: THREE.Material,
      isClaw: boolean = false
    ): void => {
      const dir = pB.clone().sub(pA);
      const len = dir.length();
      if (len < 0.001) return;
      const geo = isClaw
        ? new THREE.ConeGeometry(rBot, len, 5)
        : new THREE.CylinderGeometry(rTop, rBot, len, 6);
      const mesh = this.addPart(talonSocket, geo, mat);
      mesh.position.copy(pA).addScaledVector(dir, 0.5);
      mesh.quaternion.setFromUnitVectors(upAxis, dir.normalize());
    };

    const addTalonDigit = (pts: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3]): void => {
      const [p0, p1, p2, p3] = pts;
      placeTalonSegment(p0, p1, 0.0082, 0.0102, this.wingTalonMat);
      const knuckleA = this.addPart(
        talonSocket,
        new THREE.SphereGeometry(0.0092, 6, 5),
        this.wingTalonMat
      );
      knuckleA.position.copy(p1);

      placeTalonSegment(p1, p2, 0.0066, 0.0082, this.wingTalonMat);
      const knuckleB = this.addPart(
        talonSocket,
        new THREE.SphereGeometry(0.0074, 6, 5),
        this.wingTalonMat
      );
      knuckleB.position.copy(p2);

      // Dark hooked claw tapering onto the weapon flank
      placeTalonSegment(p2, p3, 0.0015, 0.0068, this.wingClawMat, true);
    };

    // 3 curved forward talon digits wrapping from bottom-right cradle up the visible left flank
    addTalonDigit([
      new THREE.Vector3(0.040, -0.068, 0.042),
      new THREE.Vector3(-0.032, -0.077, 0.036),
      new THREE.Vector3(-0.078, -0.028, 0.028),
      new THREE.Vector3(-0.071, 0.014, 0.018),
    ]);
    addTalonDigit([
      new THREE.Vector3(0.042, -0.069, 0.004),
      new THREE.Vector3(-0.034, -0.079, -0.004),
      new THREE.Vector3(-0.080, -0.025, -0.014),
      new THREE.Vector3(-0.073, 0.018, -0.024),
    ]);
    addTalonDigit([
      new THREE.Vector3(0.040, -0.068, -0.034),
      new THREE.Vector3(-0.030, -0.077, -0.044),
      new THREE.Vector3(-0.077, -0.021, -0.056),
      new THREE.Vector3(-0.069, 0.020, -0.066),
    ]);

    // Opposable thumb talon (hallux) bracing the right/upper-right flank
    addTalonDigit([
      new THREE.Vector3(0.048, -0.058, 0.032),
      new THREE.Vector3(0.079, -0.015, 0.016),
      new THREE.Vector3(0.074, 0.025, 0.002),
      new THREE.Vector3(0.056, 0.044, -0.008),
    ]);

    // 3. Layered faceted primary flight feathers on wingFanGroup (fan out on glide/brake/parry)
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
    slot?: ViewmodelWeaponSlot,
    force: boolean = false
  ): void {
    const prevBottleSlot = this.activeBottleSlot;
    const effectiveSlot: ViewmodelWeaponSlot =
      slot && slot !== 'shiv' ? slot : this.activeBottleSlot;
    const slotChanged = effectiveSlot !== prevBottleSlot;
    this.activeBottleSlot = effectiveSlot;

    if (slotChanged) {
      this.rebuildPopgunSkin();
    }

    if (
      !force &&
      !slotChanged &&
      finish === this.lastFinish &&
      effectiveSlot === this.lastBottleSlot &&
      this.activePopgunVariant === this.lastPopgunVariant
    ) {
      return;
    }
    this.lastFinish = finish;
    this.lastBottleSlot = effectiveSlot;
    this.lastPopgunVariant = this.activePopgunVariant;

    const wantFlatGlass = effectiveSlot === 'glacier' || effectiveSlot === 'prism';
    if (this.glassMat.flatShading !== wantFlatGlass) {
      this.glassMat.flatShading = wantFlatGlass;
      this.glassMat.needsUpdate = true;
    }

    if (effectiveSlot === 'scatter') {
      this.baseGlassEmissive = 0x451208;
      this.glassMat.color.setHex(0x9a2c14);
      this.glassMat.emissive.setHex(0x451208);
      this.stripeMat.color.setHex(0xf59e0b);
      this.foilMat.color.setHex(0xd99b26);
      this.foilMat.emissive.setHex(0x5c3a06);
      this.crestGlowMat.color.setHex(0xfef3c7);
      this.crestGlowMat.emissive.setHex(0xf59e0b);
      return;
    }

    if (effectiveSlot === 'seltzer') {
      this.baseGlassEmissive = 0x0c4a6e;
      this.glassMat.color.setHex(0x0284c7);
      this.glassMat.emissive.setHex(0x0c4a6e);
      this.stripeMat.color.setHex(0xe2e8f0);
      this.foilMat.color.setHex(0xf1f5f9);
      this.foilMat.emissive.setHex(0x334155);
      this.crestGlowMat.color.setHex(0x7dd3fc);
      this.crestGlowMat.emissive.setHex(0x38bdf8);
      return;
    }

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

    if (effectiveSlot === 'archangel') {
      this.baseGlassEmissive = 0xf59e0b;
      this.glassMat.color.setHex(0xf7f3ea);
      this.glassMat.emissive.setHex(0xf59e0b);
      this.stripeMat.color.setHex(0xfbbf24);
      this.foilMat.color.setHex(0xfbbf24);
      this.foilMat.emissive.setHex(0x92400e);
      this.crestGlowMat.color.setHex(0xfffbeb);
      this.crestGlowMat.emissive.setHex(0xfde047);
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
    state: Omit<WeaponViewmodelState, 'weaponSlot'> & {
      weaponSlot?: ViewmodelWeaponSlot;
      plumage?: PlumageId;
      wardrobeLoadout?: WardrobeLoadout & {
        plumage?: PlumageId;
        headwear?: HeadwearId;
      };
    }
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

    const requestedPlumage = state.plumage ?? state.wardrobeLoadout?.plumage;
    if (requestedPlumage && requestedPlumage !== this.activePlumage) {
      this.setPlumage(requestedPlumage);
    }

    const nextWeaponSlot: ViewmodelWeaponSlot =
      state.weaponSlot ?? this.activeBottleSlot;
    if (this.lastSeenWeaponSlot === null) {
      this.lastSeenWeaponSlot = nextWeaponSlot;
    } else if (nextWeaponSlot !== this.lastSeenWeaponSlot) {
      this.lastSeenWeaponSlot = nextWeaponSlot;
      this.equipPop = 1.0;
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

    // 3. Fire kick, reload pop, equip pop, parry slap & muzzle flash timers
    this.fireKick *= Math.exp(-16 * step);
    if (this.fireKick < 0.001) this.fireKick = 0;

    this.reloadPop *= Math.exp(-14 * step);
    if (this.reloadPop < 0.001) this.reloadPop = 0;

    this.equipPop *= Math.exp(-13 * step);
    if (this.equipPop < 0.001) this.equipPop = 0;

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
      const hue = (this.bubbleClock * 0.22) % 1.0;
      this.rainbowColorScratch.setHSL(hue, 0.85, 0.56);
      this.glowColorScratch
        .copy(this.prismVioletColor)
        .lerp(this.rainbowColorScratch, 0.82);
    }
    if (fizzGlowLevel > 0.01) {
      this.glowColorScratch.lerp(
        this.goldGlowColor,
        Math.min(0.72, fizzGlowLevel * 0.72)
      );
    }
    const baseEmissiveBoost =
      this.activeBottleSlot === 'prism'
        ? 0.72
        : this.activeBottleSlot === 'glacier'
          ? 0.58
          : this.activeBottleSlot === 'archangel'
            ? 0.52
            : 0.35;
    this.glassMat.emissive.copy(this.glowColorScratch);
    this.glassMat.emissiveIntensity = baseEmissiveBoost + fizzGlowLevel * 0.95;
    this.foilMat.emissiveIntensity = 0.18 + fizzGlowLevel * 0.75;
    this.crestGlowMat.emissiveIntensity = 0.2 + fizzGlowLevel * 1.1;

    // Bespoke animated weapon sub-parts (glacier specks, prism shards, archangel halo)
    if (this.glacierFrostSpecks.length > 0) {
      for (let i = 0; i < this.glacierFrostSpecks.length; i++) {
        const spec = this.glacierFrostSpecks[i];
        const angle = this.bubbleClock * spec.speed + spec.phase;
        spec.mesh.position.set(
          Math.cos(angle) * spec.radius,
          spec.yBias + Math.sin(angle * 1.3) * spec.radius * 0.75,
          spec.z + Math.sin(this.bubbleClock * 1.8 + spec.phase) * 0.014
        );
        spec.mesh.rotation.x += step * 2.2;
        spec.mesh.rotation.y += step * 3.1;
      }
    }

    if (this.prismFloatingShards.length > 0) {
      const hue = (this.bubbleClock * 0.28) % 1.0;
      if (this.prismShardMat) {
        this.prismShardMat.emissive.setHSL(hue, 0.92, 0.55);
        this.prismShardMat.color.setHSL((hue + 0.16) % 1.0, 0.78, 0.72);
      }
      for (let i = 0; i < this.prismFloatingShards.length; i++) {
        const s = this.prismFloatingShards[i];
        s.mesh.position.set(
          s.basePos.x + Math.sin(this.bubbleClock * s.speed + s.phase) * 0.006,
          s.basePos.y + Math.cos(this.bubbleClock * s.speed * 1.2 + s.phase) * 0.009,
          s.basePos.z + Math.sin(this.bubbleClock * 1.4 + s.phase) * 0.005
        );
        s.mesh.rotation.y += step * (1.8 + i * 0.25);
        s.mesh.rotation.z += step * 0.9;
      }
    }

    if (this.archangelHaloPivot) {
      this.archangelHaloPivot.rotation.z += step * (2.2 + fizzGlowLevel * 3.5);
      this.archangelHaloPivot.rotation.x = Math.sin(this.bubbleClock * 1.7) * 0.14;
      this.archangelHaloPivot.rotation.y = Math.cos(this.bubbleClock * 1.3) * 0.12;
      for (let i = 0; i < this.archangelHaloShards.length; i++) {
        const hs = this.archangelHaloShards[i];
        const radialPulse = 1 + Math.sin(this.bubbleClock * 3.2 + hs.phase) * 0.08;
        hs.mesh.position.set(
          hs.basePos.x * radialPulse,
          hs.basePos.y * radialPulse,
          Math.sin(this.bubbleClock * 2.8 + hs.phase) * 0.006
        );
        hs.mesh.rotation.x += step * 2.6;
        hs.mesh.rotation.y += step * 1.9;
      }
      if (this.archangelSunCoreMat) {
        const sunPulse = 0.88 + 0.12 * Math.sin(this.bubbleClock * 4.5);
        this.archangelSunCoreMat.color.setRGB(1.0, 0.96 * sunPulse, 0.85 * sunPulse);
      }
    }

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
    } else if (this.activeBottleSlot === 'archangel') {
      this.fizzGaugeMat.color.setHex(0xfde047);
    } else if (this.activeBottleSlot === 'scatter') {
      this.fizzGaugeMat.color.setHex(0xfbbf24);
    } else if (this.activeBottleSlot === 'seltzer') {
      this.fizzGaugeMat.color.setHex(0x38bdf8);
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
    const equipArc = this.equipPop > 0 ? Math.sin(this.equipPop * Math.PI) : 0;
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
      wingSpreadBlend * 0.042 +
      equipArc * 0.028;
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
      flutter * 0.018 -
      equipArc * 0.088;
    const pivotZ =
      WING_PIVOT_REST_Z +
      this.fireKick * 0.048 +
      this.chargeBlend * 0.036 +
      this.rushBlend * 0.030 -
      thrust * 0.165 -
      parryArc * 0.125 +
      equipArc * 0.055;

    this.wingPivotGroup.position.set(pivotX, pivotY, pivotZ);
    this.wingPivotGroup.rotation.set(
      this.fireKick * 0.06 -
        thrust * 0.06 +
        flutter * 0.08 -
        parryArc * 0.08 -
        equipArc * 0.24,
      parryArc * 0.52 - wingSpreadBlend * 0.08,
      parryArc * 0.34 - wingSpreadBlend * 0.10 + flutter * 0.06 + equipArc * 0.18
    );

    // Wrist joint stays physically anchored at the end of the forearm while driving
    // recoil pitch, charge brace, reload cork-seating roll, equip pop, shiv twist, and parry whip
    this.wingWristGroup.position.set(
      WRIST_BASE_X + vibX - reloadArc * 0.018,
      WRIST_BASE_Y + vibY + this.fireKick * 0.006 - reloadArc * 0.014 - equipArc * 0.016,
      WRIST_BASE_Z + this.fireKick * 0.022 - thrust * 0.095
    );

    const wristTwist =
      Math.sin(this.shivTwirlAngle) * 0.22 * this.rushBlend +
      reloadArc * 0.36 +
      reloadTwist * 0.14 +
      thrust * 0.26 +
      parryArc * 0.36 -
      this.chargeBlend * 0.05 +
      equipArc * 0.26;

    this.wingWristGroup.rotation.set(
      this.fireKick * 0.24 +
        reloadArc * 0.16 -
        thrust * 0.26 -
        parryArc * 0.22 +
        flutter * 0.05 -
        equipArc * 0.28,
      -this.chargeBlend * 0.08 +
        reloadArc * 0.22 +
        thrust * 0.14 +
        parryArc * 0.44,
      wristTwist
    );

    // Smoothly tighten talon grip around the slimmer shiv handle vs wide bottle body
    const talonScale = 1.0 - this.rushBlend * 0.42;
    this.talonGripGroup.position.set(
      this.rushBlend * 0.012,
      this.rushBlend * -0.016,
      this.rushBlend * 0.036
    );
    this.talonGripGroup.scale.set(talonScale, talonScale, 1.0 - this.rushBlend * 0.16);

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
    const featherRuffle =
      this.fireKick * 0.09 + reloadArc * 0.06 + equipArc * 0.08;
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
    this.resetPopgunSkinAnimations();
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
  applyWardrobeLoadout(
    loadout: WardrobeLoadout & { plumage?: PlumageId; headwear?: HeadwearId },
    finish?: WardrobeFinish
  ): void;
  setPlumage(plumage: PlumageId): void;
  setHeadwear(headwear: HeadwearId): void;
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
  finish: WardrobeFinish = 'rosso',
  plumage?: PlumageId,
  headwear?: HeadwearId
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
  const loadoutWithExtras = loadout as WardrobeLoadout & {
    plumage?: PlumageId;
    headwear?: HeadwearId;
  };
  let currentPlumage: PlumageId =
    plumage ?? loadoutWithExtras.plumage ?? 'street_grey';
  let currentHeadwear: HeadwearId =
    headwear ?? loadoutWithExtras.headwear ?? 'none';
  let breadCharmPivot3P: THREE.Group | null = null;
  let haloMesh3P: THREE.Mesh | null = null;
  let brokenHaloPivot3P: THREE.Group | null = null;
  const brokenHaloShards3P: THREE.Mesh[] = [];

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

  const headwearMount = new THREE.Group();
  headGroup.add(headwearMount);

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
        halo.layers.set(currentLayer);
        headGroup.add(halo);
        haloMesh3P = halo;
        break;
      }
      case 'none':
      default:
        break;
    }
  };

  const setPlumage = (nextPlumage: PlumageId): void => {
    if (disposed) return;
    const resolved: PlumageId = PLUMAGE_PALETTES[nextPlumage]
      ? nextPlumage
      : 'street_grey';
    currentPlumage = resolved;
    const pal = PLUMAGE_PALETTES[resolved];

    bodyMat.color.setHex(pal.body);
    breastMat.color.setHex(pal.breast);
    headMat.color.setHex(pal.head);
    wingMat.color.setHex(pal.wingCovert);
    wingTipMat.color.setHex(pal.wingTip);
    wingBarLightMat.color.setHex(pal.wingBar);
    tailMat.color.setHex(pal.tail);
    neckEmeraldMat.color.setHex(pal.iridescentPrimary);
    neckEmeraldMat.emissive.setHex(pal.iridescentPrimaryEmissive);
    neckVioletMat.color.setHex(pal.iridescentSecondary);
    neckVioletMat.emissive.setHex(pal.iridescentSecondaryEmissive);
    footMat.color.setHex(pal.talon);
    beakMat.color.setHex(pal.beak);
    cereMat.color.setHex(pal.cere);
  };

  const setHeadwear = (nextHeadwear: HeadwearId): void => {
    if (disposed) return;
    currentHeadwear = nextHeadwear;
    brokenHaloPivot3P = null;
    brokenHaloShards3P.length = 0;
    clearWorldMount(headwearMount);

    switch (nextHeadwear) {
      case 'beret': {
        const beretMat = new THREE.MeshLambertMaterial({
          color: 0x881337,
          emissive: 0x2b0712,
          emissiveIntensity: 0.18,
          flatShading: true,
        });
        const bandMat = new THREE.MeshLambertMaterial({
          color: 0x1c1917,
          flatShading: true,
        });
        const stemMat = new THREE.MeshLambertMaterial({
          color: 0x4c0519,
          flatShading: true,
        });

        const beretPivot = new THREE.Group();
        beretPivot.position.set(0.024, 0.176, -0.012);
        beretPivot.rotation.set(-0.08, 0.0, -0.24);
        headwearMount.add(beretPivot);

        const bandGeo = new THREE.CylinderGeometry(0.168, 0.172, 0.032, 12);
        trackMountPart(headwearMount, bandGeo, bandMat, beretPivot);

        const crownGeo = new THREE.CylinderGeometry(0.215, 0.176, 0.072, 12);
        const crown = trackMountPart(headwearMount, crownGeo, beretMat, beretPivot);
        crown.position.set(0.012, 0.044, -0.008);

        const domeGeo = new THREE.SphereGeometry(0.205, 10, 6);
        domeGeo.scale(1.06, 0.24, 1.06);
        const dome = trackMountPart(headwearMount, domeGeo, beretMat, beretPivot);
        dome.position.set(0.012, 0.076, -0.008);

        const stemGeo = new THREE.CylinderGeometry(0.012, 0.018, 0.046, 6);
        const stem = trackMountPart(headwearMount, stemGeo, stemMat, beretPivot);
        stem.position.set(0.016, 0.122, -0.012);
        stem.rotation.z = -0.18;
        break;
      }
      case 'crown': {
        const goldMat = new THREE.MeshLambertMaterial({
          color: 0xfbbf24,
          emissive: 0x78350f,
          emissiveIntensity: 0.28,
          flatShading: true,
        });
        const rimMat = new THREE.MeshLambertMaterial({
          color: 0xd97706,
          emissive: 0x451a03,
          emissiveIntensity: 0.2,
          flatShading: true,
        });
        const rubyMat = new THREE.MeshLambertMaterial({
          color: 0xe11d48,
          emissive: 0x881337,
          emissiveIntensity: 0.45,
          flatShading: true,
        });
        const emeraldMat = new THREE.MeshLambertMaterial({
          color: 0x10b981,
          emissive: 0x064e3b,
          emissiveIntensity: 0.45,
          flatShading: true,
        });
        const sapphireMat = new THREE.MeshLambertMaterial({
          color: 0x3b82f6,
          emissive: 0x1e3a8a,
          emissiveIntensity: 0.45,
          flatShading: true,
        });

        const crownPivot = new THREE.Group();
        crownPivot.position.set(0, 0.188, 0.012);
        crownPivot.rotation.set(-0.06, 0, 0.04);
        headwearMount.add(crownPivot);

        const bandGeo = new THREE.CylinderGeometry(0.144, 0.128, 0.074, 8);
        trackMountPart(headwearMount, bandGeo, goldMat, crownPivot);

        const lowerRimGeo = new THREE.TorusGeometry(0.130, 0.012, 5, 8);
        lowerRimGeo.rotateX(Math.PI * 0.5);
        const lowerRim = trackMountPart(headwearMount, lowerRimGeo, rimMat, crownPivot);
        lowerRim.position.y = -0.032;

        const spikeGeo = new THREE.ConeGeometry(0.030, 0.082, 4);
        const gemGeo = new THREE.OctahedronGeometry(0.018, 0);
        const gemMats = [rubyMat, emeraldMat, sapphireMat];

        for (let i = 0; i < 6; i++) {
          const theta = (i * Math.PI * 2) / 6;
          const spike = trackMountPart(headwearMount, spikeGeo, goldMat, crownPivot);
          spike.position.set(Math.sin(theta) * 0.124, 0.068, Math.cos(theta) * 0.124);
          spike.rotation.y = theta;
          spike.rotation.x = 0.12;

          const gem = trackMountPart(
            headwearMount,
            gemGeo,
            gemMats[i % gemMats.length],
            crownPivot
          );
          gem.position.set(Math.sin(theta) * 0.142, 0.002, Math.cos(theta) * 0.142);
        }
        break;
      }
      case 'broken_halo': {
        const haloGoldMat = new THREE.MeshLambertMaterial({
          color: 0xffd32a,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.78,
          flatShading: true,
        });
        const haloGlowMat = new THREE.MeshBasicMaterial({
          color: 0xfef08a,
          transparent: true,
          opacity: 0.24,
          toneMapped: false,
        });

        const pivot = new THREE.Group();
        pivot.position.set(0, 0.36, 0.01);
        pivot.rotation.set(0.12, 0, -0.16);
        headwearMount.add(pivot);
        brokenHaloPivot3P = pivot;

        const ringPlane = new THREE.Group();
        ringPlane.rotation.x = Math.PI * 0.5;
        pivot.add(ringPlane);

        const arcGeo = new THREE.TorusGeometry(0.21, 0.024, 6, 14, Math.PI * 0.76);
        const arcA = trackMountPart(headwearMount, arcGeo, haloGoldMat, ringPlane);
        arcA.rotation.z = 0.24;

        const arcB = trackMountPart(headwearMount, arcGeo, haloGoldMat, ringPlane);
        arcB.rotation.z = Math.PI + 0.24;

        const glowGeo = new THREE.TorusGeometry(0.21, 0.042, 6, 18);
        trackMountPart(headwearMount, glowGeo, haloGlowMat, ringPlane);

        const shardGeo = new THREE.OctahedronGeometry(0.026, 0);
        const shardPositions = [
          new THREE.Vector3(0.215, 0.018, 0.015),
          new THREE.Vector3(-0.215, -0.014, -0.015),
        ];
        for (let i = 0; i < shardPositions.length; i++) {
          const shard = trackMountPart(headwearMount, shardGeo, haloGoldMat, pivot);
          shard.position.copy(shardPositions[i]);
          shard.rotation.set(0.4 + i, 0.7 * i, 0.3);
          brokenHaloShards3P.push(shard);
        }
        break;
      }
      case 'none':
      default:
        break;
    }
  };

  const applyWardrobeLoadout = (
    nextLoadout: WardrobeLoadout & { plumage?: PlumageId; headwear?: HeadwearId },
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

    currentLoadout = {
      popgun: nextLoadout.popgun,
      shiv: nextLoadout.shiv,
      wingBling: nextLoadout.wingBling,
    };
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
    if (nextLoadout.plumage && (force || nextLoadout.plumage !== currentPlumage)) {
      setPlumage(nextLoadout.plumage);
    }
    if (nextLoadout.headwear && (force || nextLoadout.headwear !== currentHeadwear)) {
      setHeadwear(nextLoadout.headwear);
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

    if (brokenHaloPivot3P) {
      brokenHaloPivot3P.position.y = 0.36 + Math.sin(t * 3.1) * 0.032;
      brokenHaloPivot3P.rotation.set(
        0.12 + Math.sin(t * 1.9) * 0.05,
        t * 1.15,
        -0.16 + Math.cos(t * 2.2) * 0.06
      );
      for (let i = 0; i < brokenHaloShards3P.length; i++) {
        const shard = brokenHaloShards3P[i];
        shard.position.y = Math.sin(t * 4.2 + i * Math.PI) * 0.022;
        shard.rotation.x = t * 1.8 + i;
        shard.rotation.y = t * 2.1 + i * 0.7;
      }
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
    brokenHaloPivot3P = null;
    brokenHaloShards3P.length = 0;

    if (haloMesh3P) {
      haloMesh3P.removeFromParent();
      haloMesh3P.geometry.dispose();
      (haloMesh3P.material as THREE.Material).dispose();
      haloMesh3P = null;
    }

    clearWorldMount(rightPopgunMount);
    clearWorldMount(leftShivMount);
    clearWorldMount(wingBlingMount);
    clearWorldMount(headwearMount);

    ownedGeometries.forEach((g) => g.dispose());
    ownedMaterials.forEach((m) => m.dispose());
    ownedGeometries.clear();
    ownedMaterials.clear();
    mountGeometries.clear();
    mountMaterials.clear();
  };

  // Build initial equipped wardrobe, plumage, headwear & default idle pose
  applyWardrobeLoadout(loadout, finish, true);
  setPlumage(currentPlumage);
  setHeadwear(currentHeadwear);
  setPose('idle', 0);

  return {
    group,
    applyWardrobeLoadout: (
      nextLoadout: WardrobeLoadout & { plumage?: PlumageId; headwear?: HeadwearId },
      nextFinish?: WardrobeFinish
    ) => applyWardrobeLoadout(nextLoadout, nextFinish, false),
    setPlumage,
    setHeadwear,
    setAnimeEyes,
    setPose,
    setLayer,
    dispose,
  };
}
