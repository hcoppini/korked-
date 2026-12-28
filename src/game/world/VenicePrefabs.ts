import * as THREE from 'three';
import { GameConfig } from '../config/GameConfig.js';
import type { DistrictId } from '../types/WorldTypes.js';
import type {
  VeniceBridgeSpec,
  VeniceGondolaSpec,
  VeniceMarketStallSpec,
  VenicePalazzoSpec,
  VenicePlasterTone,
  VeniceStairSpec,
  VeniceTerraceSpec,
  VeniceTowerSpec,
} from './VeniceMapBlueprint.js';

export interface VenicePrefabContext {
  rootGroup: THREE.Group;
  tileSize: number;
  halfSize?: number;
  isLowPowerGpu?: boolean;
  tileCenterX: (gx: number) => number;
  tileCenterZ: (gz: number) => number;
  gridOrigin?: number;
  getBoxGeo: (w: number, h: number, d: number) => THREE.BoxGeometry;
  trackGeo: <T extends THREE.BufferGeometry>(geo: T) => T;
  trackMat?: <T extends THREE.Material>(mat: T) => T;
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
  registerAwningAnim?: (id: string, visualGroup: THREE.Group, baseY: number) => void;
  registerGondolaAnim?: (group: THREE.Group, baseY: number, phase: number) => void;
  registerFountainJet?: (mesh: THREE.Mesh, baseY: number, phase: number) => void;
  materials: {
    proxy: THREE.Material;
    waterMat?: THREE.Material;
    fountainWaterMat?: THREE.Material;
    lagoonWaterMat?: THREE.Material;
    plasterTerracotta: THREE.Material;
    plasterOchre: THREE.Material;
    plasterGold: THREE.Material;
    plasterCream: THREE.Material;
    plasterRose?: THREE.Material;
    istrian: THREE.Material;
    masegni?: THREE.Material;
    piazzaInlay?: THREE.Material;
    roofTerraceFloor?: THREE.Material;
    canalBed?: THREE.Material;
    roofTile: THREE.Material;
    woodDark?: THREE.Material;
    woodCrate: THREE.Material;
    shutter: THREE.Material;
    windowGlass: THREE.Material;
    iron: THREE.Material;
    brass?: THREE.Material;
    bronze?: THREE.Material;
    gold?: THREE.Material;
    awningRed: THREE.Material;
    awningTeal?: THREE.Material;
    awningOlive: THREE.Material;
    flowerBox?: THREE.Material;
    foliage?: THREE.Material;
    blossom?: THREE.Material;
    gondolaHull?: THREE.Material;
    gondolaVelvet?: THREE.Material;
    palineRed?: THREE.Material;
    palineBlue?: THREE.Material;
  };
}

interface ResolvedMaterials {
  proxy: THREE.Material;
  waterMat: THREE.Material;
  fountainWaterMat: THREE.Material;
  lagoonWaterMat: THREE.Material;
  plasterTerracotta: THREE.Material;
  plasterOchre: THREE.Material;
  plasterGold: THREE.Material;
  plasterCream: THREE.Material;
  plasterRose: THREE.Material;
  istrian: THREE.Material;
  masegni: THREE.Material;
  piazzaInlay: THREE.Material;
  roofTerraceFloor: THREE.Material;
  canalBed: THREE.Material;
  roofTile: THREE.Material;
  woodDark: THREE.Material;
  woodCrate: THREE.Material;
  shutter: THREE.Material;
  windowGlass: THREE.Material;
  iron: THREE.Material;
  brass: THREE.Material;
  bronze: THREE.Material;
  gold: THREE.Material;
  awningRed: THREE.Material;
  awningTeal: THREE.Material;
  awningOlive: THREE.Material;
  flowerBox: THREE.Material;
  foliage: THREE.Material;
  blossom: THREE.Material;
  gondolaHull: THREE.Material;
  gondolaVelvet: THREE.Material;
  palineRed: THREE.Material;
  palineBlue: THREE.Material;
  amberGlow: THREE.Material;
  ferroSilver: THREE.Material;
  waterJetMat: THREE.Material;
  citrusOrange: THREE.Material;
  citrusLemon: THREE.Material;
  wineBottle: THREE.Material;
  displayGlassMat: THREE.Material;
  gelatoPink: THREE.Material;
  gelatoMint: THREE.Material;
  gelatoCream: THREE.Material;
  pastryGold: THREE.Material;
  stripedAwningRed: THREE.Material;
  stripedAwningTeal: THREE.Material;
  stripedAwningOlive: THREE.Material;
  pennantMats: THREE.Material[];
  distantWarmMat: THREE.Material;
  distantRoseMat: THREE.Material;
  distantOchreMat: THREE.Material;
  distantRoofMat: THREE.Material;
  saluteDomeMat: THREE.Material;
}

interface PrefabCache {
  mats: ResolvedMaterials;
  geos: Map<string, THREE.BufferGeometry>;
}

const PREFAB_CACHE = new WeakMap<THREE.Material, PrefabCache>();

function trackGeo<T extends THREE.BufferGeometry>(ctx: VenicePrefabContext, geo: T): T {
  return ctx.trackGeo(geo);
}

function trackMat<T extends THREE.Material>(ctx: VenicePrefabContext, mat: T): T {
  return ctx.trackMat ? ctx.trackMat(mat) : mat;
}

function makeStdMat(
  ctx: VenicePrefabContext,
  params: THREE.MeshStandardMaterialParameters
): THREE.Material {
  if (ctx.isLowPowerGpu) {
    const isGlossy = (params.metalness ?? 0) > 0.2 || (params.roughness ?? 0.8) < 0.35;
    if (isGlossy) {
      return trackMat(
        ctx,
        new THREE.MeshPhongMaterial({
          color: params.color,
          map: params.map,
          emissive: params.emissive,
          emissiveIntensity: params.emissiveIntensity,
          transparent: params.transparent,
          opacity: params.opacity,
          side: params.side,
          shininess: 85,
          specular: new THREE.Color(0xffe9c4),
        })
      );
    }
    return trackMat(
      ctx,
      new THREE.MeshLambertMaterial({
        color: params.color,
        map: params.map,
        emissive: params.emissive,
        emissiveIntensity: params.emissiveIntensity,
        transparent: params.transparent,
        opacity: params.opacity,
        side: params.side,
      })
    );
  }
  return trackMat(ctx, new THREE.MeshStandardMaterial(params));
}

function createTerraceHerringboneMat(ctx: VenicePrefabContext): THREE.Material {
  if (typeof document === 'undefined') {
    return makeStdMat(ctx, { color: 0xcc725a, roughness: 0.78, metalness: 0.03 });
  }
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const c2d = canvas.getContext('2d');
  if (!c2d) {
    return makeStdMat(ctx, { color: 0xcc725a, roughness: 0.78, metalness: 0.03 });
  }

  // Warm sunlit sandy-ivory lime mortar bed
  c2d.fillStyle = '#dfd0b8';
  c2d.fillRect(0, 0, size, size);

  const unit = 16;
  const grid = size / unit; // 16 (divisible by 4 for seamless herringbone)
  const gap = 2;
  const brickLen = unit * 2 - gap;
  const brickWid = unit - gap;
  const tones = ['#d47a63', '#c86c56', '#de8870', '#bf644f', '#d9816a', '#cf735c'];

  const drawBrick = (x: number, y: number, w: number, h: number, tone: string): void => {
    c2d.fillStyle = tone;
    c2d.fillRect(x, y, w, h);
    c2d.fillStyle = 'rgba(255, 238, 224, 0.24)';
    c2d.fillRect(x + 1, y + 1, w - 2, 2);
    c2d.fillRect(x + 1, y + 1, 2, h - 2);
    c2d.fillStyle = 'rgba(92, 38, 26, 0.18)';
    c2d.fillRect(x + 1, y + h - 2, w - 2, 1.5);
  };

  for (let gy = 0; gy < grid; gy++) {
    for (let gx = 0; gx < grid; gx++) {
      const phase = (gx + gy) % 4;
      if (phase !== 0 && phase !== 2) continue;
      const horizontal = phase === 0;
      const bx = gx * unit + gap * 0.5;
      const by = gy * unit + gap * 0.5;
      const bw = horizontal ? brickLen : brickWid;
      const bh = horizontal ? brickWid : brickLen;
      const tone = tones[(gx * 7 + gy * 13) % tones.length] ?? '#d47a63';
      drawBrick(bx, by, bw, bh, tone);
      if (bx + bw > size) drawBrick(bx - size, by, bw, bh, tone);
      if (by + bh > size) drawBrick(bx, by - size, bw, bh, tone);
      if (bx + bw > size && by + bh > size) drawBrick(bx - size, by - size, bw, bh, tone);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  return makeStdMat(ctx, {
    color: 0xffffff,
    map: tex,
    roughness: 0.76,
    metalness: 0.03,
  });
}

function createStripedAwningMat(
  ctx: VenicePrefabContext,
  primaryHex: string,
  fallbackColor: number
): THREE.Material {
  if (typeof document === 'undefined') {
    return makeStdMat(ctx, { color: fallbackColor, roughness: 0.82, side: THREE.DoubleSide });
  }
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const c2d = canvas.getContext('2d');
  if (!c2d) {
    return makeStdMat(ctx, { color: fallbackColor, roughness: 0.82, side: THREE.DoubleSide });
  }
  const stripeW = size / 4;
  for (let i = 0; i < 4; i++) {
    c2d.fillStyle = i % 2 === 0 ? primaryHex : '#f8f1e3';
    c2d.fillRect(i * stripeW, 0, stripeW, size);
    // Subtle woven fabric seam line
    c2d.fillStyle = 'rgba(30, 20, 10, 0.09)';
    c2d.fillRect(i * stripeW, 0, 2, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  return makeStdMat(ctx, {
    color: 0xffffff,
    map: tex,
    roughness: 0.84,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
}

function getCache(ctx: VenicePrefabContext): PrefabCache {
  const existing = PREFAB_CACHE.get(ctx.materials.istrian);
  if (existing) return existing;

  const m = ctx.materials;
  const fallbackWater =
    m.waterMat ??
    makeStdMat(ctx, {
      color: 0x168077,
      roughness: 0.14,
      metalness: 0.2,
      transparent: true,
      opacity: 0.84,
    });

  const mats: ResolvedMaterials = {
    proxy: m.proxy,
    waterMat: fallbackWater,
    fountainWaterMat:
      m.fountainWaterMat ??
      makeStdMat(ctx, {
        color: 0x2dd4bf,
        roughness: 0.08,
        metalness: 0.18,
        transparent: true,
        opacity: 0.8,
      }),
    lagoonWaterMat: m.lagoonWaterMat ?? fallbackWater,
    plasterTerracotta: m.plasterTerracotta,
    plasterOchre: m.plasterOchre,
    plasterGold: m.plasterGold,
    plasterCream: m.plasterCream,
    plasterRose: m.plasterRose ?? makeStdMat(ctx, { color: 0xd48672, roughness: 0.88 }),
    istrian: m.istrian,
    masegni: m.masegni ?? makeStdMat(ctx, { color: 0x8d867c, roughness: 0.88 }),
    piazzaInlay: m.piazzaInlay ?? makeStdMat(ctx, { color: 0xe6dcc8, roughness: 0.72 }),
    roofTerraceFloor: m.roofTerraceFloor ?? createTerraceHerringboneMat(ctx),
    canalBed: m.canalBed ?? makeStdMat(ctx, { color: 0x455853, roughness: 0.94 }),
    roofTile: m.roofTile,
    woodDark: m.woodDark ?? makeStdMat(ctx, { color: 0x3b2314, roughness: 0.78 }),
    woodCrate: m.woodCrate,
    shutter: m.shutter,
    windowGlass: m.windowGlass,
    iron: m.iron,
    brass: m.brass ?? makeStdMat(ctx, { color: 0xd99b38, roughness: 0.3, metalness: 0.82 }),
    bronze: m.bronze ?? makeStdMat(ctx, { color: 0x8c6239, roughness: 0.42, metalness: 0.75 }),
    gold: m.gold ?? makeStdMat(ctx, { color: 0xf5b82e, roughness: 0.24, metalness: 0.88 }),
    awningRed: m.awningRed,
    awningTeal: m.awningTeal ?? makeStdMat(ctx, { color: 0x2a9d8f, roughness: 0.82 }),
    awningOlive: m.awningOlive,
    flowerBox: m.flowerBox ?? makeStdMat(ctx, { color: 0x9a4b32, roughness: 0.86 }),
    foliage: m.foliage ?? makeStdMat(ctx, { color: 0x3f7339, roughness: 0.84 }),
    blossom: m.blossom ?? makeStdMat(ctx, { color: 0xe11d48, roughness: 0.72 }),
    gondolaHull: m.gondolaHull ?? makeStdMat(ctx, { color: 0x111827, roughness: 0.24, metalness: 0.16 }),
    gondolaVelvet: m.gondolaVelvet ?? makeStdMat(ctx, { color: 0x991b1b, roughness: 0.92 }),
    palineRed: m.palineRed ?? makeStdMat(ctx, { color: 0xc23b2b, roughness: 0.64 }),
    palineBlue: m.palineBlue ?? makeStdMat(ctx, { color: 0x1d4ed8, roughness: 0.64 }),
    amberGlow: makeStdMat(ctx, {
      color: 0xffe4a0,
      emissive: 0xffa726,
      emissiveIntensity: 1.45,
      roughness: 0.25,
    }),
    ferroSilver: makeStdMat(ctx, { color: 0xe2e8f0, roughness: 0.2, metalness: 0.92 }),
    waterJetMat: makeStdMat(ctx, {
      color: 0xe0f7ff,
      emissive: 0x7dd3fc,
      emissiveIntensity: 0.32,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.72,
    }),
    citrusOrange: makeStdMat(ctx, { color: 0xf97316, roughness: 0.65 }),
    citrusLemon: makeStdMat(ctx, { color: 0xfacc15, roughness: 0.65 }),
    wineBottle: makeStdMat(ctx, { color: 0x15803d, roughness: 0.18, metalness: 0.15 }),
    displayGlassMat: makeStdMat(ctx, {
      color: 0xe0f2fe,
      roughness: 0.08,
      metalness: 0.16,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    gelatoPink: makeStdMat(ctx, { color: 0xf472b6, roughness: 0.55 }),
    gelatoMint: makeStdMat(ctx, { color: 0x4ade80, roughness: 0.55 }),
    gelatoCream: makeStdMat(ctx, { color: 0xfef3c7, roughness: 0.55 }),
    pastryGold: makeStdMat(ctx, { color: 0xd97706, roughness: 0.68 }),
    stripedAwningRed: createStripedAwningMat(ctx, '#b91c1c', 0xb91c1c),
    stripedAwningTeal: createStripedAwningMat(ctx, '#0f766e', 0x0f766e),
    stripedAwningOlive: createStripedAwningMat(ctx, '#4d7c0f', 0x4d7c0f),
    pennantMats: [
      makeStdMat(ctx, { color: 0xc2410c, roughness: 0.85, side: THREE.DoubleSide }),
      makeStdMat(ctx, { color: 0xeab308, roughness: 0.85, side: THREE.DoubleSide }),
      makeStdMat(ctx, { color: 0x0284c7, roughness: 0.85, side: THREE.DoubleSide }),
      makeStdMat(ctx, { color: 0xfef3c7, roughness: 0.85, side: THREE.DoubleSide }),
    ],
    distantWarmMat: makeStdMat(ctx, { color: 0xe5ceb0, roughness: 0.92 }),
    distantRoseMat: makeStdMat(ctx, { color: 0xd99a86, roughness: 0.92 }),
    distantOchreMat: makeStdMat(ctx, { color: 0xd9ad62, roughness: 0.92 }),
    distantRoofMat: makeStdMat(ctx, { color: 0x9e4c36, roughness: 0.9 }),
    saluteDomeMat: makeStdMat(ctx, { color: 0xc8c4bc, roughness: 0.72 }),
  };

  const cache: PrefabCache = { mats, geos: new Map() };
  PREFAB_CACHE.set(ctx.materials.istrian, cache);
  return cache;
}

function getCachedGeo<T extends THREE.BufferGeometry>(
  ctx: VenicePrefabContext,
  key: string,
  factory: () => T
): T {
  const cache = getCache(ctx);
  const existing = cache.geos.get(key);
  if (existing) return existing as T;
  const geo = trackGeo(ctx, factory());
  cache.geos.set(key, geo);
  return geo;
}

function getHalfSize(ctx: VenicePrefabContext): number {
  return ctx.halfSize ?? 72;
}

function getGridOrigin(ctx: VenicePrefabContext): number {
  return ctx.gridOrigin ?? -getHalfSize(ctx);
}

function resolvePlasterMat(mats: ResolvedMaterials, tone: VenicePlasterTone): THREE.Material {
  switch (tone) {
    case 'terracotta':
      return mats.plasterTerracotta;
    case 'ochre':
      return mats.plasterOchre;
    case 'gold':
      return mats.plasterGold;
    case 'cream':
      return mats.plasterCream;
    case 'rose':
      return mats.plasterRose;
  }
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  opts?: {
    rx?: number;
    ry?: number;
    rz?: number;
    castShadow?: boolean;
    receiveShadow?: boolean;
  }
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (opts?.rx) mesh.rotation.x = opts.rx;
  if (opts?.ry) mesh.rotation.y = opts.ry;
  if (opts?.rz) mesh.rotation.z = opts.rz;
  mesh.castShadow = opts?.castShadow ?? false;
  mesh.receiveShadow = opts?.receiveShadow ?? true;
  parent.add(mesh);
  return mesh;
}

type Vec3 = [number, number, number];
type Vec2 = [number, number];

function pushTri(
  positions: number[],
  uvs: number[],
  a: Vec3,
  b: Vec3,
  c: Vec3,
  uva: Vec2,
  uvb: Vec2,
  uvc: Vec2
): void {
  positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  uvs.push(uva[0], uva[1], uvb[0], uvb[1], uvc[0], uvc[1]);
}

function pushQuad(
  positions: number[],
  uvs: number[],
  a: Vec3,
  b: Vec3,
  c: Vec3,
  d: Vec3,
  uva: Vec2,
  uvb: Vec2,
  uvc: Vec2,
  uvd: Vec2
): void {
  pushTri(positions, uvs, a, b, c, uva, uvb, uvc);
  pushTri(positions, uvs, a, c, d, uva, uvc, uvd);
}

function finalizeCustomGeo(positions: number[], uvs: number[]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 4-slope pitched hipped terracotta roof BufferGeometry with accurate slope UVs.
 */
function getHippedRoofGeo(
  ctx: VenicePrefabContext,
  w: number,
  d: number,
  roofH: number,
  overhang: number
): THREE.BufferGeometry {
  const key = `hip_${w.toFixed(2)}_${d.toFixed(2)}_${roofH.toFixed(2)}_${overhang.toFixed(2)}`;
  return getCachedGeo(ctx, key, () => {
    const hw = w * 0.5 + overhang;
    const hd = d * 0.5 + overhang;
    const positions: number[] = [];
    const uvs: number[] = [];
    const tileScale = 2.4;

    const nw: Vec3 = [-hw, 0, -hd];
    const ne: Vec3 = [hw, 0, -hd];
    const se: Vec3 = [hw, 0, hd];
    const sw: Vec3 = [-hw, 0, hd];

    if (w >= d) {
      const rx = Math.max(0, hw - hd);
      const r0: Vec3 = [-rx, roofH, 0];
      const r1: Vec3 = [rx, roofH, 0];
      const slopeLen = Math.hypot(hd, roofH) / tileScale;
      const eaveU = (hw * 2) / tileScale;
      const ridgeU0 = (hw - rx) / tileScale;
      const ridgeU1 = (hw + rx) / tileScale;

      // North slope (-Z)
      pushQuad(positions, uvs, ne, nw, r0, r1, [0, 0], [eaveU, 0], [ridgeU1, slopeLen], [ridgeU0, slopeLen]);
      // South slope (+Z)
      pushQuad(positions, uvs, sw, se, r1, r0, [0, 0], [eaveU, 0], [ridgeU1, slopeLen], [ridgeU0, slopeLen]);

      const hipBaseU = (hd * 2) / tileScale;
      const hipSlope = Math.hypot(hd, roofH) / tileScale;
      // West hip (-X)
      pushTri(positions, uvs, nw, sw, r0, [0, 0], [hipBaseU, 0], [hipBaseU * 0.5, hipSlope]);
      // East hip (+X)
      pushTri(positions, uvs, se, ne, r1, [0, 0], [hipBaseU, 0], [hipBaseU * 0.5, hipSlope]);
    } else {
      const rz = Math.max(0, hd - hw);
      const r0: Vec3 = [0, roofH, -rz];
      const r1: Vec3 = [0, roofH, rz];
      const slopeLen = Math.hypot(hw, roofH) / tileScale;
      const eaveU = (hd * 2) / tileScale;
      const ridgeU0 = (hd - rz) / tileScale;
      const ridgeU1 = (hd + rz) / tileScale;

      // West slope (-X)
      pushQuad(positions, uvs, nw, sw, r1, r0, [0, 0], [eaveU, 0], [ridgeU1, slopeLen], [ridgeU0, slopeLen]);
      // East slope (+X)
      pushQuad(positions, uvs, se, ne, r0, r1, [0, 0], [eaveU, 0], [ridgeU1, slopeLen], [ridgeU0, slopeLen]);

      const hipBaseU = (hw * 2) / tileScale;
      const hipSlope = Math.hypot(hw, roofH) / tileScale;
      // North hip (-Z)
      pushTri(positions, uvs, ne, nw, r0, [0, 0], [hipBaseU, 0], [hipBaseU * 0.5, hipSlope]);
      // South hip (+Z)
      pushTri(positions, uvs, sw, se, r1, [0, 0], [hipBaseU, 0], [hipBaseU * 0.5, hipSlope]);
    }

    // Underside soffit so overhang never vanishes from below
    pushQuad(positions, uvs, nw, ne, se, sw, [0, 0], [1, 0], [1, 1], [0, 1]);

    return finalizeCustomGeo(positions, uvs);
  });
}

function getGabledRoofSlopesGeo(
  ctx: VenicePrefabContext,
  w: number,
  d: number,
  roofH: number,
  overhang: number,
  axis: 'x' | 'z'
): THREE.BufferGeometry {
  const key = `gable_slopes_${axis}_${w.toFixed(2)}_${d.toFixed(2)}_${roofH.toFixed(2)}_${overhang.toFixed(2)}`;
  return getCachedGeo(ctx, key, () => {
    const hw = w * 0.5 + overhang;
    const hd = d * 0.5 + overhang;
    const positions: number[] = [];
    const uvs: number[] = [];
    const tileScale = 2.4;

    const nw: Vec3 = [-hw, 0, -hd];
    const ne: Vec3 = [hw, 0, -hd];
    const se: Vec3 = [hw, 0, hd];
    const sw: Vec3 = [-hw, 0, hd];

    if (axis === 'x') {
      const r0: Vec3 = [-hw, roofH, 0];
      const r1: Vec3 = [hw, roofH, 0];
      const uLen = (hw * 2) / tileScale;
      const vLen = Math.hypot(hd, roofH) / tileScale;
      pushQuad(positions, uvs, ne, nw, r0, r1, [0, 0], [uLen, 0], [uLen, vLen], [0, vLen]);
      pushQuad(positions, uvs, sw, se, r1, r0, [0, 0], [uLen, 0], [uLen, vLen], [0, vLen]);
      // Underside eaves soffit
      pushQuad(positions, uvs, nw, ne, r1, r0, [0, 0], [1, 0], [1, 1], [0, 1]);
      pushQuad(positions, uvs, se, sw, r0, r1, [0, 0], [1, 0], [1, 1], [0, 1]);
    } else {
      const r0: Vec3 = [0, roofH, -hd];
      const r1: Vec3 = [0, roofH, hd];
      const uLen = (hd * 2) / tileScale;
      const vLen = Math.hypot(hw, roofH) / tileScale;
      pushQuad(positions, uvs, nw, sw, r1, r0, [0, 0], [uLen, 0], [uLen, vLen], [0, vLen]);
      pushQuad(positions, uvs, se, ne, r0, r1, [0, 0], [uLen, 0], [uLen, vLen], [0, vLen]);
      pushQuad(positions, uvs, sw, nw, r0, r1, [0, 0], [1, 0], [1, 1], [0, 1]);
      pushQuad(positions, uvs, ne, se, r1, r0, [0, 0], [1, 0], [1, 1], [0, 1]);
    }

    return finalizeCustomGeo(positions, uvs);
  });
}

function getGableEndWallsGeo(
  ctx: VenicePrefabContext,
  w: number,
  d: number,
  roofH: number,
  axis: 'x' | 'z'
): THREE.BufferGeometry {
  const key = `gable_ends_${axis}_${w.toFixed(2)}_${d.toFixed(2)}_${roofH.toFixed(2)}`;
  return getCachedGeo(ctx, key, () => {
    const hw = w * 0.5;
    const hd = d * 0.5;
    const positions: number[] = [];
    const uvs: number[] = [];

    if (axis === 'x') {
      // West triangle (-X)
      pushTri(
        positions,
        uvs,
        [-hw, 0, -hd],
        [-hw, 0, hd],
        [-hw, roofH, 0],
        [0, 0],
        [1, 0],
        [0.5, 0.7]
      );
      // East triangle (+X)
      pushTri(
        positions,
        uvs,
        [hw, 0, hd],
        [hw, 0, -hd],
        [hw, roofH, 0],
        [0, 0],
        [1, 0],
        [0.5, 0.7]
      );
    } else {
      // North triangle (-Z)
      pushTri(
        positions,
        uvs,
        [hw, 0, -hd],
        [-hw, 0, -hd],
        [0, roofH, -hd],
        [0, 0],
        [1, 0],
        [0.5, 0.7]
      );
      // South triangle (+Z)
      pushTri(
        positions,
        uvs,
        [-hw, 0, hd],
        [hw, 0, hd],
        [0, roofH, hd],
        [0, 0],
        [1, 0],
        [0.5, 0.7]
      );
    }

    return finalizeCustomGeo(positions, uvs);
  });
}

/**
 * Curved semicircular Venetian arch ring spanning [-halfSpan, +halfSpan] along X,
 * with arch rising from y=0 to y=archHeight, depth along Z.
 */
function getArchRingGeo(
  ctx: VenicePrefabContext,
  halfSpan: number,
  archHeight: number,
  ringThick: number,
  depth: number,
  segments: number = 12
): THREE.BufferGeometry {
  const key = `arch_ring_${halfSpan.toFixed(2)}_${archHeight.toFixed(2)}_${ringThick.toFixed(2)}_${depth.toFixed(2)}_${segments}`;
  return getCachedGeo(ctx, key, () => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const hz = depth * 0.5;
    const rxIn = Math.max(0.15, halfSpan - ringThick * 0.5);
    const ryIn = Math.max(0.15, archHeight - ringThick * 0.5);
    const rxOut = halfSpan + ringThick * 0.5;
    const ryOut = archHeight + ringThick * 0.5;

    for (let i = 0; i < segments; i++) {
      const a0 = Math.PI - (i / segments) * Math.PI;
      const a1 = Math.PI - ((i + 1) / segments) * Math.PI;
      const u0 = i / segments;
      const u1 = (i + 1) / segments;

      const ix0 = Math.cos(a0) * rxIn;
      const iy0 = Math.sin(a0) * ryIn;
      const ix1 = Math.cos(a1) * rxIn;
      const iy1 = Math.sin(a1) * ryIn;

      const ox0 = Math.cos(a0) * rxOut;
      const oy0 = Math.sin(a0) * ryOut;
      const ox1 = Math.cos(a1) * rxOut;
      const oy1 = Math.sin(a1) * ryOut;

      // Front face (+Z)
      pushQuad(positions, uvs, [ix0, iy0, hz], [ix1, iy1, hz], [ox1, oy1, hz], [ox0, oy0, hz], [u0, 0], [u1, 0], [u1, 1], [u0, 1]);
      // Back face (-Z)
      pushQuad(positions, uvs, [ox0, oy0, -hz], [ox1, oy1, -hz], [ix1, iy1, -hz], [ix0, iy0, -hz], [u0, 1], [u1, 1], [u1, 0], [u0, 0]);
      // Intrados (inner underside of arch)
      pushQuad(positions, uvs, [ix0, iy0, -hz], [ix1, iy1, -hz], [ix1, iy1, hz], [ix0, iy0, hz], [u0, 0], [u1, 0], [u1, 1], [u0, 1]);
      // Extrados (outer curve)
      pushQuad(positions, uvs, [ox0, oy0, hz], [ox1, oy1, hz], [ox1, oy1, -hz], [ox0, oy0, -hz], [u0, 0], [u1, 0], [u1, 1], [u0, 1]);
    }

    return finalizeCustomGeo(positions, uvs);
  });
}

/**
 * Curved spandrel fill wall between a semicircular arch extrados and a rectangular entablature top.
 */
function getArchSpandrelGeo(
  ctx: VenicePrefabContext,
  halfSpan: number,
  archHeight: number,
  topHeight: number,
  depth: number,
  segments: number = 12
): THREE.BufferGeometry {
  const key = `arch_spandrel_${halfSpan.toFixed(2)}_${archHeight.toFixed(2)}_${topHeight.toFixed(2)}_${depth.toFixed(2)}_${segments}`;
  return getCachedGeo(ctx, key, () => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const hz = depth * 0.5;

    for (let i = 0; i < segments; i++) {
      const a0 = Math.PI - (i / segments) * Math.PI;
      const a1 = Math.PI - ((i + 1) / segments) * Math.PI;
      const x0 = Math.cos(a0) * halfSpan;
      const y0 = Math.sin(a0) * archHeight;
      const x1 = Math.cos(a1) * halfSpan;
      const y1 = Math.sin(a1) * archHeight;
      const u0 = (x0 + halfSpan) / (halfSpan * 2);
      const u1 = (x1 + halfSpan) / (halfSpan * 2);
      const v0 = y0 / topHeight;
      const v1 = y1 / topHeight;

      // Front (+Z)
      pushQuad(positions, uvs, [x0, y0, hz], [x1, y1, hz], [x1, topHeight, hz], [x0, topHeight, hz], [u0, v0], [u1, v1], [u1, 1], [u0, 1]);
      // Back (-Z)
      pushQuad(positions, uvs, [x0, topHeight, -hz], [x1, topHeight, -hz], [x1, y1, -hz], [x0, y0, -hz], [u0, 1], [u1, 1], [u1, v1], [u0, v0]);
    }

    return finalizeCustomGeo(positions, uvs);
  });
}

/**
 * Sloped triangular side stringer wedge for staircases.
 */
function getStairStringerGeo(
  ctx: VenicePrefabContext,
  runLen: number,
  riseH: number,
  thickness: number
): THREE.BufferGeometry {
  const key = `stringer_${runLen.toFixed(2)}_${riseH.toFixed(2)}_${thickness.toFixed(2)}`;
  return getCachedGeo(ctx, key, () => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const hx = runLen * 0.5;
    const hz = thickness * 0.5;
    const b0: Vec3 = [-hx, 0, 0];
    const b1: Vec3 = [hx, 0, 0];
    const t1: Vec3 = [hx, riseH, 0];

    // +Z side
    pushTri(positions, uvs, [b0[0], 0, hz], [b1[0], 0, hz], [t1[0], riseH, hz], [0, 0], [1, 0], [1, 1]);
    // -Z side
    pushTri(positions, uvs, [b1[0], 0, -hz], [b0[0], 0, -hz], [t1[0], riseH, -hz], [1, 0], [0, 0], [1, 1]);
    // Back (+X vertical face)
    pushQuad(positions, uvs, [hx, 0, hz], [hx, 0, -hz], [hx, riseH, -hz], [hx, riseH, hz], [0, 0], [1, 0], [1, 1], [0, 1]);
    // Sloped top underside/ramp face
    pushQuad(positions, uvs, [-hx, 0, -hz], [hx, riseH, -hz], [hx, riseH, hz], [-hx, 0, hz], [0, 0], [1, 0], [1, 1], [0, 1]);

    return finalizeCustomGeo(positions, uvs);
  });
}

/**
 * Shared Venetian Gothic Arched Window (+ shutters + optional Juliette balcony & flower box).
 * Built in local window space where +Z points outward from the facade, y=0 is sill bottom.
 */
function attachVenetianWindow(
  ctx: VenicePrefabContext,
  parent: THREE.Object3D,
  x: number,
  sillY: number,
  z: number,
  rotY: number,
  hasBalcony: boolean
): void {
  const { mats } = getCache(ctx);
  const g = new THREE.Group();
  g.position.set(x, sillY, z);
  g.rotation.y = rotY;

  const winW = 1.12;
  const winH = 1.62;

  if (ctx.isLowPowerGpu) {
    // Lean 4-box Venetian shuttered window (cuts ~25k micro-triangles on software WebGL while preserving Venetian silhouette)
    addMesh(g, ctx.getBoxGeo(winW + 0.28, winH + 0.16, 0.08), mats.istrian, 0, winH * 0.5 + 0.08, 0.01);
    addMesh(g, ctx.getBoxGeo(winW, winH, 0.06), mats.windowGlass, 0, winH * 0.5 + 0.08, 0.045);
    addMesh(g, ctx.getBoxGeo(0.46, winH - 0.04, 0.07), mats.shutter, -winW * 0.5 - 0.34, winH * 0.5 + 0.08, 0.05);
    addMesh(g, ctx.getBoxGeo(0.46, winH - 0.04, 0.07), mats.shutter, winW * 0.5 + 0.34, winH * 0.5 + 0.08, 0.05);
    parent.add(g);
    return;
  }

  // Dark reflective recessed glass pane + unified Istrian stone surround frame & projecting sill
  addMesh(g, ctx.getBoxGeo(winW + 0.28, winH + 0.14, 0.08), mats.istrian, 0, winH * 0.5 + 0.08, 0.01);
  addMesh(g, ctx.getBoxGeo(winW, winH, 0.06), mats.windowGlass, 0, winH * 0.5 + 0.08, 0.045);
  addMesh(g, ctx.getBoxGeo(winW + 0.34, 0.14, 0.24), mats.istrian, 0, 0.02, 0.08);

  // Semicircular glass lunette & Istrian stone Gothic architrave hood (lean 4-segment arch)
  const archHalf = winW * 0.52;
  const archMatGeo = getArchRingGeo(ctx, archHalf, 0.44, 0.14, 0.16, 4);
  addMesh(g, archMatGeo, mats.istrian, 0, winH + 0.06, 0.05);
  const glassArcGeo = getCachedGeo(ctx, 'win_lunette_disc', () => new THREE.CircleGeometry(0.5, 5, 0, Math.PI));
  addMesh(g, glassArcGeo, mats.windowGlass, 0, winH + 0.06, 0.045);

  // Flanking Venetian green louvered shutters
  addMesh(g, ctx.getBoxGeo(0.46, winH - 0.04, 0.07), mats.shutter, -winW * 0.5 - 0.34, winH * 0.5 + 0.08, 0.05);
  addMesh(g, ctx.getBoxGeo(0.46, winH - 0.04, 0.07), mats.shutter, winW * 0.5 + 0.34, winH * 0.5 + 0.08, 0.05);

  if (hasBalcony) {
    // Stone corbel brackets + wrought-iron Juliette balcony + terracotta flower box
    addMesh(g, ctx.getBoxGeo(1.72, 0.14, 0.58), mats.istrian, 0, -0.05, 0.26);
    addMesh(g, ctx.getBoxGeo(0.18, 0.28, 0.44), mats.istrian, -0.62, -0.24, 0.2);
    addMesh(g, ctx.getBoxGeo(0.18, 0.28, 0.44), mats.istrian, 0.62, -0.24, 0.2);

    // Wrought-iron balcony railings
    addMesh(g, ctx.getBoxGeo(1.68, 0.05, 0.05), mats.iron, 0, 0.72, 0.52);
    addMesh(g, ctx.getBoxGeo(0.05, 0.05, 0.52), mats.iron, -0.82, 0.72, 0.26);
    addMesh(g, ctx.getBoxGeo(0.05, 0.05, 0.52), mats.iron, 0.82, 0.72, 0.26);
    for (const bx of [-0.68, 0, 0.68]) {
      addMesh(g, ctx.getBoxGeo(0.045, 0.74, 0.045), mats.iron, bx, 0.35, 0.52);
    }

    // Terracotta flower planter + lush greenery + geranium blooms
    addMesh(g, ctx.getBoxGeo(1.12, 0.24, 0.28), mats.flowerBox, 0, 0.14, 0.38);
    const shrubGeo = getCachedGeo(ctx, 'balcony_shrub_low', () => new THREE.OctahedronGeometry(0.24, 0));
    const bloomGeo = getCachedGeo(ctx, 'balcony_bloom_low', () => new THREE.OctahedronGeometry(0.11, 0));
    for (const fx of [-0.28, 0.28]) {
      addMesh(g, shrubGeo, mats.foliage, fx, 0.34, 0.39);
      addMesh(g, bloomGeo, mats.blossom, fx, 0.43, 0.47);
    }
  }

  parent.add(g);
}

/**
 * Flush arched timber doorway with Istrian stone surround for street-level palazzo faces.
 */
function attachGroundDoorway(
  ctx: VenicePrefabContext,
  parent: THREE.Object3D,
  x: number,
  baseY: number,
  z: number,
  rotY: number
): void {
  const { mats } = getCache(ctx);
  const g = new THREE.Group();
  g.position.set(x, baseY, z);
  g.rotation.y = rotY;

  addMesh(g, ctx.getBoxGeo(1.36, 2.38, 0.06), mats.woodDark, 0, 1.19, 0.015);
  if (ctx.isLowPowerGpu) {
    addMesh(g, ctx.getBoxGeo(1.64, 2.54, 0.08), mats.istrian, 0, 1.27, 0.0);
    parent.add(g);
    return;
  }
  addMesh(g, ctx.getBoxGeo(0.18, 2.5, 0.1), mats.istrian, -0.77, 1.25, 0.03);
  addMesh(g, ctx.getBoxGeo(0.18, 2.5, 0.1), mats.istrian, 0.77, 1.25, 0.03);
  const doorArch = getArchRingGeo(ctx, 0.76, 0.45, 0.18, 0.12, 5);
  addMesh(g, doorArch, mats.istrian, 0, 2.38, 0.03);
  addMesh(g, ctx.getBoxGeo(0.08, 0.16, 0.06), mats.brass, 0.42, 1.05, 0.06);

  parent.add(g);
}

/**
 * Iconic Venetian inverted-cone funnel chimney (*camino veneziano*).
 */
function attachVenetianChimney(
  ctx: VenicePrefabContext,
  parent: THREE.Object3D,
  x: number,
  baseY: number,
  z: number
): void {
  const { mats } = getCache(ctx);
  const g = new THREE.Group();
  g.position.set(x, baseY, z);

  // Brick flue stack
  addMesh(g, ctx.getBoxGeo(0.46, 1.25, 0.46), mats.plasterTerracotta, 0, 0.625, 0, { castShadow: true });
  // Neck collar
  addMesh(g, ctx.getBoxGeo(0.54, 0.12, 0.54), mats.istrian, 0, 1.26, 0);
  // Inverted cone Venetian pot
  const funnelGeo = getCachedGeo(
    ctx,
    'venetian_chimney_cone',
    () => new THREE.CylinderGeometry(0.42, 0.22, 0.7, 8)
  );
  addMesh(g, funnelGeo, mats.roofTile, 0, 1.66, 0, { castShadow: true });
  // Rim molding
  const rimGeo = getCachedGeo(
    ctx,
    'venetian_chimney_rim',
    () => new THREE.CylinderGeometry(0.46, 0.46, 0.08, 8)
  );
  addMesh(g, rimGeo, mats.istrian, 0, 2.02, 0);

  parent.add(g);
}

/**
 * Miniature pitched Venetian dormer window for sloped terracotta roofs.
 */
function attachRoofDormer(
  ctx: VenicePrefabContext,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  rotY: number,
  toneMat: THREE.Material
): void {
  const { mats } = getCache(ctx);
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;

  addMesh(g, ctx.getBoxGeo(1.1, 1.05, 1.2), toneMat, 0, 0.525, 0, { castShadow: true });
  addMesh(g, ctx.getBoxGeo(0.68, 0.72, 0.08), mats.windowGlass, 0, 0.52, 0.61);
  addMesh(g, ctx.getBoxGeo(0.84, 0.1, 0.14), mats.istrian, 0, 0.14, 0.62);
  const dormerRoof = getGabledRoofSlopesGeo(ctx, 1.15, 1.35, 0.52, 0.14, 'z');
  addMesh(g, dormerRoof, mats.roofTile, 0, 1.04, 0, { castShadow: true });

  parent.add(g);
}

/**
 * Shared perimeter facade detailer: adds stringcourse belts, Venetian Gothic windows,
 * cornice + eave rafters, and (optionally) ground plinth + street doors.
 */
function decoratePalazzoFacade(
  ctx: VenicePrefabContext,
  group: THREE.Object3D,
  opts: {
    cx: number;
    cz: number;
    w: number;
    d: number;
    baseY: number;
    height: number;
    toneMat: THREE.Material;
    hasGroundPlinth: boolean;
    arcadeSides?: Set<'n' | 's' | 'e' | 'w'>;
    seedStr: string;
    roofStyle?: 'hip' | 'gable_x' | 'gable_z' | 'flat_terrace';
  }
): void {
  const { mats } = getCache(ctx);
  const { cx, cz, w, d, baseY, height, toneMat, hasGroundPlinth, arcadeSides, seedStr } = opts;
  const halfArena = getHalfSize(ctx);
  const seed = hashString(seedStr);

  // Ground-floor rusticated Istrian limestone plinth (0..1.1m) on non-arcaded faces
  if (hasGroundPlinth) {
    const plinthH = 1.08;
    addMesh(group, ctx.getBoxGeo(w + 0.08, plinthH, d + 0.08), mats.istrian, cx, baseY + plinthH * 0.5, cz, {
      castShadow: false,
      receiveShadow: true,
    });
    // Subtle bevel belt atop plinth
    addMesh(group, ctx.getBoxGeo(w + 0.16, 0.12, d + 0.16), mats.istrian, cx, baseY + plinthH + 0.04, cz);
  }

  // Projecting Istrian stringcourse belts at y = 3.4m, 6.6m, 9.8m (strictly >= 2.8m)
  for (const beltH of [3.4, 6.6, 9.8]) {
    if (beltH < height - 0.35 && beltH >= 2.8) {
      addMesh(group, ctx.getBoxGeo(w + 0.22, 0.14, d + 0.22), mats.istrian, cx, baseY + beltH, cz);
    }
  }

  // Quoined Istrian corner pilasters for bold architectural silhouette & corner shadow depth
  const cornerPilasterW = 0.44;
  const pilasterStartY = hasGroundPlinth ? baseY + 1.08 : baseY + 3.8;
  const pilasterH = Math.max(1.2, baseY + height - pilasterStartY);
  const cornerSigns: Array<[number, number]> = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  for (const [sx, sz] of cornerSigns) {
    addMesh(
      group,
      ctx.getBoxGeo(cornerPilasterW, pilasterH, cornerPilasterW),
      mats.istrian,
      cx + sx * (w * 0.5 - 0.08),
      pilasterStartY + pilasterH * 0.5,
      cz + sz * (d * 0.5 - 0.08),
      { castShadow: false, receiveShadow: true }
    );
  }

  // Carved Istrian roof cornice + exposed dark wood eave rafters
  addMesh(group, ctx.getBoxGeo(w + 0.42, 0.28, d + 0.42), mats.istrian, cx, baseY + height - 0.08, cz);
  if (!ctx.isLowPowerGpu) {
    const rafterY = baseY + height - 0.26;
    for (let rx = -w * 0.5 + 1.1; rx <= w * 0.5 - 1.0; rx += 2.8) {
      addMesh(group, ctx.getBoxGeo(0.12, 0.14, d + 0.56), mats.woodDark, cx + rx, rafterY, cz);
    }
    for (let rz = -d * 0.5 + 1.1; rz <= d * 0.5 - 1.0; rz += 2.8) {
      addMesh(group, ctx.getBoxGeo(w + 0.56, 0.14, 0.12), mats.woodDark, cx, rafterY, cz + rz);
    }
  }

  // Story window sill Y levels (all strictly >= 4.0m so ground movement is 100% smooth)
  const windowStories: number[] = [];
  if (height >= 6.4) windowStories.push(4.15);
  if (height >= 9.4) windowStories.push(7.25);

  const faces: Array<{
    side: 'n' | 's' | 'e' | 'w';
    span: number;
    rotY: number;
    fixedCoord: number;
    isBorderOutside: boolean;
  }> = [
    { side: 'n', span: w, rotY: Math.PI, fixedCoord: cz - d * 0.5, isBorderOutside: cz - d * 0.5 <= -halfArena + 0.2 },
    { side: 's', span: w, rotY: 0, fixedCoord: cz + d * 0.5, isBorderOutside: cz + d * 0.5 >= halfArena - 0.2 },
    { side: 'w', span: d, rotY: -Math.PI * 0.5, fixedCoord: cx - w * 0.5, isBorderOutside: cx - w * 0.5 <= -halfArena + 0.2 },
    { side: 'e', span: d, rotY: Math.PI * 0.5, fixedCoord: cx + w * 0.5, isBorderOutside: cx + w * 0.5 >= halfArena - 0.2 },
  ];

  const accentAwningMats = [mats.awningRed, mats.awningTeal, mats.awningOlive];
  const buildingAwningMat = accentAwningMats[seed % accentAwningMats.length];

  for (const f of faces) {
    const spacing = ctx.isLowPowerGpu ? (f.isBorderOutside ? 11.0 : 8.2) : (f.isBorderOutside ? 8.5 : 6.2);
    const bays = Math.max(1, Math.round(f.span / spacing));
    const bayStep = f.span / bays;

    // Vertical mid-facade relief pilasters on wide street-facing palazzi to break up flat walls
    if (!f.isBorderOutside && f.span >= 14.0 && bays >= 2) {
      for (let b = 1; b < bays; b++) {
        const divOff = -f.span * 0.5 + b * bayStep;
        const px = f.side === 'n' || f.side === 's' ? cx + divOff : f.fixedCoord;
        const pz = f.side === 'n' || f.side === 's' ? f.fixedCoord : cz + divOff;
        const pw = f.side === 'n' || f.side === 's' ? 0.34 : 0.22;
        const pd = f.side === 'n' || f.side === 's' ? 0.22 : 0.34;
        addMesh(group, ctx.getBoxGeo(pw, pilasterH, pd), mats.istrian, px, pilasterStartY + pilasterH * 0.5, pz, {
          castShadow: false,
          receiveShadow: true,
        });
      }
    }

    // Ground street doors + warm iron wall-lantern brackets on non-arcaded street-facing facades
    if (!f.isBorderOutside && !arcadeSides?.has(f.side) && hasGroundPlinth) {
      const doorIdx = Math.floor(bays * 0.5);
      const offset = -f.span * 0.5 + (doorIdx + 0.5) * bayStep;
      const dx = f.side === 'n' || f.side === 's' ? cx + offset : f.fixedCoord;
      const dz = f.side === 'n' || f.side === 's' ? f.fixedCoord : cz + offset;
      attachGroundDoorway(ctx, group, dx, baseY, dz, f.rotY);
    }

    // Upper-floor Venetian Gothic arched windows + varied projecting awnings & balconies
    for (let sIdx = 0; sIdx < windowStories.length; sIdx++) {
      const sillY = baseY + windowStories[sIdx];
      for (let b = 0; b < bays; b++) {
        const offset = -f.span * 0.5 + (b + 0.5) * bayStep;
        const wx = f.side === 'n' || f.side === 's' ? cx + offset : f.fixedCoord;
        const wz = f.side === 'n' || f.side === 's' ? f.fixedCoord : cz + offset;
        const hasBalcony = !f.isBorderOutside && ((b + sIdx + seed) % 2 === 0);
        attachVenetianWindow(ctx, group, wx, sillY, wz, f.rotY, hasBalcony);

        // Varied projecting Venetian striped window sun-canopy on select upper bays
        if (!f.isBorderOutside && !ctx.isLowPowerGpu && sIdx === 0 && (b + seed) % 3 === 1) {
          const outSign = f.side === 's' || f.side === 'e' ? 1 : -1;
          const ax = f.side === 'n' || f.side === 's' ? wx : wx + outSign * 0.42;
          const az = f.side === 'n' || f.side === 's' ? wz + outSign * 0.42 : wz;
          const canopy = new THREE.Mesh(
            ctx.getBoxGeo(f.side === 'n' || f.side === 's' ? 1.85 : 0.85, 0.14, f.side === 'n' || f.side === 's' ? 0.85 : 1.85),
            buildingAwningMat
          );
          canopy.position.set(ax, sillY + 2.05, az);
          if (f.side === 'n' || f.side === 's') {
            canopy.rotation.x = outSign * 0.34;
          } else {
            canopy.rotation.z = -outSign * 0.34;
          }
          canopy.castShadow = true;
          group.add(canopy);
        }
      }
    }
  }

  void toneMat;
}

/**
 * Builds an open vaulted ground-floor colonnade row along one edge of a palazzo or terrace.
 */
function buildArcadeEdgeRow(
  ctx: VenicePrefabContext,
  parent: THREE.Object3D,
  opts: {
    idPrefix: string;
    startX: number;
    startZ: number;
    endX: number;
    endZ: number;
    baseY: number;
    headroom: number;
    pierSize: number;
    axis: 'x' | 'z';
    district: DistrictId;
  }
): void {
  const { mats } = getCache(ctx);
  const { idPrefix, startX, startZ, endX, endZ, baseY, headroom, pierSize, axis, district } = opts;
  const totalLen = axis === 'x' ? Math.abs(endX - startX) : Math.abs(endZ - startZ);
  const bays = Math.max(1, Math.round(totalLen / 4));
  const bayLen = totalLen / bays;
  const shaftH = Math.max(1.8, headroom - 0.55);

  // Rhythmic Istrian stone piers (solid isBankWall colliders spaced every ~4m)
  for (let i = 0; i <= bays; i++) {
    const t = i / bays;
    const px = startX + (endX - startX) * t;
    const pz = startZ + (endZ - startZ) * t;

    ctx.addBoxCollider(`${idPrefix}_pier_${i}`, px, baseY, pz, pierSize, headroom, pierSize, mats.istrian, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: false,
      registerArenaBox: true,
      district,
      castShadow: true,
      receiveShadow: true,
    });

    // Base plinth & classical capital
    if (!ctx.isLowPowerGpu) {
      addMesh(parent, ctx.getBoxGeo(pierSize + 0.18, 0.34, pierSize + 0.18), mats.istrian, px, baseY + 0.17, pz);
      addMesh(parent, ctx.getBoxGeo(pierSize + 0.24, 0.26, pierSize + 0.24), mats.istrian, px, baseY + shaftH + 0.13, pz);
      addMesh(parent, ctx.getBoxGeo(pierSize + 0.12, 0.12, pierSize + 0.12), mats.istrian, px, baseY + shaftH - 0.04, pz);
    }
  }

  // Solid overhead entablature beam collider along arcade header (3.25m..3.8m) so jumping/bouncing hits arches cleanly
  const beamMidX = (startX + endX) * 0.5;
  const beamMidZ = (startZ + endZ) * 0.5;
  const beamW = axis === 'x' ? totalLen + pierSize : pierSize * 0.88;
  const beamD = axis === 'z' ? totalLen + pierSize : pierSize * 0.88;
  const beamH = Math.max(0.35, headroom - shaftH);
  ctx.addBoxCollider(`${idPrefix}_header`, beamMidX, baseY + shaftH, beamMidZ, beamW, beamH, beamD, mats.proxy, {
    isBankWall: true,
    isLowProp: false,
    isWalkable: false,
    registerArenaBox: true,
    district,
    castShadow: false,
    receiveShadow: false,
  });

  if (ctx.isLowPowerGpu) {
    addMesh(parent, ctx.getBoxGeo(beamW, beamH, beamD), mats.istrian, beamMidX, baseY + headroom - beamH * 0.5, beamMidZ);
    return;
  }

  // Semicircular Venetian Gothic arch rings + spandrels spanning each bay (strictly overhead >= 2.8m)
  const archSpan = Math.max(1.2, bayLen - pierSize);
  const archRise = Math.min(1.45, Math.max(0.7, headroom - shaftH + 0.85));
  const springY = baseY + headroom - archRise - 0.18;
  const ringGeo = getArchRingGeo(ctx, archSpan * 0.5, archRise, 0.22, pierSize * 0.86, 7);
  const spandrelGeo = getArchSpandrelGeo(ctx, archSpan * 0.5, archRise, archRise + 0.22, pierSize * 0.82, 7);
  const rotY = axis === 'z' ? Math.PI * 0.5 : 0;

  for (let i = 0; i < bays; i++) {
    const t = (i + 0.5) / bays;
    const ax = startX + (endX - startX) * t;
    const az = startZ + (endZ - startZ) * t;
    addMesh(parent, ringGeo, mats.istrian, ax, springY, az, { ry: rotY, castShadow: false });
    addMesh(parent, spandrelGeo, mats.istrian, ax, springY, az, { ry: rotY });
  }
}

// ============================================================================
// 1. COHESIVE MULTI-TILE VENETIAN PALAZZO BUILDER
// ============================================================================
export function buildVenicePalazzo(ctx: VenicePrefabContext, spec: VenicePalazzoSpec): void {
  const { mats } = getCache(ctx);
  const ts = ctx.tileSize;
  const origin = getGridOrigin(ctx);

  const xMin = origin + spec.gx0 * ts;
  const zMin = origin + spec.gz0 * ts;
  const w = spec.gw * ts;
  const d = spec.gd * ts;
  const xMax = xMin + w;
  const zMax = zMin + d;
  const cx = xMin + w * 0.5;
  const cz = zMin + d * 0.5;

  const toneMat = resolvePlasterMat(mats, spec.tone);
  const group = new THREE.Group();
  group.name = `venice_palazzo_${spec.id}`;
  ctx.rootGroup.add(group);

  const arcadeHeadroom = 3.8;
  const arcadeSides = new Set<'n' | 's' | 'e' | 'w'>();
  if (spec.hasGroundArcade) {
    for (const ch of spec.hasGroundArcade) {
      if (ch === 'n' || ch === 's' || ch === 'e' || ch === 'w') {
        arcadeSides.add(ch);
      }
    }
  }

  if (arcadeSides.size === 0) {
    // Solid palazzo from baseY..height with smooth butter-wall ricochet collider
    ctx.addBoxCollider(`${spec.id}_body`, cx, spec.baseY, cz, w, spec.height, d, mats.proxy, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: Boolean(spec.walkableRoof),
      registerArenaBox: true,
      district: spec.district,
      castShadow: false,
      receiveShadow: false,
    });

    const bodyH = Math.max(1.5, spec.height - 1.08);
    addMesh(group, ctx.getBoxGeo(w, bodyH, d), toneMat, cx, spec.baseY + 1.08 + bodyH * 0.5, cz, {
      castShadow: true,
      receiveShadow: true,
    });
  } else {
    // Open vaulted ground-floor colonnade (headroom = 3.8m) + solid upper palazzo (3.8..height)
    const upperH = Math.max(1.2, spec.height - arcadeHeadroom);
    ctx.addBoxCollider(
      `${spec.id}_upper`,
      cx,
      spec.baseY + arcadeHeadroom,
      cz,
      w,
      upperH,
      d,
      mats.proxy,
      {
        isBankWall: true,
        isLowProp: false,
        isWalkable: Boolean(spec.walkableRoof),
        registerArenaBox: true,
        district: spec.district,
        castShadow: false,
        receiveShadow: false,
      }
    );
    addMesh(group, ctx.getBoxGeo(w, upperH, d), toneMat, cx, spec.baseY + arcadeHeadroom + upperH * 0.5, cz, {
      castShadow: true,
      receiveShadow: true,
    });

    // Dark-beam coffered arcade ceiling under the upper overhang
    addMesh(group, ctx.getBoxGeo(w - 0.1, 0.14, d - 0.1), mats.woodDark, cx, spec.baseY + arcadeHeadroom - 0.05, cz);

    // Compute solid ground-floor core inset from arcaded edges
    const arcadeDepth = 3.8;
    const coreXMin = xMin + (arcadeSides.has('w') ? arcadeDepth : 0);
    const coreXMax = xMax - (arcadeSides.has('e') ? arcadeDepth : 0);
    const coreZMin = zMin + (arcadeSides.has('n') ? arcadeDepth : 0);
    const coreZMax = zMax - (arcadeSides.has('s') ? arcadeDepth : 0);

    if (coreXMax - coreXMin >= 1.2 && coreZMax - coreZMin >= 1.2) {
      const cw = coreXMax - coreXMin;
      const cd = coreZMax - coreZMin;
      const ccx = (coreXMin + coreXMax) * 0.5;
      const ccz = (coreZMin + coreZMax) * 0.5;

      ctx.addBoxCollider(`${spec.id}_core`, ccx, spec.baseY, ccz, cw, arcadeHeadroom, cd, mats.proxy, {
        isBankWall: true,
        isLowProp: false,
        isWalkable: false,
        registerArenaBox: true,
        district: spec.district,
        castShadow: false,
        receiveShadow: false,
      });

      addMesh(group, ctx.getBoxGeo(cw + 0.06, 1.08, cd + 0.06), mats.istrian, ccx, spec.baseY + 0.54, ccz);
      addMesh(
        group,
        ctx.getBoxGeo(cw, arcadeHeadroom - 1.08, cd),
        toneMat,
        ccx,
        spec.baseY + 1.08 + (arcadeHeadroom - 1.08) * 0.5,
        ccz,
        { castShadow: true }
      );

      // Flush doorways inside the arcade facing outward into the colonnade
      if (arcadeSides.has('w')) attachGroundDoorway(ctx, group, coreXMin, spec.baseY, ccz, -Math.PI * 0.5);
      if (arcadeSides.has('e')) attachGroundDoorway(ctx, group, coreXMax, spec.baseY, ccz, Math.PI * 0.5);
      if (arcadeSides.has('n')) attachGroundDoorway(ctx, group, ccx, spec.baseY, coreZMin, Math.PI);
      if (arcadeSides.has('s')) attachGroundDoorway(ctx, group, ccx, spec.baseY, coreZMax, 0);
    }

    const pierSize = 0.65;
    const edgeInset = pierSize * 0.5 + 0.04;
    if (arcadeSides.has('w')) {
      buildArcadeEdgeRow(ctx, group, {
        idPrefix: `${spec.id}_arc_w`,
        startX: xMin + edgeInset,
        startZ: zMin + edgeInset,
        endX: xMin + edgeInset,
        endZ: zMax - edgeInset,
        baseY: spec.baseY,
        headroom: arcadeHeadroom,
        pierSize,
        axis: 'z',
        district: spec.district,
      });
    }
    if (arcadeSides.has('e')) {
      buildArcadeEdgeRow(ctx, group, {
        idPrefix: `${spec.id}_arc_e`,
        startX: xMax - edgeInset,
        startZ: zMin + edgeInset,
        endX: xMax - edgeInset,
        endZ: zMax - edgeInset,
        baseY: spec.baseY,
        headroom: arcadeHeadroom,
        pierSize,
        axis: 'z',
        district: spec.district,
      });
    }
    if (arcadeSides.has('n')) {
      buildArcadeEdgeRow(ctx, group, {
        idPrefix: `${spec.id}_arc_n`,
        startX: xMin + edgeInset,
        startZ: zMin + edgeInset,
        endX: xMax - edgeInset,
        endZ: zMin + edgeInset,
        baseY: spec.baseY,
        headroom: arcadeHeadroom,
        pierSize,
        axis: 'x',
        district: spec.district,
      });
    }
    if (arcadeSides.has('s')) {
      buildArcadeEdgeRow(ctx, group, {
        idPrefix: `${spec.id}_arc_s`,
        startX: xMin + edgeInset,
        startZ: zMax - edgeInset,
        endX: xMax - edgeInset,
        endZ: zMax - edgeInset,
        baseY: spec.baseY,
        headroom: arcadeHeadroom,
        pierSize,
        axis: 'x',
        district: spec.district,
      });
    }
  }

  // Facade articulation (belts, cornice, rafters, windows, shutters, balconies)
  decoratePalazzoFacade(ctx, group, {
    cx,
    cz,
    w,
    d,
    baseY: spec.baseY,
    height: spec.height,
    toneMat,
    hasGroundPlinth: arcadeSides.size === 0,
    arcadeSides,
    seedStr: spec.id,
    roofStyle: spec.roofStyle,
  });

  // Sculpted Pitched Terracotta Roofs
  const roofBaseY = spec.baseY + spec.height;
  const minorSpan = Math.min(w, d);
  const roofH = spec.roofHeight ?? Math.min(3.4, Math.max(1.8, minorSpan * 0.24));
  const overhang = 0.45;

  if (spec.roofStyle === 'hip') {
    const hipGeo = getHippedRoofGeo(ctx, w, d, roofH, overhang);
    addMesh(group, hipGeo, mats.roofTile, cx, roofBaseY, cz, { castShadow: true, receiveShadow: true });

    // Istrian ridge cap
    if (w >= d) {
      const ridgeLen = Math.max(0.6, w - d + 0.5);
      addMesh(group, ctx.getBoxGeo(ridgeLen, 0.2, 0.24), mats.istrian, cx, roofBaseY + roofH + 0.04, cz);
    } else {
      const ridgeLen = Math.max(0.6, d - w + 0.5);
      addMesh(group, ctx.getBoxGeo(0.24, 0.2, ridgeLen), mats.istrian, cx, roofBaseY + roofH + 0.04, cz);
    }
  } else if (spec.roofStyle === 'gable_x' || spec.roofStyle === 'gable_z') {
    const axis = spec.roofStyle === 'gable_x' ? 'x' : 'z';
    const slopesGeo = getGabledRoofSlopesGeo(ctx, w, d, roofH, overhang, axis);
    const endsGeo = getGableEndWallsGeo(ctx, w, d, roofH, axis);
    addMesh(group, slopesGeo, mats.roofTile, cx, roofBaseY, cz, { castShadow: true, receiveShadow: true });
    addMesh(group, endsGeo, toneMat, cx, roofBaseY, cz, { castShadow: true, receiveShadow: true });

    // Istrian stone ridge beam
    if (axis === 'x') {
      addMesh(group, ctx.getBoxGeo(w + overhang * 2 + 0.1, 0.22, 0.24), mats.istrian, cx, roofBaseY + roofH + 0.05, cz);
    } else {
      addMesh(group, ctx.getBoxGeo(0.24, 0.22, d + overhang * 2 + 0.1), mats.istrian, cx, roofBaseY + roofH + 0.05, cz);
    }
  } else {
    // flat_terrace
    addMesh(group, ctx.getBoxGeo(w + 0.2, 0.18, d + 0.2), mats.piazzaInlay, cx, roofBaseY + 0.09, cz);
    const paraH = 0.72;
    const paraThick = 0.36;
    const paraEdges: Array<[string, number, number, number, number]> = [
      ['n', cx, zMin + paraThick * 0.5, w, paraThick],
      ['s', cx, zMax - paraThick * 0.5, w, paraThick],
      ['w', xMin + paraThick * 0.5, cz, paraThick, d],
      ['e', xMax - paraThick * 0.5, cz, paraThick, d],
    ];
    for (const [edgeKey, px, pz, pw, pd] of paraEdges) {
      if (spec.walkableRoof) {
        ctx.addBoxCollider(`${spec.id}_roof_para_${edgeKey}`, px, roofBaseY, pz, pw, paraH, pd, mats.istrian, {
          isBankWall: false,
          isLowProp: false,
          isWalkable: false,
          registerArenaBox: true,
          district: spec.district,
          castShadow: false,
          receiveShadow: true,
        });
      } else {
        addMesh(group, ctx.getBoxGeo(pw, paraH, pd), mats.istrian, px, roofBaseY + paraH * 0.5, pz);
      }
    }
  }

  if (spec.hasDormers && spec.roofStyle !== 'flat_terrace') {
    if (spec.roofStyle === 'gable_x' || (spec.roofStyle === 'hip' && w >= d)) {
      const slopeZ = d * 0.28;
      const dy = roofBaseY + roofH * 0.35;
      attachRoofDormer(ctx, group, cx - w * 0.22, dy, cz + slopeZ, 0, toneMat);
      attachRoofDormer(ctx, group, cx + w * 0.22, dy, cz + slopeZ, 0, toneMat);
    } else {
      const slopeX = w * 0.28;
      const dy = roofBaseY + roofH * 0.35;
      attachRoofDormer(ctx, group, cx - slopeX, dy, cz - d * 0.22, -Math.PI * 0.5, toneMat);
      attachRoofDormer(ctx, group, cx - slopeX, dy, cz + d * 0.22, -Math.PI * 0.5, toneMat);
    }
  }

  if (spec.hasChimneys && spec.roofStyle !== 'flat_terrace') {
    const chY = roofBaseY + roofH * 0.42;
    attachVenetianChimney(ctx, group, cx - w * 0.24, chY, cz - d * 0.18);
    if (w >= 12 || d >= 12) {
      attachVenetianChimney(ctx, group, cx + w * 0.24, chY, cz + d * 0.18);
    }
  }
}

// ============================================================================
// 2. TRUE OPEN-ARCH VAULTED VENETIAN MASONRY BRIDGES
// ============================================================================
export function buildVeniceBridge(ctx: VenicePrefabContext, spec: VeniceBridgeSpec): void {
  const { mats } = getCache(ctx);
  const ts = ctx.tileSize;
  const origin = getGridOrigin(ctx);

  const xMin = origin + spec.gx0 * ts;
  const xMax = xMin + spec.gw * ts;
  const spanLen = xMax - xMin;
  const crossLen = spec.gd * ts;
  const cz = origin + (spec.gz0 + spec.gd * 0.5) * ts;

  const group = new THREE.Group();
  group.name = `venice_bridge_${spec.id}`;
  ctx.rootGroup.add(group);

  const isRialto = spec.style === 'rialto';
  const rialtoCrestMin = 0.43;
  const rialtoCrestMax = 0.57;

  const deckYAt = (t: number): number => {
    const clamped = Math.max(0, Math.min(1, t));
    if (isRialto) {
      // Strictly symmetrical Grand Rialto profile: mirror-symmetric W/E approach stairs + level central crest
      if (clamped <= rialtoCrestMin) {
        const rampT = clamped / rialtoCrestMin;
        return spec.westY + (spec.peakY - spec.westY) * rampT;
      }
      if (clamped >= rialtoCrestMax) {
        const rampT = (1 - clamped) / (1 - rialtoCrestMax);
        return spec.eastY + (spec.peakY - spec.eastY) * rampT;
      }
      return spec.peakY;
    }
    // Symmetrical Venetian humpback stone arch: smooth rise & crown with <= 0.26m step delta
    const hump = 1 - Math.pow(Math.abs(2 * clamped - 1), 1.2);
    return spec.westY + (spec.peakY - spec.westY) * hump;
  };

  // 1. Bridge Deck & Mirror-Symmetric Approach Stairs
  if (isRialto) {
    // Mirror-symmetric Western Approach Ramp/Stairs (t = 0 .. rialtoCrestMin, 20 smooth steps)
    const rampSteps = 20;
    const westRampLen = spanLen * rialtoCrestMin;
    const westStepW = westRampLen / rampSteps;
    for (let s = 0; s < rampSteps; s++) {
      const tStep = ((s + 0.5) / rampSteps) * rialtoCrestMin;
      const topY = Math.round(deckYAt(tStep) * 1000) / 1000;
      const thickness = 0.55;
      const yBottom = topY - thickness;
      const sx = xMin + (s + 0.5) * westStepW;
      ctx.addBoxCollider(`${spec.id}_step_${s}`, sx, yBottom, cz, westStepW + 0.04, thickness, crossLen, mats.proxy, {
        isBankWall: true,
        isLowProp: true,
        isWalkable: true,
        isBridge: true,
        registerArenaBox: true,
        district: 'canal',
        castShadow: false,
        receiveShadow: false,
      });
      addMesh(group, ctx.getBoxGeo(westStepW + 0.04, thickness, crossLen), mats.istrian, sx, yBottom + thickness * 0.5, cz, {
        castShadow: s % 3 === 0,
        receiveShadow: true,
      });
    }

    // Level Central Crest Vault Deck (t = rialtoCrestMin .. rialtoCrestMax)
    const crestSpan = spanLen * (rialtoCrestMax - rialtoCrestMin);
    const crestDeckCx = xMin + spanLen * 0.5;
    ctx.addBoxCollider(
      `${spec.id}_crest_deck`,
      crestDeckCx,
      spec.peakY - 0.55,
      cz,
      crestSpan + 0.08,
      0.55,
      crossLen,
      mats.istrian,
      {
        isBankWall: true,
        isLowProp: false,
        isWalkable: true,
        isBridge: true,
        registerArenaBox: true,
        district: 'canal',
        castShadow: true,
        receiveShadow: true,
      }
    );
    addMesh(group, ctx.getBoxGeo(crestSpan - 0.2, 0.04, crossLen - 3.8), mats.piazzaInlay, crestDeckCx, spec.peakY + 0.015, cz);

    // Mirror-symmetric Eastern Approach Ramp/Stairs (t = rialtoCrestMax .. 1.0, 20 smooth steps)
    const eastRampStart = xMin + spanLen * rialtoCrestMax;
    const eastRampLen = spanLen * (1 - rialtoCrestMax);
    const eastStepW = eastRampLen / rampSteps;
    for (let s = 0; s < rampSteps; s++) {
      const tStep = rialtoCrestMax + ((s + 0.5) / rampSteps) * (1 - rialtoCrestMax);
      const topY = Math.round(deckYAt(tStep) * 1000) / 1000;
      const thickness = 0.55;
      const yBottom = topY - thickness;
      const sx = eastRampStart + (s + 0.5) * eastStepW;
      ctx.addBoxCollider(`${spec.id}_step_${rampSteps + s}`, sx, yBottom, cz, eastStepW + 0.04, thickness, crossLen, mats.proxy, {
        isBankWall: true,
        isLowProp: true,
        isWalkable: true,
        isBridge: true,
        registerArenaBox: true,
        district: 'canal',
        castShadow: false,
        receiveShadow: false,
      });
      addMesh(group, ctx.getBoxGeo(eastStepW + 0.04, thickness, crossLen), mats.istrian, sx, yBottom + thickness * 0.5, cz, {
        castShadow: s % 3 === 0,
        receiveShadow: true,
      });
    }
  } else {
    // Symmetrical Ponte: 36 smooth steps (max step rise <= 0.26m)
    const steps = 36;
    const stepW = spanLen / steps;
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps;
      const topY = Math.round(deckYAt(t) * 1000) / 1000;
      const thickness = 0.55;
      const yBottom = topY - thickness;
      const sx = xMin + (s + 0.5) * stepW;
      ctx.addBoxCollider(`${spec.id}_step_${s}`, sx, yBottom, cz, stepW + 0.04, thickness, crossLen, mats.proxy, {
        isBankWall: true,
        isLowProp: true,
        isWalkable: true,
        isBridge: true,
        registerArenaBox: true,
        district: 'canal',
        castShadow: false,
        receiveShadow: false,
      });
      addMesh(group, ctx.getBoxGeo(stepW + 0.04, thickness, crossLen), mats.istrian, sx, yBottom + thickness * 0.5, cz, {
        castShadow: s % 3 === 0,
        receiveShadow: true,
      });
    }
  }

  // 2. Mirror-Symmetric Bank Abutment Piers ONLY outside the central canal (t < 0.14 and t > 0.86)
  const abutW = spanLen * 0.13;
  const abutCx = xMin + abutW * 0.5;
  const westAbutTop = Math.max(0.2, deckYAt(0.065) - 0.52);
  if (westAbutTop > -0.8) {
    ctx.addBoxCollider(
      `${spec.id}_abut_w`,
      abutCx,
      -1.2,
      cz,
      abutW,
      westAbutTop + 1.2,
      crossLen - 0.08,
      mats.istrian,
      {
        isBankWall: true,
        isLowProp: false,
        isWalkable: false,
        registerArenaBox: true,
        district: 'canal',
        castShadow: true,
        receiveShadow: true,
      }
    );
  }
  const eastAbutTop = Math.max(0.2, deckYAt(0.935) - 0.52);
  if (eastAbutTop > -0.8) {
    ctx.addBoxCollider(
      `${spec.id}_abut_e`,
      xMax - abutW * 0.5,
      -1.2,
      cz,
      abutW,
      eastAbutTop + 1.2,
      crossLen - 0.08,
      mats.istrian,
      {
        isBankWall: true,
        isLowProp: false,
        isWalkable: false,
        registerArenaBox: true,
        district: 'canal',
        castShadow: true,
        receiveShadow: true,
      }
    );
  }

  // 3. Strictly Symmetrical Open Vaulted Arch Underneath (voussoir stone arch rings + soffit + centered keystone)
  const archT0 = 0.14;
  const archT1 = 0.86;
  const archX0 = xMin + spanLen * archT0;
  const archX1 = xMin + spanLen * archT1;
  const archSpan = archX1 - archX0;
  const springY = 0.35;
  const crownCenterY = isRialto ? spec.peakY - 0.62 : spec.peakY - 0.58;
  const archSegments = ctx.isLowPowerGpu ? 10 : 14;

  const archCurveY = (u: number): number => {
    const localDeck = deckYAt(archT0 + u * (archT1 - archT0)) - 0.56;
    const sineArch = springY + (crownCenterY - springY) * Math.sin(Math.PI * u);
    return Math.min(localDeck, sineArch);
  };

  const segArcLen = (archSpan / archSegments) * 1.18;
  const soffitGeo = getCachedGeo(
    ctx,
    `bridge_soffit_${spec.id}`,
    () => new THREE.BoxGeometry(segArcLen, 0.24, crossLen - 0.32)
  );
  const voussoirGeo = getCachedGeo(
    ctx,
    `bridge_voussoir_${spec.id}`,
    () => new THREE.BoxGeometry(segArcLen * 0.96, 0.52, 0.46)
  );

  for (let i = 0; i < archSegments; i++) {
    const u0 = i / archSegments;
    const u1 = (i + 1) / archSegments;
    const uMid = (u0 + u1) * 0.5;
    const px = archX0 + uMid * archSpan;
    const py = archCurveY(uMid);
    const dy = archCurveY(u1) - archCurveY(u0);
    const dx = archSpan / archSegments;
    const tilt = Math.atan2(dy, dx);

    // Underside vault soffit panel
    addMesh(group, soffitGeo, mats.istrian, px, py - 0.08, cz, { rz: tilt });
    // North & South Istrian voussoir arch ring blocks
    addMesh(group, voussoirGeo, mats.istrian, px, py + 0.14, cz - crossLen * 0.5 + 0.24, {
      rz: tilt,
      castShadow: true,
    });
    addMesh(group, voussoirGeo, mats.istrian, px, py + 0.14, cz + crossLen * 0.5 - 0.24, {
      rz: tilt,
      castShadow: true,
    });

    // Recessed spandrel masonry filler between arch extrados and bridge deck
    const deckUnder = deckYAt(archT0 + uMid * (archT1 - archT0)) - 0.32;
    const spandrelH = deckUnder - (py + 0.28);
    if (spandrelH > 0.12) {
      const spGeo = ctx.getBoxGeo(dx + 0.06, spandrelH, 0.34);
      addMesh(group, spGeo, mats.plasterCream, px, py + 0.28 + spandrelH * 0.5, cz - crossLen * 0.5 + 0.22);
      addMesh(group, spGeo, mats.plasterCream, px, py + 0.28 + spandrelH * 0.5, cz + crossLen * 0.5 - 0.22);
    }
  }

  // Sculpted keystone medallions centered symmetrically at arch crown (N & S)
  const keyU = 0.5;
  const keyX = archX0 + keyU * archSpan;
  const keyY = archCurveY(keyU) + 0.18;
  for (const sz of [cz - crossLen * 0.5 + 0.28, cz + crossLen * 0.5 - 0.28]) {
    addMesh(group, ctx.getBoxGeo(0.74, 0.96, 0.54), mats.istrian, keyX, keyY, sz, { castShadow: true });
    addMesh(group, ctx.getBoxGeo(0.32, 0.32, 0.6), mats.gold, keyX, keyY, sz);
  }

  // 4. Carved Stone Parapet Balustrades along North & South bridge sides
  const railZOff = crossLen * 0.5 - 0.22;
  const railSegs = 6;
  const railSegW = spanLen / railSegs;
  for (let r = 0; r < railSegs; r++) {
    const t0 = r / railSegs;
    const t1 = (r + 1) / railSegs;
    const tMid = (t0 + t1) * 0.5;
    const rx = xMin + tMid * spanLen;
    const y0 = deckYAt(t0);
    const y1 = deckYAt(t1);
    const yMid = (y0 + y1) * 0.5;
    const slopeAngle = Math.atan2(y1 - y0, railSegW);

    const colSubSegs = isRialto ? 3 : 2;
    const subSegW = railSegW / colSubSegs;

    for (const sideSign of [-1, 1]) {
      const rz = cz + sideSign * railZOff;
      // Solid non-walkable balustrade colliders along North & South bridge parapets
      for (let sub = 0; sub < colSubSegs; sub++) {
        const st0 = t0 + (sub / colSubSegs) * (t1 - t0);
        const st1 = t0 + ((sub + 1) / colSubSegs) * (t1 - t0);
        const srx = xMin + ((st0 + st1) * 0.5) * spanLen;
        const sy0 = deckYAt(st0);
        const sy1 = deckYAt(st1);
        const yMinSeg = Math.min(sy0, sy1);
        const yMaxSeg = Math.max(sy0, sy1);
        ctx.addBoxCollider(
          `${spec.id}_rail_${sideSign > 0 ? 's' : 'n'}_${r}_${sub}`,
          srx,
          yMinSeg - 0.12,
          rz,
          subSegW + 0.04,
          yMaxSeg - yMinSeg + 1.02,
          0.42,
          mats.proxy,
          {
            isBankWall: false,
            isLowProp: false,
            isWalkable: false,
            isBridge: true,
            registerArenaBox: true,
            district: 'canal',
            castShadow: false,
            receiveShadow: false,
          }
        );
      }

      // Visual sloped handrail coping + base curb + vertical balusters
      if (ctx.isLowPowerGpu) {
        addMesh(group, ctx.getBoxGeo(railSegW + 0.08, 0.78, 0.34), mats.istrian, rx, yMid + 0.42, rz, {
          rz: slopeAngle,
          castShadow: false,
        });
      } else {
        addMesh(group, ctx.getBoxGeo(railSegW + 0.08, 0.14, 0.42), mats.istrian, rx, yMid + 0.78, rz, {
          rz: slopeAngle,
          castShadow: false,
        });
        addMesh(group, ctx.getBoxGeo(railSegW + 0.08, 0.16, 0.4), mats.istrian, rx, yMid + 0.08, rz, {
          rz: slopeAngle,
        });

        const balustersPerSeg = 4;
        for (let b = 0; b < balustersPerSeg; b++) {
          const bt = t0 + ((b + 0.5) / balustersPerSeg) * (t1 - t0);
          const bx = xMin + bt * spanLen;
          const by = deckYAt(bt);
          addMesh(group, ctx.getBoxGeo(0.14, 0.58, 0.16), mats.istrian, bx, by + 0.44, rz);
        }
      }
    }
  }

  // Sculpted end-piers + brass sphere finials + balanced corner Venetian lanterns at all 4 bridge approaches
  const finialGeo = getCachedGeo(ctx, 'bridge_brass_finial', () => new THREE.SphereGeometry(0.22, 10, 8));
  for (const [ex, et, endKey] of [
    [xMin + 0.35, 0, 'w'],
    [xMax - 0.35, 1, 'e'],
  ] as const) {
    const ey = deckYAt(et);
    for (const sideSign of [-1, 1]) {
      const ez = cz + sideSign * railZOff;
      ctx.addBoxCollider(
        `${spec.id}_endpier_${endKey}_${sideSign > 0 ? 's' : 'n'}`,
        ex,
        ey,
        ez,
        0.68,
        1.25,
        0.68,
        mats.istrian,
        {
          isBankWall: true,
          isLowProp: false,
          isWalkable: false,
          isBridge: true,
          registerArenaBox: true,
          district: 'canal',
          castShadow: true,
          receiveShadow: true,
        }
      );
      addMesh(group, ctx.getBoxGeo(0.76, 0.14, 0.76), mats.istrian, ex, ey + 1.18, ez);
      addMesh(group, finialGeo, mats.brass, ex, ey + 1.44, ez);
      // Balanced wrought-iron & amber glass corner lantern perched atop every approach pier
      addMesh(group, ctx.getBoxGeo(0.1, 0.82, 0.1), mats.iron, ex, ey + 1.92, ez);
      addMesh(group, ctx.getBoxGeo(0.32, 0.38, 0.32), mats.amberGlow, ex, ey + 2.46, ez);
      addMesh(group, ctx.getBoxGeo(0.4, 0.08, 0.4), mats.brass, ex, ey + 2.68, ez);
      addMesh(group, ctx.getBoxGeo(0.22, 0.12, 0.22), mats.iron, ex, ey + 2.76, ez);
    }
  }

  // 5. Style-Specific Monumental Architecture
  if (isRialto) {
    // Iconic Ponte di Rialto Twin Covered Side Porticos (1.9m wide each, leaving 8.2m sky-open center!)
    const crestX = xMin + 0.5 * spanLen;
    const porticoW = 1.9;
    const porticoOffsetZ = crossLen * 0.5 - porticoW * 0.5;
    const porticoTs = [0.14, 0.27, 0.40, 0.60, 0.73, 0.86];
    const colH = 3.55;

    for (const sideSign of [-1, 1]) {
      const pzOuter = cz + sideSign * (crossLen * 0.5 - 0.32);
      const pzInner = cz + sideSign * (crossLen * 0.5 - porticoW + 0.28);

      for (let i = 0; i < porticoTs.length; i++) {
        const pt = porticoTs[i];
        const px = xMin + pt * spanLen;
        const py = deckYAt(pt);

        for (const [colIdx, pz] of [
          ['out', pzOuter],
          ['in', pzInner],
        ] as const) {
          ctx.addBoxCollider(
            `${spec.id}_col_${sideSign > 0 ? 's' : 'n'}_${i}_${colIdx}`,
            px,
            py,
            pz,
            0.44,
            colH,
            0.44,
            mats.istrian,
            {
              isBankWall: true,
              isLowProp: false,
              isWalkable: false,
              registerArenaBox: true,
              district: 'canal',
              castShadow: true,
            }
          );
          addMesh(group, ctx.getBoxGeo(0.58, 0.24, 0.58), mats.istrian, px, py + 0.12, pz);
          addMesh(group, ctx.getBoxGeo(0.62, 0.24, 0.62), mats.istrian, px, py + colH - 0.12, pz);
        }
      }

      // Mirror-symmetric West & East sloped portico entablatures & terracotta roofs joining central pavilion cleanly
      const pzMid = cz + sideSign * porticoOffsetZ;
      const westRoofStartT = 0.12;
      const westRoofEndT = (crestX - 2.95 - xMin) / spanLen;
      const eastRoofStartT = (crestX + 2.95 - xMin) / spanLen;
      const eastRoofEndT = 0.88;
      const pSegs = 6;

      for (const [roofTag, rT0, rT1] of [
        ['w', westRoofStartT, westRoofEndT],
        ['e', eastRoofStartT, eastRoofEndT],
      ] as const) {
        for (let s = 0; s < pSegs; s++) {
          const st0 = rT0 + (s / pSegs) * (rT1 - rT0);
          const st1 = rT0 + ((s + 1) / pSegs) * (rT1 - rT0);
          const stMid = (st0 + st1) * 0.5;
          const sx = xMin + stMid * spanLen;
          const segW = (st1 - st0) * spanLen;
          const sy0 = deckYAt(st0) + colH;
          const sy1 = deckYAt(st1) + colH;
          const syMid = (sy0 + sy1) * 0.5;
          const sTilt = Math.atan2(sy1 - sy0, segW);

          ctx.addBoxCollider(
            `${spec.id}_portico_roof_${roofTag}_${sideSign > 0 ? 's' : 'n'}_${s}`,
            sx,
            syMid,
            pzMid,
            segW + 0.06,
            0.32,
            porticoW,
            mats.proxy,
            {
              isBankWall: true,
              isLowProp: true,
              isWalkable: true,
              registerArenaBox: true,
              district: 'rooftops',
              castShadow: false,
              receiveShadow: false,
            }
          );
          addMesh(group, ctx.getBoxGeo(segW + 0.1, 0.28, porticoW - 0.04), mats.istrian, sx, syMid + 0.14, pzMid, {
            rz: sTilt,
            castShadow: true,
            receiveShadow: true,
          });
          addMesh(group, ctx.getBoxGeo(segW + 0.14, 0.24, porticoW + 0.28), mats.roofTile, sx, syMid + 0.36, pzMid, {
            rz: sTilt,
            castShadow: true,
          });
        }
      }

      // Portico arches between columns
      const pArchGeo = getArchRingGeo(ctx, 2.35, 0.95, 0.22, 0.38, 8);
      for (const [aT0, aT1] of [
        [0.14, 0.27],
        [0.27, 0.40],
        [0.60, 0.73],
        [0.73, 0.86],
      ] as const) {
        const aMid = (aT0 + aT1) * 0.5;
        const ax = xMin + aMid * spanLen;
        const ay = deckYAt(aMid) + colH - 1.15;
        addMesh(group, pArchGeo, mats.istrian, ax, ay, pzInner);
        addMesh(group, pArchGeo, mats.istrian, ax, ay, pzOuter);
      }
    }

    // Monumental Central Triumphal Arch Pavilion (pedW = 6.4m along X, 4 paired corner piers, open 4.8m N/S canal views)
    const crestY = spec.peakY;
    const pedW = 6.4;
    const archPierZ = crossLen * 0.5 - porticoW * 0.5;
    const pedColH = 5.4;
    const pierW = 0.78;
    const pierOffX = 2.75;

    for (const xSign of [-1, 1]) {
      const px = crestX + xSign * pierOffX;
      for (const zSign of [-1, 1]) {
        const pz = cz + zSign * archPierZ;
        const pierTag = `${zSign > 0 ? 's' : 'n'}_${xSign > 0 ? 'e' : 'w'}`;
        ctx.addBoxCollider(`${spec.id}_ped_pier_${pierTag}`, px, crestY, pz, pierW, pedColH, pierW, mats.istrian, {
          isBankWall: true,
          isLowProp: false,
          isWalkable: false,
          registerArenaBox: true,
          district: 'canal',
          castShadow: true,
        });
        addMesh(group, ctx.getBoxGeo(pierW + 0.22, 0.3, pierW + 0.22), mats.istrian, px, crestY + 0.15, pz);
        addMesh(group, ctx.getBoxGeo(pierW + 0.26, 0.34, pierW + 0.26), mats.istrian, px, crestY + pedColH - 0.17, pz);
      }
    }

    // Grand semicircular Istrian arches across BOTH E-W walkway (ry = Math.PI * 0.5) AND N/S canal-facing sides (ry = 0)
    const grandArchHalfSpan = archPierZ - pierW * 0.5;
    const ewArchSpringY = crestY + 2.2;
    const ewArchHeight = 3.05;
    const grandArchGeo = getArchRingGeo(ctx, grandArchHalfSpan, ewArchHeight, 0.48, pierW - 0.04, 14);
    const grandSpandrelGeo = getArchSpandrelGeo(ctx, grandArchHalfSpan, ewArchHeight, pedColH - 2.2, pierW - 0.12, 14);
    for (const xSign of [-1, 1]) {
      const px = crestX + xSign * pierOffX;
      addMesh(group, grandArchGeo, mats.istrian, px, ewArchSpringY, cz, { ry: Math.PI * 0.5, castShadow: true });
      addMesh(group, grandSpandrelGeo, mats.istrian, px, ewArchSpringY, cz, { ry: Math.PI * 0.5 });
    }

    const nsArchHalfSpan = pierOffX - pierW * 0.5; // ~2.36m -> 4.72m wide open canal view
    const nsArchSpringY = crestY + 3.45;
    const nsArchHeight = 1.7;
    const nsArchGeo = getArchRingGeo(ctx, nsArchHalfSpan, nsArchHeight, 0.42, pierW - 0.04, 12);
    const nsSpandrelGeo = getArchSpandrelGeo(ctx, nsArchHalfSpan, nsArchHeight, pedColH - 3.45, pierW - 0.12, 12);
    for (const zSign of [-1, 1]) {
      const pz = cz + zSign * archPierZ;
      addMesh(group, nsArchGeo, mats.istrian, crestX, nsArchSpringY, pz, { castShadow: true });
      addMesh(group, nsSpandrelGeo, mats.istrian, crestX, nsArchSpringY, pz);
    }

    // Broad entablature + classic pitched terracotta pediment roof (w = 6.6, d = crossLen + 0.6, roofH = 2.0, axis = 'x')
    const pedRoofW = 6.6;
    const pedRoofD = crossLen + 0.6;
    const pedRoofH = 2.0;
    const pedBaseY = crestY + pedColH + 0.48;

    addMesh(group, ctx.getBoxGeo(pedW + 0.4, 0.48, pedRoofD - 0.15), mats.istrian, crestX, crestY + pedColH + 0.24, cz, {
      castShadow: true,
    });
    // Stone triangular gable pediments facing West & East
    const pedGableGeo = getGableEndWallsGeo(ctx, pedRoofW, pedRoofD, pedRoofH, 'x');
    addMesh(group, pedGableGeo, mats.istrian, crestX, pedBaseY, cz, { castShadow: true });
    // Broad pitched terracotta roof slopes facing North & South
    const pedRoofGeo = getGabledRoofSlopesGeo(ctx, pedRoofW, pedRoofD, pedRoofH, 0.22, 'x');
    addMesh(group, pedRoofGeo, mats.roofTile, crestX, pedBaseY - 0.02, cz, { castShadow: true });

    // Sculpted stone tympanums facing North & South over the canal balcony arches
    const tympGeo = getGableEndWallsGeo(ctx, 4.6, 0.55, 1.15, 'z');
    const tympCorniceGeo = getGabledRoofSlopesGeo(ctx, 4.8, 0.65, 1.22, 0.1, 'z');
    for (const sideSign of [-1, 1]) {
      const tz = cz + sideSign * (crossLen * 0.5 - 0.08);
      addMesh(group, tympGeo, mats.plasterCream, crestX, pedBaseY, tz, { castShadow: true });
      addMesh(group, tympCorniceGeo, mats.istrian, crestX, pedBaseY - 0.02, tz, { castShadow: true });
      addMesh(group, ctx.getBoxGeo(0.54, 0.54, 0.72), mats.gold, crestX, pedBaseY + 0.44, tz);
    }

    // Gilded crest finial atop Rialto pediment
    addMesh(group, finialGeo, mats.gold, crestX, pedBaseY + pedRoofH + 0.24, cz);
  } else {
    // Ponte style: Ornate wrought-iron overhead Venetian archway lamp frame at crown
    const crownX = xMin + 0.5 * spanLen;
    const crownY = spec.peakY;
    const archH = 2.85;
    for (const sideSign of [-1, 1]) {
      const sz = cz + sideSign * railZOff;
      ctx.addBoxCollider(
        `${spec.id}_lamp_post_${sideSign > 0 ? 's' : 'n'}`,
        crownX,
        crownY,
        sz,
        0.2,
        archH,
        0.2,
        mats.iron,
        {
          isBankWall: false,
          isLowProp: false,
          isWalkable: false,
          isBridge: true,
          registerArenaBox: true,
          district: 'canal',
          castShadow: false,
          receiveShadow: false,
        }
      );
    }
    const ironArchGeo = getArchRingGeo(ctx, railZOff, 1.25, 0.14, 0.14, 12);
    addMesh(group, ironArchGeo, mats.iron, crownX, crownY + archH - 0.1, cz, { ry: Math.PI * 0.5 });

    // Forged iron keystone bracket & brass medallion at crown apex (hosts the Murano chandelier at y = 6.8m)
    addMesh(group, ctx.getBoxGeo(0.32, 0.18, 0.32), mats.iron, crownX, crownY + archH + 1.15, cz);
    addMesh(group, ctx.getBoxGeo(0.42, 0.1, 0.42), mats.brass, crownX, crownY + archH + 1.04, cz);
  }
}

// ============================================================================
// 3. +6m LOGGIAS & +12m MONUMENTAL ROOF TERRACES
// ============================================================================
export function buildVeniceTerrace(ctx: VenicePrefabContext, spec: VeniceTerraceSpec): void {
  const { mats } = getCache(ctx);
  const ts = ctx.tileSize;
  const origin = getGridOrigin(ctx);

  const xMin = origin + spec.gx0 * ts;
  const zMin = origin + spec.gz0 * ts;
  const w = spec.gw * ts;
  const d = spec.gd * ts;
  const xMax = xMin + w;
  const zMax = zMin + d;
  const cx = xMin + w * 0.5;
  const cz = zMin + d * 0.5;

  const group = new THREE.Group();
  group.name = `venice_terrace_${spec.id}`;
  ctx.rootGroup.add(group);

  const slabThick = 0.42;
  const slabBottom = spec.topY - slabThick;

  // Walkable Istrian limestone terrace slab
  ctx.addBoxCollider(`${spec.id}_slab`, cx, slabBottom, cz, w, slabThick, d, mats.istrian, {
    isBankWall: true,
    isLowProp: false,
    isWalkable: true,
    registerArenaBox: true,
    district: spec.district,
    castShadow: true,
    receiveShadow: true,
  });
  // Paving field on top: warm sunlit Venetian herringbone terracotta brick on +12m roof terraces,
  // crisp warm Istrian travertine paving on +6m loggia decks
  const topPavingMat = spec.topY >= 10 ? mats.roofTerraceFloor : mats.piazzaInlay;
  addMesh(group, ctx.getBoxGeo(Math.max(0.8, w - 0.6), 0.03, Math.max(0.8, d - 0.6)), topPavingMat, cx, spec.topY + 0.015, cz);

  if (spec.openUnderneath) {
    // Rhythmic vaulted Venetian Gothic colonnade underneath (open for combat & bank shots!)
    const colH = slabBottom;
    const colInset = 0.42;
    const xCols = Math.max(2, Math.round(w / 4) + 1);
    const zCols = Math.max(2, Math.round(d / 4) + 1);

    // Coffered timber ceiling underneath slab
    addMesh(group, ctx.getBoxGeo(w - 0.2, 0.14, d - 0.2), mats.woodDark, cx, slabBottom - 0.06, cz);

    // Perimeter columns (avoiding overlapping corner duplicates)
    const colCoords: Array<[number, number]> = [];
    for (let ix = 0; ix < xCols; ix++) {
      const px = xMin + colInset + (ix / (xCols - 1)) * (w - colInset * 2);
      colCoords.push([px, zMin + colInset]);
      colCoords.push([px, zMax - colInset]);
    }
    for (let iz = 1; iz < zCols - 1; iz++) {
      const pz = zMin + colInset + (iz / (zCols - 1)) * (d - colInset * 2);
      colCoords.push([xMin + colInset, pz]);
      colCoords.push([xMax - colInset, pz]);
    }

    for (let c = 0; c < colCoords.length; c++) {
      const [px, pz] = colCoords[c];
      ctx.addBoxCollider(`${spec.id}_col_${c}`, px, 0, pz, 0.58, colH, 0.58, mats.istrian, {
        isBankWall: true,
        isLowProp: false,
        isWalkable: false,
        registerArenaBox: true,
        district: spec.district,
        castShadow: true,
      });
      if (!ctx.isLowPowerGpu) {
        addMesh(group, ctx.getBoxGeo(0.8, 0.34, 0.8), mats.istrian, px, 0.17, pz);
        addMesh(group, ctx.getBoxGeo(0.84, 0.28, 0.84), mats.istrian, px, colH - 0.14, pz);
      }
    }

    // Overhead semicircular arch spandrels along North, South, West, East colonnade edges (y >= 3.4m)
    if (!ctx.isLowPowerGpu) {
      const archRise = Math.min(1.5, Math.max(0.75, colH * 0.28));
      const archSpringY = colH - archRise - 0.18;
      const baySpanX = (w - colInset * 2) / Math.max(1, xCols - 1) - 0.56;
      const baySpanZ = (d - colInset * 2) / Math.max(1, zCols - 1) - 0.56;

      if (baySpanX > 1.0) {
        const ringX = getArchRingGeo(ctx, baySpanX * 0.5, archRise, 0.22, 0.52, 5);
        const spandrelX = getArchSpandrelGeo(ctx, baySpanX * 0.5, archRise, archRise + 0.18, 0.48, 5);
        for (let ix = 0; ix < xCols - 1; ix++) {
          const ax = xMin + colInset + ((ix + 0.5) / (xCols - 1)) * (w - colInset * 2);
          addMesh(group, ringX, mats.istrian, ax, archSpringY, zMin + colInset);
          addMesh(group, spandrelX, mats.istrian, ax, archSpringY, zMin + colInset);
          addMesh(group, ringX, mats.istrian, ax, archSpringY, zMax - colInset);
          addMesh(group, spandrelX, mats.istrian, ax, archSpringY, zMax - colInset);
        }
      }
      if (baySpanZ > 1.0) {
        const ringZ = getArchRingGeo(ctx, baySpanZ * 0.5, archRise, 0.22, 0.52, 5);
        const spandrelZ = getArchSpandrelGeo(ctx, baySpanZ * 0.5, archRise, archRise + 0.18, 0.48, 5);
        for (let iz = 0; iz < zCols - 1; iz++) {
          const az = zMin + colInset + ((iz + 0.5) / (zCols - 1)) * (d - colInset * 2);
          addMesh(group, ringZ, mats.istrian, xMin + colInset, archSpringY, az, { ry: Math.PI * 0.5 });
          addMesh(group, spandrelZ, mats.istrian, xMin + colInset, archSpringY, az, { ry: Math.PI * 0.5 });
          addMesh(group, ringZ, mats.istrian, xMax - colInset, archSpringY, az, { ry: Math.PI * 0.5 });
          addMesh(group, spandrelZ, mats.istrian, xMax - colInset, archSpringY, az, { ry: Math.PI * 0.5 });
        }
      }
    }
  } else {
    // Solid multi-story Palazzo base underneath (e.g., +12m Roof Terraces)
    const tones: VenicePlasterTone[] = ['ochre', 'terracotta', 'gold', 'cream', 'rose'];
    const tone = tones[hashString(spec.id) % tones.length];
    const toneMat = resolvePlasterMat(mats, tone);

    ctx.addBoxCollider(`${spec.id}_base`, cx, 0, cz, w, slabBottom, d, mats.proxy, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: false,
      registerArenaBox: true,
      district: spec.district,
      castShadow: false,
      receiveShadow: false,
    });

    const bodyH = Math.max(1.5, slabBottom - 1.08);
    addMesh(group, ctx.getBoxGeo(w, bodyH, d), toneMat, cx, 1.08 + bodyH * 0.5, cz, {
      castShadow: true,
      receiveShadow: true,
    });

    decoratePalazzoFacade(ctx, group, {
      cx,
      cz,
      w,
      d,
      baseY: 0,
      height: slabBottom,
      toneMat,
      hasGroundPlinth: true,
      seedStr: spec.id,
    });
  }

  // Decorative Istrian stone baluster parapets ONLY on spec.balustradeEdges
  const paraH = 0.95;
  const paraThick = 0.4;
  const edgeSpecs: Array<{
    key: 'n' | 's' | 'w' | 'e';
    bx: number;
    bz: number;
    bw: number;
    bd: number;
    span: number;
    alongX: boolean;
  }> = [
    { key: 'n', bx: cx, bz: zMin + paraThick * 0.5, bw: w, bd: paraThick, span: w, alongX: true },
    { key: 's', bx: cx, bz: zMax - paraThick * 0.5, bw: w, bd: paraThick, span: w, alongX: true },
    { key: 'w', bx: xMin + paraThick * 0.5, bz: cz, bw: paraThick, bd: d, span: d, alongX: false },
    { key: 'e', bx: xMax - paraThick * 0.5, bz: cz, bw: paraThick, bd: d, span: d, alongX: false },
  ];

  for (const es of edgeSpecs) {
    if (!spec.balustradeEdges.includes(es.key)) continue;

    ctx.addBoxCollider(`${spec.id}_bal_${es.key}`, es.bx, spec.topY, es.bz, es.bw, paraH, es.bd, mats.proxy, {
      isBankWall: false,
      isLowProp: false,
      isWalkable: false,
      registerArenaBox: true,
      district: spec.district,
      castShadow: false,
      receiveShadow: false,
    });

    // Base plinth + top handrail coping + rhythmic balusters
    if (ctx.isLowPowerGpu) {
      addMesh(group, ctx.getBoxGeo(es.bw, paraH, es.bd), mats.istrian, es.bx, spec.topY + paraH * 0.5, es.bz);
    } else {
      addMesh(group, ctx.getBoxGeo(es.bw, 0.18, es.bd), mats.istrian, es.bx, spec.topY + 0.09, es.bz);
      addMesh(group, ctx.getBoxGeo(es.bw + 0.06, 0.14, es.bd + 0.06), mats.istrian, es.bx, spec.topY + paraH - 0.07, es.bz, {
        castShadow: false,
      });

      const balCount = Math.max(2, Math.floor(es.span / 1.55));
      for (let b = 0; b < balCount; b++) {
        const off = -es.span * 0.5 + ((b + 0.5) / balCount) * es.span;
        const px = es.alongX ? es.bx + off : es.bx;
        const pz = es.alongX ? es.bz : es.bz + off;
        addMesh(group, ctx.getBoxGeo(0.14, paraH - 0.32, 0.14), mats.istrian, px, spec.topY + 0.18 + (paraH - 0.32) * 0.5, pz);
      }
    }
  }

  // Corner stone urn planters & terrace wooden crates tucked neatly into balustrade corners
  if (!ctx.isLowPowerGpu && spec.balustradeEdges.length > 0) {
    const cornerOffX = spec.balustradeEdges.includes('w')
      ? -w * 0.5 + 0.65
      : spec.balustradeEdges.includes('e')
        ? w * 0.5 - 0.65
        : 0;
    const cornerOffZ = spec.balustradeEdges.includes('n')
      ? -d * 0.5 + 0.65
      : spec.balustradeEdges.includes('s')
        ? d * 0.5 - 0.65
        : 0;

    if (cornerOffX !== 0 || cornerOffZ !== 0) {
      const ux = cx + cornerOffX;
      const uz = cz + cornerOffZ;
      const urnGeo = getCachedGeo(ctx, 'terrace_urn', () => new THREE.CylinderGeometry(0.32, 0.2, 0.52, 6));
      const shrubGeo = getCachedGeo(ctx, 'balcony_shrub_low', () => new THREE.OctahedronGeometry(0.23, 0));
      const bloomGeo = getCachedGeo(ctx, 'balcony_bloom_low', () => new THREE.OctahedronGeometry(0.1, 0));
      ctx.addBoxCollider(`${spec.id}_urn`, ux, spec.topY, uz, 0.6, 0.72, 0.6, mats.proxy, {
        isBankWall: false,
        isLowProp: true,
        isWalkable: true,
        registerArenaBox: true,
        district: spec.district,
        castShadow: false,
        receiveShadow: false,
      });
      addMesh(group, urnGeo, mats.istrian, ux, spec.topY + 0.26, uz, { castShadow: false });
      addMesh(group, shrubGeo, mats.foliage, ux, spec.topY + 0.58, uz);
      addMesh(group, bloomGeo, mats.blossom, ux + 0.1, spec.topY + 0.72, uz + 0.08);
    }

    // Small decorative wooden crate cluster on +12m roof terraces
    if (spec.topY >= 10) {
      const crateX = cx + (spec.balustradeEdges.includes('e') ? w * 0.5 - 1.15 : -w * 0.5 + 1.15);
      const crateZ = cz + (spec.balustradeEdges.includes('s') ? d * 0.5 - 1.15 : -d * 0.5 + 1.15);
      ctx.addBoxCollider(`${spec.id}_crate`, crateX, spec.topY, crateZ, 0.78, 0.62, 0.78, mats.proxy, {
        isBankWall: false,
        isLowProp: true,
        isWalkable: true,
        registerArenaBox: true,
        district: spec.district,
        castShadow: false,
        receiveShadow: false,
      });
      addMesh(group, ctx.getBoxGeo(0.75, 0.62, 0.75), mats.woodCrate, crateX, spec.topY + 0.31, crateZ, {
        ry: 0.24,
        castShadow: true,
      });
    }
  }
}

// ============================================================================
// 4. MONUMENTAL VENETIAN STONE STAIRCASES
// ============================================================================
export function buildVeniceStaircase(ctx: VenicePrefabContext, spec: VeniceStairSpec): void {
  const { mats } = getCache(ctx);
  const ts = ctx.tileSize;
  const origin = getGridOrigin(ctx);

  const xMin = origin + spec.gx0 * ts;
  const zMin = origin + spec.gz0 * ts;
  const w = spec.gw * ts;
  const d = spec.gd * ts;
  const cx = xMin + w * 0.5;
  const cz = zMin + d * 0.5;

  const group = new THREE.Group();
  group.name = `venice_stair_${spec.id}`;
  ctx.rootGroup.add(group);

  const totalRise = spec.endY - spec.startY;
  const steps = Math.max(4, Math.ceil(Math.abs(totalRise) / 0.25));
  const stepRise = totalRise / steps;
  const alongZ = spec.dir === 'N' || spec.dir === 'S';
  const climbSign = spec.dir === 'S' || spec.dir === 'E' ? 1 : -1;
  const runLen = alongZ ? d : w;
  const stairWidth = alongZ ? w : d;
  const stepRun = runLen / steps;

  // Step colliders with thickness <= 0.26m (safe for Player stepUpHeight 0.28 & BotSteering.isWalkableCurb!)
  const colliderThick = Math.min(0.26, Math.max(0.14, Math.abs(stepRise) + 0.02));
  const treadInset = spec.balustrade ? 0.72 : 0.04;
  const walkableWidth = Math.max(1.2, stairWidth - treadInset);
  const underInset = Math.max(colliderThick, Math.abs(stepRise) + 0.03);

  for (let s = 0; s < steps; s++) {
    const topY = spec.startY + (s + 1) * stepRise;
    const yBottom = topY - colliderThick;
    const off = climbSign * (-runLen * 0.5 + (s + 0.5) * stepRun);
    const sx = alongZ ? cx : cx + off;
    const sz = alongZ ? cz + off : cz;
    const sw = alongZ ? walkableWidth : stepRun + 0.04;
    const sd = alongZ ? stepRun + 0.04 : walkableWidth;

    ctx.addBoxCollider(`${spec.id}_step_${s}`, sx, yBottom, sz, sw, colliderThick, sd, mats.proxy, {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      registerArenaBox: true,
      district: spec.district,
      castShadow: false,
      receiveShadow: false,
    });

    // Solid under-carriage collider under tall staircases so players cannot clip through stair sides/backs
    if (totalRise > 0.6) {
      const underTopY = topY - underInset;
      const underH = underTopY - spec.startY;
      if (underH > 0.05) {
        ctx.addBoxCollider(`${spec.id}_under_${s}`, sx, spec.startY, sz, sw, underH, sd, mats.proxy, {
          isBankWall: true,
          isLowProp: false,
          isWalkable: false,
          registerArenaBox: true,
          district: spec.district,
          castShadow: false,
          receiveShadow: false,
        });
      }
    }

    // Visual Istrian stone step block (batch-ready in group; halved visual riser density on lowPower while keeping all 24 physics colliders)
    if (!ctx.isLowPowerGpu || s % 2 === 0 || s === steps - 1) {
      const visRun = ctx.isLowPowerGpu && s < steps - 1 ? stepRun * 2.02 : stepRun + 0.04;
      const visThick = ctx.isLowPowerGpu ? Math.max(colliderThick, Math.abs(stepRise) * 2.1) : colliderThick;
      addMesh(
        group,
        ctx.getBoxGeo(alongZ ? walkableWidth : visRun, visThick, alongZ ? visRun : walkableWidth),
        mats.istrian,
        sx,
        topY - visThick * 0.5,
        sz,
        {
          castShadow: false,
          receiveShadow: true,
        }
      );
    }
  }

  // Continuous solid sloped stone under-carriage / stringer so steps never float visually
  const stringerWidth = walkableWidth;
  if (totalRise > 0.6) {
    const stringerGeo = getStairStringerGeo(ctx, runLen, totalRise, stringerWidth);
    let rotY = 0;
    if (spec.dir === 'E') rotY = 0;
    else if (spec.dir === 'W') rotY = Math.PI;
    else if (spec.dir === 'S') rotY = -Math.PI * 0.5;
    else if (spec.dir === 'N') rotY = Math.PI * 0.5;

    addMesh(group, stringerGeo, mats.plasterCream, cx, spec.startY, cz, {
      ry: rotY,
      castShadow: true,
      receiveShadow: true,
    });
  } else {
    // Low canal water steps solid stone bedding
    addMesh(group, ctx.getBoxGeo(w, 0.45, d), mats.istrian, cx, spec.startY - 0.15, cz);
  }

  // Sloped stone balustrades & newel posts
  if (spec.balustrade) {
    const railSlope = Math.atan2(totalRise, runLen);
    const railLen = Math.hypot(runLen, totalRise);
    const midY = (spec.startY + spec.endY) * 0.5;
    const sideOff = stairWidth * 0.5 - 0.18;
    const railSegs = 6;
    const segLen = runLen / railSegs;

    for (const sideSign of [-1, 1]) {
      const sideTag = sideSign > 0 ? 'p' : 'n';
      const rx = alongZ ? cx + sideSign * sideOff : cx;
      const rz = alongZ ? cz : cz + sideSign * sideOff;

      for (let r = 0; r < railSegs; r++) {
        const t0 = r / railSegs;
        const t1 = (r + 1) / railSegs;
        const tMid = (t0 + t1) * 0.5;
        const off = climbSign * (-runLen * 0.5 + tMid * runLen);
        const bx = alongZ ? rx : cx + off;
        const bz = alongZ ? cz + off : rz;
        const y0 = spec.startY + t0 * totalRise;
        const y1 = spec.startY + t1 * totalRise;
        const ySegBottom = Math.max(spec.startY, Math.min(y0, y1) - 0.15);
        const ySegTop = Math.max(y0, y1) + 0.98;
        ctx.addBoxCollider(
          `${spec.id}_bal_${sideTag}_${r}`,
          bx,
          ySegBottom,
          bz,
          alongZ ? 0.36 : segLen + 0.04,
          ySegTop - ySegBottom,
          alongZ ? segLen + 0.04 : 0.36,
          mats.proxy,
          {
            isBankWall: false,
            isLowProp: false,
            isWalkable: false,
            registerArenaBox: true,
            district: spec.district,
            castShadow: false,
            receiveShadow: false,
          }
        );
      }

      // Sloped stone coping stringer & handrail
      const railRotZ = alongZ ? 0 : climbSign * railSlope;
      const railRotX = alongZ ? -climbSign * railSlope : 0;

      addMesh(
        group,
        ctx.getBoxGeo(
          alongZ ? 0.26 : railLen,
          ctx.isLowPowerGpu ? 0.82 : 0.14,
          alongZ ? railLen : 0.26
        ),
        mats.istrian,
        rx,
        ctx.isLowPowerGpu ? midY + 0.48 : midY + 0.88,
        rz,
        { rx: railRotX, rz: railRotZ, castShadow: !ctx.isLowPowerGpu }
      );

      // Vertical balusters every ~1.35m along slope
      if (!ctx.isLowPowerGpu) {
        const balCount = Math.max(3, Math.floor(runLen / 1.35));
        for (let b = 0; b < balCount; b++) {
          const bt = (b + 0.5) / balCount;
          const off = climbSign * (-runLen * 0.5 + bt * runLen);
          const bx = alongZ ? rx : cx + off;
          const bz = alongZ ? cz + off : rz;
          const by = spec.startY + bt * totalRise;
          addMesh(group, ctx.getBoxGeo(0.12, 0.72, 0.12), mats.istrian, bx, by + 0.44, bz);
        }
      }

      // Square stone newel posts with caps at bottom & top of flight
      for (const [nt, ny, endTag] of [
        [0, spec.startY, 'bot'],
        [1, spec.endY, 'top'],
      ] as const) {
        const off = climbSign * (-runLen * 0.5 + nt * runLen);
        const nx = alongZ ? rx : cx + off;
        const nz = alongZ ? cz + off : rz;
        ctx.addBoxCollider(`${spec.id}_newel_${sideTag}_${endTag}`, nx, ny, nz, 0.4, 1.14, 0.4, mats.istrian, {
          isBankWall: true,
          isLowProp: false,
          isWalkable: false,
          registerArenaBox: true,
          district: spec.district,
          castShadow: true,
          receiveShadow: true,
        });
        addMesh(group, ctx.getBoxGeo(0.44, 0.12, 0.44), mats.istrian, nx, ny + 1.08, nz);
      }
    }
  }
}

// ============================================================================
// 5. HERO 3A PIAZZA CENTERPIECE FOUNTAIN
// ============================================================================
export function buildPiazzaFountain(
  ctx: VenicePrefabContext,
  gx: number,
  gz: number,
  radius: number
): void {
  const { mats } = getCache(ctx);
  const cx = ctx.tileCenterX(gx);
  const cz = ctx.tileCenterZ(gz);

  const group = new THREE.Group();
  group.name = 'venice_piazza_fountain';
  ctx.rootGroup.add(group);

  // 2-step walkable circular marble outer curb & seating rim
  const outerPlinthGeo = getCachedGeo(
    ctx,
    `fountain_plinth_${radius.toFixed(2)}`,
    () => new THREE.CylinderGeometry(radius + 0.55, radius + 0.65, 0.24, 16)
  );
  addMesh(group, outerPlinthGeo, mats.istrian, cx, 0.12, cz, { castShadow: true, receiveShadow: true });

  // Sculpted LatheGeometry marble outer basin rim (hollow center)
  const rimLatheGeo = getCachedGeo(ctx, `fountain_rim_${radius.toFixed(2)}`, () => {
    const pts = [
      new THREE.Vector2(radius - 0.58, 0.14),
      new THREE.Vector2(radius - 0.58, 0.56),
      new THREE.Vector2(radius - 0.64, 0.6),
      new THREE.Vector2(radius + 0.04, 0.6),
      new THREE.Vector2(radius + 0.08, 0.52),
      new THREE.Vector2(radius, 0.52),
      new THREE.Vector2(radius, 0.24),
      new THREE.Vector2(radius - 0.58, 0.24),
    ];
    return new THREE.LatheGeometry(pts, 16);
  });
  addMesh(group, rimLatheGeo, mats.istrian, cx, 0, cz, { castShadow: true, receiveShadow: true });

  // Walkable low-prop octagonal colliders approximating the circular fountain rim so players cannot clip through the curb
  const stepR = radius + 0.55;
  const stepBoxes: Array<[string, number, number]> = [
    ['fountain_step', stepR * 1.42, stepR * 1.42],
    ['fountain_step_x', stepR * 1.86, stepR * 0.84],
    ['fountain_step_z', stepR * 0.84, stepR * 1.86],
  ];
  for (const [id, bw, bd] of stepBoxes) {
    ctx.addBoxCollider(id, cx, 0, cz, bw, 0.24, bd, mats.proxy, {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      registerArenaBox: true,
      district: 'plaza',
      castShadow: false,
      receiveShadow: false,
    });
  }

  const rimR = radius + 0.04;
  const rimBoxes: Array<[string, number, number]> = [
    ['fountain_basin', rimR * 1.42, rimR * 1.42],
    ['fountain_basin_x', rimR * 1.86, rimR * 0.84],
    ['fountain_basin_z', rimR * 0.84, rimR * 1.86],
  ];
  for (const [id, bw, bd] of rimBoxes) {
    ctx.addBoxCollider(id, cx, 0.24, cz, bw, 0.34, bd, mats.proxy, {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      registerArenaBox: true,
      district: 'plaza',
      castShadow: false,
      receiveShadow: false,
    });
  }

  // Central marble pedestal & wide lower scalloped bowl colliders
  ctx.addBoxCollider('fountain_pedestal', cx, 0.58, cz, 1.45, 2.75, 1.45, mats.proxy, {
    isBankWall: true,
    isLowProp: false,
    isWalkable: true,
    registerArenaBox: true,
    district: 'plaza',
    castShadow: false,
    receiveShadow: false,
  });
  ctx.addBoxCollider('fountain_lower_bowl', cx, 1.48, cz, 2.9, 0.3, 2.9, mats.proxy, {
    isBankWall: true,
    isLowProp: false,
    isWalkable: true,
    registerArenaBox: true,
    district: 'plaza',
    castShadow: false,
    receiveShadow: false,
  });

  // Carved turquoise basin floor + animated fountain water disc
  const basinFloorGeo = getCachedGeo(ctx, `fountain_floor_${radius.toFixed(2)}`, () => {
    const geo = new THREE.CircleGeometry(radius - 0.52, 16);
    geo.rotateX(-Math.PI * 0.5);
    return geo;
  });
  addMesh(group, basinFloorGeo, mats.canalBed, cx, 0.2, cz);

  const waterDiscGeo = getCachedGeo(ctx, `fountain_water_${radius.toFixed(2)}`, () => {
    const geo = new THREE.CircleGeometry(radius - 0.55, 16);
    geo.rotateX(-Math.PI * 0.5);
    return geo;
  });
  addMesh(group, waterDiscGeo, mats.fountainWaterMat, cx, 0.52, cz, { receiveShadow: true });

  // Multi-tier Baroque Sculpted LatheGeometry Marble Pedestal & Dual Scalloped Bowls
  const pedestalLatheGeo = getCachedGeo(ctx, 'fountain_baroque_tiers', () => {
    const pts = [
      new THREE.Vector2(0.0, 0.22),
      new THREE.Vector2(1.05, 0.22),
      new THREE.Vector2(0.95, 0.45),
      new THREE.Vector2(0.62, 0.65),
      new THREE.Vector2(0.52, 1.15),
      new THREE.Vector2(0.7, 1.38),
      // Lower wide scalloped bowl
      new THREE.Vector2(1.62, 1.56),
      new THREE.Vector2(1.7, 1.72),
      new THREE.Vector2(1.52, 1.74),
      new THREE.Vector2(1.38, 1.62),
      new THREE.Vector2(0.46, 1.58),
      // Middle baluster column
      new THREE.Vector2(0.36, 2.15),
      new THREE.Vector2(0.48, 2.42),
      // Upper ornate bowl
      new THREE.Vector2(0.98, 2.66),
      new THREE.Vector2(1.04, 2.78),
      new THREE.Vector2(0.9, 2.78),
      new THREE.Vector2(0.32, 2.68),
      // Crown spire pedestal
      new THREE.Vector2(0.24, 3.25),
      new THREE.Vector2(0.32, 3.38),
      new THREE.Vector2(0.0, 3.45),
    ];
    return new THREE.LatheGeometry(pts, 16);
  });
  addMesh(group, pedestalLatheGeo, mats.istrian, cx, 0, cz, { castShadow: true, receiveShadow: true });

  // Water discs inside upper & lower bowls
  const lowBowlWater = getCachedGeo(ctx, 'fountain_low_bowl_water', () => {
    const g = new THREE.CircleGeometry(1.42, 14);
    g.rotateX(-Math.PI * 0.5);
    return g;
  });
  const topBowlWater = getCachedGeo(ctx, 'fountain_top_bowl_water', () => {
    const g = new THREE.CircleGeometry(0.86, 12);
    g.rotateX(-Math.PI * 0.5);
    return g;
  });
  addMesh(group, lowBowlWater, mats.fountainWaterMat, cx, 1.66, cz);
  addMesh(group, topBowlWater, mats.fountainWaterMat, cx, 2.74, cz);

  // Gilded bronze finial atop fountain crown
  const finialCone = getCachedGeo(ctx, 'fountain_finial_cone', () => new THREE.ConeGeometry(0.22, 0.48, 8));
  const finialOrb = getCachedGeo(ctx, 'fountain_finial_orb', () => new THREE.SphereGeometry(0.16, 8, 6));
  addMesh(group, finialCone, mats.gold, cx, 3.65, cz, { castShadow: true });
  addMesh(group, finialOrb, mats.brass, cx, 3.92, cz);

  // 4 Bronze Lion-Head Spouts + 8 Animated Shimmering Water Jet Arcs
  const spoutGeo = getCachedGeo(ctx, 'fountain_spout', () => new THREE.SphereGeometry(0.17, 6, 5));
  const jetArcUpperGeo = getCachedGeo(ctx, 'fountain_jet_upper', () => {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0.14, 0, 0),
      new THREE.Vector3(0.55, 0.35, 0),
      new THREE.Vector3(0.78, -0.68, 0)
    );
    return new THREE.TubeGeometry(curve, 7, 0.042, 5, false);
  });
  const jetArcLowerGeo = getCachedGeo(ctx, 'fountain_jet_lower', () => {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(1.15, 0.42, 0),
      new THREE.Vector3(2.15, -0.92, 0)
    );
    return new THREE.TubeGeometry(curve, 8, 0.055, 5, false);
  });

  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2;
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);

    // Bronze lion-head spout around lower pedestal
    addMesh(group, spoutGeo, mats.bronze, cx + cos * 0.66, 1.38, cz + sin * 0.66);

    // Upper crown water jet
    const upperJet = addMesh(group, jetArcUpperGeo, mats.waterJetMat, cx, 3.45, cz, { ry: -ang });
    ctx.registerFountainJet?.(upperJet, 3.45, i * 1.57);

    // Lower spout water jet arcing into main basin
    const lowerJet = addMesh(group, jetArcLowerGeo, mats.waterJetMat, cx + cos * 0.7, 1.38, cz + sin * 0.7, {
      ry: -ang,
    });
    ctx.registerFountainJet?.(lowerJet, 1.38, i * 1.57 + 0.78);
  }
}

// ============================================================================
// 6. VENETIAN CAMPANILE BELL TOWER
// ============================================================================
export function buildCampanileTower(ctx: VenicePrefabContext, spec: VeniceTowerSpec): void {
  const { mats } = getCache(ctx);
  const ts = ctx.tileSize;
  const origin = getGridOrigin(ctx);

  const xMin = origin + spec.gx0 * ts;
  const zMin = origin + spec.gz0 * ts;
  const w = spec.gw * ts;
  const d = spec.gd * ts;
  const cx = xMin + w * 0.5;
  const cz = zMin + d * 0.5;

  const group = new THREE.Group();
  group.name = `venice_tower_${spec.id}`;
  ctx.rootGroup.add(group);

  const toneMat = resolvePlasterMat(mats, spec.tone);
  const belfryH = spec.hasBelfry ? 2.85 : 0;
  const shaftH = Math.max(2.5, spec.height - belfryH);

  // Solid shaft collider offset by spec.baseY
  ctx.addBoxCollider(`${spec.id}_shaft`, cx, spec.baseY, cz, w, shaftH, d, mats.proxy, {
    isBankWall: true,
    isLowProp: false,
    isWalkable: false,
    registerArenaBox: true,
    district: 'rooftops',
    castShadow: false,
    receiveShadow: false,
  });

  // Istrian stone base plinth
  const plinthH = Math.min(1.1, shaftH * 0.25);
  addMesh(group, ctx.getBoxGeo(w + 0.14, plinthH, d + 0.14), mats.istrian, cx, spec.baseY + plinthH * 0.5, cz, {
    castShadow: true,
    receiveShadow: true,
  });

  // Main brick/plaster shaft
  addMesh(
    group,
    ctx.getBoxGeo(w - 0.12, shaftH - plinthH, d - 0.12),
    toneMat,
    cx,
    spec.baseY + plinthH + (shaftH - plinthH) * 0.5,
    cz,
    { castShadow: true, receiveShadow: true }
  );

  // Corner Istrian pilasters & vertical recessed brick relief panels
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addMesh(
        group,
        ctx.getBoxGeo(0.55, shaftH, 0.55),
        mats.istrian,
        cx + sx * (w * 0.5 - 0.26),
        spec.baseY + shaftH * 0.5,
        cz + sz * (d * 0.5 - 0.26),
        { castShadow: true }
      );
    }
  }

  // Molded cornice at shaft crown
  const shaftTopY = spec.baseY + shaftH;
  addMesh(group, ctx.getBoxGeo(w + 0.42, 0.28, d + 0.42), mats.istrian, cx, shaftTopY - 0.14, cz, {
    castShadow: true,
  });

  let spireBaseY = shaftTopY;

  // Open 4-arch Venetian Marble Belfry Loggia + Bronze Bell
  if (spec.hasBelfry) {
    const colH = belfryH - 0.32;
    const cornerOffX = w * 0.5 - 0.42;
    const cornerOffZ = d * 0.5 - 0.42;

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addMesh(group, ctx.getBoxGeo(0.56, colH, 0.56), mats.istrian, cx + sx * cornerOffX, shaftTopY + colH * 0.5, cz + sz * cornerOffZ, {
          castShadow: true,
        });
      }
    }

    // Central marble mullion colonnettes & semicircular belfry arches on all 4 sides
    const bayHalfSpan = Math.max(0.6, (Math.min(w, d) - 1.4) * 0.25);
    const belfryArchGeo = getArchRingGeo(ctx, bayHalfSpan, 0.62, 0.16, 0.34, 8);
    for (const side of [
      { x: 0, z: -cornerOffZ, ry: 0, span: w },
      { x: 0, z: cornerOffZ, ry: 0, span: w },
      { x: -cornerOffX, z: 0, ry: Math.PI * 0.5, span: d },
      { x: cornerOffX, z: 0, ry: Math.PI * 0.5, span: d },
    ]) {
      addMesh(group, ctx.getBoxGeo(0.24, colH - 0.4, 0.24), mats.istrian, cx + side.x, shaftTopY + (colH - 0.4) * 0.5, cz + side.z);
      const off = (side.span - 1.4) * 0.25;
      const dx = side.ry === 0 ? off : 0;
      const dz = side.ry === 0 ? 0 : off;
      addMesh(group, belfryArchGeo, mats.istrian, cx + side.x - dx, shaftTopY + colH - 0.68, cz + side.z - dz, { ry: side.ry });
      addMesh(group, belfryArchGeo, mats.istrian, cx + side.x + dx, shaftTopY + colH - 0.68, cz + side.z + dz, { ry: side.ry });
    }

    // Hanging bronze church bell inside belfry
    const bellGeo = getCachedGeo(ctx, 'campanile_bell', () => new THREE.CylinderGeometry(0.28, 0.56, 0.78, 12));
    addMesh(group, bellGeo, mats.bronze, cx, shaftTopY + colH * 0.55, cz, { castShadow: true });

    // Belfry attic cornice
    addMesh(group, ctx.getBoxGeo(w + 0.36, 0.32, d + 0.36), mats.istrian, cx, shaftTopY + belfryH - 0.16, cz, {
      castShadow: true,
    });
    spireBaseY = shaftTopY + belfryH;
  }

  // Steep pyramidal terracotta spire + gilded brass cross/weathervane finial
  const spireR = Math.max(w, d) * 0.72;
  const spireH = Math.min(5.2, Math.max(3.2, Math.min(w, d) * 0.62));
  const spireGeo = getCachedGeo(ctx, `spire_${spireR.toFixed(2)}_${spireH.toFixed(2)}`, () => {
    const g = new THREE.ConeGeometry(spireR, spireH, 4);
    g.rotateY(Math.PI * 0.25);
    return g;
  });
  addMesh(group, spireGeo, mats.roofTile, cx, spireBaseY + spireH * 0.5, cz, { castShadow: true });

  // Gilded brass orb & cross finial
  const apexY = spireBaseY + spireH;
  const orbGeo = getCachedGeo(ctx, 'tower_finial_orb', () => new THREE.SphereGeometry(0.22, 10, 8));
  addMesh(group, orbGeo, mats.gold, cx, apexY + 0.12, cz);
  addMesh(group, ctx.getBoxGeo(0.08, 0.92, 0.08), mats.gold, cx, apexY + 0.62, cz);
  addMesh(group, ctx.getBoxGeo(0.48, 0.08, 0.08), mats.gold, cx, apexY + 0.84, cz);
}

// ============================================================================
// 7. AUTHENTIC VENETIAN MARKET STALL / BOUNCE AWNING
// ============================================================================
export function buildVeniceMarketStall(ctx: VenicePrefabContext, spec: VeniceMarketStallSpec): void {
  const { mats } = getCache(ctx);
  const cx = ctx.tileCenterX(spec.gx);
  const cz = ctx.tileCenterZ(spec.gz);
  const width = spec.width ?? 3.4;
  const depth = spec.depth ?? 2.4;
  const hasGlassDisplay = spec.hasGlassDisplay !== false;
  const canopyMat =
    spec.color === 'teal'
      ? mats.stripedAwningTeal
      : spec.color === 'olive'
        ? mats.stripedAwningOlive
        : mats.stripedAwningRed;

  // Compute AABB-safe counter collider dimensions for rotated Piazza stalls
  const sinA = Math.abs(Math.sin(spec.yaw));
  const cosA = Math.abs(Math.cos(spec.yaw));
  const rawW = width * 0.72;
  const rawD = depth * 0.68;
  const colW = sinA > 0.35 && cosA > 0.35 ? Math.min(rawW, rawD) * 1.15 : rawW * cosA + rawD * sinA;
  const colD = sinA > 0.35 && cosA > 0.35 ? Math.min(rawW, rawD) * 1.15 : rawW * sinA + rawD * cosA;

  // Walkable wooden/marble counter & glass vitrine collider (kept <= 0.92m for 1.25m pigeon-eye shooting lines)
  const counterColH = hasGlassDisplay ? 0.92 : 0.88;
  ctx.addBoxCollider(`${spec.id}_counter`, cx, spec.y, cz, colW, counterColH, colD, mats.proxy, {
    isBankWall: false,
    isLowProp: true,
    isWalkable: true,
    registerArenaBox: true,
    district: spec.isBouncePad ? 'canal' : 'market',
    castShadow: false,
    receiveShadow: false,
  });

  // Visual Frame Group (rotated by spec.yaw)
  const frameGroup = new THREE.Group();
  frameGroup.position.set(cx, spec.y, cz);
  frameGroup.rotation.y = spec.yaw;
  ctx.rootGroup.add(frameGroup);

  // Wooden/Marble Counter Base (Istrian marble plinth, carved wood body, marble countertop slab)
  const ctrW = width * 0.74;
  const ctrD = depth * 0.66;
  if (hasGlassDisplay) {
    addMesh(frameGroup, ctx.getBoxGeo(ctrW + 0.08, 0.08, ctrD + 0.08), mats.istrian, 0, 0.04, 0);
    addMesh(frameGroup, ctx.getBoxGeo(ctrW, 0.42, ctrD), mats.woodDark, 0, 0.29, 0, { castShadow: true });
    addMesh(frameGroup, ctx.getBoxGeo(ctrW - 0.16, 0.34, ctrD + 0.03), mats.woodCrate, 0, 0.29, 0);
    addMesh(frameGroup, ctx.getBoxGeo(ctrW + 0.14, 0.08, ctrD + 0.14), mats.piazzaInlay, 0, 0.54, 0, { receiveShadow: true });
  } else {
    addMesh(frameGroup, ctx.getBoxGeo(ctrW + 0.08, 0.12, ctrD + 0.08), mats.istrian, 0, 0.06, 0);
    addMesh(frameGroup, ctx.getBoxGeo(ctrW, 0.72, ctrD), mats.woodDark, 0, 0.48, 0, { castShadow: true });
    addMesh(frameGroup, ctx.getBoxGeo(ctrW - 0.16, 0.6, ctrD + 0.03), mats.woodCrate, 0, 0.48, 0);
    addMesh(frameGroup, ctx.getBoxGeo(ctrW + 0.14, 0.1, ctrD + 0.14), mats.piazzaInlay, 0, 0.87, 0, { receiveShadow: true });
  }

  if (hasGlassDisplay) {
    // Translucent Glass Display Case (top = 0.92m) showcasing gelato, pastries, & chilled champagne bottles
    const caseW = ctrW * 0.9;
    const caseD = ctrD * 0.76;
    const caseH = 0.34;
    const caseBaseY = 0.58;
    const caseCenterY = caseBaseY + caseH * 0.5;

    // Marble display bed + inner warm light bar
    addMesh(frameGroup, ctx.getBoxGeo(caseW - 0.04, 0.03, caseD - 0.04), mats.istrian, 0, caseBaseY + 0.015, 0);
    addMesh(frameGroup, ctx.getBoxGeo(caseW - 0.14, 0.025, 0.05), mats.amberGlow, 0, caseBaseY + caseH - 0.03, 0);

    // Brass display frame mullions & top/bottom trim rails
    for (const bx of [-caseW * 0.5 + 0.02, caseW * 0.5 - 0.02]) {
      for (const bz of [-caseD * 0.5 + 0.02, caseD * 0.5 - 0.02]) {
        addMesh(frameGroup, ctx.getBoxGeo(0.04, caseH, 0.04), mats.brass, bx, caseCenterY, bz);
      }
    }
    addMesh(frameGroup, ctx.getBoxGeo(caseW + 0.02, 0.03, caseD + 0.02), mats.brass, 0, caseBaseY + caseH, 0);

    // Interior Display Goodies (Gelato scoops/tubs, Venetian pastries, and Champagne bottles)
    const gelatoGeo = getCachedGeo(ctx, 'stall_gelato_scoop_low', () => new THREE.SphereGeometry(0.062, 8, 6));
    const bottleGeo = getCachedGeo(ctx, 'stall_bottle_vitrine', () => new THREE.CylinderGeometry(0.038, 0.046, 0.18, 6));
    const bottleCapGeo = getCachedGeo(ctx, 'stall_bottle_cap_vitrine', () => new THREE.CylinderGeometry(0.024, 0.028, 0.05, 6));
    const pastryGeo = getCachedGeo(ctx, 'stall_pastry_bun_low', () => new THREE.CylinderGeometry(0.065, 0.078, 0.05, 7));

    // Left section: Colorful Gelato Tubs & Scoops
    const gelatoMats = [mats.gelatoPink, mats.gelatoMint, mats.gelatoCream, mats.citrusLemon];
    for (let g = 0; g < 4; g++) {
      const gxOff = -caseW * 0.34 + (g % 2) * 0.22;
      const gzOff = g < 2 ? -0.14 : 0.14;
      addMesh(frameGroup, ctx.getBoxGeo(0.16, 0.04, 0.18), mats.ferroSilver, gxOff, caseBaseY + 0.05, gzOff);
      addMesh(frameGroup, gelatoGeo, gelatoMats[g], gxOff, caseBaseY + 0.09, gzOff);
    }

    // Center section: Tiered Brass Pastry Stand with Artisanal Pastries & Citrus Tarts
    addMesh(frameGroup, ctx.getBoxGeo(0.36, 0.02, 0.34), mats.brass, 0, caseBaseY + 0.05, 0);
    addMesh(frameGroup, ctx.getBoxGeo(0.04, 0.1, 0.04), mats.brass, 0, caseBaseY + 0.1, 0);
    addMesh(frameGroup, ctx.getBoxGeo(0.26, 0.02, 0.24), mats.brass, 0, caseBaseY + 0.15, 0);
    for (const [px, pz] of [[-0.09, -0.07], [0.09, -0.07], [-0.07, 0.08], [0.08, 0.08]] as const) {
      addMesh(frameGroup, pastryGeo, mats.pastryGold, px, caseBaseY + 0.085, pz);
    }
    addMesh(frameGroup, pastryGeo, mats.pastryGold, -0.05, caseBaseY + 0.185, 0);
    addMesh(frameGroup, gelatoGeo, mats.citrusOrange, 0.07, caseBaseY + 0.18, 0.02);

    // Right section: Chilled Champagne / Prosecco Bottles with Gold Foil Necks
    for (const [bx, bz] of [
      [caseW * 0.25, -0.12],
      [caseW * 0.35, 0.04],
      [caseW * 0.23, 0.14],
      [caseW * 0.36, -0.14],
    ] as const) {
      addMesh(frameGroup, bottleGeo, mats.wineBottle, bx, caseBaseY + 0.12, bz);
      addMesh(frameGroup, bottleCapGeo, mats.gold, bx, caseBaseY + 0.225, bz);
    }

    // Translucent Glass Display Case Enclosure (opacity: 0.45)
    addMesh(frameGroup, ctx.getBoxGeo(caseW, caseH - 0.02, caseD), mats.displayGlassMat, 0, caseCenterY, 0);
  } else if (!ctx.isLowPowerGpu) {
    const fruitGeo = getCachedGeo(ctx, 'stall_fruit_low', () => new THREE.OctahedronGeometry(0.088, 0));
    const bottleGeo = getCachedGeo(ctx, 'stall_bottle_low', () => new THREE.CylinderGeometry(0.045, 0.055, 0.28, 5));
    addMesh(frameGroup, ctx.getBoxGeo(0.54, 0.16, 0.44), mats.woodCrate, -ctrW * 0.25, 0.98, 0.06, { rz: 0.1 });
    for (const [fx, fz] of [[-0.14, -0.08], [0.02, -0.08], [0.16, -0.06], [-0.08, 0.08], [0.08, 0.09]] as const) {
      addMesh(frameGroup, fruitGeo, mats.citrusOrange, -ctrW * 0.25 + fx, 1.07, 0.06 + fz);
    }
    for (const [bx, bz] of [[ctrW * 0.26, -0.1], [ctrW * 0.34, 0.06]] as const) {
      addMesh(frameGroup, bottleGeo, mats.wineBottle, bx, 1.04, bz);
    }
  }

  // Carved timber corner posts + diagonal wooden knee braces
  const pxOff = width * 0.5 - 0.16;
  const pzOff = depth * 0.5 - 0.16;
  const sinYaw = Math.sin(spec.yaw);
  const cosYaw = Math.cos(spec.yaw);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = sx * pxOff;
      const pz = sz * pzOff;
      const wx = cx + px * cosYaw + pz * sinYaw;
      const wz = cz - px * sinYaw + pz * cosYaw;
      ctx.addBoxCollider(
        `${spec.id}_post_${sx > 0 ? 'e' : 'w'}_${sz > 0 ? 's' : 'n'}`,
        wx,
        spec.y,
        wz,
        0.18,
        2.3,
        0.18,
        mats.proxy,
        {
          isBankWall: false,
          isLowProp: false,
          isWalkable: false,
          registerArenaBox: true,
          district: 'market',
          castShadow: false,
          receiveShadow: false,
        }
      );
      addMesh(frameGroup, ctx.getBoxGeo(0.14, 2.38, 0.14), mats.woodDark, px, 1.19, pz, { castShadow: true });
      if (!ctx.isLowPowerGpu) {
        addMesh(frameGroup, ctx.getBoxGeo(0.08, 0.55, 0.08), mats.woodDark, px - sx * 0.16, 2.02, pz, {
          rz: sx * 0.72,
        });
      }
    }
  }

  // Animated Canopy Visual Group (at world Y = spec.y + 2.38 for registerAwningAnim)
  const canopyBaseY = spec.y + 2.38;
  const canopyGroup = new THREE.Group();
  canopyGroup.position.set(cx, canopyBaseY, cz);
  canopyGroup.rotation.y = spec.yaw;
  ctx.rootGroup.add(canopyGroup);

  // Sloped pitched striped canopy (ridge peak + overhanging eaves)
  const canopyGeo = getGabledRoofSlopesGeo(ctx, width, depth, 0.58, 0.16, 'x');
  addMesh(canopyGroup, canopyGeo, canopyMat, 0, -0.05, 0, { castShadow: true, receiveShadow: true });
  // Scalloped valance & brass trim skirt
  addMesh(canopyGroup, ctx.getBoxGeo(width + 0.34, 0.16, depth + 0.34), canopyMat, 0, -0.14, 0);
  addMesh(canopyGroup, ctx.getBoxGeo(width + 0.38, 0.05, depth + 0.38), mats.brass, 0, -0.22, 0);

  const rawCanopyW = width + 0.14;
  const rawCanopyD = depth + 0.14;
  const canopyColW =
    sinA > 0.35 && cosA > 0.35
      ? Math.max(width, depth) * 0.92
      : rawCanopyW * cosA + rawCanopyD * sinA;
  const canopyColD =
    sinA > 0.35 && cosA > 0.35
      ? Math.max(width, depth) * 0.92
      : rawCanopyW * sinA + rawCanopyD * cosA;

  if (spec.isBouncePad) {
    // Subtle golden chevron indicator atop bounce awning
    addMesh(canopyGroup, ctx.getBoxGeo(0.95, 0.05, 0.22), mats.gold, 0, 0.54, -0.2, { ry: 0.45 });
    addMesh(canopyGroup, ctx.getBoxGeo(0.95, 0.05, 0.22), mats.gold, 0, 0.54, 0.2, { ry: -0.45 });

    ctx.addBoxCollider(
      spec.id,
      cx,
      spec.y + 2.28,
      cz,
      canopyColW,
      0.32,
      canopyColD,
      mats.proxy,
      {
        isBankWall: false,
        isLowProp: false,
        isWalkable: true,
        registerArenaBox: true,
        isBouncePad: true,
        bounceVelocity: GameConfig.player.awningBounceVelY,
        district: 'market',
        castShadow: false,
        receiveShadow: false,
      }
    );
  } else {
    // Walkable roof perch for non-bounce Piazza market stalls
    ctx.addBoxCollider(
      spec.id,
      cx,
      spec.y + 2.28,
      cz,
      canopyColW,
      0.3,
      canopyColD,
      mats.proxy,
      {
        isBankWall: false,
        isLowProp: false,
        isWalkable: true,
        registerArenaBox: true,
        district: 'market',
        castShadow: false,
        receiveShadow: false,
      }
    );
  }

  ctx.registerAwningAnim?.(spec.id, canopyGroup, canopyBaseY);
}

// ============================================================================
// 8. GRACEFUL SCULPTED MOORED VENETIAN GONDOLA
// ============================================================================
function getGondolaHullGeo(ctx: VenicePrefabContext): THREE.BufferGeometry {
  return getCachedGeo(ctx, 'venice_gondola_hull', () => {
    const stations: Array<{ z: number; halfW: number; keelY: number; gunwaleY: number }> = [
      { z: -2.95, halfW: 0.04, keelY: 0.28, gunwaleY: 0.58 },
      { z: -2.25, halfW: 0.24, keelY: -0.04, gunwaleY: 0.42 },
      { z: -1.15, halfW: 0.52, keelY: -0.14, gunwaleY: 0.34 },
      { z: 0.0, halfW: 0.62, keelY: -0.16, gunwaleY: 0.32 },
      { z: 1.15, halfW: 0.52, keelY: -0.14, gunwaleY: 0.34 },
      { z: 2.25, halfW: 0.24, keelY: -0.02, gunwaleY: 0.44 },
      { z: 2.95, halfW: 0.04, keelY: 0.26, gunwaleY: 0.56 },
    ];
    const positions: number[] = [];
    const uvs: number[] = [];

    for (let i = 0; i < stations.length - 1; i++) {
      const s0 = stations[i];
      const s1 = stations[i + 1];
      const v0 = i / (stations.length - 1);
      const v1 = (i + 1) / (stations.length - 1);

      const p0L: Vec3 = [-s0.halfW, s0.gunwaleY, s0.z];
      const p0K: Vec3 = [0, s0.keelY, s0.z];
      const p0R: Vec3 = [s0.halfW, s0.gunwaleY, s0.z];
      const p1L: Vec3 = [-s1.halfW, s1.gunwaleY, s1.z];
      const p1K: Vec3 = [0, s1.keelY, s1.z];
      const p1R: Vec3 = [s1.halfW, s1.gunwaleY, s1.z];

      // Port hull side (-X)
      pushQuad(positions, uvs, p1L, p0L, p0K, p1K, [0, v1], [0, v0], [0.5, v0], [0.5, v1]);
      // Starboard hull side (+X)
      pushQuad(positions, uvs, p0R, p1R, p1K, p0K, [1, v0], [1, v1], [0.5, v1], [0.5, v0]);
      // Inner deck/thwart top
      pushQuad(positions, uvs, p0L, p1L, p1R, p0R, [0, v0], [0, v1], [1, v1], [1, v0]);
    }

    return finalizeCustomGeo(positions, uvs);
  });
}

export function buildMooredGondola(ctx: VenicePrefabContext, spec: VeniceGondolaSpec): void {
  const { mats } = getCache(ctx);
  const g = new THREE.Group();
  g.name = `venice_gondola_${spec.id}`;
  g.position.set(spec.x, -0.22, spec.z);
  g.rotation.y = spec.yaw;

  // Black-lacquered curved hull + inner timber floorboard
  addMesh(g, getGondolaHullGeo(ctx), mats.gondolaHull, 0, 0, 0, { castShadow: true, receiveShadow: true });
  addMesh(g, ctx.getBoxGeo(0.76, 0.08, 2.4), mats.woodDark, 0, 0.28, 0);

  // Crimson velvet tufted passenger seat & gilded brass seahorse armrests
  addMesh(g, ctx.getBoxGeo(0.84, 0.22, 0.88), mats.gondolaVelvet, 0, 0.42, 0.12, { castShadow: true });
  addMesh(g, ctx.getBoxGeo(0.84, 0.44, 0.18), mats.gondolaVelvet, 0, 0.62, 0.48, { rx: -0.14 });
  addMesh(g, ctx.getBoxGeo(0.1, 0.22, 0.72), mats.gold, -0.44, 0.56, 0.16);
  addMesh(g, ctx.getBoxGeo(0.1, 0.22, 0.72), mats.gold, 0.44, 0.56, 0.16);

  // Iconic silver-steel Venetian Ferro prow ornament at bow (-Z)
  addMesh(g, ctx.getBoxGeo(0.06, 0.72, 0.28), mats.ferroSilver, 0, 0.76, -2.92, { rx: -0.18, castShadow: true });
  addMesh(g, ctx.getBoxGeo(0.05, 0.22, 0.42), mats.ferroSilver, 0, 1.06, -3.02);
  for (let p = 0; p < 5; p++) {
    addMesh(g, ctx.getBoxGeo(0.05, 0.05, 0.22), mats.ferroSilver, 0, 0.56 + p * 0.09, -3.06);
  }

  // Stern brass risso tail ornament (+Z)
  addMesh(g, ctx.getBoxGeo(0.08, 0.48, 0.24), mats.brass, 0, 0.72, 2.94, { rx: 0.24 });

  // Wooden mooring oar resting across the forcola rowlock
  addMesh(g, ctx.getBoxGeo(0.08, 0.28, 0.12), mats.woodCrate, 0.54, 0.46, 1.05);
  const oarGeo = getCachedGeo(ctx, 'gondola_oar', () => new THREE.CylinderGeometry(0.035, 0.045, 3.6, 6));
  addMesh(g, oarGeo, mats.woodCrate, 0.48, 0.46, 0.6, { rx: Math.PI * 0.48, ry: 0.18 });

  ctx.rootGroup.add(g);
  ctx.registerGondolaAnim?.(g, -0.22, hashString(spec.id) * 0.01);

  // Solid walkable low-cover collider so moored gondolas act as canal cover
  const sinA = Math.abs(Math.sin(spec.yaw));
  const cosA = Math.abs(Math.cos(spec.yaw));
  const rawW = 1.32;
  const rawD = 5.4;
  const colW = rawW * cosA + rawD * sinA;
  const colD = rawW * sinA + rawD * cosA;
  ctx.addBoxCollider(`${spec.id}_hull`, spec.x, -0.52, spec.z, colW, 1.15, colD, mats.proxy, {
    isBankWall: true,
    isLowProp: true,
    isWalkable: true,
    registerArenaBox: true,
    district: 'canal',
    castShadow: false,
    receiveShadow: false,
  });
}

// ============================================================================
// 9. ENVIRONMENT DRESSINGS, LAGOON & DISTANT VENICE SKYLINE
// ============================================================================
function buildCandyPalina(
  ctx: VenicePrefabContext,
  parent: THREE.Object3D,
  x: number,
  z: number,
  isRed: boolean,
  colliderId?: string
): void {
  const { mats } = getCache(ctx);
  const stripeMat = isRed ? mats.palineRed : mats.palineBlue;
  const bandGeo = getCachedGeo(ctx, 'palina_band_low', () => new THREE.CylinderGeometry(0.11, 0.12, 0.52, 6));
  const finialGeo = getCachedGeo(ctx, 'palina_finial_low', () => new THREE.OctahedronGeometry(0.14, 0));

  if (colliderId) {
    ctx.addBoxCollider(colliderId, x, -0.55, z, 0.28, 3.1, 0.28, mats.proxy, {
      isBankWall: false,
      isLowProp: false,
      isWalkable: false,
      registerArenaBox: true,
      district: 'canal',
      castShadow: false,
      receiveShadow: false,
    });
  }

  for (let b = 0; b < 6; b++) {
    const bandMat = b % 2 === 0 ? stripeMat : mats.istrian;
    addMesh(parent, bandGeo, bandMat, x, -0.35 + b * 0.51, z, { castShadow: false });
  }
  addMesh(parent, finialGeo, mats.brass, x, 2.55, z);
}

function buildVenetianStreetlamp(
  ctx: VenicePrefabContext,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  colliderId?: string
): void {
  const { mats } = getCache(ctx);
  const poleGeo = getCachedGeo(ctx, 'lamp_pole', () => new THREE.CylinderGeometry(0.05, 0.09, 3.2, 7));
  const capGeo = getCachedGeo(ctx, 'lamp_cap', () => new THREE.ConeGeometry(0.28, 0.24, 6));

  if (colliderId) {
    ctx.addBoxCollider(colliderId, x, y, z, 0.34, 3.85, 0.34, mats.proxy, {
      isBankWall: false,
      isLowProp: false,
      isWalkable: false,
      registerArenaBox: true,
      district: 'plaza',
      castShadow: false,
      receiveShadow: false,
    });
  }

  addMesh(parent, ctx.getBoxGeo(0.32, 0.38, 0.32), mats.iron, x, y + 0.19, z);
  addMesh(parent, poleGeo, mats.iron, x, y + 1.85, z);
  addMesh(parent, ctx.getBoxGeo(0.28, 0.42, 0.28), mats.amberGlow, x, y + 3.62, z);
  addMesh(parent, capGeo, mats.brass, x, y + 3.92, z);
}

function buildFestivalBunting(
  ctx: VenicePrefabContext,
  parent: THREE.Object3D,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number
): void {
  const { mats } = getCache(ctx);
  const segs = 12;
  const pennantGeo = getCachedGeo(ctx, 'festival_pennant', () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-0.22, 0, 0, 0.22, 0, 0, 0, -0.44, 0], 3)
    );
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 0.5, 0], 2));
    g.computeVertexNormals();
    return g;
  });

  const dx = x1 - x0;
  const dz = z1 - z0;
  const yaw = Math.atan2(-dz, dx);

  for (let i = 0; i < segs; i++) {
    const t = (i + 0.5) / segs;
    const sag = Math.sin(Math.PI * t) * 0.95;
    const px = x0 + dx * t;
    const pz = z0 + dz * t;
    const py = y0 + (y1 - y0) * t - sag;

    addMesh(parent, pennantGeo, mats.pennantMats[i % mats.pennantMats.length], px, py, pz, {
      ry: yaw,
    });
  }

  // Span wire
  const len = Math.hypot(dx, dz);
  addMesh(parent, ctx.getBoxGeo(len, 0.03, 0.03), mats.iron, (x0 + x1) * 0.5, (y0 + y1) * 0.5 - 0.55, (z0 + z1) * 0.5, {
    ry: yaw,
  });
}

function buildDistantSanMarcoCampanile(
  ctx: VenicePrefabContext,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number
): void {
  const { mats } = getCache(ctx);
  const g = new THREE.Group();
  g.position.set(x, y, z);

  // Monumental 68m Venetian Brick Campanile
  addMesh(g, ctx.getBoxGeo(11.5, 5.0, 11.5), mats.istrian, 0, 2.5, 0);
  addMesh(g, ctx.getBoxGeo(9.6, 38.0, 9.6), mats.distantRoofMat, 0, 24.0, 0);
  // White marble arched belfry loggia
  addMesh(g, ctx.getBoxGeo(10.6, 1.4, 10.6), mats.istrian, 0, 43.5, 0);
  for (const sx of [-3.8, 3.8]) {
    for (const sz of [-3.8, 3.8]) {
      addMesh(g, ctx.getBoxGeo(1.6, 7.2, 1.6), mats.istrian, sx, 47.6, sz);
    }
  }
  addMesh(g, ctx.getBoxGeo(10.8, 2.8, 10.8), mats.istrian, 0, 52.2, 0);
  // Steep terracotta pyramidal spire (4-sided cone) + golden angel finial
  const spireGeo = getCachedGeo(ctx, 'distant_campanile_spire', () => {
    const c = new THREE.ConeGeometry(7.2, 15.0, 4);
    c.rotateY(Math.PI * 0.25);
    return c;
  });
  addMesh(g, spireGeo, mats.distantRoofMat, 0, 61.0, 0);
  addMesh(g, ctx.getBoxGeo(0.7, 3.2, 0.7), mats.gold, 0, 69.2, 0);

  parent.add(g);
}

function buildDistantSaluteBasilica(
  ctx: VenicePrefabContext,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number
): void {
  const { mats } = getCache(ctx);
  const g = new THREE.Group();
  g.position.set(x, y, z);

  // Broad stepped waterfront marble stairs + octagonal limestone drum
  addMesh(g, ctx.getBoxGeo(34, 2.2, 26), mats.istrian, 0, 1.1, 0);
  const drumGeo = getCachedGeo(ctx, 'salute_drum', () => new THREE.CylinderGeometry(12.5, 13.0, 14.0, 8));
  addMesh(g, drumGeo, mats.istrian, 0, 9.2, 0);

  // Monumental main Baroque dome + lantern cupola
  const mainDomeGeo = getCachedGeo(
    ctx,
    'salute_main_dome',
    () => new THREE.SphereGeometry(11.4, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)
  );
  addMesh(g, mainDomeGeo, mats.saluteDomeMat, 0, 16.0, 0);
  const lanternGeo = getCachedGeo(ctx, 'salute_lantern', () => new THREE.CylinderGeometry(1.9, 2.2, 4.6, 8));
  addMesh(g, lanternGeo, mats.istrian, 0, 28.6, 0);
  addMesh(g, ctx.getBoxGeo(0.5, 2.2, 0.5), mats.gold, 0, 31.8, 0);

  // Twin smaller choir dome behind + baroque scroll volute buttresses around drum
  const choirDrumGeo = getCachedGeo(ctx, 'salute_choir_drum', () => new THREE.CylinderGeometry(7.2, 7.6, 10.5, 8));
  const choirDomeGeo = getCachedGeo(
    ctx,
    'salute_choir_dome',
    () => new THREE.SphereGeometry(6.6, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5)
  );
  addMesh(g, choirDrumGeo, mats.istrian, 14.5, 7.2, 4.0);
  addMesh(g, choirDomeGeo, mats.saluteDomeMat, 14.5, 12.4, 4.0);

  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4;
    addMesh(g, ctx.getBoxGeo(2.8, 5.2, 3.8), mats.istrian, Math.cos(ang) * 13.4, 14.6, Math.sin(ang) * 13.4, {
      ry: -ang,
    });
  }

  parent.add(g);
}

export function buildVeniceEnvironmentDressings(
  ctx: VenicePrefabContext,
  canalColumnBounds: readonly (readonly [number, number])[]
): void {
  const { mats } = getCache(ctx);
  const ts = ctx.tileSize;
  const half = getHalfSize(ctx);
  const origin = getGridOrigin(ctx);

  const envGroup = new THREE.Group();
  envGroup.name = 'venice_environment_dressings';
  ctx.rootGroup.add(envGroup);

  // 1. Candy-striped Venetian Paline mooring poles along West & East canal banks
  const skipBridgeRow = (gz: number): boolean =>
    (gz >= 3 && gz <= 5) || (gz >= 16 && gz <= 18) || (gz >= 29 && gz <= 31);
  const skipStepRow = (gz: number): boolean =>
    (gz >= 9 && gz <= 13) || (gz >= 21 && gz <= 25);

  for (let gz = 1; gz < canalColumnBounds.length - 1; gz += 3) {
    if (skipBridgeRow(gz) || skipStepRow(gz)) continue;
    const [minGx, maxGx] = canalColumnBounds[gz];
    const pz = origin + (gz + 0.5) * ts;
    const westBankX = origin + minGx * ts + 0.55;
    const eastBankX = origin + (maxGx + 1) * ts - 0.55;
    buildCandyPalina(ctx, envGroup, westBankX, pz, gz % 2 === 0, `canal_palina_w_${gz}`);
    buildCandyPalina(ctx, envGroup, eastBankX, pz, gz % 2 !== 0, `canal_palina_e_${gz}`);
  }

  // 1b. Clear East & West Canal Bank Istrian Stone Quay Coping + Periodic Mooring Bollards & Balustrade Accents
  const bollardBodyGeo = getCachedGeo(ctx, 'quay_bollard_body', () => new THREE.CylinderGeometry(0.13, 0.17, 0.56, 8));
  const bollardCapGeo = getCachedGeo(ctx, 'quay_bollard_cap', () => new THREE.CylinderGeometry(0.15, 0.13, 0.08, 8));
  const addMooringBollard = (id: string, bx: number, bz: number): void => {
    ctx.addBoxCollider(id, bx, 0, bz, 0.4, 0.82, 0.4, mats.proxy, {
      isBankWall: false,
      isLowProp: false,
      isWalkable: false,
      registerArenaBox: true,
      district: 'canal',
      castShadow: false,
      receiveShadow: false,
    });
    addMesh(envGroup, ctx.getBoxGeo(0.4, 0.18, 0.4), mats.istrian, bx, 0.09, bz);
    addMesh(envGroup, bollardBodyGeo, mats.iron, bx, 0.46, bz, { castShadow: true });
    addMesh(envGroup, bollardCapGeo, mats.brass, bx, 0.78, bz);
  };

  const addBankBalustradeAccent = (id: string, bx: number, bz: number): void => {
    const len = 2.6;
    ctx.addBoxCollider(id, bx, 0, bz, 0.4, 0.94, len + 0.16, mats.proxy, {
      isBankWall: false,
      isLowProp: false,
      isWalkable: false,
      registerArenaBox: true,
      district: 'canal',
      castShadow: false,
      receiveShadow: false,
    });
    addMesh(envGroup, ctx.getBoxGeo(0.38, 0.16, len), mats.istrian, bx, 0.08, bz);
    addMesh(envGroup, ctx.getBoxGeo(0.42, 0.14, len + 0.1), mats.istrian, bx, 0.79, bz);
    for (const zOff of [-len * 0.5 + 0.12, len * 0.5 - 0.12]) {
      addMesh(envGroup, ctx.getBoxGeo(0.44, 0.94, 0.44), mats.istrian, bx, 0.47, bz + zOff, { castShadow: true });
    }
    if (!ctx.isLowPowerGpu) {
      for (const zOff of [-0.65, 0, 0.65]) {
        addMesh(envGroup, ctx.getBoxGeo(0.14, 0.56, 0.14), mats.istrian, bx, 0.44, bz + zOff);
      }
    }
  };

  const bollardRows = new Set([6, 8, 14, 19, 26, 28, 32]);
  const balustradeRows = new Set([2, 7, 27, 33]);

  for (let gz = 0; gz < canalColumnBounds.length; gz++) {
    const [minGx, maxGx] = canalColumnBounds[gz];
    const rowZ = origin + (gz + 0.5) * ts;
    const westEdgeX = origin + minGx * ts;
    const eastEdgeX = origin + (maxGx + 1) * ts;

    if (!skipStepRow(gz)) {
      // Crisp raised Istrian stone quay coping along West & East bank edges
      addMesh(envGroup, ctx.getBoxGeo(0.42, 0.14, ts + 0.06), mats.istrian, westEdgeX - 0.21, 0.05, rowZ);
      addMesh(envGroup, ctx.getBoxGeo(0.42, 0.14, ts + 0.06), mats.istrian, eastEdgeX + 0.21, 0.05, rowZ);
    }

    // Transverse Istrian coping on jogged canal bank corners
    if (gz > 0) {
      const [prevMinGx, prevMaxGx] = canalColumnBounds[gz - 1];
      const seamZ = origin + gz * ts;
      if (prevMinGx !== minGx) {
        const x0 = origin + Math.min(prevMinGx, minGx) * ts;
        const x1 = origin + Math.max(prevMinGx, minGx) * ts;
        addMesh(envGroup, ctx.getBoxGeo(x1 - x0 + 0.42, 0.14, 0.42), mats.istrian, (x0 + x1) * 0.5, 0.05, seamZ);
      }
      if (prevMaxGx !== maxGx) {
        const x0 = origin + (Math.min(prevMaxGx, maxGx) + 1) * ts;
        const x1 = origin + (Math.max(prevMaxGx, maxGx) + 1) * ts;
        addMesh(envGroup, ctx.getBoxGeo(x1 - x0 + 0.42, 0.14, 0.42), mats.istrian, (x0 + x1) * 0.5, 0.05, seamZ);
      }
    }

    if (bollardRows.has(gz)) {
      addMooringBollard(`canal_bollard_w_${gz}`, westEdgeX - 0.26, rowZ);
      addMooringBollard(`canal_bollard_e_${gz}`, eastEdgeX + 0.26, rowZ);
    } else if (balustradeRows.has(gz)) {
      addBankBalustradeAccent(`canal_balustrade_w_${gz}`, westEdgeX - 0.22, rowZ);
      addBankBalustradeAccent(`canal_balustrade_e_${gz}`, eastEdgeX + 0.22, rowZ);
    }
  }

  // 2. Piazza & Canal Wrought-Iron Venetian Streetlamps (flush outside walkable routes)
  const lampSpots: Array<[number, number, number]> = [
    [origin + 22.15 * ts, 0, origin + 10.2 * ts],
    [origin + 32.85 * ts, 0, origin + 10.2 * ts],
    [origin + 22.15 * ts, 0, origin + 25.8 * ts],
    [origin + 32.85 * ts, 0, origin + 25.8 * ts],
    [origin + 14.8 * ts, 0, origin + 2.6 * ts],
    [origin + 24.2 * ts, 0, origin + 2.6 * ts],
    [origin + 15.8 * ts, 0, origin + 32.4 * ts],
    [origin + 25.2 * ts, 0, origin + 32.4 * ts],
  ];
  for (let i = 0; i < lampSpots.length; i++) {
    const [lx, ly, lz] = lampSpots[i];
    buildVenetianStreetlamp(ctx, envGroup, lx, ly, lz, `venice_lamp_${i}`);
  }

  // 3. Overhead Venetian Festival Pennant Bunting anchored cleanly between real building facades (strictly y >= 8.2m)
  if (!ctx.isLowPowerGpu) {
    buildFestivalBunting(ctx, envGroup, origin + 6.8 * ts, 8.6, origin + 12.2 * ts, origin + 8.2 * ts, 8.4, origin + 15.5 * ts);
    buildFestivalBunting(ctx, envGroup, origin + 6.8 * ts, 8.6, origin + 19.2 * ts, origin + 8.2 * ts, 8.4, origin + 22.5 * ts);
    buildFestivalBunting(ctx, envGroup, origin + 16.0 * ts, 8.4, origin + 2.2 * ts, origin + 23.0 * ts, 8.4, origin + 2.2 * ts);
    buildFestivalBunting(ctx, envGroup, origin + 16.0 * ts, 8.4, origin + 33.4 * ts, origin + 24.0 * ts, 8.4, origin + 33.4 * ts);
  }

  // 4. 360-degree Venetian Lagoon Water Aprons (4 seamless outer quads surrounding [-half..+half] with zero canal overlap)
  const outerExtent = 520;
  const apronThick = outerExtent - half;
  const fullSpan = outerExtent * 2;
  const mapSpan = half * 2;

  const makeLagoonQuad = (w: number, d: number, x: number, z: number): void => {
    const geo = getCachedGeo(ctx, `lagoon_quad_${w}_${d}`, () => {
      const g = new THREE.PlaneGeometry(w, d, 1, 1);
      g.rotateX(-Math.PI * 0.5);
      return g;
    });
    addMesh(envGroup, geo, mats.lagoonWaterMat, x, -0.32, z, { receiveShadow: false });
  };
  makeLagoonQuad(fullSpan, apronThick, 0, -(half + apronThick * 0.5)); // North
  makeLagoonQuad(fullSpan, apronThick, 0, half + apronThick * 0.5); // South
  makeLagoonQuad(apronThick, mapSpan, -(half + apronThick * 0.5), 0); // West
  makeLagoonQuad(apronThick, mapSpan, half + apronThick * 0.5, 0); // East

  // 5. North & South Grand Canal Continuation Corridors + Diegetic Stone & Wrought-Iron Water-Gates
  const [nMin, nMax] = canalColumnBounds[0];
  const [sMin, sMax] = canalColumnBounds[canalColumnBounds.length - 1];
  const nCanalCx = origin + ((nMin + nMax + 1) * 0.5) * ts;
  const sCanalCx = origin + ((sMin + sMax + 1) * 0.5) * ts;

  const addWaterGate = (tag: string, cx: number, z: number, span: number, inwardSign: number): void => {
    for (const sideSign of [-1, 1]) {
      const px = cx + sideSign * (span * 0.5);
      ctx.addBoxCollider(
        `canal_gate_${tag}_pillar_${sideSign > 0 ? 'e' : 'w'}`,
        px,
        -0.62,
        z,
        1.1,
        5.02,
        1.1,
        mats.istrian,
        {
          isBankWall: true,
          isLowProp: false,
          isWalkable: false,
          registerArenaBox: true,
          district: 'canal',
          castShadow: true,
          receiveShadow: true,
        }
      );
      addMesh(envGroup, ctx.getBoxGeo(1.3, 0.28, 1.3), mats.istrian, px, 4.3, z);
      addMesh(envGroup, ctx.getBoxGeo(0.28, 0.45, 0.28), mats.brass, px, 4.65, z);

      // Flanking candy-striped paline mooring pile inside the canal gate
      buildCandyPalina(
        ctx,
        envGroup,
        px - sideSign * 1.35,
        z + inwardSign * 0.9,
        sideSign < 0,
        `canal_gate_${tag}_palina_${sideSign > 0 ? 'e' : 'w'}`
      );
    }

    // Continuous Istrian stone quay bulkhead + coping + wrought-iron lock-gate grille across the playable canal end
    const innerSpan = Math.max(4, span - 0.6);
    ctx.addBoxCollider(`canal_gate_${tag}_bulkhead`, cx, -0.62, z, innerSpan, 2.15, 0.6, mats.proxy, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: false,
      registerArenaBox: true,
      district: 'canal',
      castShadow: false,
      receiveShadow: false,
    });
    addMesh(envGroup, ctx.getBoxGeo(innerSpan, 1.0, 0.56), mats.istrian, cx, -0.12, z, { castShadow: true });
    addMesh(envGroup, ctx.getBoxGeo(innerSpan, 0.14, 0.68), mats.istrian, cx, 0.42, z);

    // Intermediate stone balustrade piers along the water-gate bulkhead
    for (let p = 1; p <= 3; p++) {
      const px = cx - innerSpan * 0.5 + (p / 4) * innerSpan;
      addMesh(envGroup, ctx.getBoxGeo(0.68, 1.85, 0.68), mats.istrian, px, 0.45, z, { castShadow: true });
      addMesh(envGroup, ctx.getBoxGeo(0.78, 0.14, 0.78), mats.istrian, px, 1.42, z);
      addMesh(envGroup, ctx.getBoxGeo(0.24, 0.24, 0.24), mats.brass, px, 1.6, z);
    }

    // Wrought-iron canal barrier rails & vertical pickets (y = 0.45..1.45m)
    addMesh(envGroup, ctx.getBoxGeo(innerSpan, 0.1, 0.12), mats.iron, cx, 1.42, z);
    addMesh(envGroup, ctx.getBoxGeo(innerSpan, 0.08, 0.1), mats.iron, cx, 0.92, z);
    const picketCount = Math.max(8, Math.floor(innerSpan / 0.85));
    for (let k = 1; k < picketCount; k++) {
      const kx = cx - innerSpan * 0.5 + (k / picketCount) * innerSpan;
      addMesh(envGroup, ctx.getBoxGeo(0.06, 0.96, 0.06), mats.iron, kx, 0.95, z);
    }

    const gateArch = getArchRingGeo(ctx, span * 0.5, 2.2, 0.22, 0.24, 12);
    addMesh(envGroup, gateArch, mats.iron, cx, 3.8, z);
  };
  addWaterGate('north', nCanalCx, -half + 0.28, (nMax - nMin + 1) * ts, 1);
  addWaterGate('south', sCanalCx, half - 0.28, (sMax - sMin + 1) * ts, -1);

  const distantPlasterMats = [
    mats.plasterCream,
    mats.plasterOchre,
    mats.plasterRose,
    mats.plasterTerracotta,
    mats.plasterGold,
  ];

  const addDistantTownhouse = (opts: {
    x: number;
    z: number;
    baseY: number;
    w: number;
    d: number;
    h: number;
    plasterMat: THREE.Material;
    roofStyle: 'hip' | 'gable';
    seed: number;
  }): void => {
    const { x, z, baseY, w, d, h, plasterMat, roofStyle, seed } = opts;
    // Venetian stucco facade body
    addMesh(envGroup, ctx.getBoxGeo(w, h, d), plasterMat, x, baseY + h * 0.5, z, { receiveShadow: false });
    // Istrian stone eaves cornice & mid-level stringcourse band
    addMesh(envGroup, ctx.getBoxGeo(w + 0.36, 0.36, d + 0.36), mats.istrian, x, baseY + h - 0.14, z, {
      receiveShadow: false,
    });
    addMesh(envGroup, ctx.getBoxGeo(w + 0.22, 0.22, d + 0.22), mats.istrian, x, baseY + h * 0.54, z, {
      receiveShadow: false,
    });

    // Clean recessed dark window-band strips across upper stories (2 meshes per distant townhouse)
    if (!ctx.isLowPowerGpu) {
      for (const wy of [baseY + h * 0.36, baseY + h * 0.74]) {
        addMesh(envGroup, ctx.getBoxGeo(w * 0.72, 1.35, d + 0.08), mats.windowGlass, x, wy, z, { receiveShadow: false });
        addMesh(envGroup, ctx.getBoxGeo(w + 0.08, 1.35, d * 0.72), mats.windowGlass, x, wy, z, { receiveShadow: false });
      }
    }

    // Pitched hip or gable terracotta roof
    const roofH = 2.0 + (seed % 3) * 0.55;
    if (roofStyle === 'hip') {
      const hipGeo = getHippedRoofGeo(ctx, w, d, roofH, 0.34);
      addMesh(envGroup, hipGeo, mats.roofTile, x, baseY + h, z, { receiveShadow: false });
    } else {
      const axis: 'x' | 'z' = w >= d ? 'x' : 'z';
      const gableRoofGeo = getGabledRoofSlopesGeo(ctx, w, d, roofH, 0.34, axis);
      const gableEndsGeo = getGableEndWallsGeo(ctx, w, d, roofH, axis);
      addMesh(envGroup, gableRoofGeo, mats.roofTile, x, baseY + h, z, { receiveShadow: false });
      addMesh(envGroup, gableEndsGeo, plasterMat, x, baseY + h, z, { receiveShadow: false });
    }
  };

  const addTownhouseCluster = (
    cx: number,
    cz: number,
    iw: number,
    id: number,
    baseH: number,
    count: number,
    seedBase: number
  ): void => {
    // Stone waterfront quay plinth
    addMesh(envGroup, ctx.getBoxGeo(iw + 6, 1.4, id + 6), mats.istrian, cx, 0.2, cz, { receiveShadow: false });

    const alongX = iw >= id;
    const majorSpan = alongX ? iw : id;
    const minorSpan = alongX ? id : iw;
    const slotSpan = majorSpan / count;

    for (let t = 0; t < count; t++) {
      const seed = seedBase + t * 31;
      const twMajor = slotSpan * 0.92;
      const twMinor = minorSpan * (0.76 + (((seed >> 1) % 4) * 0.06));
      const minorJitter = (t % 2 === 0 ? 1 : -1) * (minorSpan - twMinor) * 0.35;
      const majorCenter = (alongX ? cx : cz) - majorSpan * 0.5 + (t + 0.5) * slotSpan;
      const minorCenter = (alongX ? cz : cx) + minorJitter;

      const tx = alongX ? majorCenter : minorCenter;
      const tz = alongX ? minorCenter : majorCenter;
      const tw = alongX ? twMajor : twMinor;
      const td = alongX ? twMinor : twMajor;
      const th = baseH * (0.74 + ((seed % 5) * 0.095));
      const plasterMat = distantPlasterMats[(seedBase + t * 2) % distantPlasterMats.length];
      const roofStyle = (seedBase + t) % 2 === 0 ? 'hip' : 'gable';

      addDistantTownhouse({
        x: tx,
        z: tz,
        baseY: 0.9,
        w: tw,
        d: td,
        h: th,
        plasterMat,
        roofStyle,
        seed,
      });
    }
  };

  // Distant canal corridor townhouse clusters continuing North & South
  for (let k = 0; k < 4; k++) {
    const nZ = -half - 17 - k * 19;
    const sZ = half + 17 + k * 19;
    const h = 11.5 + (k % 3) * 2.8;

    addTownhouseCluster(nCanalCx - 24, nZ, 13.5, 16, h, 2, 10 + k * 7);
    addTownhouseCluster(nCanalCx + 24, nZ, 13.5, 16, h + 1.2, 2, 23 + k * 7);
    addTownhouseCluster(sCanalCx - 24, sZ, 13.5, 16, h + 0.8, 2, 37 + k * 7);
    addTownhouseCluster(sCanalCx + 24, sZ, 13.5, 16, h, 2, 51 + k * 7);
  }

  // 6. Iconic Venetian Skyline Landmarks (San Marco Campanile & Santa Maria della Salute)
  buildDistantSanMarcoCampanile(ctx, envGroup, 148, -0.35, -18);
  buildDistantSaluteBasilica(ctx, envGroup, 26, -0.35, 152);

  // Layered distant Venetian townhouse island clusters framing all 4 lagoon horizons (115m–195m away)
  const islandSpecs: Array<[number, number, number, number, number]> = [
    [-142, -110, 26, 16, 18],
    [-162, 12, 32, 22, 16],
    [-145, 118, 28, 18, 20],
    [138, -125, 30, 18, 22],
    [158, 72, 34, 22, 19],
    [-82, -162, 28, 18, 16],
    [76, -158, 30, 20, 18],
    [-92, 156, 32, 18, 22],
    [98, 162, 28, 20, 18],
  ];
  for (let i = 0; i < islandSpecs.length; i++) {
    const [ix, iz, iw, id, ih] = islandSpecs[i];
    const count = iw >= 30 || id >= 30 ? 4 : 3;
    addTownhouseCluster(ix, iz, iw, id, ih, count, 100 + i * 19);
  }
}

// ============================================================================
// LEGACY COMPATIBLE EXPORTS (kept for clean compilation before Phase 3)
// ============================================================================
export function buildPalazzoWall(
  ctx: VenicePrefabContext,
  gx: number,
  gz: number,
  height: number = 4.4,
  district: DistrictId = 'plaza'
): void {
  const tones: VenicePlasterTone[] = ['gold', 'terracotta', 'ochre', 'cream', 'rose'];
  const hash = Math.abs((gx * 73856093) ^ (gz * 19349663));
  buildVenicePalazzo(ctx, {
    id: `legacy_palazzo_${gx}_${gz}`,
    gx0: gx,
    gz0: gz,
    gw: 1,
    gd: 1,
    baseY: 0,
    height,
    tone: tones[hash % tones.length],
    roofStyle: 'hip',
    district,
  });
}

export function buildRicochetPillar(
  ctx: VenicePrefabContext,
  gx: number,
  gz: number,
  height: number = 4.4,
  district: DistrictId = 'plaza'
): void {
  const { mats } = getCache(ctx);
  const cx = ctx.tileCenterX(gx);
  const cz = ctx.tileCenterZ(gz);

  ctx.addBoxCollider(`ricochet_pillar_${gx}_${gz}`, cx, 0, cz, 2.4, height, 2.4, mats.istrian, {
    isBankWall: true,
    isLowProp: false,
    isWalkable: true,
    registerArenaBox: true,
    district,
  });

  addMesh(ctx.rootGroup, ctx.getBoxGeo(2.7, 0.55, 2.7), mats.plasterCream, cx, 0.275, cz);
  addMesh(ctx.rootGroup, ctx.getBoxGeo(2.75, 0.35, 2.75), mats.plasterCream, cx, height + 0.175, cz, {
    castShadow: true,
  });
}

export function buildStairFlight(
  ctx: VenicePrefabContext,
  gx: number,
  gz: number,
  dir: 'N' | 'S' | 'E' | 'W',
  riseHeight: number = 2.8
): void {
  buildVeniceStaircase(ctx, {
    id: `legacy_stair_${gx}_${gz}`,
    gx0: gx,
    gz0: gz,
    gw: 1,
    gd: 1,
    dir,
    startY: 0,
    endY: riseHeight,
    balustrade: false,
    district: 'rooftops',
  });
}

export function buildMarketAwning(
  ctx: VenicePrefabContext,
  gx: number,
  gz: number,
  yaw: number = 0
): void {
  buildVeniceMarketStall(ctx, {
    id: `awning_${gx}_${gz}`,
    gx,
    gz,
    y: 0,
    yaw,
    color: (gx + gz) % 2 === 0 ? 'red' : 'olive',
    width: 3.4,
    depth: 3.4,
    isBouncePad: true,
  });
}

export function buildCanalQuay(
  ctx: VenicePrefabContext,
  gx: number,
  gz: number
): void {
  const { mats } = getCache(ctx);
  const ts = ctx.tileSize;
  const cx = ctx.tileCenterX(gx);
  const cz = ctx.tileCenterZ(gz);

  ctx.addBoxCollider(`quay_step_${gx}_${gz}`, cx, -0.38, cz, ts, 0.28, ts, mats.istrian, {
    isBankWall: false,
    isLowProp: true,
    isWalkable: true,
    registerArenaBox: true,
    district: 'canal',
    castShadow: false,
  });

  const bollardGeo = getCachedGeo(ctx, 'legacy_bollard', () => new THREE.CylinderGeometry(0.14, 0.18, 0.65, 8));
  addMesh(ctx.rootGroup, bollardGeo, mats.iron, cx - ts * 0.35, 0.22, cz - ts * 0.35, { castShadow: true });
}

export function buildArchedBridge(
  ctx: VenicePrefabContext,
  startGx: number,
  startGz: number,
  endGx: number,
  endGz: number
): void {
  const gx0 = Math.min(startGx, endGx);
  const gz0 = Math.min(startGz, endGz);
  const gw = Math.abs(endGx - startGx) + 1;
  const gd = Math.abs(endGz - startGz) + 1;
  buildVeniceBridge(ctx, {
    id: `legacy_bridge_${gx0}_${gz0}`,
    gx0,
    gz0,
    gw,
    gd,
    peakY: 3.2,
    westY: 0,
    eastY: 0,
    style: 'ponte',
  });
}
