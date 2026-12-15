import * as THREE from 'three';

export type DistrictId = 'plaza' | 'market' | 'canal' | 'rooftops';
export type BorderEdge = 'north' | 'south' | 'east' | 'west';
export type WorldId =
  | 'venice'
  | 'paris'
  | 'newyork'
  | 'venice_duel'
  | 'paris_duel'
  | 'newyork_duel';
export type TargetPropKind = 'chandelier' | 'guild_sign' | 'bronze_bell';
export type HazardKind = 'canal_water' | 'metro_updraft' | 'rooftop_abyss' | 'ladder';

export interface HazardZone {
  id: string;
  kind: HazardKind;
  bounds: THREE.Box3;
  updraftVelY?: number;
  pushForce?: number;
}

export type GridTileCode =
  | 'EMPTY'
  | 'CAMPO_FLOOR'
  | 'CALLE_WALL'
  | 'CANAL'
  | 'DEEP_CANAL'
  | 'WADING_QUAY'
  | 'CANAL_STEP'
  | 'CORNER_PILLAR'
  | 'RIALTO_BRIDGE'
  | 'GONDOLA_PAD'
  | 'BARGE_BRIDGE'
  | 'MARKET_AWNING'
  | 'LOGGIA_BALCONY'
  | 'ROOF_TERRACE'
  | 'STAIR_N'
  | 'STAIR_S'
  | 'STAIR_E'
  | 'STAIR_W'
  | 'ARCH_CHANDELIER'
  | 'WELLHEAD'
  | 'METRO_PIT'
  | 'BISTRO_TERRACE'
  | 'MANSARD_WALL'
  | 'CREPE_CART'
  | 'MARBLE_PLAZA'
  | 'FLYING_BUTTRESS'
  | 'ABYSS_DROP'
  | 'BELL_TOWER'
  | 'ALTAR_DAIS'
  | 'MONTMARTRE_TERRACE'
  | 'ARCADE_WALL'
  | 'SKYBRIDGE'
  | 'STEAM_VENT'
  | 'HVAC_UNIT'
  | 'HELIPAD'
  | 'WATER_TOWER';

export interface WorldPropPlacement {
  id: string;
  kind: TargetPropKind | 'fizz_cooler';
  gx: number;
  gz: number;
  y: number;
  yaw?: number;
  label?: string;
  neonColor?: number;
}

export interface WorldLandmarkSpec {
  name: string;
  position: { x: number; y: number; z: number };
  flyInStart: { x: number; y: number; z: number };
  flyInLookAt: { x: number; y: number; z: number };
}

export interface WorldTemplateMetrics {
  innerCoverRadius: number;
  outerCircuitRadius: number;
  jumpableChannelWidth: number;
}

export interface MpBlueprintSpawn {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface WorldGridBlueprint {
  id: WorldId;
  title: string;
  subtitle: string;
  gridSize: number;
  tileSize: number;
  halfSize: number;
  tiles: readonly (readonly GridTileCode[])[];
  props: readonly WorldPropPlacement[];
  atmosphere: {
    skyColor: number;
    fogColor: number;
    fogDensity: number;
    sunColor: number;
    sunIntensity: number;
    hemiSky: number;
    hemiGround: number;
  };
  landmark?: WorldLandmarkSpec;
  templateMetrics?: WorldTemplateMetrics;
  teamSpawns?: {
    red: readonly MpBlueprintSpawn[];
    blue: readonly MpBlueprintSpawn[];
  };
  ffaSpawns?: readonly MpBlueprintSpawn[];
}

export interface PerimeterGateSpawn {
  pos: THREE.Vector3;
  edge: BorderEdge;
  inwardYaw: number;
}

export interface DistrictAnchor {
  pos: THREE.Vector3;
  district: DistrictId;
  kind: 'ground' | 'doorway' | 'balcony' | 'perch';
  bounds?: THREE.Box3;
}

export interface DistrictZone {
  id: DistrictId;
  label: string;
  center: THREE.Vector3;
  radius: number;
  bounds: THREE.Box3;
  adjacent: DistrictId[];
  anchors: DistrictAnchor[];
}

export interface ArenaBox {
  id: string;
  box: THREE.Box3;
  isBankWall: boolean;
  isLowProp: boolean;
  height: number;
  isFloor?: boolean;
  isWalkable?: boolean;
  isBridge?: boolean;
  isBouncePad?: boolean;
  bounceVelocity?: number;
  isWire?: boolean;
  isTavernSign?: boolean;
  isStreetBumper?: boolean;
  district?: DistrictId;
  targetPropKind?: TargetPropKind;
  targetPropId?: string;
}

export interface ColliderSet {
  /** Clean 90-degree flat wall meshes for predictable cork ricochets & LoS raycasts */
  bankWalls: THREE.Object3D[];
  /** All solid colliders (walls + pillars + props) for movement & LoS checks */
  moveColliders: THREE.Object3D[];
  /** Precomputed AABBs for fast, corner-safe cylinder-vs-AABB player & bot movement */
  arenaBoxes: ArenaBox[];
  /** Named neighborhood districts and spatial anchors */
  districts?: DistrictZone[];
  /** Outer perimeter gate spawns along N/S/E/W map borders */
  perimeterGates?: PerimeterGateSpawn[];
  /** Environmental hazard zones (canal water, metro updrafts, rooftop abyss) */
  hazardZones?: HazardZone[];
  /** World identifier for the active modular level */
  worldId?: WorldId;
  /** World half-size in meters for boundary clamping */
  halfSize?: number;
}

export interface LevelBlueprint {
  colliders: ColliderSet;
  spawnPoints: THREE.Vector3[];
  perimeterGates?: PerimeterGateSpawn[];
  getSafeSpawnPoint(avoidPositions: THREE.Vector3[], minDistance?: number): THREE.Vector3;
}

export interface ColliderUserData {
  isBankWall?: boolean;
  isLowProp?: boolean;
  isFloor?: boolean;
  colliderId?: string;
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
}

export function toColliderSet(input: ColliderSet | THREE.Object3D[]): ColliderSet {
  if (!Array.isArray(input)) {
    return input;
  }

  const bankWalls: THREE.Object3D[] = [];
  const moveColliders: THREE.Object3D[] = [];
  const arenaBoxes: ArenaBox[] = [];
  const size = new THREE.Vector3();

  for (let i = 0; i < input.length; i++) {
    const obj = input[i];
    if (!obj) {
      continue;
    }

    moveColliders.push(obj);

    const userData = (obj.userData ?? undefined) as ColliderUserData | undefined;
    obj.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(obj);

    if (box.isEmpty()) {
      if (userData?.isBankWall !== false) {
        bankWalls.push(obj);
      }
      continue;
    }

    box.getSize(size);
    const height = size.y;
    const isFloor = userData?.isFloor === true || (height < 0.05 && box.max.y <= 0.05);

    if (isFloor) {
      if (userData?.isBankWall !== false) {
        bankWalls.push(obj);
      }
      continue;
    }

    const isLowProp =
      typeof userData?.isLowProp === 'boolean' ? userData.isLowProp : height < 1.8;
    const isBankWall =
      typeof userData?.isBankWall === 'boolean' ? userData.isBankWall : !isLowProp;

    if (isBankWall) {
      bankWalls.push(obj);
    }

    arenaBoxes.push({
      id: obj.name || userData?.colliderId || `collider_${i}`,
      box,
      isBankWall,
      isLowProp,
      height,
      isFloor: userData?.isFloor,
      isWalkable: userData?.isWalkable,
      isBouncePad: userData?.isBouncePad,
      bounceVelocity: userData?.bounceVelocity,
      isWire: userData?.isWire,
      isTavernSign: userData?.isTavernSign,
      isStreetBumper: userData?.isStreetBumper,
      district: userData?.district,
      targetPropKind: userData?.targetPropKind,
      targetPropId: userData?.targetPropId,
    });
  }

  return {
    bankWalls,
    moveColliders,
    arenaBoxes,
  };
}
