import * as THREE from 'three';
import { GameConfig } from '../config/GameConfig.js';

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

let _bladeGeo: THREE.BufferGeometry | null = null;
let _haloGeo: THREE.RingGeometry | null = null;
let _bladeMat: THREE.MeshBasicMaterial | null = null;
let _haloMat: THREE.MeshBasicMaterial | null = null;

function ensureSharedResources(): {
  bladeGeo: THREE.BufferGeometry;
  haloGeo: THREE.RingGeometry;
  bladeMat: THREE.MeshBasicMaterial;
  haloMat: THREE.MeshBasicMaterial;
} {
  if (!_bladeGeo) {
    const positions = new Float32Array([
      0.0, 0.28, 0.02,
      -0.12, 0.05, -0.01,
      0.0, 0.05, 0.03,
      0.12, 0.05, -0.01,
      -0.07, -0.18, 0.0,
      0.07, -0.18, 0.0,
      0.0, -0.30, 0.015,
    ]);
    const indices = [
      0, 1, 2,
      0, 2, 3,
      1, 4, 2,
      2, 4, 6,
      2, 5, 3,
      2, 6, 5,
    ];
    _bladeGeo = new THREE.BufferGeometry();
    _bladeGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    _bladeGeo.setIndex(indices);
    _bladeGeo.computeVertexNormals();
  }
  if (!_haloGeo) {
    _haloGeo = new THREE.RingGeometry(0.24, 0.31, 16);
  }
  if (!_bladeMat) {
    _bladeMat = new THREE.MeshBasicMaterial({
      color: GameConfig.colors.goldFeatherColor,
      side: THREE.DoubleSide,
    });
  }
  if (!_haloMat) {
    _haloMat = new THREE.MeshBasicMaterial({
      color: 0xfff59d,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
  }
  return {
    bladeGeo: _bladeGeo,
    haloGeo: _haloGeo,
    bladeMat: _bladeMat,
    haloMat: _haloMat,
  };
}

const _toPlayer = new THREE.Vector3();

export class GoldenFeather {
  public readonly position: THREE.Vector3;
  public isDead: boolean = false;

  private readonly scene: THREE.Scene;
  private readonly group: THREE.Group;
  private readonly bladeMesh: THREE.Mesh;
  private readonly haloMesh: THREE.Mesh;
  private readonly onCollect: () => void;
  private age: number = 0;
  private readonly popVelY: number = 4.5;

  constructor(scene: THREE.Scene, origin: THREE.Vector3, onCollect: () => void) {
    this.scene = scene;
    this.position = origin.clone();
    this.position.y = Math.max(0.65, this.position.y);
    this.onCollect = onCollect;

    const res = ensureSharedResources();
    this.group = new THREE.Group();
    this.group.position.copy(this.position);
    this.group.raycast = NOOP_RAYCAST;

    this.bladeMesh = new THREE.Mesh(res.bladeGeo, res.bladeMat);
    this.bladeMesh.raycast = NOOP_RAYCAST;
    this.haloMesh = new THREE.Mesh(res.haloGeo, res.haloMat);
    this.haloMesh.raycast = NOOP_RAYCAST;

    this.group.add(this.bladeMesh);
    this.group.add(this.haloMesh);
    this.scene.add(this.group);
  }

  public update(dt: number, playerPos: THREE.Vector3): void {
    if (this.isDead || !Number.isFinite(dt) || dt <= 0) return;

    const step = Math.min(dt, 0.05);
    this.age += step;

    if (this.age < 0.16) {
      // Brief upward pop arc before zipping to player
      this.position.y += (this.popVelY - this.age * 16) * step;
    } else {
      _toPlayer.set(
        playerPos.x - this.position.x,
        playerPos.y - 0.35 - this.position.y,
        playerPos.z - this.position.z
      );
      const dist = _toPlayer.length();
      if (dist <= 1.15 || this.age >= 5.5) {
        this.collect();
        return;
      }
      const zipSpeed = 24.0 + Math.min(20.0, this.age * 14.0);
      _toPlayer.divideScalar(dist);
      this.position.addScaledVector(_toPlayer, Math.min(dist, zipSpeed * step));
    }

    this.group.position.copy(this.position);
    this.bladeMesh.rotation.y += step * 8.5;
    this.bladeMesh.rotation.z = Math.sin(this.age * 12) * 0.25;
    this.haloMesh.lookAt(playerPos);
  }

  private collect(): void {
    if (this.isDead) return;
    this.dispose();
    this.onCollect();
  }

  public dispose(): void {
    if (this.isDead) return;
    this.isDead = true;
    this.scene.remove(this.group);
  }
}
