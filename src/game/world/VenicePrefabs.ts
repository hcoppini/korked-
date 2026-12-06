import * as THREE from 'three';
import { GameConfig } from '../config/GameConfig.js';
import type { DistrictId } from '../types/WorldTypes.js';

export interface VenicePrefabContext {
  rootGroup: THREE.Group;
  tileSize: number;
  tileCenterX: (gx: number) => number;
  tileCenterZ: (gz: number) => number;
  getBoxGeo: (w: number, h: number, d: number) => THREE.BoxGeometry;
  trackGeo: <T extends THREE.BufferGeometry>(geo: T) => T;
  addBoxCollider: (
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
  ) => THREE.Mesh;
  materials: {
    istrian: THREE.Material;
    plasterGold: THREE.Material;
    plasterTerracotta: THREE.Material;
    plasterOchre: THREE.Material;
    plasterCream: THREE.Material;
    roofTile: THREE.Material;
    windowGlass: THREE.Material;
    shutter: THREE.Material;
    woodCrate: THREE.Material;
    iron: THREE.Material;
    awningRed: THREE.Material;
    awningOlive: THREE.Material;
    proxy: THREE.Material;
  };
}

export function buildPalazzoWall(
  ctx: VenicePrefabContext,
  gx: number,
  gz: number,
  height: number = 4.4,
  district: DistrictId = 'plaza'
): void {
  const ts = ctx.tileSize;
  const cx = ctx.tileCenterX(gx);
  const cz = ctx.tileCenterZ(gz);
  const hash = Math.abs((gx * 73856093) ^ (gz * 19349663));
  const facades = [
    ctx.materials.plasterGold,
    ctx.materials.plasterTerracotta,
    ctx.materials.plasterOchre,
    ctx.materials.plasterCream,
  ];
  const facadeMat = facades[hash % facades.length];

  // Solid ricochet collider covering full palazzo footprint
  ctx.addBoxCollider(`palazzo_${gx}_${gz}`, cx, 0, cz, ts, height, ts, ctx.materials.proxy, {
    isBankWall: true,
    isLowProp: false,
    isWalkable: true,
    district,
    castShadow: false,
    receiveShadow: false,
  });

  // 0.8m Istrian stone base plinth
  const plinth = new THREE.Mesh(ctx.getBoxGeo(ts + 0.08, 0.8, ts + 0.08), ctx.materials.istrian);
  plinth.position.set(cx, 0.4, cz);
  plinth.castShadow = true;
  plinth.receiveShadow = true;

  // Main plaster facade
  const bodyH = Math.max(2.0, height - 0.8);
  const body = new THREE.Mesh(ctx.getBoxGeo(ts, bodyH, ts), facadeMat);
  body.position.set(cx, 0.8 + bodyH * 0.5, cz);
  body.castShadow = true;
  body.receiveShadow = true;

  // Overhanging roof cornice & terracotta cap
  const cornice = new THREE.Mesh(ctx.getBoxGeo(ts + 0.24, 0.22, ts + 0.24), ctx.materials.istrian);
  cornice.position.set(cx, height + 0.11, cz);
  const roof = new THREE.Mesh(ctx.getBoxGeo(ts + 0.3, 0.3, ts + 0.3), ctx.materials.roofTile);
  roof.position.set(cx, height + 0.37, cz);
  roof.castShadow = true;

  ctx.rootGroup.add(plinth, body, cornice, roof);
}

export function buildRicochetPillar(
  ctx: VenicePrefabContext,
  gx: number,
  gz: number,
  height: number = 4.4,
  district: DistrictId = 'plaza'
): void {
  const cx = ctx.tileCenterX(gx);
  const cz = ctx.tileCenterZ(gz);

  // Thick 2.4m x 2.4m stone colonnade pier for predictable mid-arena bank angles
  ctx.addBoxCollider(`ricochet_pillar_${gx}_${gz}`, cx, 0, cz, 2.4, height, 2.4, ctx.materials.istrian, {
    isBankWall: true,
    isLowProp: false,
    isWalkable: true,
    district,
  });

  const basePlinth = new THREE.Mesh(ctx.getBoxGeo(2.7, 0.55, 2.7), ctx.materials.plasterCream);
  basePlinth.position.set(cx, 0.275, cz);
  basePlinth.receiveShadow = true;

  const capital = new THREE.Mesh(ctx.getBoxGeo(2.75, 0.35, 2.75), ctx.materials.plasterCream);
  capital.position.set(cx, height + 0.175, cz);
  capital.castShadow = true;

  ctx.rootGroup.add(basePlinth, capital);
}

export function buildStairFlight(
  ctx: VenicePrefabContext,
  gx: number,
  gz: number,
  dir: 'N' | 'S' | 'E' | 'W',
  riseHeight: number = 2.8
): void {
  const ts = ctx.tileSize;
  const cx = ctx.tileCenterX(gx);
  const cz = ctx.tileCenterZ(gz);
  const steps = 11; // ~0.25m step rise
  const stepH = riseHeight / steps;
  const stepRun = ts / steps;
  const alongZ = dir === 'N' || dir === 'S';
  const climbDir = dir === 'S' || dir === 'E' ? 1 : -1;

  for (let s = 0; s < steps; s++) {
    const topY = (s + 1) * stepH;
    const yBot = Math.max(0, topY - 0.3);
    const off = climbDir * (-ts * 0.5 + (s + 0.5) * stepRun);
    const sx = alongZ ? cx : cx + off;
    const sz = alongZ ? cz + off : cz;
    const sw = alongZ ? ts - 0.2 : stepRun + 0.04;
    const sd = alongZ ? stepRun + 0.04 : ts - 0.2;
    ctx.addBoxCollider(`stair_${gx}_${gz}_${s}`, sx, yBot, sz, sw, topY - yBot, sd, ctx.materials.istrian, {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      district: 'rooftops',
      castShadow: false,
    });
  }
}

export function buildMarketAwning(
  ctx: VenicePrefabContext,
  gx: number,
  gz: number,
  yaw: number = 0
): void {
  const cx = ctx.tileCenterX(gx);
  const cz = ctx.tileCenterZ(gz);
  const id = `awning_${gx}_${gz}`;
  const awningMat = (gx + gz) % 2 === 0 ? ctx.materials.awningRed : ctx.materials.awningOlive;

  // Low walkable counter
  ctx.addBoxCollider(`${id}_counter`, cx, 0, cz, 1.9, 0.88, 2.1, ctx.materials.woodCrate, {
    isBankWall: false,
    isLowProp: true,
    isWalkable: true,
    district: 'market',
  });

  // Anchored wooden posts
  const postOffsets = [
    [-0.95, -1.05],
    [0.95, -1.05],
    [-0.95, 1.05],
    [0.95, 1.05],
  ];
  for (const [ox, oz] of postOffsets) {
    const post = new THREE.Mesh(ctx.getBoxGeo(0.12, 2.35, 0.12), ctx.materials.woodCrate);
    post.position.set(cx + ox, 1.175, cz + oz);
    post.castShadow = true;
    ctx.rootGroup.add(post);
  }

  // Striped canopy visual + bounce pad trigger (14.7 upward velocity)
  const canopy = new THREE.Mesh(ctx.getBoxGeo(2.8, 0.16, 2.8), awningMat);
  canopy.position.set(cx, 2.42, cz);
  canopy.rotation.y = yaw;
  canopy.castShadow = true;
  ctx.rootGroup.add(canopy);

  ctx.addBoxCollider(id, cx, 2.25, cz, 2.7, 0.25, 2.7, ctx.materials.proxy, {
    isBankWall: false,
    isLowProp: true,
    isWalkable: true,
    isBouncePad: true,
    bounceVelocity: GameConfig.player.awningBounceVelY,
    district: 'market',
    castShadow: false,
    receiveShadow: false,
  });
}

export function buildCanalQuay(
  ctx: VenicePrefabContext,
  gx: number,
  gz: number
): void {
  const ts = ctx.tileSize;
  const cx = ctx.tileCenterX(gx);
  const cz = ctx.tileCenterZ(gz);

  // Stepped Istrian stone waterfront edge
  ctx.addBoxCollider(`quay_step_${gx}_${gz}`, cx, -0.38, cz, ts, 0.28, ts, ctx.materials.istrian, {
    isBankWall: false,
    isLowProp: true,
    isWalkable: true,
    district: 'canal',
    castShadow: false,
  });

  // Mooring bollard on corner
  const bollard = new THREE.Mesh(
    ctx.trackGeo(new THREE.CylinderGeometry(0.14, 0.18, 0.65, 8)),
    ctx.materials.iron
  );
  bollard.position.set(cx - ts * 0.35, 0.22, cz - ts * 0.35);
  bollard.castShadow = true;
  ctx.rootGroup.add(bollard);
}

export function buildArchedBridge(
  ctx: VenicePrefabContext,
  startGx: number,
  startGz: number,
  endGx: number,
  endGz: number
): void {
  const ts = ctx.tileSize;
  const gw = Math.abs(endGx - startGx) + 1;
  const gd = Math.abs(endGz - startGz) + 1;
  const alongX = gw >= gd;
  const spanLen = (alongX ? gw : gd) * ts;
  const crossLen = (alongX ? gd : gw) * ts;
  const cx = (ctx.tileCenterX(Math.min(startGx, endGx)) + ctx.tileCenterX(Math.max(startGx, endGx))) * 0.5;
  const cz = (ctx.tileCenterZ(Math.min(startGz, endGz)) + ctx.tileCenterZ(Math.max(startGz, endGz))) * 0.5;

  const stepCount = Math.max(10, Math.round(spanLen * 1.1));
  const stepWidth = spanLen / stepCount;
  const peakSteps = stepCount * 0.5;

  for (let s = 0; s < stepCount; s++) {
    const distFromEdge = Math.min(s + 1, stepCount - s);
    const t = Math.min(1, distFromEdge / Math.max(1, peakSteps - 0.5));
    const topY = Math.round(t * 1.6 * 100) / 100;
    const yBottom = -2.0; // Extend piers down to canal bed so nothing floats
    const h = topY - yBottom;
    const offset = -spanLen * 0.5 + (s + 0.5) * stepWidth;
    const sx = alongX ? cx + offset : cx;
    const sz = alongX ? cz : cz + offset;
    const sw = alongX ? stepWidth + 0.02 : crossLen;
    const sd = alongX ? crossLen : stepWidth + 0.02;

    ctx.addBoxCollider(`rialto_arch_step_${s}`, sx, yBottom, sz, sw, h, sd, ctx.materials.istrian, {
      isBankWall: true,
      isLowProp: true,
      isWalkable: true,
      isBridge: true,
      district: 'canal',
      castShadow: false,
    });
  }
}
