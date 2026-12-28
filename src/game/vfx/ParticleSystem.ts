import * as THREE from 'three';
import { GameConfig } from '../config/GameConfig.js';
import type { IParticleSystem } from '../types/EffectsTypes.js';

const PARTICLE_KIND = {
  FEATHER: 0,
  CRUMB: 1,
  SPARK: 2,
  PUFF: 3,
  SHARD: 4,
} as const;

const RING_POOL_SIZE = 16;

interface RingSlot {
  active: boolean;
  age: number;
  maxLife: number;
  px: number;
  py: number;
  pz: number;
  startScale: number;
  endScale: number;
  rx: number;
  rz: number;
  colorHex: number;
  spawnOrder: number;
}

type ParticleKind = (typeof PARTICLE_KIND)[keyof typeof PARTICLE_KIND];

interface ParticleSlot {
  active: boolean;
  kind: ParticleKind;
  age: number;
  maxLife: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  avx: number;
  avy: number;
  avz: number;
  baseScaleX: number;
  baseScaleY: number;
  baseScaleZ: number;
  drag: number;
  gravity: number;
  bounce: number;
  spawnFloorY: number;
  flutterAmp: number;
  flutterFreq: number;
  flutterPhase: number;
  colorHex: number;
  spawnOrder: number;
}

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};
const SNOW_MAX_FLAKES = 140;
const SNOW_HALF_EXTENT_XZ = 18;
const SNOW_HEIGHT_SPAN = 14;

interface SnowFlakeSlot {
  ox: number;
  oy: number;
  oz: number;
  fallSpeed: number;
  swirlFreq: number;
  swirlAmp: number;
  phase: number;
  scale: number;
  colorHex: number;
}

function createFeatherGeometry(): THREE.BufferGeometry {
  // 6-vertex tapered double-sided diamond blade with subtle camber along Z
  const positions = new Float32Array([
    0.0, 0.13, 0.01,    // 0: tip
    -0.055, 0.02, -0.01, // 1: left upper
    0.0, 0.02, 0.016,   // 2: center spine
    0.055, 0.02, -0.01, // 3: right upper
    -0.032, -0.09, 0.0, // 4: left lower
    0.032, -0.09, 0.0,  // 5: right lower
    0.0, -0.14, 0.008,  // 6: quill base
  ]);

  const indices = [
    0, 1, 2,
    0, 2, 3,
    1, 4, 2,
    2, 4, 6,
    2, 5, 3,
    2, 6, 5,
  ];

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createSlot(): ParticleSlot {
  return {
    active: false,
    kind: PARTICLE_KIND.FEATHER,
    age: 0,
    maxLife: 1,
    px: 0,
    py: 0,
    pz: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    avx: 0,
    avy: 0,
    avz: 0,
    baseScaleX: 1,
    baseScaleY: 1,
    baseScaleZ: 1,
    drag: 0,
    gravity: 0,
    bounce: 0,
    spawnFloorY: 0.03,
    flutterAmp: 0,
    flutterFreq: 0,
    flutterPhase: 0,
    colorHex: 0xffffff,
    spawnOrder: 0,
  };
}

function createRingSlot(): RingSlot {
  return {
    active: false,
    age: 0,
    maxLife: 0.4,
    px: 0,
    py: 0,
    pz: 0,
    startScale: 0.5,
    endScale: 5.0,
    rx: 0,
    rz: 0,
    colorHex: 0xffd700,
    spawnOrder: 0,
  };
}

const DEFAULT_MAX_ACTIVE_PARTICLES = 420;

export class ParticleSystem implements IParticleSystem {
  private readonly scene: THREE.Scene;
  private readonly maxParticles: number;
  private readonly slots: ParticleSlot[];
  private allocCursor: number = 0;
  private nextSpawnSeq: number = 0;
  private disposed: boolean = false;

  private readonly featherMesh: THREE.InstancedMesh;
  private readonly crumbMesh: THREE.InstancedMesh;
  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly puffMesh: THREE.InstancedMesh;
  private readonly shardMesh: THREE.InstancedMesh;
  private readonly ringMesh: THREE.InstancedMesh;
  private readonly snowMesh: THREE.InstancedMesh;
  private readonly meshes: readonly THREE.InstancedMesh[];
  private readonly kindCounts = new Int32Array(5);
  private readonly ringSlots: RingSlot[];
  private ringAllocCursor: number = 0;
  private nextRingSpawnSeq: number = 0;
  private readonly snowFlakes: SnowFlakeSlot[] = [];
  private snowIntensity: number = 0;
  private snowClock: number = 0;
  private cachedCamera: THREE.Object3D | null = null;

  // Pre-allocated scratch math objects (zero hot-loop allocations)
  private readonly _pos = new THREE.Vector3();
  private readonly _dir = new THREE.Vector3();
  private readonly _up = new THREE.Vector3(0, 1, 0);
  private readonly _helperAxis = new THREE.Vector3();
  private readonly _tangent = new THREE.Vector3();
  private readonly _bitangent = new THREE.Vector3();
  private readonly _scale = new THREE.Vector3();
  private readonly _quat = new THREE.Quaternion();
  private readonly _euler = new THREE.Euler();
  private readonly _mat = new THREE.Matrix4();
  private readonly _color = new THREE.Color();

  constructor(
    scene: THREE.Scene,
    maxParticles: number = Math.max(
      DEFAULT_MAX_ACTIVE_PARTICLES,
      GameConfig.vfx.maxActiveParticles
    )
  ) {
    this.scene = scene;
    const defaultBudget = Math.max(
      DEFAULT_MAX_ACTIVE_PARTICLES,
      GameConfig.vfx.maxActiveParticles
    );
    const requested = Number.isFinite(maxParticles)
      ? Math.max(1, Math.floor(maxParticles))
      : defaultBudget;
    this.maxParticles =
      requested === GameConfig.vfx.maxActiveParticles &&
      requested < DEFAULT_MAX_ACTIVE_PARTICLES
        ? DEFAULT_MAX_ACTIVE_PARTICLES
        : requested;

    this.slots = new Array<ParticleSlot>(this.maxParticles);
    for (let i = 0; i < this.maxParticles; i++) {
      this.slots[i] = createSlot();
    }

    // 1. Feathers (cambered diamond blades)
    const featherGeo = createFeatherGeometry();
    const featherMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
    });
    this.featherMesh = this.createInstancedMesh(featherGeo, featherMat);

    // 2. Breadcrumbs (crunchy dodecahedra)
    const crumbGeo = new THREE.DodecahedronGeometry(0.055, 0);
    const crumbMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.crumbMesh = this.createInstancedMesh(crumbGeo, crumbMat);

    // 3. Sparks (elongated velocity-aligned streaks, self-lit)
    const sparkGeo = new THREE.OctahedronGeometry(0.045, 0);
    sparkGeo.scale(0.55, 2.2, 0.55);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.sparkMesh = this.createInstancedMesh(sparkGeo, sparkMat);

    // 4. Muzzle / Dust Puffs (soft low-poly icosahedra)
    const puffGeo = new THREE.IcosahedronGeometry(0.085, 0);
    const puffMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.puffMesh = this.createInstancedMesh(puffGeo, puffMat);

    // 5. Faceted translucent crystal shards (ice shatter bursts)
    const shardGeo = new THREE.OctahedronGeometry(0.085, 0);
    shardGeo.scale(0.65, 1.8, 0.52);
    const shardMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.45,
      flatShading: true,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.shardMesh = this.createInstancedMesh(shardGeo, shardMat);

    this.meshes = [
      this.featherMesh,
      this.crumbMesh,
      this.sparkMesh,
      this.puffMesh,
      this.shardMesh,
    ];

    for (let i = 0; i < this.meshes.length; i++) {
      this.scene.add(this.meshes[i]);
    }

    // 6. Pooled expanding radiant halo / flash rings
    const ringGeo = new THREE.RingGeometry(0.65, 1.0, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ringMesh = new THREE.InstancedMesh(ringGeo, ringMat, RING_POOL_SIZE);
    this.ringMesh.frustumCulled = false;
    this.ringMesh.castShadow = false;
    this.ringMesh.receiveShadow = false;
    this.ringMesh.raycast = NOOP_RAYCAST;
    this.ringMesh.count = 0;

    this.ringSlots = new Array<RingSlot>(RING_POOL_SIZE);
    this._color.setHex(0xffffff);
    this._mat.makeScale(0, 0, 0);
    for (let i = 0; i < RING_POOL_SIZE; i++) {
      this.ringSlots[i] = createRingSlot();
      this.ringMesh.setColorAt(i, this._color);
      this.ringMesh.setMatrixAt(i, this._mat);
    }
    if (this.ringMesh.instanceColor) {
      this.ringMesh.instanceColor.needsUpdate = true;
    }
    this.ringMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.ringMesh);

    // 5. Dedicated lightweight ambient snowstorm mesh (independent of combat pool)
    const snowGeo = new THREE.IcosahedronGeometry(0.055, 0);
    const snowMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    this.snowMesh = new THREE.InstancedMesh(snowGeo, snowMat, SNOW_MAX_FLAKES);
    this.snowMesh.frustumCulled = false;
    this.snowMesh.castShadow = false;
    this.snowMesh.receiveShadow = false;
    this.snowMesh.raycast = NOOP_RAYCAST;
    this.snowMesh.visible = false;
    this.snowMesh.count = 0;

    const snowPalette = [0xffffff, 0xf0f9ff, 0xe0f2fe, 0xbae6fd];
    this._mat.makeScale(0, 0, 0);
    for (let i = 0; i < SNOW_MAX_FLAKES; i++) {
      const colorHex = snowPalette[i % snowPalette.length];
      this.snowFlakes.push({
        ox: (Math.random() - 0.5) * SNOW_HALF_EXTENT_XZ * 2,
        oy: Math.random() * SNOW_HEIGHT_SPAN,
        oz: (Math.random() - 0.5) * SNOW_HALF_EXTENT_XZ * 2,
        fallSpeed: 0.75 + Math.random() * 0.7,
        swirlFreq: 1.3 + Math.random() * 1.8,
        swirlAmp: 0.4 + Math.random() * 0.9,
        phase: Math.random() * Math.PI * 2,
        scale: 0.65 + Math.random() * 0.75,
        colorHex,
      });
      this._color.setHex(colorHex);
      this.snowMesh.setColorAt(i, this._color);
      this.snowMesh.setMatrixAt(i, this._mat);
    }
    if (this.snowMesh.instanceColor) {
      this.snowMesh.instanceColor.needsUpdate = true;
    }
    this.snowMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.snowMesh);
  }

  private createInstancedMesh(
    geometry: THREE.BufferGeometry,
    material: THREE.Material
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, this.maxParticles);
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.raycast = NOOP_RAYCAST;

    this._color.setHex(0xffffff);
    this._mat.makeScale(0, 0, 0);
    for (let i = 0; i < this.maxParticles; i++) {
      mesh.setColorAt(i, this._color);
      mesh.setMatrixAt(i, this._mat);
    }
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.count = 0;
    return mesh;
  }

  private allocateSlot(): ParticleSlot {
    for (let checked = 0; checked < this.maxParticles; checked++) {
      const idx = (this.allocCursor + checked) % this.maxParticles;
      const candidate = this.slots[idx];
      if (!candidate.active) {
        this.allocCursor = (idx + 1) % this.maxParticles;
        candidate.spawnOrder = this.nextSpawnSeq++;
        return candidate;
      }
    }

    // Pool full: evict oldest normalized-age slot (FIFO tie-break via spawnOrder)
    let oldestIdx = this.allocCursor;
    let maxNormAge = -1;
    let oldestSpawnOrder = Infinity;
    for (let checked = 0; checked < this.maxParticles; checked++) {
      const idx = (this.allocCursor + checked) % this.maxParticles;
      const s = this.slots[idx];
      const normAge = s.maxLife > 0 ? s.age / s.maxLife : 1;
      if (
        normAge > maxNormAge ||
        (normAge === maxNormAge && s.spawnOrder < oldestSpawnOrder)
      ) {
        maxNormAge = normAge;
        oldestSpawnOrder = s.spawnOrder;
        oldestIdx = idx;
      }
    }
    this.allocCursor = (oldestIdx + 1) % this.maxParticles;
    const evicted = this.slots[oldestIdx];
    evicted.spawnOrder = this.nextSpawnSeq++;
    return evicted;
  }

  private allocateRingSlot(): RingSlot {
    for (let checked = 0; checked < RING_POOL_SIZE; checked++) {
      const idx = (this.ringAllocCursor + checked) % RING_POOL_SIZE;
      const candidate = this.ringSlots[idx];
      if (!candidate.active) {
        this.ringAllocCursor = (idx + 1) % RING_POOL_SIZE;
        candidate.spawnOrder = this.nextRingSpawnSeq++;
        return candidate;
      }
    }

    let oldestIdx = this.ringAllocCursor;
    let maxNormAge = -1;
    let oldestSpawnOrder = Infinity;
    for (let checked = 0; checked < RING_POOL_SIZE; checked++) {
      const idx = (this.ringAllocCursor + checked) % RING_POOL_SIZE;
      const s = this.ringSlots[idx];
      const normAge = s.maxLife > 0 ? s.age / s.maxLife : 1;
      if (
        normAge > maxNormAge ||
        (normAge === maxNormAge && s.spawnOrder < oldestSpawnOrder)
      ) {
        maxNormAge = normAge;
        oldestSpawnOrder = s.spawnOrder;
        oldestIdx = idx;
      }
    }
    this.ringAllocCursor = (oldestIdx + 1) % RING_POOL_SIZE;
    const evicted = this.ringSlots[oldestIdx];
    evicted.spawnOrder = this.nextRingSpawnSeq++;
    return evicted;
  }

  private spawnRing(
    pos: THREE.Vector3,
    startScale: number,
    endScale: number,
    maxLife: number,
    colorHex: number,
    rx: number = 0,
    rz: number = 0
  ): void {
    const ring = this.allocateRingSlot();
    ring.active = true;
    ring.age = 0;
    ring.maxLife = maxLife;
    ring.px = pos.x;
    ring.py = pos.y;
    ring.pz = pos.z;
    ring.startScale = startScale;
    ring.endScale = endScale;
    ring.rx = rx;
    ring.rz = rz;
    ring.colorHex = colorHex;
  }

  private buildBasisFromDirection(dir: THREE.Vector3): void {
    if (Math.abs(dir.y) > 0.9) {
      this._helperAxis.set(1, 0, 0);
    } else {
      this._helperAxis.set(0, 1, 0);
    }
    this._tangent.crossVectors(dir, this._helperAxis).normalize();
    this._bitangent.crossVectors(dir, this._tangent).normalize();
  }

  private computeSpawnFloorY(spawnY: number, clearance: number = 0.03): number {
    if (!Number.isFinite(spawnY) || spawnY <= 1.45) {
      return clearance;
    }
    return Math.max(clearance, spawnY - 0.9);
  }

  public emitFeatherBurst(
    position: THREE.Vector3,
    count: number = 14,
    tint?: number
  ): void {
    if (this.disposed || !Number.isFinite(count) || count <= 0) return;

    const palette = GameConfig.colors.featherColors;
    const popPalette = [0xffd32a, 0xff8a5b, 0x38bdf8, 0xfff3c4];
    const n = Math.min(Math.floor(count), this.maxParticles);

    for (let i = 0; i < n; i++) {
      const slot = this.allocateSlot();
      const angle = Math.random() * Math.PI * 2;
      const horizSpeed = 3.4 + Math.random() * 4.8;

      slot.active = true;
      slot.kind = PARTICLE_KIND.FEATHER;
      slot.age = 0;
      slot.maxLife = 0.95 + Math.random() * 0.5;
      slot.px = position.x + (Math.random() - 0.5) * 0.28;
      slot.py = position.y + (Math.random() - 0.5) * 0.28;
      slot.pz = position.z + (Math.random() - 0.5) * 0.28;
      slot.vx = Math.cos(angle) * horizSpeed;
      slot.vy = 3.0 + Math.random() * 4.0;
      slot.vz = Math.sin(angle) * horizSpeed;
      slot.rx = Math.random() * Math.PI * 2;
      slot.ry = Math.random() * Math.PI * 2;
      slot.rz = Math.random() * Math.PI * 2;
      slot.avx = (Math.random() - 0.5) * 6.5;
      slot.avy = (Math.random() - 0.5) * 7.5;
      slot.avz = (Math.random() - 0.5) * 6.5;
      const s = 1.0 + Math.random() * 0.72;
      slot.baseScaleX = s;
      slot.baseScaleY = s;
      slot.baseScaleZ = s;
      slot.drag = 3.4;
      slot.gravity = 2.9;
      slot.bounce = 0;
      slot.spawnFloorY = this.computeSpawnFloorY(position.y, 0.03);
      slot.flutterAmp = 3.0 + Math.random() * 1.9;
      slot.flutterFreq = 7.5 + Math.random() * 4.5;
      slot.flutterPhase = Math.random() * Math.PI * 2;

      if (tint !== undefined && Math.random() < 0.65) {
        slot.colorHex = tint;
      } else if (n >= 12 && Math.random() < 0.35) {
        slot.colorHex = popPalette[Math.floor(Math.random() * popPalette.length)];
      } else {
        slot.colorHex = palette[Math.floor(Math.random() * palette.length)];
      }
    }

    // Add bright gold/confetti pop sparks on kill-scale feather bursts
    if (n >= 12) {
      const confettiCount = Math.min(6, Math.floor(n * 0.32));
      for (let i = 0; i < confettiCount; i++) {
        const slot = this.allocateSlot();
        const theta = (i / confettiCount) * Math.PI * 2 + Math.random() * 0.4;
        const speed = 5.2 + Math.random() * 5.2;

        slot.active = true;
        slot.kind = PARTICLE_KIND.SPARK;
        slot.age = 0;
        slot.maxLife = 0.24 + Math.random() * 0.14;
        slot.px = position.x + (Math.random() - 0.5) * 0.18;
        slot.py = position.y + (Math.random() - 0.5) * 0.18;
        slot.pz = position.z + (Math.random() - 0.5) * 0.18;
        slot.vx = Math.cos(theta) * speed;
        slot.vy = 2.6 + Math.random() * 3.8;
        slot.vz = Math.sin(theta) * speed;
        slot.rx = 0;
        slot.ry = 0;
        slot.rz = 0;
        slot.avx = 0;
        slot.avy = 0;
        slot.avz = 0;
        const s = 1.05 + Math.random() * 0.55;
        slot.baseScaleX = s;
        slot.baseScaleY = s * 1.25;
        slot.baseScaleZ = s;
        slot.drag = 2.5;
        slot.gravity = 7.5;
        slot.bounce = 0;
        slot.flutterAmp = 0;
        slot.flutterFreq = 0;
        slot.flutterPhase = 0;
        slot.colorHex = popPalette[i % popPalette.length];
      }
    }
  }

  public emitBreadcrumbBurst(position: THREE.Vector3, count: number = 12): void {
    if (this.disposed || !Number.isFinite(count) || count <= 0) return;

    const n = Math.min(Math.floor(count), this.maxParticles);
    const baseHex = GameConfig.colors.breadcrumbColor;

    for (let i = 0; i < n; i++) {
      const slot = this.allocateSlot();
      const angle = Math.random() * Math.PI * 2;
      const horizSpeed = 4.0 + Math.random() * 4.8;

      slot.active = true;
      slot.kind = PARTICLE_KIND.CRUMB;
      slot.age = 0;
      slot.maxLife = 0.58 + Math.random() * 0.34;
      slot.px = position.x + (Math.random() - 0.5) * 0.18;
      slot.py = position.y + (Math.random() - 0.5) * 0.18;
      slot.pz = position.z + (Math.random() - 0.5) * 0.18;
      slot.vx = Math.cos(angle) * horizSpeed;
      slot.vy = 2.8 + Math.random() * 3.4;
      slot.vz = Math.sin(angle) * horizSpeed;
      slot.rx = Math.random() * Math.PI * 2;
      slot.ry = Math.random() * Math.PI * 2;
      slot.rz = Math.random() * Math.PI * 2;
      const signX = Math.random() < 0.5 ? -1 : 1;
      const signY = Math.random() < 0.5 ? -1 : 1;
      slot.avx = signX * (6.5 + Math.random() * 9.0);
      slot.avy = signY * (6.5 + Math.random() * 9.0);
      slot.avz = (Math.random() - 0.5) * 14.0;
      const s = 0.85 + Math.random() * 0.72;
      slot.baseScaleX = s;
      slot.baseScaleY = s;
      slot.baseScaleZ = s;
      slot.drag = 1.15;
      slot.gravity = 18.5;
      slot.bounce = 0.45;
      slot.spawnFloorY = this.computeSpawnFloorY(position.y, 0.04);
      slot.flutterAmp = 0;
      slot.flutterFreq = 0;
      slot.flutterPhase = 0;

      if (Math.random() < 0.25) {
        slot.colorHex = 0xffd32a;
      } else {
        const shade = 0.9 + Math.random() * 0.25;
        this._color.setHex(baseHex).multiplyScalar(shade);
        slot.colorHex = this._color.getHex();
      }
    }
  }

  public emitBounceSpark(
    position: THREE.Vector3,
    normal: THREE.Vector3,
    bounceIndex: number
  ): void {
    if (this.disposed) return;

    const idx = Math.max(1, Math.min(3, Math.round(bounceIndex)));
    if (normal.lengthSq() > 1e-6) {
      this._dir.copy(normal).normalize();
    } else {
      this._dir.set(0, 1, 0);
    }
    this.buildBasisFromDirection(this._dir);

    // 1. Velocity-aligned sparks strictly into the reflection hemisphere
    const sparkCount = 5 + idx * 2;
    for (let i = 0; i < sparkCount; i++) {
      const slot = this.allocateSlot();
      const normalWeight = 0.25 + Math.random() * 0.75;
      const spreadPhi = Math.random() * Math.PI * 2;
      const lateralWeight = Math.sqrt(Math.max(0, 1 - normalWeight * normalWeight));
      const cosPhi = Math.cos(spreadPhi) * lateralWeight;
      const sinPhi = Math.sin(spreadPhi) * lateralWeight;
      const speed = 5.5 + idx * 1.4 + Math.random() * (4.0 + idx * 0.4);

      slot.active = true;
      slot.kind = PARTICLE_KIND.SPARK;
      slot.age = 0;
      slot.maxLife = 0.18 + Math.random() * 0.1;
      slot.px = position.x + this._dir.x * 0.02;
      slot.py = position.y + this._dir.y * 0.02;
      slot.pz = position.z + this._dir.z * 0.02;
      slot.vx =
        (this._dir.x * normalWeight +
          this._tangent.x * cosPhi +
          this._bitangent.x * sinPhi) *
        speed;
      slot.vy =
        (this._dir.y * normalWeight +
          this._tangent.y * cosPhi +
          this._bitangent.y * sinPhi) *
        speed;
      slot.vz =
        (this._dir.z * normalWeight +
          this._tangent.z * cosPhi +
          this._bitangent.z * sinPhi) *
        speed;
      slot.rx = 0;
      slot.ry = 0;
      slot.rz = 0;
      slot.avx = 0;
      slot.avy = 0;
      slot.avz = 0;
      const s = 0.75 + Math.random() * 0.5;
      slot.baseScaleX = s;
      slot.baseScaleY = s;
      slot.baseScaleZ = s;
      slot.drag = 3.2;
      slot.gravity = 14.0;
      slot.bounce = 0;
      slot.flutterAmp = 0;
      slot.flutterFreq = 0;
      slot.flutterPhase = 0;
      slot.colorHex =
        Math.random() < 0.7 ? GameConfig.colors.sparkColor : 0xff9f1a;
    }

    // 2. Light dust puffs drifting out along wall normal
    const puffCount = 2 + idx;
    for (let i = 0; i < puffCount; i++) {
      const slot = this.allocateSlot();
      const spreadPhi = Math.random() * Math.PI * 2;
      const lat = 0.25 + Math.random() * 0.35;
      const cosPhi = Math.cos(spreadPhi) * lat;
      const sinPhi = Math.sin(spreadPhi) * lat;
      const speed = 1.2 + Math.random() * 1.6;

      slot.active = true;
      slot.kind = PARTICLE_KIND.PUFF;
      slot.age = 0;
      slot.maxLife = 0.2 + Math.random() * 0.12;
      slot.px = position.x + this._dir.x * 0.03;
      slot.py = position.y + this._dir.y * 0.03;
      slot.pz = position.z + this._dir.z * 0.03;
      slot.vx =
        (this._dir.x + this._tangent.x * cosPhi + this._bitangent.x * sinPhi) *
        speed;
      slot.vy =
        (this._dir.y + this._tangent.y * cosPhi + this._bitangent.y * sinPhi) *
        speed;
      slot.vz =
        (this._dir.z + this._tangent.z * cosPhi + this._bitangent.z * sinPhi) *
        speed;
      slot.rx = Math.random() * Math.PI;
      slot.ry = Math.random() * Math.PI;
      slot.rz = 0;
      slot.avx = (Math.random() - 0.5) * 3.0;
      slot.avy = (Math.random() - 0.5) * 3.0;
      slot.avz = 0;
      const s = 0.65 + Math.random() * 0.45;
      slot.baseScaleX = s;
      slot.baseScaleY = s;
      slot.baseScaleZ = s;
      slot.drag = 5.5;
      slot.gravity = -0.6;
      slot.bounce = 0;
      slot.flutterAmp = 0;
      slot.flutterFreq = 0;
      slot.flutterPhase = 0;
      slot.colorHex = GameConfig.colors.muzzleColor;
    }
  }

  public emitMuzzlePuff(position: THREE.Vector3, direction: THREE.Vector3): void {
    if (this.disposed) return;

    if (direction.lengthSq() > 1e-6) {
      this._dir.copy(direction).normalize();
    } else {
      this._dir.set(0, 0, -1);
    }
    this.buildBasisFromDirection(this._dir);

    // 1. Warm uncork puffs in ~22 deg forward cone
    const puffMaxTan = Math.tan((22 * Math.PI) / 180);
    for (let i = 0; i < 6; i++) {
      const slot = this.allocateSlot();
      const phi = Math.random() * Math.PI * 2;
      const rad = Math.random() * puffMaxTan;
      const cosPhi = Math.cos(phi) * rad;
      const sinPhi = Math.sin(phi) * rad;
      const speed = 4.0 + Math.random() * 3.5;

      slot.active = true;
      slot.kind = PARTICLE_KIND.PUFF;
      slot.age = 0;
      slot.maxLife = 0.16 + Math.random() * 0.08;
      slot.px = position.x;
      slot.py = position.y;
      slot.pz = position.z;
      slot.vx =
        (this._dir.x + this._tangent.x * cosPhi + this._bitangent.x * sinPhi) *
        speed;
      slot.vy =
        (this._dir.y + this._tangent.y * cosPhi + this._bitangent.y * sinPhi) *
        speed;
      slot.vz =
        (this._dir.z + this._tangent.z * cosPhi + this._bitangent.z * sinPhi) *
        speed;
      slot.rx = Math.random() * Math.PI;
      slot.ry = Math.random() * Math.PI;
      slot.rz = Math.random() * Math.PI;
      slot.avx = (Math.random() - 0.5) * 4.0;
      slot.avy = (Math.random() - 0.5) * 4.0;
      slot.avz = 0;
      const s = 0.75 + Math.random() * 0.45;
      slot.baseScaleX = s;
      slot.baseScaleY = s;
      slot.baseScaleZ = s;
      slot.drag = 7.5;
      slot.gravity = -0.8;
      slot.bounce = 0;
      slot.flutterAmp = 0;
      slot.flutterFreq = 0;
      slot.flutterPhase = 0;
      slot.colorHex = GameConfig.colors.muzzleColor;
    }

    // 2. Tiny cork-crumb specks in ~16 deg forward cone
    const crumbMaxTan = Math.tan((16 * Math.PI) / 180);
    for (let i = 0; i < 3; i++) {
      const slot = this.allocateSlot();
      const phi = Math.random() * Math.PI * 2;
      const rad = Math.random() * crumbMaxTan;
      const cosPhi = Math.cos(phi) * rad;
      const sinPhi = Math.sin(phi) * rad;
      const speed = 6.5 + Math.random() * 4.0;

      slot.active = true;
      slot.kind = PARTICLE_KIND.CRUMB;
      slot.age = 0;
      slot.maxLife = 0.22 + Math.random() * 0.1;
      slot.px = position.x;
      slot.py = position.y;
      slot.pz = position.z;
      slot.vx =
        (this._dir.x + this._tangent.x * cosPhi + this._bitangent.x * sinPhi) *
        speed;
      slot.vy =
        (this._dir.y + this._tangent.y * cosPhi + this._bitangent.y * sinPhi) *
        speed;
      slot.vz =
        (this._dir.z + this._tangent.z * cosPhi + this._bitangent.z * sinPhi) *
        speed;
      slot.rx = Math.random() * Math.PI * 2;
      slot.ry = Math.random() * Math.PI * 2;
      slot.rz = Math.random() * Math.PI * 2;
      slot.avx = (Math.random() - 0.5) * 14.0;
      slot.avy = (Math.random() - 0.5) * 14.0;
      slot.avz = (Math.random() - 0.5) * 14.0;
      const s = 0.45 + Math.random() * 0.3;
      slot.baseScaleX = s;
      slot.baseScaleY = s;
      slot.baseScaleZ = s;
      slot.drag = 2.5;
      slot.gravity = 12.0;
      slot.bounce = 0.3;
      slot.spawnFloorY = this.computeSpawnFloorY(position.y, 0.04);
      slot.flutterAmp = 0;
      slot.flutterFreq = 0;
      slot.flutterPhase = 0;
      slot.colorHex = GameConfig.colors.breadcrumbColor;
    }
  }

  public setSnowIntensity(intensity: number): void {
    const clamped = Number.isFinite(intensity)
      ? Math.max(0, Math.min(1, intensity))
      : 0;
    this.snowIntensity = clamped;
    if (clamped <= 0.01) {
      this.snowMesh.visible = false;
      this.snowMesh.count = 0;
    }
  }

  public emitFrostBurst(position: THREE.Vector3, count: number = 18): void {
    if (this.disposed || !Number.isFinite(count) || count <= 0) return;

    const total = Math.min(Math.floor(count), this.maxParticles);
    const shardCount = Math.max(1, Math.round(total * 0.68));
    const mistCount = Math.max(0, total - shardCount);
    const frostPalette = [0x38bdf8, 0x7dd3fc, 0xe0f2fe, 0xffffff];

    for (let i = 0; i < shardCount; i++) {
      const slot = this.allocateSlot();
      const theta = Math.random() * Math.PI * 2;
      const elev = -0.2 + Math.random() * 1.1;
      const speed = 5.0 + Math.random() * 6.5;

      slot.active = true;
      slot.kind = PARTICLE_KIND.SPARK;
      slot.age = 0;
      slot.maxLife = 0.28 + Math.random() * 0.22;
      slot.px = position.x + (Math.random() - 0.5) * 0.2;
      slot.py = position.y + (Math.random() - 0.5) * 0.2;
      slot.pz = position.z + (Math.random() - 0.5) * 0.2;
      slot.vx = Math.cos(theta) * speed;
      slot.vy = Math.sin(elev) * speed + 1.8;
      slot.vz = Math.sin(theta) * speed;
      slot.rx = 0;
      slot.ry = 0;
      slot.rz = 0;
      slot.avx = 0;
      slot.avy = 0;
      slot.avz = 0;
      const s = 0.9 + Math.random() * 0.65;
      slot.baseScaleX = s;
      slot.baseScaleY = s;
      slot.baseScaleZ = s;
      slot.drag = 2.4;
      slot.gravity = 9.5;
      slot.bounce = 0;
      slot.flutterAmp = 0;
      slot.flutterFreq = 0;
      slot.flutterPhase = 0;
      slot.colorHex = frostPalette[i % frostPalette.length];
    }

    for (let i = 0; i < mistCount; i++) {
      const slot = this.allocateSlot();
      const theta = Math.random() * Math.PI * 2;
      const speed = 1.6 + Math.random() * 2.8;

      slot.active = true;
      slot.kind = PARTICLE_KIND.PUFF;
      slot.age = 0;
      slot.maxLife = 0.35 + Math.random() * 0.22;
      slot.px = position.x + (Math.random() - 0.5) * 0.28;
      slot.py = position.y + (Math.random() - 0.5) * 0.2;
      slot.pz = position.z + (Math.random() - 0.5) * 0.28;
      slot.vx = Math.cos(theta) * speed;
      slot.vy = 0.8 + Math.random() * 1.8;
      slot.vz = Math.sin(theta) * speed;
      slot.rx = Math.random() * Math.PI;
      slot.ry = Math.random() * Math.PI;
      slot.rz = 0;
      slot.avx = (Math.random() - 0.5) * 3.0;
      slot.avy = (Math.random() - 0.5) * 3.0;
      slot.avz = 0;
      const s = 0.85 + Math.random() * 0.65;
      slot.baseScaleX = s;
      slot.baseScaleY = s;
      slot.baseScaleZ = s;
      slot.drag = 4.2;
      slot.gravity = -0.4;
      slot.bounce = 0;
      slot.flutterAmp = 0;
      slot.flutterFreq = 0;
      slot.flutterPhase = 0;
      slot.colorHex = i % 2 === 0 ? 0xe0f2fe : 0xbae6fd;
    }
  }

  public emitGoldProcBurst(position: THREE.Vector3, _label?: string): void {
    if (this.disposed) return;

    const goldPalette = [0xffd32a, 0xfef08a, 0xf59e0b, 0xffffff];
    for (let i = 0; i < 14; i++) {
      const slot = this.allocateSlot();
      const theta = (i / 14) * Math.PI * 2 + Math.random() * 0.25;
      const speed = 4.5 + Math.random() * 4.5;

      slot.active = true;
      slot.kind = PARTICLE_KIND.SPARK;
      slot.age = 0;
      slot.maxLife = 0.24 + Math.random() * 0.16;
      slot.px = position.x + (Math.random() - 0.5) * 0.16;
      slot.py = position.y + (Math.random() - 0.5) * 0.16;
      slot.pz = position.z + (Math.random() - 0.5) * 0.16;
      slot.vx = Math.cos(theta) * speed;
      slot.vy = 1.6 + Math.random() * 3.6;
      slot.vz = Math.sin(theta) * speed;
      slot.rx = 0;
      slot.ry = 0;
      slot.rz = 0;
      slot.avx = 0;
      slot.avy = 0;
      slot.avz = 0;
      const s = 0.95 + Math.random() * 0.5;
      slot.baseScaleX = s;
      slot.baseScaleY = s;
      slot.baseScaleZ = s;
      slot.drag = 2.8;
      slot.gravity = 7.5;
      slot.bounce = 0;
      slot.flutterAmp = 0;
      slot.flutterFreq = 0;
      slot.flutterPhase = 0;
      slot.colorHex = goldPalette[i % goldPalette.length];
    }

    for (let i = 0; i < 5; i++) {
      const slot = this.allocateSlot();
      const theta = Math.random() * Math.PI * 2;
      const speed = 2.0 + Math.random() * 2.2;

      slot.active = true;
      slot.kind = PARTICLE_KIND.FEATHER;
      slot.age = 0;
      slot.maxLife = 0.65 + Math.random() * 0.25;
      slot.px = position.x;
      slot.py = position.y;
      slot.pz = position.z;
      slot.vx = Math.cos(theta) * speed;
      slot.vy = 2.4 + Math.random() * 1.8;
      slot.vz = Math.sin(theta) * speed;
      slot.rx = Math.random() * Math.PI * 2;
      slot.ry = Math.random() * Math.PI * 2;
      slot.rz = Math.random() * Math.PI * 2;
      slot.avx = (Math.random() - 0.5) * 6.0;
      slot.avy = (Math.random() - 0.5) * 6.0;
      slot.avz = (Math.random() - 0.5) * 6.0;
      const s = 0.75 + Math.random() * 0.35;
      slot.baseScaleX = s;
      slot.baseScaleY = s;
      slot.baseScaleZ = s;
      slot.drag = 3.5;
      slot.gravity = 2.2;
      slot.bounce = 0;
      slot.spawnFloorY = this.computeSpawnFloorY(position.y, 0.03);
      slot.flutterAmp = 2.2;
      slot.flutterFreq = 8.0;
      slot.flutterPhase = Math.random() * Math.PI * 2;
      slot.colorHex = i % 2 === 0 ? 0xffd32a : 0xfef08a;
    }
  }

  public spawnIceShatter(pos: THREE.Vector3): void {
    if (this.disposed) return;

    const shardPalette = [0x22d3ee, 0x38bdf8, 0x7dd3fc, 0xa5f3fc, 0xe0f2fe];
    const shardCount = 16;

    for (let i = 0; i < shardCount; i++) {
      const slot = this.allocateSlot();
      const theta = (i / shardCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const elev = 0.1 + Math.random() * 0.85;
      const horizSpeed = 4.6 + Math.random() * 5.8;

      slot.active = true;
      slot.kind = PARTICLE_KIND.SHARD;
      slot.age = 0;
      slot.maxLife = 0.42 + Math.random() * 0.24;
      slot.px = pos.x + (Math.random() - 0.5) * 0.24;
      slot.py = pos.y + (Math.random() - 0.5) * 0.2;
      slot.pz = pos.z + (Math.random() - 0.5) * 0.24;
      slot.vx = Math.cos(theta) * horizSpeed;
      slot.vy = Math.sin(elev) * horizSpeed + 1.6;
      slot.vz = Math.sin(theta) * horizSpeed;
      slot.rx = Math.random() * Math.PI * 2;
      slot.ry = Math.random() * Math.PI * 2;
      slot.rz = Math.random() * Math.PI * 2;
      slot.avx = (Math.random() - 0.5) * 14.0;
      slot.avy = (Math.random() - 0.5) * 14.0;
      slot.avz = (Math.random() - 0.5) * 14.0;
      const s = 0.9 + Math.random() * 0.7;
      slot.baseScaleX = s;
      slot.baseScaleY = s;
      slot.baseScaleZ = s;
      slot.drag = 2.1;
      slot.gravity = 13.5;
      slot.bounce = 0.32;
      slot.spawnFloorY = this.computeSpawnFloorY(pos.y, 0.04);
      slot.flutterAmp = 0;
      slot.flutterFreq = 0;
      slot.flutterPhase = 0;
      slot.colorHex = shardPalette[i % shardPalette.length];
    }

    for (let i = 0; i < 6; i++) {
      const slot = this.allocateSlot();
      const theta = Math.random() * Math.PI * 2;
      const speed = 1.4 + Math.random() * 2.6;

      slot.active = true;
      slot.kind = PARTICLE_KIND.PUFF;
      slot.age = 0;
      slot.maxLife = 0.36 + Math.random() * 0.2;
      slot.px = pos.x + (Math.random() - 0.5) * 0.3;
      slot.py = pos.y + (Math.random() - 0.5) * 0.22;
      slot.pz = pos.z + (Math.random() - 0.5) * 0.3;
      slot.vx = Math.cos(theta) * speed;
      slot.vy = 0.7 + Math.random() * 1.6;
      slot.vz = Math.sin(theta) * speed;
      slot.rx = Math.random() * Math.PI;
      slot.ry = Math.random() * Math.PI;
      slot.rz = 0;
      slot.avx = (Math.random() - 0.5) * 3.0;
      slot.avy = (Math.random() - 0.5) * 3.0;
      slot.avz = 0;
      const s = 0.95 + Math.random() * 0.6;
      slot.baseScaleX = s;
      slot.baseScaleY = s;
      slot.baseScaleZ = s;
      slot.drag = 4.5;
      slot.gravity = -0.5;
      slot.bounce = 0;
      slot.flutterAmp = 0;
      slot.flutterFreq = 0;
      slot.flutterPhase = 0;
      slot.colorHex = i % 2 === 0 ? 0xe0f2fe : 0xa5f3fc;
    }
  }

  public spawnPrismSpark(pos: THREE.Vector3, colorHex?: number): void {
    if (this.disposed) return;

    const rainbowPalette = [
      0x00f5ff,
      0xff2ad4,
      0xffd147,
      0x26f78a,
      0x9b5cff,
      0xffffff,
    ];
    const count = 15;

    for (let i = 0; i < count; i++) {
      const slot = this.allocateSlot();
      const theta = (i / count) * Math.PI * 2 + Math.random() * 0.3;
      const elev = -0.35 + Math.random() * 1.3;
      const speed = 5.5 + Math.random() * 6.0;

      slot.active = true;
      slot.kind = PARTICLE_KIND.SPARK;
      slot.age = 0;
      slot.maxLife = 0.24 + Math.random() * 0.16;
      slot.px = pos.x + (Math.random() - 0.5) * 0.14;
      slot.py = pos.y + (Math.random() - 0.5) * 0.14;
      slot.pz = pos.z + (Math.random() - 0.5) * 0.14;
      slot.vx = Math.cos(theta) * Math.cos(elev) * speed;
      slot.vy = Math.sin(elev) * speed + 1.2;
      slot.vz = Math.sin(theta) * Math.cos(elev) * speed;
      slot.rx = 0;
      slot.ry = 0;
      slot.rz = 0;
      slot.avx = 0;
      slot.avy = 0;
      slot.avz = 0;
      const s = 0.95 + Math.random() * 0.55;
      slot.baseScaleX = s;
      slot.baseScaleY = s * 1.15;
      slot.baseScaleZ = s;
      slot.drag = 2.6;
      slot.gravity = 5.0;
      slot.bounce = 0;
      slot.flutterAmp = 0;
      slot.flutterFreq = 0;
      slot.flutterPhase = 0;
      slot.colorHex =
        colorHex !== undefined && i % 2 === 0
          ? colorHex
          : rainbowPalette[i % rainbowPalette.length];
    }
  }

  public spawnDivineShockwave(pos: THREE.Vector3): void {
    if (this.disposed) return;

    const ringPos = this._pos.set(pos.x, Math.max(0.06, pos.y + 0.08), pos.z);
    this.spawnRing(ringPos, 0.55, 8.2, 0.5, 0xffd700);
    this.spawnRing(ringPos, 0.35, 5.4, 0.36, 0xfff6c2);

    const goldPalette = [0xffd700, 0xffe066, 0xf59e0b, 0xfffbeb];
    const moteCount = 18;
    for (let i = 0; i < moteCount; i++) {
      const slot = this.allocateSlot();
      const theta = (i / moteCount) * Math.PI * 2 + Math.random() * 0.25;
      const radialSpeed = 1.6 + Math.random() * 3.4;

      slot.active = true;
      slot.kind = PARTICLE_KIND.SPARK;
      slot.age = 0;
      slot.maxLife = 0.48 + Math.random() * 0.28;
      slot.px = pos.x + Math.cos(theta) * (0.25 + Math.random() * 0.85);
      slot.py = pos.y + Math.random() * 0.25;
      slot.pz = pos.z + Math.sin(theta) * (0.25 + Math.random() * 0.85);
      slot.vx = Math.cos(theta) * radialSpeed;
      slot.vy = 3.8 + Math.random() * 4.2;
      slot.vz = Math.sin(theta) * radialSpeed;
      slot.rx = 0;
      slot.ry = 0;
      slot.rz = 0;
      slot.avx = 0;
      slot.avy = 0;
      slot.avz = 0;
      const s = 0.9 + Math.random() * 0.55;
      slot.baseScaleX = s;
      slot.baseScaleY = s * 1.2;
      slot.baseScaleZ = s;
      slot.drag = 2.0;
      slot.gravity = -3.4;
      slot.bounce = 0;
      slot.flutterAmp = 0;
      slot.flutterFreq = 0;
      slot.flutterPhase = 0;
      slot.colorHex = goldPalette[i % goldPalette.length];
    }
  }

  public emitKegExplosion(
    position: THREE.Vector3,
    blastRadius: number = 7.5
  ): void {
    if (this.disposed) return;

    const ringPos = this._pos.set(position.x, Math.max(0.08, position.y + 0.08), position.z);
    this.spawnRing(ringPos, 0.6, blastRadius * 1.05, 0.36, 0x34d399);
    this.spawnRing(ringPos, 0.35, blastRadius * 0.72, 0.24, 0xffd32a);

    const foamPalette = [0xffffff, 0xa7f3d0, 0x6ee7b7, 0xfef3c7];
    const puffCount = Math.min(10, this.maxParticles);
    for (let i = 0; i < puffCount; i++) {
      const slot = this.allocateSlot();
      const theta = (i / puffCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const speed = 4.2 + Math.random() * 5.2;

      slot.active = true;
      slot.kind = PARTICLE_KIND.PUFF;
      slot.age = 0;
      slot.maxLife = 0.28 + Math.random() * 0.16;
      slot.px = position.x + (Math.random() - 0.5) * 0.35;
      slot.py = position.y + 0.15 + Math.random() * 0.3;
      slot.pz = position.z + (Math.random() - 0.5) * 0.35;
      slot.vx = Math.cos(theta) * speed;
      slot.vy = 2.0 + Math.random() * 3.8;
      slot.vz = Math.sin(theta) * speed;
      slot.rx = Math.random() * Math.PI;
      slot.ry = Math.random() * Math.PI;
      slot.rz = Math.random() * Math.PI;
      slot.avx = (Math.random() - 0.5) * 5.0;
      slot.avy = (Math.random() - 0.5) * 5.0;
      slot.avz = 0;
      const s = 1.2 + Math.random() * 0.75;
      slot.baseScaleX = s;
      slot.baseScaleY = s;
      slot.baseScaleZ = s;
      slot.drag = 4.6;
      slot.gravity = -1.2;
      slot.bounce = 0;
      slot.flutterAmp = 0;
      slot.flutterFreq = 0;
      slot.flutterPhase = 0;
      slot.colorHex = foamPalette[i % foamPalette.length];
    }

    const sparkPalette = [0xffd32a, 0x34d399, 0xff9f1a, 0xffffff, 0x38bdf8];
    const sparkCount = Math.min(12, this.maxParticles);
    for (let i = 0; i < sparkCount; i++) {
      const slot = this.allocateSlot();
      const theta = (i / sparkCount) * Math.PI * 2 + Math.random() * 0.3;
      const elev = 0.1 + Math.random() * 0.95;
      const speed = 7.5 + Math.random() * 8.0;

      slot.active = true;
      slot.kind = PARTICLE_KIND.SPARK;
      slot.age = 0;
      slot.maxLife = 0.24 + Math.random() * 0.16;
      slot.px = position.x + (Math.random() - 0.5) * 0.2;
      slot.py = position.y + 0.12 + Math.random() * 0.2;
      slot.pz = position.z + (Math.random() - 0.5) * 0.2;
      slot.vx = Math.cos(theta) * Math.cos(elev) * speed;
      slot.vy = Math.sin(elev) * speed + 2.4;
      slot.vz = Math.sin(theta) * Math.cos(elev) * speed;
      slot.rx = 0;
      slot.ry = 0;
      slot.rz = 0;
      slot.avx = 0;
      slot.avy = 0;
      slot.avz = 0;
      const s = 1.15 + Math.random() * 0.65;
      slot.baseScaleX = s;
      slot.baseScaleY = s * 1.35;
      slot.baseScaleZ = s;
      slot.drag = 2.4;
      slot.gravity = 9.5;
      slot.bounce = 0;
      slot.flutterAmp = 0;
      slot.flutterFreq = 0;
      slot.flutterPhase = 0;
      slot.colorHex = sparkPalette[i % sparkPalette.length];
    }

    this.emitBreadcrumbBurst(position, 6);
  }

  public emitFizzPopShockwave(
    position: THREE.Vector3,
    radius: number = 4.5
  ): void {
    if (this.disposed) return;

    const ringPos = this._pos.set(position.x, Math.max(0.08, position.y + 0.08), position.z);
    this.spawnRing(ringPos, 0.45, radius * 1.08, 0.3, 0xffd32a);
    this.spawnRing(ringPos, 0.28, radius * 0.78, 0.22, 0x38bdf8);

    const foamPalette = [0xffffff, 0xfff3c4, 0xbae6fd, 0xfde68a];
    const puffCount = Math.min(8, this.maxParticles);
    for (let i = 0; i < puffCount; i++) {
      const slot = this.allocateSlot();
      const theta = (i / puffCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const speed = 4.5 + Math.random() * 4.5;

      slot.active = true;
      slot.kind = PARTICLE_KIND.PUFF;
      slot.age = 0;
      slot.maxLife = 0.22 + Math.random() * 0.14;
      slot.px = position.x + (Math.random() - 0.5) * 0.22;
      slot.py = position.y + (Math.random() - 0.5) * 0.22;
      slot.pz = position.z + (Math.random() - 0.5) * 0.22;
      slot.vx = Math.cos(theta) * speed;
      slot.vy = 1.4 + Math.random() * 2.8;
      slot.vz = Math.sin(theta) * speed;
      slot.rx = Math.random() * Math.PI;
      slot.ry = Math.random() * Math.PI;
      slot.rz = 0;
      slot.avx = (Math.random() - 0.5) * 5.0;
      slot.avy = (Math.random() - 0.5) * 5.0;
      slot.avz = 0;
      const s = 1.05 + Math.random() * 0.6;
      slot.baseScaleX = s;
      slot.baseScaleY = s;
      slot.baseScaleZ = s;
      slot.drag = 5.0;
      slot.gravity = -0.8;
      slot.bounce = 0;
      slot.flutterAmp = 0;
      slot.flutterFreq = 0;
      slot.flutterPhase = 0;
      slot.colorHex = foamPalette[i % foamPalette.length];
    }

    const confettiPalette = [0xffd32a, 0x00f5ff, 0xff5e7e, 0x34d399, 0xffffff];
    const sparkCount = Math.min(12, this.maxParticles);
    for (let i = 0; i < sparkCount; i++) {
      const slot = this.allocateSlot();
      const theta = (i / sparkCount) * Math.PI * 2 + Math.random() * 0.25;
      const elev = -0.1 + Math.random() * 1.1;
      const speed = 6.5 + Math.random() * 6.5;

      slot.active = true;
      slot.kind = PARTICLE_KIND.SPARK;
      slot.age = 0;
      slot.maxLife = 0.22 + Math.random() * 0.14;
      slot.px = position.x + (Math.random() - 0.5) * 0.16;
      slot.py = position.y + (Math.random() - 0.5) * 0.16;
      slot.pz = position.z + (Math.random() - 0.5) * 0.16;
      slot.vx = Math.cos(theta) * Math.cos(elev) * speed;
      slot.vy = Math.sin(elev) * speed + 1.8;
      slot.vz = Math.sin(theta) * Math.cos(elev) * speed;
      slot.rx = 0;
      slot.ry = 0;
      slot.rz = 0;
      slot.avx = 0;
      slot.avy = 0;
      slot.avz = 0;
      const s = 1.05 + Math.random() * 0.55;
      slot.baseScaleX = s;
      slot.baseScaleY = s * 1.3;
      slot.baseScaleZ = s;
      slot.drag = 2.6;
      slot.gravity = 7.5;
      slot.bounce = 0;
      slot.flutterAmp = 0;
      slot.flutterFreq = 0;
      slot.flutterPhase = 0;
      slot.colorHex = confettiPalette[i % confettiPalette.length];
    }
  }

  public spawnWeakpointCritBurst(pos: THREE.Vector3, isHeadshot?: boolean): void {
    if (this.disposed) return;

    const critPalette = [0xffffff, 0xfff8c9, 0xffd32a, 0xffb703];
    const sparkCount = isHeadshot ? 18 : 14;
    const speedBoost = isHeadshot ? 1.25 : 1.0;

    for (let i = 0; i < sparkCount; i++) {
      const slot = this.allocateSlot();
      const theta = (i / sparkCount) * Math.PI * 2 + Math.random() * 0.2;
      const elev = -0.45 + Math.random() * 1.45;
      const speed = (6.8 + Math.random() * 6.5) * speedBoost;

      slot.active = true;
      slot.kind = PARTICLE_KIND.SPARK;
      slot.age = 0;
      slot.maxLife = 0.2 + Math.random() * 0.14;
      slot.px = pos.x + (Math.random() - 0.5) * 0.1;
      slot.py = pos.y + (Math.random() - 0.5) * 0.1;
      slot.pz = pos.z + (Math.random() - 0.5) * 0.1;
      slot.vx = Math.cos(theta) * Math.cos(elev) * speed;
      slot.vy = Math.sin(elev) * speed + 1.0;
      slot.vz = Math.sin(theta) * Math.cos(elev) * speed;
      slot.rx = 0;
      slot.ry = 0;
      slot.rz = 0;
      slot.avx = 0;
      slot.avy = 0;
      slot.avz = 0;
      const s = (isHeadshot ? 1.25 : 1.0) + Math.random() * 0.45;
      slot.baseScaleX = s;
      slot.baseScaleY = s * 1.35;
      slot.baseScaleZ = s;
      slot.drag = 3.0;
      slot.gravity = 4.5;
      slot.bounce = 0;
      slot.flutterAmp = 0;
      slot.flutterFreq = 0;
      slot.flutterPhase = 0;
      slot.colorHex = critPalette[i % critPalette.length];
    }

    // Bright central flash burst + angled crit halo ring
    const flash = this.allocateSlot();
    flash.active = true;
    flash.kind = PARTICLE_KIND.PUFF;
    flash.age = 0;
    flash.maxLife = 0.14;
    flash.px = pos.x;
    flash.py = pos.y;
    flash.pz = pos.z;
    flash.vx = 0;
    flash.vy = 0;
    flash.vz = 0;
    flash.rx = Math.random() * Math.PI;
    flash.ry = Math.random() * Math.PI;
    flash.rz = 0;
    flash.avx = 4.0;
    flash.avy = 4.0;
    flash.avz = 0;
    const flashScale = isHeadshot ? 2.1 : 1.65;
    flash.baseScaleX = flashScale;
    flash.baseScaleY = flashScale;
    flash.baseScaleZ = flashScale;
    flash.drag = 0;
    flash.gravity = 0;
    flash.bounce = 0;
    flash.flutterAmp = 0;
    flash.flutterFreq = 0;
    flash.flutterPhase = 0;
    flash.colorHex = 0xfffbe6;

    this.spawnRing(
      pos,
      0.25,
      isHeadshot ? 2.6 : 2.0,
      0.18,
      0xfff3b0,
      (Math.random() - 0.5) * 0.9,
      (Math.random() - 0.5) * 0.9
    );
  }

  private getSnowCenter(): THREE.Vector3 {
    if (!this.cachedCamera || this.cachedCamera.parent !== this.scene) {
      this.cachedCamera = null;
      const children = this.scene.children;
      for (let i = 0; i < children.length; i++) {
        const obj = children[i] as THREE.Object3D & { isCamera?: boolean };
        if (obj.isCamera) {
          this.cachedCamera = obj;
          break;
        }
      }
    }
    if (this.cachedCamera) {
      return this.cachedCamera.position;
    }
    return this._pos.set(0, 6, 0);
  }

  private updateSnow(step: number): void {
    if (this.snowIntensity <= 0.01) {
      if (this.snowMesh.visible) {
        this.snowMesh.visible = false;
        this.snowMesh.count = 0;
      }
      return;
    }

    this.snowClock += step;
    const activeCount = Math.max(
      1,
      Math.min(
        SNOW_MAX_FLAKES,
        Math.round(SNOW_MAX_FLAKES * (0.25 + 0.75 * this.snowIntensity))
      )
    );
    const center = this.getSnowCenter();
    const cx = center.x;
    const baseY = Math.max(0.15, center.y - 3.0);
    const cz = center.z;
    const spanXZ = SNOW_HALF_EXTENT_XZ * 2;
    const fallBase = 2.2 + 3.4 * this.snowIntensity;
    const windX = 1.0 + 4.4 * this.snowIntensity;
    const windZ = 0.6 + 2.6 * this.snowIntensity;
    const scaleBoost = 0.8 + 0.45 * this.snowIntensity;

    this.snowMesh.visible = true;
    this.snowMesh.count = activeCount;
    this._quat.identity();

    for (let i = 0; i < activeCount; i++) {
      const f = this.snowFlakes[i];
      const swirl = Math.sin(this.snowClock * f.swirlFreq + f.phase) * f.swirlAmp * step;
      const swirlZ = Math.cos(this.snowClock * (f.swirlFreq * 0.85) + f.phase) * f.swirlAmp * step;

      f.ox += windX * step + swirl;
      f.oz += windZ * step + swirlZ;
      f.oy -= fallBase * f.fallSpeed * step;

      if (f.ox > SNOW_HALF_EXTENT_XZ) f.ox -= spanXZ;
      else if (f.ox < -SNOW_HALF_EXTENT_XZ) f.ox += spanXZ;

      if (f.oz > SNOW_HALF_EXTENT_XZ) f.oz -= spanXZ;
      else if (f.oz < -SNOW_HALF_EXTENT_XZ) f.oz += spanXZ;

      if (f.oy < 0) f.oy += SNOW_HEIGHT_SPAN;

      this._pos.set(cx + f.ox, baseY + f.oy, cz + f.oz);
      const s = f.scale * scaleBoost;
      this._scale.set(s, s, s);
      this._mat.compose(this._pos, this._quat, this._scale);
      this.snowMesh.setMatrixAt(i, this._mat);
    }

    this.snowMesh.instanceMatrix.needsUpdate = true;
  }

  public update(dt: number): void {
    if (this.disposed || !Number.isFinite(dt) || dt <= 0) {
      return;
    }

    const step = Math.min(dt, 0.05);
    this.kindCounts.fill(0);

    for (let i = 0; i < this.maxParticles; i++) {
      const slot = this.slots[i];
      if (!slot.active) {
        continue;
      }

      slot.age += step;
      if (slot.age >= slot.maxLife) {
        slot.active = false;
        continue;
      }

      const lifeRatio = slot.age / slot.maxLife;
      const damp = Math.exp(-slot.drag * step);

      slot.vx *= damp;
      slot.vy = slot.vy * damp - slot.gravity * step;
      slot.vz *= damp;

      if (slot.kind === PARTICLE_KIND.FEATHER && slot.py > slot.spawnFloorY + 0.005) {
        const flutter =
          Math.sin(slot.age * slot.flutterFreq + slot.flutterPhase) *
          slot.flutterAmp *
          step;
        slot.vx += Math.cos(slot.flutterPhase) * flutter;
        slot.vz += Math.sin(slot.flutterPhase) * flutter;
      }

      slot.px += slot.vx * step;
      slot.py += slot.vy * step;
      slot.pz += slot.vz * step;

      if (slot.kind === PARTICLE_KIND.FEATHER) {
        if (slot.py <= slot.spawnFloorY) {
          slot.py = slot.spawnFloorY;
          slot.vy = 0;
          slot.vx *= 0.85;
          slot.vz *= 0.85;
        } else {
          slot.rx += slot.avx * step;
          slot.ry += slot.avy * step;
          slot.rz += slot.avz * step;
        }
      } else if (slot.kind === PARTICLE_KIND.CRUMB) {
        if (slot.py <= slot.spawnFloorY) {
          slot.py = slot.spawnFloorY;
          slot.vy = Math.abs(slot.vy) * slot.bounce;
          slot.vx *= 0.65;
          slot.vz *= 0.65;
        }
        slot.rx += slot.avx * step;
        slot.ry += slot.avy * step;
        slot.rz += slot.avz * step;
      } else if (slot.kind === PARTICLE_KIND.SHARD) {
        if (slot.py <= slot.spawnFloorY) {
          slot.py = slot.spawnFloorY;
          slot.vy = Math.abs(slot.vy) * slot.bounce;
          slot.vx *= 0.68;
          slot.vz *= 0.68;
        }
        slot.rx += slot.avx * step;
        slot.ry += slot.avy * step;
        slot.rz += slot.avz * step;
      } else if (slot.kind === PARTICLE_KIND.PUFF) {
        slot.rx += slot.avx * step;
        slot.ry += slot.avy * step;
        slot.rz += slot.avz * step;
      }

      let scaleMul = 1;
      let stretchY = 1;

      if (slot.kind === PARTICLE_KIND.FEATHER) {
        scaleMul = lifeRatio > 0.7 ? (1 - lifeRatio) / 0.3 : 1;
        const flutterTilt =
          Math.sin(slot.age * slot.flutterFreq + slot.flutterPhase) * 0.35;
        this._euler.set(slot.rx + flutterTilt, slot.ry, slot.rz);
        this._quat.setFromEuler(this._euler);
      } else if (
        slot.kind === PARTICLE_KIND.CRUMB ||
        slot.kind === PARTICLE_KIND.SHARD
      ) {
        scaleMul = lifeRatio > 0.7 ? (1 - lifeRatio) / 0.3 : 1;
        this._euler.set(slot.rx, slot.ry, slot.rz);
        this._quat.setFromEuler(this._euler);
      } else if (slot.kind === PARTICLE_KIND.SPARK) {
        scaleMul = 1 - lifeRatio;
        const speedSq = slot.vx * slot.vx + slot.vy * slot.vy + slot.vz * slot.vz;
        if (speedSq > 1e-6) {
          const speed = Math.sqrt(speedSq);
          this._dir.set(slot.vx / speed, slot.vy / speed, slot.vz / speed);
          if (this._dir.y < -0.99999) {
            this._quat.set(1, 0, 0, 0);
          } else {
            this._quat.setFromUnitVectors(this._up, this._dir);
          }
          stretchY = 0.8 + Math.min(speed * 0.14, 1.8);
        } else {
          this._quat.identity();
        }
      } else {
        // PUFF: swell from 0.8 -> 1.5 over first 35%, then shrink cleanly to 0
        if (lifeRatio < 0.35) {
          scaleMul = 0.8 + (lifeRatio / 0.35) * 0.7;
        } else {
          scaleMul = 1.5 * (1 - (lifeRatio - 0.35) / 0.65);
        }
        this._euler.set(slot.rx, slot.ry, slot.rz);
        this._quat.setFromEuler(this._euler);
      }

      const outIdx = this.kindCounts[slot.kind]++;
      const mesh = this.meshes[slot.kind];

      this._pos.set(slot.px, slot.py, slot.pz);
      this._scale.set(
        slot.baseScaleX * scaleMul,
        slot.baseScaleY * scaleMul * stretchY,
        slot.baseScaleZ * scaleMul
      );
      this._mat.compose(this._pos, this._quat, this._scale);
      mesh.setMatrixAt(outIdx, this._mat);

      this._color.setHex(slot.colorHex);
      mesh.setColorAt(outIdx, this._color);
    }

    for (let k = 0; k < this.meshes.length; k++) {
      const count = this.kindCounts[k];
      const mesh = this.meshes[k];
      mesh.count = count;
      if (count > 0) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) {
          mesh.instanceColor.needsUpdate = true;
        }
      }
    }

    this.updateRings(step);
    this.updateSnow(step);
  }

  private updateRings(step: number): void {
    let activeCount = 0;

    for (let i = 0; i < RING_POOL_SIZE; i++) {
      const ring = this.ringSlots[i];
      if (!ring.active) continue;

      ring.age += step;
      if (ring.age >= ring.maxLife) {
        ring.active = false;
        continue;
      }

      const t = ring.age / ring.maxLife;
      const easeOut = 1 - (1 - t) * (1 - t);
      const scale = ring.startScale + (ring.endScale - ring.startScale) * easeOut;
      const fade = (1 - t) * (1 - t);

      this._pos.set(ring.px, ring.py, ring.pz);
      this._euler.set(ring.rx, 0, ring.rz);
      this._quat.setFromEuler(this._euler);
      this._scale.set(scale, 1, scale);
      this._mat.compose(this._pos, this._quat, this._scale);
      this.ringMesh.setMatrixAt(activeCount, this._mat);

      this._color.setHex(ring.colorHex).multiplyScalar(fade);
      this.ringMesh.setColorAt(activeCount, this._color);
      activeCount++;
    }

    this.ringMesh.count = activeCount;
    if (activeCount > 0) {
      this.ringMesh.instanceMatrix.needsUpdate = true;
      if (this.ringMesh.instanceColor) {
        this.ringMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (let i = 0; i < this.maxParticles; i++) {
      this.slots[i].active = false;
    }
    for (let i = 0; i < RING_POOL_SIZE; i++) {
      this.ringSlots[i].active = false;
    }

    for (let k = 0; k < this.meshes.length; k++) {
      const mesh = this.meshes[k];
      this.scene.remove(mesh);
      mesh.dispose();
      mesh.geometry.dispose();
      if (Array.isArray(mesh.material)) {
        for (let m = 0; m < mesh.material.length; m++) {
          mesh.material[m].dispose();
        }
      } else {
        mesh.material.dispose();
      }
    }

    this.scene.remove(this.ringMesh);
    this.ringMesh.dispose();
    this.ringMesh.geometry.dispose();
    if (Array.isArray(this.ringMesh.material)) {
      for (let m = 0; m < this.ringMesh.material.length; m++) {
        this.ringMesh.material[m].dispose();
      }
    } else {
      this.ringMesh.material.dispose();
    }

    this.scene.remove(this.snowMesh);
    this.snowMesh.dispose();
    this.snowMesh.geometry.dispose();
    if (Array.isArray(this.snowMesh.material)) {
      for (let m = 0; m < this.snowMesh.material.length; m++) {
        this.snowMesh.material[m].dispose();
      }
    } else {
      this.snowMesh.material.dispose();
    }
    this.cachedCamera = null;
  }
}
