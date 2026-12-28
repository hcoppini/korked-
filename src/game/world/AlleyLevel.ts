import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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
import {
  VENICE_ARCHITECTURE,
  VENICE_MAP_BLUEPRINT,
  validateVeniceBlueprint,
} from './VeniceMapBlueprint.js';
import {
  buildCampanileTower,
  buildMooredGondola,
  buildPiazzaFountain,
  buildVeniceBridge,
  buildVeniceEnvironmentDressings,
  buildVeniceMarketStall,
  buildVenicePalazzo,
  buildVeniceTerrace,
  type VenicePrefabContext,
} from './VenicePrefabs.js';
import {
  createVeniceWaterMaterial,
  type VeniceWaterMaterialHandle,
} from './VeniceWater.js';
import {
  PARIS_ARCHITECTURE,
  type ParisStairSpec,
} from './ParisMapBlueprint.js';
import {
  buildParisBounceAwning,
  buildParisBuilding,
  buildParisCrepeCart,
  buildParisEnvironmentDressings,
  buildParisLadder,
  buildParisMetroPit,
  buildParisTerrace,
  type ParisPrefabContext,
} from './ParisPrefabs.js';

export interface RampSurfaceMeta {
  axis: 'x' | 'z';
  shape: 'linear' | 'arch';
  dir: 1 | -1;
  minY: number;
  maxY: number;
  archPower?: number;
  deckThickness?: number;
}

const RAMP_META_MAP = new WeakMap<ArenaBox, RampSurfaceMeta>();
const STEAM_LAUNCH_DIR_MAP = new WeakMap<HazardZone, { x: number; z: number }>();

export function getHazardLaunchDir(hz: HazardZone): { x: number; z: number } | null {
  const mapped = STEAM_LAUNCH_DIR_MAP.get(hz);
  if (mapped) return mapped;
  const ext = hz as HazardZone & { launchDirX?: number; launchDirZ?: number };
  if (
    typeof ext.launchDirX === 'number' &&
    typeof ext.launchDirZ === 'number' &&
    (Math.abs(ext.launchDirX) > 1e-4 || Math.abs(ext.launchDirZ) > 1e-4)
  ) {
    return { x: ext.launchDirX, z: ext.launchDirZ };
  }
  return null;
}

export function getRampMeta(arenaBox: ArenaBox): RampSurfaceMeta | undefined {
  return RAMP_META_MAP.get(arenaBox);
}

export function evalRampSurfaceY(
  arenaBox: ArenaBox,
  meta: RampSurfaceMeta,
  x: number,
  z: number
): number {
  const box = arenaBox.box;
  const minC = meta.axis === 'x' ? box.min.x : box.min.z;
  const maxC = meta.axis === 'x' ? box.max.x : box.max.z;
  const span = Math.max(1e-4, maxC - minC);
  const coord = meta.axis === 'x' ? x : z;
  const t = Math.max(0, Math.min(1, (coord - minC) / span));
  let rawY: number;
  if (meta.shape === 'arch') {
    const power = meta.archPower ?? 1.2;
    const hump = 1 - Math.pow(Math.abs(2 * t - 1), power);
    rawY = meta.minY + (meta.maxY - meta.minY) * hump;
  } else {
    const u = meta.dir === 1 ? t : 1 - t;
    rawY = meta.minY + (meta.maxY - meta.minY) * u;
  }
  return Math.max(meta.minY, Math.min(meta.maxY, rawY));
}

/**
 * Samples the highest smooth sloped ramp surface directly under (x, z) reachable from currentY.
 * Returns null if (x, z) is not over a ramp collider.
 */
export function sampleRampSurfaceY(
  x: number,
  z: number,
  currentY: number,
  colliders: ColliderSet,
  footprintMargin: number = 0.45
): number | null {
  const boxes = colliders.arenaBoxes;
  let bestY = -Infinity;
  for (let i = 0; i < boxes.length; i++) {
    const ab = boxes[i];
    const meta = RAMP_META_MAP.get(ab);
    if (!meta) continue;
    const b = ab.box;
    if (
      x < b.min.x - footprintMargin ||
      x > b.max.x + footprintMargin ||
      z < b.min.z - footprintMargin ||
      z > b.max.z + footprintMargin
    ) {
      continue;
    }
    const surfaceY = evalRampSurfaceY(ab, meta, x, z);
    if (surfaceY <= currentY + 0.85 && surfaceY >= currentY - 1.4 && surfaceY > bestY) {
      bestY = surfaceY;
    }
  }
  return bestY > -Infinity ? bestY : null;
}

/**
 * Skill-based Canal Dunk rule: returns true only if the bot was knocked/hit by the player
 * within the recent windowSec (default 1.5s). Bots that wander into water on their own
 * should be safely bounced onto the nearest dry bank instead of dying.
 */
export function shouldTriggerCanalDunk(
  lastPlayerHitSec: number,
  nowSec: number,
  windowSec: number = 1.5
): boolean {
  if (!Number.isFinite(lastPlayerHitSec) || !Number.isFinite(nowSec) || lastPlayerHitSec <= 0) {
    return false;
  }
  const elapsed = nowSec - lastPlayerHitSec;
  return elapsed >= 0 && elapsed <= windowSec;
}

function isPointInsideHazard(
  x: number,
  z: number,
  hazards: readonly HazardZone[],
  pad: number
): boolean {
  for (let i = 0; i < hazards.length; i++) {
    const hz = hazards[i];
    if (hz.kind !== 'canal_water' && hz.kind !== 'rooftop_abyss') continue;
    const b = hz.bounds;
    if (x >= b.min.x - pad && x <= b.max.x + pad && z >= b.min.z - pad && z <= b.max.z + pad) {
      return true;
    }
  }
  return false;
}

function isPointBlockedBySolidWall(x: number, z: number, boxes: readonly ArenaBox[], pad: number): boolean {
  for (let i = 0; i < boxes.length; i++) {
    const ab = boxes[i];
    if (ab.isFloor || ab.isWalkable || RAMP_META_MAP.has(ab)) continue;
    const b = ab.box;
    if (b.max.y <= 0.25 || b.min.y >= 1.4) continue;
    if (x >= b.min.x - pad && x <= b.max.x + pad && z >= b.min.z - pad && z <= b.max.z + pad) {
      return true;
    }
  }
  return false;
}

/**
 * Finds the nearest safe, dry, unobstructed bank point outside all canal_water / rooftop_abyss
 * hazard zones so non-dunked bots can flutter/bounce back onto dry ground.
 */
export function getNearestDryBankPoint(
  pos: THREE.Vector3,
  colliders: ColliderSet,
  out?: THREE.Vector3
): THREE.Vector3 {
  const result = out ?? new THREE.Vector3();
  const hazards = colliders.hazardZones ?? [];
  const boxes = colliders.arenaBoxes;
  const halfSize = Math.max(8, (colliders.halfSize ?? GameConfig.arena.halfSize) - 2.0);
  const px = Number.isFinite(pos.x) ? pos.x : 0;
  const pz = Number.isFinite(pos.z) ? pos.z : 0;

  if (!isPointInsideHazard(px, pz, hazards, 0) && !isPointBlockedBySolidWall(px, pz, boxes, 0.5)) {
    return result.set(
      THREE.MathUtils.clamp(px, -halfSize, halfSize),
      Math.max(0, Number.isFinite(pos.y) ? pos.y : 0),
      THREE.MathUtils.clamp(pz, -halfSize, halfSize)
    );
  }

  let bestX = 0;
  let bestZ = 0;
  let bestDistSq = Infinity;

  const tryCandidate = (cx: number, cz: number): void => {
    const clampedX = THREE.MathUtils.clamp(cx, -halfSize, halfSize);
    const clampedZ = THREE.MathUtils.clamp(cz, -halfSize, halfSize);
    if (isPointInsideHazard(clampedX, clampedZ, hazards, 0.35)) return;
    if (isPointBlockedBySolidWall(clampedX, clampedZ, boxes, 0.6)) return;
    const dx = clampedX - px;
    const dz = clampedZ - pz;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestX = clampedX;
      bestZ = clampedZ;
    }
  };

  // 1. Check the 4 bank edges of any containing or nearby water/abyss hazard zone
  const edgePad = 1.65;
  for (let i = 0; i < hazards.length; i++) {
    const hz = hazards[i];
    if (hz.kind !== 'canal_water' && hz.kind !== 'rooftop_abyss') continue;
    const b = hz.bounds;
    const clampedZ = THREE.MathUtils.clamp(pz, b.min.z, b.max.z);
    const clampedX = THREE.MathUtils.clamp(px, b.min.x, b.max.x);
    tryCandidate(b.min.x - edgePad, clampedZ);
    tryCandidate(b.max.x + edgePad, clampedZ);
    tryCandidate(clampedX, b.min.z - edgePad);
    tryCandidate(clampedX, b.max.z + edgePad);
  }

  // 2. Radial ring fallback if adjacent bank edges were obstructed
  if (bestDistSq === Infinity) {
    const radii = [3.5, 6.5, 10.0, 14.5, 20.0];
    for (let rIdx = 0; rIdx < radii.length && bestDistSq === Infinity; rIdx++) {
      const r = radii[rIdx];
      for (let a = 0; a < 16; a++) {
        const ang = (a / 16) * Math.PI * 2;
        tryCandidate(px + Math.cos(ang) * r, pz + Math.sin(ang) * r);
      }
    }
  }

  // 3. District ground anchor fallback
  if (bestDistSq === Infinity && colliders.districts) {
    for (let i = 0; i < colliders.districts.length; i++) {
      const anchors = colliders.districts[i].anchors;
      for (let j = 0; j < anchors.length; j++) {
        const a = anchors[j];
        if (a.kind === 'ground' || a.kind === 'doorway') {
          tryCandidate(a.pos.x, a.pos.z);
        }
      }
    }
  }

  if (bestDistSq < Infinity) {
    return result.set(bestX, 0, bestZ);
  }
  return result.set(px >= 0 ? Math.min(halfSize, px + 4) : Math.max(-halfSize, px - 4), 0, pz);
}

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
  rampMeta?: RampSurfaceMeta;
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

type SurfaceMat = THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | THREE.MeshPhongMaterial;

interface WorldMaterials {
  campoFloor: SurfaceMat;
  parisFloor: SurfaceMat;
  parisPlazaFloor: SurfaceMat;
  parisLimestoneTrim: SurfaceMat;
  parisStep: SurfaceMat;
  piazzaInlay: SurfaceMat;
  canalBed: SurfaceMat;
  canalEmbankment: SurfaceMat;
  bistroFloor: SurfaceMat;
  marbleFloor: SurfaceMat;
  istrian: SurfaceMat;
  canalWater: THREE.MeshBasicMaterial;
  abyssMist: THREE.MeshBasicMaterial;
  windRibbon: THREE.MeshBasicMaterial;
  plasterGold: SurfaceMat;
  plasterTerracotta: SurfaceMat;
  plasterOchre: SurfaceMat;
  plasterCream: SurfaceMat;
  plasterRose: SurfaceMat;
  haussmann: SurfaceMat;
  haussmannSand: SurfaceMat;
  haussmannArcade: SurfaceMat;
  haussmannOchre: SurfaceMat;
  haussmannRose: SurfaceMat;
  haussmannSage: SurfaceMat;
  zincMansard: SurfaceMat;
  roofTile: SurfaceMat;
  woodCrate: SurfaceMat;
  woodDark: SurfaceMat;
  shutter: SurfaceMat;
  awningRed: SurfaceMat;
  awningTeal: SurfaceMat;
  awningOlive: SurfaceMat;
  parisAwningRed: SurfaceMat;
  parisAwningGreen: SurfaceMat;
  parisIronGreen: SurfaceMat;
  parisLampGlow: THREE.MeshBasicMaterial;
  copperMirror: SurfaceMat;
  copperTrim: SurfaceMat;
  brass: SurfaceMat;
  bronze: SurfaceMat;
  bellPatina: SurfaceMat;
  iron: SurfaceMat;
  gondolaHull: SurfaceMat;
  gondolaVelvet: SurfaceMat;
  palineRed: SurfaceMat;
  palineBlue: SurfaceMat;
  signCorked: SurfaceMat;
  signTrattoria: SurfaceMat;
  murano: SurfaceMat;
  gold: SurfaceMat;
  windowGlass: SurfaceMat;
  flowerBox: SurfaceMat;
  foliage: SurfaceMat;
  blossom: SurfaceMat;
  coolerIce: SurfaceMat;
  coolerBottle: SurfaceMat;
  rooftopDeck: SurfaceMat;
  steelGirder: SurfaceMat;
  hvacSteel: SurfaceMat;
  safetyYellow: SurfaceMat;
  nyChrome: SurfaceMat;
  nyDecoParapet: SurfaceMat;
  nyDecoFacade: SurfaceMat;
  nyLimestoneBeige: SurfaceMat;
  nyBrownstoneBrick: SurfaceMat;
  nySandstoneBuff: SurfaceMat;
  nyConcreteTaupe: SurfaceMat;
  nyParapetLimestone: SurfaceMat;
  nyParapetTerracotta: SurfaceMat;
  nyParapetSandstone: SurfaceMat;
  nyParapetConcrete: SurfaceMat;
  nyRoofDeckWarm: SurfaceMat;
  nyRoofDeckGravel: SurfaceMat;
  nyCanyonFog: THREE.MeshBasicMaterial;
  nySteamGrate: SurfaceMat;
  nySkybridgeDeck: SurfaceMat;
  nyDecoAwning: SurfaceMat;
  nyWhiteLight: THREE.MeshBasicMaterial;
  steamPlume: THREE.MeshBasicMaterial;
  chandelierGlow: THREE.MeshBasicMaterial;
  chandelierHalo: THREE.MeshBasicMaterial;
  proxy: THREE.MeshBasicMaterial;
  crystalColors: SurfaceMat[];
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
  'MONTMARTRE_TERRACE',
  'ARCADE_WALL',
  'STEAM_VENT',
  'HVAC_UNIT',
  'HELIPAD',
  'WATER_TOWER',
]);

const WALKABLE_SPAWN_TILES: ReadonlySet<GridTileCode> = new Set<GridTileCode>([
  'CAMPO_FLOOR',
  'BISTRO_TERRACE',
  'MARBLE_PLAZA',
  'ALTAR_DAIS',
  'CORNER_PILLAR',
  'HELIPAD',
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
  private trackedTextures: Set<THREE.Texture> = new Set();
  private boxGeoCache: Map<string, THREE.BoxGeometry> = new Map();

  private awningAnims: Map<string, AwningAnimEntry> = new Map();
  private gondolaAnims: Array<{ group: THREE.Group; baseY: number; phase: number }> = [];
  private swingProps: Map<string, SwingPropEntry> = new Map();
  private waterMeshes: Array<{ mesh: THREE.Mesh; baseY: number; speed: number; amp: number }> = [];
  private waterHandles: VeniceWaterMaterialHandle[] = [];
  private fountainJets: Array<{ mesh: THREE.Mesh; baseY: number; phase: number }> = [];
  private updraftRibbons: Array<{ mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number }> = [];
  private bottleClusters: THREE.Group[] = [];

  private animClock: number = 0;
  private disposed = false;
  private readonly isLowPowerGpu: boolean;
  private currentBlueprint: WorldGridBlueprint | null = null;
  private debugOverlayGroup: THREE.Group | null = null;
  private debugKeyHandler: ((e: KeyboardEvent) => void) | null = null;

  private static detectLowPowerGpu(): boolean {
    try {
      const hasCoarsePointer =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(pointer: coarse)').matches;
      const cores =
        typeof navigator !== 'undefined' &&
        typeof navigator.hardwareConcurrency === 'number'
          ? navigator.hardwareConcurrency
          : 0;
      if (hasCoarsePointer && cores > 0 && cores <= 4) return true;
      if (typeof document === 'undefined') return false;
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return false;
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const r = String(
        dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
      );
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /swiftshader|llvmpipe|software|mesa offscreen/i.test(r);
    } catch {
      return false;
    }
  }

  constructor(scene: THREE.Scene, blueprint: WorldGridBlueprint = VENICE_MAP_BLUEPRINT) {
    this.scene = scene;
    this.isLowPowerGpu = AlleyLevel.detectLowPowerGpu();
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

    this.textures = createAlleyTextures(this.isLowPowerGpu ? 4 : 8, this.isLowPowerGpu);
    this.loadWorld(blueprint);
    this.scene.add(this.rootGroup);

    this.debugKeyHandler = (e: KeyboardEvent): void => {
      if (e.code === 'F9' || e.code === 'F2') {
        e.preventDefault();
        if (!this.debugOverlayGroup && this.currentBlueprint) {
          this.buildDebugOverlay(this.currentBlueprint);
        }
        if (this.debugOverlayGroup) {
          this.debugOverlayGroup.visible = !this.debugOverlayGroup.visible;
        }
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

    this.currentBlueprint = blueprint;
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
    void visible;
  }

  public setDioramaFinish(finish: WardrobeFinish): void {
    void finish;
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

  private syncWaterAtmosphere(): void {
    if (this.waterHandles.length === 0) return;
    const fog = this.scene.fog;
    const atmState = this.scene.userData?.__corkedAtmosphereState as
      | { skyColor?: number; sunColor?: number; freezeAmount?: number }
      | undefined;

    const fogColor =
      fog instanceof THREE.FogExp2 || fog instanceof THREE.Fog
        ? fog.color
        : this.currentBlueprint?.atmosphere.fogColor ?? 0xf4e4c1;
    const fogDensity =
      fog instanceof THREE.FogExp2
        ? fog.density
        : this.currentBlueprint?.atmosphere.fogDensity ?? 0.0036;
    const skyColor =
      atmState?.skyColor ??
      (this.scene.background instanceof THREE.Color
        ? this.scene.background
        : this.currentBlueprint?.atmosphere.skyColor ?? 0x7ec8e3);
    const sunColor =
      atmState?.sunColor ?? this.currentBlueprint?.atmosphere.sunColor ?? 0xfff1d0;

    for (let i = 0; i < this.waterHandles.length; i++) {
      this.waterHandles[i].syncAtmosphere(fogColor, fogDensity, skyColor, sunColor);
    }
  }

  public setWaterFreezeAmount(amount: number): void {
    for (let i = 0; i < this.waterHandles.length; i++) {
      this.waterHandles[i].setFreezeAmount?.(amount);
    }
    this.syncWaterAtmosphere();
  }

  public update(dt: number): void {
    if (this.disposed || !Number.isFinite(dt) || dt <= 0) return;
    const step = Math.min(dt, 0.05);
    this.animClock += step;

    for (let i = 0; i < this.waterMeshes.length; i++) {
      const w = this.waterMeshes[i];
      w.mesh.position.y = w.baseY + Math.sin(this.animClock * w.speed + i * 0.7) * w.amp;
    }

    this.syncWaterAtmosphere();
    for (let i = 0; i < this.waterHandles.length; i++) {
      this.waterHandles[i].update(this.animClock);
    }

    for (let i = 0; i < this.fountainJets.length; i++) {
      const jet = this.fountainJets[i];
      const pulse = Math.sin(this.animClock * 4.2 + jet.phase);
      jet.mesh.position.y = jet.baseY + pulse * 0.025;
      const shimmer = 1 + Math.sin(this.animClock * 6.0 + jet.phase) * 0.05;
      jet.mesh.scale.set(1 + pulse * 0.04, shimmer, 1 + pulse * 0.04);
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

    for (const tex of this.trackedTextures) {
      tex.dispose();
    }
    this.trackedTextures.clear();

    this.awningAnims.clear();
    this.gondolaAnims.length = 0;
    this.swingProps.clear();
    this.waterMeshes.length = 0;
    for (const h of this.waterHandles) {
      h.dispose();
    }
    this.waterHandles.length = 0;
    this.fountainJets.length = 0;
    this.updraftRibbons.length = 0;
    this.bottleClusters.length = 0;
    this.fizzCoolers.length = 0;
    this.targetProps.length = 0;
    this.spawnPoints.length = 0;
    this.debugOverlayGroup = null;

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

  private trackTex<T extends THREE.Texture>(tex: T): T {
    this.trackedTextures.add(tex);
    return tex;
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
      rampMeta: options.rampMeta,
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
    if (options.rampMeta) {
      RAMP_META_MAP.set(arenaBox, options.rampMeta);
    }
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
      rampMeta?: RampSurfaceMeta;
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
      rampMeta: opts.rampMeta,
    });
    return mesh;
  }

  private createRampWedgeGeo(
    w: number,
    h: number,
    d: number,
    axis: 'x' | 'z',
    dir: 1 | -1
  ): THREE.BufferGeometry {
    const run = axis === 'x' ? w : d;
    const width = axis === 'x' ? d : w;
    const shape = new THREE.Shape();
    shape.moveTo(-run * 0.5, -h * 0.5);
    shape.lineTo(run * 0.5, -h * 0.5);
    if (dir === 1) {
      shape.lineTo(run * 0.5, h * 0.5);
    } else {
      shape.lineTo(-run * 0.5, h * 0.5);
    }
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: width,
      bevelEnabled: false,
      steps: 1,
    });
    geo.translate(0, 0, -width * 0.5);
    if (axis === 'z') {
      geo.rotateY(-Math.PI * 0.5);
    }
    geo.computeVertexNormals();
    return this.trackGeo(geo);
  }

  private createArchRampDeckGeo(
    spanLen: number,
    crossLen: number,
    minY: number,
    maxY: number,
    thickness: number,
    alongX: boolean,
    archPower: number = 1.2,
    segments: number = 14
  ): THREE.BufferGeometry {
    const shape = new THREE.Shape();
    const halfSpan = spanLen * 0.5;
    const yMid = (minY + maxY) * 0.5;

    const evalY = (t: number): number => {
      const hump = 1 - Math.pow(Math.abs(2 * t - 1), archPower);
      return minY + (maxY - minY) * hump - yMid;
    };

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const x = -halfSpan + t * spanLen;
      const y = evalY(t);
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    for (let i = segments; i >= 0; i--) {
      const t = i / segments;
      const x = -halfSpan + t * spanLen;
      const y = evalY(t) - thickness;
      shape.lineTo(x, y);
    }
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: crossLen,
      bevelEnabled: false,
      steps: 1,
    });
    geo.translate(0, 0, -crossLen * 0.5);
    if (!alongX) {
      geo.rotateY(-Math.PI * 0.5);
    }
    geo.computeVertexNormals();
    return this.trackGeo(geo);
  }

  private buildVeniceSmoothRamp(
    bp: WorldGridBlueprint,
    mat: WorldMaterials,
    spec: (typeof VENICE_ARCHITECTURE.stairs)[number]
  ): void {
    const ts = bp.tileSize;
    const origin = this.gridOrigin(bp);
    const w = spec.gw * ts;
    const d = spec.gd * ts;
    const cx = origin + (spec.gx0 + spec.gw * 0.5) * ts;
    const cz = origin + (spec.gz0 + spec.gd * 0.5) * ts;
    const totalRise = Math.max(0.1, spec.endY - spec.startY);
    const alongZ = spec.dir === 'N' || spec.dir === 'S';
    const climbDir: 1 | -1 = spec.dir === 'S' || spec.dir === 'E' ? 1 : -1;
    const treadInset = spec.balustrade ? 0.56 : 0.0;
    const rw = alongZ ? Math.max(1.2, w - treadInset) : w;
    const rd = alongZ ? d : Math.max(1.2, d - treadInset);
    const axis: 'x' | 'z' = alongZ ? 'z' : 'x';

    const wedgeGeo = this.createRampWedgeGeo(rw, totalRise, rd, axis, climbDir);
    const rampMat = totalRise > 0.6 ? mat.istrian : mat.campoFloor;
    this.addBoxCollider(`${spec.id}_ramp`, cx, spec.startY, cz, rw, totalRise, rd, rampMat, {
      isBankWall: totalRise > 0.6,
      isLowProp: totalRise <= 0.6,
      isWalkable: true,
      registerArenaBox: true,
      district: spec.district,
      geoOverride: wedgeGeo,
      castShadow: totalRise > 0.6,
      receiveShadow: true,
      rampMeta: {
        axis,
        shape: 'linear',
        dir: climbDir,
        minY: spec.startY,
        maxY: spec.endY,
      },
    });

    if (spec.balustrade) {
      const runLen = alongZ ? d : w;
      const stairWidth = alongZ ? w : d;
      const sideOff = stairWidth * 0.5 - 0.18;
      const railSlope = Math.atan2(totalRise, runLen);
      const railLen = Math.hypot(runLen, totalRise);
      const midY = (spec.startY + spec.endY) * 0.5;
      for (const sideSign of [-1, 1]) {
        const rail = new THREE.Mesh(
          this.getBoxGeo(alongZ ? 0.28 : railLen, 0.95, alongZ ? railLen : 0.28),
          mat.istrian
        );
        rail.position.set(
          alongZ ? cx + sideSign * sideOff : cx,
          midY + 0.45,
          alongZ ? cz : cz + sideSign * sideOff
        );
        if (alongZ) {
          rail.rotation.x = -climbDir * railSlope;
        } else {
          rail.rotation.z = climbDir * railSlope;
        }
        rail.castShadow = true;
        rail.receiveShadow = true;
        this.rootGroup.add(rail);
      }
    }
  }

  private createMaterials(): WorldMaterials {
    const lowPower = this.isLowPowerGpu;
    const std = (
      fallbackColor: number,
      map: THREE.Texture | null,
      opts: {
        roughness: number;
        metalness?: number;
        bumpMap?: THREE.Texture | null;
        bumpScale?: number;
        tintColor?: number;
        emissive?: number;
        emissiveIntensity?: number;
        transparent?: boolean;
        opacity?: number;
      }
    ): SurfaceMat => {
      const resolvedColor = map ? (opts.tintColor ?? 0xffffff) : fallbackColor;
      if (lowPower) {
        const isGlossy =
          ((opts.metalness ?? 0.02) > 0.78 && opts.roughness < 0.4) ||
          (opts.emissive !== undefined && opts.roughness < 0.25);
        if (isGlossy) {
          return this.trackMat(
            new THREE.MeshPhongMaterial({
              color: resolvedColor,
              map: map ?? undefined,
              emissive: opts.emissive,
              emissiveIntensity: opts.emissiveIntensity,
              transparent: opts.transparent,
              opacity: opts.opacity,
              shininess: Math.round(115 * (1 - Math.min(0.85, opts.roughness))),
              specular: new THREE.Color(0xffe9c2),
            })
          );
        }
        return this.trackMat(
          new THREE.MeshLambertMaterial({
            color: resolvedColor,
            map: map ?? undefined,
            emissive: opts.emissive,
            emissiveIntensity: opts.emissiveIntensity,
            transparent: opts.transparent,
            opacity: opts.opacity,
          })
        );
      }
      return this.trackMat(
        new THREE.MeshStandardMaterial({
          color: resolvedColor,
          map: map ?? undefined,
          bumpMap: opts.bumpMap ?? undefined,
          bumpScale: opts.bumpMap ? (opts.bumpScale ?? 0.05) : 0,
          roughness: opts.roughness,
          metalness: opts.metalness ?? 0.02,
          emissive: opts.emissive,
          emissiveIntensity: opts.emissiveIntensity,
          transparent: opts.transparent,
          opacity: opts.opacity,
        })
      );
    };

    const stuccoBump = lowPower ? null : this.textures.stuccoBump;
    const stoneBump = lowPower ? null : this.textures.stoneBump;
    const roofBump = lowPower ? null : this.textures.roofBump;
    const woodBump = lowPower ? null : this.textures.woodBump;

    return {
      campoFloor: std(0x5c5852, this.textures.masegniStone, {
        tintColor: 0xdad4c8,
        roughness: 0.72,
        metalness: 0.05,
        bumpMap: stoneBump,
        bumpScale: 0.05,
      }),
      parisFloor: std(0x6e747e, this.textures.parisCobblestone, {
        tintColor: 0xe8edf4,
        roughness: 0.78,
        metalness: 0.04,
        bumpMap: stoneBump,
        bumpScale: 0.05,
      }),
      parisPlazaFloor: std(0xece4d3, this.textures.parisPlazaLimestone, {
        roughness: 0.68,
        metalness: 0.04,
        bumpMap: stoneBump,
        bumpScale: 0.04,
      }),
      parisLimestoneTrim: std(0xece4d5, this.textures.parisLimestoneTrim, {
        roughness: 0.64,
        metalness: 0.04,
        bumpMap: stoneBump,
        bumpScale: 0.04,
      }),
      parisStep: std(0xded2bc, this.textures.smoothRampStep, {
        roughness: 0.68,
        metalness: 0.04,
        bumpMap: stoneBump,
        bumpScale: 0.04,
      }),
      piazzaInlay: std(0xe6dcc8, this.textures.piazzaInlay, {
        roughness: 0.72,
        metalness: 0.05,
        bumpMap: stoneBump,
        bumpScale: 0.05,
      }),
      canalBed: std(0x365b53, this.textures.canalBed, {
        roughness: 0.92,
        metalness: 0.02,
        bumpMap: stoneBump,
        bumpScale: 0.06,
      }),
      canalEmbankment: std(0x465448, null, {
        roughness: 0.9,
        metalness: 0.02,
        bumpMap: stoneBump,
        bumpScale: 0.08,
      }),
      bistroFloor: std(0xb5553b, this.textures.herringboneBrick, {
        roughness: 0.76,
        metalness: 0.03,
        bumpMap: stoneBump,
        bumpScale: 0.04,
      }),
      marbleFloor: std(0xe5e0d4, this.textures.marbleCheckerboard, {
        roughness: 0.42,
        metalness: 0.06,
        bumpMap: stoneBump,
        bumpScale: 0.03,
      }),
      istrian: std(0xf0ebe0, this.textures.istrianTrim, {
        roughness: 0.58,
        metalness: 0.04,
        bumpMap: stoneBump,
        bumpScale: 0.04,
        emissive: 0x3b3127,
        emissiveIntensity: 0.14,
      }),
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
      plasterGold: std(0xd99c43, this.textures.venetianPlaster, {
        roughness: 0.86,
        metalness: 0.02,
        bumpMap: stuccoBump,
        bumpScale: 0.06,
      }),
      plasterTerracotta: std(0xc45b42, this.textures.venetianTerracotta, {
        roughness: 0.86,
        metalness: 0.02,
        bumpMap: stuccoBump,
        bumpScale: 0.06,
      }),
      plasterOchre: std(
        GameConfig.colors.ochre,
        this.textures.venetianOchre ?? this.textures.wallOchre,
        {
          roughness: 0.86,
          metalness: 0.02,
          bumpMap: stuccoBump,
          bumpScale: 0.06,
        }
      ),
      plasterCream: std(
        GameConfig.colors.creamPlaster,
        this.textures.venetianCream ?? this.textures.wallCream,
        {
          roughness: 0.86,
          metalness: 0.02,
          bumpMap: stuccoBump,
          bumpScale: 0.06,
          emissive: 0x3a3025,
          emissiveIntensity: 0.12,
        }
      ),
      plasterRose: std(0xd48672, this.textures.venetianRose, {
        roughness: 0.86,
        metalness: 0.02,
        bumpMap: stuccoBump,
        bumpScale: 0.06,
      }),
      haussmann: std(0xfaf3e3, this.textures.haussmannLimestone, {
        roughness: 0.78,
        metalness: 0.02,
        bumpMap: stoneBump,
        bumpScale: 0.04,
        tintColor: 0xfaf3e3,
      }),
      haussmannSand: std(0xa3bcd4, this.textures.haussmannLimestone, {
        roughness: 0.78,
        metalness: 0.02,
        bumpMap: stoneBump,
        bumpScale: 0.04,
        tintColor: 0xa3bcd4,
      }),
      haussmannArcade: std(0xe8decb, this.textures.haussmannArcade, {
        roughness: 0.74,
        metalness: 0.03,
        bumpMap: stoneBump,
        bumpScale: 0.04,
        tintColor: 0xe8decb,
      }),
      haussmannOchre: std(0xeab854, this.textures.haussmannLimestone, {
        roughness: 0.8,
        metalness: 0.02,
        bumpMap: stoneBump,
        bumpScale: 0.04,
        tintColor: 0xeab854,
      }),
      haussmannRose: std(0xdc8575, this.textures.haussmannLimestone, {
        roughness: 0.8,
        metalness: 0.02,
        bumpMap: stoneBump,
        bumpScale: 0.04,
        tintColor: 0xdc8575,
      }),
      haussmannSage: std(0x9bb99e, this.textures.haussmannLimestone, {
        roughness: 0.8,
        metalness: 0.02,
        bumpMap: stoneBump,
        bumpScale: 0.04,
        tintColor: 0x9bb99e,
      }),
      zincMansard: std(0xffffff, this.textures.zincMansard, {
        roughness: 0.64,
        metalness: 0.12,
        bumpMap: roofBump,
        bumpScale: 0.03,
      }),
      roofTile: std(GameConfig.colors.roofTile, this.textures.roofTile, {
        roughness: 0.78,
        metalness: 0.02,
        bumpMap: roofBump,
        bumpScale: 0.1,
      }),
      woodCrate: std(GameConfig.colors.woodProp, this.textures.woodCrate, {
        roughness: 0.8,
        metalness: 0.02,
        bumpMap: woodBump,
        bumpScale: 0.04,
      }),
      woodDark: std(0x3b2314, null, {
        roughness: 0.78,
        metalness: 0.04,
        bumpMap: woodBump,
        bumpScale: 0.04,
      }),
      shutter: std(0x3d5a45, this.textures.shutterOlive, {
        roughness: 0.74,
        metalness: 0.04,
        bumpMap: woodBump,
        bumpScale: 0.03,
      }),
      awningRed: std(GameConfig.colors.terracotta, this.textures.awningTerracotta, {
        roughness: 0.84,
        metalness: 0.02,
      }),
      awningTeal: std(0x2a9d8f, this.textures.awningGelato, {
        roughness: 0.84,
        metalness: 0.02,
      }),
      awningOlive: std(0x3d5a45, this.textures.awningOlive, {
        roughness: 0.84,
        metalness: 0.02,
      }),
      parisAwningRed: std(0xffffff, this.textures.parisBistroAwningRed, {
        roughness: 0.82,
        metalness: 0.02,
      }),
      parisAwningGreen: std(0xffffff, this.textures.parisBistroAwningGreen, {
        roughness: 0.82,
        metalness: 0.02,
      }),
      parisIronGreen: std(0x1b4332, null, {
        roughness: 0.42,
        metalness: 0.62,
      }),
      parisLampGlow: this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffe49e })),
      copperMirror: std(GameConfig.colors.copperMirror, this.textures.copperMirror, {
        roughness: 0.1,
        metalness: 0.92,
      }),
      copperTrim: std(GameConfig.colors.copperTrim, null, {
        roughness: 0.34,
        metalness: 0.78,
      }),
      brass: std(0xd99b38, null, {
        roughness: 0.24,
        metalness: 0.88,
      }),
      bronze: std(0x9a6b2f, null, {
        roughness: 0.32,
        metalness: 0.82,
      }),
      bellPatina: std(0x8e6939, null, {
        roughness: 0.3,
        metalness: 0.85,
      }),
      iron: std(0x22272e, null, {
        roughness: 0.45,
        metalness: 0.75,
      }),
      gondolaHull: std(0x111827, null, {
        roughness: 0.22,
        metalness: 0.18,
      }),
      gondolaVelvet: std(0x991b1b, null, {
        roughness: 0.92,
        metalness: 0.02,
      }),
      palineRed: std(0xc23b2b, null, {
        roughness: 0.64,
        metalness: 0.04,
      }),
      palineBlue: std(0x1d4ed8, null, {
        roughness: 0.64,
        metalness: 0.04,
      }),
      signCorked: std(0x1b3426, this.textures.signCorked, {
        roughness: 0.48,
        metalness: 0.15,
      }),
      signTrattoria: std(0xf5ead4, this.textures.signTrattoria, {
        roughness: 0.65,
        metalness: 0.04,
      }),
      murano: std(0xfbbf24, this.textures.muranoGlass, {
        roughness: 0.16,
        metalness: 0.2,
        emissive: 0xffa726,
        emissiveIntensity: 0.45,
      }),
      gold: std(0xfbbf24, null, {
        roughness: 0.24,
        metalness: 0.88,
      }),
      windowGlass: std(0x334155, null, {
        roughness: 0.12,
        metalness: 0.55,
      }),
      flowerBox: std(0x9a4b32, null, {
        roughness: 0.86,
        metalness: 0.02,
      }),
      foliage: std(0x3f6b3c, null, {
        roughness: 0.84,
        metalness: 0.02,
      }),
      blossom: std(0xf43f5e, null, {
        roughness: 0.72,
        metalness: 0.02,
      }),
      coolerIce: std(0x7dd3fc, null, {
        roughness: 0.18,
        metalness: 0.1,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.45,
      }),
      coolerBottle: std(0x15803d, null, {
        roughness: 0.14,
        metalness: 0.18,
        emissive: 0x10b981,
        emissiveIntensity: 0.35,
      }),
      rooftopDeck: std(0xffffff, this.textures.nyRooftopBasalt, {
        roughness: 0.82,
        metalness: 0.08,
        bumpMap: stoneBump,
        bumpScale: 0.045,
      }),
      steelGirder: std(0x1b2029, null, {
        roughness: 0.34,
        metalness: 0.82,
      }),
      hvacSteel: std(0xcbd5e1, null, {
        roughness: 0.24,
        metalness: 0.86,
      }),
      safetyYellow: std(0xf8fafc, null, {
        roughness: 0.18,
        metalness: 0.15,
        emissive: 0xffffff,
        emissiveIntensity: 0.85,
      }),
      nyChrome: std(0xe2e8f0, null, {
        roughness: 0.16,
        metalness: 0.9,
        emissive: 0x1e293b,
        emissiveIntensity: 0.12,
      }),
      nyDecoParapet: std(0xe4dac9, this.textures.nyDecoParapet, {
        roughness: 0.68,
        metalness: 0.05,
        bumpMap: stoneBump,
        bumpScale: 0.03,
        tintColor: 0xf4eee4,
      }),
      nyDecoFacade: std(0x242a35, this.textures.nyDecoFacade, {
        roughness: 0.7,
        metalness: 0.14,
        bumpMap: stoneBump,
        bumpScale: 0.04,
        tintColor: 0xf2ede4,
      }),
      nyLimestoneBeige: std(0xd9cab2, this.textures.nyLimestoneFacade, {
        roughness: 0.78,
        metalness: 0.03,
        bumpMap: stoneBump,
        bumpScale: 0.05,
        tintColor: 0xe6dac4,
      }),
      nyBrownstoneBrick: std(0xb9826a, this.textures.nyBrickFacade, {
        roughness: 0.84,
        metalness: 0.02,
        bumpMap: stoneBump,
        bumpScale: 0.06,
        tintColor: 0xc98d74,
      }),
      nySandstoneBuff: std(0xcbb795, this.textures.nyLimestoneFacade, {
        roughness: 0.8,
        metalness: 0.03,
        bumpMap: stoneBump,
        bumpScale: 0.05,
        tintColor: 0xd9c6a3,
      }),
      nyConcreteTaupe: std(0xb2a89a, this.textures.nyLimestoneFacade, {
        roughness: 0.84,
        metalness: 0.04,
        bumpMap: stoneBump,
        bumpScale: 0.05,
        tintColor: 0xc2b8aa,
      }),
      nyParapetLimestone: std(0xe6dccb, null, {
        roughness: 0.72,
        metalness: 0.04,
      }),
      nyParapetTerracotta: std(0xc89a82, null, {
        roughness: 0.76,
        metalness: 0.03,
      }),
      nyParapetSandstone: std(0xdccaa8, null, {
        roughness: 0.74,
        metalness: 0.04,
      }),
      nyParapetConcrete: std(0xc5bdb0, null, {
        roughness: 0.78,
        metalness: 0.05,
      }),
      nyRoofDeckWarm: std(0x8c8479, this.textures.nyRooftopBasalt, {
        roughness: 0.9,
        metalness: 0.02,
        tintColor: 0xb8afa2,
      }),
      nyRoofDeckGravel: std(0x9b9286, this.textures.nyRooftopBasalt, {
        roughness: 0.92,
        metalness: 0.02,
        tintColor: 0xd2c7b8,
      }),
      nyCanyonFog: this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xdcd4c8,
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      ),
      nySteamGrate: std(0xffffff, this.textures.nySteamGrate, {
        roughness: 0.32,
        metalness: 0.78,
      }),
      nySkybridgeDeck: std(0xffffff, this.textures.nySkybridgeDeck, {
        roughness: 0.34,
        metalness: 0.78,
      }),
      nyDecoAwning: std(0xffffff, this.textures.nyDecoAwning, {
        roughness: 0.72,
        metalness: 0.08,
      }),
      nyWhiteLight: this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff })),
      steamPlume: this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.58,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      ),
      chandelierGlow: this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xffe4a0,
          transparent: true,
          opacity: 0.22,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      ),
      chandelierHalo: this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xffb74d,
          transparent: true,
          opacity: 0.1,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      ),
      proxy: this.trackMat(new THREE.MeshBasicMaterial({ visible: false })),
      crystalColors: [0xfbbf24, 0x2dd4bf, 0xf43f5e, 0xf59e0b, 0x38bdf8].map((hex) =>
        std(hex, null, {
          emissive: hex,
          emissiveIntensity: 0.62,
          roughness: 0.15,
          metalness: 0.18,
        })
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

  private inferDistrict(bp: WorldGridBlueprint, gx: number, _gz: number, code: GridTileCode): DistrictId {
    if (
      code === 'LOGGIA_BALCONY' ||
      code === 'ROOF_TERRACE' ||
      code === 'FLYING_BUTTRESS' ||
      code === 'BELL_TOWER' ||
      code === 'MONTMARTRE_TERRACE' ||
      code === 'WATER_TOWER'
    ) {
      return 'rooftops';
    }
    if (bp.id === 'venice') {
      if (
        code === 'CANAL' ||
        code === 'DEEP_CANAL' ||
        code === 'WADING_QUAY' ||
        code === 'CANAL_STEP' ||
        code === 'RIALTO_BRIDGE' ||
        code === 'ARCH_CHANDELIER' ||
        code === 'GONDOLA_PAD' ||
        code === 'BARGE_BRIDGE' ||
        (gx >= 14 && gx <= 22)
      ) {
        return 'canal';
      }
      if (gx < 14) {
        return 'market';
      }
      return 'plaza';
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
      code === 'SKYBRIDGE'
    ) {
      return 'canal';
    }
    if (gx < mid) {
      return 'market';
    }
    if (_gz >= bp.gridSize - 5 && gx < bp.gridSize - 4) {
      return 'rooftops';
    }
    return 'plaza';
  }

  private createVenicePrefabContext(
    bp: WorldGridBlueprint,
    mat: WorldMaterials,
    waterMats: {
      canal: THREE.Material;
      fountain: THREE.Material;
      lagoon: THREE.Material;
    }
  ): VenicePrefabContext {
    return {
      rootGroup: this.rootGroup,
      tileSize: bp.tileSize,
      halfSize: bp.halfSize,
      isLowPowerGpu: this.isLowPowerGpu,
      gridOrigin: this.gridOrigin(bp),
      tileCenterX: (gx: number) => this.tileCenterX(bp, gx),
      tileCenterZ: (gz: number) => this.tileCenterZ(bp, gz),
      getBoxGeo: (w: number, h: number, d: number) => this.getBoxGeo(w, h, d),
      trackGeo: <T extends THREE.BufferGeometry>(geo: T) => this.trackGeo(geo),
      trackMat: <T extends THREE.Material>(m: T) => this.trackMat(m),
      addBoxCollider: (id, x, yBottom, z, w, h, d, m, opts) =>
        this.addBoxCollider(id, x, yBottom, z, w, h, d, m, opts),
      registerAwningAnim: (id, visualGroup, baseY) => {
        this.awningAnims.set(id, { id, visualGroup, baseY, bounceAnim: 0 });
      },
      registerGondolaAnim: (group, baseY, phase) => {
        this.gondolaAnims.push({ group, baseY, phase });
      },
      registerFountainJet: (mesh, baseY, phase) => {
        this.fountainJets.push({ mesh, baseY, phase });
      },
      materials: {
        proxy: mat.proxy,
        waterMat: waterMats.canal,
        fountainWaterMat: waterMats.fountain,
        lagoonWaterMat: waterMats.lagoon,
        plasterTerracotta: mat.plasterTerracotta,
        plasterOchre: mat.plasterOchre,
        plasterGold: mat.plasterGold,
        plasterCream: mat.plasterCream,
        plasterRose: mat.plasterRose,
        istrian: mat.istrian,
        masegni: mat.campoFloor,
        piazzaInlay: mat.piazzaInlay,
        roofTerraceFloor: mat.bistroFloor,
        canalBed: mat.canalBed,
        roofTile: mat.roofTile,
        woodDark: mat.woodDark,
        woodCrate: mat.woodCrate,
        shutter: mat.shutter,
        windowGlass: mat.windowGlass,
        iron: mat.iron,
        brass: mat.brass,
        bronze: mat.bronze,
        gold: mat.gold,
        awningRed: mat.awningRed,
        awningTeal: mat.awningTeal,
        awningOlive: mat.awningOlive,
        flowerBox: mat.flowerBox,
        foliage: mat.foliage,
        blossom: mat.blossom,
        gondolaHull: mat.gondolaHull,
        gondolaVelvet: mat.gondolaVelvet,
        palineRed: mat.palineRed,
        palineBlue: mat.palineBlue,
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

    const unitEdges = this.trackGeo(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)));
    const wallMat = this.trackMat(new THREE.LineBasicMaterial({ color: 0x22d3ee }));
    const walkableMat = this.trackMat(new THREE.LineBasicMaterial({ color: 0x4ade80 }));
    const bounceMat = this.trackMat(new THREE.LineBasicMaterial({ color: 0xfbbf24 }));
    const lowPropMat = this.trackMat(new THREE.LineBasicMaterial({ color: 0xe879f9 }));
    const hazardMat = this.trackMat(new THREE.LineBasicMaterial({ color: 0xf87171 }));

    const size = new THREE.Vector3();
    const center = new THREE.Vector3();

    for (const arenaBox of this.colliderSet.arenaBoxes) {
      if (arenaBox.box.isEmpty()) continue;
      arenaBox.box.getSize(size);
      arenaBox.box.getCenter(center);
      if (size.x <= 1e-4 || size.y <= 1e-4 || size.z <= 1e-4) continue;

      const mat = arenaBox.isBouncePad
        ? bounceMat
        : arenaBox.isLowProp
          ? lowPropMat
          : arenaBox.isFloor || arenaBox.isWalkable
            ? walkableMat
            : wallMat;

      const wire = new THREE.LineSegments(unitEdges, mat);
      wire.position.copy(center);
      wire.scale.copy(size);
      wire.raycast = NOOP_RAYCAST;
      group.add(wire);
    }

    for (const hz of this.colliderSet.hazardZones ?? []) {
      if (hz.bounds.isEmpty()) continue;
      hz.bounds.getSize(size);
      hz.bounds.getCenter(center);
      if (size.x <= 1e-4 || size.y <= 1e-4 || size.z <= 1e-4) continue;

      const wire = new THREE.LineSegments(unitEdges, hazardMat);
      wire.position.copy(center);
      wire.scale.copy(size);
      wire.raycast = NOOP_RAYCAST;
      group.add(wire);
    }

    this.debugOverlayGroup = group;
    this.rootGroup.add(group);
  }

  private buildFromBlueprint(bp: WorldGridBlueprint): void {
    const mat = this.createMaterials();

    if (bp.id === 'venice') {
      this.buildVeniceWorld(bp, mat);
      return;
    }

    if (bp.id === 'paris') {
      this.buildParisWorld(bp, mat);
      return;
    }

    this.buildFloorsAndHazards(bp, mat);
    this.buildWallsAndElevated(bp, mat);
    this.buildBridgesAndPads(bp, mat);
    this.buildProps(bp, mat);
    this.buildPerimeterAndBackdrop(bp, mat);
    this.buildDistrictsAndSpawns(bp);
    this.buildDebugOverlay(bp);
  }

  private createParisPrefabContext(bp: WorldGridBlueprint, mat: WorldMaterials): ParisPrefabContext {
    return {
      rootGroup: this.rootGroup,
      tileSize: bp.tileSize,
      halfSize: bp.halfSize,
      gridOrigin: this.gridOrigin(bp),
      isLowPowerGpu: this.isLowPowerGpu,
      getBoxGeo: (w: number, h: number, d: number) => this.getBoxGeo(w, h, d),
      trackGeo: <T extends THREE.BufferGeometry>(geo: T) => this.trackGeo(geo),
      trackMat: <T extends THREE.Material>(m: T) => this.trackMat(m),
      addBoxCollider: (id, x, yBottom, z, w, h, d, m, opts) =>
        this.addBoxCollider(id, x, yBottom, z, w, h, d, m, opts),
      registerAwningAnim: (id, visualGroup, baseY) => {
        this.awningAnims.set(id, { id, visualGroup, baseY, bounceAnim: 0 });
      },
      registerUpdraftRibbon: (mesh, baseX, baseY, baseZ) => {
        this.updraftRibbons.push({ mesh, baseX, baseY, baseZ });
      },
      materials: {
        proxy: mat.proxy,
        limestoneTrim: mat.parisLimestoneTrim,
        plazaFloor: mat.parisPlazaFloor,
        cobbleFloor: mat.parisFloor,
        iron: mat.iron,
        brass: mat.brass,
        gold: mat.gold,
        woodDark: mat.woodDark,
        woodCrate: mat.woodCrate,
        windowGlass: mat.windowGlass,
        foliage: mat.foliage,
        blossom: mat.blossom,
        windRibbon: mat.windRibbon,
      },
    };
  }

  private buildParisSmoothStair(
    bp: WorldGridBlueprint,
    mat: WorldMaterials,
    spec: ParisStairSpec
  ): void {
    const ts = bp.tileSize;
    const origin = this.gridOrigin(bp);
    const w = spec.gw * ts;
    const d = spec.gd * ts;
    const cx = origin + (spec.gx0 + spec.gw * 0.5) * ts;
    const cz = origin + (spec.gz0 + spec.gd * 0.5) * ts;
    const totalRise = Math.max(0.1, spec.endY - spec.startY);
    const alongZ = spec.dir === 'N' || spec.dir === 'S';
    const climbDir: 1 | -1 = spec.dir === 'S' || spec.dir === 'E' ? 1 : -1;
    const treadInset = spec.balustrade ? 0.52 : 0.0;
    const rw = alongZ ? Math.max(1.4, w - treadInset) : w;
    const rd = alongZ ? d : Math.max(1.4, d - treadInset);
    const axis: 'x' | 'z' = alongZ ? 'z' : 'x';

    // Optional solid masonry pier under elevated +6m -> +12m stairs (when not an open street viaduct)
    if (spec.supportBaseToGround && spec.startY > 0.1) {
      this.addBoxCollider(
        `${spec.id}_support_plinth`,
        cx,
        0,
        cz,
        w,
        spec.startY,
        d,
        mat.parisLimestoneTrim,
        {
          isBankWall: true,
          isLowProp: false,
          isWalkable: true,
          registerArenaBox: true,
          district: spec.district,
          castShadow: true,
          receiveShadow: true,
        }
      );
    }

    // Invisible butter-smooth linear ramp collider + real visual carved Parisian stone steps on top!
    const wedgeGeo = this.createRampWedgeGeo(rw, totalRise, rd, axis, climbDir);
    this.addBoxCollider(`${spec.id}_ramp`, cx, spec.startY, cz, rw, totalRise, rd, mat.proxy, {
      isBankWall: true,
      isLowProp: Boolean(spec.openArchUnderneath),
      isWalkable: true,
      isBridge: Boolean(spec.openArchUnderneath),
      registerArenaBox: true,
      district: spec.district,
      geoOverride: wedgeGeo,
      castShadow: false,
      receiveShadow: false,
      rampMeta: {
        axis,
        shape: 'linear',
        dir: climbDir,
        minY: spec.startY,
        maxY: spec.endY,
        deckThickness: spec.openArchUnderneath ? 0.75 : undefined,
      },
    });

    // Visual carved Parisian limestone stair treads (non-colliding, sits flush under ramp surface)
    const runLen = alongZ ? d : w;
    const stairWidth = alongZ ? rw : rd;
    const stepCount = Math.max(8, Math.min(18, Math.round(totalRise / 0.36)));
    const stepRun = runLen / stepCount;
    const stepRise = totalRise / stepCount;
    for (let s = 0; s < stepCount; s++) {
      const topY = spec.startY + (s + 0.65) * stepRise;
      const baseStepY = spec.openArchUnderneath ? Math.max(spec.startY - 0.15, topY - 0.72) : spec.startY;
      const sh = Math.max(0.18, topY - baseStepY);
      const posAlong = (-runLen * 0.5 + (s + 0.5) * stepRun) * climbDir;
      const sx = alongZ ? cx : cx + posAlong;
      const sz = alongZ ? cz + posAlong : cz;
      const stepMesh = new THREE.Mesh(
        this.getBoxGeo(alongZ ? stairWidth : stepRun + 0.06, sh, alongZ ? stepRun + 0.06 : stairWidth),
        mat.parisStep
      );
      stepMesh.position.set(sx, baseStepY + sh * 0.5, sz);
      stepMesh.castShadow = true;
      stepMesh.receiveShadow = true;
      this.rootGroup.add(stepMesh);
    }

    // If openArchUnderneath (+6m -> +12m street stair viaducts), add sloped underside stone soffit beam
    if (spec.openArchUnderneath && spec.startY >= 4.5) {
      const soffitLen = Math.hypot(runLen, totalRise);
      const soffitSlope = Math.atan2(totalRise, runLen);
      const soffit = new THREE.Mesh(
        this.getBoxGeo(alongZ ? w : soffitLen, 0.34, alongZ ? soffitLen : d),
        mat.parisLimestoneTrim
      );
      soffit.position.set(cx, (spec.startY + spec.endY) * 0.5 - 0.42, cz);
      if (alongZ) {
        soffit.rotation.x = -climbDir * soffitSlope;
      } else {
        soffit.rotation.z = climbDir * soffitSlope;
      }
      soffit.castShadow = true;
      this.rootGroup.add(soffit);
    }

    if (spec.balustrade) {
      const outerWidth = alongZ ? w : d;
      const sideOff = outerWidth * 0.5 - 0.16;
      const railSlope = Math.atan2(totalRise, runLen);
      const railLen = Math.hypot(runLen, totalRise);
      const midY = (spec.startY + spec.endY) * 0.5;
      for (const sideSign of [-1, 1]) {
        const stringer = new THREE.Mesh(
          this.getBoxGeo(alongZ ? 0.28 : railLen, 0.78, alongZ ? railLen : 0.28),
          mat.parisLimestoneTrim
        );
        stringer.position.set(
          alongZ ? cx + sideSign * sideOff : cx,
          midY + 0.34,
          alongZ ? cz : cz + sideSign * sideOff
        );
        const ironCap = new THREE.Mesh(
          this.getBoxGeo(alongZ ? 0.32 : railLen, 0.1, alongZ ? railLen : 0.32),
          mat.parisIronGreen
        );
        ironCap.position.set(
          alongZ ? cx + sideSign * sideOff : cx,
          midY + 0.76,
          alongZ ? cz : cz + sideSign * sideOff
        );
        if (alongZ) {
          stringer.rotation.x = -climbDir * railSlope;
          ironCap.rotation.x = -climbDir * railSlope;
        } else {
          stringer.rotation.z = climbDir * railSlope;
          ironCap.rotation.z = climbDir * railSlope;
        }
        stringer.castShadow = true;
        stringer.receiveShadow = true;
        this.rootGroup.add(stringer, ironCap);

        // Stone newel post + warm glowing Parisian globe lantern at foot of staircase
        const footAlong = -runLen * 0.5 * climbDir;
        const nx = alongZ ? cx + sideSign * sideOff : cx + footAlong;
        const nz = alongZ ? cz + footAlong : cz + sideSign * sideOff;
        const newel = new THREE.Mesh(this.getBoxGeo(0.38, 1.08, 0.38), mat.parisLimestoneTrim);
        newel.position.set(nx, spec.startY + 0.54, nz);
        const globe = new THREE.Mesh(
          this.trackGeo(new THREE.SphereGeometry(0.17, 7, 6)),
          mat.parisLampGlow
        );
        globe.position.set(nx, spec.startY + 1.2, nz);
        this.rootGroup.add(newel, globe);
      }
    }
  }

  private buildParisWorld(bp: WorldGridBlueprint, mat: WorldMaterials): void {
    const fullSpan = bp.halfSize * 2;

    // 1. Continuous Parisian granite-cobblestone ground slab (-0.8..0.0m)
    //    (The radial Place Montmartre cobblestone & sandstone medallion disc is stamped by ParisPrefabs)
    this.addBoxCollider('paris_main_floor_slab', 0, -0.8, 0, fullSpan, 0.8, fullSpan, mat.parisFloor, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: true,
      isFloor: true,
      registerArenaBox: true,
      district: 'plaza',
      geoOverride: this.createScaledBoxGeo(fullSpan, 0.8, fullSpan, 64),
      castShadow: false,
    });

    // Outer Parisian street apron beyond +-72m (leaving North z < -72 open for the Seine River channel!)
    for (const [ax, az, aw, ad] of [
      [0, 142, 360, 140], // South apron
      [-142, 0, 140, 280], // West apron
      [142, 0, 140, 280], // East apron
    ] as const) {
      const apronGeo = this.trackGeo(new THREE.PlaneGeometry(aw, ad));
      apronGeo.rotateX(-Math.PI * 0.5);
      const apron = new THREE.Mesh(apronGeo, mat.parisFloor);
      apron.position.set(ax, -1.2, az);
      this.rootGroup.add(apron);
    }

    // 2. Central Hector Guimard Art Nouveau Metro Pit Updraft Launchpad (16.5m/s player / 14.5m/s bot)
    const pCtx = this.createParisPrefabContext(bp, mat);
    const pit = PARIS_ARCHITECTURE.metroPit;
    this.colliderSet.hazardZones?.push({
      id: 'hazard_paris_central_metro',
      kind: 'metro_updraft',
      bounds: new THREE.Box3(
        new THREE.Vector3(pit.cx - pit.pitHalfSize, -2.5, pit.cz - pit.pitHalfSize),
        new THREE.Vector3(pit.cx + pit.pitHalfSize, 11.2, pit.cz + pit.pitHalfSize)
      ),
    });
    buildParisMetroPit(pCtx, pit);

    // 3. Stamp every bespoke 3D Montmartre building, terrace, loggia, stair, bounce awning & crêpe cart
    for (const b of PARIS_ARCHITECTURE.buildings) {
      buildParisBuilding(pCtx, b);
    }
    for (const tr of PARIS_ARCHITECTURE.terraces) {
      buildParisTerrace(pCtx, tr);
    }
    for (const st of PARIS_ARCHITECTURE.stairs) {
      this.buildParisSmoothStair(bp, mat, st);
    }
    for (const lad of PARIS_ARCHITECTURE.ladders) {
      buildParisLadder(pCtx, lad);
      const offX = lad.facing === 'e' ? 0.5 : lad.facing === 'w' ? -0.5 : 0;
      const offZ = lad.facing === 's' ? 0.5 : lad.facing === 'n' ? -0.5 : 0;
      const lx = lad.x + offX;
      const lz = lad.z + offZ;
      this.colliderSet.hazardZones?.push({
        id: `hazard_${lad.id}`,
        kind: 'ladder',
        bounds: new THREE.Box3(
          new THREE.Vector3(lx - 1.05, lad.bottomY - 0.2, lz - 1.05),
          new THREE.Vector3(lx + 1.05, lad.topY + 1.48, lz + 1.05)
        ),
      });
    }
    for (const aw of PARIS_ARCHITECTURE.bounceAwnings) {
      buildParisBounceAwning(pCtx, aw);
    }
    for (const cc of PARIS_ARCHITECTURE.crepeCarts) {
      buildParisCrepeCart(pCtx, cc);
    }
    buildParisEnvironmentDressings(pCtx, PARIS_ARCHITECTURE);

    // 4. Hero interactive props (Chandeliers inside Covered Loggias, Bronze Bells, Guild Mirrors, Prosecco Kegs)
    this.buildProps(bp, mat);

    // 5. Invisible safety containment walls & ceiling
    this.buildSafetyContainment(bp, mat);

    // 6. Districts, unobstructed walkable spawns & +6m/+12m elevated perches
    this.buildDistrictsAndSpawns(bp);

    // 7. Batch all static 3D Parisian visual trims by material for high-FPS rendering
    this.batchStaticVisualMeshes(mat.proxy);

    // 8. Wireframe debug overlay
    this.buildDebugOverlay(bp);
  }

  private buildVeniceWorld(bp: WorldGridBlueprint, mat: WorldMaterials): void {
    const canalWaterHandle = createVeniceWaterMaterial({
      deepColor: 0x0b525b,
      shallowColor: 0x1ea896,
      skyColor: bp.atmosphere.skyColor,
      sunColor: bp.atmosphere.sunColor,
      opacity: 0.84,
      lowPower: this.isLowPowerGpu,
    });
    const fountainWaterHandle = createVeniceWaterMaterial({
      deepColor: 0x0f766e,
      shallowColor: 0x2dd4bf,
      skyColor: bp.atmosphere.skyColor,
      sunColor: bp.atmosphere.sunColor,
      opacity: 0.8,
      isFountain: true,
      lowPower: this.isLowPowerGpu,
    });
    const lagoonWaterHandle = createVeniceWaterMaterial({
      deepColor: 0x0a3d52,
      shallowColor: 0x136f7a,
      skyColor: bp.atmosphere.skyColor,
      sunColor: bp.atmosphere.sunColor,
      opacity: 0.92,
      isLagoon: true,
      lowPower: this.isLowPowerGpu,
    });

    for (const h of [canalWaterHandle, fountainWaterHandle, lagoonWaterHandle]) {
      h.syncAtmosphere(
        bp.atmosphere.fogColor,
        bp.atmosphere.fogDensity,
        bp.atmosphere.skyColor,
        bp.atmosphere.sunColor
      );
      this.waterHandles.push(h);
    }
    this.syncWaterAtmosphere();

    // 1. Land floor & Piazza inlay + walkable shallow canal bed & animated canal water
    this.buildVeniceFloorsAndCanal(bp, mat, canalWaterHandle.material);

    // 2. Stamp every 3A architectural landmark from VENICE_ARCHITECTURE via VenicePrefabs
    const vCtx = this.createVenicePrefabContext(bp, mat, {
      canal: canalWaterHandle.material,
      fountain: fountainWaterHandle.material,
      lagoon: lagoonWaterHandle.material,
    });

    for (const ws of VENICE_ARCHITECTURE.waterSteps) {
      this.buildVeniceSmoothRamp(bp, mat, ws);
    }

    // Build Venetian bridges with continuous smooth ramp colliders (filtering out jagged _step_ AABBs)
    const bridgeCtx: VenicePrefabContext = {
      ...vCtx,
      addBoxCollider: (id, x, yBottom, z, w, h, d, m, opts) => {
        if (/_step_\d+$/.test(id)) {
          const dummy = new THREE.Mesh(this.getBoxGeo(0.01, 0.01, 0.01), mat.proxy);
          dummy.visible = false;
          return dummy;
        }
        return this.addBoxCollider(id, x, yBottom, z, w, h, d, m, opts);
      },
    };
    const ts = bp.tileSize;
    const gridOrigin = this.gridOrigin(bp);
    for (const br of VENICE_ARCHITECTURE.bridges) {
      buildVeniceBridge(bridgeCtx, br);

      const xMin = gridOrigin + br.gx0 * ts;
      const spanLen = br.gw * ts;
      const crossLen = br.gd * ts;
      const cz = gridOrigin + (br.gz0 + br.gd * 0.5) * ts;
      if (br.style === 'rialto') {
        const crestMinT = 0.43;
        const crestMaxT = 0.57;
        const westRampLen = spanLen * crestMinT;
        const westRampCx = xMin + westRampLen * 0.5;
        const westRise = Math.max(0.1, br.peakY - br.westY);
        this.addBoxCollider(
          `${br.id}_smooth_ramp_w`,
          westRampCx,
          br.westY - 0.55,
          cz,
          westRampLen + 0.08,
          westRise + 0.55,
          crossLen,
          mat.proxy,
          {
            isBankWall: true,
            isLowProp: true,
            isWalkable: true,
            isBridge: true,
            registerArenaBox: true,
            district: 'canal',
            castShadow: false,
            receiveShadow: false,
            rampMeta: {
              axis: 'x',
              shape: 'linear',
              dir: 1,
              minY: br.westY,
              maxY: br.peakY,
              deckThickness: 0.55,
            },
          }
        );

        const crestLen = spanLen * (crestMaxT - crestMinT);
        const crestCx = xMin + spanLen * 0.5;
        this.addBoxCollider(
          `${br.id}_smooth_crest`,
          crestCx,
          br.peakY - 0.55,
          cz,
          crestLen + 0.12,
          0.55,
          crossLen,
          mat.proxy,
          {
            isBankWall: true,
            isLowProp: false,
            isWalkable: true,
            isBridge: true,
            registerArenaBox: true,
            district: 'canal',
            castShadow: false,
            receiveShadow: false,
          }
        );

        const eastRampLen = spanLen * (1 - crestMaxT);
        const eastRampCx = xMin + spanLen * crestMaxT + eastRampLen * 0.5;
        const eastRise = Math.max(0.1, br.peakY - br.eastY);
        this.addBoxCollider(
          `${br.id}_smooth_ramp_e`,
          eastRampCx,
          br.eastY - 0.55,
          cz,
          eastRampLen + 0.08,
          eastRise + 0.55,
          crossLen,
          mat.proxy,
          {
            isBankWall: true,
            isLowProp: true,
            isWalkable: true,
            isBridge: true,
            registerArenaBox: true,
            district: 'canal',
            castShadow: false,
            receiveShadow: false,
            rampMeta: {
              axis: 'x',
              shape: 'linear',
              dir: -1,
              minY: br.eastY,
              maxY: br.peakY,
              deckThickness: 0.55,
            },
          }
        );
      } else {
        const bridgeCx = xMin + spanLen * 0.5;
        const archRise = Math.max(0.1, br.peakY - br.westY);
        this.addBoxCollider(
          `${br.id}_smooth_arch`,
          bridgeCx,
          br.westY - 0.55,
          cz,
          spanLen + 0.08,
          archRise + 0.55,
          crossLen,
          mat.proxy,
          {
            isBankWall: true,
            isLowProp: true,
            isWalkable: true,
            isBridge: true,
            registerArenaBox: true,
            district: 'canal',
            castShadow: false,
            receiveShadow: false,
            rampMeta: {
              axis: 'x',
              shape: 'arch',
              dir: 1,
              minY: br.westY,
              maxY: br.peakY,
              archPower: 1.2,
              deckThickness: 0.55,
            },
          }
        );
      }
    }

    for (const p of VENICE_ARCHITECTURE.palazzi) {
      buildVenicePalazzo(vCtx, p);
      // Seal pitched/hip palazzo roofs so players cannot clip inside hollow attic geometry
      if (p.roofStyle !== 'flat_terrace') {
        const pw = p.gw * ts;
        const pd = p.gd * ts;
        const pcx = gridOrigin + (p.gx0 + p.gw * 0.5) * ts;
        const pcz = gridOrigin + (p.gz0 + p.gd * 0.5) * ts;
        const roofH = p.roofHeight ?? 2.6;
        this.addBoxCollider(
          `${p.id}_roof_seal`,
          pcx,
          p.baseY + p.height,
          pcz,
          pw,
          roofH,
          pd,
          mat.proxy,
          {
            isBankWall: true,
            isLowProp: false,
            isWalkable: Boolean(p.walkableRoof),
            registerArenaBox: true,
            district: p.district,
            castShadow: false,
            receiveShadow: false,
          }
        );
      }
    }
    for (const tr of VENICE_ARCHITECTURE.terraces) {
      buildVeniceTerrace(vCtx, tr);
    }
    for (const st of VENICE_ARCHITECTURE.stairs) {
      this.buildVeniceSmoothRamp(bp, mat, st);
    }
    buildPiazzaFountain(
      vCtx,
      VENICE_ARCHITECTURE.fountain.gx,
      VENICE_ARCHITECTURE.fountain.gz,
      VENICE_ARCHITECTURE.fountain.radius
    );
    for (const tw of VENICE_ARCHITECTURE.towers) {
      buildCampanileTower(vCtx, tw);
    }
    for (const stall of VENICE_ARCHITECTURE.stalls) {
      buildVeniceMarketStall(vCtx, stall);
    }
    for (const g of VENICE_ARCHITECTURE.gondolas) {
      buildMooredGondola(vCtx, g);
    }
    buildVeniceEnvironmentDressings(vCtx, VENICE_ARCHITECTURE.canalColumnBounds);

    // Sculpted Istrian marble Piazza seating bench near East Piazza promenade (walkable low perch)
    this.addBoxCollider('venice_piazza_bench_spawn', 26.5, 0, 5.8, 2.8, 0.5, 1.4, mat.istrian, {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      district: 'plaza',
      castShadow: true,
      receiveShadow: true,
    });
    const benchSeatCap = new THREE.Mesh(this.getBoxGeo(2.96, 0.08, 1.56), mat.piazzaInlay);
    benchSeatCap.position.set(26.5, 0.5, 5.8);
    benchSeatCap.receiveShadow = true;
    this.rootGroup.add(benchSeatCap);

    // 3. Hero interactive props
    this.buildProps(bp, mat);

    // 4. Invisible safety containment walls & ceiling (preserving Venetian lagoon skyline)
    this.buildSafetyContainment(bp, mat);

    // 5. Districts, unobstructed walkable spawns, and 20 outer perimeter gates
    this.buildDistrictsAndSpawns(bp);

    // 6. Batch static visual meshes (and proxy-swap static collider visuals) to <240 draw calls
    this.batchStaticVisualMeshes(mat.proxy);

    // 8. Wireframe debug overlay for all arenaBoxes & hazardZones (toggled via F9 / F2)
    this.buildDebugOverlay(bp);
  }

  private prepareGeoForMerge(
    src: THREE.BufferGeometry,
    transform: THREE.Matrix4
  ): THREE.BufferGeometry {
    const g = src.clone();
    g.morphAttributes = {};
    g.applyMatrix4(transform);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      g.setAttribute(
        'uv',
        new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)
      );
    }
    for (const attrName of Object.keys(g.attributes)) {
      if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
        g.deleteAttribute(attrName);
      }
    }
    if (!g.index) {
      const count = g.attributes.position.count;
      const idxArr = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
      for (let i = 0; i < count; i++) idxArr[i] = i;
      g.setIndex(new THREE.BufferAttribute(idxArr, 1));
    }
    return g;
  }

  private batchGroupByMaterial(
    group: THREE.Group,
    skipSubtrees?: ReadonlySet<THREE.Object3D>
  ): void {
    group.updateMatrixWorld(true);
    const invGroupMatrix = new THREE.Matrix4().copy(group.matrixWorld).invert();
    const relMatrix = new THREE.Matrix4();

    const skipped = new Set<THREE.Object3D>();
    if (skipSubtrees) {
      for (const s of skipSubtrees) {
        s.traverse((c) => skipped.add(c));
      }
    }

    const buckets = new Map<
      string,
      { mat: THREE.Material; castShadow: boolean; receiveShadow: boolean; meshes: THREE.Mesh[] }
    >();

    group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (skipped.has(obj)) return;
      if (!obj.geometry || Array.isArray(obj.material)) return;
      const mat = obj.material as THREE.Material & { visible?: boolean };
      if (!mat || mat.visible === false || mat instanceof THREE.ShaderMaterial) return;
      const key = `${mat.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { mat, castShadow: obj.castShadow, receiveShadow: obj.receiveShadow, meshes: [] };
        buckets.set(key, bucket);
      }
      bucket.meshes.push(obj);
    });

    for (const bucket of buckets.values()) {
      if (bucket.meshes.length < 2) continue;
      const geos: THREE.BufferGeometry[] = [];
      for (const mesh of bucket.meshes) {
        const posAttr = mesh.geometry.attributes.position;
        if (!posAttr || posAttr.count === 0) continue;
        relMatrix.multiplyMatrices(invGroupMatrix, mesh.matrixWorld);
        geos.push(this.prepareGeoForMerge(mesh.geometry, relMatrix));
      }
      if (geos.length < 2) {
        for (const g of geos) g.dispose();
        continue;
      }
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) continue;
      this.trackGeo(merged);
      merged.computeBoundingSphere();
      const batched = new THREE.Mesh(merged, bucket.mat);
      batched.castShadow = bucket.castShadow;
      batched.receiveShadow = bucket.receiveShadow;
      batched.raycast = NOOP_RAYCAST;
      group.add(batched);
      for (const src of bucket.meshes) {
        src.parent?.remove(src);
      }
    }
  }

  private batchStaticVisualMeshes(proxyMat: THREE.Material): void {
    // First collapse multi-part animated props into 1 draw call per material inside each rigid pivot
    for (const entry of this.awningAnims.values()) {
      this.batchGroupByMaterial(entry.visualGroup);
    }
    for (const entry of this.gondolaAnims) {
      this.batchGroupByMaterial(entry.group);
    }
    for (const entry of this.swingProps.values()) {
      if (entry.breakableGroup) {
        this.batchGroupByMaterial(entry.breakableGroup);
      } else {
        this.batchGroupByMaterial(entry.pivot);
      }
    }
    const bottleSkip = new Set<THREE.Object3D>(this.bottleClusters);
    for (const cluster of this.bottleClusters) {
      this.batchGroupByMaterial(cluster);
    }
    for (const cooler of this.fizzCoolers) {
      this.batchGroupByMaterial(cooler.mesh, bottleSkip);
    }

    const colliderObjects = new Set<THREE.Object3D>();
    for (const col of this.colliderSet.moveColliders) {
      colliderObjects.add(col);
    }
    for (const wall of this.colliderSet.bankWalls) {
      colliderObjects.add(wall);
    }

    const protectedObjects = new Set<THREE.Object3D>();
    const protectSubtree = (obj: THREE.Object3D | null | undefined): void => {
      if (!obj || obj === this.rootGroup) return;
      obj.traverse((child) => {
        protectedObjects.add(child);
      });
    };
    const protectAncestors = (obj: THREE.Object3D | null | undefined): void => {
      let cur = obj?.parent ?? null;
      while (cur && cur !== this.rootGroup) {
        protectedObjects.add(cur);
        cur = cur.parent;
      }
    };

    protectAncestors(this.debugOverlayGroup);
    protectSubtree(this.debugOverlayGroup);

    for (const entry of this.awningAnims.values()) {
      protectSubtree(entry.visualGroup);
    }
    for (const entry of this.gondolaAnims) {
      protectSubtree(entry.group);
    }
    for (const entry of this.swingProps.values()) {
      protectSubtree(entry.pivot);
      protectSubtree(entry.colliderMesh);
      protectAncestors(entry.pivot);
    }
    for (const cooler of this.fizzCoolers) {
      protectSubtree(cooler.mesh);
    }
    for (const cluster of this.bottleClusters) {
      protectSubtree(cluster);
    }
    for (const w of this.waterMeshes) {
      protectSubtree(w.mesh);
    }
    for (const jet of this.fountainJets) {
      protectSubtree(jet.mesh);
    }
    for (const ribbon of this.updraftRibbons) {
      protectSubtree(ribbon.mesh);
    }

    this.rootGroup.updateMatrixWorld(true);

    const isHierarchyVisible = (obj: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (!cur.visible) return false;
        if (cur === this.rootGroup) break;
        cur = cur.parent;
      }
      return true;
    };

    interface StaticBatchBucket {
      mat: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      meshes: THREE.Mesh[];
    }

    const buckets = new Map<string, StaticBatchBucket>();
    const tmpWorldPos = new THREE.Vector3();

    this.rootGroup.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (protectedObjects.has(obj)) return;
      if (!isHierarchyVisible(obj)) return;
      if (!obj.geometry || Array.isArray(obj.material)) return;

      const mat = obj.material as THREE.Material & { visible?: boolean };
      if (!mat || mat.visible === false || mat instanceof THREE.ShaderMaterial) return;

      obj.getWorldPosition(tmpWorldPos);
      const isSkyline = Math.abs(tmpWorldPos.x) > 76 || Math.abs(tmpWorldPos.z) > 76;
      const sector = isSkyline ? 'sky' : 'arena';
      const castFlag = obj.castShadow && !isSkyline ? 1 : 0;

      const key = `${sector}|${mat.uuid}|${castFlag}|${obj.receiveShadow ? 1 : 0}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          mat,
          castShadow: castFlag === 1,
          receiveShadow: obj.receiveShadow,
          meshes: [],
        };
        buckets.set(key, bucket);
      }
      bucket.meshes.push(obj);
    });

    let batchIdx = 0;
    for (const bucket of buckets.values()) {
      if (bucket.meshes.length < 2) continue;

      const geos: THREE.BufferGeometry[] = [];
      const mergedSources: THREE.Mesh[] = [];

      for (const mesh of bucket.meshes) {
        const posAttr = mesh.geometry.attributes.position;
        if (!posAttr || posAttr.count === 0) continue;
        geos.push(this.prepareGeoForMerge(mesh.geometry, mesh.matrixWorld));
        mergedSources.push(mesh);
      }

      if (geos.length < 2) {
        for (const g of geos) g.dispose();
        continue;
      }

      const merged = mergeGeometries(geos, false);
      for (const g of geos) {
        g.dispose();
      }
      if (!merged) continue;

      this.trackGeo(merged);
      merged.computeBoundingSphere();
      const batchedMesh = new THREE.Mesh(merged, bucket.mat);
      batchedMesh.name = `venice_static_batch_${batchIdx++}`;
      batchedMesh.castShadow = bucket.castShadow;
      batchedMesh.receiveShadow = bucket.receiveShadow;
      batchedMesh.raycast = NOOP_RAYCAST;
      this.rootGroup.add(batchedMesh);

      for (const srcMesh of mergedSources) {
        if (colliderObjects.has(srcMesh)) {
          // Preserve collider mesh in scene for raycasting, swap to invisible proxy (0 draw calls!)
          srcMesh.material = proxyMat;
          srcMesh.castShadow = false;
          srcMesh.receiveShadow = false;
        } else {
          srcMesh.parent?.remove(srcMesh);
        }
      }
    }
  }

  private buildVeniceFloorsAndCanal(
    bp: WorldGridBlueprint,
    mat: WorldMaterials,
    canalWaterMat: THREE.Material
  ): void {
    const ts = bp.tileSize;
    const origin = this.gridOrigin(bp);
    const bounds = VENICE_ARCHITECTURE.canalColumnBounds;

    const isCanalColumn = (gx: number, gz: number): boolean => {
      const row = bounds[gz];
      if (!row) return false;
      return gx >= row[0] && gx <= row[1];
    };

    const isWaterStepTile = (gx: number, gz: number): boolean =>
      this.getTile(bp, gx, gz) === 'CANAL_STEP';

    const isEastPiazza = (gx: number, gz: number): boolean =>
      gx >= 22 && gx <= 33 && gz >= 10 && gz <= 25;

    // 1a. West & outer Campo Masegni stone land slabs (y = -0.8..0.0)
    const campoRects = this.mergeRects(
      bp,
      (_c, gx, gz) => !isCanalColumn(gx, gz) && !isWaterStepTile(gx, gz) && !isEastPiazza(gx, gz)
    );
    for (let i = 0; i < campoRects.length; i++) {
      const r = campoRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      this.addBoxCollider(`venice_campo_slab_${i}`, cx, -0.8, cz, w, 0.8, d, mat.campoFloor, {
        isBankWall: true,
        isLowProp: false,
        isWalkable: true,
        isFloor: true,
        registerArenaBox: true,
        district: this.inferDistrict(bp, r.gx0, r.gz0, 'CAMPO_FLOOR'),
        geoOverride: this.createScaledBoxGeo(w, 0.8, d, 52),
        castShadow: false,
      });
    }

    // 1b. East Piazza Istrian geometric inlay floor slabs (y = -0.8..0.0)
    const piazzaRects = this.mergeRects(
      bp,
      (_c, gx, gz) => !isCanalColumn(gx, gz) && !isWaterStepTile(gx, gz) && isEastPiazza(gx, gz)
    );
    for (let i = 0; i < piazzaRects.length; i++) {
      const r = piazzaRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      this.addBoxCollider(`venice_piazza_slab_${i}`, cx, -0.8, cz, w, 0.8, d, mat.piazzaInlay, {
        isBankWall: true,
        isLowProp: false,
        isWalkable: true,
        isFloor: true,
        registerArenaBox: true,
        district: 'plaza',
        geoOverride: this.createScaledBoxGeo(w, 0.8, d, 48),
        castShadow: false,
      });
    }

    // 2. Canal bed (y = -0.82..-0.52) + animated canal water (calm walkable WADING_QUAY, no full-canal fling)
    const canalRects = this.mergeRects(bp, (_c, gx, gz) => isCanalColumn(gx, gz));
    for (let i = 0; i < canalRects.length; i++) {
      const r = canalRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;

      this.addBoxCollider(`venice_canal_bed_${i}`, cx, -0.82, cz, w, 0.3, d, mat.canalBed, {
        isBankWall: false,
        isLowProp: false,
        isWalkable: true,
        isFloor: true,
        registerArenaBox: true,
        district: 'canal',
        geoOverride: this.createScaledBoxGeo(w, 0.3, d, 36),
        castShadow: false,
      });

      // Continuous animated Venetian Canal Water Plane (y = -0.22m, world-XZ shader waves)
      const waterGeo = this.trackGeo(new THREE.PlaneGeometry(w, d, 2, 2));
      waterGeo.rotateX(-Math.PI * 0.5);
      const waterMesh = new THREE.Mesh(waterGeo, canalWaterMat);
      waterMesh.position.set(cx, -0.22, cz);
      waterMesh.receiveShadow = false;
      this.rootGroup.add(waterMesh);
    }

    // Two clearly marked bubbly geyser launch pads in the Venice canal (north & south reaches)
    const canalGeyserPads: ReadonlyArray<{ id: string; x: number; z: number }> = [
      { id: 'venice_canal_geyser_n', x: 0.0, z: -34.0 },
      { id: 'venice_canal_geyser_s', x: 0.0, z: 34.0 },
    ];
    for (const pad of canalGeyserPads) {
      const stoneRing = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(1.45, 0.14, 8, 20)),
        mat.istrian
      );
      stoneRing.rotation.x = Math.PI * 0.5;
      stoneRing.position.set(pad.x, -0.46, pad.z);

      const foamRing = new THREE.Mesh(
        this.trackGeo(new THREE.RingGeometry(0.65, 1.38, 22)),
        mat.nyWhiteLight
      );
      foamRing.rotation.x = -Math.PI * 0.5;
      foamRing.position.set(pad.x, -0.17, pad.z);

      const coreGlow = new THREE.Mesh(
        this.trackGeo(new THREE.CircleGeometry(0.68, 18)),
        mat.coolerIce
      );
      coreGlow.rotation.x = -Math.PI * 0.5;
      coreGlow.position.set(pad.x, -0.165, pad.z);
      this.rootGroup.add(stoneRing, foamRing, coreGlow);

      for (let k = 0; k < 7; k++) {
        const ang = (k / 7) * Math.PI * 2;
        const rad = 0.25 + (k % 3) * 0.34;
        const rx = pad.x + Math.cos(ang) * rad;
        const rz = pad.z + Math.sin(ang) * rad;
        const bubble = new THREE.Mesh(
          this.trackGeo(new THREE.SphereGeometry(0.16 + (k % 2) * 0.08, 7, 6)),
          mat.coolerIce
        );
        bubble.position.set(rx, -0.12 + k * 0.26, rz);
        this.rootGroup.add(bubble);
        this.updraftRibbons.push({ mesh: bubble, baseX: rx, baseY: -0.14, baseZ: rz });
      }
      for (let j = 0; j < 2; j++) {
        const jet = new THREE.Mesh(this.getBoxGeo(0.12, 0.9, 0.12), mat.windRibbon);
        const rx = pad.x + (j === 0 ? -0.32 : 0.32);
        const rz = pad.z + (j === 0 ? 0.24 : -0.24);
        jet.position.set(rx, 0.1, rz);
        this.rootGroup.add(jet);
        this.updraftRibbons.push({ mesh: jet, baseX: rx, baseY: -0.1, baseZ: rz });
      }

      this.colliderSet.hazardZones?.push({
        id: pad.id,
        kind: 'metro_updraft',
        bounds: new THREE.Box3(
          new THREE.Vector3(pad.x - 1.75, -1.2, pad.z - 1.75),
          new THREE.Vector3(pad.x + 1.75, 1.35, pad.z + 1.75)
        ),
        updraftVelY: GameConfig.arena.canalUpdraftLiftY,
      });
    }

    // Solid canal-bed support under recessed waterStep alcoves so steps never overhang void
    const stepRects = this.mergeRects(bp, (c) => c === 'CANAL_STEP');
    for (let i = 0; i < stepRects.length; i++) {
      const r = stepRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      this.addBoxCollider(`venice_step_bed_${i}`, cx, -0.82, cz, w, 0.3, d, mat.canalBed, {
        isBankWall: false,
        isLowProp: false,
        isWalkable: true,
        isFloor: true,
        registerArenaBox: true,
        district: 'canal',
        castShadow: false,
      });
    }

    // 3. Crisp white Istrian stone canal coping curbs (0.04m flush visual strips, ZERO toe-snag)
    //    + weathered dark mossy stone embankment wall (y = -0.56..0.0) along sinuous banks
    const bankNeighbors: Array<[number, number]> = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    for (let gz = 0; gz < bp.gridSize; gz++) {
      for (let gx = 0; gx < bp.gridSize; gx++) {
        if (!isCanalColumn(gx, gz)) continue;
        const cx = this.tileCenterX(bp, gx);
        const cz = this.tileCenterZ(bp, gz);

        for (const [dx, dz] of bankNeighbors) {
          const nx = gx + dx;
          const nz = gz + dz;
          if (nx < 0 || nx >= bp.gridSize || nz < 0 || nz >= bp.gridSize) continue;
          if (isCanalColumn(nx, nz) || isWaterStepTile(nx, nz)) continue;

          if (dx !== 0) {
            const bankX = cx + dx * ts * 0.5;
            const curb = new THREE.Mesh(this.getBoxGeo(0.34, 0.04, ts + 0.08), mat.istrian);
            curb.position.set(bankX + dx * 0.14, 0.0, cz);
            curb.receiveShadow = true;

            const emb = new THREE.Mesh(this.getBoxGeo(0.14, 0.56, ts + 0.08), mat.canalEmbankment);
            emb.position.set(bankX - dx * 0.04, -0.28, cz);
            emb.receiveShadow = true;
            this.rootGroup.add(curb, emb);
          } else {
            const bankZ = cz + dz * ts * 0.5;
            const curb = new THREE.Mesh(this.getBoxGeo(ts + 0.08, 0.04, 0.34), mat.istrian);
            curb.position.set(cx, 0.0, bankZ + dz * 0.14);
            curb.receiveShadow = true;

            const emb = new THREE.Mesh(this.getBoxGeo(ts + 0.08, 0.56, 0.14), mat.canalEmbankment);
            emb.position.set(cx, -0.28, bankZ - dz * 0.04);
            emb.receiveShadow = true;
            this.rootGroup.add(curb, emb);
          }
        }
      }
    }
  }

  private buildFloorsAndHazards(bp: WorldGridBlueprint, mat: WorldMaterials): void {
    const ts = bp.tileSize;
    const origin = this.gridOrigin(bp);

    // 1. Merge solid land floor slabs (y = -0.8 .. 0.0) so canal quay edges are clean
    const isVenice = bp.id === 'venice' || bp.id === 'venice_duel';
    const isParis = bp.id === 'paris' || bp.id === 'paris_duel';
    const isNewYork = bp.id === 'newyork' || bp.id === 'newyork_duel';
    const slabDepth = isVenice ? 0.8 : 1.2;
    const landRects = this.mergeRects(bp, (code) => LAND_FLOOR_TILES.has(code));
    for (let i = 0; i < landRects.length; i++) {
      const r = landRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      const sampleCode = this.getTile(bp, r.gx0, r.gz0);
      const nyQuadIdx = (cx >= 0 ? 1 : 0) + (cz >= 0 ? 2 : 0);
      const nyDeckPalette = [
        mat.nyRoofDeckWarm,
        mat.rooftopDeck,
        mat.nyRoofDeckGravel,
        mat.nyRoofDeckWarm,
      ];
      const floorMat =
        isNewYork
          ? nyDeckPalette[nyQuadIdx]
          : isParis
            ? mat.parisFloor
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

      // In New York, extrude 4 distinct realistic Midtown skyscraper shafts (beige limestone,
      // brownstone brick, buff sandstone, concrete-taupe) + street-facing ricochet billboards!
      if (isNewYork) {
        const nyShaftMats = [
          mat.nyLimestoneBeige,
          mat.nyBrownstoneBrick,
          mat.nySandstoneBuff,
          mat.nyConcreteTaupe,
        ];
        const nyParapetMats = [
          mat.nyParapetLimestone,
          mat.nyParapetTerracotta,
          mat.nyParapetSandstone,
          mat.nyParapetConcrete,
        ];
        const shaftMat = nyShaftMats[nyQuadIdx];
        const parapetMat = nyParapetMats[nyQuadIdx];
        const shaftH = 26.0;
        const shaftBody = new THREE.Mesh(
          this.createScaledBoxGeo(Math.max(1, w - 0.12), shaftH, Math.max(1, d - 0.12), 28),
          shaftMat
        );
        shaftBody.position.set(cx, -slabDepth - shaftH * 0.5, cz);
        this.rootGroup.add(shaftBody);

        // Warm stone string-course cornice bands down the shaft so each tower reads as multi-story
        for (const bandY of [-4.5, -10.5, -16.5]) {
          const band = new THREE.Mesh(
            this.getBoxGeo(w + 0.18, 0.42, d + 0.18),
            parapetMat
          );
          band.position.set(cx, bandY, cz);
          this.rootGroup.add(band);
        }

        // Low flush stone parapet coping around rooftop edges
        const curbN = new THREE.Mesh(this.getBoxGeo(w, 0.16, 0.34), parapetMat);
        curbN.position.set(cx, 0.08, cz - d * 0.5 + 0.17);
        const curbS = new THREE.Mesh(this.getBoxGeo(w, 0.16, 0.34), parapetMat);
        curbS.position.set(cx, 0.08, cz + d * 0.5 - 0.17);
        const curbW = new THREE.Mesh(this.getBoxGeo(0.34, 0.16, d), parapetMat);
        curbW.position.set(cx - w * 0.5 + 0.17, 0.08, cz);
        const curbE = new THREE.Mesh(this.getBoxGeo(0.34, 0.16, d), parapetMat);
        curbE.position.set(cx + w * 0.5 - 0.17, 0.08, cz);
        this.rootGroup.add(curbN, curbS, curbW, curbE);

        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const cornerStone = new THREE.Mesh(this.getBoxGeo(0.58, 0.26, 0.58), parapetMat);
            cornerStone.position.set(cx + sx * (w * 0.5 - 0.29), 0.13, cz + sz * (d * 0.5 - 0.29));
            this.rootGroup.add(cornerStone);
          }
        }

        // Street-facing Ricochet Billboards along the outer-flank inner street-canyon edge (full NY only; clear of Skybridges, vents & catwalk signs)
        if (bp.id === 'newyork' && w >= 12 && d >= 12) {
          const signMat = nyQuadIdx % 2 === 0 ? mat.signCorked : mat.signTrattoria;
          const bbW = 5.4;
          const bbH = 3.2;
          const bbBaseY = 1.65;
          // Place near the outer wing of the inner Z edge facing the East-West street canyon (z = 0)
          const innerZSign = cz < 0 ? 1 : -1;
          const bbZ = cz + innerZSign * (d * 0.5 - 0.45);
          const bbX = cx + (cx < 0 ? -w * 0.36 : w * 0.36);

          // Steel support legs
          for (const legOff of [-bbW * 0.38, bbW * 0.38]) {
            const leg = new THREE.Mesh(this.getBoxGeo(0.22, bbBaseY + bbH * 0.6, 0.22), mat.steelGirder);
            leg.position.set(bbX + legOff, (bbBaseY + bbH * 0.6) * 0.5, bbZ);
            this.rootGroup.add(leg);
          }

          // Ricochet-capable billboard backing panel (faces street canyon cleanly!)
          this.addBoxCollider(
            `ny_canyon_billboard_z_${i}`,
            bbX,
            bbBaseY,
            bbZ,
            bbW,
            bbH,
            0.36,
            parapetMat,
            {
              isBankWall: true,
              isLowProp: false,
              isWalkable: false,
              district: 'rooftops',
            }
          );

          // Street-facing graphic poster mounted on the canyon-facing side ONLY
          const posterZ = bbZ + innerZSign * 0.2;
          const poster = new THREE.Mesh(this.getBoxGeo(bbW - 0.4, bbH - 0.4, 0.06), signMat);
          poster.position.set(bbX, bbBaseY + bbH * 0.5, posterZ);
          this.rootGroup.add(poster);

          // Second billboard on the outer wing of the inner X edge facing the North-South street canyon (x = 0) on NW & SE roofs
          if (nyQuadIdx === 0 || nyQuadIdx === 3) {
            const innerXSign = cx < 0 ? 1 : -1;
            const bb2X = cx + innerXSign * (w * 0.5 - 0.45);
            const bb2Z = cz + (cz < 0 ? -d * 0.36 : d * 0.36);
            for (const legOff of [-bbW * 0.38, bbW * 0.38]) {
              const leg = new THREE.Mesh(this.getBoxGeo(0.22, bbBaseY + bbH * 0.6, 0.22), mat.steelGirder);
              leg.position.set(bb2X, (bbBaseY + bbH * 0.6) * 0.5, bb2Z + legOff);
              this.rootGroup.add(leg);
            }
            this.addBoxCollider(
              `ny_canyon_billboard_x_${i}`,
              bb2X,
              bbBaseY,
              bb2Z,
              0.36,
              bbH,
              bbW,
              parapetMat,
              {
                isBankWall: true,
                isLowProp: false,
                isWalkable: false,
                district: 'rooftops',
              }
            );
            const poster2 = new THREE.Mesh(this.getBoxGeo(0.06, bbH - 0.4, bbW - 0.4), signMat);
            poster2.position.set(bb2X + innerXSign * 0.2, bbBaseY + bbH * 0.5, bb2Z);
            this.rootGroup.add(poster2);
          }
        }
      }
    }

    // Visual overlays for special floor types (BISTRO_TERRACE, MARBLE_PLAZA, ALTAR_DAIS)
    const bistroRects = this.mergeRects(bp, (c) => c === 'BISTRO_TERRACE');
    const bistroMat = isParis ? mat.parisPlazaFloor : mat.bistroFloor;
    for (let i = 0; i < bistroRects.length; i++) {
      const r = bistroRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      this.addBoxCollider(`bistro_terrace_${i}`, cx, 0, cz, w, 0.08, d, bistroMat, {
        isBankWall: false,
        isLowProp: true,
        isWalkable: true,
        district: 'market',
        geoOverride: this.createScaledBoxGeo(w, 0.08, d, 32),
        castShadow: false,
      });
    }

    const marbleRects = this.mergeRects(bp, (c) => c === 'MARBLE_PLAZA');
    const plazaFloorMat = isParis ? mat.parisPlazaFloor : mat.marbleFloor;
    for (let i = 0; i < marbleRects.length; i++) {
      const r = marbleRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      const overlay = new THREE.Mesh(this.createScaledBoxGeo(w, 0.02, d, 36), plazaFloorMat);
      overlay.position.set(cx, 0.01, cz);
      overlay.receiveShadow = true;
      this.rootGroup.add(overlay);
    }

    const daisRects = this.mergeRects(bp, (c) => c === 'ALTAR_DAIS');
    const daisBaseMat =
      isNewYork
        ? mat.nyDecoParapet
        : isParis
          ? mat.parisLimestoneTrim
          : mat.istrian;
    const daisTopMat = isNewYork ? mat.rooftopDeck : isParis ? mat.parisPlazaFloor : mat.marbleFloor;
    for (let i = 0; i < daisRects.length; i++) {
      const r = daisRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      this.addBoxCollider(`altar_dais_low_${i}`, cx, 0, cz, w, 0.18, d, daisBaseMat, {
        isBankWall: false,
        isLowProp: true,
        isWalkable: true,
        district: 'plaza',
      });
      this.addBoxCollider(`altar_dais_top_${i}`, cx, 0.18, cz, Math.max(1, w - 0.8), 0.18, Math.max(1, d - 0.8), daisTopMat, {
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

    // Smooth Istrian stone wading ramps (CANAL_STEP) descending cleanly from bank (0.0m) into shallow canal (-0.38m)
    for (let gz = 0; gz < bp.gridSize; gz++) {
      for (let gx = 0; gx < bp.gridSize; gx++) {
        if (this.getTile(bp, gx, gz) !== 'CANAL_STEP') continue;
        const cx = this.tileCenterX(bp, gx);
        const cz = this.tileCenterZ(bp, gz);
        const canalEast = CANAL_OPEN_WATER_TILES.has(this.getTile(bp, gx + 1, gz));
        const canalWest = CANAL_OPEN_WATER_TILES.has(this.getTile(bp, gx - 1, gz));
        const climbDir: 1 | -1 = canalEast ? -1 : canalWest ? 1 : -1;
        const rampH = 0.38;
        const rampGeo = this.createRampWedgeGeo(ts, rampH, ts, 'x', climbDir);

        this.addBoxCollider(`canal_step_ramp_${gx}_${gz}`, cx, -rampH, cz, ts, rampH, ts, mat.istrian, {
          isBankWall: false,
          isLowProp: true,
          isWalkable: true,
          district: 'canal',
          geoOverride: rampGeo,
          castShadow: false,
          rampMeta: {
            axis: 'x',
            shape: 'linear',
            dir: climbDir,
            minY: -rampH,
            maxY: 0.0,
          },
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

    // 3. Metro updraft pits (Paris) & Directional Rooftop Steam Vents (New York)
    const metroRects = this.mergeRects(bp, (c) => c === 'METRO_PIT');
    for (let i = 0; i < metroRects.length; i++) {
      const r = metroRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      this.addBoxCollider(`metro_pit_floor_${i}`, cx, -1.2, cz, w, 0.3, d, mat.iron, {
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

    // 3b. New York STEAM_VENT pads (riveted gunmetal-and-chrome steampunk turbine vents + pressure gauges + dense white steam plumes)
    for (let gz = 0; gz < bp.gridSize; gz++) {
      for (let gx = 0; gx < bp.gridSize; gx++) {
        if (this.getTile(bp, gx, gz) !== 'STEAM_VENT') continue;
        const cx = this.tileCenterX(bp, gx);
        const cz = this.tileCenterZ(bp, gz);

        // Flush riveted gunmetal-and-chrome turbine grate (zero toe-snag) + stepped chrome collar
        const plate = new THREE.Mesh(this.getBoxGeo(ts * 0.72, 0.08, ts * 0.72), mat.nySteamGrate);
        plate.position.set(cx, 0.04, cz);
        const rim = new THREE.Mesh(this.getBoxGeo(ts * 0.8, 0.05, ts * 0.8), mat.nyChrome);
        rim.position.set(cx, 0.025, cz);
        const glowRing = new THREE.Mesh(
          this.trackGeo(new THREE.RingGeometry(ts * 0.25, ts * 0.29, 20)),
          mat.nyWhiteLight
        );
        glowRing.rotation.x = -Math.PI / 2;
        glowRing.position.set(cx, 0.085, cz);

        // Twin riveted steampunk exhaust pipes + chrome pressure gauges at opposite corners
        const pipeGeo = this.trackGeo(new THREE.CylinderGeometry(0.16, 0.2, 0.92, 10));
        const collarGeo = this.trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 10));
        const gaugeCaseGeo = this.trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 12));
        const gaugeFaceGeo = this.trackGeo(new THREE.CircleGeometry(0.14, 12));

        for (const [ox, oz] of [
          [-ts * 0.36, -ts * 0.36],
          [ts * 0.36, ts * 0.36],
        ] as const) {
          const px = cx + ox;
          const pz = cz + oz;
          const stack = new THREE.Mesh(pipeGeo, mat.steelGirder);
          stack.position.set(px, 0.46, pz);
          const collarLow = new THREE.Mesh(collarGeo, mat.nyChrome);
          collarLow.position.set(px, 0.18, pz);
          const collarHigh = new THREE.Mesh(collarGeo, mat.nyChrome);
          collarHigh.position.set(px, 0.76, pz);
          const cap = new THREE.Mesh(collarGeo, mat.nyChrome);
          cap.position.set(px, 0.94, pz);

          // Side-mounted steampunk pressure gauge facing inward
          const gaugeCase = new THREE.Mesh(gaugeCaseGeo, mat.nyChrome);
          gaugeCase.rotation.x = Math.PI / 2;
          gaugeCase.position.set(px, 0.62, pz + (oz < 0 ? 0.2 : -0.2));
          const gaugeFace = new THREE.Mesh(gaugeFaceGeo, mat.nyWhiteLight);
          gaugeFace.position.set(px, 0.62, pz + (oz < 0 ? 0.245 : -0.245));
          if (oz > 0) {
            gaugeFace.rotation.y = Math.PI;
          }
          this.rootGroup.add(stack, collarLow, collarHigh, cap, gaugeCase, gaugeFace);
        }
        this.rootGroup.add(rim, plate, glowRing);

        // Compute horizontal cross-canyon launch direction toward the inner ABYSS_DROP gap / opposite roof
        let dirSumX = 0;
        let dirSumZ = 0;
        for (const [dx, dz] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ] as const) {
          if (this.getTile(bp, gx + dx, gz + dz) === 'ABYSS_DROP' && dx * -cx + dz * -cz > 0) {
            dirSumX += dx;
            dirSumZ += dz;
          }
        }
        if (dirSumX === 0 && dirSumZ === 0) {
          dirSumX = -cx;
          dirSumZ = -cz;
        }
        const dirLen = Math.hypot(dirSumX, dirSumZ);
        const launchDirX = dirLen > 1e-4 ? dirSumX / dirLen : 0;
        const launchDirZ = dirLen > 1e-4 ? dirSumZ / dirLen : 0;

        const steamHz: HazardZone = Object.assign(
          {
            id: `hazard_steam_${gx}_${gz}`,
            kind: 'metro_updraft' as const,
            bounds: new THREE.Box3(
              new THREE.Vector3(cx - ts * 0.52, -1.0, cz - ts * 0.52),
              new THREE.Vector3(cx + ts * 0.52, 4.6, cz + ts * 0.52)
            ),
            updraftVelY: 17.5,
            pushForce: 13.0,
          },
          { launchDirX, launchDirZ }
        );
        STEAM_LAUNCH_DIR_MAP.set(steamHz, { x: launchDirX, z: launchDirZ });
        this.colliderSet.hazardZones?.push(steamHz);

        // Dense, luminous pure-white steam plumes + vertical/angled steam ribbons
        for (let k = 0; k < 8; k++) {
          const puff = new THREE.Mesh(
            this.trackGeo(new THREE.SphereGeometry(0.32 + (k % 3) * 0.14, 8, 6)),
            mat.steamPlume
          );
          const ang = (k / 8) * Math.PI * 2;
          const rad = 0.25 + (k % 2) * 0.28;
          const rx = cx + Math.cos(ang) * rad + launchDirX * k * 0.08;
          const rz = cz + Math.sin(ang) * rad + launchDirZ * k * 0.08;
          puff.position.set(rx, 0.25 + k * 0.44, rz);
          this.rootGroup.add(puff);
          this.updraftRibbons.push({ mesh: puff, baseX: rx, baseY: 0.22, baseZ: rz });
        }
        for (let s = 0; s < 3; s++) {
          const jet = new THREE.Mesh(this.getBoxGeo(0.1, 0.95, 0.1), mat.nyWhiteLight);
          const rx = cx + (s - 1) * 0.42 + launchDirX * 0.24;
          const rz = cz + (s === 1 ? 0.35 : -0.3) + launchDirZ * 0.24;
          jet.position.set(rx, 0.4, rz);
          this.rootGroup.add(jet);
          this.updraftRibbons.push({ mesh: jet, baseX: rx, baseY: 0.18, baseZ: rz });
        }
      }
    }

    // 3c. New York HELIPAD monochrome Art Deco landing deck overlay
    const helipadRects = this.mergeRects(bp, (c) => c === 'HELIPAD');
    for (let i = 0; i < helipadRects.length; i++) {
      const r = helipadRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      const pad = new THREE.Mesh(this.getBoxGeo(w - 0.4, 0.04, d - 0.4), mat.rooftopDeck);
      pad.position.set(cx, 0.02, cz);
      pad.receiveShadow = true;
      const ringRadius = Math.min(w, d) * 0.38;
      const chromeOuter = new THREE.Mesh(
        this.trackGeo(new THREE.RingGeometry(ringRadius, ringRadius + 0.22, 28)),
        mat.nyChrome
      );
      chromeOuter.rotation.x = -Math.PI / 2;
      chromeOuter.position.set(cx, 0.044, cz);
      const ring = new THREE.Mesh(
        this.trackGeo(new THREE.RingGeometry(ringRadius - 0.32, ringRadius, 28)),
        mat.nyWhiteLight
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(cx, 0.046, cz);
      const hBarL = new THREE.Mesh(this.getBoxGeo(0.55, 0.03, ringRadius * 1.15), mat.nyWhiteLight);
      hBarL.position.set(cx - ringRadius * 0.34, 0.046, cz);
      const hBarR = new THREE.Mesh(this.getBoxGeo(0.55, 0.03, ringRadius * 1.15), mat.nyWhiteLight);
      hBarR.position.set(cx + ringRadius * 0.34, 0.046, cz);
      const hCross = new THREE.Mesh(this.getBoxGeo(ringRadius * 0.68, 0.03, 0.55), mat.nyWhiteLight);
      hCross.position.set(cx, 0.046, cz);
      this.rootGroup.add(pad, chromeOuter, ring, hBarL, hBarR, hCross);

      const cornerOffX = (w - 0.8) * 0.5;
      const cornerOffZ = (d - 0.8) * 0.5;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const strobe = new THREE.Mesh(
            this.trackGeo(new THREE.SphereGeometry(0.13, 8, 6)),
            mat.nyWhiteLight
          );
          strobe.position.set(cx + sx * cornerOffX, 0.09, cz + sz * cornerOffZ);
          this.rootGroup.add(strobe);
        }
      }
    }

    // 4. Rooftop abyss drops (New York street canyons)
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
      if (isNewYork) {
        // Layered warm street-canyon ground fog so Manhattan towers feel dizzyingly tall
        for (const fogY of [-7.5, -13.5, -19.5]) {
          const fogGeo = this.trackGeo(new THREE.PlaneGeometry(w + 1.2, d + 1.2));
          fogGeo.rotateX(-Math.PI / 2);
          const fogLayer = new THREE.Mesh(fogGeo, mat.nyCanyonFog);
          fogLayer.position.set(cx, fogY, cz);
          this.rootGroup.add(fogLayer);
        }

        // Rising translucent canyon updraft ribbons along the street gap
        const span = Math.max(w, d);
        const ribbonCount = Math.max(2, Math.min(8, Math.floor(span / 8)));
        const alongX = w >= d;
        for (let k = 0; k < ribbonCount; k++) {
          const frac = (k + 0.5) / ribbonCount - 0.5;
          const rx = cx + (alongX ? frac * (w * 0.85) : ((k % 2) * 2 - 1) * (w * 0.2));
          const rz = cz + (alongX ? ((k % 2) * 2 - 1) * (d * 0.2) : frac * (d * 0.85));
          const ribbonGeo = this.trackGeo(new THREE.PlaneGeometry(0.45, 7.5));
          const ribbon = new THREE.Mesh(ribbonGeo, mat.windRibbon);
          ribbon.position.set(rx, -4.0 + (k % 3) * 1.4, rz);
          ribbon.rotation.y = alongX ? 0 : Math.PI * 0.5;
          this.rootGroup.add(ribbon);
          this.updraftRibbons.push({
            mesh: ribbon,
            baseX: rx,
            baseY: -4.5 + (k % 3) * 1.1,
            baseZ: rz,
          });
        }
      } else {
        const mistGeo = this.trackGeo(new THREE.PlaneGeometry(w, d));
        mistGeo.rotateX(-Math.PI / 2);
        const mist = new THREE.Mesh(mistGeo, mat.abyssMist);
        mist.position.set(cx, -7.5, cz);
        this.rootGroup.add(mist);
      }
    }
  }

  private buildWallsAndElevated(bp: WorldGridBlueprint, mat: WorldMaterials): void {
    const ts = bp.tileSize;
    const origin = this.gridOrigin(bp);

    const wallColHeight = 10.6;

    // 1. Merged smooth butter-wall colliders for CALLE_WALL & MANSARD_WALL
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
        isWalkable: false,
        district: this.inferDistrict(bp, r.gx0, r.gz0, 'CALLE_WALL'),
        castShadow: false,
        receiveShadow: false,
      });
    }

    // Visual palazzi / mansard facades per wall tile (all trims strictly at y >= 2.6m!)
    const wallPalettes = [mat.plasterGold, mat.plasterTerracotta, mat.plasterOchre, mat.plasterCream];
    const parisPalettes = [
      mat.haussmann,
      mat.haussmannSand,
      mat.haussmannOchre,
      mat.haussmannRose,
      mat.haussmannSage,
    ];
    const nyWallPalettes = [
      mat.nyLimestoneBeige,
      mat.nyBrownstoneBrick,
      mat.nySandstoneBuff,
      mat.nyConcreteTaupe,
    ];
    const mansardRoofGeo = this.trackGeo(new THREE.CylinderGeometry(ts * 0.44, ts * 0.72, 1.55, 4));
    for (let gz = 0; gz < bp.gridSize; gz++) {
      for (let gx = 0; gx < bp.gridSize; gx++) {
        const code = this.getTile(bp, gx, gz);
        if (!WALL_TILES.has(code)) continue;
        const cx = this.tileCenterX(bp, gx);
        const cz = this.tileCenterZ(bp, gz);
        const hash = (gx * 73856093) ^ (gz * 19349663);
        const isNewYork = bp.id === 'newyork' || bp.id === 'newyork_duel';
        const height = isNewYork
          ? 4.6 + (Math.abs(hash) % 2) * 1.1
          : 7.2 + (Math.abs(Math.floor(gx / 2) * 5 + Math.floor(gz / 2) * 7) % 3) * 1.05;
        const isMansard = code === 'MANSARD_WALL';
        const parisIdx = Math.abs(Math.floor(gx / 2) * 7 + Math.floor(gz / 2) * 11) % parisPalettes.length;
        const nyQuadWallIdx = (cx >= 0 ? 1 : 0) + (cz >= 0 ? 2 : 0);
        const facadeMat = isNewYork
          ? nyWallPalettes[nyQuadWallIdx]
          : isMansard
            ? parisPalettes[parisIdx]
            : wallPalettes[Math.abs(hash) % wallPalettes.length];

        const body = new THREE.Mesh(this.getBoxGeo(ts, height, ts), facadeMat);
        body.position.set(cx, height * 0.5, cz);
        body.castShadow = true;
        body.receiveShadow = true;
        this.rootGroup.add(body);

        if (isMansard) {
          // Warm Lutetian limestone cornice + sloped 4-sided pitched blue-slate Parisian mansard roof
          const cornice = new THREE.Mesh(
            this.getBoxGeo(ts + 0.3, 0.3, ts + 0.3),
            mat.parisLimestoneTrim
          );
          cornice.position.set(cx, height + 0.15, cz);
          const mansardSlope = new THREE.Mesh(mansardRoofGeo, mat.zincMansard);
          mansardSlope.rotation.y = Math.PI * 0.25;
          mansardSlope.position.set(cx, height + 1.07, cz);
          mansardSlope.castShadow = true;
          mansardSlope.receiveShadow = true;
          this.rootGroup.add(cornice, mansardSlope);
        } else {
          const roofMat = isNewYork ? mat.nyDecoParapet : mat.roofTile;
          const roofH = 0.45;
          const roof = new THREE.Mesh(this.getBoxGeo(ts + 0.22, roofH, ts + 0.22), roofMat);
          roof.position.set(cx, height + roofH * 0.5, cz);
          roof.castShadow = true;
          roof.receiveShadow = true;
          this.rootGroup.add(roof);
        }

        const roofH = isNewYork ? 0.45 : isMansard ? 1.4 : 0.45;

        if (isNewYork) {
          // Art Deco brushed-chrome penthouse bulkhead ribs, stepped crown & pure-white spire beacon
          for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
              const rib = new THREE.Mesh(this.getBoxGeo(0.2, height, 0.2), mat.nyChrome);
              rib.position.set(cx + sx * (ts * 0.5 - 0.04), height * 0.5, cz + sz * (ts * 0.5 - 0.04));
              this.rootGroup.add(rib);
            }
          }
          const louver = new THREE.Mesh(this.getBoxGeo(ts * 0.65, 0.9, ts + 0.14), mat.nyChrome);
          louver.position.set(cx, height * 0.68, cz);
          const cap = new THREE.Mesh(this.getBoxGeo(ts * 0.56, 0.42, ts * 0.56), mat.steelGirder);
          cap.position.set(cx, height + roofH + 0.21, cz);
          const beacon = new THREE.Mesh(
            this.trackGeo(new THREE.SphereGeometry(0.24, 10, 8)),
            mat.nyWhiteLight
          );
          beacon.position.set(cx, height + roofH + 0.58, cz);
          this.rootGroup.add(louver, cap, beacon);
          continue;
        }

        // Upper-floor shutters & flower boxes (Venice) or wrought-iron balcony rails (Paris), strictly y >= 2.55m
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
          if (isMansard) {
            const topCornice = new THREE.Mesh(this.getBoxGeo(ts + 0.08, 0.18, 0.18), mat.istrian);
            topCornice.position.set(0, height - 0.1, 0);
            const railTop = new THREE.Mesh(this.getBoxGeo(ts * 0.88, 0.06, 0.12), mat.iron);
            railTop.position.set(0, 3.12, 0.06);
            const railBot = new THREE.Mesh(this.getBoxGeo(ts * 0.88, 0.05, 0.12), mat.iron);
            railBot.position.set(0, 2.66, 0.06);
            decorGroup.add(cornice, topCornice, railTop, railBot);
            this.rootGroup.add(decorGroup);
            continue;
          }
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

    // 1b. Solid stone CORNER_PILLAR at marked intersections for Charged Railgun ricochets
    const isParisWorld = bp.id === 'paris' || bp.id === 'paris_duel';
    for (let gz = 0; gz < bp.gridSize; gz++) {
      for (let gx = 0; gx < bp.gridSize; gx++) {
        if (this.getTile(bp, gx, gz) !== 'CORNER_PILLAR') continue;
        const cx = this.tileCenterX(bp, gx);
        const cz = this.tileCenterZ(bp, gz);
        this.addBoxCollider(
          `corner_pillar_${gx}_${gz}`,
          cx,
          0,
          cz,
          1.5,
          wallColHeight,
          1.5,
          isParisWorld ? mat.parisLimestoneTrim : mat.istrian,
          {
            isBankWall: true,
            isLowProp: false,
            isWalkable: false,
            district: this.inferDistrict(bp, gx, gz, 'CORNER_PILLAR'),
          }
        );
        const cap = new THREE.Mesh(
          this.getBoxGeo(1.82, 0.28, 1.82),
          isParisWorld ? mat.iron : mat.plasterCream
        );
        cap.position.set(cx, wallColHeight + 0.14, cz);
        this.rootGroup.add(cap);
        if (isParisWorld) {
          const plinth = new THREE.Mesh(this.getBoxGeo(1.76, 0.42, 1.76), mat.istrian);
          plinth.position.set(cx, 0.21, cz);
          const collar = new THREE.Mesh(this.getBoxGeo(1.66, 0.16, 1.66), mat.iron);
          collar.position.set(cx, 3.1, cz);
          this.rootGroup.add(plinth, collar);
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

    // 2b. Smooth sloped Istrian stone ramps (STAIR_N / STAIR_S / STAIR_E / STAIR_W) rising 0 -> 2.8m
    for (let gz = 0; gz < bp.gridSize; gz++) {
      for (let gx = 0; gx < bp.gridSize; gx++) {
        const code = this.getTile(bp, gx, gz);
        if (!STAIR_TILES.has(code)) continue;
        const cx = this.tileCenterX(bp, gx);
        const cz = this.tileCenterZ(bp, gz);
        const targetH = 2.8;
        const alongZ = code === 'STAIR_N' || code === 'STAIR_S';
        const climbDir: 1 | -1 = code === 'STAIR_S' || code === 'STAIR_E' ? 1 : -1;
        const axis: 'x' | 'z' = alongZ ? 'z' : 'x';
        const rw = alongZ ? ts - 0.16 : ts;
        const rd = alongZ ? ts : ts - 0.16;
        const wedgeGeo = this.createRampWedgeGeo(rw, targetH, rd, axis, climbDir);

        this.addBoxCollider(
          `stair_ramp_${gx}_${gz}`,
          cx,
          0,
          cz,
          rw,
          targetH,
          rd,
          isParisWorld ? mat.parisStep : mat.istrian,
          {
          isBankWall: true,
          isLowProp: false,
          isWalkable: true,
          district: 'rooftops',
          geoOverride: wedgeGeo,
          castShadow: false,
          rampMeta: {
            axis,
            shape: 'linear',
            dir: climbDir,
            minY: 0.0,
            maxY: targetH,
          },
        });
      }
    }

    // 2c. Grounded Montmartre Stone Terraces (Paris) - clean carved Lutetian limestone, ZERO window textures
    const montmartreRects = this.mergeRects(bp, (c) => c === 'MONTMARTRE_TERRACE');
    for (let i = 0; i < montmartreRects.length; i++) {
      const r = montmartreRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      const deckH = 2.8;

      this.addBoxCollider(`montmartre_terrace_${i}`, cx, 0, cz, w, deckH, d, mat.parisLimestoneTrim, {
        isBankWall: true,
        isLowProp: false,
        isWalkable: true,
        district: 'rooftops',
        geoOverride: this.createScaledBoxGeo(w, deckH, d, 28),
      });

      const topInlay = new THREE.Mesh(
        this.createScaledBoxGeo(w - 0.16, 0.06, d - 0.16, 32),
        mat.parisPlazaFloor
      );
      topInlay.position.set(cx, deckH + 0.01, cz);
      topInlay.receiveShadow = true;
      const cornice = new THREE.Mesh(this.getBoxGeo(w + 0.16, 0.18, d + 0.16), mat.istrian);
      cornice.position.set(cx, deckH - 0.11, cz);
      this.rootGroup.add(topInlay, cornice);
    }

    // 2d. Angled Carved Limestone Arcade Walls (Paris) & Angled Rooftop Billboard Baffles (New York)
    for (let gz = 0; gz < bp.gridSize; gz++) {
      for (let gx = 0; gx < bp.gridSize; gx++) {
        if (this.getTile(bp, gx, gz) !== 'ARCADE_WALL') continue;
        const cx = this.tileCenterX(bp, gx);
        const cz = this.tileCenterZ(bp, gz);
        // Orient 45 degrees toward arena center so bank shots ricochet cleanly into lanes
        const yaw = ((gx < bp.gridSize / 2) === (gz < bp.gridSize / 2)) ? Math.PI * 0.25 : -Math.PI * 0.25;
        const isNyArcade = bp.id === 'newyork' || bp.id === 'newyork_duel';
        const wallH = isNyArcade ? 4.8 : 4.2;
        const wallW = 3.8;
        const wallD = 0.68;

        const wallMesh = new THREE.Mesh(
          this.getBoxGeo(wallW, wallH, wallD),
          isNyArcade ? mat.nyDecoFacade : isParisWorld ? mat.parisLimestoneTrim : mat.istrian
        );
        wallMesh.position.set(cx, wallH * 0.5, cz);
        wallMesh.rotation.y = yaw;
        wallMesh.castShadow = true;
        wallMesh.receiveShadow = true;
        this.rootGroup.add(wallMesh);
        this.registerCollider(wallMesh, {
          isFloor: false,
          isBankWall: true,
          isLowProp: false,
          isWalkable: false,
          registerArenaBox: false,
          district: 'plaza',
          colliderId: `arcade_wall_${gx}_${gz}`,
        });

        // Tight 5-segment diagonal AABB chain along the 45-degree wall so players never hit a 0.8m forcefield
        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);
        const segOffsets = [-1.35, -0.675, 0, 0.675, 1.35];
        for (let sIdx = 0; sIdx < segOffsets.length; sIdx++) {
          const t = segOffsets[sIdx];
          this.addBoxCollider(
            `arcade_wall_col_${gx}_${gz}_${sIdx}`,
            cx + t * cosY,
            0,
            cz - t * sinY,
            0.68,
            wallH,
            0.68,
            mat.proxy,
            {
              isBankWall: false,
              isLowProp: false,
              isWalkable: false,
              district: 'plaza',
              castShadow: false,
              receiveShadow: false,
            }
          );
        }

        // Architectural trim: dark wrought-iron coping cap in Paris, marble-chrome Art Deco crown + white light bar in New York
        const crown = new THREE.Mesh(
          this.getBoxGeo(wallW + 0.16, 0.26, wallD + 0.18),
          isNyArcade ? mat.nyDecoParapet : mat.iron
        );
        crown.position.set(cx, wallH + 0.13, cz);
        crown.rotation.y = yaw;
        this.rootGroup.add(crown);

        if (isNyArcade) {
          const lightBar = new THREE.Mesh(
            this.getBoxGeo(wallW - 0.1, 0.08, wallD + 0.24),
            mat.nyWhiteLight
          );
          lightBar.position.set(cx, wallH + 0.28, cz);
          lightBar.rotation.y = yaw;
          this.rootGroup.add(lightBar);
        }

        if (isParisWorld) {
          const plinth = new THREE.Mesh(
            this.getBoxGeo(wallW + 0.16, 0.34, wallD + 0.18),
            mat.istrian
          );
          plinth.position.set(cx, 0.17, cz);
          plinth.rotation.y = yaw;
          this.rootGroup.add(plinth);
        }
      }
    }

    // 2e. New York HVAC_UNIT & WATER_TOWER props
    for (let gz = 0; gz < bp.gridSize; gz++) {
      for (let gx = 0; gx < bp.gridSize; gx++) {
        const code = this.getTile(bp, gx, gz);
        const cx = this.tileCenterX(bp, gx);
        const cz = this.tileCenterZ(bp, gz);
        if (code === 'HVAC_UNIT') {
          this.addBoxCollider(`hvac_unit_${gx}_${gz}`, cx, 0, cz, 2.35, 0.95, 2.35, mat.steelGirder, {
            isBankWall: true,
            isLowProp: true,
            isWalkable: true,
            district: 'market',
          });
          const fanGrille = new THREE.Mesh(
            this.trackGeo(new THREE.CylinderGeometry(0.76, 0.76, 0.08, 14)),
            mat.nyChrome
          );
          fanGrille.position.set(cx, 0.98, cz);
          const duct = new THREE.Mesh(this.getBoxGeo(0.55, 0.44, 2.65), mat.nyChrome);
          duct.position.set(cx, 0.25, cz);
          const gauge = new THREE.Mesh(
            this.trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 10)),
            mat.nyWhiteLight
          );
          gauge.rotation.x = Math.PI / 2;
          gauge.position.set(cx, 0.66, cz + 1.2);
          this.rootGroup.add(fanGrille, duct, gauge);
        } else if (code === 'WATER_TOWER') {
          // Central steel riser core for clean movement & bank shots + riveted black-iron & chrome steampunk tank above
          this.addBoxCollider(`water_tower_core_${gx}_${gz}`, cx, 0, cz, 1.6, 5.8, 1.6, mat.steelGirder, {
            isBankWall: true,
            isLowProp: false,
            isWalkable: false,
            district: 'rooftops',
          });
          for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
              const footplate = new THREE.Mesh(this.getBoxGeo(0.38, 0.06, 0.38), mat.nyChrome);
              footplate.position.set(cx + sx * 1.15, 0.03, cz + sz * 1.15);
              const leg = new THREE.Mesh(this.getBoxGeo(0.22, 2.8, 0.22), mat.iron);
              leg.position.set(cx + sx * 1.15, 1.4, cz + sz * 1.15);
              this.rootGroup.add(footplate, leg);
            }
          }
          // Mid-height perimeter steel tie-beams bracing all 4 water tower legs
          for (const s of [-1, 1]) {
            const tieX = new THREE.Mesh(this.getBoxGeo(2.3, 0.12, 0.12), mat.steelGirder);
            tieX.position.set(cx, 1.4, cz + s * 1.15);
            const tieZ = new THREE.Mesh(this.getBoxGeo(0.12, 0.12, 2.3), mat.steelGirder);
            tieZ.position.set(cx + s * 1.15, 1.4, cz);
            this.rootGroup.add(tieX, tieZ);
          }
          const platform = new THREE.Mesh(this.getBoxGeo(3.0, 0.24, 3.0), mat.nyChrome);
          platform.position.set(cx, 2.85, cz);
          const barrel = new THREE.Mesh(
            this.trackGeo(new THREE.CylinderGeometry(1.38, 1.38, 2.85, 14)),
            mat.steelGirder
          );
          barrel.position.set(cx, 4.4, cz);
          barrel.castShadow = true;
          const bandLow = new THREE.Mesh(
            this.trackGeo(new THREE.CylinderGeometry(1.43, 1.43, 0.18, 14)),
            mat.nyChrome
          );
          bandLow.position.set(cx, 3.55, cz);
          const bandHigh = new THREE.Mesh(
            this.trackGeo(new THREE.CylinderGeometry(1.43, 1.43, 0.18, 14)),
            mat.nyChrome
          );
          bandHigh.position.set(cx, 5.25, cz);
          const roof = new THREE.Mesh(
            this.trackGeo(new THREE.ConeGeometry(1.58, 1.3, 14)),
            mat.nyChrome
          );
          roof.position.set(cx, 6.48, cz);
          const finial = new THREE.Mesh(
            this.trackGeo(new THREE.SphereGeometry(0.18, 8, 6)),
            mat.nyWhiteLight
          );
          finial.position.set(cx, 7.22, cz);
          this.rootGroup.add(platform, barrel, bandLow, bandHigh, roof, finial);
        }
      }
    }

    // 3. FLYING_BUTTRESS & BELL_TOWER (legacy Cathedral tiles)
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
      const connectsNS =
        LAND_FLOOR_TILES.has(this.getTile(bp, r.gx0, r.gz0 - 1)) ||
        LAND_FLOOR_TILES.has(this.getTile(bp, r.gx0, r.gz0 + 1));
      const alongX = r.gw !== r.gd ? r.gw > r.gd : !connectsNS;
      const spanTiles = alongX ? r.gw : r.gd;
      const spanLen = spanTiles * ts;
      const crossLen = (alongX ? r.gd : r.gw) * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;

      // Single continuous smooth arched ramp deck rising 0.0 -> 1.6m -> 0.0 (zero step jitter)
      const peakY = 1.6;
      const deckThick = 0.48;
      const archGeo = this.createArchRampDeckGeo(
        spanLen,
        crossLen,
        0,
        peakY,
        deckThick,
        alongX,
        1.2,
        14
      );
      this.addBoxCollider(
        `rialto_arch_ramp_${i}`,
        cx,
        0,
        cz,
        alongX ? spanLen : crossLen,
        peakY,
        alongX ? crossLen : spanLen,
        mat.istrian,
        {
          isBankWall: true,
          isLowProp: true,
          isWalkable: true,
          isBridge: true,
          district: 'canal',
          geoOverride: archGeo,
          castShadow: false,
          rampMeta: {
            axis: alongX ? 'x' : 'z',
            shape: 'arch',
            dir: 1,
            minY: 0,
            maxY: peakY,
            archPower: 1.2,
            deckThickness: deckThick,
          },
        }
      );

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
      // Central decorative keystone arch beam high overhead at y = 5.9m (sealed solid collider)
      this.addBoxCollider(
        `rialto_arch_ring_${i}`,
        cx,
        5.725,
        cz,
        alongX ? 1.4 : crossLen,
        0.35,
        alongX ? crossLen : 1.4,
        mat.istrian,
        {
          isBankWall: true,
          isLowProp: false,
          isWalkable: true,
          district: 'rooftops',
        }
      );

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

    // 2b. SKYBRIDGE: Riveted black-iron Art Deco truss bridges lined with pure white glowing tube/orb lights
    const skybridgeRects = this.mergeRects(bp, (c) => c === 'SKYBRIDGE');
    for (let i = 0; i < skybridgeRects.length; i++) {
      const r = skybridgeRects[i];
      const w = r.gw * ts;
      const d = r.gd * ts;
      const cx = origin + (r.gx0 + r.gw * 0.5) * ts;
      const cz = origin + (r.gz0 + r.gd * 0.5) * ts;
      const connectsNS =
        LAND_FLOOR_TILES.has(this.getTile(bp, r.gx0, r.gz0 - 1)) ||
        LAND_FLOOR_TILES.has(this.getTile(bp, r.gx0, r.gz0 + 1));
      const alongX = r.gw !== r.gd ? r.gw > r.gd : !connectsNS;

      this.addBoxCollider(`skybridge_deck_${i}`, cx, -0.4, cz, w, 0.4, d, mat.nySkybridgeDeck, {
        isBankWall: true,
        isLowProp: false,
        isWalkable: true,
        isBridge: true,
        isFloor: true,
        registerArenaBox: true,
        district: 'canal',
        geoOverride: this.createScaledBoxGeo(w, 0.4, d, 24),
      });

      // Low riveted black-iron edge rails + pure white Art Deco glowing tube & orb lights (zero snag)
      const railW = alongX ? w : 0.2;
      const railD = alongX ? 0.2 : d;
      const railOff = (alongX ? d : w) * 0.5 - 0.14;
      const railA = new THREE.Mesh(this.getBoxGeo(railW, 0.24, railD), mat.iron);
      railA.position.set(alongX ? cx : cx - railOff, 0.12, alongX ? cz - railOff : cz);
      const railB = new THREE.Mesh(this.getBoxGeo(railW, 0.24, railD), mat.iron);
      railB.position.set(alongX ? cx : cx + railOff, 0.12, alongX ? cz + railOff : cz);

      // Continuous pure-white Art Deco tube light strip along top of each railing
      const tubeW = alongX ? Math.max(0.5, w - 0.3) : 0.08;
      const tubeD = alongX ? 0.08 : Math.max(0.5, d - 0.3);
      const tubeA = new THREE.Mesh(this.getBoxGeo(tubeW, 0.07, tubeD), mat.nyWhiteLight);
      tubeA.position.set(alongX ? cx : cx - railOff, 0.26, alongX ? cz - railOff : cz);
      const tubeB = new THREE.Mesh(this.getBoxGeo(tubeW, 0.07, tubeD), mat.nyWhiteLight);
      tubeB.position.set(alongX ? cx : cx + railOff, 0.26, alongX ? cz + railOff : cz);

      const underTruss = new THREE.Mesh(
        this.getBoxGeo(
          alongX ? w + 0.16 : Math.max(1, w - 0.4),
          0.58,
          alongX ? Math.max(1, d - 0.4) : d + 0.16
        ),
        mat.iron
      );
      underTruss.position.set(cx, -0.68, cz);
      const chromeRib = new THREE.Mesh(
        this.getBoxGeo(alongX ? w + 0.12 : 0.16, 0.16, alongX ? 0.16 : d + 0.12),
        mat.nyChrome
      );
      chromeRib.position.set(cx, -0.96, cz);
      this.rootGroup.add(railA, railB, tubeA, tubeB, underTruss, chromeRib);

      // Brushed-chrome stanchion posts topped with pure white glowing Art Deco orb lamps
      const span = alongX ? w : d;
      const postCount = 3;
      const postGeo = this.getBoxGeo(0.18, 0.44, 0.18);
      const orbGeo = this.trackGeo(new THREE.SphereGeometry(0.13, 10, 8));
      for (let pIdx = 0; pIdx < postCount; pIdx++) {
        const t = pIdx / (postCount - 1) - 0.5;
        const alongCoord = t * (span - 0.8);
        for (const side of [-1, 1]) {
          const px = alongX ? cx + alongCoord : cx + side * railOff;
          const pz = alongX ? cz + side * railOff : cz + alongCoord;
          const post = new THREE.Mesh(postGeo, mat.nyChrome);
          post.position.set(px, 0.22, pz);
          const orb = new THREE.Mesh(orbGeo, mat.nyWhiteLight);
          orb.position.set(px, 0.52, pz);
          this.rootGroup.add(post, orb);
        }
      }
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
          const isCrepe = code === 'CREPE_CART';
          const isParis = bp.id === 'paris' || bp.id === 'paris_duel';
          const isNewYork = bp.id === 'newyork' || bp.id === 'newyork_duel';
          const awningMat = isNewYork
            ? mat.nyDecoAwning
            : isParis
              ? (gx + gz) % 2 === 0
                ? mat.parisAwningRed
                : mat.parisAwningGreen
              : isCrepe
                ? mat.awningTeal
                : (gx + gz) % 2 === 0
                  ? mat.awningRed
                  : mat.awningOlive;
          this.buildMarketAwning(`awning_${gx}_${gz}`, cx, cz, awningMat, mat, isCrepe, isParis, isNewYork);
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
    isCrepe: boolean,
    isParis: boolean,
    isNewYork = false
  ): void {
    // Open-frame market/cafe stall: clean low walkable counter + slender posts + bouncy striped canopy
    const counterMat = isNewYork
      ? mat.steelGirder
      : isParis
        ? mat.parisLimestoneTrim
        : isCrepe
          ? mat.istrian
          : mat.woodCrate;
    const postMat = isNewYork ? mat.nyChrome : isParis ? mat.iron : mat.woodCrate;
    const rimMat = isNewYork ? mat.nyChrome : isParis ? mat.iron : mat.brass;
    this.addBoxCollider(`${id}_counter`, cx, 0, cz, 1.85, 0.88, 2.1, counterMat, {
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
      const post = new THREE.Mesh(this.getBoxGeo(0.14, 2.35, 0.14), postMat);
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
    const brassRim = new THREE.Mesh(this.getBoxGeo(3.98, 0.08, 3.98), rimMat);
    brassRim.position.set(0, 0.04, 0);
    visual.add(canopy, brassRim);
    if (isNewYork) {
      const orbGeo = this.trackGeo(new THREE.SphereGeometry(0.11, 8, 6));
      for (const [ox, oz] of postOffsets) {
        const orb = new THREE.Mesh(orbGeo, mat.nyWhiteLight);
        orb.position.set(ox, 0.28, oz);
        visual.add(orb);
      }
    }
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
      const rx = Math.round(p.gx);
      const rz = Math.round(p.gz);
      const district = this.inferDistrict(bp, rx, rz, this.getTile(bp, rx, rz));

      if (p.kind === 'chandelier') {
        this.addMuranoChandelier(p, wx, wz, district, mat);
      } else if (p.kind === 'guild_sign') {
        this.addGuildSign(p, wx, wz, district, mat, bp);
      } else if (p.kind === 'bronze_bell') {
        this.addBronzeBell(p, wx, wz, district, mat, bp);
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
    const clusterY = Math.max(2.6, p.y - 1.25);
    const hangAnchorY = Math.max(clusterY + 1.15, p.y);
    const chainLen = Math.max(0.5, hangAnchorY - clusterY);

    // Compact ornate gilded ceiling mount medallion anchored cleanly at hangAnchorY
    const ceilingMedallion = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.24, 0.34, 0.16, 10)),
      mat.gold
    );
    ceilingMedallion.position.set(wx, hangAnchorY, wz);
    this.rootGroup.add(ceilingMedallion);

    const anchor = new THREE.Group();
    anchor.position.set(wx, hangAnchorY, wz);
    const pivot = new THREE.Group();

    const chain = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.045, 0.045, chainLen, 8)),
      mat.gold
    );
    chain.position.set(0, -chainLen * 0.5, 0);
    pivot.add(chain);

    const crystalCluster = new THREE.Group();
    crystalCluster.position.set(0, -chainLen, 0);

    // Central faceted Murano glass lantern core & lower finial teardrop
    const core = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.42, 0)), mat.murano);
    const coreCrown = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.16, 0.28, 0.22, 8)),
      mat.gold
    );
    coreCrown.position.y = 0.38;
    const centerDrop = new THREE.Mesh(
      this.trackGeo(new THREE.ConeGeometry(0.16, 0.4, 6)),
      mat.crystalColors[2 % mat.crystalColors.length]
    );
    centerDrop.rotation.x = Math.PI;
    centerDrop.position.y = -0.58;
    crystalCluster.add(core, coreCrown, centerDrop);

    // Multi-tier gilded brass rings
    const ringRadSeg = this.isLowPowerGpu ? 10 : 18;
    const mainRadSeg = this.isLowPowerGpu ? 12 : 24;
    const tubeSeg = this.isLowPowerGpu ? 5 : 8;
    const upperRing = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.46, 0.04, tubeSeg, ringRadSeg)),
      mat.gold
    );
    upperRing.rotation.x = Math.PI / 2;
    upperRing.position.y = 0.24;

    const mainRing = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.84, 0.055, tubeSeg, mainRadSeg)),
      mat.gold
    );
    mainRing.rotation.x = Math.PI / 2;

    const lowerRing = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.52, 0.038, tubeSeg, ringRadSeg)),
      mat.gold
    );
    lowerRing.rotation.x = Math.PI / 2;
    lowerRing.position.y = -0.24;
    crystalCluster.add(upperRing, mainRing, lowerRing);

    // Ornate scrolled gilded arms + glowing Murano glass petals + hanging crystal teardrops
    const armCount = this.isLowPowerGpu ? 4 : 8;
    const armScrollGeo = this.trackGeo(new THREE.TorusGeometry(0.12, 0.026, 4, 7, Math.PI * 1.2));
    const petalGeo = this.trackGeo(new THREE.OctahedronGeometry(0.15, 0));
    const candleGeo = this.trackGeo(new THREE.ConeGeometry(0.09, 0.24, 5));
    const tearGeo = this.trackGeo(new THREE.ConeGeometry(0.095, 0.28, 5));

    for (let a = 0; a < armCount; a++) {
      const ang = (a / armCount) * Math.PI * 2;
      const sin = Math.sin(ang);
      const cos = Math.cos(ang);
      const glassMat = mat.crystalColors[a % mat.crystalColors.length];

      const arm = new THREE.Mesh(this.getBoxGeo(0.08, 0.07, 0.86), mat.gold);
      arm.position.set(sin * 0.43, 0.03, cos * 0.43);
      arm.rotation.y = ang;

      const scroll = new THREE.Mesh(armScrollGeo, mat.gold);
      scroll.position.set(sin * 0.84, 0.1, cos * 0.84);
      scroll.rotation.y = ang + Math.PI * 0.5;

      const petal = new THREE.Mesh(petalGeo, glassMat);
      petal.position.set(sin * 0.86, 0.16, cos * 0.86);

      const flame = new THREE.Mesh(candleGeo, mat.crystalColors[(a + 3) % mat.crystalColors.length]);
      flame.position.set(sin * 0.86, 0.34, cos * 0.86);

      const teardrop = new THREE.Mesh(tearGeo, glassMat);
      teardrop.rotation.x = Math.PI;
      teardrop.position.set(sin * 0.82, -0.24, cos * 0.82);

      crystalCluster.add(arm, scroll, petal, flame, teardrop);

      if (a % 2 === 0) {
        const innerDrop = new THREE.Mesh(
          tearGeo,
          mat.crystalColors[(a + 1) % mat.crystalColors.length]
        );
        innerDrop.rotation.x = Math.PI;
        innerDrop.position.set(sin * 0.5, -0.44, cos * 0.5);
        crystalCluster.add(innerDrop);
      }
    }

    // Subtle warm additive glow halo visible across the Piazza & Canal
    const innerGlow = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.38, 10, 8)),
      mat.chandelierGlow
    );
    const outerHalo = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.78, 12, 10)),
      mat.chandelierHalo
    );
    crystalCluster.add(innerGlow, outerHalo);

    pivot.add(crystalCluster);
    anchor.add(pivot);
    this.rootGroup.add(anchor);

    const hitCol = new THREE.Mesh(this.getBoxGeo(1.85, 1.4, 1.85), mat.proxy);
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
    mat: WorldMaterials,
    bp?: WorldGridBlueprint
  ): void {
    const yaw = p.yaw ?? Math.PI * 0.25;
    const centerY = Math.max(1.95, p.y);
    const ts = bp?.tileSize ?? 4;

    if (bp?.id === 'newyork' || bp?.id === 'newyork_duel') {
      const label = p.label ?? 'METROPOLIS';

      let mirrorTex: THREE.CanvasTexture | null = null;
      if (typeof document !== 'undefined') {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 320;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          // Deep obsidian polished mirror-glass backdrop
          const grad = ctx.createLinearGradient(0, 0, 512, 320);
          grad.addColorStop(0, '#07090e');
          grad.addColorStop(0.45, '#171c26');
          grad.addColorStop(0.55, '#0c1018');
          grad.addColorStop(1, '#080a0f');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, 512, 320);

          // Crisp angled mirror-glass specular reflection streaks
          ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.beginPath();
          ctx.moveTo(42, 320);
          ctx.lineTo(132, 320);
          ctx.lineTo(440, 0);
          ctx.lineTo(350, 0);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = 'rgba(226, 232, 240, 0.08)';
          ctx.beginPath();
          ctx.moveTo(166, 320);
          ctx.lineTo(198, 320);
          ctx.lineTo(506, 0);
          ctx.lineTo(474, 0);
          ctx.closePath();
          ctx.fill();

          // Subtle Art Deco sunburst rays behind center emblem
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
          ctx.lineWidth = 2;
          for (let r = 0; r < 12; r++) {
            const ang = (r / 12) * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(256, 160);
            ctx.lineTo(256 + Math.cos(ang) * 180, 160 + Math.sin(ang) * 120);
            ctx.stroke();
          }
          ctx.restore();

          // Pure white & brushed chrome double Art Deco marquee border
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 10;
          ctx.strokeRect(12, 12, 488, 296);
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 3;
          ctx.strokeRect(26, 26, 460, 268);

          // Stepped Art Deco corner brackets
          ctx.fillStyle = '#ffffff';
          for (const [cx, cy, sx, sy] of [
            [18, 18, 1, 1],
            [494, 18, -1, 1],
            [18, 302, 1, -1],
            [494, 302, -1, -1],
          ] as const) {
            ctx.fillRect(cx, cy, sx * 34, sy * 8);
            ctx.fillRect(cx, cy, sx * 8, sy * 34);
          }

          // Pure luminous white Art Deco marquee typography
          ctx.font = label.length > 10 ? 'bold 42px "Georgia", serif' : 'bold 52px "Georgia", serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.shadowColor = '#ffffff';
          ctx.shadowBlur = 22;
          ctx.fillStyle = '#ffffff';
          ctx.fillText(label, 256, 154);

          ctx.shadowBlur = 0;
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(136, 206, 240, 3);
          ctx.font = 'bold 16px "Georgia", serif';
          ctx.fillText('METROPOLIS // 1939', 256, 232);

          mirrorTex = this.trackTex(new THREE.CanvasTexture(canvas));
          mirrorTex.colorSpace = THREE.SRGBColorSpace;
        }
      }

      const whiteRimMat = mat.nyWhiteLight;
      const mirrorFaceMat = this.trackMat(
        mirrorTex
          ? new THREE.MeshStandardMaterial({
              color: 0xffffff,
              map: mirrorTex,
              emissive: 0xffffff,
              emissiveMap: mirrorTex,
              emissiveIntensity: 0.85,
              roughness: 0.08,
              metalness: 0.92,
            })
          : new THREE.MeshStandardMaterial({
              color: 0x0b0e14,
              emissive: 0xffffff,
              emissiveIntensity: 0.5,
              roughness: 0.08,
              metalness: 0.92,
            })
      );

      // Grounded black-iron & brushed-chrome Art Deco gantry stand + stepped crown pediment
      const stand = new THREE.Group();
      stand.position.set(wx, 0, wz);
      stand.rotation.y = yaw;
      const postX = 1.28;
      const upVec = new THREE.Vector3(0, 1, 0);
      for (const sx of [-postX, postX]) {
        // Heavy bolted steel baseplate flush at y = 0
        const baseplate = new THREE.Mesh(this.getBoxGeo(0.38, 0.06, 0.46), mat.nyChrome);
        baseplate.position.set(sx, 0.03, 0);
        const plinth = new THREE.Mesh(this.getBoxGeo(0.26, 0.2, 0.28), mat.steelGirder);
        plinth.position.set(sx, 0.13, 0);
        for (const bx of [-0.12, 0.12]) {
          for (const bz of [-0.16, 0.16]) {
            const bolt = new THREE.Mesh(this.getBoxGeo(0.05, 0.04, 0.05), mat.iron);
            bolt.position.set(sx + bx, 0.08, bz);
            stand.add(bolt);
          }
        }
        const post = new THREE.Mesh(this.getBoxGeo(0.14, centerY + 0.96, 0.14), mat.steelGirder);
        post.position.set(sx, (centerY + 0.96) * 0.5, 0);
        post.castShadow = true;

        // Diagonal steel back-strut + rear bolted anchor footplate grounding post to rooftop slab (y = 0)
        const rearFoot = new THREE.Mesh(this.getBoxGeo(0.24, 0.06, 0.26), mat.nyChrome);
        rearFoot.position.set(sx, 0.03, -0.58);
        const strutStart = new THREE.Vector3(sx, 0.05, -0.58);
        const strutEnd = new THREE.Vector3(sx, centerY * 0.62, -0.04);
        const strutDir = new THREE.Vector3().subVectors(strutEnd, strutStart);
        const backStrut = new THREE.Mesh(
          this.getBoxGeo(0.09, strutDir.length(), 0.09),
          mat.steelGirder
        );
        backStrut.position.copy(strutStart).addScaledVector(strutDir, 0.5);
        backStrut.quaternion.setFromUnitVectors(upVec, strutDir.normalize());
        backStrut.castShadow = true;

        // Upper corner gusset bracket tying post cleanly into overhead gantry beam
        const topGusset = new THREE.Mesh(this.getBoxGeo(0.16, 0.12, 0.16), mat.nyChrome);
        topGusset.position.set(sx - Math.sign(sx) * 0.08, centerY + 0.79, 0);

        const capOrb = new THREE.Mesh(
          this.trackGeo(new THREE.SphereGeometry(0.11, 8, 6)),
          whiteRimMat
        );
        capOrb.position.set(sx, centerY + 1.04, 0);
        stand.add(baseplate, plinth, post, rearFoot, backStrut, topGusset, capOrb);
      }
      const crossTop = new THREE.Mesh(this.getBoxGeo(2.78, 0.14, 0.18), mat.nyChrome);
      crossTop.position.set(0, centerY + 0.86, 0);
      // Steel mounting clevis brackets connecting gantry beam down to top of sign frame
      for (const mx of [-0.78, 0.78]) {
        const mountBracket = new THREE.Mesh(this.getBoxGeo(0.16, 0.16, 0.22), mat.nyChrome);
        mountBracket.position.set(mx, centerY + 0.78, 0);
        stand.add(mountBracket);
      }
      const decoCrest = new THREE.Mesh(this.getBoxGeo(0.84, 0.22, 0.16), mat.nyChrome);
      decoCrest.position.set(0, centerY + 1.04, 0);
      const decoFinial = new THREE.Mesh(this.getBoxGeo(0.32, 0.18, 0.14), whiteRimMat);
      decoFinial.position.set(0, centerY + 1.22, 0);
      stand.add(crossTop, decoCrest, decoFinial);
      this.rootGroup.add(stand);

      const anchor = new THREE.Group();
      anchor.position.set(wx, centerY + 0.72, wz);
      anchor.rotation.y = yaw;

      const pivot = new THREE.Group();
      for (const mx of [-0.78, 0.78]) {
        const hangerStrap = new THREE.Mesh(this.getBoxGeo(0.1, 0.14, 0.2), mat.iron);
        hangerStrap.position.set(mx, 0.02, 0);
        pivot.add(hangerStrap);
      }
      const frame = new THREE.Mesh(this.getBoxGeo(2.3, 1.42, 0.14), mat.iron);
      frame.position.set(0, -0.72, 0);
      const chromeTrim = new THREE.Mesh(this.getBoxGeo(2.38, 1.5, 0.08), mat.nyChrome);
      chromeTrim.position.set(0, -0.72, 0);
      const lightTop = new THREE.Mesh(this.getBoxGeo(2.34, 0.07, 0.21), whiteRimMat);
      lightTop.position.set(0, -0.04, 0);
      const lightBot = new THREE.Mesh(this.getBoxGeo(2.34, 0.07, 0.21), whiteRimMat);
      lightBot.position.set(0, -1.4, 0);
      const lightL = new THREE.Mesh(this.getBoxGeo(0.07, 1.44, 0.21), whiteRimMat);
      lightL.position.set(-1.14, -0.72, 0);
      const lightR = new THREE.Mesh(this.getBoxGeo(0.07, 1.44, 0.21), whiteRimMat);
      lightR.position.set(1.14, -0.72, 0);
      const face = new THREE.Mesh(this.getBoxGeo(2.08, 1.22, 0.18), mirrorFaceMat);
      face.position.set(0, -0.72, 0);
      pivot.add(chromeTrim, frame, lightTop, lightBot, lightL, lightR, face);

      // Pure white glowing Art Deco marquee bulb orbs along top & bottom bezel
      const bulbGeo = this.trackGeo(new THREE.SphereGeometry(0.048, 8, 6));
      for (let b = -2; b <= 2; b++) {
        const bx = b * 0.44;
        for (const by of [-0.04, -1.4]) {
          for (const bz of [-0.11, 0.11]) {
            const bulb = new THREE.Mesh(bulbGeo, whiteRimMat);
            bulb.position.set(bx, by, bz);
            pivot.add(bulb);
          }
        }
      }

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
      return;
    }

    // Detect adjacent solid building wall so hanging signs mount cleanly on wrought-iron facade brackets
    const gx = Math.round(p.gx);
    const gz = Math.round(p.gz);
    let wallDx = 0;
    let wallDz = 0;
    if (bp) {
      const dirs: Array<[number, number]> = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];
      for (const [dx, dz] of dirs) {
        const nb = this.getTile(bp, gx + dx, gz + dz);
        if (WALL_TILES.has(nb) || nb === 'BELL_TOWER') {
          wallDx = dx;
          wallDz = dz;
          break;
        }
      }
    }

    const hasWallMount = wallDx !== 0 || wallDz !== 0;
    const wallFaceX = wx + wallDx * (ts * 0.5);
    const wallFaceZ = wz + wallDz * (ts * 0.5);
    const mountDist = 1.28;
    const mountX = hasWallMount ? wallFaceX - wallDx * mountDist : wx;
    const mountZ = hasWallMount ? wallFaceZ - wallDz * mountDist : wz;

    if (hasWallMount) {
      const wallBracket = new THREE.Group();
      const bracketYaw = Math.atan2(-wallDz, -wallDx);
      wallBracket.position.set(wallFaceX, centerY + 0.72, wallFaceZ);
      wallBracket.rotation.y = bracketYaw;

      // Bolted wrought-iron facade backplate
      const backplate = new THREE.Mesh(this.getBoxGeo(0.1, 1.42, 0.28), mat.iron);
      backplate.position.set(0.04, -0.24, 0);
      backplate.castShadow = true;

      // Cantilevered horizontal iron bracket arm extending cleanly out from facade
      const armLen = 2.48;
      const arm = new THREE.Mesh(this.getBoxGeo(armLen, 0.09, 0.1), mat.iron);
      arm.position.set(armLen * 0.5, 0.22, 0);
      arm.castShadow = true;

      // Diagonal scrolled wrought-iron strut brace anchored into facade
      const brace = new THREE.Mesh(this.getBoxGeo(1.18, 0.075, 0.08), mat.iron);
      brace.position.set(0.52, -0.24, 0);
      brace.rotation.z = 0.72;

      const tipFinial = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.095, 8, 6)), mat.iron);
      tipFinial.position.set(armLen + 0.05, 0.22, 0);

      const hangerRod = new THREE.Mesh(this.getBoxGeo(0.08, 0.24, 0.08), mat.iron);
      hangerRod.position.set(mountDist, 0.1, 0);

      wallBracket.add(backplate, arm, brace, tipFinial, hangerRod);
      this.rootGroup.add(wallBracket);
    } else {
      // Grounded wrought-iron & timber/stone street signpost stand down to floorY (zero floating mirrors)
      let floorY = 0;
      if (bp) {
        const tile = this.getTile(bp, gx, gz);
        if (tile === 'ROOF_TERRACE') floorY = 12.0;
        else if (tile === 'LOGGIA_BALCONY' || tile === 'MONTMARTRE_TERRACE') floorY = 6.0;
        else if (tile === 'WADING_QUAY' || tile === 'CANAL_STEP') floorY = bp.id === 'venice' ? -0.52 : -0.38;
      }
      const topBarY = centerY + 0.72;
      const postH = Math.max(1.2, topBarY - floorY);
      const isParisSign = bp?.id === 'paris' || bp?.id === 'paris_duel';
      const plinthMat = isParisSign ? mat.parisLimestoneTrim : mat.istrian;
      const postMat = isParisSign ? mat.iron : mat.woodDark;

      const stand = new THREE.Group();
      stand.position.set(mountX, floorY, mountZ);
      stand.rotation.y = yaw;
      for (const sx of [-1.22, 1.22]) {
        const plinth = new THREE.Mesh(this.getBoxGeo(0.32, 0.22, 0.34), plinthMat);
        plinth.position.set(sx, 0.11, 0);
        const collar = new THREE.Mesh(this.getBoxGeo(0.22, 0.1, 0.24), mat.iron);
        collar.position.set(sx, 0.25, 0);
        const post = new THREE.Mesh(this.getBoxGeo(0.11, postH, 0.11), postMat);
        post.position.set(sx, postH * 0.5, 0);
        post.castShadow = true;
        const brace = new THREE.Mesh(this.getBoxGeo(0.46, 0.07, 0.07), mat.iron);
        brace.position.set(sx - Math.sign(sx) * 0.18, postH - 0.18, 0);
        brace.rotation.z = Math.sign(sx) * 0.75;
        stand.add(plinth, collar, post, brace);
      }
      this.rootGroup.add(stand);
    }

    const anchor = new THREE.Group();
    anchor.position.set(mountX, centerY + 0.72, mountZ);
    anchor.rotation.y = yaw;

    // Ornate wrought-iron scrolled mounting bracket
    const topBar = new THREE.Mesh(this.getBoxGeo(2.46, 0.1, 0.12), mat.iron);
    anchor.add(topBar);

    const finialGeo = this.trackGeo(new THREE.SphereGeometry(0.085, 8, 6));
    const scrollGeo = this.trackGeo(new THREE.TorusGeometry(0.18, 0.03, 6, 12, Math.PI * 1.35));
    for (const sx of [-1, 1]) {
      const tip = new THREE.Mesh(finialGeo, mat.iron);
      tip.position.set(sx * 1.25, 0, 0);
      const scroll = new THREE.Mesh(scrollGeo, mat.iron);
      scroll.position.set(sx * 0.78, 0.05, 0);
      if (sx < 0) scroll.rotation.z = Math.PI * 0.65;
      const strap = new THREE.Mesh(this.getBoxGeo(0.08, 0.22, 0.08), mat.iron);
      strap.position.set(sx * 0.78, -0.06, 0);
      anchor.add(tip, scroll, strap);
    }
    const crestRing = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.14, 0.03, 6, 12)),
      mat.iron
    );
    crestRing.position.set(0, 0.15, 0);
    anchor.add(crestRing);

    const pivot = new THREE.Group();
    // Heavy burnished copper bevel frame
    const frame = new THREE.Mesh(this.getBoxGeo(2.26, 1.38, 0.14), mat.copperTrim);
    frame.position.set(0, -0.72, 0);
    frame.castShadow = true;

    const bevelTop = new THREE.Mesh(this.getBoxGeo(2.34, 0.1, 0.19), mat.copperTrim);
    bevelTop.position.set(0, -0.04, 0);
    const bevelBot = new THREE.Mesh(this.getBoxGeo(2.34, 0.1, 0.19), mat.copperTrim);
    bevelBot.position.set(0, -1.4, 0);
    const bevelL = new THREE.Mesh(this.getBoxGeo(0.1, 1.46, 0.19), mat.copperTrim);
    bevelL.position.set(-1.12, -0.72, 0);
    const bevelR = new THREE.Mesh(this.getBoxGeo(0.1, 1.46, 0.19), mat.copperTrim);
    bevelR.position.set(1.12, -0.72, 0);

    // Gleaming reflective PMREM mirror plate (metalness: 0.92, roughness: 0.10)
    const face = new THREE.Mesh(this.getBoxGeo(1.96, 1.08, 0.17), mat.copperMirror);
    face.position.set(0, -0.72, 0);

    // Corner gilt rosettes & raised golden diamond target crest
    for (const rx of [-1.06, 1.06]) {
      for (const ry of [-0.1, -1.34]) {
        const rosette = new THREE.Mesh(this.getBoxGeo(0.14, 0.14, 0.21), mat.gold);
        rosette.position.set(rx, ry, 0);
        pivot.add(rosette);
      }
    }
    const plaque = new THREE.Mesh(this.getBoxGeo(0.38, 0.38, 0.21), mat.gold);
    plaque.position.set(0, -0.72, 0);
    plaque.rotation.z = Math.PI / 4;
    const jewelGeo = this.trackGeo(new THREE.OctahedronGeometry(0.14, 0));
    jewelGeo.scale(1, 1, 0.55);
    const jewel = new THREE.Mesh(jewelGeo, mat.gold);
    jewel.position.set(0, -0.72, 0);

    pivot.add(frame, bevelTop, bevelBot, bevelL, bevelR, face, plaque, jewel);
    anchor.add(pivot);
    this.rootGroup.add(anchor);

    const hitCol = new THREE.Mesh(this.getBoxGeo(2.25, 1.38, 0.32), mat.proxy);
    hitCol.position.set(mountX, centerY, mountZ);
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

    const centerPos = new THREE.Vector3(mountX, centerY, mountZ);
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
    mat: WorldMaterials,
    bp?: WorldGridBlueprint
  ): void {
    const isNewYork = bp?.id === 'newyork' || bp?.id === 'newyork_duel';
    const isParis = bp?.id === 'paris' || bp?.id === 'paris_duel';
    const frameTimberMat = isNewYork ? mat.steelGirder : mat.woodDark;
    const bellMat = isNewYork ? mat.nyChrome : mat.bellPatina;
    const clapperMat = isNewYork ? mat.nyWhiteLight : mat.gold;

    let bellBaseY = 0;
    const tileAtBell = bp ? this.getTile(bp, Math.round(p.gx), Math.round(p.gz)) : 'CAMPO_FLOOR';
    if (isNewYork) {
      bellBaseY = 0;
    } else if (tileAtBell === 'ROOF_TERRACE') {
      bellBaseY = bp?.id === 'paris' || bp?.id === 'venice' ? 12.0 : 2.8;
    } else if (tileAtBell === 'MONTMARTRE_TERRACE' || tileAtBell === 'LOGGIA_BALCONY') {
      bellBaseY = bp?.id === 'paris' || bp?.id === 'venice' ? 6.0 : 2.8;
    } else if (tileAtBell === 'RIALTO_BRIDGE' || tileAtBell === 'ARCH_CHANDELIER') {
      bellBaseY = 1.6;
    } else {
      bellBaseY = 0;
    }

    const bellY = Math.max(1.55, p.y);
    const frameTopY = bellY + 0.95;
    const frameH = Math.max(2.2, frameTopY - bellBaseY);

    // Sturdy belfry frame grounded cleanly to bellBaseY
    const gallows = new THREE.Group();
    gallows.position.set(wx, bellBaseY, wz);

    if (isNewYork) {
      // Heavy bolted steel A-frame belfry tower + I-beam top gantry grounded flush on y = 0
      const upVec = new THREE.Vector3(0, 1, 0);
      const postX = 0.84;
      for (const sx of [-1, 1]) {
        const px = sx * postX;
        const baseplate = new THREE.Mesh(this.getBoxGeo(0.38, 0.06, 1.18), mat.nyChrome);
        baseplate.position.set(px, 0.03, 0);
        const plinth = new THREE.Mesh(this.getBoxGeo(0.26, 0.12, 1.04), mat.steelGirder);
        plinth.position.set(px, 0.12, 0);
        for (const bx of [-0.11, 0.11]) {
          for (const bz of [-0.46, 0.46]) {
            const bolt = new THREE.Mesh(this.getBoxGeo(0.05, 0.04, 0.05), mat.iron);
            bolt.position.set(px + bx, 0.08, bz);
            gallows.add(bolt);
          }
        }
        // Twin angled steel A-frame legs per side meeting at top gantry gusset
        for (const sz of [-1, 1]) {
          const legStart = new THREE.Vector3(px, 0.14, sz * 0.44);
          const legEnd = new THREE.Vector3(px, frameH - 0.08, 0);
          const legDir = new THREE.Vector3().subVectors(legEnd, legStart);
          const leg = new THREE.Mesh(
            this.getBoxGeo(0.12, legDir.length(), 0.12),
            mat.steelGirder
          );
          leg.position.copy(legStart).addScaledVector(legDir, 0.5);
          leg.quaternion.setFromUnitVectors(upVec, legDir.normalize());
          leg.castShadow = true;
          gallows.add(leg);
        }
        const sideTie = new THREE.Mesh(this.getBoxGeo(0.1, 0.1, 0.58), mat.steelGirder);
        sideTie.position.set(px, frameH * 0.44, 0);
        const kneeBrace = new THREE.Mesh(this.getBoxGeo(0.1, 0.58, 0.1), mat.steelGirder);
        kneeBrace.position.set(sx * (postX - 0.22), frameH - 0.34, 0);
        kneeBrace.rotation.z = sx * 0.72;
        const gusset = new THREE.Mesh(this.getBoxGeo(0.24, 0.18, 0.26), mat.nyChrome);
        gusset.position.set(px, frameH - 0.08, 0);
        const endPlate = new THREE.Mesh(this.getBoxGeo(0.08, 0.22, 0.3), mat.nyChrome);
        endPlate.position.set(sx * (postX + 0.12), frameH, 0);
        gallows.add(baseplate, plinth, sideTie, kneeBrace, gusset, endPlate);
      }
      // Top steel I-beam gantry
      const iBeamLower = new THREE.Mesh(this.getBoxGeo(1.94, 0.05, 0.28), mat.steelGirder);
      iBeamLower.position.set(0, frameH - 0.07, 0);
      const iBeamWeb = new THREE.Mesh(this.getBoxGeo(1.92, 0.14, 0.12), mat.steelGirder);
      iBeamWeb.position.set(0, frameH, 0);
      iBeamWeb.castShadow = true;
      const iBeamCap = new THREE.Mesh(this.getBoxGeo(2.02, 0.06, 0.3), mat.nyChrome);
      iBeamCap.position.set(0, frameH + 0.09, 0);
      gallows.add(iBeamLower, iBeamWeb, iBeamCap);
    } else {
      for (const sx of [-1, 1]) {
        const px = sx * 0.78;
        const sillFoot = new THREE.Mesh(this.getBoxGeo(0.22, 0.16, 0.96), frameTimberMat);
        sillFoot.position.set(px, 0.08, 0);
        const ironBase = new THREE.Mesh(this.getBoxGeo(0.26, 0.06, 1.0), mat.iron);
        ironBase.position.set(px, 0.03, 0);
        const post = new THREE.Mesh(this.getBoxGeo(0.14, frameH, 0.14), frameTimberMat);
        post.position.set(px, frameH * 0.5, 0);
        post.castShadow = true;
        const brace = new THREE.Mesh(this.getBoxGeo(0.1, 0.54, 0.1), frameTimberMat);
        brace.position.set(sx * 0.56, frameH - 0.32, 0);
        brace.rotation.z = sx * 0.72;
        const bracket = new THREE.Mesh(this.getBoxGeo(0.18, 0.16, 0.18), mat.iron);
        bracket.position.set(px, frameH - 0.08, 0);
        gallows.add(sillFoot, ironBase, post, brace, bracket);

        if (isParis && frameH > 3.2) {
          for (const sz of [-1, 1]) {
            const buttress = new THREE.Mesh(this.getBoxGeo(0.08, 0.78, 0.08), mat.iron);
            buttress.position.set(px, 0.44, sz * 0.24);
            buttress.rotation.x = -sz * 0.62;
            gallows.add(buttress);
          }
          const collar = new THREE.Mesh(this.getBoxGeo(0.18, 0.12, 0.18), mat.iron);
          collar.position.set(px, frameH * 0.52, 0);
          gallows.add(collar);
        }
      }
      const crossBeam = new THREE.Mesh(this.getBoxGeo(1.82, 0.16, 0.22), frameTimberMat);
      crossBeam.position.set(0, frameH, 0);
      crossBeam.castShadow = true;
      const ironCap = new THREE.Mesh(this.getBoxGeo(1.86, 0.06, 0.24), mat.iron);
      ironCap.position.set(0, frameH + 0.09, 0);
      gallows.add(crossBeam, ironCap);
    }
    this.rootGroup.add(gallows);

    const pivot = new THREE.Group();
    pivot.position.set(wx, frameTopY - 0.1, wz);

    // Carved dark-oak (or brushed-iron in NY) headstock yoke + forged iron straps
    const yoke = new THREE.Mesh(this.getBoxGeo(0.72, 0.18, 0.2), frameTimberMat);
    yoke.position.set(0, -0.08, 0);
    const strapL = new THREE.Mesh(this.getBoxGeo(0.06, 0.22, 0.23), mat.iron);
    strapL.position.set(-0.22, -0.08, 0);
    const strapR = new THREE.Mesh(this.getBoxGeo(0.06, 0.22, 0.23), mat.iron);
    strapR.position.set(0.22, -0.08, 0);

    // Authentic flared cathedral bell LatheGeometry (shoulder, waist, sound bow flare, lip)
    const bellPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.19, -0.04),
      new THREE.Vector2(0.25, -0.14),
      new THREE.Vector2(0.27, -0.34),
      new THREE.Vector2(0.34, -0.54),
      new THREE.Vector2(0.49, -0.72),
      new THREE.Vector2(0.57, -0.8),
      new THREE.Vector2(0.52, -0.84),
      new THREE.Vector2(0.44, -0.75),
      new THREE.Vector2(0.24, -0.48),
      new THREE.Vector2(0.0, -0.16),
    ];
    const bellBody = new THREE.Mesh(
      this.trackGeo(new THREE.LatheGeometry(bellPts, 20)),
      bellMat
    );
    bellBody.position.set(0, -0.1, 0);
    bellBody.castShadow = true;
    bellBody.receiveShadow = true;

    const clapperRod = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.72, 6)),
      mat.iron
    );
    clapperRod.position.set(0, -0.52, 0);
    const clapper = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.11, 10, 8)), clapperMat);
    clapper.position.set(0, -0.9, 0);
    pivot.add(yoke, strapL, strapR, bellBody, clapperRod, clapper);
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

    // Short wooden stand only for low bridge pedestals (never pierce +12m Venice roof slabs)
    if (yBase > 0.05 && yBase < 1.5) {
      const stand = new THREE.Mesh(this.getBoxGeo(0.9, yBase, 0.9), mat.woodCrate);
      stand.position.y = -yBase * 0.5;
      coolerGroup.add(stand);
    }

    // Bulging coopered oak wine barrel via LatheGeometry
    const barrelPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.36, 0.0),
      new THREE.Vector2(0.45, 0.18),
      new THREE.Vector2(0.48, 0.39),
      new THREE.Vector2(0.45, 0.6),
      new THREE.Vector2(0.39, 0.76),
      new THREE.Vector2(0.34, 0.76),
      new THREE.Vector2(0.32, 0.64),
      new THREE.Vector2(0.0, 0.64),
    ];
    const barrel = new THREE.Mesh(
      this.trackGeo(new THREE.LatheGeometry(barrelPts, this.isLowPowerGpu ? 10 : 18)),
      mat.woodCrate
    );
    barrel.castShadow = true;
    barrel.receiveShadow = true;
    coolerGroup.add(barrel);

    // 3 hammered iron hoops
    for (const [hy, hr] of [
      [0.12, 0.425],
      [0.39, 0.485],
      [0.66, 0.425],
    ] as const) {
      const hoop = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(hr, 0.022, 4, this.isLowPowerGpu ? 10 : 18)),
        mat.iron
      );
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = hy;
      coolerGroup.add(hoop);
    }

    // Crushed glowing ice rim
    const iceBed = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.34, 0.32, 0.14, 12)),
      mat.coolerIce
    );
    iceBed.position.y = 0.7;
    coolerGroup.add(iceBed);

    const iceShardGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.09, 0));
    for (let c = 0; c < 6; c++) {
      const ang = (c / 6) * Math.PI * 2;
      const chunk = new THREE.Mesh(iceShardGeo, mat.coolerIce);
      chunk.position.set(Math.cos(ang) * 0.24, 0.76, Math.sin(ang) * 0.24);
      chunk.rotation.set(c * 0.6, c * 1.1, 0.3);
      coolerGroup.add(chunk);
    }

    // 3 angled emerald Prosecco magnum bottles with gold foil necks
    const bottleCluster = new THREE.Group();
    bottleCluster.position.y = 0.74;
    const bodyGeo = this.trackGeo(new THREE.CylinderGeometry(0.085, 0.092, 0.3, 10));
    const neckGeo = this.trackGeo(new THREE.CylinderGeometry(0.036, 0.075, 0.14, 10));
    const foilGeo = this.trackGeo(new THREE.CylinderGeometry(0.04, 0.042, 0.11, 8));

    for (let b = 0; b < 3; b++) {
      const ang = (b / 3) * Math.PI * 2 + 0.3;
      const bottleGroup = new THREE.Group();
      bottleGroup.position.set(Math.cos(ang) * 0.16, 0.1, Math.sin(ang) * 0.16);
      bottleGroup.rotation.y = -ang;
      bottleGroup.rotation.z = -0.22;

      const body = new THREE.Mesh(bodyGeo, mat.coolerBottle);
      body.position.y = 0.06;
      const neck = new THREE.Mesh(neckGeo, mat.coolerBottle);
      neck.position.y = 0.27;
      const foil = new THREE.Mesh(foilGeo, mat.gold);
      foil.position.y = 0.37;

      bottleGroup.add(body, neck, foil);
      bottleCluster.add(bottleGroup);
    }

    const hitProxy = new THREE.Mesh(this.getBoxGeo(1.05, 1.05, 1.05), mat.proxy);
    hitProxy.position.y = 0.52;

    coolerGroup.add(bottleCluster, hitProxy);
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

  private buildSafetyContainment(bp: WorldGridBlueprint, mat: WorldMaterials): void {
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
  }

  private buildPerimeterAndBackdrop(bp: WorldGridBlueprint, mat: WorldMaterials): void {
    const half = bp.halfSize;
    this.buildSafetyContainment(bp, mat);

    if (bp.id === 'newyork' || bp.id === 'newyork_duel') {
      // New York uses createNewYorkLandmarkGroup() for its deep street canyons & skyline
      return;
    }

    if (bp.id === 'paris' || bp.id === 'paris_duel') {
      // Parisian granite cobblestone ground apron (no Venice lagoon water & no orange box in front of Eiffel Tower)
      const apronSpan = Math.max(320, half * 4.4);
      const apronGeo = this.trackGeo(new THREE.PlaneGeometry(apronSpan, apronSpan));
      apronGeo.rotateX(-Math.PI / 2);
      const apron = new THREE.Mesh(apronGeo, mat.parisFloor);
      apron.position.set(0, -1.25, 0);
      this.rootGroup.add(apron);
      return;
    }

    // Fallback non-Venice perimeter water & skyline framing
    const lagoonSpan = Math.max(240, half * 3.5);
    const borderWaterGeo = this.trackGeo(new THREE.PlaneGeometry(lagoonSpan, lagoonSpan));
    borderWaterGeo.rotateX(-Math.PI / 2);
    const outerLagoon = new THREE.Mesh(borderWaterGeo, mat.canalWater);
    outerLagoon.position.set(0, -1.35, 0);
    this.rootGroup.add(outerLagoon);

    const skylineMats = [mat.plasterGold, mat.plasterTerracotta, mat.plasterOchre, mat.plasterCream];
    const borderSpan = Math.max(16, Math.round((half * 2) / 6));
    for (let i = -3; i <= 3; i++) {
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
    const isVenice = bp.id === 'venice';
    const isParis = bp.id === 'paris';
    const isStructured3A = isVenice || isParis;
    const anchorMap: Record<DistrictId, DistrictAnchor[]> = {
      canal: [],
      market: [],
      plaza: [],
      rooftops: [],
    };

    const safeBound = isStructured3A ? 64 : Math.max(20, bp.halfSize - 4);
    const isInsideSafeBounds = (x: number, z: number): boolean =>
      x >= -safeBound && x <= safeBound && z >= -safeBound && z <= safeBound;

    const isBlockedAt = (x: number, y: number, z: number, margin: number): boolean => {
      const boxes = this.colliderSet.arenaBoxes;
      for (let i = 0; i < boxes.length; i++) {
        const ab = boxes[i];
        if (ab.isFloor) continue;
        const b = ab.box;
        if (
          x + margin > b.min.x &&
          x - margin < b.max.x &&
          z + margin > b.min.z &&
          z - margin < b.max.z &&
          y + 0.4 > b.min.y &&
          y - 0.4 < b.max.y
        ) {
          return true;
        }
      }
      return false;
    };

    const veniceBridgeDeckYAt = (wx: number, wz: number): number | null => {
      const origin = this.gridOrigin(bp);
      const ts = bp.tileSize;
      for (const br of VENICE_ARCHITECTURE.bridges) {
        const xMin = origin + br.gx0 * ts;
        const xMax = xMin + br.gw * ts;
        const zMin = origin + br.gz0 * ts;
        const zMax = zMin + br.gd * ts;
        if (wx >= xMin && wx <= xMax && wz >= zMin && wz <= zMax) {
          const t = THREE.MathUtils.clamp((wx - xMin) / (xMax - xMin), 0, 1);
          if (br.style === 'rialto') {
            const crestMin = 0.43;
            const crestMax = 0.57;
            if (t <= crestMin) return br.westY + (br.peakY - br.westY) * (t / crestMin);
            if (t >= crestMax) return br.eastY + (br.peakY - br.eastY) * ((1 - t) / (1 - crestMax));
            return br.peakY;
          }
          const hump = 1 - Math.pow(Math.abs(2 * t - 1), 1.35);
          return br.westY + (br.peakY - br.westY) * hump;
        }
      }
      return null;
    };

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
          if (isStructured3A && isBlockedAt(wx, 0.5, wz, 0.72)) continue;
          const kind: DistrictAnchor['kind'] = hasAdjacentWall(gx, gz) ? 'doorway' : 'ground';
          anchorMap[district].push({
            pos: new THREE.Vector3(wx, 0, wz),
            district,
            kind,
          });
        } else if (isVenice && code === 'WADING_QUAY') {
          if (isBlockedAt(wx, -0.25, wz, 0.72)) continue;
          let nearGondola = false;
          for (const g of VENICE_ARCHITECTURE.gondolas) {
            if (Math.hypot(wx - g.x, wz - g.z) < 3.4) {
              nearGondola = true;
              break;
            }
          }
          if (!nearGondola) {
            anchorMap.canal.push({
              pos: new THREE.Vector3(wx, -0.52, wz),
              district: 'canal',
              kind: 'ground',
            });
          }
        } else if (
          code === 'RIALTO_BRIDGE' ||
          code === 'ARCH_CHANDELIER' ||
          code === 'BARGE_BRIDGE' ||
          code === 'SKYBRIDGE'
        ) {
          if (isVenice) {
            const deckY = veniceBridgeDeckYAt(wx, wz);
            if (deckY !== null && !isBlockedAt(wx, deckY + 0.5, wz, 0.72)) {
              const b = new THREE.Box3(
                new THREE.Vector3(wx - 2, deckY - 0.5, wz - 2),
                new THREE.Vector3(wx + 2, deckY + 2, wz + 2)
              );
              anchorMap.canal.push({
                pos: new THREE.Vector3(wx, deckY, wz),
                district: 'canal',
                kind: 'perch',
                bounds: b,
              });
            }
          } else {
            const y =
              code === 'BARGE_BRIDGE' || code === 'SKYBRIDGE'
                ? 0
                : code === 'ARCH_CHANDELIER'
                  ? 1.6
                  : 0.85;
            anchorMap.canal.push({
              pos: new THREE.Vector3(wx, y, wz),
              district: 'canal',
              kind: 'ground',
            });
          }
        } else if (
          code === 'LOGGIA_BALCONY' ||
          code === 'ROOF_TERRACE' ||
          code === 'FLYING_BUTTRESS' ||
          code === 'BELL_TOWER' ||
          code === 'MONTMARTRE_TERRACE'
        ) {
          const deckY = isStructured3A
            ? code === 'ROOF_TERRACE'
              ? 12.0
              : 6.0
            : code === 'BELL_TOWER'
              ? 4.2
              : 2.8;
          if (isStructured3A && isBlockedAt(wx, deckY + 0.5, wz, 0.72)) continue;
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
      computeZone('rooftops', 'Loggia & Terrazze', ['market', 'canal', 'plaza'], new THREE.Vector3(-34, 6.0, 0)),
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

    // Build 16-20 perimeter gate spawns along N/S/E/W inside safeBound on unobstructed open ground
    const gates: PerimeterGateSpawn[] = [];
    const seen = new Set<string>();
    const tryAddGate = (gx: number, gz: number, edge: BorderEdge, inwardYaw: number): void => {
      if (gates.length >= 20) return;
      const code = this.getTile(bp, gx, gz);
      if (!WALKABLE_SPAWN_TILES.has(code)) return;
      const wx = THREE.MathUtils.clamp(this.tileCenterX(bp, gx), -safeBound, safeBound);
      const wz = THREE.MathUtils.clamp(this.tileCenterZ(bp, gz), -safeBound, safeBound);
      if (isVenice) {
        if (Math.hypot(wx, wz) < 43) return;
        if (isBlockedAt(wx, 0.5, wz, 0.75)) return;
      }
      const key = `${edge}:${Math.round(wx)}:${Math.round(wz)}`;
      if (seen.has(key)) return;
      seen.add(key);
      gates.push({ pos: new THREE.Vector3(wx, 0, wz), edge, inwardYaw });
    };

    const maxIdx = bp.gridSize - 2;
    if (isVenice) {
      for (let i = 2; i <= maxIdx; i += 2) {
        tryAddGate(i, 2, 'north', 0);
        tryAddGate(i, maxIdx - 1, 'south', Math.PI);
        tryAddGate(2, i, 'west', Math.PI / 2);
        tryAddGate(maxIdx - 1, i, 'east', -Math.PI / 2);
      }
      if (gates.length < 20) {
        for (let i = 1; i <= maxIdx; i += 2) {
          tryAddGate(i, 1, 'north', 0);
          tryAddGate(i, maxIdx, 'south', Math.PI);
          tryAddGate(1, i, 'west', Math.PI / 2);
          tryAddGate(maxIdx, i, 'east', -Math.PI / 2);
        }
      }
      if (gates.length < 20) {
        for (let i = 1; i <= maxIdx; i++) {
          tryAddGate(i, 2, 'north', 0);
          tryAddGate(i, maxIdx - 1, 'south', Math.PI);
          tryAddGate(2, i, 'west', Math.PI / 2);
          tryAddGate(maxIdx - 1, i, 'east', -Math.PI / 2);
          tryAddGate(i, 1, 'north', 0);
          tryAddGate(i, maxIdx, 'south', Math.PI);
          tryAddGate(1, i, 'west', Math.PI / 2);
          tryAddGate(maxIdx, i, 'east', -Math.PI / 2);
        }
      }
    } else {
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
    }
    this.colliderSet.perimeterGates = gates.slice(0, 20);
  }
}
