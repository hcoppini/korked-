import * as THREE from 'three';
import { GameConfig } from '../config/GameConfig.js';
import type {
  DamageResult,
  ProjectileTarget,
  WardrobeFinish,
} from '../types/CombatTypes.js';
import type {
  ArenaBox,
  BorderEdge,
  ColliderSet,
  DistrictAnchor,
  DistrictId,
  DistrictZone,
  GridTileCode,
  HazardZone,
  LevelBlueprint,
  PerimeterGateSpawn,
  TargetPropKind,
  WorldGridBlueprint,
  WorldPropPlacement,
} from '../types/WorldTypes.js';
import { createAlleyTextures, type AlleyTextureSet } from './AlleyTextures.js';
import { VENICE_MAP_BLUEPRINT, validateVeniceBlueprint } from './VeniceMapBlueprint.js';
import {
  buildArchedBridge,
  buildCanalQuay,
  buildMarketAwning,
  buildPalazzoWall,
  buildRicochetPillar,
  buildStairFlight,
  type VenicePrefabContext,
} from './VenicePrefabs.js';

interface ColliderRegisterOptions {
  isBankWall: boolean;
  isLowProp: boolean;
  isFloor: boolean;
  colliderId: string;
  isWalkable?: boolean;
  isBridge?: boolean;
  isBouncePad?: boolean;
  bounceVelocity?: number;
  isWire?: boolean;
  isTavernSign?: boolean;
  tavernSignId?: string;
  isStreetBumper?: boolean;
  district?: DistrictId;
  targetPropKind?: TargetPropKind;
  targetPropId?: string;
  registerArenaBox?: boolean;
}

interface AwningAnimEntry {
  id: string;
  visualGroup: THREE.Group;
  baseY: number;
  bounceAnim: number;
}

interface SwingPropEntry {
  id: string;
  kind: TargetPropKind;
  pivot: THREE.Group;
  swingAngle: number;
  swingVel: number;
  colliderMesh: THREE.Mesh;
  breakableGroup?: THREE.Group;
  publicEntry: TargetPropRecord;
}

export interface TargetPropHitOutcome {
  kind: TargetPropKind;
  position: THREE.Vector3;
  triggered: boolean;
}

export interface TargetPropRecord {
  id: string;
  kind: TargetPropKind;
  position: THREE.Vector3;
  brokenCooldown: number;
  getTarget?: () => ProjectileTarget;
}

export interface FizzCoolerToy {
  id: string;
  position: THREE.Vector3;
  mesh: THREE.Group;
  alive: boolean;
  respawnTimer: number;
  getTarget(onExplode: (cooler: FizzCoolerToy) => void): ProjectileTarget;
  explode(): void;
  respawn(): void;
}

interface GridRect {
  gx0: number;
  gz0: number;
  gw: number;
  gd: number;
}

interface WorldMaterials {
  campoFloor: THREE.MeshLambertMaterial;
  bistroFloor: THREE.MeshLambertMaterial;
  marbleFloor: THREE.MeshLambertMaterial;
  istrian: THREE.MeshLambertMaterial;
  canalWater: THREE.MeshBasicMaterial;
  abyssMist: THREE.MeshBasicMaterial;
  windRibbon: THREE.MeshBasicMaterial;
  plasterGold: THREE.MeshLambertMaterial;
  plasterTerracotta: THREE.MeshLambertMaterial;
  plasterOchre: THREE.MeshLambertMaterial;
  plasterCream: THREE.MeshLambertMaterial;
  haussmann: THREE.MeshLambertMaterial;
  zincMansard: THREE.MeshLambertMaterial;
  roofTile: THREE.MeshLambertMaterial;
  woodCrate: THREE.MeshLambertMaterial;
  shutter: THREE.MeshLambertMaterial;
  awningRed: THREE.MeshLambertMaterial;
  awningTeal: THREE.MeshLambertMaterial;
  awningOlive: THREE.MeshLambertMaterial;
  copperMirror: THREE.MeshLambertMaterial;
  copperTrim: THREE.MeshLambertMaterial;
  brass: THREE.MeshLambertMaterial;
  bronze: THREE.MeshLambertMaterial;
  iron: THREE.MeshLambertMaterial;
  gondolaHull: THREE.MeshLambertMaterial;
  gondolaVelvet: THREE.MeshLambertMaterial;
  signCorked: THREE.MeshLambertMaterial;
  signTrattoria: THREE.MeshLambertMaterial;
  murano: THREE.MeshLambertMaterial;
  gold: THREE.MeshLambertMaterial;
  windowGlass: THREE.MeshLambertMaterial;
  flowerBox: THREE.MeshLambertMaterial;
  foliage: THREE.MeshLambertMaterial;
  blossom: THREE.MeshLambertMaterial;
  coolerIce: THREE.MeshLambertMaterial;
  coolerBottle: THREE.MeshLambertMaterial;
  proxy: THREE.MeshBasicMaterial;
  crystalColors: THREE.MeshLambertMaterial[];
}

const NOOP_RAYCAST: THREE.Object3D['raycast'] = (
  _raycaster: THREE.Raycaster,
  _intersects: THREE.Intersection[]
): void => {};

const DEFAULT_RAYCAST: THREE.Object3D['raycast'] = THREE.Mesh.prototype.raycast;

const LAND_FLOOR_TILES: ReadonlySet<GridTileCode> = new Set<GridTileCode>([
  'CAMPO_FLOOR',
  'WELLHEAD',
  'CALLE_WALL',
  'MANSARD_WALL',
  'MARKET_AWNING',
  'CREPE_CART',
  'LOGGIA_BALCONY',
  'ROOF_TERRACE',
  'STAIR_N',
  'STAIR_S',
  'STAIR_E',
  'STAIR_W',
  'BELL_TOWER',
  'FLYING_BUTTRESS',
  'BISTRO_TERRACE',
  'MARBLE_PLAZA',
  'ALTAR_DAIS',
  'CORNER_PILLAR',
]);

const WALKABLE_SPAWN_TILES: ReadonlySet<GridTileCode> = new Set<GridTileCode>([
  'CAMPO_FLOOR',
  'BISTRO_TERRACE',
  'MARBLE_PLAZA',
  'ALTAR_DAIS',
  'CORNER_PILLAR',
]);

const STAIR_TILES: ReadonlySet<GridTileCode> = new Set<GridTileCode>([
  'STAIR_N',
  'STAIR_S',
  'STAIR_E',
  'STAIR_W',
]);

const WALL_TILES: ReadonlySet<GridTileCode> = new Set<GridTileCode>([
  'CALLE_WALL',
  'MANSARD_WALL',
]);

const CANAL_OPEN_WATER_TILES: ReadonlySet<GridTileCode> = new Set<GridTileCode>([
  'CANAL',
  'DEEP_CANAL',
  'WADING_QUAY',
  'GONDOLA_PAD',
]);

export class AlleyLevel {
  public colliders: THREE.Object3D[];
  public colliderSet: ColliderSet;
  public spawnPoints: THREE.Vector3[] = [];
  public fizzCoolers: FizzCoolerToy[] = [];
  public targetProps: TargetPropRecord[] = [];

  private scene: THREE.Scene;
  private rootGroup: THREE.Group;
  private textures: AlleyTextureSet;

  private trackedGeometries: Set<THREE.BufferGeometry> = new Set();
  private trackedMaterials: Set<THREE.Material> = new Set();
  private boxGeoCache: Map<string, THREE.BoxGeometry> = new Map();

  private awningAnims: Map<string, AwningAnimEntry> = new Map();
  private gondolaAnims: Array<{ group: THREE.Group; baseY: number; phase: number }> = [];
  private swingProps: Map<string, SwingPropEntry> = new Map();
  private waterMeshes: Array<{ mesh: THREE.Mesh; baseY: number; speed: number; amp: number }> = [];
  private updraftRibbons: Array<{ mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number }> = [];
  private bottleClusters: THREE.Group[] = [];

  private dioramaPigeonGroup: THREE.Group | null = null;
  private dioramaShoeMat: THREE.MeshLambertMaterial | null = null;
  private dioramaScarfMat: THREE.MeshLambertMaterial | null = null;
  private dioramaBaseY: number = 5.18;

  private animClock: number = 0;
  private disposed = false;
  private debugOverlayGroup: THREE.Group | null = null;
  private debugKeyHandler: ((e: KeyboardEvent) => void) | null = null;

  constructor(scene: THREE.Scene, blueprint: WorldGridBlueprint = VENICE_MAP_BLUEPRINT) {
    this.scene = scene;
    this.rootGroup = new THREE.Group();
    this.rootGroup.name = 'corked_modular_world';

    const moveColliders: THREE.Object3D[] = [];
    this.colliders = moveColliders;
    this.colliderSet = {
      bankWalls: [],
      moveColliders,
      arenaBoxes: [],
      districts: [],
      perimeterGates: [],
      hazardZones: [],
      worldId: blueprint.id,
      halfSize: blueprint.halfSize,
    };

    this.textures = createAlleyTextures(4);
    this.loadWorld(blueprint);
    this.scene.add(this.rootGroup);

    this.debugKeyHandler = (e: KeyboardEvent): void => {
      if (e.code === 'F2' && this.debugOverlayGroup) {
        e.preventDefault();
        this.debugOverlayGroup.visible = !this.debugOverlayGroup.visible;
      }
    };
    window.addEventListener('keydown', this.debugKeyHandler);
  }

  public loadWorld(blueprint: WorldGridBlueprint): void {
    if (this.disposed) return;
    this.clearWorld();
    this.rootGroup.name = `corked_world_${blueprint.id}`;
    this.colliderSet.worldId = blueprint.id;
    this.colliderSet.halfSize = blueprint.halfSize;
    if (blueprint.id === 'venice') {
      validateVeniceBlueprint(blueprint);
    }

    this.buildFromBlueprint(blueprint);

    if (!this.rootGroup.parent) {
      this.scene.add(this.rootGroup);
    }
  }

  public getSafeSpawnPoint(
    avoidPositions: THREE.Vector3[],
    minDistance: number = GameConfig.bots.minSpawnDistanceFromPlayer
  ): THREE.Vector3 {
    if (this.spawnPoints.length === 0) {
      return new THREE.Vector3(-12, 0, 0);
    }

    if (avoidPositions.length === 0) {
      const idx = Math.floor(Math.random() * this.spawnPoints.length);
      return this.spawnPoints[idx].clone();
    }

    const minDistSq = minDistance * minDistance;
    const qualifying: THREE.Vector3[] = [];
    let bestPoint = this.spawnPoints[0];
    let bestMinDistSq = -1;

    for (const sp of this.spawnPoints) {
      let closestSq = Infinity;
      for (const avoid of avoidPositions) {
        const dx = sp.x - avoid.x;
        const dz = sp.z - avoid.z;
        const distSq = dx * dx + dz * dz;
        if (distSq < closestSq) {
          closestSq = distSq;
        }
      }

      if (closestSq >= minDistSq) {
        qualifying.push(sp);
      }
      if (closestSq > bestMinDistSq) {
        bestMinDistSq = closestSq;
        bestPoint = sp;
      }
    }

    if (qualifying.length > 0) {
      const idx = Math.floor(Math.random() * qualifying.length);
      return qualifying[idx].clone();
    }

    return bestPoint.clone();
  }

  public getBlueprint(): LevelBlueprint {
    return {
      colliders: this.colliderSet,
      spawnPoints: this.spawnPoints,
      perimeterGates: this.colliderSet.perimeterGates,
      getSafeSpawnPoint: (avoidPositions: THREE.Vector3[], minDistance?: number) =>
        this.getSafeSpawnPoint(avoidPositions, minDistance),
    };
  }

  public queryHazardAt(pos: THREE.Vector3): HazardZone | null {
    const zones = this.colliderSet.hazardZones;
    if (!zones || zones.length === 0) return null;
    for (let i = 0; i < zones.length; i++) {
      const hz = zones[i];
      if (hz.bounds.containsPoint(pos)) {
        return hz;
      }
    }
    return null;
  }

  public setDioramaVisible(visible: boolean): void {
    if (this.dioramaPigeonGroup) {
      this.dioramaPigeonGroup.visible = visible;
    }
  }

  public setDioramaFinish(finish: WardrobeFinish): void {
    if (!this.dioramaShoeMat || !this.dioramaScarfMat) return;
    if (finish === 'oro') {
      this.dioramaShoeMat.color.setHex(0xfbbf24);
      this.dioramaScarfMat.color.setHex(0xd97706);
    } else if (finish === 'verde') {
      this.dioramaShoeMat.color.setHex(0x10b981);
      this.dioramaScarfMat.color.setHex(0x0f766e);
    } else {
      this.dioramaShoeMat.color.setHex(0xe74c3c);
      this.dioramaScarfMat.color.setHex(0xd95d39);
    }
  }

  public triggerAwningBounce(padId: string): void {
    const entry = this.awningAnims.get(padId);
    if (entry) {
      entry.bounceAnim = 1.0;
    }
  }

  public triggerSignSwing(signId?: string): void {
    if (!signId) return;
    const entry = this.swingProps.get(signId);
    if (!entry) return;
    entry.swingVel = entry.kind === 'bronze_bell' ? 14.0 : 7.5;
    if (entry.kind === 'chandelier' || entry.kind === 'bronze_bell') {
      this.triggerTargetPropHit(signId);
    }
  }

  public triggerTargetPropHit(id?: string): TargetPropHitOutcome | null {
    if (!id) return null;
    const entry = this.swingProps.get(id);
    if (!entry) return null;

    entry.swingVel = entry.kind === 'bronze_bell' ? 14.0 : 7.5;
    const pos = entry.publicEntry.position.clone();

    if (entry.kind === 'chandelier') {
      if (entry.publicEntry.brokenCooldown > 0) {
        return { kind: 'chandelier', position: pos, triggered: false };
      }
      entry.publicEntry.brokenCooldown = GameConfig.props.chandelierCooldownSec;
      if (entry.breakableGroup) {
        entry.breakableGroup.visible = false;
      }
      entry.colliderMesh.raycast = NOOP_RAYCAST;
      return { kind: 'chandelier', position: pos, triggered: true };
    }

    if (entry.kind === 'bronze_bell') {
      if (entry.publicEntry.brokenCooldown > 0) {
        return { kind: 'bronze_bell', position: pos, triggered: false };
      }
      entry.publicEntry.brokenCooldown = 2.5;
      return { kind: 'bronze_bell', position: pos, triggered: true };
    }

    return { kind: 'guild_sign', position: pos, triggered: true };
  }

  public resetToys(): void {
    for (const cooler of this.fizzCoolers) {
      cooler.respawn();
    }
    for (const entry of this.swingProps.values()) {
      entry.publicEntry.brokenCooldown = 0;
      entry.swingAngle = 0;
      entry.swingVel = 0;
      entry.pivot.rotation.set(0, 0, 0);
      if (entry.breakableGroup) {
        entry.breakableGroup.visible = true;
      }
      entry.colliderMesh.raycast = DEFAULT_RAYCAST;
    }
  }

  public update(dt: number): void {
    if (this.disposed || !Number.isFinite(dt) || dt <= 0) return;
    const step = Math.min(dt, 0.05);
    this.animClock += step;

    for (let i = 0; i < this.waterMeshes.length; i++) {
      const w = this.waterMeshes[i];
      w.mesh.position.y = w.baseY + Math.sin(this.animClock * w.speed + i * 0.7) * w.amp;
    }

    for (let i = 0; i < this.gondolaAnims.length; i++) {
      const g = this.gondolaAnims[i];
      g.group.position.y = g.baseY + Math.sin(this.animClock * 2.1 + g.phase) * 0.035;
      g.group.rotation.z = Math.sin(this.animClock * 1.5 + g.phase) * 0.03;
    }

    for (let i = 0; i < this.updraftRibbons.length; i++) {
      const r = this.updraftRibbons[i];
      const phase = (this.animClock * 1.7 + i * 0.29) % 1;
      r.mesh.position.y = r.baseY + phase * 3.2;
      r.mesh.position.x = r.baseX + Math.sin(this.animClock * 3.4 + i) * 0.14;
    }

    for (const entry of this.awningAnims.values()) {
      if (entry.bounceAnim > 0) {
        entry.bounceAnim = Math.max(0, entry.bounceAnim - step * 3.2);
        const wave = Math.sin(entry.bounceAnim * Math.PI * 3) * entry.bounceAnim;
        entry.visualGroup.position.y = entry.baseY - wave * 0.2;
        entry.visualGroup.scale.set(
          1 + wave * 0.08,
          1 - wave * 0.14,
          1 + wave * 0.08
        );
      } else {
        entry.visualGroup.position.y = entry.baseY;
        entry.visualGroup.scale.set(1, 1, 1);
      }
    }

    for (const prop of this.swingProps.values()) {
      if (prop.publicEntry.brokenCooldown > 0) {
        prop.publicEntry.brokenCooldown = Math.max(0, prop.publicEntry.brokenCooldown - step);
        if (prop.publicEntry.brokenCooldown <= 0 && prop.kind === 'chandelier') {
          if (prop.breakableGroup) {
            prop.breakableGroup.visible = true;
          }
          prop.colliderMesh.raycast = DEFAULT_RAYCAST;
        }
      }

      if (Math.abs(prop.swingAngle) > 0.001 || Math.abs(prop.swingVel) > 0.001) {
        const springK = prop.kind === 'bronze_bell' ? 38.0 : 28.0;
        const damping = prop.kind === 'bronze_bell' ? 2.4 : 3.6;
        const accel = -springK * prop.swingAngle - damping * prop.swingVel;
        prop.swingVel += accel * step;
        prop.swingAngle += prop.swingVel * step;
        prop.pivot.rotation.x = prop.swingAngle;
      } else if (prop.kind === 'chandelier' && prop.publicEntry.brokenCooldown <= 0) {
        prop.pivot.rotation.z = Math.sin(this.animClock * 1.3 + prop.publicEntry.position.x) * 0.03;
      }
    }

    for (let i = 0; i < this.fizzCoolers.length; i++) {
      const cooler = this.fizzCoolers[i];
      if (!cooler.alive) {
        cooler.respawnTimer -= step;
        if (cooler.respawnTimer <= 0) {
          cooler.respawn();
        }
      } else {
        const cluster = this.bottleClusters[i];
        if (cluster) {
          cluster.position.y = 0.74 + Math.sin(this.animClock * 3.5 + i) * 0.025;
        }
      }
    }

    if (this.dioramaPigeonGroup && this.dioramaPigeonGroup.visible) {
      this.dioramaPigeonGroup.position.y =
        this.dioramaBaseY + Math.abs(Math.sin(this.animClock * 2.4)) * 0.03;
      this.dioramaPigeonGroup.rotation.y = Math.sin(this.animClock * 0.7) * 0.18;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearWorld();
    if (this.rootGroup.parent) {
      this.rootGroup.parent.remove(this.rootGroup);
    }
    this.textures.dispose();
  }

  private clearWorld(): void {
    while (this.rootGroup.children.length > 0) {
      this.rootGroup.remove(this.rootGroup.children[0]);
    }

    for (const geo of this.trackedGeometries) {
      geo.dispose();
    }
    this.trackedGeometries.clear();
    this.boxGeoCache.clear();

    for (const mat of this.trackedMaterials) {
      mat.dispose();
    }
    this.trackedMaterials.clear();

    this.awningAnims.clear();
    this.gondolaAnims.length = 0;
    this.swingProps.clear();
    this.waterMeshes.length = 0;
    this.updraftRibbons.length = 0;
    this.bottleClusters.length = 0;
    this.fizzCoolers.length = 0;
    this.targetProps.length = 0;
    this.spawnPoints.length = 0;
    this.dioramaPigeonGroup = null;
    this.dioramaShoeMat = null;
    this.dioramaScarfMat = null;

    this.colliderSet.bankWalls.length = 0;
    this.colliderSet.moveColliders.length = 0;
    this.colliderSet.arenaBoxes.length = 0;
    this.colliderSet.districts = [];
    this.colliderSet.perimeterGates = [];
    this.colliderSet.hazardZones = [];
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.trackedGeometries.add(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.trackedMaterials.add(mat);
    return mat;
  }

  private getBoxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
    const key = `${w.toFixed(3)}x${h.toFixed(3)}x${d.toFixed(3)}`;
    const existing = this.boxGeoCache.get(key);
    if (existing) {
      return existing;
    }
    const geo = this.trackGeo(new THREE.BoxGeometry(w, h, d));
    this.boxGeoCache.set(key, geo);
    return geo;
  }

  private createScaledBoxGeo(w: number, h: number, d: number, uvSpan = 48): THREE.BoxGeometry {
    const geo = this.trackGeo(new THREE.BoxGeometry(w, h, d));
    const uvAttr = geo.attributes.uv;
    if (uvAttr) {
      const sx = w / uvSpan;
      const sz = d / uvSpan;
      for (let i = 0; i < uvAttr.count; i++) {
        uvAttr.setXY(i, uvAttr.getX(i) * sx, uvAttr.getY(i) * sz);
      }
      uvAttr.needsUpdate = true;
    }
    return geo;
  }

  private registerCollider(mesh: THREE.Mesh, options: ColliderRegisterOptions): void {
    mesh.name = options.colliderId;
    mesh.userData = {
      isBankWall: options.isBankWall,
      isLowProp: options.isLowProp,
      isFloor: options.isFloor,
      colliderId: options.colliderId,
      isWalkable: options.isWalkable,
      isBridge: options.isBridge,
      isBouncePad: options.isBouncePad,
      bounceVelocity: options.bounceVelocity,
      isWire: options.isWire,
      isTavernSign: options.isTavernSign,
      tavernSignId: options.tavernSignId,
      isStreetBumper: options.isStreetBumper,
      district: options.district,
      targetPropKind: options.targetPropKind,
      targetPropId: options.targetPropId,
    };

    this.colliderSet.moveColliders.push(mesh);
    if (options.isBankWall) {
      this.colliderSet.bankWalls.push(mesh);
    }

    if (options.isFloor && !options.registerArenaBox) {
      return;
    }

    mesh.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(mesh);
    const size = new THREE.Vector3();
    box.getSize(size);

    const arenaBox: ArenaBox = {
      id: options.colliderId,
      box,
      isBankWall: options.isBankWall,
      isLowProp: options.isLowProp,
      height: size.y,
      isFloor: options.isFloor,
      isWalkable: options.isWalkable,
      isBridge: options.isBridge,
      isBouncePad: options.isBouncePad,
      bounceVelocity: options.bounceVelocity,
      isWire: options.isWire,
      isTavernSign: options.isTavernSign,
      isStreetBumper: options.isStreetBumper,
      district: options.district,
      targetPropKind: options.targetPropKind,
      targetPropId: options.targetPropId,
    };
    this.colliderSet.arenaBoxes.push(arenaBox);
  }

  private addBoxCollider(
    id: string,
    x: number,
    yBottom: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    opts: {
      isBankWall: boolean;
      isLowProp: boolean;
      isWalkable: boolean;
      isBridge?: boolean;
      isFloor?: boolean;
      registerArenaBox?: boolean;
      district?: DistrictId;
      isBouncePad?: boolean;
      bounceVelocity?: number;
      geoOverride?: THREE.BufferGeometry;
      castShadow?: boolean;
      receiveShadow?: boolean;
    }
  ): THREE.Mesh {
    const geo = opts.geoOverride ?? this.getBoxGeo(w, h, d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, yBottom + h * 0.5, z);
    mesh.castShadow = opts.castShadow ?? !opts.isFloor;
    mesh.receiveShadow = opts.receiveShadow ?? true;
    this.rootGroup.add(mesh);

    this.registerCollider(mesh, {
      isFloor: opts.isFloor ?? false,
      isBankWall: opts.isBankWall,
      isLowProp: opts.isLowProp,
      isWalkable: opts.isWalkable,
      isBridge: opts.isBridge,
      isBouncePad: opts.isBouncePad,
      bounceVelocity: opts.bounceVelocity,
      district: opts.district,
      colliderId: id,
      registerArenaBox: opts.registerArenaBox,
    });
    return mesh;
  }

  private createMaterials(): WorldMaterials {
    const lambert = (fallbackColor: number, map: THREE.Texture | null): THREE.MeshLambertMaterial =>
      this.trackMat(
        map
          ? new THREE.MeshLambertMaterial({ color: 0xffffff, map })
          : new THREE.MeshLambertMaterial({ color: fallbackColor })
      );

    return {
      campoFloor: this.trackMat(
        this.textures.masegniStone
          ? new THREE.MeshLambertMaterial({ color: 0xb8b2a8, map: this.textures.masegniStone })
          : new THREE.MeshLambertMaterial({ color: 0x5c5852 })
      ),
      bistroFloor: lambert(0xb5553b, this.textures.herringboneBrick),
      marbleFloor: lambert(0xe5e0d4, this.textures.marbleCheckerboard),
      istrian: lambert(0xf0ebe0, this.textures.istrianTrim),
      canalWater: this.trackMat(
        this.textures.canalEmeraldWater
          ? new THREE.MeshBasicMaterial({
              color: 0xffffff,
              map: this.textures.canalEmeraldWater,
              transparent: true,
              opacity: 0.9,
            })
          : new THREE.MeshBasicMaterial({ color: 0x136f63, transparent: true, opacity: 0.88 })
      ),
      abyssMist: this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xdbeafe,
          transparent: true,
          opacity: 0.42,
        })
      ),
      windRibbon: this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.45,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      ),
      plasterGold: lambert(0xd99c43, this.textures.venetianPlaster),
      plasterTerracotta: lambert(0xc45b42, this.textures.venetianTerracotta),
      plasterOchre: lambert(GameConfig.colors.ochre, this.textures.wallOchre),
      plasterCream: lambert(GameConfig.colors.creamPlaster, this.textures.wallCream),
      haussmann: lambert(0xe6dac3, this.textures.haussmannLimestone),
      zincMansard: lambert(0x4b5661, this.textures.zincMansard),
      roofTile: lambert(GameConfig.colors.roofTile, this.textures.roofTile),
      woodCrate: lambert(GameConfig.colors.woodProp, this.textures.woodCrate),
      shutter: lambert(0x3d5a45, this.textures.shutterOlive),
      awningRed: lambert(GameConfig.colors.terracotta, this.textures.awningTerracotta),
      awningTeal: lambert(0x2a9d8f, this.textures.awningGelato),
      awningOlive: lambert(0x3d5a45, this.textures.awningOlive),
      copperMirror: lambert(GameConfig.colors.copperMirror, this.textures.copperMirror),
      copperTrim: this.trackMat(new THREE.MeshLambertMaterial({ color: GameConfig.colors.copperTrim })),
      brass: this.trackMat(new THREE.MeshLambertMaterial({ color: 0xd99b38 })),
      bronze: this.trackMat(new THREE.MeshLambertMaterial({ color: 0x9a6b2f })),
      iron: this.trackMat(new THREE.MeshLambertMaterial({ color: 0x22272e })),
      gondolaHull: this.trackMat(new THREE.MeshLambertMaterial({ color: 0x111827 })),
      gondolaVelvet: this.trackMat(new THREE.MeshLambertMaterial({ color: 0x991b1b })),
      signCorked: lambert(0x1b3426, this.textures.signCorked),
      signTrattoria: lambert(0xf5ead4, this.textures.signTrattoria),
      murano: lambert(0xfbbf24, this.textures.muranoGlass),
      gold: this.trackMat(new THREE.MeshLambertMaterial({ color: 0xfbbf24 })),
      windowGlass: this.trackMat(new THREE.MeshLambertMaterial({ color: 0x334155 })),
      flowerBox: this.trackMat(new THREE.MeshLambertMaterial({ color: 0x9a4b32 })),
      foliage: this.trackMat(new THREE.MeshLambertMaterial({ color: 0x3f6b3c })),
      blossom: this.trackMat(new THREE.MeshLambertMaterial({ color: 0xf43f5e })),
      coolerIce: this.trackMat(new THREE.MeshLambertMaterial({ color: 0x0ea5e9 })),
      coolerBottle: this.trackMat(
        new THREE.MeshLambertMaterial({
          color: 0x16a34a,
          emissive: 0x10b981,
          emissiveIntensity: 0.45,
        })
      ),
      proxy: this.trackMat(new THREE.MeshBasicMaterial({ visible: false })),
      crystalColors: [0x38bdf8, 0xfbbf24, 0xf43f5e, 0x2dd4bf, 0xf59e0b].map((hex) =>
        this.trackMat(
          new THREE.MeshLambertMaterial({
            color: hex,
            emissive: hex,
            emissiveIntensity: 0.25,
          })
        )
      ),
    };
  }

  private gridOrigin(bp: WorldGridBlueprint): number {
    return -bp.halfSize;
  }

  private tileCenterX(bp: WorldGridBlueprint, gx: number): number {
    return this.gridOrigin(bp) + (gx + 0.5) * bp.tileSize;
  }

  private tileCenterZ(bp: WorldGridBlueprint, gz: number): number {
    return this.gridOrigin(bp) + (gz + 0.5) * bp.tileSize;
  }

  private getTile(bp: WorldGridBlueprint, gx: number, gz: number): GridTileCode {
    if (gz < 0 || gz >= bp.gridSize || gx < 0 || gx >= bp.gridSize) {
      return 'EMPTY';
    }
    return bp.tiles[gz]?.[gx] ?? 'EMPTY';
  }

  private mergeRects(
    bp: WorldGridBlueprint,
    predicate: (code: GridTileCode, gx: number, gz: number) => boolean
  ): GridRect[] {
    const n = bp.gridSize;
    const visited: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
    const rects: GridRect[] = [];

    for (let gz = 0; gz < n; gz++) {
      for (let gx = 0; gx < n; gx++) {
        if (visited[gz][gx] || !predicate(this.getTile(bp, gx, gz), gx, gz)) continue;
        let gw = 1;
        while (
          gx + gw < n &&
          !visited[gz][gx + gw] &&
          predicate(this.getTile(bp, gx + gw, gz), gx + gw, gz)
        ) {
          gw++;
        }
        let gd = 1;
        outer: while (gz + gd < n) {
          for (let dx = 0; dx < gw; dx++) {
            if (
              visited[gz + gd][gx + dx] ||
              !predicate(this.getTile(bp, gx + dx, gz + gd), gx + dx, gz + gd)
            ) {
              break outer;
            }
          }
          gd++;
        }
        for (let dz = 0; dz < gd; dz++) {
          for (let dx = 0; dx < gw; dx++) {
            visited[gz + dz][gx + dx] = true;
          }
        }
        rects.push({ gx0: gx, gz0: gz, gw, gd });
      }
    }
    return rects;
  }

  private inferDistrict(bp: WorldGridBlueprint, gx: number, gz: number, code: GridTileCode): DistrictId {
    if (
      code === 'LOGGIA_BALCONY' ||
      code === 'ROOF_TERRACE' ||
      code === 'FLYING_BUTTRESS' ||
      code === 'BELL_TOWER'
    ) {
      return 'rooftops';
    }
    const mid = Math.floor(bp.gridSize / 2);
    if (
      code === 'CANAL' ||
      code === 'DEEP_CANAL' ||
      code === 'WADING_QUAY' ||
      code === 'CANAL_STEP' ||
      code === 'RIALTO_BRIDGE' ||
      code === 'ARCH_CHANDELIER' ||
      code === 'GONDOLA_PAD' ||
      code === 'BARGE_BRIDGE' ||
      (bp.id === 'venice' && gx >= 22)
    ) {
      return 'canal';
    }
    if (bp.id === 'venice') {
      if (gx < 11) return 'market';
      return 'plaza';
    }
    if (gx < mid) {
      return 'market';
    }
    if (gz >= bp.gridSize - 5 && gx < bp.gridSize - 4) {
      return 'rooftops';
    }
    return 'plaza';
  }

  private createVenicePrefabContext(
    bp: WorldGridBlueprint,
    mat: WorldMaterials
  ): VenicePrefabContext {
    return {
      rootGroup: this.rootGroup,
      tileSize: bp.tileSize,
      tileCenterX: (gx: number) => this.tileCenterX(bp, gx),
      tileCenterZ: (gz: number) => this.tileCenterZ(bp, gz),
      getBoxGeo: (w: number, h: number, d: number) => this.getBoxGeo(w, h, d),
      trackGeo: <T extends THREE.BufferGeometry>(geo: T) => this.trackGeo(geo),
      addBoxCollider: (id, x, yBottom, z, w, h, d, m, opts) =>
        this.addBoxCollider(id, x, yBottom, z, w, h, d, m, opts),
      materials: {
        istrian: mat.istrian,
        plasterGold: mat.plasterGold,
        plasterTerracotta: mat.plasterTerracotta,
        plasterOchre: mat.plasterOchre,
        plasterCream: mat.plasterCream,
        roofTile: mat.roofTile,
        windowGlass: mat.windowGlass,
        shutter: mat.shutter,
        woodCrate: mat.woodCrate,
        iron: mat.iron,
        awningRed: mat.awningRed,
        awningOlive: mat.awningOlive,
        proxy: mat.proxy,
      },
    };
  }

  private buildDebugOverlay(bp: WorldGridBlueprint): void {
    const group = new THREE.Group();
    group.name = 'debug_grid_overlay';
    group.visible = false;

    const grid = new THREE.GridHelper(bp.halfSize * 2, bp.gridSize, 0x38bdf8, 0x334155);
    grid.position.y = 0.06;
    group.add(grid);

    const wireMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, wireframe: true })
    );
    for (const wall of this.colliderSet.bankWalls) {
      if (wall instanceof THREE.Mesh && wall.geometry) {
        const wire = new THREE.Mesh(wall.geometry, wireMat);
        wire.position.copy(wall.position);
        wire.rotation.copy(wall.rotation);
        wire.scale.copy(wall.scale);
        group.add(wire);
      }
    }

    this.debugOverlayGroup = group;
    this.rootGroup.add(group);
  }

  private buildFromBlueprint(bp: WorldGridBlueprint): void {
    const mat = this.createMaterials();

    this.buildFloorsAndHazards(bp, mat);
    this.buildWallsAndElevated(bp, mat);
    this.buildBridgesAndPads(bp, mat);
    this.buildProps(bp, mat);
    this.buildPerimeterAndBackdrop(bp, mat);
    this.buildDistrictsAndSpawns(bp);
    this.buildDioramaHeroPigeon(bp, mat);
    this.buildDebugOverlay(bp);
  }

  private buildFloorsAndHazards(bp: WorldGridBlueprint, mat: WorldMaterials): void {
    const ts = bp.tileSize;
    const origin = this.gridOrigin(bp);

    // 1. Merge solid land floor slabs (y = -0.8 .. 0.0) so canal quay edges are clean
    const isVenice = bp.id === 'venice';
    const slabDepth = isVenice ? 0.8 : 1.2;
    const landRects = this.mergeRects(bp, (code) => LAND_FLOOR_TILES.has(code));
    for (let i = 0; i < landRects.length; i++) {
      const r = landRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      const sampleCode = this.getTile(bp, r.gx0, r.gz0);
      const floorMat =
        bp.id === 'cathedral'
          ? mat.marbleFloor
          : bp.id === 'paris'
            ? mat.bistroFloor
            : mat.campoFloor;

      this.addBoxCollider(`land_slab_${i}`, cx, -slabDepth, cz, w, slabDepth, d, floorMat, {
        isBankWall: true,
        isLowProp: false,
        isWalkable: true,
        isFloor: true,
        registerArenaBox: true,
        district: this.inferDistrict(bp, r.gx0, r.gz0, sampleCode),
        geoOverride: this.createScaledBoxGeo(w, slabDepth, d, 52),
        castShadow: false,
      });
    }

    // Visual overlays for special floor types (BISTRO_TERRACE, MARBLE_PLAZA, ALTAR_DAIS)
    const bistroRects = this.mergeRects(bp, (c) => c === 'BISTRO_TERRACE');
    for (let i = 0; i < bistroRects.length; i++) {
      const r = bistroRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      this.addBoxCollider(`bistro_terrace_${i}`, cx, 0, cz, w, 0.08, d, mat.bistroFloor, {
        isBankWall: false,
        isLowProp: true,
        isWalkable: true,
        district: 'market',
        geoOverride: this.createScaledBoxGeo(w, 0.08, d, 32),
        castShadow: false,
      });
    }

    const marbleRects = this.mergeRects(bp, (c) => c === 'MARBLE_PLAZA');
    for (let i = 0; i < marbleRects.length; i++) {
      const r = marbleRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      const overlay = new THREE.Mesh(this.createScaledBoxGeo(w, 0.02, d, 36), mat.marbleFloor);
      overlay.position.set(cx, 0.01, cz);
      overlay.receiveShadow = true;
      this.rootGroup.add(overlay);
    }

    const daisRects = this.mergeRects(bp, (c) => c === 'ALTAR_DAIS');
    for (let i = 0; i < daisRects.length; i++) {
      const r = daisRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      this.addBoxCollider(`altar_dais_low_${i}`, cx, 0, cz, w, 0.18, d, mat.istrian, {
        isBankWall: false,
        isLowProp: true,
        isWalkable: true,
        district: 'plaza',
      });
      this.addBoxCollider(`altar_dais_top_${i}`, cx, 0.18, cz, Math.max(1, w - 0.8), 0.18, Math.max(1, d - 0.8), mat.marbleFloor, {
        isBankWall: false,
        isLowProp: true,
        isWalkable: true,
        district: 'plaza',
      });
    }

    // 2. Canal riverbed & water:
    //    - Wading Quay (WADING_QUAY / CANAL_STEP / GONDOLA_PAD): shallow walkable water (-0.38m bed)
    //    - Deep Canal (DEEP_CANAL / CANAL): deep water (-1.6m bed in Venice) with canal_water HazardZone
    const shallowBedY = isVenice ? -0.38 : -1.2;
    const deepBedY = isVenice ? -1.6 : -1.2;
    const canalWaterY = isVenice ? -0.16 : -1.16;

    const isShallowWaterTile = (code: GridTileCode, _gx: number, _gz: number): boolean => {
      if (code === 'WADING_QUAY' || code === 'CANAL_STEP' || code === 'GONDOLA_PAD') {
        return true;
      }
      if (!isVenice && code === 'CANAL') return true;
      return false;
    };

    const isDeepWaterTile = (code: GridTileCode, gx: number, gz: number): boolean => {
      if (code === 'DEEP_CANAL' || (isVenice && code === 'CANAL')) {
        return true;
      }
      if (code === 'RIALTO_BRIDGE' || code === 'ARCH_CHANDELIER') {
        const n = this.getTile(bp, gx, gz - 1);
        const s = this.getTile(bp, gx, gz + 1);
        const w = this.getTile(bp, gx - 1, gz);
        const e = this.getTile(bp, gx + 1, gz);
        return (
          CANAL_OPEN_WATER_TILES.has(n) ||
          CANAL_OPEN_WATER_TILES.has(s) ||
          (CANAL_OPEN_WATER_TILES.has(w) && CANAL_OPEN_WATER_TILES.has(e))
        );
      }
      return false;
    };

    const isCanalBedTile = (code: GridTileCode, gx: number, gz: number): boolean =>
      isShallowWaterTile(code, gx, gz) || isDeepWaterTile(code, gx, gz) || code === 'BARGE_BRIDGE';

    const buildWaterRects = (
      rects: GridRect[],
      bedY: number,
      waterMat: THREE.Material,
      prefix: string
    ): void => {
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        const w = r.gw * ts;
        const d = r.gd * ts;
        const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
        const cz = origin + (r.gz0 + r.gd * 0.5) * ts;

        this.addBoxCollider(`${prefix}_bed_${i}`, cx, bedY - 0.3, cz, w + 0.4, 0.3, d + 0.4, mat.campoFloor, {
          isBankWall: false,
          isLowProp: false,
          isWalkable: true,
          isFloor: true,
          registerArenaBox: true,
          district: 'canal',
          castShadow: false,
        });

        const waterGeo = this.trackGeo(new THREE.PlaneGeometry(w, d));
        waterGeo.rotateX(-Math.PI / 2);
        const waterMesh = new THREE.Mesh(waterGeo, waterMat);
        waterMesh.position.set(cx, canalWaterY, cz);
        this.rootGroup.add(waterMesh);
        this.waterMeshes.push({ mesh: waterMesh, baseY: canalWaterY, speed: 2.0, amp: 0.02 });
      }
    };

    const deepWaterMat = isVenice
      ? this.trackMat(
          new THREE.MeshBasicMaterial({
            color: 0x0b4f6c,
            transparent: true,
            opacity: 0.86,
          })
        )
      : mat.canalWater;

    const shallowRects = this.mergeRects(bp, (c, gx, gz) => isShallowWaterTile(c, gx, gz) || c === 'BARGE_BRIDGE');
    buildWaterRects(shallowRects, shallowBedY, mat.canalWater, 'wading_quay');

    const deepRects = this.mergeRects(bp, isDeepWaterTile);
    buildWaterRects(deepRects, deepBedY, deepWaterMat, 'deep_canal');

    // Istrian stone wading steps (CANAL_STEP) descending smoothly from bank (0.0m) into shallow canal (-0.38m)
    for (let gz = 0; gz < bp.gridSize; gz++) {
      for (let gx = 0; gx < bp.gridSize; gx++) {
        if (this.getTile(bp, gx, gz) !== 'CANAL_STEP') continue;
        const cx = this.tileCenterX(bp, gx);
        const cz = this.tileCenterZ(bp, gz);
        const canalEast = CANAL_OPEN_WATER_TILES.has(this.getTile(bp, gx + 1, gz));
        const canalWest = CANAL_OPEN_WATER_TILES.has(this.getTile(bp, gx - 1, gz));
        const dirSign = canalEast ? 1 : canalWest ? -1 : 1;

        // Upper step on bank half (top = -0.18m), lower step on canal half (top = -0.30m)
        const stepW = ts * 0.52;
        this.addBoxCollider(`canal_step_hi_${gx}_${gz}`, cx - dirSign * ts * 0.25, -0.38, cz, stepW, 0.2, ts, mat.istrian, {
          isBankWall: false,
          isLowProp: true,
          isWalkable: true,
          district: 'canal',
          castShadow: false,
        });
        this.addBoxCollider(`canal_step_lo_${gx}_${gz}`, cx + dirSign * ts * 0.25, -0.38, cz, stepW, 0.1, ts, mat.istrian, {
          isBankWall: false,
          isLowProp: true,
          isWalkable: true,
          district: 'canal',
          castShadow: false,
        });
      }
    }

    // Canal HazardZones ONLY on DEEP_CANAL (or CANAL) tiles (Wading Quay is safe shallow water)
    const canalHazardRects = this.mergeRects(bp, (c) => c === 'DEEP_CANAL' || c === 'CANAL');
    for (let i = 0; i < canalHazardRects.length; i++) {
      const r = canalHazardRects[i];
      const minX = origin + r.gx0 * ts;
      const maxX = minX + r.gw * ts;
      const minZ = origin + r.gz0 * ts;
      const maxZ = minZ + r.gd * ts;
      this.colliderSet.hazardZones?.push({
        id: `hazard_canal_${i}`,
        kind: 'canal_water',
        bounds: new THREE.Box3(
          new THREE.Vector3(minX, -2.0, minZ),
          new THREE.Vector3(maxX, 0.2, maxZ)
        ),
      });
    }

    // Istrian stone canal-edge curb strips (flush 0.06m visual strips, ZERO toe-snag) + Venetian Paline poles
    const palinePoleGeo = isVenice ? this.trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 2.35, 8)) : null;
    const palineCapGeo = isVenice ? this.trackGeo(new THREE.SphereGeometry(0.13, 8, 6)) : null;
    const palineRedMat = isVenice ? this.trackMat(new THREE.MeshLambertMaterial({ color: 0xb91c1c })) : null;
    const palineBlueMat = isVenice ? this.trackMat(new THREE.MeshLambertMaterial({ color: 0x1d4ed8 })) : null;

    for (let gz = 0; gz < bp.gridSize; gz++) {
      for (let gx = 0; gx < bp.gridSize; gx++) {
        if (!isCanalBedTile(this.getTile(bp, gx, gz), gx, gz)) continue;
        const cx = this.tileCenterX(bp, gx);
        const cz = this.tileCenterZ(bp, gz);
        const dirs: Array<[number, number, number, number, number, number]> = [
          [-1, 0, cx - ts * 0.5 - 0.16, cz, 0.32, ts],
          [1, 0, cx + ts * 0.5 + 0.16, cz, 0.32, ts],
          [0, -1, cx, cz - ts * 0.5 - 0.16, ts, 0.32],
          [0, 1, cx, cz + ts * 0.5 + 0.16, ts, 0.32],
        ];
        for (const [dx, dz, sx, sz, sw, sd] of dirs) {
          const nb = this.getTile(bp, gx + dx, gz + dz);
          if (LAND_FLOOR_TILES.has(nb) && !WALL_TILES.has(nb)) {
            const curb = new THREE.Mesh(this.getBoxGeo(sw, 0.06, sd), mat.istrian);
            curb.position.set(sx, 0.01, sz);
            curb.receiveShadow = true;
            this.rootGroup.add(curb);

            if (
              isVenice &&
              palinePoleGeo &&
              palineCapGeo &&
              palineRedMat &&
              palineBlueMat &&
              dx !== 0 &&
              gz % 4 === 2
            ) {
              const poleX = cx + dx * (ts * 0.5 - 0.35);
              const pole = new THREE.Mesh(
                palinePoleGeo,
                (gz + gx) % 2 === 0 ? palineRedMat : palineBlueMat
              );
              pole.position.set(poleX, 0.72, cz);
              pole.castShadow = true;
              const stripeBand = new THREE.Mesh(this.getBoxGeo(0.24, 0.35, 0.24), mat.istrian);
              stripeBand.position.set(poleX, 1.15, cz);
              const cap = new THREE.Mesh(palineCapGeo, mat.istrian);
              cap.position.set(poleX, 1.9, cz);
              this.rootGroup.add(pole, stripeBand, cap);
            }
          }
        }
      }
    }

    // 3. Metro updraft pits (Paris)
    const metroRects = this.mergeRects(bp, (c) => c === 'METRO_PIT');
    for (let i = 0; i < metroRects.length; i++) {
      const r = metroRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      this.addBoxCollider(`metro_pit_floor_${i}`, cx, -1.2, cz, w, 0.3, d, mat.zincMansard, {
        isBankWall: false,
        isLowProp: false,
        isWalkable: true,
        district: 'canal',
      });
      this.colliderSet.hazardZones?.push({
        id: `hazard_metro_${i}`,
        kind: 'metro_updraft',
        bounds: new THREE.Box3(
          new THREE.Vector3(cx - w * 0.5, -3.0, cz - d * 0.5),
          new THREE.Vector3(cx + w * 0.5, 3.8, cz + d * 0.5)
        ),
        updraftVelY: 13.5,
      });
      for (let k = 0; k < 4; k++) {
        const ribbon = new THREE.Mesh(this.getBoxGeo(0.12, 0.9, 0.12), mat.windRibbon);
        const rx = cx + ((k % 2) - 0.5) * (w * 0.45);
        const rz = cz + (Math.floor(k / 2) - 0.5) * (d * 0.45);
        ribbon.position.set(rx, -0.4, rz);
        this.rootGroup.add(ribbon);
        this.updraftRibbons.push({ mesh: ribbon, baseX: rx, baseY: -0.6, baseZ: rz });
      }
    }

    // 4. Rooftop abyss drops (Cathedral)
    const abyssRects = this.mergeRects(bp, (c) => c === 'ABYSS_DROP');
    for (let i = 0; i < abyssRects.length; i++) {
      const r = abyssRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      this.colliderSet.hazardZones?.push({
        id: `hazard_abyss_${i}`,
        kind: 'rooftop_abyss',
        bounds: new THREE.Box3(
          new THREE.Vector3(cx - w * 0.5, -20.0, cz - d * 0.5),
          new THREE.Vector3(cx + w * 0.5, -1.0, cz + d * 0.5)
        ),
      });
      const mistGeo = this.trackGeo(new THREE.PlaneGeometry(w, d));
      mistGeo.rotateX(-Math.PI / 2);
      const mist = new THREE.Mesh(mistGeo, mat.abyssMist);
      mist.position.set(cx, -7.5, cz);
      this.rootGroup.add(mist);
    }
  }

  private buildWallsAndElevated(bp: WorldGridBlueprint, mat: WorldMaterials): void {
    const ts = bp.tileSize;
    const origin = this.gridOrigin(bp);

    const isVenice = bp.id === 'venice';
    const wallColHeight = isVenice ? 4.4 : 8.2;

    // 1. Merged smooth butter-wall colliders for CALLE_WALL & MANSARD_WALL
    // In Venice, use deterministic VenicePrefabs (plinth + facade + cornice + roof + collider)
    if (isVenice) {
      const vCtx = this.createVenicePrefabContext(bp, mat);
      for (let gz = 0; gz < bp.gridSize; gz++) {
        for (let gx = 0; gx < bp.gridSize; gx++) {
          const code = this.getTile(bp, gx, gz);
          if (WALL_TILES.has(code)) {
            buildPalazzoWall(vCtx, gx, gz, wallColHeight, this.inferDistrict(bp, gx, gz, code));
          } else if (code === 'CORNER_PILLAR') {
            buildRicochetPillar(vCtx, gx, gz, wallColHeight, this.inferDistrict(bp, gx, gz, code));
          } else if (STAIR_TILES.has(code)) {
            const dir = code === 'STAIR_N' ? 'N' : code === 'STAIR_S' ? 'S' : code === 'STAIR_E' ? 'E' : 'W';
            buildStairFlight(vCtx, gx, gz, dir, 2.8);
          }
        }
      }
    } else {
      const wallRects = this.mergeRects(bp, (c) => WALL_TILES.has(c));
    for (let i = 0; i < wallRects.length; i++) {
      const r = wallRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      this.addBoxCollider(`wall_col_${i}`, cx, 0, cz, w, wallColHeight, d, mat.proxy, {
        isBankWall: true,
        isLowProp: false,
        isWalkable: isVenice,
        district: this.inferDistrict(bp, r.gx0, r.gz0, 'CALLE_WALL'),
        castShadow: false,
        receiveShadow: false,
      });
    }

    // Visual palazzi / mansard facades per wall tile (all trims strictly at y >= 2.6m!)
    const wallPalettes = [mat.plasterGold, mat.plasterTerracotta, mat.plasterOchre, mat.plasterCream];
    for (let gz = 0; gz < bp.gridSize; gz++) {
      for (let gx = 0; gx < bp.gridSize; gx++) {
        const code = this.getTile(bp, gx, gz);
        if (!WALL_TILES.has(code)) continue;
        const cx = this.tileCenterX(bp, gx);
        const cz = this.tileCenterZ(bp, gz);
        const hash = (gx * 73856093) ^ (gz * 19349663);
        const height = isVenice ? 4.05 : 7.4 + (Math.abs(hash) % 3) * 0.9;
        const isMansard = code === 'MANSARD_WALL';
        const facadeMat = isMansard
          ? mat.haussmann
          : wallPalettes[Math.abs(hash) % wallPalettes.length];

        const body = new THREE.Mesh(this.getBoxGeo(ts, height, ts), facadeMat);
        body.position.set(cx, height * 0.5, cz);
        body.castShadow = true;
        body.receiveShadow = true;
        this.rootGroup.add(body);

        const roofMat = isMansard ? mat.zincMansard : mat.roofTile;
        const roofH = isMansard ? 1.4 : isVenice ? 0.35 : 0.45;
        const roof = new THREE.Mesh(this.getBoxGeo(ts + 0.22, roofH, ts + 0.22), roofMat);
        roof.position.set(cx, height + roofH * 0.5, cz);
        roof.castShadow = true;
        roof.receiveShadow = true;
        this.rootGroup.add(roof);

        // Upper-floor shutters & flower boxes ONLY on open faces, strictly y >= 2.6m
        const faces: Array<[number, number, number, number, number]> = [
          [0, -1, cx, cz - ts * 0.5 - 0.06, 0],
          [0, 1, cx, cz + ts * 0.5 + 0.06, Math.PI],
          [-1, 0, cx - ts * 0.5 - 0.06, cz, Math.PI / 2],
          [1, 0, cx + ts * 0.5 + 0.06, cz, -Math.PI / 2],
        ];
        for (const [dx, dz, fx, fz, rotY] of faces) {
          const nb = this.getTile(bp, gx + dx, gz + dz);
          if (WALL_TILES.has(nb)) continue;
          const decorGroup = new THREE.Group();
          decorGroup.position.set(fx, 0, fz);
          decorGroup.rotation.y = rotY;

          const cornice = new THREE.Mesh(this.getBoxGeo(ts, 0.14, 0.14), mat.istrian);
          cornice.position.set(0, 2.55, 0);
          const winGlass = new THREE.Mesh(this.getBoxGeo(0.95, 1.05, 0.06), mat.windowGlass);
          winGlass.position.set(0, 3.35, 0);
          const shutterL = new THREE.Mesh(this.getBoxGeo(0.38, 1.05, 0.08), mat.shutter);
          shutterL.position.set(-0.68, 3.35, 0.02);
          const shutterR = new THREE.Mesh(this.getBoxGeo(0.38, 1.05, 0.08), mat.shutter);
          shutterR.position.set(0.68, 3.35, 0.02);
          const planter = new THREE.Mesh(this.getBoxGeo(1.08, 0.2, 0.22), mat.flowerBox);
          planter.position.set(0, 2.75, 0.08);
          const bush = new THREE.Mesh(this.getBoxGeo(0.96, 0.18, 0.18), mat.foliage);
          bush.position.set(0, 2.9, 0.08);
          const bloom = new THREE.Mesh(this.getBoxGeo(0.3, 0.11, 0.14), mat.blossom);
          bloom.position.set(0.18, 3.0, 0.1);
          decorGroup.add(cornice, winGlass, shutterL, shutterR, planter, bush, bloom);
          this.rootGroup.add(decorGroup);
        }
      }
    }
    }

    // 1b. Solid Istrian stone CORNER_PILLAR at marked intersections for Charged Railgun ricochets (non-Venice fallback)
    if (!isVenice) {
    for (let gz = 0; gz < bp.gridSize; gz++) {
      for (let gx = 0; gx < bp.gridSize; gx++) {
        if (this.getTile(bp, gx, gz) !== 'CORNER_PILLAR') continue;
        const cx = this.tileCenterX(bp, gx);
        const cz = this.tileCenterZ(bp, gz);
        this.addBoxCollider(`corner_pillar_${gx}_${gz}`, cx, 0, cz, 1.5, wallColHeight, 1.5, mat.istrian, {
          isBankWall: true,
          isLowProp: false,
          isWalkable: isVenice,
          district: this.inferDistrict(bp, gx, gz, 'CORNER_PILLAR'),
        });
        const cap = new THREE.Mesh(this.getBoxGeo(1.82, 0.28, 1.82), mat.plasterCream);
        cap.position.set(cx, wallColHeight + 0.14, cz);
        this.rootGroup.add(cap);
      }
    }
    }

    // 2. LOGGIA_BALCONY & ROOF_TERRACE: Open ground colonnade + walkable 2.8m rooftop terraces
    const terraceRects = this.mergeRects(bp, (c) => c === 'LOGGIA_BALCONY' || c === 'ROOF_TERRACE');
    for (let i = 0; i < terraceRects.length; i++) {
      const r = terraceRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      const deckTop = 2.8;
      const deckThick = 0.32;

      this.addBoxCollider(`terrace_deck_${i}`, cx, deckTop - deckThick, cz, w, deckThick, d, mat.istrian, {
        isBankWall: true,
        isLowProp: false,
        isWalkable: true,
        district: 'rooftops',
        geoOverride: this.createScaledBoxGeo(w, deckThick, d, 28),
      });

      // Slender perimeter colonnade pillars along edges so ground floor stays open
      const stepX = Math.max(1, r.gw);
      const stepZ = Math.max(1, r.gd);
      for (let dz = 0; dz <= stepZ; dz += 2) {
        const pz = origin + (r.gz0 + Math.min(dz, stepZ)) * ts + (dz === stepZ ? -0.32 : 0.32);
        const pxL = origin + r.gx0 * ts + 0.32;
        const pxR = origin + (r.gx0 + stepX) * ts - 0.32;
        this.addBoxCollider(`terrace_pier_l_${i}_${dz}`, pxL, 0, pz, 0.44, deckTop - deckThick, 0.44, mat.istrian, {
          isBankWall: true,
          isLowProp: false,
          isWalkable: false,
          district: 'rooftops',
        });
        this.addBoxCollider(`terrace_pier_r_${i}_${dz}`, pxR, 0, pz, 0.44, deckTop - deckThick, 0.44, mat.istrian, {
          isBankWall: true,
          isLowProp: false,
          isWalkable: false,
          district: 'rooftops',
        });
      }

      // Warm terracotta & Istrian cornice trim around deck edge (visual only)
      const trim = new THREE.Mesh(this.getBoxGeo(w + 0.14, 0.14, d + 0.14), mat.plasterCream);
      trim.position.set(cx, deckTop - deckThick + 0.08, cz);
      this.rootGroup.add(trim);
    }

    // 2b. Walkable Istrian stone staircases (STAIR_N / STAIR_S / STAIR_E / STAIR_W) rising 0 -> 2.8m
    if (!isVenice) {
    for (let gz = 0; gz < bp.gridSize; gz++) {
      for (let gx = 0; gx < bp.gridSize; gx++) {
        const code = this.getTile(bp, gx, gz);
        if (!STAIR_TILES.has(code)) continue;
        const cx = this.tileCenterX(bp, gx);
        const cz = this.tileCenterZ(bp, gz);
        const steps = 14;
        const targetH = 2.8;
        const stepH = targetH / steps;
        const stepRun = ts / steps;
        const alongZ = code === 'STAIR_N' || code === 'STAIR_S';
        const climbDir = code === 'STAIR_S' || code === 'STAIR_E' ? 1 : -1;

        for (let s = 0; s < steps; s++) {
          const topY = (s + 1) * stepH;
          const yBot = Math.max(0, topY - 0.28);
          const off = climbDir * (-ts * 0.5 + (s + 0.5) * stepRun);
          const sx = alongZ ? cx : cx + off;
          const sz = alongZ ? cz + off : cz;
          const sw = alongZ ? ts - 0.24 : stepRun + 0.04;
          const sd = alongZ ? stepRun + 0.04 : ts - 0.24;
          this.addBoxCollider(`stair_${gx}_${gz}_${s}`, sx, yBot, sz, sw, topY - yBot, sd, mat.istrian, {
            isBankWall: false,
            isLowProp: true,
            isWalkable: true,
            district: 'rooftops',
            castShadow: false,
          });
        }
      }
    }
    }

    // 3. FLYING_BUTTRESS & BELL_TOWER (World 3 Cathedral tiles)
    const buttressRects = this.mergeRects(bp, (c) => c === 'FLYING_BUTTRESS');
    for (let i = 0; i < buttressRects.length; i++) {
      const r = buttressRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      this.addBoxCollider(`buttress_deck_${i}`, cx, 2.35, cz, w, 0.45, d, mat.istrian, {
        isBankWall: true,
        isLowProp: false,
        isWalkable: true,
        district: 'rooftops',
      });
      this.addBoxCollider(`buttress_pier_${i}`, cx, 0, cz, 0.9, 2.35, 0.9, mat.istrian, {
        isBankWall: true,
        isLowProp: false,
        isWalkable: false,
        district: 'rooftops',
      });
    }

    for (let gz = 0; gz < bp.gridSize; gz++) {
      for (let gx = 0; gx < bp.gridSize; gx++) {
        const code = this.getTile(bp, gx, gz);
        const cx = this.tileCenterX(bp, gx);
        const cz = this.tileCenterZ(bp, gz);
        if (code === 'BELL_TOWER') {
          this.addBoxCollider(`bell_tower_base_${gx}_${gz}`, cx, 0, cz, ts, 4.2, ts, mat.istrian, {
            isBankWall: true,
            isLowProp: false,
            isWalkable: true,
            district: 'rooftops',
          });
          const spire = new THREE.Mesh(this.getBoxGeo(ts * 0.55, 6.0, ts * 0.55), mat.zincMansard);
          spire.position.set(cx, 7.2, cz);
          this.rootGroup.add(spire);
        } else if (code === 'WELLHEAD') {
          this.addBoxCollider(`wellhead_${gx}_${gz}`, cx, 0, cz, 1.7, 1.05, 1.7, mat.istrian, {
            isBankWall: true,
            isLowProp: true,
            isWalkable: true,
            district: 'plaza',
          });
          const basin = new THREE.Mesh(
            this.trackGeo(new THREE.CylinderGeometry(0.92, 0.86, 1.02, 8)),
            mat.istrian
          );
          basin.position.set(cx, 0.52, cz);
          basin.castShadow = true;
          const postL = new THREE.Mesh(this.getBoxGeo(0.08, 1.55, 0.08), mat.iron);
          postL.position.set(cx - 0.72, 1.82, cz);
          const postR = new THREE.Mesh(this.getBoxGeo(0.08, 1.55, 0.08), mat.iron);
          postR.position.set(cx + 0.72, 1.82, cz);
          const archBar = new THREE.Mesh(this.getBoxGeo(1.56, 0.1, 0.1), mat.iron);
          archBar.position.set(cx, 2.58, cz);
          this.rootGroup.add(basin, postL, postR, archBar);
        }
      }
    }
  }

  private buildBridgesAndPads(bp: WorldGridBlueprint, mat: WorldMaterials): void {
    const ts = bp.tileSize;
    const origin = this.gridOrigin(bp);

    // 1. RIALTO_BRIDGE + ARCH_CHANDELIER
    const rialtoRects = this.mergeRects(bp, (c) => c === 'RIALTO_BRIDGE' || c === 'ARCH_CHANDELIER');
    for (let i = 0; i < rialtoRects.length; i++) {
      const r = rialtoRects[i];
      const alongX = r.gw >= r.gd;
      const spanTiles = alongX ? r.gw : r.gd;
      const spanLen = spanTiles * ts;
      const crossLen = (alongX ? r.gd : r.gw) * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;

      if (bp.id === 'venice') {
        buildArchedBridge(
          this.createVenicePrefabContext(bp, mat),
          r.gx0,
          r.gz0,
          r.gx0 + r.gw - 1,
          r.gz0 + r.gd - 1
        );
      } else {
        // Smooth ~0.85m steps rising 0.0 -> 1.6m (step height <= 0.14m -> silky smooth walking)
        const stepCount = Math.max(8, Math.round(spanLen * 1.15));
      const stepWidth = spanLen / stepCount;
      const peakSteps = stepCount * 0.5;
      for (let s = 0; s < stepCount; s++) {
        const distFromEdge = Math.min(s + 1, stepCount - s);
        const t = Math.min(1, distFromEdge / Math.max(1, peakSteps - 0.5));
        const topY = Math.round(t * 1.6 * 100) / 100;
        const isOverCenter = t > 0.45;
        const yBottom = isOverCenter ? Math.max(0.25, topY - 0.48) : 0;
        const h = topY - yBottom;
        const offset = -spanLen * 0.5 + (s + 0.5) * stepWidth;
        const sx = alongX ? cx + offset : cx;
        const sz = alongX ? cz : cz + offset;
        const sw = alongX ? stepWidth + 0.02 : crossLen;
        const sd = alongX ? crossLen : stepWidth + 0.02;
        this.addBoxCollider(`rialto_step_${i}_${s}`, sx, yBottom, sz, sw, h, sd, mat.istrian, {
          isBankWall: true,
          isLowProp: true,
          isWalkable: true,
          isBridge: true,
          district: 'canal',
          castShadow: false,
        });
      }
      }

      // Side arcade pillars + high open portico roof beams (y = 5.45m -> zero jump/flap bonk!)
      const sideOffset = crossLen * 0.5 - 0.35;
      const pillarPositions = [-spanLen * 0.28, -spanLen * 0.1, spanLen * 0.1, spanLen * 0.28];
      for (let p = 0; p < pillarPositions.length; p++) {
        const alongOff = pillarPositions[p];
        const pxA = alongX ? cx + alongOff : cx - sideOffset;
        const pzA = alongX ? cz - sideOffset : cz + alongOff;
        const pxB = alongX ? cx + alongOff : cx + sideOffset;
        const pzB = alongX ? cz + sideOffset : cz + alongOff;
        this.addBoxCollider(`rialto_pillar_a_${i}_${p}`, pxA, 0.9, pzA, 0.46, 4.6, 0.46, mat.istrian, {
          isBankWall: true,
          isLowProp: false,
          isWalkable: false,
          district: 'canal',
        });
        this.addBoxCollider(`rialto_pillar_b_${i}_${p}`, pxB, 0.9, pzB, 0.46, 4.6, 0.46, mat.istrian, {
          isBankWall: true,
          isLowProp: false,
          isWalkable: false,
          district: 'canal',
        });
      }

      // Walkable Rialto Side Portico Roofs (y = 5.5m) keeping center lane sky-open!
      const roofLen = spanLen * 0.62;
      const sideStrip = 2.0;
      const stripOff = crossLen * 0.5 - sideStrip * 0.5;
      this.addBoxCollider(
        `rialto_roof_a_${i}`,
        alongX ? cx : cx - stripOff,
        5.45,
        alongX ? cz - stripOff : cz,
        alongX ? roofLen : sideStrip,
        0.32,
        alongX ? sideStrip : roofLen,
        mat.istrian,
        {
          isBankWall: true,
          isLowProp: false,
          isWalkable: true,
          district: 'rooftops',
        }
      );
      this.addBoxCollider(
        `rialto_roof_b_${i}`,
        alongX ? cx : cx + stripOff,
        5.45,
        alongX ? cz + stripOff : cz,
        alongX ? roofLen : sideStrip,
        0.32,
        alongX ? sideStrip : roofLen,
        mat.istrian,
        {
          isBankWall: true,
          isLowProp: false,
          isWalkable: true,
          district: 'rooftops',
        }
      );
      // Central decorative keystone arch beam high overhead at y = 5.9m
      const archRing = new THREE.Mesh(
        this.getBoxGeo(alongX ? 1.4 : crossLen, 0.35, alongX ? crossLen : 1.4),
        mat.istrian
      );
      archRing.position.set(cx, 5.9, cz);
      this.rootGroup.add(archRing);

      // Sculpted Istrian balustrade ledges along the canal span (walkable perch + clean edge guard)
      const railSpan = Math.max(4, spanLen * 0.58);
      const railW = alongX ? railSpan : 0.65;
      const railD = alongX ? 0.65 : railSpan;
      this.addBoxCollider(
        `rialto_parapet_a_${i}`,
        alongX ? cx : cx - sideOffset,
        1.35,
        alongX ? cz - sideOffset : cz,
        railW,
        0.7,
        railD,
        mat.istrian,
        { isBankWall: false, isLowProp: true, isWalkable: true, isBridge: true, district: 'canal' }
      );
      this.addBoxCollider(
        `rialto_parapet_b_${i}`,
        alongX ? cx : cx + sideOffset,
        1.35,
        alongX ? cz + sideOffset : cz,
        railW,
        0.7,
        railD,
        mat.istrian,
        { isBankWall: false, isLowProp: true, isWalkable: true, isBridge: true, district: 'canal' }
      );

      // Decorative Rialto center stone plinth under the Murano Chandelier (walkable low perch)
      if (bp.id === 'venice') {
        this.addBoxCollider(`rialto_plinth_${i}`, cx, 1.55, cz - 1.3, 2.4, 0.48, 1.6, mat.istrian, {
          isBankWall: false,
          isLowProp: true,
          isWalkable: true,
          isBridge: true,
          district: 'canal',
        });
      }
    }

    // 2. BARGE_BRIDGE: Walkable flat cargo barge spanning canal cleanly at y = 0.0m
    const bargeRects = this.mergeRects(bp, (c) => c === 'BARGE_BRIDGE');
    for (let i = 0; i < bargeRects.length; i++) {
      const r = bargeRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      this.addBoxCollider(`barge_deck_${i}`, cx, -0.45, cz, w, 0.45, d, mat.woodCrate, {
        isBankWall: true,
        isLowProp: false,
        isWalkable: true,
        isFloor: true,
        registerArenaBox: true,
        district: 'canal',
        geoOverride: this.createScaledBoxGeo(w, 0.45, d, 24),
      });
      // Subtle timber gunwales on N/S visual sides (zero collision snag)
      const trimN = new THREE.Mesh(this.getBoxGeo(w, 0.14, 0.22), mat.bronze);
      trimN.position.set(cx, 0.05, cz - d * 0.5 + 0.11);
      const trimS = new THREE.Mesh(this.getBoxGeo(w, 0.14, 0.22), mat.bronze);
      trimS.position.set(cx, 0.05, cz + d * 0.5 - 0.11);
      this.rootGroup.add(trimN, trimS);
    }

    // 3. Per-tile GONDOLA_PAD, MARKET_AWNING, CREPE_CART
    for (let gz = 0; gz < bp.gridSize; gz++) {
      for (let gx = 0; gx < bp.gridSize; gx++) {
        const code = this.getTile(bp, gx, gz);
        const cx = this.tileCenterX(bp, gx);
        const cz = this.tileCenterZ(bp, gz);

        if (code === 'GONDOLA_PAD') {
          this.buildGondolaPad(`gondola_${gx}_${gz}`, cx, cz, (gx + gz) * 0.8, mat);
        } else if (code === 'MARKET_AWNING' || code === 'CREPE_CART') {
          if (bp.id === 'venice' && code === 'MARKET_AWNING') {
            buildMarketAwning(this.createVenicePrefabContext(bp, mat), gx, gz, 0);
          } else {
            const isCrepe = code === 'CREPE_CART';
            const awningMat = isCrepe
              ? mat.awningTeal
              : (gx + gz) % 2 === 0
                ? mat.awningRed
                : mat.awningOlive;
            this.buildMarketAwning(`awning_${gx}_${gz}`, cx, cz, awningMat, mat, isCrepe);
          }
        }
      }
    }
  }

  private buildGondolaPad(
    id: string,
    cx: number,
    cz: number,
    phase: number,
    mat: WorldMaterials
  ): void {
    const visual = new THREE.Group();
    visual.position.set(cx, -0.14, cz);

    const hull = new THREE.Mesh(this.getBoxGeo(2.0, 0.42, 3.6), mat.gondolaHull);
    hull.castShadow = true;
    const cushion = new THREE.Mesh(this.getBoxGeo(1.3, 0.16, 1.5), mat.gondolaVelvet);
    cushion.position.set(0, 0.24, 0);
    const prow = new THREE.Mesh(this.getBoxGeo(0.12, 0.72, 0.45), mat.istrian);
    prow.position.set(0, 0.44, -1.72);
    const stern = new THREE.Mesh(this.getBoxGeo(0.16, 0.48, 0.35), mat.brass);
    stern.position.set(0, 0.34, 1.72);
    visual.add(hull, cushion, prow, stern);
    this.rootGroup.add(visual);

    this.gondolaAnims.push({ group: visual, baseY: -0.14, phase });
    this.awningAnims.set(id, { id, visualGroup: visual, baseY: -0.14, bounceAnim: 0 });

    this.addBoxCollider(id, cx, -0.35, cz, 3.5, 0.48, 3.6, mat.proxy, {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      isBouncePad: true,
      bounceVelocity: GameConfig.player.awningBounceVelY * 1.05,
      district: 'canal',
      castShadow: false,
      receiveShadow: false,
    });
  }

  private buildMarketAwning(
    id: string,
    cx: number,
    cz: number,
    awningMat: THREE.Material,
    mat: WorldMaterials,
    isCrepe: boolean
  ): void {
    // Open-frame Venetian market stall: low walkable counter + slender posts + bouncy striped canopy
    this.addBoxCollider(`${id}_counter`, cx, 0, cz, 1.85, 0.88, 2.1, isCrepe ? mat.haussmann : mat.woodCrate, {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      district: 'market',
    });

    const postOffsets: Array<[number, number]> = [
      [-1.75, -1.75],
      [1.75, -1.75],
      [-1.75, 1.75],
      [1.75, 1.75],
    ];
    for (const [px, pz] of postOffsets) {
      const post = new THREE.Mesh(this.getBoxGeo(0.14, 2.35, 0.14), mat.woodCrate);
      post.position.set(cx + px, 1.175, cz + pz);
      post.castShadow = true;
      this.rootGroup.add(post);
    }

    const visual = new THREE.Group();
    visual.position.set(cx, 2.35, cz);
    const canopy = new THREE.Mesh(this.getBoxGeo(3.92, 0.24, 3.92), awningMat);
    canopy.position.set(0, 0.12, 0);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    const brassRim = new THREE.Mesh(this.getBoxGeo(3.98, 0.08, 3.98), mat.brass);
    brassRim.position.set(0, 0.04, 0);
    visual.add(canopy, brassRim);
    this.rootGroup.add(visual);

    this.awningAnims.set(id, { id, visualGroup: visual, baseY: 2.35, bounceAnim: 0 });

    this.addBoxCollider(id, cx, 2.35, cz, 3.94, 0.26, 3.94, mat.proxy, {
      isBankWall: false,
      isLowProp: false,
      isWalkable: true,
      isBouncePad: true,
      bounceVelocity: GameConfig.player.awningBounceVelY,
      district: 'market',
      castShadow: false,
      receiveShadow: false,
    });
  }

  private buildProps(bp: WorldGridBlueprint, mat: WorldMaterials): void {
    for (let i = 0; i < bp.props.length; i++) {
      const p = bp.props[i];
      const wx = this.tileCenterX(bp, p.gx);
      const wz = this.tileCenterZ(bp, p.gz);
      const district = this.inferDistrict(bp, p.gx, p.gz, this.getTile(bp, p.gx, p.gz));

      if (p.kind === 'chandelier') {
        this.addMuranoChandelier(p, wx, wz, district, mat);
      } else if (p.kind === 'guild_sign') {
        this.addGuildSign(p, wx, wz, district, mat);
      } else if (p.kind === 'bronze_bell') {
        this.addBronzeBell(p, wx, wz, district, mat);
      } else if (p.kind === 'fizz_cooler') {
        this.addFizzCooler(p.id, wx, p.y, wz, mat);
      }
    }
  }

  private addMuranoChandelier(
    p: WorldPropPlacement,
    wx: number,
    wz: number,
    district: DistrictId,
    mat: WorldMaterials
  ): void {
    const clusterY = THREE.MathUtils.clamp(p.y - 1.35, 3.4, 4.2);
    const hangAnchorY = Math.max(clusterY + 1.15, p.y);
    const chainLen = Math.max(0.5, hangAnchorY - clusterY);

    // Overhead wrought-iron suspension crossbeam at hangAnchorY (visual only)
    const crossWire = new THREE.Mesh(this.getBoxGeo(4.2, 0.08, 0.08), mat.iron);
    crossWire.position.set(wx, hangAnchorY, wz);
    this.rootGroup.add(crossWire);

    const anchor = new THREE.Group();
    anchor.position.set(wx, hangAnchorY, wz);
    const pivot = new THREE.Group();

    const chain = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.04, 0.04, chainLen, 6)),
      mat.gold
    );
    chain.position.set(0, -chainLen * 0.5, 0);
    pivot.add(chain);

    const crystalCluster = new THREE.Group();
    crystalCluster.position.set(0, -chainLen, 0);

    const core = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.45, 0)), mat.murano);
    crystalCluster.add(core);

    const ring = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.75, 0.05, 6, 14)), mat.gold);
    ring.rotation.x = Math.PI / 2;
    crystalCluster.add(ring);

    for (let a = 0; a < 6; a++) {
      const ang = (a / 6) * Math.PI * 2;
      const arm = new THREE.Mesh(this.getBoxGeo(0.12, 0.08, 0.8), mat.gold);
      arm.position.set(Math.sin(ang) * 0.4, 0.05, Math.cos(ang) * 0.4);
      arm.rotation.y = ang;
      const drop = new THREE.Mesh(
        this.trackGeo(new THREE.OctahedronGeometry(0.19, 0)),
        mat.crystalColors[a % mat.crystalColors.length]
      );
      drop.position.set(Math.sin(ang) * 0.78, -0.18, Math.cos(ang) * 0.78);
      crystalCluster.add(arm, drop);
    }

    pivot.add(crystalCluster);
    anchor.add(pivot);
    this.rootGroup.add(anchor);

    const hitCol = new THREE.Mesh(this.getBoxGeo(1.75, 1.35, 1.75), mat.proxy);
    hitCol.position.set(wx, clusterY, wz);
    this.rootGroup.add(hitCol);

    this.registerCollider(hitCol, {
      isFloor: false,
      isBankWall: true,
      isLowProp: false,
      isWalkable: false,
      isTavernSign: true,
      tavernSignId: p.id,
      targetPropKind: 'chandelier',
      targetPropId: p.id,
      district,
      colliderId: p.id,
    });

    const centerPos = new THREE.Vector3(wx, clusterY, wz);
    const publicEntry: TargetPropRecord = {
      id: p.id,
      kind: 'chandelier',
      position: centerPos,
      brokenCooldown: 0,
      getTarget: (): ProjectileTarget => ({
        id: p.id,
        mesh: hitCol,
        getTargetCenter: (out: THREE.Vector3) => out.copy(centerPos),
        isAlive: () => publicEntry.brokenCooldown <= 0,
        onHit: (): DamageResult => {
          const outcome = this.triggerTargetPropHit(p.id);
          return {
            killed: Boolean(outcome?.triggered),
            armorBroken: Boolean(outcome?.triggered),
          };
        },
      }),
    };

    this.targetProps.push(publicEntry);
    this.swingProps.set(p.id, {
      id: p.id,
      kind: 'chandelier',
      pivot,
      swingAngle: 0,
      swingVel: 0,
      colliderMesh: hitCol,
      breakableGroup: crystalCluster,
      publicEntry,
    });
  }

  private addGuildSign(
    p: WorldPropPlacement,
    wx: number,
    wz: number,
    district: DistrictId,
    mat: WorldMaterials
  ): void {
    const yaw = p.yaw ?? Math.PI * 0.25;
    const centerY = Math.max(1.95, p.y);

    const anchor = new THREE.Group();
    anchor.position.set(wx, centerY + 0.72, wz);
    anchor.rotation.y = yaw;

    const topBar = new THREE.Mesh(this.getBoxGeo(2.3, 0.1, 0.1), mat.iron);
    anchor.add(topBar);

    const pivot = new THREE.Group();
    const frame = new THREE.Mesh(this.getBoxGeo(2.2, 1.32, 0.14), mat.copperTrim);
    frame.position.set(0, -0.72, 0);
    frame.castShadow = true;
    const face = new THREE.Mesh(this.getBoxGeo(1.98, 1.1, 0.18), mat.copperMirror);
    face.position.set(0, -0.72, 0);
    const plaque = new THREE.Mesh(this.getBoxGeo(0.32, 0.32, 0.2), mat.gold);
    plaque.position.set(0, -0.72, 0);
    plaque.rotation.z = Math.PI / 4;
    pivot.add(frame, face, plaque);
    anchor.add(pivot);
    this.rootGroup.add(anchor);

    const hitCol = new THREE.Mesh(this.getBoxGeo(2.25, 1.38, 0.32), mat.proxy);
    hitCol.position.set(wx, centerY, wz);
    hitCol.rotation.y = yaw;
    this.rootGroup.add(hitCol);

    this.registerCollider(hitCol, {
      isFloor: false,
      isBankWall: true,
      isLowProp: false,
      isWalkable: false,
      isTavernSign: true,
      tavernSignId: p.id,
      targetPropKind: 'guild_sign',
      targetPropId: p.id,
      district,
      colliderId: p.id,
    });

    const centerPos = new THREE.Vector3(wx, centerY, wz);
    const publicEntry: TargetPropRecord = {
      id: p.id,
      kind: 'guild_sign',
      position: centerPos,
      brokenCooldown: 0,
    };
    this.targetProps.push(publicEntry);
    this.swingProps.set(p.id, {
      id: p.id,
      kind: 'guild_sign',
      pivot,
      swingAngle: 0,
      swingVel: 0,
      colliderMesh: hitCol,
      publicEntry,
    });
  }

  private addBronzeBell(
    p: WorldPropPlacement,
    wx: number,
    wz: number,
    district: DistrictId,
    mat: WorldMaterials
  ): void {
    const bellY = Math.max(1.55, p.y);
    const frameTopY = bellY + 0.95;

    // Slender gallows frame straddling bell (visual posts kept light and narrow)
    const gallows = new THREE.Group();
    gallows.position.set(wx, 0, wz);
    const postL = new THREE.Mesh(this.getBoxGeo(0.1, frameTopY, 0.1), mat.iron);
    postL.position.set(-0.78, frameTopY * 0.5, 0);
    const postR = new THREE.Mesh(this.getBoxGeo(0.1, frameTopY, 0.1), mat.iron);
    postR.position.set(0.78, frameTopY * 0.5, 0);
    const cross = new THREE.Mesh(this.getBoxGeo(1.72, 0.12, 0.12), mat.iron);
    cross.position.set(0, frameTopY, 0);
    gallows.add(postL, postR, cross);
    this.rootGroup.add(gallows);

    const pivot = new THREE.Group();
    pivot.position.set(wx, frameTopY - 0.08, wz);

    const yoke = new THREE.Mesh(this.getBoxGeo(0.6, 0.14, 0.14), mat.woodCrate);
    yoke.position.set(0, -0.1, 0);
    const bellBody = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.24, 0.48, 0.72, 12)),
      mat.bronze
    );
    bellBody.position.set(0, -0.52, 0);
    bellBody.castShadow = true;
    const clapper = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.11, 8, 8)), mat.gold);
    clapper.position.set(0, -0.9, 0);
    pivot.add(yoke, bellBody, clapper);
    this.rootGroup.add(pivot);

    const hitCol = new THREE.Mesh(this.getBoxGeo(1.1, 1.05, 1.1), mat.proxy);
    hitCol.position.set(wx, bellY + 0.35, wz);
    this.rootGroup.add(hitCol);

    this.registerCollider(hitCol, {
      isFloor: false,
      isBankWall: true,
      isLowProp: false,
      isWalkable: false,
      isTavernSign: true,
      isStreetBumper: true,
      tavernSignId: p.id,
      targetPropKind: 'bronze_bell',
      targetPropId: p.id,
      district,
      colliderId: p.id,
    });

    const centerPos = new THREE.Vector3(wx, bellY + 0.35, wz);
    const publicEntry: TargetPropRecord = {
      id: p.id,
      kind: 'bronze_bell',
      position: centerPos,
      brokenCooldown: 0,
      getTarget: (): ProjectileTarget => ({
        id: p.id,
        mesh: hitCol,
        getTargetCenter: (out: THREE.Vector3) => out.copy(centerPos),
        isAlive: () => publicEntry.brokenCooldown <= 0,
        onHit: (): DamageResult => {
          const outcome = this.triggerTargetPropHit(p.id);
          return {
            killed: Boolean(outcome?.triggered),
            armorBroken: Boolean(outcome?.triggered),
          };
        },
      }),
    };

    this.targetProps.push(publicEntry);
    this.swingProps.set(p.id, {
      id: p.id,
      kind: 'bronze_bell',
      pivot,
      swingAngle: 0,
      swingVel: 0,
      colliderMesh: hitCol,
      publicEntry,
    });
  }

  private addFizzCooler(
    id: string,
    x: number,
    yBase: number,
    z: number,
    mat: WorldMaterials
  ): void {
    const coolerGroup = new THREE.Group();
    coolerGroup.name = id;
    coolerGroup.position.set(x, yBase, z);

    if (yBase > 0.05) {
      const stand = new THREE.Mesh(this.getBoxGeo(0.9, yBase, 0.9), mat.woodCrate);
      stand.position.y = -yBase * 0.5;
      coolerGroup.add(stand);
    }

    const crate = new THREE.Mesh(this.getBoxGeo(0.95, 0.62, 0.95), mat.woodCrate);
    crate.position.y = 0.31;
    crate.castShadow = true;
    crate.receiveShadow = true;

    const iceBed = new THREE.Mesh(this.getBoxGeo(0.84, 0.24, 0.84), mat.coolerIce);
    iceBed.position.y = 0.72;

    const bottleCluster = new THREE.Group();
    bottleCluster.position.y = 0.74;
    const bottleGeo = this.trackGeo(new THREE.CylinderGeometry(0.08, 0.09, 0.42, 8));
    const offsets: Array<[number, number]> = [
      [-0.18, -0.14],
      [0.18, -0.14],
      [0, 0.18],
    ];
    for (const [bx, bz] of offsets) {
      const bottle = new THREE.Mesh(bottleGeo, mat.coolerBottle);
      bottle.position.set(bx, 0.14, bz);
      bottleCluster.add(bottle);
    }

    const hitProxy = new THREE.Mesh(this.getBoxGeo(1.05, 1.05, 1.05), mat.proxy);
    hitProxy.position.y = 0.52;

    coolerGroup.add(crate, bottleCluster, iceBed, hitProxy);
    this.rootGroup.add(coolerGroup);
    this.bottleClusters.push(bottleCluster);

    const toy: FizzCoolerToy = {
      id,
      position: new THREE.Vector3(x, yBase + 0.55, z),
      mesh: coolerGroup,
      alive: true,
      respawnTimer: 0,
      explode() {
        if (!this.alive) return;
        this.alive = false;
        this.respawnTimer = GameConfig.combat.coolerRespawnSec;
        this.mesh.visible = false;
      },
      respawn() {
        this.alive = true;
        this.respawnTimer = 0;
        this.mesh.visible = true;
      },
      getTarget(onExplode: (cooler: FizzCoolerToy) => void): ProjectileTarget {
        return {
          id: this.id,
          mesh: hitProxy,
          getTargetCenter: (out: THREE.Vector3) => out.copy(this.position),
          isAlive: () => this.alive,
          onHit: (): DamageResult => {
            if (!this.alive) return { killed: false, armorBroken: false };
            this.explode();
            onExplode(this);
            return { killed: true, armorBroken: true };
          },
        };
      },
    };

    this.fizzCoolers.push(toy);
  }

  private buildPerimeterAndBackdrop(bp: WorldGridBlueprint, mat: WorldMaterials): void {
    const half = bp.halfSize;
    const size = half * 2;
    const ceilingY = GameConfig.arena.safetyCeilingY;

    // Safety ceiling + N/S/E/W perimeter containment walls
    this.addBoxCollider('safety_ceiling', 0, ceilingY, 0, size + 4, 1.5, size + 4, mat.proxy, {
      isBankWall: false,
      isLowProp: false,
      isWalkable: false,
      castShadow: false,
      receiveShadow: false,
    });

    const wallH = ceilingY + 2.0;
    this.addBoxCollider('perimeter_n', 0, -2, -half - 1.5, size + 6, wallH, 3.0, mat.proxy, {
      isBankWall: false,
      isLowProp: false,
      isWalkable: false,
      castShadow: false,
      receiveShadow: false,
    });
    this.addBoxCollider('perimeter_s', 0, -2, half + 1.5, size + 6, wallH, 3.0, mat.proxy, {
      isBankWall: false,
      isLowProp: false,
      isWalkable: false,
      castShadow: false,
      receiveShadow: false,
    });
    this.addBoxCollider('perimeter_w', -half - 1.5, -2, 0, 3.0, wallH, size + 6, mat.proxy, {
      isBankWall: false,
      isLowProp: false,
      isWalkable: false,
      castShadow: false,
      receiveShadow: false,
    });
    this.addBoxCollider('perimeter_e', half + 1.5, -2, 0, 3.0, wallH, size + 6, mat.proxy, {
      isBankWall: false,
      isLowProp: false,
      isWalkable: false,
      castShadow: false,
      receiveShadow: false,
    });

    // Wrought-iron low canal/street balustrades on open border edges for clean visual framing
    const lagoonSpan = Math.max(240, half * 3.5);
    const borderWaterGeo = this.trackGeo(new THREE.PlaneGeometry(lagoonSpan, lagoonSpan));
    borderWaterGeo.rotateX(-Math.PI / 2);
    const outerLagoon = new THREE.Mesh(borderWaterGeo, mat.canalWater);
    outerLagoon.position.set(0, bp.id === 'venice' ? -0.34 : -1.35, 0);
    this.rootGroup.add(outerLagoon);

    const skylineMats = [mat.plasterGold, mat.plasterTerracotta, mat.plasterOchre, mat.plasterCream];
    const borderSpan = Math.max(16, Math.round((half * 2) / 6));
    for (let i = -3; i <= 3; i++) {
      if (Math.abs(i) === 0 && bp.id === 'venice') continue;
      const offset = i * borderSpan;
      const h1 = 7.5 + (Math.abs(i) % 3) * 2.1;
      const bN = new THREE.Mesh(this.getBoxGeo(12, h1, 8), skylineMats[Math.abs(i) % 4]);
      bN.position.set(offset, h1 * 0.5 - 0.5, -half - 13);
      const bS = new THREE.Mesh(this.getBoxGeo(12, h1, 8), skylineMats[(Math.abs(i) + 1) % 4]);
      bS.position.set(offset, h1 * 0.5 - 0.5, half + 13);
      const bE = new THREE.Mesh(this.getBoxGeo(8, h1, 12), skylineMats[(Math.abs(i) + 2) % 4]);
      bE.position.set(half + 13, h1 * 0.5 - 0.5, offset);
      const bW = new THREE.Mesh(this.getBoxGeo(8, h1, 12), skylineMats[(Math.abs(i) + 3) % 4]);
      bW.position.set(-half - 13, h1 * 0.5 - 0.5, offset);
      this.rootGroup.add(bN, bS, bE, bW);
    }
  }

  private buildDistrictsAndSpawns(bp: WorldGridBlueprint): void {
    const anchorMap: Record<DistrictId, DistrictAnchor[]> = {
      canal: [],
      market: [],
      plaza: [],
      rooftops: [],
    };

    const safeBound = Math.max(20, bp.halfSize - 4);
    const isInsideSafeBounds = (x: number, z: number): boolean =>
      x >= -safeBound && x <= safeBound && z >= -safeBound && z <= safeBound;

    const hasAdjacentWall = (gx: number, gz: number): boolean =>
      WALL_TILES.has(this.getTile(bp, gx - 1, gz)) ||
      WALL_TILES.has(this.getTile(bp, gx + 1, gz)) ||
      WALL_TILES.has(this.getTile(bp, gx, gz - 1)) ||
      WALL_TILES.has(this.getTile(bp, gx, gz + 1));

    // Discover ground, doorway, and elevated anchors from grid tiles
    for (let gz = 1; gz < bp.gridSize - 1; gz++) {
      for (let gx = 1; gx < bp.gridSize - 1; gx++) {
        const code = this.getTile(bp, gx, gz);
        const wx = this.tileCenterX(bp, gx);
        const wz = this.tileCenterZ(bp, gz);
        if (!isInsideSafeBounds(wx, wz)) continue;

        const district = this.inferDistrict(bp, gx, gz, code);

        if (WALKABLE_SPAWN_TILES.has(code)) {
          const kind: DistrictAnchor['kind'] = hasAdjacentWall(gx, gz) ? 'doorway' : 'ground';
          anchorMap[district].push({
            pos: new THREE.Vector3(wx, 0, wz),
            district,
            kind,
          });
        } else if (code === 'RIALTO_BRIDGE' || code === 'ARCH_CHANDELIER' || code === 'BARGE_BRIDGE') {
          const y = code === 'BARGE_BRIDGE' ? 0 : code === 'ARCH_CHANDELIER' ? 1.6 : 0.85;
          anchorMap.canal.push({
            pos: new THREE.Vector3(wx, y, wz),
            district: 'canal',
            kind: 'ground',
          });
        } else if (
          code === 'LOGGIA_BALCONY' ||
          code === 'ROOF_TERRACE' ||
          code === 'FLYING_BUTTRESS' ||
          code === 'BELL_TOWER'
        ) {
          const deckY = code === 'BELL_TOWER' ? 4.2 : 2.8;
          const b = new THREE.Box3(
            new THREE.Vector3(wx - 2, deckY - 0.5, wz - 2),
            new THREE.Vector3(wx + 2, deckY + 2, wz + 2)
          );
          anchorMap.rooftops.push({
            pos: new THREE.Vector3(wx, deckY, wz),
            district: 'rooftops',
            kind: 'perch',
            bounds: b,
          });
        }
      }
    }

    // Ensure every district has at least one anchor for safe fallback
    for (const id of ['canal', 'market', 'plaza', 'rooftops'] as const) {
      if (anchorMap[id].length === 0 && anchorMap.plaza.length > 0) {
        anchorMap[id].push({
          pos: anchorMap.plaza[0].pos.clone(),
          district: id,
          kind: 'ground',
        });
      }
    }

    const computeZone = (
      id: DistrictId,
      label: string,
      adjacent: DistrictId[],
      fallbackCenter: THREE.Vector3
    ): DistrictZone => {
      const anchors = anchorMap[id];
      const box = new THREE.Box3();
      const center = new THREE.Vector3();
      if (anchors.length > 0) {
        for (const a of anchors) {
          box.expandByPoint(a.pos);
          center.add(a.pos);
        }
        center.divideScalar(anchors.length);
        box.min.y = -2;
        box.max.y = 16;
        box.expandByScalar(4);
      } else {
        center.copy(fallbackCenter);
        box.setFromCenterAndSize(center, new THREE.Vector3(24, 18, 24));
      }
      const radius = Math.max(14, box.min.distanceTo(box.max) * 0.45);
      return { id, label, center, radius, bounds: box, adjacent, anchors };
    };

    const districts: DistrictZone[] = [
      computeZone('canal', 'Canal Grande & Rialto', ['market', 'plaza', 'rooftops'], new THREE.Vector3(0, 0, 0)),
      computeZone('market', 'Mercato di Rialto', ['canal', 'rooftops'], new THREE.Vector3(-24, 0, 0)),
      computeZone('plaza', 'Campo & Belvedere', ['canal', 'rooftops'], new THREE.Vector3(24, 0, 0)),
      computeZone('rooftops', 'Loggia & Terrazze', ['market', 'canal', 'plaza'], new THREE.Vector3(-34, 2.8, 0)),
    ];
    this.colliderSet.districts = districts;

    // Populate spawnPoints from verified walkable ground & doorway anchors inside safeBound
    for (const zone of districts) {
      for (const a of zone.anchors) {
        if (a.kind === 'ground' || a.kind === 'doorway') {
          this.spawnPoints.push(a.pos.clone());
        }
      }
    }

    // Build 16-20 perimeter gate spawns along N/S/E/W inside safeBound on walkable floor tiles
    const gates: PerimeterGateSpawn[] = [];
    const seen = new Set<string>();
    const tryAddGate = (gx: number, gz: number, edge: BorderEdge, inwardYaw: number): void => {
      if (gates.length >= 20) return;
      const code = this.getTile(bp, gx, gz);
      if (!WALKABLE_SPAWN_TILES.has(code)) return;
      const wx = THREE.MathUtils.clamp(this.tileCenterX(bp, gx), -safeBound, safeBound);
      const wz = THREE.MathUtils.clamp(this.tileCenterZ(bp, gz), -safeBound, safeBound);
      const key = `${edge}:${Math.round(wx)}:${Math.round(wz)}`;
      if (seen.has(key)) return;
      seen.add(key);
      gates.push({ pos: new THREE.Vector3(wx, 0, wz), edge, inwardYaw });
    };

    const maxIdx = bp.gridSize - 2;
    for (let i = 2; i <= maxIdx; i += 2) {
      tryAddGate(i, 1, 'north', 0);
      tryAddGate(i, maxIdx, 'south', Math.PI);
      tryAddGate(1, i, 'west', Math.PI / 2);
      tryAddGate(maxIdx, i, 'east', -Math.PI / 2);
    }
    if (gates.length < 16) {
      for (let i = 1; i <= maxIdx; i++) {
        tryAddGate(i, 1, 'north', 0);
        tryAddGate(i, maxIdx, 'south', Math.PI);
        tryAddGate(2, i, 'west', Math.PI / 2);
        tryAddGate(maxIdx, i, 'east', -Math.PI / 2);
      }
    }
    this.colliderSet.perimeterGates = gates.slice(0, 20);
  }

  private buildDioramaHeroPigeon(bp: WorldGridBlueprint, mat: WorldMaterials): void {
    const hero = new THREE.Group();
    hero.name = 'diorama_hero_pigeon';
    this.dioramaBaseY = bp.id === 'venice' ? 4.62 : 4.72;
    hero.position.set(0, this.dioramaBaseY, -4.2);

    const bodyMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x64748b }));
    const breastMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xe2e8f0 }));
    const headMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x94a3b8 }));
    const beakMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xf97316 }));
    const bottleMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x1e5631 }));
    this.dioramaShoeMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xe74c3c }));
    this.dioramaScarfMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xd95d39 }));

    const bodyGeo = this.trackGeo(new THREE.SphereGeometry(0.4, 10, 8));
    bodyGeo.scale(1, 1.2, 1.35);
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.set(0, 0.55, 0);
    hero.add(body);

    const breast = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.28, 8, 8)), breastMat);
    breast.position.set(0, 0.56, 0.25);
    hero.add(breast);

    const scarf = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.24, 0.06, 6, 12)),
      this.dioramaScarfMat
    );
    scarf.rotation.x = Math.PI / 2;
    scarf.position.set(0, 0.84, 0.22);
    hero.add(scarf);

    const head = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.23, 8, 8)), headMat);
    head.position.set(0, 1.02, 0.26);
    hero.add(head);

    const beak = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.075, 0.22, 6)), beakMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.99, 0.5);
    hero.add(beak);

    const shoeGeo = this.getBoxGeo(0.18, 0.16, 0.34);
    const shoeL = new THREE.Mesh(shoeGeo, this.dioramaShoeMat);
    shoeL.position.set(-0.18, 0.08, 0.06);
    const shoeR = new THREE.Mesh(shoeGeo, this.dioramaShoeMat);
    shoeR.position.set(0.18, 0.08, 0.06);
    hero.add(shoeL, shoeR);

    const bottle = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.07, 0.09, 0.42, 8)),
      bottleMat
    );
    bottle.rotation.x = Math.PI / 3;
    bottle.position.set(0.32, 0.68, 0.28);
    hero.add(bottle);

    const pedestal = new THREE.Mesh(this.getBoxGeo(1.1, 0.08, 1.1), mat.istrian);
    pedestal.position.set(0, -0.02, 0);
    hero.add(pedestal);

    this.dioramaPigeonGroup = hero;
    this.rootGroup.add(hero);
  }
}
