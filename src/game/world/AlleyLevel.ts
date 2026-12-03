import * as THREE from 'three';
import { GameConfig } from '../config/GameConfig.js';
import type {
  ArenaBox,
  BorderEdge,
  ColliderSet,
  DistrictAnchor,
  DistrictId,
  DistrictZone,
  LevelBlueprint,
  PerimeterGateSpawn,
} from '../types/WorldTypes.js';
import type {
  DamageResult,
  ProjectileTarget,
  WardrobeFinish,
} from '../types/CombatTypes.js';
import { createAlleyTextures, type AlleyTextureSet } from './AlleyTextures.js';

interface ColliderRegisterOptions {
  isBankWall: boolean;
  isLowProp: boolean;
  isFloor: boolean;
  colliderId: string;
  isWalkable?: boolean;
  isBouncePad?: boolean;
  bounceVelocity?: number;
  isWire?: boolean;
  isTavernSign?: boolean;
  tavernSignId?: string;
  isStreetBumper?: boolean;
  district?: DistrictId;
}

interface AwningAnimEntry {
  id: string;
  visualGroup: THREE.Group;
  baseY: number;
  bounceAnim: number;
}

interface TavernSignAnimEntry {
  id: string;
  pivot: THREE.Group;
  swingAngle: number;
  swingVel: number;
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

export class AlleyLevel {
  public colliders: THREE.Object3D[];
  public colliderSet: ColliderSet;
  public spawnPoints: THREE.Vector3[] = [];
  public fizzCoolers: FizzCoolerToy[] = [];

  private scene: THREE.Scene;
  private rootGroup: THREE.Group;
  private textures: AlleyTextureSet;
  private trackedGeometries: Set<THREE.BufferGeometry> = new Set();
  private trackedMaterials: Set<THREE.Material> = new Set();
  private boxGeoCache: Map<string, THREE.BoxGeometry> = new Map();
  private awningAnims: Map<string, AwningAnimEntry> = new Map();
  private tavernSigns: Map<string, TavernSignAnimEntry> = new Map();
  private pennantMeshes: THREE.Mesh[] = [];
  private windRibbonMeshes: THREE.Mesh[] = [];
  private canalVentRibbons: Array<{ mesh: THREE.Mesh; baseX: number; baseY: number }> = [];
  private fountainWaterMesh: THREE.Mesh | null = null;
  private canalWaterMesh: THREE.Mesh | null = null;
  private riverWaterMesh: THREE.Mesh | null = null;
  private dioramaPigeonGroup: THREE.Group | null = null;
  private dioramaShoeMat: THREE.MeshLambertMaterial | null = null;
  private dioramaScarfMat: THREE.MeshLambertMaterial | null = null;
  private animClock: number = 0;
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.rootGroup = new THREE.Group();
    this.rootGroup.name = 'corked_rome_city';

    const moveColliders: THREE.Object3D[] = [];
    this.colliders = moveColliders;
    this.colliderSet = {
      bankWalls: [],
      moveColliders,
      arenaBoxes: [],
      districts: [],
      perimeterGates: [],
    };

    this.textures = createAlleyTextures(4);

    this.buildAlley();
    this.scene.add(this.rootGroup);
  }

  public getSafeSpawnPoint(
    avoidPositions: THREE.Vector3[],
    minDistance: number = GameConfig.bots.minSpawnDistanceFromPlayer
  ): THREE.Vector3 {
    if (this.spawnPoints.length === 0) {
      return new THREE.Vector3(0, 0, 0);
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
    const entry = this.tavernSigns.get(signId);
    if (entry) {
      entry.swingVel = 7.5;
    }
  }

  public resetToys(): void {
    for (const cooler of this.fizzCoolers) {
      cooler.respawn();
    }
  }

  public update(dt: number): void {
    if (this.disposed || !Number.isFinite(dt) || dt <= 0) return;
    const step = Math.min(dt, 0.05);
    this.animClock += step;

    // 1. Fountain, Inner Canal & Tiber River water shimmer
    if (this.fountainWaterMesh) {
      this.fountainWaterMesh.position.y =
        0.68 + Math.sin(this.animClock * 3.2) * 0.015;
    }
    if (this.canalWaterMesh) {
      this.canalWaterMesh.position.y =
        0.04 + Math.sin(this.animClock * 2.2) * 0.01;
    }
    if (this.riverWaterMesh) {
      this.riverWaterMesh.position.y =
        -1.6 + Math.sin(this.animClock * 1.9) * 0.035;
    }
    const canalEdge = GameConfig.arena.canalEdgeX;
    for (let i = 0; i < this.windRibbonMeshes.length; i++) {
      const r = this.windRibbonMeshes[i];
      const phase = (this.animClock * 1.4 + i * 0.27) % 1;
      r.position.y = -0.3 + phase * 3.4;
      r.position.x = canalEdge + 0.85 - phase * 1.2;
    }
    for (let i = 0; i < this.canalVentRibbons.length; i++) {
      const item = this.canalVentRibbons[i];
      const phase = (this.animClock * 1.8 + i * 0.31) % 1;
      item.mesh.position.y = item.baseY + 0.35 + phase * 2.1;
      item.mesh.position.x = item.baseX + Math.sin(this.animClock * 3.0 + i) * 0.16;
    }

    // 2. Trampoline awning squash-and-rebound spring
    for (const entry of this.awningAnims.values()) {
      if (entry.bounceAnim > 0) {
        entry.bounceAnim = Math.max(0, entry.bounceAnim - step * 3.2);
        const wave = Math.sin(entry.bounceAnim * Math.PI * 3) * entry.bounceAnim;
        entry.visualGroup.position.y = entry.baseY - wave * 0.22;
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

    // 3. Hanging tavern sign & street-bumper pendulum ring
    for (const sign of this.tavernSigns.values()) {
      if (Math.abs(sign.swingAngle) > 0.001 || Math.abs(sign.swingVel) > 0.001) {
        const accel = -28.0 * sign.swingAngle - 3.6 * sign.swingVel;
        sign.swingVel += accel * step;
        sign.swingAngle += sign.swingVel * step;
        sign.pivot.rotation.x = sign.swingAngle;
      }
    }

    // 4. Mediterranean clothesline laundry flutter
    for (let i = 0; i < this.pennantMeshes.length; i++) {
      const p = this.pennantMeshes[i];
      p.rotation.x = Math.sin(this.animClock * 4.2 + i * 0.9) * 0.18;
    }

    // 5. Fizz Cooler bottle shimmer & respawn timers
    for (let i = 0; i < this.fizzCoolers.length; i++) {
      const cooler = this.fizzCoolers[i];
      if (!cooler.alive) {
        cooler.respawnTimer -= step;
        if (cooler.respawnTimer <= 0) {
          cooler.respawn();
        }
      } else {
        cooler.mesh.children[1].position.y =
          0.74 + Math.sin(this.animClock * 3.5 + i) * 0.025;
      }
    }

    // 6. Diorama hero pigeon idle head-bob
    if (this.dioramaPigeonGroup && this.dioramaPigeonGroup.visible) {
      this.dioramaPigeonGroup.position.y =
        4.72 + Math.abs(Math.sin(this.animClock * 2.4)) * 0.03;
      this.dioramaPigeonGroup.rotation.y =
        Math.sin(this.animClock * 0.7) * 0.18;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rootGroup.parent) {
      this.rootGroup.parent.remove(this.rootGroup);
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

    this.textures.dispose();
    this.awningAnims.clear();
    this.tavernSigns.clear();
    this.pennantMeshes.length = 0;
    this.windRibbonMeshes.length = 0;
    this.canalVentRibbons.length = 0;
    this.fizzCoolers.length = 0;

    this.colliderSet.bankWalls.length = 0;
    this.colliderSet.moveColliders.length = 0;
    this.colliderSet.arenaBoxes.length = 0;
    if (this.colliderSet.districts) {
      this.colliderSet.districts.length = 0;
    }
    if (this.colliderSet.perimeterGates) {
      this.colliderSet.perimeterGates.length = 0;
    }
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

  private registerCollider(mesh: THREE.Mesh, options: ColliderRegisterOptions): void {
    mesh.name = options.colliderId;
    mesh.userData = {
      isBankWall: options.isBankWall,
      isLowProp: options.isLowProp,
      isFloor: options.isFloor,
      colliderId: options.colliderId,
      isWalkable: options.isWalkable,
      isBouncePad: options.isBouncePad,
      bounceVelocity: options.bounceVelocity,
      isWire: options.isWire,
      isTavernSign: options.isTavernSign,
      tavernSignId: options.tavernSignId,
      isStreetBumper: options.isStreetBumper,
      district: options.district,
    };

    this.colliderSet.moveColliders.push(mesh);

    if (options.isFloor) {
      if (options.isBankWall) {
        this.colliderSet.bankWalls.push(mesh);
      }
      return;
    }

    if (options.isBankWall) {
      this.colliderSet.bankWalls.push(mesh);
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
      isWalkable: options.isWalkable,
      isBouncePad: options.isBouncePad,
      bounceVelocity: options.bounceVelocity,
      isWire: options.isWire,
      isTavernSign: options.isTavernSign,
      isStreetBumper: options.isStreetBumper,
      district: options.district,
    };
    this.colliderSet.arenaBoxes.push(arenaBox);
  }

  private buildAlley(): void {
    const arenaHalf = GameConfig.arena.halfSize; // 62.0 m -> 124x124 m 4-district city
    const arenaSize = arenaHalf * 2;
    const archPierHeight = 4.5;

    const makeLambert = (
      fallbackColor: number,
      map: THREE.CanvasTexture | null
    ): THREE.MeshLambertMaterial =>
      this.trackMat(
        map
          ? new THREE.MeshLambertMaterial({ color: 0xffffff, map })
          : new THREE.MeshLambertMaterial({ color: fallbackColor })
      );

    // Cached materials
    const floorMat = makeLambert(GameConfig.colors.cobblestone, this.textures.cobblestone);
    const vistaFloorMat = makeLambert(
      GameConfig.colors.cobblestone,
      this.textures.cobblestoneVista
    );
    const sidewalkMat = makeLambert(GameConfig.colors.archStone, this.textures.sidewalkStone);
    const sandstoneMat = makeLambert(GameConfig.colors.wallStone, this.textures.wallSandstone);
    const sandstoneTallMat = makeLambert(
      GameConfig.colors.wallStone,
      this.textures.wallSandstoneTall
    );
    const terracottaMat = makeLambert(
      GameConfig.colors.terracotta,
      this.textures.wallTerracotta
    );
    const terracottaNarrowMat = makeLambert(
      GameConfig.colors.terracotta,
      this.textures.wallTerracottaNarrow
    );
    const terracottaTallMat = makeLambert(
      GameConfig.colors.terracotta,
      this.textures.wallTerracottaTall
    );
    const ochreMat = makeLambert(GameConfig.colors.ochre, this.textures.wallOchre);
    const ochreTallMat = makeLambert(GameConfig.colors.ochre, this.textures.wallOchreTall);
    const creamMat = makeLambert(GameConfig.colors.creamPlaster, this.textures.wallCream);
    const creamTallMat = makeLambert(GameConfig.colors.creamPlaster, this.textures.wallCreamTall);
    const roofTileMat = makeLambert(GameConfig.colors.roofTile, this.textures.roofTile);
    const archTravertineMat = makeLambert(
      GameConfig.colors.archStone,
      this.textures.archTravertine
    );
    const archTrimMat = makeLambert(GameConfig.colors.archStone, null);
    const awningTerracottaMat = makeLambert(
      GameConfig.colors.terracotta,
      this.textures.awningTerracotta
    );
    const awningOliveMat = makeLambert(0x3d5a45, this.textures.awningOlive);
    const awningGelatoMat = makeLambert(0x2a9d8f, this.textures.awningGelato);
    const woodCrateMat = makeLambert(GameConfig.colors.woodProp, this.textures.woodCrate);
    const shutterMat = makeLambert(0x3d5a45, this.textures.shutterOlive);
    const copperMirrorMat = makeLambert(GameConfig.colors.copperMirror, this.textures.copperMirror);
    const copperTrimMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: GameConfig.colors.copperTrim })
    );
    const brassMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xd99b38 }));
    const bankBoardMat = makeLambert(GameConfig.colors.archStone, this.textures.bankBoard);
    const bankBoardMarkedMat = makeLambert(
      GameConfig.colors.archStone,
      this.textures.bankBoardMarked
    );
    const signCorkedMat = makeLambert(0x1b3426, this.textures.signCorked);
    const signTrattoriaMat = makeLambert(0xf5ead4, this.textures.signTrattoria);
    const bistroBoardMat = makeLambert(0xd99b38, this.textures.bistroBoard);
    const windowGlassMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x334155 }));
    const flowerBoxMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x9a4b32 }));
    const foliageMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x3f6b3c }));
    const blossomMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xf43f5e }));
    const ironMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x2b3036 }));
    const vespaCreamMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xf3ead8 }));
    const vespaTealMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x2a9d8f }));
    const vespaTerracottaMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xc26a4a }));
    const tireMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x1f2429 }));
    const waterMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85 })
    );
    const riverWaterMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0x1d8fb5, transparent: true, opacity: 0.88 })
    );
    const windRibbonMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfef3c7,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const signGoldMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xfbbf24 }));
    const lanternGlowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffe299 }));
    const colliderProxyMat = this.trackMat(new THREE.MeshBasicMaterial({ visible: false }));
    const wireMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x1e293b }));
    const coolerIceMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x0ea5e9 }));
    const coolerBottleMat = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x16a34a,
        emissive: 0x10b981,
        emissiveIntensity: 0.45,
      })
    );
    const pennantMats = [0xd95d39, 0xfbbf24, 0xf8fafc, 0x3d5a45, 0x38bdf8].map((hex) =>
      this.trackMat(new THREE.MeshLambertMaterial({ color: hex, side: THREE.DoubleSide }))
    );

    // Shared small cylinder/sphere geometries
    const tableLegGeo = this.trackGeo(new THREE.CylinderGeometry(0.08, 0.14, 0.72, 8));
    const umbrellaPoleGeo = this.trackGeo(new THREE.CylinderGeometry(0.08, 0.09, 1.9, 8));
    const coolerBottleGeo = this.trackGeo(new THREE.CylinderGeometry(0.08, 0.09, 0.42, 8));
    const scooterWheelGeo = this.trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 10));
    scooterWheelGeo.rotateZ(Math.PI / 2);
    const mirrorDiscGeo = this.trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 12));
    mirrorDiscGeo.rotateX(Math.PI / 2);

    // 1. Cobblestone Floor (124x124 m playable city, y = 0)
    const floorGeo = this.trackGeo(new THREE.PlaneGeometry(arenaSize, arenaSize));
    floorGeo.rotateX(-Math.PI / 2);
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = true;
    this.rootGroup.add(floor);
    this.registerCollider(floor, {
      isFloor: true,
      isBankWall: true,
      isLowProp: false,
      colliderId: 'floor',
    });

    const addBoxCollider = (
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
        district?: DistrictId;
        isBouncePad?: boolean;
        bounceVelocity?: number;
      }
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(this.getBoxGeo(w, h, d), mat);
      mesh.position.set(x, yBottom + h * 0.5, z);
      mesh.castShadow = mat !== colliderProxyMat;
      mesh.receiveShadow = mat !== colliderProxyMat;
      this.rootGroup.add(mesh);
      this.registerCollider(mesh, {
        isFloor: false,
        isBankWall: opts.isBankWall,
        isLowProp: opts.isLowProp,
        isWalkable: opts.isWalkable,
        isBouncePad: opts.isBouncePad,
        bounceVelocity: opts.bounceVelocity,
        district: opts.district,
        colliderId: id,
      });
      return mesh;
    };

    const addBankWall = (
      id: string,
      x: number,
      z: number,
      w: number,
      d: number,
      mat: THREE.Material,
      h: number,
      isWalkable: boolean = false,
      district?: DistrictId
    ): void => {
      addBoxCollider(id, x, 0, z, w, h, d, mat, {
        isBankWall: true,
        isLowProp: false,
        isWalkable,
        district,
      });
    };

    // Raised 0.12m walkable travertine sidewalks bordering buildings
    const addSidewalk = (
      id: string,
      x: number,
      z: number,
      w: number,
      d: number,
      district?: DistrictId,
      yBase: number = 0
    ): void => {
      addBoxCollider(id, x, yBase, z, w, 0.12, d, sidewalkMat, {
        isBankWall: false,
        isLowProp: true,
        isWalkable: true,
        district,
      });
    };

    const lanternArmGeo = this.getBoxGeo(0.08, 0.08, 0.42);
    const lanternGlobeGeo = this.getBoxGeo(0.22, 0.28, 0.22);
    const addWallLantern = (x: number, y: number, z: number, rotY: number): void => {
      const lantern = new THREE.Group();
      lantern.position.set(x, y, z);
      lantern.rotation.y = rotY;
      const arm = new THREE.Mesh(lanternArmGeo, ironMat);
      arm.position.set(0, 0.14, 0.21);
      const globe = new THREE.Mesh(lanternGlobeGeo, lanternGlowMat);
      globe.position.set(0, -0.04, 0.36);
      lantern.add(arm, globe);
      this.rootGroup.add(lantern);
    };

    const addRomanStaircase = (
      id: string,
      bottomCenterX: number,
      bottomCenterZ: number,
      dirX: number,
      dirZ: number,
      width: number,
      totalHeight: number,
      totalRun: number,
      stepCount: number,
      district?: DistrictId,
      yBase: number = 0,
      withCheeks: boolean = true
    ): void => {
      const tread = totalRun / stepCount;
      const alongX = Math.abs(dirX) > 0.5;
      for (let i = 1; i <= stepCount; i++) {
        const stepH = (i / stepCount) * totalHeight;
        const dist = (i - 0.5) * tread;
        const sx = bottomCenterX + dirX * dist;
        const sz = bottomCenterZ + dirZ * dist;
        const sw = alongX ? tread + 0.02 : width;
        const sd = alongX ? width : tread + 0.02;
        addBoxCollider(
          `${id}_step_${i}`,
          sx,
          yBase,
          sz,
          sw,
          stepH,
          sd,
          i % 2 === 0 ? archTravertineMat : archTrimMat,
          { isBankWall: false, isLowProp: true, isWalkable: true, district }
        );
      }

      if (withCheeks) {
        const midDist = totalRun * 0.5;
        const cheekMidX = bottomCenterX + dirX * midDist;
        const cheekMidZ = bottomCenterZ + dirZ * midDist;
        const cheekOffset = width * 0.5 + 0.25;
        const cheekW = alongX ? totalRun : 0.5;
        const cheekD = alongX ? 0.5 : totalRun;
        const cheekH = Math.min(1.9, totalHeight + 0.55);
        addBoxCollider(
          `${id}_cheek_a`,
          cheekMidX + (alongX ? 0 : -cheekOffset),
          yBase,
          cheekMidZ + (alongX ? -cheekOffset : 0),
          cheekW,
          cheekH,
          cheekD,
          archTravertineMat,
          { isBankWall: true, isLowProp: false, isWalkable: false, district }
        );
        addBoxCollider(
          `${id}_cheek_b`,
          cheekMidX + (alongX ? 0 : cheekOffset),
          yBase,
          cheekMidZ + (alongX ? cheekOffset : 0),
          cheekW,
          cheekH,
          cheekD,
          archTravertineMat,
          { isBankWall: true, isLowProp: false, isWalkable: false, district }
        );
      }
    };

    const addBistroTable = (
      id: string,
      x: number,
      yBase: number,
      z: number,
      district?: DistrictId
    ): void => {
      const leg = new THREE.Mesh(tableLegGeo, ironMat);
      leg.position.set(x, yBase + 0.36, z);
      this.rootGroup.add(leg);
      addBoxCollider(id, x, yBase + 0.72, z, 1.15, 0.1, 1.15, archTrimMat, {
        isBankWall: false,
        isLowProp: true,
        isWalkable: true,
        district,
      });
    };

    const addPlanter = (
      id: string,
      x: number,
      yBase: number,
      z: number,
      district?: DistrictId
    ): void => {
      addBoxCollider(id, x, yBase, z, 1.2, 0.58, 1.2, flowerBoxMat, {
        isBankWall: false,
        isLowProp: true,
        isWalkable: true,
        district,
      });
      const bush = new THREE.Mesh(this.getBoxGeo(0.95, 0.55, 0.95), foliageMat);
      bush.position.set(x, yBase + 0.84, z);
      bush.castShadow = true;
      this.rootGroup.add(bush);
    };

    const addBounceAwning = (
      id: string,
      x: number,
      z: number,
      rotY: number,
      width: number,
      depth: number,
      yTop: number,
      mat: THREE.Material,
      district?: DistrictId
    ): void => {
      const visualGroup = new THREE.Group();
      visualGroup.name = `${id}_visual`;
      visualGroup.position.set(x, yTop - 0.14, z);
      visualGroup.rotation.y = rotY;

      const canopy = new THREE.Mesh(this.getBoxGeo(width, 0.16, depth), mat);
      canopy.castShadow = true;
      canopy.receiveShadow = true;
      visualGroup.add(canopy);

      const trim = new THREE.Mesh(this.getBoxGeo(width + 0.12, 0.06, depth + 0.12), archTrimMat);
      trim.position.y = -0.09;
      visualGroup.add(trim);

      const bracketGeo = this.getBoxGeo(0.1, 0.1, depth * 0.85);
      const bL = new THREE.Mesh(bracketGeo, ironMat);
      bL.position.set(-width * 0.4, -0.18, 0);
      const bR = new THREE.Mesh(bracketGeo, ironMat);
      bR.position.set(width * 0.4, -0.18, 0);
      visualGroup.add(bL, bR);

      this.rootGroup.add(visualGroup);
      this.awningAnims.set(id, {
        id,
        visualGroup,
        baseY: yTop - 0.14,
        bounceAnim: 0,
      });

      const colW = Math.abs(Math.cos(rotY)) > 0.5 ? width : depth;
      const colD = Math.abs(Math.cos(rotY)) > 0.5 ? depth : width;
      const col = new THREE.Mesh(this.getBoxGeo(colW, 0.22, colD), colliderProxyMat);
      col.position.set(x, yTop - 0.11, z);
      this.rootGroup.add(col);
      this.registerCollider(col, {
        isFloor: false,
        isBankWall: false,
        isLowProp: false,
        isWalkable: true,
        isBouncePad: true,
        bounceVelocity: GameConfig.player.awningBounceVelY,
        district,
        colliderId: id,
      });
    };

    const addMarketUmbrella = (
      id: string,
      x: number,
      z: number,
      mat: THREE.Material,
      district?: DistrictId,
      yBase: number = 0
    ): void => {
      const pole = new THREE.Mesh(umbrellaPoleGeo, ironMat);
      pole.position.set(x, yBase + 0.95, z);
      pole.castShadow = true;
      this.rootGroup.add(pole);
      this.registerCollider(pole, {
        isFloor: false,
        isBankWall: false,
        isLowProp: true,
        isWalkable: false,
        district,
        colliderId: `${id}_pole`,
      });
      addBounceAwning(id, x, z, 0, 2.6, 2.6, yBase + 1.95, mat, district);
    };

    const addClothesline = (
      id: string,
      x: number,
      y: number,
      z: number,
      len: number,
      alongZ: boolean,
      district?: DistrictId
    ): void => {
      const w = alongZ ? 0.14 : len;
      const d = alongZ ? len : 0.14;
      const wire = new THREE.Mesh(this.getBoxGeo(w, 0.08, d), wireMat);
      wire.position.set(x, y, z);
      this.rootGroup.add(wire);
      this.registerCollider(wire, {
        isFloor: false,
        isBankWall: false,
        isLowProp: false,
        isWalkable: true,
        isWire: true,
        district,
        colliderId: id,
      });

      const count = Math.max(6, Math.round(len / 2.6));
      const pGeo = this.getBoxGeo(alongZ ? 0.05 : 0.46, 0.52, alongZ ? 0.46 : 0.05);
      for (let i = 0; i < count; i++) {
        const offset = ((i + 0.5) / count - 0.5) * (len - 2.4);
        const pennant = new THREE.Mesh(pGeo, pennantMats[i % pennantMats.length]);
        pennant.position.set(
          x + (alongZ ? 0 : offset),
          y - 0.3,
          z + (alongZ ? offset : 0)
        );
        this.rootGroup.add(pennant);
        this.pennantMeshes.push(pennant);
      }
    };

    // Grounded Hanging Storefront Sign (always attached via iron arm directly onto a storefront fascia)
    const addGroundedStorefrontSign = (
      id: string,
      x: number,
      y: number,
      z: number,
      rotY: number,
      signFaceMat: THREE.Material,
      district?: DistrictId
    ): void => {
      const anchor = new THREE.Group();
      anchor.position.set(x, y, z);
      anchor.rotation.y = rotY;

      // Wall bracket extending from building facade into the sign crossbeam
      const bracketWall = new THREE.Mesh(this.getBoxGeo(0.22, 0.34, 0.18), ironMat);
      bracketWall.position.set(0, 0.42, -0.95);
      const beam = new THREE.Mesh(this.getBoxGeo(0.12, 0.12, 1.9), ironMat);
      beam.position.set(0, 0.45, -0.05);
      anchor.add(bracketWall, beam);

      const pivot = new THREE.Group();
      pivot.position.set(0, 0.4, 0.25);

      const frame = new THREE.Mesh(this.getBoxGeo(0.16, 1.05, 1.85), ironMat);
      frame.position.set(0, -0.58, 0);
      frame.castShadow = true;
      pivot.add(frame);

      const emblem = new THREE.Mesh(this.getBoxGeo(0.2, 0.88, 1.66), signFaceMat);
      emblem.position.set(0, -0.58, 0);
      pivot.add(emblem);

      anchor.add(pivot);
      this.rootGroup.add(anchor);

      const signCol = new THREE.Mesh(this.getBoxGeo(0.38, 1.15, 1.95), colliderProxyMat);
      signCol.position.set(
        x + Math.sin(rotY) * 0.25,
        y - 0.18,
        z + Math.cos(rotY) * 0.25
      );
      signCol.rotation.y = rotY;
      this.rootGroup.add(signCol);
      this.registerCollider(signCol, {
        isFloor: false,
        isBankWall: true,
        isLowProp: false,
        isTavernSign: true,
        tavernSignId: id,
        district,
        colliderId: id,
      });

      this.tavernSigns.set(id, {
        id,
        pivot,
        swingAngle: 0,
        swingVel: 0,
      });
    };

    // Elevated 45-deg Copper Mirror Sign bracketed cleanly to real building corners / arch piers
    const addCopperMirrorSign = (
      id: string,
      x: number,
      y: number,
      z: number,
      rotY: number,
      bracketOffsetX: number,
      bracketOffsetZ: number,
      district?: DistrictId
    ): void => {
      const bracketLen = Math.hypot(bracketOffsetX, bracketOffsetZ);
      const bracketArm = new THREE.Mesh(
        this.getBoxGeo(0.12, 0.12, bracketLen + 0.35),
        ironMat
      );
      bracketArm.position.set(x + bracketOffsetX * 0.5, y + 0.38, z + bracketOffsetZ * 0.5);
      bracketArm.rotation.y = Math.atan2(bracketOffsetX, bracketOffsetZ);
      this.rootGroup.add(bracketArm);

      const anchor = new THREE.Group();
      anchor.position.set(x, y, z);
      anchor.rotation.y = rotY;

      const crossBar = new THREE.Mesh(this.getBoxGeo(2.45, 0.12, 0.12), ironMat);
      crossBar.position.set(0, 0.38, 0);
      anchor.add(crossBar);

      const pivot = new THREE.Group();
      pivot.position.set(0, 0.32, 0);

      const frame = new THREE.Mesh(this.getBoxGeo(2.3, 1.35, 0.16), copperTrimMat);
      frame.position.set(0, -0.78, 0);
      frame.castShadow = true;
      pivot.add(frame);

      const mirrorFace = new THREE.Mesh(this.getBoxGeo(2.06, 1.12, 0.2), copperMirrorMat);
      mirrorFace.position.set(0, -0.78, 0);
      pivot.add(mirrorFace);

      const crest = new THREE.Mesh(this.getBoxGeo(0.28, 0.28, 0.22), signGoldMat);
      crest.position.set(0, -0.78, 0);
      crest.rotation.z = Math.PI / 4;
      pivot.add(crest);

      anchor.add(pivot);
      this.rootGroup.add(anchor);

      const mirrorCol = new THREE.Mesh(this.getBoxGeo(2.35, 1.4, 0.32), colliderProxyMat);
      mirrorCol.position.set(x, y - 0.46, z);
      mirrorCol.rotation.y = rotY;
      this.rootGroup.add(mirrorCol);
      this.registerCollider(mirrorCol, {
        isFloor: false,
        isBankWall: true,
        isLowProp: false,
        isTavernSign: true,
        tavernSignId: id,
        district,
        colliderId: id,
      });

      this.tavernSigns.set(id, {
        id,
        pivot,
        swingAngle: 0,
        swingVel: 0,
      });
    };

    // Street-Level Trick-Shot Bumper #1: Angled Brass Bistro Menu Board (center y ≈ 1.15m)
    const addBistroMenuBoard = (
      id: string,
      x: number,
      yBase: number,
      z: number,
      rotY: number,
      district: DistrictId
    ): void => {
      const standGroup = new THREE.Group();
      standGroup.position.set(x, yBase, z);
      standGroup.rotation.y = rotY;

      const basePlinth = new THREE.Mesh(this.getBoxGeo(1.18, 0.14, 0.56), brassMat);
      basePlinth.position.set(0, 0.07, 0);
      basePlinth.castShadow = true;
      standGroup.add(basePlinth);

      const legL = new THREE.Mesh(this.getBoxGeo(0.08, 1.55, 0.12), ironMat);
      legL.position.set(-0.54, 0.82, 0);
      const legR = new THREE.Mesh(this.getBoxGeo(0.08, 1.55, 0.12), ironMat);
      legR.position.set(0.54, 0.82, 0);
      standGroup.add(legL, legR);

      const pivot = new THREE.Group();
      pivot.position.set(0, 1.15, 0);

      const brassFrame = new THREE.Mesh(this.getBoxGeo(1.06, 1.24, 0.12), brassMat);
      brassFrame.castShadow = true;
      const menuFace = new THREE.Mesh(this.getBoxGeo(0.96, 1.14, 0.15), bistroBoardMat);
      pivot.add(brassFrame, menuFace);
      standGroup.add(pivot);
      this.rootGroup.add(standGroup);

      // Register low non-bank base so feet don't snag awkwardly, plus hit collider at pigeon level (y = 0.58..1.72)
      const hitCol = new THREE.Mesh(this.getBoxGeo(1.24, 1.18, 0.28), colliderProxyMat);
      hitCol.position.set(x, yBase + 1.15, z);
      hitCol.rotation.y = rotY;
      this.rootGroup.add(hitCol);
      this.registerCollider(hitCol, {
        isFloor: false,
        isBankWall: true,
        isLowProp: false,
        isTavernSign: true,
        isStreetBumper: true,
        tavernSignId: id,
        district,
        colliderId: id,
      });

      this.tavernSigns.set(id, {
        id,
        pivot,
        swingAngle: 0,
        swingVel: 0,
      });
    };

    // Street-Level Trick-Shot Bumper #2: Parked Vespa-style Scooter + Polished Mirror Reflector (y ≈ 1.25..1.6m)
    const addVespaScooterBumper = (
      id: string,
      x: number,
      yBase: number,
      z: number,
      rotY: number,
      bodyMat: THREE.Material,
      district: DistrictId
    ): void => {
      const scooter = new THREE.Group();
      scooter.position.set(x, yBase, z);
      scooter.rotation.y = rotY;

      const frontWheel = new THREE.Mesh(scooterWheelGeo, tireMat);
      frontWheel.position.set(0, 0.22, 0.52);
      const rearWheel = new THREE.Mesh(scooterWheelGeo, tireMat);
      rearWheel.position.set(0, 0.22, -0.52);
      const deck = new THREE.Mesh(this.getBoxGeo(0.46, 0.24, 1.15), bodyMat);
      deck.position.set(0, 0.36, -0.05);
      deck.castShadow = true;
      const rearCowling = new THREE.Mesh(this.getBoxGeo(0.54, 0.4, 0.56), bodyMat);
      rearCowling.position.set(0, 0.56, -0.36);
      rearCowling.castShadow = true;
      const seat = new THREE.Mesh(this.getBoxGeo(0.36, 0.14, 0.54), copperTrimMat);
      seat.position.set(0, 0.8, -0.22);
      const frontShield = new THREE.Mesh(this.getBoxGeo(0.46, 0.72, 0.2), bodyMat);
      frontShield.position.set(0, 0.64, 0.45);
      frontShield.castShadow = true;
      const handlebar = new THREE.Mesh(this.getBoxGeo(0.74, 0.08, 0.1), brassMat);
      handlebar.position.set(0, 1.04, 0.44);
      const headlight = new THREE.Mesh(this.getBoxGeo(0.18, 0.18, 0.12), lanternGlowMat);
      headlight.position.set(0, 1.06, 0.52);

      // Prominent Polished Brass Mirror Reflector mounted above handlebars (center y ≈ 1.42m)
      const mirrorPivot = new THREE.Group();
      mirrorPivot.position.set(0, 1.42, 0.44);
      const stem = new THREE.Mesh(this.getBoxGeo(0.06, 0.36, 0.06), brassMat);
      stem.position.set(0, -0.2, 0);
      const mirrorBacking = new THREE.Mesh(this.getBoxGeo(0.92, 0.68, 0.1), brassMat);
      mirrorBacking.castShadow = true;
      const mirrorFace = new THREE.Mesh(this.getBoxGeo(0.8, 0.56, 0.13), copperMirrorMat);
      const roundBoss = new THREE.Mesh(mirrorDiscGeo, signGoldMat);
      mirrorPivot.add(stem, mirrorBacking, mirrorFace, roundBoss);

      scooter.add(
        frontWheel,
        rearWheel,
        deck,
        rearCowling,
        seat,
        frontShield,
        handlebar,
        headlight,
        mirrorPivot
      );
      this.rootGroup.add(scooter);

      // Low prop base collider for scooter body so players/bots don't clip through it
      const bodyCol = new THREE.Mesh(this.getBoxGeo(0.68, 0.85, 1.4), colliderProxyMat);
      bodyCol.position.set(x, yBase + 0.425, z);
      bodyCol.rotation.y = rotY;
      this.rootGroup.add(bodyCol);
      this.registerCollider(bodyCol, {
        isFloor: false,
        isBankWall: false,
        isLowProp: true,
        isWalkable: true,
        district,
        colliderId: `${id}_body`,
      });

      // Mirror reflector hit collider at pigeon level (y ≈ 1.05..1.78m)
      const mirrorX = x + Math.sin(rotY) * 0.44;
      const mirrorZ = z + Math.cos(rotY) * 0.44;
      const mirrorCol = new THREE.Mesh(this.getBoxGeo(1.02, 0.78, 0.28), colliderProxyMat);
      mirrorCol.position.set(mirrorX, yBase + 1.42, mirrorZ);
      mirrorCol.rotation.y = rotY;
      this.rootGroup.add(mirrorCol);
      this.registerCollider(mirrorCol, {
        isFloor: false,
        isBankWall: true,
        isLowProp: false,
        isTavernSign: true,
        isStreetBumper: true,
        tavernSignId: id,
        district,
        colliderId: id,
      });

      this.tavernSigns.set(id, {
        id,
        pivot: mirrorPivot,
        swingAngle: 0,
        swingVel: 0,
      });
    };

    const addBankBoard = (
      id: string,
      x: number,
      z: number,
      rotY: number,
      width: number,
      isWarmupMarked: boolean,
      district?: DistrictId
    ): void => {
      const plinth = new THREE.Mesh(
        this.getBoxGeo(width + 0.24, 0.42, 0.48),
        archTravertineMat
      );
      plinth.position.set(x, 0.21, z);
      plinth.rotation.y = rotY;
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      this.rootGroup.add(plinth);
      this.registerCollider(plinth, {
        isFloor: false,
        isBankWall: false,
        isLowProp: true,
        isWalkable: true,
        district,
        colliderId: `${id}_plinth`,
      });

      const board = new THREE.Mesh(
        this.getBoxGeo(width, 1.8, 0.24),
        isWarmupMarked ? bankBoardMarkedMat : bankBoardMat
      );
      board.position.set(x, 1.32, z);
      board.rotation.y = rotY;
      board.castShadow = true;
      board.receiveShadow = true;
      this.rootGroup.add(board);
      this.registerCollider(board, {
        isFloor: false,
        isBankWall: true,
        isLowProp: false,
        isWalkable: false,
        district,
        colliderId: id,
      });

      const trimGroup = new THREE.Group();
      trimGroup.position.set(x, 0, z);
      trimGroup.rotation.y = rotY;
      const topCap = new THREE.Mesh(this.getBoxGeo(width + 0.2, 0.12, 0.34), copperTrimMat);
      topCap.position.set(0, 2.28, 0);
      topCap.castShadow = true;
      const postL = new THREE.Mesh(this.getBoxGeo(0.14, 1.88, 0.3), copperTrimMat);
      postL.position.set(-width * 0.5 - 0.05, 1.32, 0);
      const postR = new THREE.Mesh(this.getBoxGeo(0.14, 1.88, 0.3), copperTrimMat);
      postR.position.set(width * 0.5 + 0.05, 1.32, 0);
      trimGroup.add(topCap, postL, postR);
      this.rootGroup.add(trimGroup);
    };

    const addFizzCooler = (
      id: string,
      x: number,
      z: number,
      yBase: number = 0
    ): void => {
      const coolerGroup = new THREE.Group();
      coolerGroup.name = id;
      coolerGroup.position.set(x, yBase, z);

      const crate = new THREE.Mesh(this.getBoxGeo(0.95, 0.62, 0.95), woodCrateMat);
      crate.position.y = 0.31;
      crate.castShadow = true;
      crate.receiveShadow = true;

      const iceBed = new THREE.Mesh(this.getBoxGeo(0.84, 0.24, 0.84), coolerIceMat);
      iceBed.position.y = 0.72;

      const bottleCluster = new THREE.Group();
      bottleCluster.position.y = 0.74;
      const offsets: Array<[number, number]> = [
        [-0.18, -0.14],
        [0.18, -0.14],
        [0, 0.18],
      ];
      for (const [bx, bz] of offsets) {
        const bottle = new THREE.Mesh(coolerBottleGeo, coolerBottleMat);
        bottle.position.set(bx, 0.14, bz);
        bottleCluster.add(bottle);
      }

      const hitProxy = new THREE.Mesh(this.getBoxGeo(1.05, 1.05, 1.05), colliderProxyMat);
      hitProxy.position.y = 0.52;

      coolerGroup.add(crate, iceBed, bottleCluster, hitProxy);
      this.rootGroup.add(coolerGroup);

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
    };

    const addCrate = (
      id: string,
      x: number,
      z: number,
      district?: DistrictId,
      yBase: number = 0,
      scale: number = 1.0
    ): void => {
      addBoxCollider(id, x, yBase, z, 0.95 * scale, 0.85 * scale, 0.95 * scale, woodCrateMat, {
        isBankWall: false,
        isLowProp: true,
        isWalkable: true,
        district,
      });
    };

    const addArchway = (
      id: string,
      cx: number,
      cz: number,
      axis: 'x' | 'z',
      district?: DistrictId
    ): void => {
      const offset = 3.3;
      if (axis === 'z') {
        addBankWall(`${id}_pier_w`, cx - offset, cz, 1.4, 1.4, archTravertineMat, archPierHeight, false, district);
        addBankWall(`${id}_pier_e`, cx + offset, cz, 1.4, 1.4, archTravertineMat, archPierHeight, false, district);
      } else {
        addBankWall(`${id}_pier_n`, cx, cz - offset, 1.4, 1.4, archTravertineMat, archPierHeight, false, district);
        addBankWall(`${id}_pier_s`, cx, cz + offset, 1.4, 1.4, archTravertineMat, archPierHeight, false, district);
      }

      const archVisual = new THREE.Group();
      archVisual.name = `${id}_arch_visual`;
      archVisual.position.set(cx, 0, cz);
      if (axis === 'x') {
        archVisual.rotation.y = Math.PI / 2;
      }

      const capGeo = this.getBoxGeo(1.64, 0.22, 1.64);
      const capL = new THREE.Mesh(capGeo, archTrimMat);
      capL.position.set(-offset, 3.45, 0);
      capL.castShadow = true;
      const capR = new THREE.Mesh(capGeo, archTrimMat);
      capR.position.set(offset, 3.45, 0);
      capR.castShadow = true;
      archVisual.add(capL, capR);

      const spanSteps = 5;
      const voussoirGeo = this.getBoxGeo(1.24, 0.42, 1.38);
      for (let i = 0; i < spanSteps; i++) {
        const t = (i / (spanSteps - 1)) * 2 - 1;
        const vx = t * 2.2;
        const vy = 3.55 + (1 - t * t) * 0.48;
        const rotZ = -t * 0.38;
        const block = new THREE.Mesh(voussoirGeo, i === 2 ? archTrimMat : archTravertineMat);
        block.position.set(vx, vy, 0);
        block.rotation.z = rotZ;
        block.castShadow = true;
        block.receiveShadow = true;
        archVisual.add(block);
      }
      this.rootGroup.add(archVisual);

      const deckW = axis === 'z' ? 8.4 : 1.7;
      const deckD = axis === 'z' ? 1.7 : 8.4;
      addBoxCollider(`${id}_crown`, cx, 4.24, cz, deckW, 0.44, deckD, archTrimMat, {
        isBankWall: true,
        isLowProp: false,
        isWalkable: true,
        district,
      });
    };

    // Grounded Storefront Builder: cornice + door + fascia + windows + shutters + raised 0.12m sidewalk + optional grounded hanging sign
    const addShopFacade = (
      id: string,
      x: number,
      z: number,
      w: number,
      h: number,
      d: number,
      face: 'n' | 's' | 'e' | 'w',
      trimColorMat: THREE.Material,
      district: DistrictId,
      signMat?: THREE.Material,
      yBase: number = 0
    ): void => {
      const cornice = new THREE.Mesh(
        this.getBoxGeo(w + 0.28, 0.24, d + 0.28),
        archTrimMat
      );
      cornice.position.set(x, yBase + h - 0.12, z);
      cornice.castShadow = true;
      this.rootGroup.add(cornice);

      const isZFace = face === 'n' || face === 's';
      const signDir = face === 's' || face === 'e' ? 1 : -1;
      const faceX = isZFace ? x : x + signDir * (w * 0.5 + 0.05);
      const faceZ = isZFace ? z + signDir * (d * 0.5 + 0.05) : z;
      const rotY =
        face === 's' ? 0 : face === 'n' ? Math.PI : face === 'e' ? Math.PI / 2 : -Math.PI / 2;

      const facadeGroup = new THREE.Group();
      facadeGroup.position.set(faceX, yBase, faceZ);
      facadeGroup.rotation.y = rotY;

      const door = new THREE.Mesh(this.getBoxGeo(1.7, 2.4, 0.14), woodCrateMat);
      door.position.set(0, 1.24, 0);
      const doorFrame = new THREE.Mesh(this.getBoxGeo(2.0, 2.55, 0.1), archTrimMat);
      doorFrame.position.set(0, 1.3, -0.02);
      const fascia = new THREE.Mesh(this.getBoxGeo(4.6, 0.52, 0.14), trimColorMat);
      fascia.position.set(0, 2.85, 0.02);
      const winL = new THREE.Mesh(this.getBoxGeo(1.1, 1.15, 0.1), windowGlassMat);
      winL.position.set(-2.6, 1.65, 0);
      const winR = new THREE.Mesh(this.getBoxGeo(1.1, 1.15, 0.1), windowGlassMat);
      winR.position.set(2.6, 1.65, 0);
      const shL = new THREE.Mesh(this.getBoxGeo(0.55, 1.15, 0.12), shutterMat);
      shL.position.set(-3.4, 1.65, 0.02);
      const shR = new THREE.Mesh(this.getBoxGeo(0.55, 1.15, 0.12), shutterMat);
      shR.position.set(3.4, 1.65, 0.02);
      facadeGroup.add(doorFrame, door, fascia, winL, winR, shL, shR);

      if (h >= 4.4) {
        const upWinL = new THREE.Mesh(this.getBoxGeo(1.0, 1.1, 0.1), windowGlassMat);
        upWinL.position.set(-2.2, 3.65, 0);
        const upWinR = new THREE.Mesh(this.getBoxGeo(1.0, 1.1, 0.1), windowGlassMat);
        upWinR.position.set(2.2, 3.65, 0);
        const upShL = new THREE.Mesh(this.getBoxGeo(0.45, 1.1, 0.12), shutterMat);
        upShL.position.set(-2.95, 3.65, 0.02);
        const upShR = new THREE.Mesh(this.getBoxGeo(0.45, 1.1, 0.12), shutterMat);
        upShR.position.set(2.95, 3.65, 0.02);
        facadeGroup.add(upWinL, upWinR, upShL, upShR);
      }

      this.rootGroup.add(facadeGroup);

      // Raised 0.12m sidewalk curb directly fronting this storefront
      const swDepth = 1.1;
      const swX = isZFace ? x : x + signDir * (w * 0.5 + swDepth * 0.5);
      const swZ = isZFace ? z + signDir * (d * 0.5 + swDepth * 0.5) : z;
      const swW = isZFace ? w + 0.6 : swDepth;
      const swD = isZFace ? swDepth : d + 0.6;
      addSidewalk(`${id}_sidewalk_${face}`, swX, swZ, swW, swD, district, yBase);

      // Grounded hanging tavern sign mounted directly onto this storefront fascia
      if (signMat) {
        const signOffset = 0.85;
        const sx = isZFace ? x + 1.8 : x + signDir * (w * 0.5 + signOffset);
        const sz = isZFace ? z + signDir * (d * 0.5 + signOffset) : z + 1.8;
        const signY = yBase + Math.min(3.2, h - 0.45);
        addGroundedStorefrontSign(`${id}_sign_${face}`, sx, signY, sz, rotY, signMat, district);
      }
    };

    // Rooftop Wooden Pergola + Chimney Cover helper
    const addWoodenPergola = (
      id: string,
      x: number,
      yBase: number,
      z: number,
      w: number,
      d: number
    ): void => {
      const pergola = new THREE.Group();
      pergola.name = id;
      pergola.position.set(x, yBase, z);
      const postH = 2.45;
      const postGeo = this.getBoxGeo(0.22, postH, 0.22);
      for (const px of [-w * 0.45, w * 0.45]) {
        for (const pz of [-d * 0.42, d * 0.42]) {
          const post = new THREE.Mesh(postGeo, woodCrateMat);
          post.position.set(px, postH * 0.5, pz);
          post.castShadow = true;
          pergola.add(post);
        }
      }
      const railGeo = this.getBoxGeo(w, 0.18, 0.2);
      for (const pz of [-d * 0.42, d * 0.42]) {
        const rail = new THREE.Mesh(railGeo, woodCrateMat);
        rail.position.set(0, postH + 0.05, pz);
        pergola.add(rail);
      }
      const beamCount = Math.max(4, Math.round(w / 1.4));
      const slatGeo = this.getBoxGeo(0.16, 0.14, d + 0.4);
      for (let i = 0; i < beamCount; i++) {
        const bx = ((i + 0.5) / beamCount - 0.5) * (w - 0.8);
        const slat = new THREE.Mesh(slatGeo, woodCrateMat);
        slat.position.set(bx, postH + 0.18, 0);
        slat.castShadow = true;
        pergola.add(slat);
      }
      this.rootGroup.add(pergola);
    };

    // =========================================================================
    // DISTRICT 1: PLAZA — Central Piazza Fountain, Spire & Cafe Hub
    // =========================================================================
    // Stepped Roman Fountain + Tall Central Spire Landmark at (0, 0, -1.5)
    addBoxCollider('fountain_apron', 0, 0, -1.5, 5.0, 0.16, 5.0, sidewalkMat, {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      district: 'plaza',
    });
    addBoxCollider('fountain_basin', 0, 0.16, -1.5, 3.6, 0.56, 3.6, archTravertineMat, {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      district: 'plaza',
    });
    const fountainWater = new THREE.Mesh(this.getBoxGeo(2.9, 0.12, 2.9), waterMat);
    fountainWater.position.set(0, 0.68, -1.5);
    this.rootGroup.add(fountainWater);
    this.fountainWaterMesh = fountainWater;

    addBoxCollider('fountain_spire_base', 0, 0.56, -1.5, 0.9, 2.0, 0.9, archTrimMat, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: true,
      district: 'plaza',
    });
    const fountainTopBowl = new THREE.Mesh(
      this.getBoxGeo(1.55, 0.2, 1.55),
      archTravertineMat
    );
    fountainTopBowl.position.set(0, 2.48, -1.5);
    fountainTopBowl.castShadow = true;
    this.rootGroup.add(fountainTopBowl);

    addBoxCollider('fountain_spire_shaft', 0, 2.56, -1.5, 0.52, 3.8, 0.52, archTravertineMat, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: true,
      district: 'plaza',
    });
    const spireFinial = new THREE.Mesh(this.getBoxGeo(0.36, 0.52, 0.36), signGoldMat);
    spireFinial.position.set(0, 6.62, -1.5);
    this.rootGroup.add(spireFinial);

    // Asymmetric Roman Archways framing the Piazza
    addArchway('arch_n', 0, -7.8, 'z', 'plaza'); // Supports Hero Pigeon diorama at (0, 4.72, -7.8)
    addArchway('arch_w', -11.5, -1.5, 'x', 'plaza');
    addArchway('arch_e', 11.5, -1.5, 'x', 'plaza');

    addWallLantern(-3.3, 3.0, -8.5, Math.PI);
    addWallLantern(3.3, 3.0, -8.5, Math.PI);
    addWallLantern(12.2, 3.0, -4.8, Math.PI / 2);
    addWallLantern(12.2, 3.0, 1.8, Math.PI / 2);

    // Asymmetric Raised Cafe Esplanades (North y = 3.2m, West y = 2.6m)
    const esplanadeNorthH = 3.2;
    const esplanadeWestH = 2.6;
    addBankWall('esplanade_north', -3.5, -17.5, 34, 8, archTravertineMat, esplanadeNorthH, true, 'plaza');
    addSidewalk('esplanade_north_curb', -1.5, -12.95, 29, 1.1, 'plaza');
    addBankWall('esplanade_west', -18.5, -2.0, 8, 23, archTravertineMat, esplanadeWestH, true, 'plaza');
    addSidewalk('esplanade_west_curb', -13.95, -2.0, 1.1, 22, 'plaza');

    // Stone Bridges from Arch N & Arch W crowns onto Esplanades
    addBoxCollider('bridge_arch_n', 0, 3.4, -11.1, 2.6, 0.5, 5.0, archTravertineMat, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: true,
      district: 'plaza',
    });
    addBoxCollider('bridge_arch_w', -13.8, 2.8, -1.5, 3.2, 0.5, 2.6, archTravertineMat, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: true,
      district: 'plaza',
    });

    // Wide Roman Staircases onto Esplanades
    addRomanStaircase('stair_piazza_ne', 21.5, -17.5, -1, 0, 6.0, esplanadeNorthH, 8.0, 18, 'plaza');
    addRomanStaircase('stair_piazza_w', -18.5, 17.5, 0, -1, 6.0, esplanadeWestH, 8.0, 16, 'plaza');

    // Bistro Tables, Planters, Bounce Umbrellas & Awnings in Piazza
    addBistroTable('esplanade_table_n1', -9.5, esplanadeNorthH, -17.5, 'plaza');
    addBistroTable('esplanade_table_n2', 4.5, esplanadeNorthH, -17.5, 'plaza');
    addBistroTable('esplanade_table_w1', -19.5, esplanadeWestH, -7.5, 'plaza');
    addBistroTable('esplanade_table_w2', -19.5, esplanadeWestH, 4.0, 'plaza');
    addBistroTable('patio_table_se1', 11.5, 0, 14.5, 'plaza');
    addBistroTable('patio_table_se2', 16.5, 0, 13.5, 'plaza');
    addPlanter('planter_plaza_se1', 14.2, 0, 15.8, 'plaza');
    addPlanter('planter_plaza_ne1', 9.0, 0, -11.8, 'plaza');

    addBounceAwning('awning_esplanade_n', -8.5, -12.3, 0, 4.4, 2.1, 2.05, awningOliveMat, 'plaza');
    addBounceAwning('awning_esplanade_w', -13.3, -6.5, Math.PI / 2, 4.2, 2.1, 1.85, awningTerracottaMat, 'plaza');
    addMarketUmbrella('umbrella_w', -7.2, 2.2, awningTerracottaMat, 'plaza');
    addMarketUmbrella('umbrella_e', 7.5, 1.8, awningOliveMat, 'plaza');
    addMarketUmbrella('umbrella_se_patio', 12.5, 10.5, awningGelatoMat, 'plaza');

    // South-West Piazza Trattoria Building ("Trattoria Corked")
    addBankWall('shop_plaza_trattoria', -9.0, 19.0, 10, 7, terracottaMat, 4.6, true, 'plaza');
    addShopFacade('shop_plaza_trattoria', -9.0, 19.0, 10, 4.6, 7, 'n', awningTerracottaMat, 'plaza', signTrattoriaMat);
    addBounceAwning('awning_trattoria_n', -11.2, 14.3, 0, 4.0, 2.0, 2.1, awningTerracottaMat, 'plaza');
    addCrate('crate_trattoria_w', -14.8, 17.5, 'plaza');

    // Piazza Trick-Shot Bumpers, Bank Boards & Coolers
    addVespaScooterBumper('bumper_scooter_plaza_se', 9.5, 0, 12.2, -Math.PI / 5, vespaCreamMat, 'plaza');
    addVespaScooterBumper('bumper_scooter_plaza_nw', -11.5, 0, -10.5, Math.PI / 4, vespaTealMat, 'plaza');
    addBistroMenuBoard('bumper_bistro_plaza_s', -6.8, 0, 10.8, Math.PI / 5, 'plaza');
    addBistroMenuBoard('bumper_bistro_plaza_e', 15.5, 0, 4.5, -Math.PI / 4, 'plaza');
    addBankBoard('bankboard_warmup_ne', 6.8, -4.5, -Math.PI / 3, 2.7, true, 'plaza');
    addBankBoard('bankboard_piazza_sw', -7.5, 14.5, Math.PI / 4, 2.4, false, 'plaza');

    addCopperMirrorSign('copper_mirror_piazza_nw', -14.0, 4.2, -13.0, Math.PI / 4, -1.2, -1.2, 'plaza');
    addCopperMirrorSign('copper_mirror_piazza_e', 13.8, 4.1, -6.2, -Math.PI / 4, -1.6, 1.1, 'plaza');

    addFizzCooler('cooler_plaza_nw', -8.5, -8.5);
    addFizzCooler('cooler_plaza_se', 10.5, 8.2);

    // Piazza Clotheslines
    addClothesline('wire_piazza_ew', 0, 4.95, -1.5, 21.5, false, 'plaza');
    addClothesline('wire_piazza_ns', 0, 4.95, -1.0, 12.0, true, 'plaza');

    // =========================================================================
    // DISTRICT 2: MARKET — Campo Open-Air Market & Campanile Clocktower
    // =========================================================================
    // Tall Market Clocktower / Campanile Landmark at (-47, 0, -43)
    addSidewalk('campanile_apron', -47.0, -43.0, 7.6, 7.6, 'market');
    addBankWall('market_campanile_base', -47.0, -43.0, 5.4, 5.4, sandstoneTallMat, 10.8, false, 'market');
    addBoxCollider('market_campanile_belfry', -47.0, 10.8, -43.0, 4.2, 2.6, 4.2, archTravertineMat, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: false,
      district: 'market',
    });
    const spireRoof = new THREE.Mesh(
      this.trackGeo(new THREE.ConeGeometry(3.1, 2.4, 4)),
      roofTileMat
    );
    spireRoof.rotation.y = Math.PI / 4;
    spireRoof.position.set(-47.0, 14.6, -43.0);
    this.rootGroup.add(spireRoof);
    // Clock dials on East & South faces of Campanile
    const clockFaceGeo = this.trackGeo(new THREE.CylinderGeometry(0.95, 0.95, 0.14, 16));
    const clockE = new THREE.Mesh(clockFaceGeo, signTrattoriaMat);
    clockE.rotation.z = Math.PI / 2;
    clockE.position.set(-44.26, 8.8, -43.0);
    const clockS = new THREE.Mesh(clockFaceGeo, signTrattoriaMat);
    clockS.rotation.x = Math.PI / 2;
    clockS.position.set(-47.0, 8.8, -40.26);
    this.rootGroup.add(clockE, clockS);

    // Market 2-story buildings with walkable roofs & grounded storefronts
    addBankWall('shop_market_nw', -48.0, -23.0, 12, 10, terracottaMat, 5.2, true, 'market');
    addShopFacade('shop_market_nw', -48.0, -23.0, 12, 5.2, 10, 'e', awningTerracottaMat, 'market', signCorkedMat);
    addShopFacade('shop_market_nw', -48.0, -23.0, 12, 5.2, 10, 's', awningTerracottaMat, 'market');
    addBounceAwning('awning_market_nw_e', -40.8, -26.2, Math.PI / 2, 4.2, 2.1, 2.15, awningTerracottaMat, 'market');

    addBankWall('shop_market_north', -29.5, -41.0, 11, 10, ochreMat, 5.4, true, 'market');
    addShopFacade('shop_market_north', -29.5, -41.0, 11, 5.4, 10, 's', awningOliveMat, 'market', signTrattoriaMat);
    addShopFacade('shop_market_north', -29.5, -41.0, 11, 5.4, 10, 'w', awningOliveMat, 'market');
    addBounceAwning('awning_market_north_s', -32.2, -34.8, 0, 4.4, 2.1, 2.15, awningOliveMat, 'market');

    addBankWall('shop_market_ne', -11.0, -41.5, 10, 9, creamMat, 5.8, true, 'market');
    addShopFacade('shop_market_ne', -11.0, -41.5, 10, 5.8, 9, 's', awningGelatoMat, 'market', signCorkedMat);
    addBounceAwning('awning_market_ne_w', -17.2, -41.5, Math.PI / 2, 4.4, 2.1, 2.2, awningGelatoMat, 'market');

    addBoxCollider('bridge_market_north', -20.0, 4.7, -41.2, 8.2, 0.7, 3.8, archTravertineMat, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: true,
      district: 'market',
    });

    addBankWall('shop_market_west', -49.0, 0.0, 10, 12, sandstoneMat, 4.8, true, 'market');
    addShopFacade('shop_market_west', -49.0, 0.0, 10, 4.8, 12, 'e', awningTerracottaMat, 'market', signCorkedMat);
    addBounceAwning('awning_market_west_e', -42.8, 3.2, Math.PI / 2, 4.2, 2.1, 2.05, awningTerracottaMat, 'market');

    // Open-air Market Stalls + Stacked Crates
    const addMarketStall = (
      id: string,
      x: number,
      z: number,
      rotY: number,
      canopyMat: THREE.Material,
      bouncePad: boolean
    ): void => {
      const stallGroup = new THREE.Group();
      stallGroup.position.set(x, 0, z);
      stallGroup.rotation.y = rotY;
      const postGeo = this.getBoxGeo(0.14, 2.35, 0.14);
      for (const px of [-1.35, 1.35]) {
        for (const pz of [-0.65, 0.65]) {
          const post = new THREE.Mesh(postGeo, woodCrateMat);
          post.position.set(px, 1.18, pz);
          post.castShadow = true;
          stallGroup.add(post);
        }
      }
      this.rootGroup.add(stallGroup);

      // Counter collider (walkable step-up crate table)
      const counter = new THREE.Mesh(this.getBoxGeo(2.6, 0.92, 1.15), woodCrateMat);
      counter.position.set(x, 0.46, z);
      counter.rotation.y = rotY;
      counter.castShadow = true;
      counter.receiveShadow = true;
      this.rootGroup.add(counter);
      this.registerCollider(counter, {
        isFloor: false,
        isBankWall: false,
        isLowProp: true,
        isWalkable: true,
        district: 'market',
        colliderId: `${id}_counter`,
      });

      if (bouncePad) {
        addBounceAwning(`${id}_canopy`, x, z, rotY, 3.1, 1.75, 2.42, canopyMat, 'market');
      } else {
        const canopy = new THREE.Mesh(this.getBoxGeo(3.1, 0.16, 1.75), canopyMat);
        canopy.position.set(x, 2.34, z);
        canopy.rotation.y = rotY;
        canopy.castShadow = true;
        this.rootGroup.add(canopy);
        this.registerCollider(canopy, {
          isFloor: false,
          isBankWall: false,
          isLowProp: false,
          isWalkable: true,
          district: 'market',
          colliderId: `${id}_canopy`,
        });
      }
    };

    addMarketStall('stall_campo_1', -34.0, -24.0, 0, awningTerracottaMat, true);
    addMarketStall('stall_campo_2', -27.0, -24.0, 0, awningOliveMat, false);
    addMarketStall('stall_campo_3', -37.0, -14.0, Math.PI / 2, awningGelatoMat, true);
    addMarketStall('stall_campo_4', -33.0, -4.0, 0, awningTerracottaMat, false);
    addMarketStall('stall_campo_5', -38.0, -34.0, Math.PI / 6, awningOliveMat, true);
    addMarketStall('stall_campo_6', -24.0, -31.0, -Math.PI / 6, awningGelatoMat, false);

    // Stacked produce/wine crates
    addCrate('crate_market_1', -31.8, -24.2, 'market');
    addCrate('crate_market_2', -31.8, -23.1, 'market', 0, 0.85);
    addCrate('crate_market_3', -28.6, -24.2, 'market');
    addCrate('crate_market_4', -35.2, -4.2, 'market');

    // Market Coolers, Street Bumpers, Mirrors & Bank Boards
    addFizzCooler('cooler_market_center', -31.0, -20.5);
    addFizzCooler('cooler_market_north', -33.0, -33.5);
    addFizzCooler('cooler_market_south', -36.0, 2.5);

    addBistroMenuBoard('bumper_bistro_market_w', -40.5, 0, -19.5, Math.PI / 4, 'market');
    addVespaScooterBumper('bumper_scooter_market_n', -26.5, 0, -34.0, -Math.PI / 3, vespaTerracottaMat, 'market');
    addBistroMenuBoard('bumper_bistro_market_s', -31.0, 0, 6.5, -Math.PI / 5, 'market');
    addBankBoard('bankboard_market_nw', -40.0, -39.5, Math.PI / 4, 2.6, false, 'market');
    addCopperMirrorSign('copper_mirror_market_nw', -41.0, 4.2, -28.8, Math.PI / 4, -1.2, 1.2, 'market');
    addCopperMirrorSign('copper_mirror_market_ne', -16.8, 4.3, -36.0, -Math.PI / 4, 1.2, -1.2, 'market');

    addClothesline('wire_market_lane', -48.5, 5.0, -11.5, 16.0, true, 'market');
    addClothesline('wire_market_corso', -20.0, 5.2, -31.5, 22.0, false, 'market');

    // =========================================================================
    // DISTRICT 3: CANAL — Venetian/Tiber Canal, Arched Bridge & Balconies
    // =========================================================================
    const quayH = 0.96;
    // West & East Canal Quays (y = 0.96m) framing inner water channel x in [37.5, 47.5]
    addBoxCollider('canal_quay_west', 32.75, 0, 0, 9.5, quayH, 92, archTravertineMat, {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      district: 'canal',
    });
    addBoxCollider('canal_quay_east', 54.5, 0, 0, 14.0, quayH, 92, archTravertineMat, {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      district: 'canal',
    });

    // Wide Roman steps onto Quays from Plaza & North/South avenues
    addRomanStaircase('stair_quay_w_mid', 24.5, 8.0, 1, 0, 5.0, quayH, 3.5, 6, 'canal', 0, false);
    addRomanStaircase('stair_quay_w_n', 24.5, -28.0, 1, 0, 5.0, quayH, 3.5, 6, 'canal', 0, false);
    addRomanStaircase('stair_quay_n_w', 32.75, -49.5, 0, 1, 6.0, quayH, 3.5, 6, 'canal', 0, false);
    addRomanStaircase('stair_quay_s_w', 32.75, 49.5, 0, -1, 6.0, quayH, 3.5, 6, 'canal', 0, false);
    addRomanStaircase('stair_quay_n_e', 54.5, -49.5, 0, 1, 6.0, quayH, 3.5, 6, 'canal', 0, false);
    addRomanStaircase('stair_quay_s_e', 54.5, 49.5, 0, -1, 6.0, quayH, 3.5, 6, 'canal', 0, false);

    // Visual Inner Canal Water Channel (x in [37.5, 47.5], z in [-46, 46])
    const canalGeo = this.trackGeo(new THREE.PlaneGeometry(10.0, 92));
    canalGeo.rotateX(-Math.PI / 2);
    const canalWater = new THREE.Mesh(canalGeo, riverWaterMat);
    canalWater.position.set(42.5, 0.04, 0);
    this.rootGroup.add(canalWater);
    this.canalWaterMesh = canalWater;

    // Floating Gondola / Raft bounce pads inside the water channel so players can spring right back out!
    const addCanalRaftPad = (id: string, z: number): void => {
      addBoxCollider(id, 42.5, 0.02, z, 2.2, 0.24, 3.8, woodCrateMat, {
        isBankWall: false,
        isLowProp: false,
        isWalkable: true,
        isBouncePad: true,
        bounceVelocity: GameConfig.player.awningBounceVelY,
        district: 'canal',
      });
    };
    addCanalRaftPad('canal_raft_n', -16.0);
    addCanalRaftPad('canal_raft_s', 16.0);

    // Stepped Roman Arched Stone Bridge Landmark at z = 0 spanning x in [36.5, 48.5]
    addRomanStaircase('bridge_canal_step_w', 36.5, 0, 1, 0, 6.4, 2.24, 4.0, 12, 'canal', quayH, true);
    addRomanStaircase('bridge_canal_step_e', 48.5, 0, -1, 0, 6.4, 2.24, 4.0, 12, 'canal', quayH, true);
    addBoxCollider('bridge_canal_crown', 42.5, 2.7, 0, 4.2, 0.5, 6.4, archTravertineMat, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: true,
      district: 'canal',
    });
    // Bridge crown bankable side parapets
    addBoxCollider('bridge_canal_parapet_n', 42.5, 3.2, -3.15, 4.4, 0.85, 0.5, archTrimMat, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: true,
      district: 'canal',
    });
    addBoxCollider('bridge_canal_parapet_s', 42.5, 3.2, 3.15, 4.4, 0.85, 0.5, archTrimMat, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: true,
      district: 'canal',
    });
    // Visual arch rib under bridge over canal water
    const archSpanGeo = this.getBoxGeo(2.2, 0.45, 5.8);
    for (let i = 0; i < 5; i++) {
      const t = (i / 4) * 2 - 1;
      const rib = new THREE.Mesh(archSpanGeo, i === 2 ? archTrimMat : archTravertineMat);
      rib.position.set(42.5 + t * 3.8, 1.55 + (1 - t * t) * 1.05, 0);
      rib.rotation.z = -t * 0.34;
      this.rootGroup.add(rib);
    }

    // North & South Timber Footbridges across the Inner Canal (z = -30, z = +30)
    addBoxCollider('footbridge_canal_n', 42.5, quayH - 0.1, -30.0, 10.6, 0.24, 4.2, woodCrateMat, {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      district: 'canal',
    });
    addBoxCollider('footbridge_canal_s', 42.5, quayH - 0.1, 30.0, 10.6, 0.24, 4.2, woodCrateMat, {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      district: 'canal',
    });

    // NE Bakery ("Forno d'Oro" -> CORKED) at (28, 0, -36.5)
    addBankWall('shop_canal_bakery', 28.0, -36.5, 12, 11, creamMat, 4.6, true, 'canal');
    addShopFacade('shop_canal_bakery', 28.0, -36.5, 12, 4.6, 11, 'w', awningTerracottaMat, 'canal', signTrattoriaMat);
    addShopFacade('shop_canal_bakery', 28.0, -36.5, 12, 4.6, 11, 's', awningTerracottaMat, 'canal');
    addBoxCollider('shop_canal_bakery_chimney', 31.8, 4.6, -40.2, 1.4, 1.2, 1.4, terracottaNarrowMat, {
      isBankWall: true,
      isLowProp: true,
      isWalkable: true,
      district: 'canal',
    });
    addBounceAwning('awning_canal_bakery', 20.8, -36.5, Math.PI / 2, 4.6, 2.1, 2.1, awningTerracottaMat, 'canal');

    // West Canal Palazzo 2nd-floor Balcony Walkway (x: [23, 28], z: [-24, -8], y = 3.4m)
    addBoxCollider('balcony_canal_west', 25.5, 2.9, -16.0, 5.0, 0.5, 16.0, archTravertineMat, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: true,
      district: 'canal',
    });
    // Supporting palazzo colonnade pillars underneath West Balcony
    for (const pz of [-22.5, -16.0, -9.5]) {
      addBankWall(`balcony_w_pillar_${pz}`, 23.6, pz, 1.0, 1.0, archTravertineMat, 2.9, false, 'canal');
      addBankWall(`balcony_w_pillar_e_${pz}`, 27.4, pz, 1.0, 1.0, archTravertineMat, 2.9, false, 'canal');
    }

    // East Riva Waterfront 2nd-floor Balcony Terrace (x: [53, 59.5], z: [-22, 18], y = 3.6m)
    addBoxCollider('balcony_canal_east', 56.25, 3.1, -2.0, 6.5, 0.5, 40.0, archTravertineMat, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: true,
      district: 'canal',
    });
    for (const pz of [-19.5, -12.0, 8.0, 15.5]) {
      addBankWall(`balcony_e_pillar_${pz}`, 53.6, pz, 1.1, 1.1, archTravertineMat, 3.1, false, 'canal');
      addBankWall(`balcony_e_pillar_e_${pz}`, 58.9, pz, 1.1, 1.1, archTravertineMat, 3.1, false, 'canal');
    }
    // Grounded Canal-facing Storefront under East Riva Balcony
    addBankWall('shop_canal_east_core', 57.5, -2.0, 4.0, 14.0, ochreMat, 3.1, false, 'canal');
    addShopFacade('shop_canal_east_core', 57.5, -2.0, 4.0, 2.15, 14.0, 'w', awningOliveMat, 'canal', signCorkedMat, quayH);

    // Breezy Updraft Air Vents (isBouncePad: true) along the Canal Quays
    const addAirVentPad = (id: string, x: number, yBase: number, z: number): void => {
      const frame = new THREE.Mesh(this.getBoxGeo(2.4, 0.14, 2.4), ironMat);
      frame.position.set(x, yBase + 0.07, z);
      this.rootGroup.add(frame);
      const col = new THREE.Mesh(this.getBoxGeo(2.2, 0.18, 2.2), brassMat);
      col.position.set(x, yBase + 0.09, z);
      this.rootGroup.add(col);
      this.registerCollider(col, {
        isFloor: false,
        isBankWall: false,
        isLowProp: true,
        isWalkable: true,
        isBouncePad: true,
        bounceVelocity: GameConfig.player.awningBounceVelY,
        district: 'canal',
        colliderId: id,
      });

      const ventRibbonGeo = this.getBoxGeo(0.08, 0.85, 0.24);
      const ribbon = new THREE.Mesh(ventRibbonGeo, windRibbonMat);
      ribbon.position.set(x, yBase + 0.5, z);
      this.rootGroup.add(ribbon);
      this.canalVentRibbons.push({ mesh: ribbon, baseX: x, baseY: yBase });
    };

    addAirVentPad('vent_canal_west', 35.5, quayH, -12.0);
    addAirVentPad('vent_canal_east_n', 50.5, quayH, -16.0);
    addAirVentPad('vent_canal_east_s', 50.5, quayH, 16.0);
    addAirVentPad('vent_canal_promenade', 58.5, quayH, 32.0);

    // Canal Street-Level Bumpers, Bank Boards, Copper Mirrors & Coolers
    addVespaScooterBumper('bumper_scooter_canal_w', 31.5, quayH, -5.5, Math.PI / 4, vespaTealMat, 'canal');
    addBistroMenuBoard('bumper_bistro_canal_e', 50.0, quayH, 5.5, -Math.PI / 4, 'canal');
    addBistroMenuBoard('bumper_bistro_canal_n', 21.5, 0, -26.5, Math.PI / 5, 'canal');
    addBankBoard('bankboard_canal_promenade', 50.5, -6.5, Math.PI / 4, 2.6, false, 'canal');
    addCopperMirrorSign('copper_mirror_canal_bakery', 21.0, 4.1, -30.2, Math.PI / 4, 1.4, -1.4, 'canal');
    addCopperMirrorSign('copper_mirror_canal_east', 52.2, 4.1, 18.8, -Math.PI / 4, 1.4, -1.2, 'canal');

    addFizzCooler('cooler_canal_bridge_w', 34.5, 6.5, quayH);
    addFizzCooler('cooler_canal_bridge_e', 50.5, -22.0, quayH);
    addFizzCooler('cooler_canal_south', 33.0, 36.0, quayH);

    // Canal Overhead Clotheslines
    addClothesline('wire_canal_bridge', 42.0, 5.0, -10.0, 28.0, false, 'canal');
    addClothesline('wire_canal_north', 42.5, 4.8, -24.0, 26.0, false, 'canal');
    addClothesline('wire_canal_south', 42.5, 4.8, 22.0, 26.0, false, 'canal');

    // =========================================================================
    // DISTRICT 4: ROOFTOPS — Terracotta Rooftops & Pergola Terraces
    // =========================================================================
    // Gelateria Corked (h = 3.6m)
    addBankWall('roof_gelateria', -40.0, 30.0, 12, 12, creamMat, 3.6, true, 'rooftops');
    addShopFacade('roof_gelateria', -40.0, 30.0, 12, 3.6, 12, 'n', awningGelatoMat, 'rooftops', signCorkedMat);
    addShopFacade('roof_gelateria', -40.0, 30.0, 12, 3.6, 12, 'e', awningGelatoMat, 'rooftops');
    addWoodenPergola('pergola_gelateria', -40.0, 3.6, 30.0, 7.0, 6.5);
    addBoxCollider('chimney_gelateria', -44.2, 3.6, 34.2, 1.3, 1.1, 1.3, terracottaNarrowMat, {
      isBankWall: true,
      isLowProp: true,
      isWalkable: true,
      district: 'rooftops',
    });
    addBounceAwning('awning_gelateria_n', -40.0, 22.8, 0, 4.6, 2.2, 2.05, awningGelatoMat, 'rooftops');

    // SW Upper Terrace (h = 4.8m) linked to Gelateria via bridge
    addBankWall('roof_terrace_sw', -45.0, 46.0, 14, 12, ochreMat, 4.8, true, 'rooftops');
    addShopFacade('roof_terrace_sw', -45.0, 46.0, 14, 4.8, 12, 'e', awningTerracottaMat, 'rooftops', signTrattoriaMat);
    addBoxCollider('bridge_rooftops_sw', -42.0, 3.6, 38.0, 4.2, 0.6, 4.2, archTravertineMat, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: true,
      district: 'rooftops',
    });
    addBounceAwning('awning_terrace_sw_e', -36.8, 46.0, Math.PI / 2, 4.4, 2.2, 2.1, awningTerracottaMat, 'rooftops');

    // Central Pergola Terrace (h = 2.8m) with wide Roman staircase from Piazza
    addBankWall('roof_pergola_central', -21.0, 36.0, 14, 12, sandstoneMat, 2.8, true, 'rooftops');
    addSidewalk('pergola_central_curb', -13.45, 36.0, 1.1, 12, 'rooftops');
    addRomanStaircase('stair_rooftops_central', -21.0, 22.5, 0, 1, 5.8, 2.8, 7.5, 16, 'rooftops');
    addWoodenPergola('pergola_central', -21.0, 2.8, 36.0, 9.0, 8.0);
    addBoxCollider('chimney_pergola_central', -15.6, 2.8, 40.4, 1.4, 1.15, 1.4, terracottaNarrowMat, {
      isBankWall: true,
      isLowProp: true,
      isWalkable: true,
      district: 'rooftops',
    });
    addBounceAwning('awning_pergola_to_high', -19.0, 43.3, 0, 4.6, 2.0, 2.85, awningOliveMat, 'rooftops');

    // High South Trattoria Terrace (h = 5.4m)
    addBankWall('roof_trattoria_south', -19.0, 50.0, 14, 10, terracottaMat, 5.4, true, 'rooftops');
    addShopFacade('roof_trattoria_south', -19.0, 50.0, 14, 5.4, 10, 'e', awningOliveMat, 'rooftops', signTrattoriaMat);
    addBoxCollider('chimney_trattoria_south', -24.2, 5.4, 53.2, 1.4, 1.2, 1.4, archTravertineMat, {
      isBankWall: true,
      isLowProp: true,
      isWalkable: true,
      district: 'rooftops',
    });

    // SE Open Portico Loggia ("Portico del Tevere") -> airy 2-wall colonnade + walkable 4.2m roof
    addBankWall('loggia_col_nw', -1.0, 29.0, 2.0, 2.0, sandstoneMat, 3.6, false, 'rooftops');
    addBankWall('loggia_col_ne', 17.0, 29.0, 2.0, 2.0, sandstoneMat, 3.6, false, 'rooftops');
    addBankWall('loggia_col_sw', -1.0, 37.0, 2.0, 2.0, sandstoneMat, 3.6, false, 'rooftops');
    addBankWall('loggia_col_se', 17.0, 37.0, 2.0, 2.0, sandstoneMat, 3.6, false, 'rooftops');
    addBankWall('loggia_center_pier_n', 8.0, 29.0, 2.2, 1.6, sandstoneMat, 3.6, false, 'rooftops');
    addBankWall('loggia_center_pier_s', 8.0, 37.0, 2.2, 1.6, sandstoneMat, 3.6, false, 'rooftops');
    addBoxCollider('roof_colonnade_se', 8.0, 3.5, 33.0, 20.0, 0.7, 10.0, archTravertineMat, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: true,
      district: 'rooftops',
    });
    addBoxCollider('chimney_colonnade_se', 15.0, 4.2, 31.0, 1.3, 1.1, 1.3, terracottaNarrowMat, {
      isBankWall: true,
      isLowProp: true,
      isWalkable: true,
      district: 'rooftops',
    });
    addWallLantern(2.5, 2.8, 30.1, 0);
    addWallLantern(13.5, 2.8, 30.1, 0);
    addWallLantern(2.5, 2.8, 35.9, Math.PI);
    addWallLantern(13.5, 2.8, 35.9, Math.PI);
    addBounceAwning('awning_loggia_w', -3.2, 33.0, Math.PI / 2, 4.4, 2.2, 2.05, awningOliveMat, 'rooftops');
    addBounceAwning('awning_loggia_e', 19.2, 33.0, Math.PI / 2, 4.4, 2.2, 2.05, awningTerracottaMat, 'rooftops');

    // SE Pergola Terrace (h = 3.4m)
    addBankWall('roof_east_terrace', 15.0, 48.5, 14, 11, creamMat, 3.4, true, 'rooftops');
    addShopFacade('roof_east_terrace', 15.0, 48.5, 14, 3.4, 11, 'n', awningGelatoMat, 'rooftops', signCorkedMat);
    addWoodenPergola('pergola_east_terrace', 15.0, 3.4, 48.5, 9.0, 7.0);
    addBounceAwning('awning_east_terrace_w', 6.8, 48.5, Math.PI / 2, 4.2, 2.1, 2.05, awningGelatoMat, 'rooftops');

    // Rooftops Bumpers, Bank Boards, Mirrors, Coolers & Clotheslines
    addBistroMenuBoard('bumper_bistro_rooftops_w', -31.5, 0, 26.5, Math.PI / 4, 'rooftops');
    addVespaScooterBumper('bumper_scooter_rooftops_c', -7.5, 0, 27.5, -Math.PI / 5, vespaTerracottaMat, 'rooftops');
    addBistroMenuBoard('bumper_bistro_rooftops_s', -32.0, 0, 45.0, -Math.PI / 4, 'rooftops');
    addVespaScooterBumper('bumper_scooter_rooftops_e', 20.5, 0, 38.0, Math.PI / 3, vespaCreamMat, 'rooftops');
    addBankBoard('bankboard_rooftops_lane', -10.5, 43.5, Math.PI / 4, 2.6, false, 'rooftops');
    addCopperMirrorSign('copper_mirror_gelateria_ne', -33.2, 4.1, 23.2, -Math.PI / 4, -1.2, 1.2, 'rooftops');
    addCopperMirrorSign('copper_mirror_loggia_nw', -2.8, 4.1, 27.2, Math.PI / 4, 1.2, 1.2, 'rooftops');

    addFizzCooler('cooler_rooftops_w', -32.5, 38.5);
    addFizzCooler('cooler_rooftops_c', -5.5, 36.0);
    addFizzCooler('cooler_rooftops_e', 20.5, 26.5);

    addClothesline('wire_rooftops_west', -30.5, 4.3, 32.0, 16.0, false, 'rooftops');
    addClothesline('wire_rooftops_south', -2.0, 5.1, 48.5, 24.0, false, 'rooftops');

    // =========================================================================
    // OUTER PERIMETER TOWNHOUSES, RAISED SIDEWALKS & GATED VISTAS (halfSize = 62)
    // =========================================================================
    const thDepth = 6.0;
    const addTownhouse = (
      id: string,
      innerX: number,
      innerZ: number,
      span: number,
      height: number,
      mat: THREE.Material,
      side: 'n' | 's' | 'w',
      hasFlowerBoxes: boolean
    ): void => {
      const isHoriz = side === 'n' || side === 's';
      const w = isHoriz ? span : thDepth;
      const d = isHoriz ? thDepth : span;
      const cx = side === 'w' ? innerX - thDepth * 0.5 : innerX;
      const cz = side === 'n' ? innerZ - thDepth * 0.5 : side === 's' ? innerZ + thDepth * 0.5 : innerZ;

      addBankWall(id, cx, cz, w, d, mat, height, false);

      // Raised 0.12m sidewalk along street-facing perimeter edge
      const swDepth = 1.0;
      const swX = side === 'w' ? innerX + swDepth * 0.5 : cx;
      const swZ = side === 'n' ? innerZ + swDepth * 0.5 : side === 's' ? innerZ - swDepth * 0.5 : cz;
      addSidewalk(`${id}_sw`, swX, swZ, isHoriz ? span : swDepth, isHoriz ? swDepth : span);

      // Sloped terracotta tile roof
      const roofGroup = new THREE.Group();
      roofGroup.position.set(cx, height, cz);
      if (!isHoriz) {
        roofGroup.rotation.y = Math.PI / 2;
      }
      const roofW = span + 0.5;
      const slopeD = thDepth * 0.5 + 0.45;
      const slopeAngle = 0.36;
      const slopeGeo = this.getBoxGeo(roofW, 0.22, slopeD);

      const frontSlope = new THREE.Mesh(slopeGeo, roofTileMat);
      frontSlope.position.set(0, 0.68, thDepth * 0.25);
      frontSlope.rotation.x = slopeAngle;
      frontSlope.castShadow = true;

      const backSlope = new THREE.Mesh(slopeGeo, roofTileMat);
      backSlope.position.set(0, 0.68, -thDepth * 0.25);
      backSlope.rotation.x = -slopeAngle;

      const ridge = new THREE.Mesh(this.getBoxGeo(roofW + 0.1, 0.24, 0.38), archTrimMat);
      ridge.position.set(0, 1.24, 0);

      const cornice = new THREE.Mesh(
        this.getBoxGeo(roofW, 0.22, thDepth + 0.25),
        archTrimMat
      );
      cornice.position.set(0, -0.08, 0);
      roofGroup.add(frontSlope, backSlope, ridge, cornice);
      this.rootGroup.add(roofGroup);

      // Street-facing windows, olive shutters & flower boxes
      const faceGroup = new THREE.Group();
      if (side === 'n') {
        faceGroup.position.set(cx, 0, innerZ + 0.04);
      } else if (side === 's') {
        faceGroup.position.set(cx, 0, innerZ - 0.04);
        faceGroup.rotation.y = Math.PI;
      } else {
        faceGroup.position.set(innerX + 0.04, 0, cz);
        faceGroup.rotation.y = Math.PI / 2;
      }

      const winFloors = height >= 12.5 ? [4.2, 7.6, 10.6] : [4.2, 7.6];
      const winCount = span >= 10 ? 3 : 2;
      for (const wy of winFloors) {
        for (let wi = 0; wi < winCount; wi++) {
          const wx = ((wi + 0.5) / winCount - 0.5) * (span - 2.2);
          const pane = new THREE.Mesh(this.getBoxGeo(1.05, 1.45, 0.08), windowGlassMat);
          pane.position.set(wx, wy, 0);
          const shutL = new THREE.Mesh(this.getBoxGeo(0.52, 1.45, 0.1), shutterMat);
          shutL.position.set(wx - 0.82, wy, 0.02);
          const shutR = new THREE.Mesh(this.getBoxGeo(0.52, 1.45, 0.1), shutterMat);
          shutR.position.set(wx + 0.82, wy, 0.02);
          faceGroup.add(pane, shutL, shutR);

          if (hasFlowerBoxes && wy < 5.0) {
            const box = new THREE.Mesh(this.getBoxGeo(1.3, 0.24, 0.34), flowerBoxMat);
            box.position.set(wx, wy - 0.82, 0.16);
            const greens = new THREE.Mesh(this.getBoxGeo(1.18, 0.18, 0.26), foliageMat);
            greens.position.set(wx, wy - 0.64, 0.16);
            const blooms = new THREE.Mesh(this.getBoxGeo(0.9, 0.14, 0.18), blossomMat);
            blooms.position.set(wx, wy - 0.56, 0.18);
            faceGroup.add(box, greens, blooms);
          }
        }
      }
      this.rootGroup.add(faceGroup);
    };

    // North perimeter townhouses (gates at x = 0 and x = -36)
    addTownhouse('th_n1', -56.25, -arenaHalf, 11.5, 12.5, ochreTallMat, 'n', true);
    addTownhouse('th_n2', -45.5, -arenaHalf, 10.0, 10.5, creamTallMat, 'n', false);
    addTownhouse('th_n3', -26.0, -arenaHalf, 11.0, 11.5, terracottaTallMat, 'n', true);
    addTownhouse('th_n4', -15.25, -arenaHalf, 10.5, 13.0, sandstoneTallMat, 'n', true);
    addTownhouse('th_n5', -7.25, -arenaHalf, 5.5, 10.0, creamTallMat, 'n', false);

    addTownhouse('th_n6', 10.0, -arenaHalf, 11.0, 11.5, ochreTallMat, 'n', true);
    addTownhouse('th_n7', 21.5, -arenaHalf, 12.0, 13.0, terracottaTallMat, 'n', false);
    addTownhouse('th_n8', 33.5, -arenaHalf, 12.0, 10.5, creamTallMat, 'n', true);
    addTownhouse('th_n9', 45.5, -arenaHalf, 12.0, 12.5, sandstoneTallMat, 'n', true);
    addTownhouse('th_n10', 56.75, -arenaHalf, 10.5, 11.0, ochreTallMat, 'n', false);

    // South perimeter townhouses (gates at x = 0 and x = -36)
    addTownhouse('th_s1', -56.25, arenaHalf, 11.5, 11.5, creamTallMat, 's', true);
    addTownhouse('th_s2', -45.5, arenaHalf, 10.0, 13.0, terracottaTallMat, 's', false);
    addTownhouse('th_s3', -26.0, arenaHalf, 11.0, 10.0, ochreTallMat, 's', true);
    addTownhouse('th_s4', -15.25, arenaHalf, 10.5, 11.5, sandstoneTallMat, 's', true);
    addTownhouse('th_s5', -7.25, arenaHalf, 5.5, 13.0, terracottaTallMat, 's', false);

    addTownhouse('th_s6', 10.0, arenaHalf, 11.0, 12.5, creamTallMat, 's', true);
    addTownhouse('th_s7', 21.5, arenaHalf, 12.0, 10.5, ochreTallMat, 's', false);
    addTownhouse('th_s8', 33.5, arenaHalf, 12.0, 11.5, terracottaTallMat, 's', true);
    addTownhouse('th_s9', 45.5, arenaHalf, 12.0, 13.0, sandstoneTallMat, 's', true);
    addTownhouse('th_s10', 56.75, arenaHalf, 10.5, 10.5, creamTallMat, 's', false);

    // West perimeter townhouses (gates at z = 0 and z = -30)
    addTownhouse('th_w1', -arenaHalf, -56.25, 11.5, 11.5, terracottaTallMat, 'w', true);
    addTownhouse('th_w2', -arenaHalf, -42.5, 16.0, 13.0, sandstoneTallMat, 'w', false);
    addTownhouse('th_w3', -arenaHalf, -20.0, 11.0, 11.5, creamTallMat, 'w', true);
    addTownhouse('th_w4', -arenaHalf, -9.5, 10.0, 10.0, ochreTallMat, 'w', true);

    addTownhouse('th_w5', -arenaHalf, 10.0, 11.0, 13.0, terracottaTallMat, 'w', true);
    addTownhouse('th_w6', -arenaHalf, 21.5, 12.0, 11.5, ochreTallMat, 'w', false);
    addTownhouse('th_w7', -arenaHalf, 33.5, 12.0, 10.5, sandstoneTallMat, 'w', true);
    addTownhouse('th_w8', -arenaHalf, 45.5, 12.0, 12.5, creamTallMat, 'w', true);
    addTownhouse('th_w9', -arenaHalf, 56.75, 10.5, 11.0, terracottaTallMat, 'w', false);

    // Outer perimeter sniper watch-balconies overlooking N/S/W approaches (36m+ from center)
    addBoxCollider('perch_balcony_nw', -26.0, 5.4, -59.8, 6.0, 0.5, 4.4, archTravertineMat, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: true,
      district: 'market',
    });
    addBoxCollider('perch_balcony_ne', 21.5, 5.4, -59.8, 6.0, 0.5, 4.4, archTravertineMat, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: true,
      district: 'canal',
    });
    addBoxCollider('perch_balcony_s', 10.0, 5.4, 59.8, 6.0, 0.5, 4.4, archTravertineMat, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: true,
      district: 'rooftops',
    });
    addBoxCollider('perch_balcony_w', -59.8, 5.4, 10.0, 4.4, 0.5, 6.0, archTravertineMat, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: true,
      district: 'market',
    });

    // Wrought-Iron Gated Side-Street Vistas
    const addGatedSideStreet = (id: string, x: number, z: number, side: 'n' | 's' | 'w'): void => {
      const gateGroup = new THREE.Group();
      gateGroup.position.set(x, 0, z);
      if (side === 'w') {
        gateGroup.rotation.y = Math.PI / 2;
      } else if (side === 's') {
        gateGroup.rotation.y = Math.PI;
      }

      const barGeo = this.getBoxGeo(0.09, 3.6, 0.09);
      for (let bx = -3.85; bx <= 3.85; bx += 0.55) {
        const bar = new THREE.Mesh(barGeo, ironMat);
        bar.position.set(bx, 1.8, 0);
        bar.castShadow = true;
        gateGroup.add(bar);
      }
      const railTop = new THREE.Mesh(this.getBoxGeo(8.2, 0.14, 0.14), ironMat);
      railTop.position.set(0, 3.55, 0);
      const railMid = new THREE.Mesh(this.getBoxGeo(8.2, 0.12, 0.12), ironMat);
      railMid.position.set(0, 1.75, 0);
      const crest = new THREE.Mesh(this.getBoxGeo(2.2, 0.35, 0.14), signGoldMat);
      crest.position.set(0, 3.9, 0);
      gateGroup.add(railTop, railMid, crest);

      const roadGeo = this.trackGeo(new THREE.PlaneGeometry(10, 46));
      roadGeo.rotateX(-Math.PI / 2);
      const road = new THREE.Mesh(roadGeo, vistaFloorMat);
      road.position.set(0, -0.01, -23);
      gateGroup.add(road);

      const vistaMats = [ochreTallMat, terracottaTallMat, creamTallMat];
      for (let step = 0; step < 3; step++) {
        const vz = -9 - step * 13;
        const vh = 10 + (step % 2) * 2.5;
        const leftB = new THREE.Mesh(
          this.getBoxGeo(6, vh, 10),
          vistaMats[step % vistaMats.length]
        );
        leftB.position.set(-8.0, vh * 0.5, vz);
        const rightB = new THREE.Mesh(
          this.getBoxGeo(6, vh + 1.0, 10),
          vistaMats[(step + 1) % vistaMats.length]
        );
        rightB.position.set(8.0, (vh + 1.0) * 0.5, vz);
        gateGroup.add(leftB, rightB);
      }
      this.rootGroup.add(gateGroup);

      const isAlongZ = side === 'n' || side === 's';
      if (isAlongZ) {
        addBankWall(`${id}_pier_l`, x - 4.3, z, 1.1, 1.2, archTravertineMat, 5.2);
        addBankWall(`${id}_pier_r`, x + 4.3, z, 1.1, 1.2, archTravertineMat, 5.2);
        addBoxCollider(`${id}_lintel`, x, 4.1, z, 9.0, 1.1, 1.2, archTravertineMat, {
          isBankWall: true,
          isLowProp: false,
          isWalkable: false,
        });
      } else {
        addBankWall(`${id}_pier_l`, x, z - 4.3, 1.2, 1.1, archTravertineMat, 5.2);
        addBankWall(`${id}_pier_r`, x, z + 4.3, 1.2, 1.1, archTravertineMat, 5.2);
        addBoxCollider(`${id}_lintel`, x, 4.1, z, 1.2, 1.1, 9.0, archTravertineMat, {
          isBankWall: true,
          isLowProp: false,
          isWalkable: false,
        });
      }

      addBoxCollider(
        `${id}_barrier`,
        x,
        0,
        z,
        isAlongZ ? 8.2 : 0.6,
        GameConfig.arena.safetyCeilingY + 1.0,
        isAlongZ ? 0.6 : 8.2,
        colliderProxyMat,
        { isBankWall: false, isLowProp: false, isWalkable: false }
      );
    };

    addGatedSideStreet('gate_north', 0, -arenaHalf, 'n');
    addGatedSideStreet('gate_nw_market', -36.0, -arenaHalf, 'n');
    addGatedSideStreet('gate_south', 0, arenaHalf, 's');
    addGatedSideStreet('gate_sw_rooftops', -36.0, arenaHalf, 's');
    addGatedSideStreet('gate_west', -arenaHalf, 0, 'w');
    addGatedSideStreet('gate_west_market', -arenaHalf, -30.0, 'w');

    // =========================================================================
    // EAST TIBER RIVERBANK EDGE (canalEdgeX = 62.0, open vista + updraft ribbons)
    // =========================================================================
    addBoxCollider('tiber_parapet_mid', arenaHalf - 0.35, quayH, 0, 0.7, 0.85, 92.0, archTravertineMat, {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      district: 'canal',
    });
    addBoxCollider('tiber_parapet_n', arenaHalf - 0.35, 0, -54.0, 0.7, 0.85, 15.0, archTravertineMat, {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      district: 'canal',
    });
    addBoxCollider('tiber_parapet_s', arenaHalf - 0.35, 0, 54.0, 0.7, 0.85, 15.0, archTravertineMat, {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      district: 'canal',
    });
    for (let bz = -42; bz <= 42; bz += 14) {
      addBoxCollider(`tiber_bollard_${bz}`, arenaHalf - 0.35, quayH + 0.85, bz, 0.85, 0.32, 0.85, archTrimMat, {
        isBankWall: false,
        isLowProp: true,
        isWalkable: true,
        district: 'canal',
      });
    }

    const quayWall = new THREE.Mesh(this.getBoxGeo(1.0, 2.4, arenaSize + 12), archTravertineMat);
    quayWall.position.set(arenaHalf + 0.35, -1.2, 0);
    this.rootGroup.add(quayWall);

    const riverGeo = this.trackGeo(new THREE.PlaneGeometry(56, 220));
    riverGeo.rotateX(-Math.PI / 2);
    const riverWater = new THREE.Mesh(riverGeo, riverWaterMat);
    riverWater.position.set(arenaHalf + 28, -1.6, 0);
    this.rootGroup.add(riverWater);
    this.riverWaterMesh = riverWater;

    const farBank = new THREE.Mesh(this.getBoxGeo(16, 3.2, 220), archTravertineMat);
    farBank.position.set(arenaHalf + 44, -1.2, 0);
    this.rootGroup.add(farBank);

    const bridgeDeck = new THREE.Mesh(this.getBoxGeo(38, 1.4, 7.5), archTravertineMat);
    bridgeDeck.position.set(arenaHalf + 19, 0.6, -24);
    this.rootGroup.add(bridgeDeck);
    for (let pz = -54; pz <= 54; pz += 18) {
      const fHeight = 10 + ((Math.abs(pz) % 36) / 18) * 3;
      const farBuilding = new THREE.Mesh(
        this.getBoxGeo(8, fHeight, 14),
        pz % 36 === 0 ? ochreTallMat : terracottaTallMat
      );
      farBuilding.position.set(arenaHalf + 48, fHeight * 0.5, pz);
      this.rootGroup.add(farBuilding);
    }

    const ribbonGeo = this.getBoxGeo(0.08, 1.1, 0.28);
    for (let rz = -42; rz <= 42; rz += 14) {
      const ribbon = new THREE.Mesh(ribbonGeo, windRibbonMat);
      ribbon.position.set(arenaHalf + 0.85, 0.5, rz);
      this.rootGroup.add(ribbon);
      this.windRibbonMeshes.push(ribbon);
    }

    // Safety Ceiling & N/S/W Upper Containment
    const ceilingY = GameConfig.arena.safetyCeilingY;
    addBoxCollider('safety_ceiling', 0, ceilingY, 0, arenaSize + 2, 1.5, arenaSize + 2, colliderProxyMat, {
      isBankWall: false,
      isLowProp: false,
      isWalkable: false,
    });

    const upperH = ceilingY - 9.8 + 1.5;
    addBoxCollider('upper_containment_n', 0, 9.8, -arenaHalf - 1.5, arenaSize + 4, upperH, 3.0, colliderProxyMat, {
      isBankWall: false,
      isLowProp: false,
      isWalkable: false,
    });
    addBoxCollider('upper_containment_s', 0, 9.8, arenaHalf + 1.5, arenaSize + 4, upperH, 3.0, colliderProxyMat, {
      isBankWall: false,
      isLowProp: false,
      isWalkable: false,
    });
    addBoxCollider('upper_containment_w', -arenaHalf - 1.5, 9.8, 0, 3.0, upperH, arenaSize + 4, colliderProxyMat, {
      isBankWall: false,
      isLowProp: false,
      isWalkable: false,
    });

    // Live 3D Diorama Hero Pigeon perched on the North Arch Crown (0, 4.72, -7.8)
    this.buildDioramaHeroPigeon(archTravertineMat, ironMat);

    // =========================================================================
    // EXPORT DISTRICT ZONES & ANCHORS
    // =========================================================================
    const makeBounds = (minX: number, minZ: number, maxX: number, maxZ: number): THREE.Box3 =>
      new THREE.Box3(
        new THREE.Vector3(minX, -2, minZ),
        new THREE.Vector3(maxX, 16, maxZ)
      );

    const anchor = (
      x: number,
      y: number,
      z: number,
      district: DistrictId,
      kind: DistrictAnchor['kind'],
      bounds?: THREE.Box3
    ): DistrictAnchor => ({
      pos: new THREE.Vector3(x, y, z),
      district,
      kind,
      bounds,
    });

    const plazaZone: DistrictZone = {
      id: 'plaza',
      label: 'Piazza Corked',
      center: new THREE.Vector3(0, 0, 1),
      radius: 24,
      bounds: makeBounds(-24, -22, 24, 24),
      adjacent: ['market', 'canal', 'rooftops'],
      anchors: [
        anchor(0, 0, 11.5, 'plaza', 'ground'),
        anchor(-9.5, 0, 6.0, 'plaza', 'ground'),
        anchor(8.8, 0, -9.0, 'plaza', 'ground'),
        anchor(-7.0, 0, -10.5, 'plaza', 'ground'),
        anchor(15.5, 0, -6.5, 'plaza', 'doorway'),
        anchor(-1.0, 0, 14.0, 'plaza', 'doorway'),
        anchor(-3.5, esplanadeNorthH, -17.5, 'plaza', 'balcony', makeBounds(-20.5, -21.5, 13.5, -13.5)),
        anchor(-18.5, esplanadeWestH, -2.0, 'plaza', 'balcony', makeBounds(-22.5, -13.5, -14.5, 9.5)),
        anchor(-9.0, 4.6, 19.0, 'plaza', 'balcony', makeBounds(-14.0, 15.5, -4.0, 22.5)),
      ],
    };

    const marketZone: DistrictZone = {
      id: 'market',
      label: 'Campo Mercato',
      center: new THREE.Vector3(-38, 0, -20),
      radius: 32,
      bounds: makeBounds(-60, -58, -16, 18),
      adjacent: ['plaza', 'rooftops'],
      anchors: [
        anchor(-34.0, 0, -17.5, 'market', 'ground'),
        anchor(-20.0, 0, -28.0, 'market', 'ground'),
        anchor(-38.0, 0, -49.0, 'market', 'ground'),
        anchor(-53.5, 0, -34.5, 'market', 'ground'),
        anchor(-38.0, 0, 6.5, 'market', 'ground'),
        anchor(-40.0, 0, -24.5, 'market', 'doorway'),
        anchor(-29.5, 0, -32.0, 'market', 'doorway'),
        anchor(-48.0, 5.2, -23.0, 'market', 'perch', makeBounds(-54.0, -28.0, -42.0, -18.0)),
        anchor(-29.5, 5.4, -41.0, 'market', 'perch', makeBounds(-35.0, -46.0, -24.0, -36.0)),
        anchor(-11.0, 5.8, -41.5, 'market', 'perch', makeBounds(-16.0, -46.0, -6.0, -37.0)),
        anchor(-49.0, 4.8, 0.0, 'market', 'perch', makeBounds(-54.0, -6.0, -44.0, 6.0)),
        anchor(-26.0, 5.9, -59.5, 'market', 'perch', makeBounds(-29.0, -62.0, -23.0, -57.6)),
        anchor(-59.5, 5.9, 10.0, 'market', 'perch', makeBounds(-62.0, 7.0, -57.6, 13.0)),
      ],
    };

    const canalZone: DistrictZone = {
      id: 'canal',
      label: 'Canale del Tevere',
      center: new THREE.Vector3(42, 0, 0),
      radius: 36,
      bounds: makeBounds(20, -58, 62, 58),
      adjacent: ['plaza', 'rooftops'],
      anchors: [
        anchor(23.5, 0, -14.0, 'canal', 'ground'),
        anchor(24.0, 0, 10.0, 'canal', 'ground'),
        anchor(32.5, quayH, -15.0, 'canal', 'ground'),
        anchor(32.5, quayH, 15.0, 'canal', 'ground'),
        anchor(51.5, quayH, -10.0, 'canal', 'ground'),
        anchor(51.5, quayH, 24.0, 'canal', 'ground'),
        anchor(33.0, quayH, -28.0, 'canal', 'doorway'),
        anchor(25.5, 3.4, -16.0, 'canal', 'balcony', makeBounds(23.0, -24.0, 28.0, -8.0)),
        anchor(56.25, 3.6, -2.0, 'canal', 'balcony', makeBounds(53.0, -22.0, 59.5, 18.0)),
        anchor(42.5, 3.2, 0.0, 'canal', 'perch', makeBounds(40.4, -2.9, 44.6, 2.9)),
        anchor(28.0, 4.6, -36.5, 'canal', 'perch', makeBounds(22.0, -42.0, 34.0, -31.0)),
        anchor(56.25, 3.6, -14.0, 'canal', 'perch', makeBounds(53.0, -22.0, 59.5, 18.0)),
        anchor(56.25, 3.6, 12.0, 'canal', 'perch', makeBounds(53.0, -22.0, 59.5, 18.0)),
        anchor(21.5, 5.9, -59.5, 'canal', 'perch', makeBounds(18.5, -62.0, 24.5, -57.6)),
      ],
    };

    const rooftopsZone: DistrictZone = {
      id: 'rooftops',
      label: 'Terrazze & Tetti',
      center: new THREE.Vector3(-16, 0, 39),
      radius: 36,
      bounds: makeBounds(-58, 20, 26, 60),
      adjacent: ['plaza', 'market', 'canal'],
      anchors: [
        anchor(-32.0, 0, 21.5, 'rooftops', 'ground'),
        anchor(2.0, 0, 23.0, 'rooftops', 'ground'),
        anchor(-52.5, 0, 32.0, 'rooftops', 'ground'),
        anchor(-32.5, 0, 52.0, 'rooftops', 'ground'),
        anchor(2.0, 0, 44.5, 'rooftops', 'ground'),
        anchor(-30.8, 0, 32.0, 'rooftops', 'doorway'),
        anchor(-21.0, 2.8, 36.0, 'rooftops', 'balcony', makeBounds(-28.0, 30.0, -14.0, 42.0)),
        anchor(15.0, 3.4, 48.5, 'rooftops', 'balcony', makeBounds(8.0, 43.0, 22.0, 54.0)),
        anchor(-40.0, 3.6, 30.0, 'rooftops', 'perch', makeBounds(-46.0, 24.0, -34.0, 36.0)),
        anchor(-45.0, 4.8, 46.0, 'rooftops', 'perch', makeBounds(-52.0, 40.0, -38.0, 52.0)),
        anchor(-19.0, 5.4, 50.0, 'rooftops', 'perch', makeBounds(-26.0, 45.0, -12.0, 55.0)),
        anchor(15.0, 3.4, 48.5, 'rooftops', 'perch', makeBounds(8.0, 43.0, 22.0, 54.0)),
        anchor(14.5, 4.2, 35.5, 'rooftops', 'perch', makeBounds(-2.0, 28.0, 18.0, 38.0)),
        anchor(10.0, 5.9, 59.5, 'rooftops', 'perch', makeBounds(7.0, 57.6, 13.0, 62.0)),
      ],
    };

    const districts: DistrictZone[] = [plazaZone, marketZone, canalZone, rooftopsZone];
    this.colliderSet.districts = districts;

    // Populate spawnPoints with every ground & doorway anchor across all 4 districts
    for (const zone of districts) {
      for (const a of zone.anchors) {
        if (a.kind === 'ground' || a.kind === 'doorway') {
          this.spawnPoints.push(a.pos.clone());
        }
      }
    }

    // =========================================================================
    // OUTER PERIMETER GATE SPAWNS (20 total: 5 per N/S/E/W border, 45m–58m)
    // =========================================================================
    const makeGate = (
      x: number,
      y: number,
      z: number,
      edge: BorderEdge,
      inwardYaw: number
    ): PerimeterGateSpawn => ({
      pos: new THREE.Vector3(x, y, z),
      edge,
      inwardYaw,
    });

    const yawNorth = 0; // faces +Z (south, inward from north border)
    const yawSouth = Math.PI; // faces -Z (north, inward from south border)
    const yawEast = -Math.PI / 2; // faces -X (west, inward from east border)
    const yawWest = Math.PI / 2; // faces +X (east, inward from west border)

    const perimeterGates: PerimeterGateSpawn[] = [
      // North edge (5 gates, z in [-54, -45], radial distance 54.0m–57.9m)
      makeGate(-36.5, 0, -45.0, 'north', yawNorth),
      makeGate(-20.0, 0, -52.0, 'north', yawNorth),
      makeGate(0.0, 0, -54.0, 'north', yawNorth),
      makeGate(14.0, 0, -53.0, 'north', yawNorth),
      makeGate(26.0, 0, -50.5, 'north', yawNorth),

      // South edge (5 gates, z in [48, 56], radial distance 54.5m–57.5m)
      makeGate(-31.0, 0, 48.0, 'south', yawSouth),
      makeGate(-9.5, 0, 56.0, 'south', yawSouth),
      makeGate(0.0, 0, 54.5, 'south', yawSouth),
      makeGate(15.0, 0, 55.5, 'south', yawSouth),
      makeGate(26.0, 0, 51.0, 'south', yawSouth),

      // East edge (5 gates on Canal East Quay at bridge/promenade corridors, x in [49.5, 51.5])
      makeGate(49.5, quayH, -29.5, 'east', yawEast),
      makeGate(51.5, quayH, -11.5, 'east', yawEast),
      makeGate(51.0, quayH, 0.0, 'east', yawEast),
      makeGate(51.5, quayH, 11.5, 'east', yawEast),
      makeGate(49.5, quayH, 29.5, 'east', yawEast),

      // West edge (5 gates, x in [-57, -46.5], radial distance 55.4m–57.6m)
      makeGate(-46.5, 0, -34.0, 'west', yawWest),
      makeGate(-54.0, 0, -12.5, 'west', yawWest),
      makeGate(-57.0, 0, 0.0, 'west', yawWest),
      makeGate(-54.0, 0, 12.5, 'west', yawWest),
      makeGate(-49.0, 0, 30.0, 'west', yawWest),
    ];

    this.colliderSet.perimeterGates = perimeterGates;
  }

  private buildDioramaHeroPigeon(
    stoneMat: THREE.Material,
    ironMat: THREE.Material
  ): void {
    const hero = new THREE.Group();
    hero.name = 'diorama_hero_pigeon';
    hero.position.set(0, 4.72, -7.8);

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

    const scarf = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.24, 0.06, 6, 12)), this.dioramaScarfMat);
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

    const pedestal = new THREE.Mesh(this.getBoxGeo(1.1, 0.08, 1.1), stoneMat);
    pedestal.position.set(0, -0.02, 0);
    hero.add(pedestal);
    void ironMat;

    this.dioramaPigeonGroup = hero;
    this.rootGroup.add(hero);
  }
}
