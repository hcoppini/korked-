import * as THREE from 'three';
import { GameConfig } from '../config/GameConfig.js';
import type { IParticleSystem } from '../types/EffectsTypes.js';

const PARTICLE_KIND = {
  FEATHER: 0,
  CRUMB: 1,
  SPARK: 2,
  PUFF: 3,
} as const;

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
  flutterAmp: number;
  flutterFreq: number;
  flutterPhase: number;
  colorHex: number;
  spawnOrder: number;
}

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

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
    flutterAmp: 0,
    flutterFreq: 0,
    flutterPhase: 0,
    colorHex: 0xffffff,
    spawnOrder: 0,
  };
}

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
  private readonly meshes: readonly THREE.InstancedMesh[];
  private readonly kindCounts = new Int32Array(4);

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
    maxParticles: number = GameConfig.vfx.maxActiveParticles
  ) {
    this.scene = scene;
    this.maxParticles = Number.isFinite(maxParticles)
      ? Math.max(1, Math.floor(maxParticles))
      : GameConfig.vfx.maxActiveParticles;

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

    this.meshes = [
      this.featherMesh,
      this.crumbMesh,
      this.sparkMesh,
      this.puffMesh,
    ];

    for (let i = 0; i < this.meshes.length; i++) {
      this.scene.add(this.meshes[i]);
    }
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

  private buildBasisFromDirection(dir: THREE.Vector3): void {
    if (Math.abs(dir.y) > 0.9) {
      this._helperAxis.set(1, 0, 0);
    } else {
      this._helperAxis.set(0, 1, 0);
    }
    this._tangent.crossVectors(dir, this._helperAxis).normalize();
    this._bitangent.crossVectors(dir, this._tangent).normalize();
  }

  public emitFeatherBurst(
    position: THREE.Vector3,
    count: number = 14,
    tint?: number
  ): void {
    if (this.disposed || !Number.isFinite(count) || count <= 0) return;

    const palette = GameConfig.colors.featherColors;
    const n = Math.min(Math.floor(count), this.maxParticles);

    for (let i = 0; i < n; i++) {
      const slot = this.allocateSlot();
      const angle = Math.random() * Math.PI * 2;
      const horizSpeed = 2.5 + Math.random() * 3.0;

      slot.active = true;
      slot.kind = PARTICLE_KIND.FEATHER;
      slot.age = 0;
      slot.maxLife = 0.9 + Math.random() * 0.45;
      slot.px = position.x + (Math.random() - 0.5) * 0.22;
      slot.py = position.y + (Math.random() - 0.5) * 0.22;
      slot.pz = position.z + (Math.random() - 0.5) * 0.22;
      slot.vx = Math.cos(angle) * horizSpeed;
      slot.vy = 2.2 + Math.random() * 2.6;
      slot.vz = Math.sin(angle) * horizSpeed;
      slot.rx = Math.random() * Math.PI * 2;
      slot.ry = Math.random() * Math.PI * 2;
      slot.rz = Math.random() * Math.PI * 2;
      slot.avx = (Math.random() - 0.5) * 5.0;
      slot.avy = (Math.random() - 0.5) * 6.0;
      slot.avz = (Math.random() - 0.5) * 5.0;
      const s = 0.85 + Math.random() * 0.55;
      slot.baseScaleX = s;
      slot.baseScaleY = s;
      slot.baseScaleZ = s;
      slot.drag = 3.8;
      slot.gravity = 3.2;
      slot.bounce = 0;
      slot.flutterAmp = 2.6 + Math.random() * 1.6;
      slot.flutterFreq = 7.0 + Math.random() * 4.0;
      slot.flutterPhase = Math.random() * Math.PI * 2;

      if (tint !== undefined && Math.random() < 0.6) {
        slot.colorHex = tint;
      } else {
        slot.colorHex = palette[Math.floor(Math.random() * palette.length)];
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
      const horizSpeed = 3.2 + Math.random() * 3.6;

      slot.active = true;
      slot.kind = PARTICLE_KIND.CRUMB;
      slot.age = 0;
      slot.maxLife = 0.55 + Math.random() * 0.3;
      slot.px = position.x + (Math.random() - 0.5) * 0.14;
      slot.py = position.y + (Math.random() - 0.5) * 0.14;
      slot.pz = position.z + (Math.random() - 0.5) * 0.14;
      slot.vx = Math.cos(angle) * horizSpeed;
      slot.vy = 2.0 + Math.random() * 2.5;
      slot.vz = Math.sin(angle) * horizSpeed;
      slot.rx = Math.random() * Math.PI * 2;
      slot.ry = Math.random() * Math.PI * 2;
      slot.rz = Math.random() * Math.PI * 2;
      const signX = Math.random() < 0.5 ? -1 : 1;
      const signY = Math.random() < 0.5 ? -1 : 1;
      slot.avx = signX * (6.0 + Math.random() * 8.0);
      slot.avy = signY * (6.0 + Math.random() * 8.0);
      slot.avz = (Math.random() - 0.5) * 12.0;
      const s = 0.7 + Math.random() * 0.65;
      slot.baseScaleX = s;
      slot.baseScaleY = s;
      slot.baseScaleZ = s;
      slot.drag = 1.2;
      slot.gravity = 19.0;
      slot.bounce = 0.42;
      slot.flutterAmp = 0;
      slot.flutterFreq = 0;
      slot.flutterPhase = 0;

      const shade = 0.85 + Math.random() * 0.27;
      this._color.setHex(baseHex).multiplyScalar(shade);
      slot.colorHex = this._color.getHex();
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
      slot.flutterAmp = 0;
      slot.flutterFreq = 0;
      slot.flutterPhase = 0;
      slot.colorHex = GameConfig.colors.breadcrumbColor;
    }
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

      if (slot.kind === PARTICLE_KIND.FEATHER && slot.py > 0.035) {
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
        if (slot.py <= 0.03) {
          slot.py = 0.03;
          slot.vy = 0;
          slot.vx *= 0.85;
          slot.vz *= 0.85;
        } else {
          slot.rx += slot.avx * step;
          slot.ry += slot.avy * step;
          slot.rz += slot.avz * step;
        }
      } else if (slot.kind === PARTICLE_KIND.CRUMB) {
        if (slot.py <= 0.04) {
          slot.py = 0.04;
          slot.vy = Math.abs(slot.vy) * slot.bounce;
          slot.vx *= 0.65;
          slot.vz *= 0.65;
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
      } else if (slot.kind === PARTICLE_KIND.CRUMB) {
        scaleMul = lifeRatio > 0.75 ? (1 - lifeRatio) / 0.25 : 1;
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

    for (let k = 0; k < 4; k++) {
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
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (let i = 0; i < this.maxParticles; i++) {
      this.slots[i].active = false;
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
  }
}
