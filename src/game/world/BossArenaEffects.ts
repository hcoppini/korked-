import * as THREE from 'three';
import { GameConfig } from '../config/GameConfig.js';

export type BossArenaMode =
  | 'none'
  | 'ice_freeze'
  | 'nicobar_prism'
  | 'archangel_divine';

export interface IBossArenaEffects {
  setMode(mode: BossArenaMode, scene: THREE.Scene): void;
  update(
    dt: number,
    playerPos: THREE.Vector3
  ): { groundFrictionMult: number; hazardDamage: number };
  dispose(): void;
}

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

const PRISM_CYCLE_COLORS = [
  0x00f5ff, // cyan
  0xff2ad4, // magenta
  0xffd147, // gold
  0x26f78a, // emerald
] as const;

interface SavedLightState {
  light: THREE.Light;
  color: THREE.Color;
  groundColor?: THREE.Color;
  intensity: number;
}

interface SavedSceneState {
  fogRef: THREE.Scene['fog'];
  fogColor: THREE.Color | null;
  fogNear: number;
  fogFar: number;
  fogDensity: number;
  backgroundRef: THREE.Scene['background'];
  backgroundColor: THREE.Color | null;
  lights: SavedLightState[];
}

interface IcePillarAnim {
  group: THREE.Group;
  targetY: number;
  startY: number;
  delay: number;
  duration: number;
}

interface IcicleHazard {
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  discMesh: THREE.Mesh;
  icicleMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  discMat: THREE.MeshBasicMaterial;
  icicleMat: THREE.MeshStandardMaterial;
  x: number;
  ringY: number;
  z: number;
  age: number;
  impacted: boolean;
  fadeAge: number;
}

interface PrismPylonAnim {
  group: THREE.Group;
  crystalMat: THREE.MeshStandardMaterial;
  beamMat: THREE.MeshBasicMaterial;
  baseY: number;
  bobAmp: number;
  bobSpeed: number;
  rotSpeed: number;
  phase: number;
}

interface DivineBeamHazard {
  group: THREE.Group;
  outerRingMesh: THREE.Mesh;
  runeRingMesh: THREE.Mesh;
  outerPillarMesh: THREE.Mesh;
  innerPillarMesh: THREE.Mesh;
  outerRingMat: THREE.MeshBasicMaterial;
  runeRingMat: THREE.MeshBasicMaterial;
  outerPillarMat: THREE.MeshBasicMaterial;
  innerPillarMat: THREE.MeshBasicMaterial;
  x: number;
  ringY: number;
  z: number;
  age: number;
  hasDealtDamage: boolean;
}

const ICE_WARNING_DURATION = 1.0;
const ICE_DROP_DURATION = 0.22;
const ICE_FADE_DURATION = 0.28;
const ICE_HAZARD_INTERVAL = 2.4;
const ICE_HAZARD_RADIUS = 2.4;

const DIVINE_WARNING_DURATION = 1.1;
const DIVINE_ACTIVE_DURATION = 0.6;
const DIVINE_HAZARD_INTERVAL = 2.2;
const DIVINE_HAZARD_RADIUS = 2.5;

export class BossArenaEffects implements IBossArenaEffects {
  private currentMode: BossArenaMode = 'none';
  private scene: THREE.Scene | null = null;
  private savedState: SavedSceneState | null = null;
  private rootGroup: THREE.Group | null = null;

  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials = new Set<THREE.Material>();

  private elapsed = 0;
  private hazardCooldown = 0;

  private readonly icePillars: IcePillarAnim[] = [];
  private readonly icicleHazards: IcicleHazard[] = [];
  private icicleRingGeo: THREE.BufferGeometry | null = null;
  private icicleDiscGeo: THREE.BufferGeometry | null = null;
  private icicleConeGeo: THREE.BufferGeometry | null = null;

  private readonly prismPylons: PrismPylonAnim[] = [];
  private readonly _colorA = new THREE.Color();
  private readonly _colorB = new THREE.Color();

  private readonly divineBeams: DivineBeamHazard[] = [];
  private divineOuterRingGeo: THREE.BufferGeometry | null = null;
  private divineRuneGeo: THREE.BufferGeometry | null = null;
  private divineOuterPillarGeo: THREE.BufferGeometry | null = null;
  private divineInnerPillarGeo: THREE.BufferGeometry | null = null;

  private getRendererBridge(
    scene: THREE.Scene
  ): { setBossAtmosphere(mode: BossArenaMode): void } | null {
    const bridge = (
      scene.userData as {
        __corkedRendererBridge?: {
          setBossAtmosphere?: (mode: BossArenaMode) => void;
        };
      }
    )?.__corkedRendererBridge;
    if (bridge && typeof bridge.setBossAtmosphere === 'function') {
      return { setBossAtmosphere: bridge.setBossAtmosphere };
    }
    return null;
  }

  public setMode(mode: BossArenaMode, scene: THREE.Scene): void {
    if (mode === this.currentMode && this.scene === scene) {
      return;
    }

    if (this.scene && this.scene !== scene) {
      const prevBridge = this.getRendererBridge(this.scene);
      this.clearEffects();
      if (prevBridge) {
        prevBridge.setBossAtmosphere('none');
      } else {
        this.restoreSceneState(this.scene);
      }
      this.savedState = null;
    } else if (this.currentMode !== 'none') {
      const curBridge = this.getRendererBridge(scene);
      this.clearEffects();
      if (curBridge) {
        if (mode === 'none') {
          curBridge.setBossAtmosphere('none');
        }
      } else {
        this.restoreSceneState(scene);
      }
    }

    this.scene = scene;
    this.currentMode = mode;
    this.elapsed = 0;

    if (mode === 'none') {
      this.savedState = null;
      return;
    }

    const bridge = this.getRendererBridge(scene);
    if (bridge) {
      this.savedState = null;
      bridge.setBossAtmosphere(mode);
    } else if (!this.savedState) {
      this.savedState = this.captureSceneState(scene);
    }

    const group = new THREE.Group();
    group.name = `boss_arena_fx_${mode}`;
    this.rootGroup = group;
    scene.add(group);

    if (mode === 'ice_freeze') {
      this.setupIceFreeze(scene, group);
    } else if (mode === 'nicobar_prism') {
      this.setupNicobarPrism(scene, group);
    } else if (mode === 'archangel_divine') {
      this.setupArchangelDivine(scene, group);
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3
  ): { groundFrictionMult: number; hazardDamage: number } {
    if (
      this.currentMode === 'none' ||
      !this.scene ||
      !this.rootGroup ||
      !Number.isFinite(dt) ||
      dt <= 0
    ) {
      return { groundFrictionMult: 1.0, hazardDamage: 0 };
    }

    const step = Math.min(dt, 0.05);
    this.elapsed += step;

    if (this.currentMode === 'ice_freeze') {
      const hazardDamage = this.updateIceFreeze(step, playerPos);
      return { groundFrictionMult: 0.35, hazardDamage };
    }

    if (this.currentMode === 'nicobar_prism') {
      this.updateNicobarPrism(step);
      return { groundFrictionMult: 1.0, hazardDamage: 0 };
    }

    if (this.currentMode === 'archangel_divine') {
      const hazardDamage = this.updateArchangelDivine(step, playerPos);
      return { groundFrictionMult: 1.0, hazardDamage };
    }

    return { groundFrictionMult: 1.0, hazardDamage: 0 };
  }

  public dispose(): void {
    const activeScene = this.scene;
    this.clearEffects();
    if (activeScene) {
      const bridge = this.getRendererBridge(activeScene);
      if (bridge) {
        bridge.setBossAtmosphere('none');
      } else {
        this.restoreSceneState(activeScene);
      }
    }
    this.savedState = null;
    this.scene = null;
    this.currentMode = 'none';
  }

  private captureSceneState(scene: THREE.Scene): SavedSceneState {
    let fogColor: THREE.Color | null = null;
    let fogNear = 1;
    let fogFar = 1000;
    let fogDensity = 0.0025;

    if (scene.fog instanceof THREE.Fog) {
      fogColor = scene.fog.color.clone();
      fogNear = scene.fog.near;
      fogFar = scene.fog.far;
    } else if (scene.fog instanceof THREE.FogExp2) {
      fogColor = scene.fog.color.clone();
      fogDensity = scene.fog.density;
    }

    const backgroundColor =
      scene.background instanceof THREE.Color ? scene.background.clone() : null;

    const lights: SavedLightState[] = [];
    scene.traverse((obj) => {
      if (this.rootGroup && (obj === this.rootGroup || this.isDescendantOf(obj, this.rootGroup))) {
        return;
      }
      if (obj instanceof THREE.HemisphereLight) {
        lights.push({
          light: obj,
          color: obj.color.clone(),
          groundColor: obj.groundColor.clone(),
          intensity: obj.intensity,
        });
      } else if (
        obj instanceof THREE.AmbientLight ||
        obj instanceof THREE.DirectionalLight
      ) {
        lights.push({
          light: obj,
          color: obj.color.clone(),
          intensity: obj.intensity,
        });
      }
    });

    return {
      fogRef: scene.fog,
      fogColor,
      fogNear,
      fogFar,
      fogDensity,
      backgroundRef: scene.background,
      backgroundColor,
      lights,
    };
  }

  private restoreSceneState(scene: THREE.Scene): void {
    const saved = this.savedState;
    if (!saved) return;

    if (saved.fogRef === null) {
      scene.fog = null;
    } else if (saved.fogRef instanceof THREE.Fog && saved.fogColor) {
      saved.fogRef.color.copy(saved.fogColor);
      saved.fogRef.near = saved.fogNear;
      saved.fogRef.far = saved.fogFar;
      scene.fog = saved.fogRef;
    } else if (saved.fogRef instanceof THREE.FogExp2 && saved.fogColor) {
      saved.fogRef.color.copy(saved.fogColor);
      saved.fogRef.density = saved.fogDensity;
      scene.fog = saved.fogRef;
    } else {
      scene.fog = saved.fogRef;
    }

    if (saved.backgroundRef instanceof THREE.Color && saved.backgroundColor) {
      saved.backgroundRef.copy(saved.backgroundColor);
      scene.background = saved.backgroundRef;
    } else {
      scene.background = saved.backgroundRef;
    }

    for (let i = 0; i < saved.lights.length; i++) {
      const entry = saved.lights[i];
      entry.light.color.copy(entry.color);
      entry.light.intensity = entry.intensity;
      if (entry.light instanceof THREE.HemisphereLight && entry.groundColor) {
        entry.light.groundColor.copy(entry.groundColor);
      }
    }
  }

  private isDescendantOf(obj: THREE.Object3D, ancestor: THREE.Object3D): boolean {
    let cur = obj.parent;
    while (cur) {
      if (cur === ancestor) return true;
      cur = cur.parent;
    }
    return false;
  }

  private applyAtmosphere(
    scene: THREE.Scene,
    bgHex: number,
    fogHex: number,
    fogDensity: number,
    hemiSkyHex: number,
    hemiGroundHex: number,
    ambientTintHex: number,
    dirTintHex?: number,
    dirIntensityMult?: number
  ): void {
    if (this.getRendererBridge(scene)) {
      return;
    }
    scene.background = new THREE.Color(bgHex);

    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.setHex(fogHex);
      scene.fog.density = Math.max(scene.fog.density, fogDensity);
    } else if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.setHex(fogHex);
    } else {
      scene.fog = new THREE.FogExp2(fogHex, fogDensity);
    }

    if (this.savedState) {
      for (let i = 0; i < this.savedState.lights.length; i++) {
        const entry = this.savedState.lights[i];
        if (entry.light instanceof THREE.HemisphereLight) {
          entry.light.color.setHex(hemiSkyHex);
          entry.light.groundColor.setHex(hemiGroundHex);
        } else if (entry.light instanceof THREE.AmbientLight) {
          entry.light.color.setHex(ambientTintHex);
        } else if (
          entry.light instanceof THREE.DirectionalLight &&
          dirTintHex !== undefined
        ) {
          entry.light.color.setHex(dirTintHex);
          if (dirIntensityMult !== undefined) {
            entry.light.intensity = entry.intensity * dirIntensityMult;
          }
        }
      }
    }
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.ownedGeometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.ownedMaterials.add(mat);
    return mat;
  }

  private setupIceFreeze(scene: THREE.Scene, group: THREE.Group): void {
    this.applyAtmosphere(
      scene,
      0x8ad8f8,
      0x5aa8d6,
      0.0085,
      0xb8ecff,
      0x4e8fb8,
      0x5aa8d6,
      0xc7f0ff,
      0.92
    );

    const coolAmbient = new THREE.AmbientLight(0x5aa8d6, 0.55);
    group.add(coolAmbient);

    // Translucent frost-sheet floor overlays
    const frostMat = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0xcff4ff,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.22,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );

    const frostSpecs: Array<[number, number, number]> = [
      [0, 0, 14],
      [-22, -16, 11],
      [22, -18, 11.5],
      [-20, 20, 10.5],
      [24, 18, 12],
      [0, -30, 9.5],
      [0, 30, 9.5],
    ];

    for (let i = 0; i < frostSpecs.length; i++) {
      const [fx, fz, radius] = frostSpecs[i];
      const sheetGeo = this.trackGeo(new THREE.CircleGeometry(radius, 7));
      sheetGeo.rotateX(-Math.PI / 2);
      const sheet = new THREE.Mesh(sheetGeo, frostMat);
      sheet.position.set(fx, 0.03 + (i % 2) * 0.005, fz);
      sheet.rotation.y = i * 0.7;
      sheet.raycast = NOOP_RAYCAST;
      group.add(sheet);
    }

    // 12 rising jagged low-poly ice-crystal pillars around perimeter
    const pillarMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9be7ff,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.3,
        roughness: 0.18,
        metalness: 0.1,
        flatShading: true,
        transparent: true,
        opacity: 0.84,
      })
    );
    const coreMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe0f7ff,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.4,
        roughness: 0.12,
        metalness: 0.15,
        flatShading: true,
        transparent: true,
        opacity: 0.9,
      })
    );

    const pillarCount = 12;
    const perimeterRadius = Math.min(GameConfig.arena.halfSize - 14, 52);

    for (let i = 0; i < pillarCount; i++) {
      const angle = (i / pillarCount) * Math.PI * 2 + (i % 2 === 0 ? 0.1 : -0.08);
      const radius = i % 3 === 0 ? perimeterRadius * 0.68 : perimeterRadius;
      const px = Math.cos(angle) * radius;
      const pz = Math.sin(angle) * radius;
      const height = 7.5 + (i % 4) * 2.4;
      const baseRadius = 1.45 + (i % 3) * 0.4;

      const pillarGroup = new THREE.Group();
      pillarGroup.position.set(px, -height, pz);

      const mainConeGeo = this.trackGeo(
        new THREE.ConeGeometry(baseRadius, height, 5)
      );
      const mainCone = new THREE.Mesh(mainConeGeo, pillarMat);
      mainCone.position.y = height * 0.5;
      mainCone.rotation.y = angle;
      mainCone.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.08;
      mainCone.raycast = NOOP_RAYCAST;
      pillarGroup.add(mainCone);

      const shardGeo = this.trackGeo(
        new THREE.OctahedronGeometry(baseRadius * 0.65, 0)
      );
      const shard = new THREE.Mesh(shardGeo, coreMat);
      shard.scale.set(0.85, 2.2, 0.85);
      shard.position.set(baseRadius * 0.55, height * 0.32, 0);
      shard.rotation.z = -0.32;
      shard.raycast = NOOP_RAYCAST;
      pillarGroup.add(shard);

      group.add(pillarGroup);
      this.icePillars.push({
        group: pillarGroup,
        targetY: 0,
        startY: -height,
        delay: (i % 6) * 0.08,
        duration: 0.65,
      });
    }

    // Shared geometries for telegraphed falling icicles
    this.icicleRingGeo = this.trackGeo(new THREE.RingGeometry(1.9, 2.4, 24));
    this.icicleRingGeo.rotateX(-Math.PI / 2);
    this.icicleDiscGeo = this.trackGeo(new THREE.CircleGeometry(1.9, 24));
    this.icicleDiscGeo.rotateX(-Math.PI / 2);
    this.icicleConeGeo = this.trackGeo(new THREE.ConeGeometry(0.68, 3.6, 5));
    this.icicleConeGeo.rotateX(Math.PI);

    this.hazardCooldown = 1.2;
  }

  private spawnIcicleHazard(playerPos: THREE.Vector3): void {
    if (
      !this.rootGroup ||
      !this.icicleRingGeo ||
      !this.icicleDiscGeo ||
      !this.icicleConeGeo
    ) {
      return;
    }

    const angle = Math.random() * Math.PI * 2;
    const dist = Math.random() * 2.8;
    const bound = GameConfig.arena.halfSize - 6;
    const x = THREE.MathUtils.clamp(
      playerPos.x + Math.cos(angle) * dist,
      -bound,
      bound
    );
    const z = THREE.MathUtils.clamp(
      playerPos.z + Math.sin(angle) * dist,
      -bound,
      bound
    );
    const ringY = Math.max(0.05, playerPos.y - GameConfig.player.cameraHeight + 0.05);

    const hazardGroup = new THREE.Group();

    const ringMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const discMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const icicleMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xa5f3fc,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.55,
        flatShading: true,
        transparent: true,
        opacity: 0.92,
      })
    );

    const ringMesh = new THREE.Mesh(this.icicleRingGeo, ringMat);
    ringMesh.position.set(x, ringY, z);
    ringMesh.raycast = NOOP_RAYCAST;

    const discMesh = new THREE.Mesh(this.icicleDiscGeo, discMat);
    discMesh.position.set(x, ringY + 0.01, z);
    discMesh.raycast = NOOP_RAYCAST;

    const icicleMesh = new THREE.Mesh(this.icicleConeGeo, icicleMat);
    icicleMesh.position.set(x, ringY + 26, z);
    icicleMesh.visible = false;
    icicleMesh.raycast = NOOP_RAYCAST;

    hazardGroup.add(ringMesh, discMesh, icicleMesh);
    this.rootGroup.add(hazardGroup);

    this.icicleHazards.push({
      group: hazardGroup,
      ringMesh,
      discMesh,
      icicleMesh,
      ringMat,
      discMat,
      icicleMat,
      x,
      ringY,
      z,
      age: 0,
      impacted: false,
      fadeAge: 0,
    });
  }

  private removeIcicleHazardAt(index: number): void {
    const h = this.icicleHazards[index];
    if (this.rootGroup) {
      this.rootGroup.remove(h.group);
    }
    h.ringMat.dispose();
    h.discMat.dispose();
    h.icicleMat.dispose();
    this.ownedMaterials.delete(h.ringMat);
    this.ownedMaterials.delete(h.discMat);
    this.ownedMaterials.delete(h.icicleMat);
    this.icicleHazards.splice(index, 1);
  }

  private updateIceFreeze(step: number, playerPos: THREE.Vector3): number {
    for (let i = 0; i < this.icePillars.length; i++) {
      const p = this.icePillars[i];
      const localT = Math.max(0, Math.min(1, (this.elapsed - p.delay) / p.duration));
      const eased = 1 - Math.pow(1 - localT, 3);
      p.group.position.y = p.startY + (p.targetY - p.startY) * eased;
    }

    this.hazardCooldown -= step;
    if (this.hazardCooldown <= 0) {
      this.hazardCooldown = ICE_HAZARD_INTERVAL;
      this.spawnIcicleHazard(playerPos);
    }

    let damage = 0;

    for (let i = this.icicleHazards.length - 1; i >= 0; i--) {
      const h = this.icicleHazards[i];
      h.age += step;

      if (h.age < ICE_WARNING_DURATION) {
        const t = h.age / ICE_WARNING_DURATION;
        const pulse = 0.72 + Math.sin(h.age * 16) * 0.25;
        h.ringMat.opacity = 0.55 + 0.35 * pulse;
        h.discMat.opacity = 0.14 + 0.24 * t;
        const scale = 0.45 + 0.55 * t;
        h.ringMesh.scale.set(scale, 1, scale);
        h.discMesh.scale.set(scale, 1, scale);
      } else if (!h.impacted) {
        h.icicleMesh.visible = true;
        const dropT = Math.min(
          1,
          (h.age - ICE_WARNING_DURATION) / ICE_DROP_DURATION
        );
        const startY = h.ringY + 26;
        const endY = h.ringY + 1.55;
        h.icicleMesh.position.y = startY + (endY - startY) * (dropT * dropT);
        h.ringMesh.scale.set(1, 1, 1);
        h.discMesh.scale.set(1, 1, 1);

        if (dropT >= 1) {
          h.impacted = true;
          h.fadeAge = 0;
          const dx = playerPos.x - h.x;
          const dz = playerPos.z - h.z;
          if (
            dx * dx + dz * dz <= ICE_HAZARD_RADIUS * ICE_HAZARD_RADIUS &&
            playerPos.y <= h.ringY + 3.5
          ) {
            damage += 1;
          }
        }
      } else {
        h.fadeAge += step;
        const fadeT = Math.min(1, h.fadeAge / ICE_FADE_DURATION);
        const remain = 1 - fadeT;
        h.ringMat.opacity = 0.7 * remain;
        h.discMat.opacity = 0.3 * remain;
        h.icicleMat.opacity = 0.92 * remain;
        if (fadeT >= 1) {
          this.removeIcicleHazardAt(i);
        }
      }
    }

    return damage;
  }

  private setupNicobarPrism(scene: THREE.Scene, group: THREE.Group): void {
    this.applyAtmosphere(
      scene,
      0x1b1536,
      0x1b1536,
      0.008,
      0x8b6dff,
      0x22163b,
      0x4e3b88,
      0xc4b5fd,
      0.85
    );

    // Iridescent teal & magenta point lights
    const tealLight = new THREE.PointLight(0x00f5ff, 2.6, 85, 1.1);
    tealLight.position.set(-18, 10, -12);
    const magentaLight = new THREE.PointLight(0xff2ad4, 2.6, 85, 1.1);
    magentaLight.position.set(18, 10, 14);
    const goldFill = new THREE.PointLight(0xffd147, 1.5, 70, 1.2);
    goldFill.position.set(0, 14, -20);
    group.add(tealLight, magentaLight, goldFill);

    // 9 glowing floating faceted crystal prism pylons with light beams
    const crystalGeo = this.trackGeo(new THREE.OctahedronGeometry(1.15, 0));
    const beamGeo = this.trackGeo(
      new THREE.CylinderGeometry(0.11, 0.24, 28, 8, 1, true)
    );

    const pylonCount = 9;
    for (let i = 0; i < pylonCount; i++) {
      const angle = (i / pylonCount) * Math.PI * 2 + 0.2;
      const radius = 24 + (i % 3) * 10;
      const px = Math.cos(angle) * radius;
      const pz = Math.sin(angle) * radius;
      const baseY = 5.5 + (i % 3) * 2.8;
      const initialColor = PRISM_CYCLE_COLORS[i % PRISM_CYCLE_COLORS.length];

      const pylonGroup = new THREE.Group();
      pylonGroup.position.set(px, baseY, pz);

      const crystalMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: initialColor,
          emissiveIntensity: 1.15,
          roughness: 0.14,
          metalness: 0.45,
          flatShading: true,
          transparent: true,
          opacity: 0.92,
        })
      );
      const crystalMesh = new THREE.Mesh(crystalGeo, crystalMat);
      crystalMesh.scale.set(0.75, 1.85, 0.75);
      crystalMesh.raycast = NOOP_RAYCAST;
      pylonGroup.add(crystalMesh);

      const beamMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: initialColor,
          transparent: true,
          opacity: 0.24,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      const beamMesh = new THREE.Mesh(beamGeo, beamMat);
      beamMesh.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.08;
      beamMesh.raycast = NOOP_RAYCAST;
      pylonGroup.add(beamMesh);

      group.add(pylonGroup);
      this.prismPylons.push({
        group: pylonGroup,
        crystalMat,
        beamMat,
        baseY,
        bobAmp: 0.55 + (i % 3) * 0.2,
        bobSpeed: 1.4 + (i % 4) * 0.22,
        rotSpeed: (i % 2 === 0 ? 1 : -1) * (0.75 + (i % 3) * 0.2),
        phase: i * 0.85,
      });
    }
  }

  private updateNicobarPrism(step: number): void {
    const paletteLen = PRISM_CYCLE_COLORS.length;
    for (let i = 0; i < this.prismPylons.length; i++) {
      const p = this.prismPylons[i];
      p.group.position.y =
        p.baseY + Math.sin(this.elapsed * p.bobSpeed + p.phase) * p.bobAmp;
      p.group.rotation.y += p.rotSpeed * step;

      const cyclePos = (this.elapsed * 0.65 + i * 0.7) % paletteLen;
      const idxA = Math.floor(cyclePos);
      const idxB = (idxA + 1) % paletteLen;
      const frac = cyclePos - idxA;

      this._colorA.setHex(PRISM_CYCLE_COLORS[idxA]);
      this._colorB.setHex(PRISM_CYCLE_COLORS[idxB]);
      p.crystalMat.emissive.lerpColors(this._colorA, this._colorB, frac);
      p.beamMat.color.copy(p.crystalMat.emissive);
    }
  }

  private setupArchangelDivine(scene: THREE.Scene, group: THREE.Group): void {
    this.applyAtmosphere(
      scene,
      0x2b2012,
      0x4a3518,
      0.0085,
      0xffd97d,
      0x6b4b1e,
      0xffc95c,
      0xffe29a,
      1.25
    );

    const goldAmbient = new THREE.AmbientLight(0xffc95c, 0.5);
    const stormSun = new THREE.DirectionalLight(0xffe599, 1.15);
    stormSun.position.set(16, 42, 12);
    group.add(goldAmbient, stormSun);

    // Shared geometries for telegraphed orbital sky beams
    this.divineOuterRingGeo = this.trackGeo(new THREE.RingGeometry(2.05, 2.5, 32));
    this.divineOuterRingGeo.rotateX(-Math.PI / 2);
    this.divineRuneGeo = this.trackGeo(new THREE.RingGeometry(1.05, 1.4, 6));
    this.divineRuneGeo.rotateX(-Math.PI / 2);
    this.divineOuterPillarGeo = this.trackGeo(
      new THREE.CylinderGeometry(1.65, 2.3, 44, 16, 1, true)
    );
    this.divineInnerPillarGeo = this.trackGeo(
      new THREE.CylinderGeometry(0.55, 0.85, 44, 12, 1, true)
    );

    this.hazardCooldown = 1.0;
  }

  private spawnDivineBeam(playerPos: THREE.Vector3): void {
    if (
      !this.rootGroup ||
      !this.divineOuterRingGeo ||
      !this.divineRuneGeo ||
      !this.divineOuterPillarGeo ||
      !this.divineInnerPillarGeo
    ) {
      return;
    }

    const angle = Math.random() * Math.PI * 2;
    const dist = Math.random() * 2.4;
    const bound = GameConfig.arena.halfSize - 6;
    const x = THREE.MathUtils.clamp(
      playerPos.x + Math.cos(angle) * dist,
      -bound,
      bound
    );
    const z = THREE.MathUtils.clamp(
      playerPos.z + Math.sin(angle) * dist,
      -bound,
      bound
    );
    const ringY = Math.max(0.05, playerPos.y - GameConfig.player.cameraHeight + 0.05);

    const beamGroup = new THREE.Group();

    const outerRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffd700,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const runeRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfff3b0,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const outerPillarMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffc83d,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const innerPillarMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfffbe6,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );

    const outerRingMesh = new THREE.Mesh(this.divineOuterRingGeo, outerRingMat);
    outerRingMesh.position.set(x, ringY, z);
    outerRingMesh.raycast = NOOP_RAYCAST;

    const runeRingMesh = new THREE.Mesh(this.divineRuneGeo, runeRingMat);
    runeRingMesh.position.set(x, ringY + 0.015, z);
    runeRingMesh.raycast = NOOP_RAYCAST;

    const outerPillarMesh = new THREE.Mesh(
      this.divineOuterPillarGeo,
      outerPillarMat
    );
    outerPillarMesh.position.set(x, ringY + 42, z);
    outerPillarMesh.visible = false;
    outerPillarMesh.raycast = NOOP_RAYCAST;

    const innerPillarMesh = new THREE.Mesh(
      this.divineInnerPillarGeo,
      innerPillarMat
    );
    innerPillarMesh.position.set(x, ringY + 42, z);
    innerPillarMesh.visible = false;
    innerPillarMesh.raycast = NOOP_RAYCAST;

    beamGroup.add(outerRingMesh, runeRingMesh, outerPillarMesh, innerPillarMesh);
    this.rootGroup.add(beamGroup);

    this.divineBeams.push({
      group: beamGroup,
      outerRingMesh,
      runeRingMesh,
      outerPillarMesh,
      innerPillarMesh,
      outerRingMat,
      runeRingMat,
      outerPillarMat,
      innerPillarMat,
      x,
      ringY,
      z,
      age: 0,
      hasDealtDamage: false,
    });
  }

  private removeDivineBeamAt(index: number): void {
    const b = this.divineBeams[index];
    if (this.rootGroup) {
      this.rootGroup.remove(b.group);
    }
    b.outerRingMat.dispose();
    b.runeRingMat.dispose();
    b.outerPillarMat.dispose();
    b.innerPillarMat.dispose();
    this.ownedMaterials.delete(b.outerRingMat);
    this.ownedMaterials.delete(b.runeRingMat);
    this.ownedMaterials.delete(b.outerPillarMat);
    this.ownedMaterials.delete(b.innerPillarMat);
    this.divineBeams.splice(index, 1);
  }

  private updateArchangelDivine(step: number, playerPos: THREE.Vector3): number {
    this.hazardCooldown -= step;
    if (this.hazardCooldown <= 0) {
      this.hazardCooldown = DIVINE_HAZARD_INTERVAL;
      this.spawnDivineBeam(playerPos);
    }

    let damage = 0;

    for (let i = this.divineBeams.length - 1; i >= 0; i--) {
      const b = this.divineBeams[i];
      b.age += step;

      if (b.age < DIVINE_WARNING_DURATION) {
        const t = b.age / DIVINE_WARNING_DURATION;
        const ringScale = 0.35 + 0.65 * t;
        b.outerRingMesh.scale.set(ringScale, 1, ringScale);
        b.runeRingMesh.scale.set(ringScale, 1, ringScale);
        b.runeRingMesh.rotation.y += step * 2.8;
        b.outerRingMat.opacity = 0.45 + 0.45 * t;
        b.runeRingMat.opacity = 0.4 + 0.5 * t;
      } else {
        const activeAge = b.age - DIVINE_WARNING_DURATION;
        if (activeAge >= DIVINE_ACTIVE_DURATION) {
          this.removeDivineBeamAt(i);
          continue;
        }

        b.outerPillarMesh.visible = true;
        b.innerPillarMesh.visible = true;

        // Rapid descent in the first 0.08s, then blazing pillar
        const descendT = Math.min(1, activeAge / 0.08);
        const targetPillarY = b.ringY + 22;
        const startPillarY = b.ringY + 46;
        const curY = startPillarY + (targetPillarY - startPillarY) * descendT;
        b.outerPillarMesh.position.y = curY;
        b.innerPillarMesh.position.y = curY;

        const fadeT = activeAge / DIVINE_ACTIVE_DURATION;
        const fade = fadeT > 0.65 ? (1 - fadeT) / 0.35 : 1;
        const pulse = 0.88 + Math.sin(activeAge * 36) * 0.12;
        b.outerPillarMat.opacity = 0.55 * fade * pulse;
        b.innerPillarMat.opacity = 0.92 * fade;
        b.outerRingMat.opacity = 0.9 * fade;
        b.runeRingMat.opacity = 0.85 * fade;
        b.outerRingMesh.scale.set(1, 1, 1);
        b.runeRingMesh.scale.set(1, 1, 1);
        b.runeRingMesh.rotation.y += step * 5.0;

        if (!b.hasDealtDamage) {
          const dx = playerPos.x - b.x;
          const dz = playerPos.z - b.z;
          if (dx * dx + dz * dz <= DIVINE_HAZARD_RADIUS * DIVINE_HAZARD_RADIUS) {
            b.hasDealtDamage = true;
            damage += 1;
          }
        }
      }
    }

    return damage;
  }

  private clearEffects(): void {
    if (this.rootGroup && this.scene) {
      this.scene.remove(this.rootGroup);
    }
    this.rootGroup = null;

    this.icePillars.length = 0;
    this.icicleHazards.length = 0;
    this.prismPylons.length = 0;
    this.divineBeams.length = 0;

    this.icicleRingGeo = null;
    this.icicleDiscGeo = null;
    this.icicleConeGeo = null;
    this.divineOuterRingGeo = null;
    this.divineRuneGeo = null;
    this.divineOuterPillarGeo = null;
    this.divineInnerPillarGeo = null;

    for (let i = 0; i < this.ownedGeometries.length; i++) {
      this.ownedGeometries[i].dispose();
    }
    this.ownedGeometries.length = 0;

    for (const mat of this.ownedMaterials) {
      mat.dispose();
    }
    this.ownedMaterials.clear();
  }
}
