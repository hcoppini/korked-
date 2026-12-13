import type * as THREE from 'three';

export interface IParticleSystem {
  emitFeatherBurst(position: THREE.Vector3, count?: number, tint?: number): void;
  emitBreadcrumbBurst(position: THREE.Vector3, count?: number): void;
  emitBounceSpark(position: THREE.Vector3, normal: THREE.Vector3, bounceIndex: number): void;
  emitMuzzlePuff(position: THREE.Vector3, direction: THREE.Vector3): void;
  setSnowIntensity?(intensity: number): void;
  emitFrostBurst?(position: THREE.Vector3, count?: number): void;
  emitGoldProcBurst?(position: THREE.Vector3, label?: string): void;
  update(dt: number): void;
  dispose(): void;
}
