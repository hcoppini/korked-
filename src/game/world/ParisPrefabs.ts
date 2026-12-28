import * as THREE from 'three';
import type { DistrictId } from '../types/WorldTypes.js';
import {
  PARIS_ARCHITECTURE,
  type ParisArchitecturalLayout,
  type ParisBistroClusterSpec,
  type ParisBounceAwningSpec,
  type ParisBuildingSpec,
  type ParisCrepeCartSpec,
  type ParisFacadeTone,
  type ParisLadderSpec,
  type ParisLadderWallSpec,
  type ParisTerraceSpec,
} from './ParisMapBlueprint.js';

export interface ParisPrefabContext {
  rootGroup: THREE.Group;
  tileSize: number;
  halfSize: number;
  gridOrigin: number;
  isLowPowerGpu?: boolean;
  getBoxGeo: (w: number, h: number, d: number) => THREE.BoxGeometry;
  trackGeo: <T extends THREE.BufferGeometry>(geo: T) => T;
  trackMat: <T extends THREE.Material>(mat: T) => T;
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
  registerUpdraftRibbon?: (mesh: THREE.Mesh, baseX: number, baseY: number, baseZ: number) => void;
  materials: {
    proxy: THREE.Material;
    limestoneTrim: THREE.Material;
    plazaFloor: THREE.Material;
    cobbleFloor: THREE.Material;
    iron: THREE.Material;
    brass: THREE.Material;
    gold: THREE.Material;
    woodDark: THREE.Material;
    woodCrate: THREE.Material;
    windowGlass: THREE.Material;
    foliage: THREE.Material;
    blossom: THREE.Material;
    windRibbon: THREE.Material;
  };
}

interface ResolvedParisMaterials {
  proxy: THREE.Material;
  limestoneTrim: THREE.Material;
  stonePlinth: THREE.Material;
  terraceDeck: THREE.Material;
  iron: THREE.Material;
  guimardGreen: THREE.Material;
  morrisGreen: THREE.Material;
  brass: THREE.Material;
  gold: THREE.Material;
  woodDark: THREE.Material;
  woodWarm: THREE.Material;
  windowGlass: THREE.Material;
  shopGlassGlow: THREE.Material;
  lampGlow: THREE.Material;
  rubyLampGlow: THREE.Material;
  metroTurquoiseGlow: THREE.Material;
  metroSignMat: THREE.Material;
  morrisPosterMat: THREE.Material;
  foliage: THREE.Material;
  geraniumRed: THREE.Material;
  terracottaPot: THREE.Material;
  zincSlate: THREE.Material;
  zincRidge: THREE.Material;
  shutterCream: THREE.Material;
  shutterSage: THREE.Material;
  shutterBlue: THREE.Material;
  shopBurgundy: THREE.Material;
  shopForest: THREE.Material;
  shopNavy: THREE.Material;
  shopOchre: THREE.Material;
  stripedBurgundy: THREE.Material;
  stripedForest: THREE.Material;
  stripedNavy: THREE.Material;
  umbrellaCream: THREE.Material;
  marbleTable: THREE.Material;
  crepeGold: THREE.Material;
  facadeCream: THREE.Material;
  facadeOchre: THREE.Material;
  facadeRose: THREE.Material;
  facadeSage: THREE.Material;
  facadeTerracotta: THREE.Material;
  facadeSlateBlue: THREE.Material;
}

interface ParisPrefabCache {
  mats: ResolvedParisMaterials;
  geos: Map<string, THREE.BufferGeometry>;
}

const PARIS_CACHE = new WeakMap<THREE.Material, ParisPrefabCache>();

function makeStdMat(
  ctx: ParisPrefabContext,
  params: THREE.MeshStandardMaterialParameters
): THREE.Material {
  if (ctx.isLowPowerGpu) {
    return ctx.trackMat(
      new THREE.MeshLambertMaterial({
        color: params.color ?? 0xffffff,
        map: params.map,
        emissive: params.emissive,
        emissiveIntensity: params.emissiveIntensity,
        transparent: params.transparent,
        opacity: params.opacity,
        side: params.side,
        depthWrite: params.depthWrite,
      })
    );
  }
  return ctx.trackMat(new THREE.MeshStandardMaterial(params));
}

function createStripedFabricMat(
  ctx: ParisPrefabContext,
  stripeHex: string,
  fallbackHex: number
): THREE.Material {
  if (typeof document === 'undefined') {
    return makeStdMat(ctx, { color: fallbackHex, roughness: 0.84, side: THREE.DoubleSide });
  }
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const c = canvas.getContext('2d');
  if (!c) {
    return makeStdMat(ctx, { color: fallbackHex, roughness: 0.84, side: THREE.DoubleSide });
  }
  const sw = 32;
  for (let i = 0; i < 4; i++) {
    c.fillStyle = i % 2 === 0 ? stripeHex : '#fbf4e4';
    c.fillRect(i * sw, 0, sw, 128);
    c.fillStyle = 'rgba(25, 18, 12, 0.08)';
    c.fillRect(i * sw, 0, 2, 128);
  }
  // Subtle gold trim hem along bottom edge
  c.fillStyle = '#e5b84b';
  c.fillRect(0, 118, 128, 10);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return makeStdMat(ctx, {
    color: 0xffffff,
    map: tex,
    roughness: 0.82,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
}

function createCleanZincSlateMat(ctx: ParisPrefabContext): THREE.Material {
  if (typeof document === 'undefined') {
    return makeStdMat(ctx, { color: 0x7d95ad, roughness: 0.58, metalness: 0.16 });
  }
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const c = canvas.getContext('2d');
  if (!c) {
    return makeStdMat(ctx, { color: 0x7d95ad, roughness: 0.58, metalness: 0.16 });
  }
  const grad = c.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#96aec4');
  grad.addColorStop(0.5, '#839bb3');
  grad.addColorStop(1, '#7189a1');
  c.fillStyle = grad;
  c.fillRect(0, 0, 256, 256);

  // Subtle horizontal slate courses
  for (let y = 0; y < 256; y += 32) {
    c.fillStyle = 'rgba(42, 58, 74, 0.18)';
    c.fillRect(0, y + 30, 256, 2);
    c.fillStyle = 'rgba(240, 248, 255, 0.16)';
    c.fillRect(0, y, 256, 2);
  }
  // Standing-seam Parisian zinc ribs
  for (let x = 0; x < 256; x += 42) {
    c.fillStyle = '#5c738a';
    c.fillRect(x, 0, 3, 256);
    c.fillStyle = '#b7cade';
    c.fillRect(x + 3, 0, 3, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return makeStdMat(ctx, {
    color: 0xffffff,
    map: tex,
    roughness: 0.58,
    metalness: 0.16,
  });
}

function createMetroMedallionMat(ctx: ParisPrefabContext): THREE.Material {
  if (typeof document === 'undefined') {
    return ctx.trackMat(new THREE.MeshBasicMaterial({ color: 0xffdf7a }));
  }
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const c = canvas.getContext('2d');
  if (!c) {
    return ctx.trackMat(new THREE.MeshBasicMaterial({ color: 0xffdf7a }));
  }
  c.fillStyle = '#1b4736';
  c.fillRect(0, 0, 256, 128);
  c.strokeStyle = '#ffd56b';
  c.lineWidth = 10;
  c.strokeRect(8, 8, 240, 112);
  c.fillStyle = '#fff3c4';
  c.font = 'bold 54px "Georgia", serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('MÉTRO', 128, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return ctx.trackMat(new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
}

function createRadialParisPlazaMat(ctx: ParisPrefabContext): THREE.Material {
  if (typeof document === 'undefined') {
    return makeStdMat(ctx, { color: 0xdfd3be, roughness: 0.8 });
  }
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const c = canvas.getContext('2d');
  if (!c) {
    return makeStdMat(ctx, { color: 0xdfd3be, roughness: 0.8 });
  }
  const mid = size * 0.5;
  c.fillStyle = '#c8beb0';
  c.fillRect(0, 0, size, size);

  // Concentric Parisian cobblestone & dressed Lutetian sandstone rings
  const bandTones = ['#d9ccb8', '#bfb5a6', '#e3d7c3', '#c6bcb0', '#ded2be', '#b8afa2'];
  const ringCount = 26;
  const maxR = size * 0.49;
  for (let rIdx = ringCount; rIdx >= 1; rIdx--) {
    const rOut = (rIdx / ringCount) * maxR;
    const rIn = ((rIdx - 1) / ringCount) * maxR;
    c.beginPath();
    c.arc(mid, mid, rOut, 0, Math.PI * 2);
    c.fillStyle = bandTones[rIdx % bandTones.length];
    c.fill();

    // Radial cobble joint lines around each concentric course
    const circumference = 2 * Math.PI * rOut;
    const stones = Math.max(16, Math.round(circumference / 22));
    c.strokeStyle = 'rgba(72, 64, 56, 0.34)';
    c.lineWidth = 1.6;
    for (let s = 0; s < stones; s++) {
      const a = (s / stones) * Math.PI * 2 + (rIdx % 2) * (Math.PI / stones);
      c.beginPath();
      c.moveTo(mid + Math.cos(a) * rIn, mid + Math.sin(a) * rIn);
      c.lineTo(mid + Math.cos(a) * rOut, mid + Math.sin(a) * rOut);
      c.stroke();
    }

    c.beginPath();
    c.arc(mid, mid, rOut, 0, Math.PI * 2);
    c.strokeStyle = 'rgba(68, 60, 52, 0.4)';
    c.lineWidth = 1.8;
    c.stroke();
  }

  // 3 Major Dressed Lutetian Cream Limestone Compass Rings + 8 Radial Spokes
  for (const frac of [0.32, 0.64, 0.96]) {
    c.beginPath();
    c.arc(mid, mid, maxR * frac, 0, Math.PI * 2);
    c.strokeStyle = '#efe5d2';
    c.lineWidth = 14;
    c.stroke();
    c.strokeStyle = '#7b7166';
    c.lineWidth = 2;
    c.stroke();
  }

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    c.beginPath();
    c.moveTo(mid + Math.cos(a) * (maxR * 0.22), mid + Math.sin(a) * (maxR * 0.22));
    c.lineTo(mid + Math.cos(a) * (maxR * 0.96), mid + Math.sin(a) * (maxR * 0.96));
    c.strokeStyle = '#ece1cd';
    c.lineWidth = 12;
    c.stroke();
  }

  // Outer charcoal-granite Parisian curb border
  c.beginPath();
  c.arc(mid, mid, maxR * 0.985, 0, Math.PI * 2);
  c.strokeStyle = '#6f6a63';
  c.lineWidth = 14;
  c.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return makeStdMat(ctx, {
    color: 0xffffff,
    map: tex,
    roughness: 0.82,
    metalness: 0.02,
  });
}

function createMorrisPosterMat(ctx: ParisPrefabContext): THREE.Material {
  if (typeof document === 'undefined') {
    return makeStdMat(ctx, { color: 0xf4d58d, roughness: 0.72 });
  }
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const c = canvas.getContext('2d');
  if (!c) {
    return makeStdMat(ctx, { color: 0xf4d58d, roughness: 0.72 });
  }
  // 3 colorful Belle Époque Parisian theater & cabaret posters around the column drum
  const panels: ReadonlyArray<{ bg: string; accent: string; title: string; sub: string }> = [
    { bg: '#f6e4bc', accent: '#a3242f', title: 'MONTMARTRE', sub: 'CABARET' },
    { bg: '#e8d5b0', accent: '#1e466e', title: 'CORKED', sub: 'PARIS 1900' },
  ];
  for (let i = 0; i < 2; i++) {
    const p = panels[i];
    const x0 = i * 128;
    c.fillStyle = '#1d4736';
    c.fillRect(x0, 0, 128, 256);
    c.fillStyle = p.bg;
    c.fillRect(x0 + 8, 12, 112, 232);
    c.fillStyle = p.accent;
    c.fillRect(x0 + 14, 20, 100, 44);
    c.beginPath();
    c.arc(x0 + 64, 138, 34, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#fbf4e4';
    c.font = 'bold 14px Georgia, serif';
    c.textAlign = 'center';
    c.fillText(p.title, x0 + 64, 47);
    c.fillStyle = '#241c18';
    c.font = 'bold 13px Georgia, serif';
    c.fillText(p.sub, x0 + 64, 214);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(2, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return makeStdMat(ctx, { color: 0xffffff, map: tex, roughness: 0.68 });
}

function getCache(ctx: ParisPrefabContext): ParisPrefabCache {
  const existing = PARIS_CACHE.get(ctx.materials.limestoneTrim);
  if (existing) return existing;

  const m = ctx.materials;
  const mats: ResolvedParisMaterials = {
    proxy: m.proxy,
    limestoneTrim: makeStdMat(ctx, { color: 0xf3ead8, roughness: 0.74, metalness: 0.02 }),
    stonePlinth: makeStdMat(ctx, { color: 0xe3d6bf, roughness: 0.8, metalness: 0.02 }),
    terraceDeck: makeStdMat(ctx, { color: 0xdccdb4, roughness: 0.82, metalness: 0.02 }),
    iron: m.iron,
    guimardGreen: makeStdMat(ctx, { color: 0x265e48, roughness: 0.44, metalness: 0.42 }),
    morrisGreen: makeStdMat(ctx, { color: 0x1d4a38, roughness: 0.48, metalness: 0.34 }),
    brass: m.brass,
    gold: m.gold,
    woodDark: m.woodDark,
    woodWarm: m.woodCrate,
    windowGlass: makeStdMat(ctx, { color: 0x5c7c9c, roughness: 0.22, metalness: 0.35 }),
    shopGlassGlow: makeStdMat(ctx, {
      color: 0xffe6ad,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.55,
      roughness: 0.24,
    }),
    lampGlow: ctx.trackMat(new THREE.MeshBasicMaterial({ color: 0xffecb8 })),
    rubyLampGlow: ctx.trackMat(new THREE.MeshBasicMaterial({ color: 0xff9e5e })),
    metroTurquoiseGlow: ctx.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x5eead4,
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
      })
    ),
    metroSignMat: createMetroMedallionMat(ctx),
    morrisPosterMat: createMorrisPosterMat(ctx),
    foliage: m.foliage,
    geraniumRed: makeStdMat(ctx, { color: 0xd9383a, roughness: 0.72 }),
    terracottaPot: makeStdMat(ctx, { color: 0xb86448, roughness: 0.82 }),
    zincSlate: createCleanZincSlateMat(ctx),
    zincRidge: makeStdMat(ctx, { color: 0xaec2d6, roughness: 0.42, metalness: 0.36 }),
    shutterCream: makeStdMat(ctx, { color: 0xf4eee1, roughness: 0.76 }),
    shutterSage: makeStdMat(ctx, { color: 0x6f8c78, roughness: 0.76 }),
    shutterBlue: makeStdMat(ctx, { color: 0x66829e, roughness: 0.76 }),
    shopBurgundy: makeStdMat(ctx, { color: 0x7c1d28, roughness: 0.62 }),
    shopForest: makeStdMat(ctx, { color: 0x1c4a35, roughness: 0.62 }),
    shopNavy: makeStdMat(ctx, { color: 0x1f385c, roughness: 0.62 }),
    shopOchre: makeStdMat(ctx, { color: 0xb87e2e, roughness: 0.65 }),
    stripedBurgundy: createStripedFabricMat(ctx, '#991b29', 0x991b29),
    stripedForest: createStripedFabricMat(ctx, '#1e563a', 0x1e563a),
    stripedNavy: createStripedFabricMat(ctx, '#1e3a6e', 0x1e3a6e),
    umbrellaCream: makeStdMat(ctx, { color: 0xfaf2e1, roughness: 0.8, side: THREE.DoubleSide }),
    marbleTable: makeStdMat(ctx, { color: 0xf8f4ec, roughness: 0.35, metalness: 0.05 }),
    crepeGold: makeStdMat(ctx, { color: 0xe6ad4c, roughness: 0.68 }),
    // 6 Cohesive Parisian & Montmartre Haussmann Building Facade Palettes (Lutetian limestone & muted washes)
    facadeCream: makeStdMat(ctx, { color: 0xf3ead8, roughness: 0.82, metalness: 0.02 }),
    facadeOchre: makeStdMat(ctx, { color: 0xe3c385, roughness: 0.84, metalness: 0.02 }),
    facadeRose: makeStdMat(ctx, { color: 0xdba79a, roughness: 0.85, metalness: 0.02 }),
    facadeSage: makeStdMat(ctx, { color: 0xb0c2ae, roughness: 0.85, metalness: 0.02 }),
    facadeTerracotta: makeStdMat(ctx, { color: 0xc9896f, roughness: 0.85, metalness: 0.02 }),
    facadeSlateBlue: makeStdMat(ctx, { color: 0xadc0d2, roughness: 0.84, metalness: 0.02 }),
  };

  const cache: ParisPrefabCache = { mats, geos: new Map() };
  PARIS_CACHE.set(ctx.materials.limestoneTrim, cache);
  return cache;
}

function getCachedGeo<T extends THREE.BufferGeometry>(
  ctx: ParisPrefabContext,
  key: string,
  factory: () => T
): T {
  const cache = getCache(ctx);
  const hit = cache.geos.get(key);
  if (hit) return hit as T;
  const created = ctx.trackGeo(factory());
  cache.geos.set(key, created);
  return created;
}

function resolveFacadeMat(mats: ResolvedParisMaterials, tone: ParisFacadeTone): THREE.Material {
  switch (tone) {
    case 'cream':
      return mats.facadeCream;
    case 'ochre':
      return mats.facadeOchre;
    case 'rose':
      return mats.facadeRose;
    case 'sage':
      return mats.facadeSage;
    case 'terracotta':
      return mats.facadeTerracotta;
    case 'slate_blue':
      return mats.facadeSlateBlue;
  }
}

function resolveShopMats(
  mats: ResolvedParisMaterials,
  color?: 'burgundy' | 'forest' | 'navy' | 'ochre'
): { wood: THREE.Material; awning: THREE.Material } {
  switch (color) {
    case 'forest':
      return { wood: mats.shopForest, awning: mats.stripedForest };
    case 'navy':
      return { wood: mats.shopNavy, awning: mats.stripedNavy };
    case 'ochre':
      return { wood: mats.shopOchre, awning: mats.stripedBurgundy };
    default:
      return { wood: mats.shopBurgundy, awning: mats.stripedBurgundy };
  }
}

function hashId(str: string): number {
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
  opts?: { rx?: number; ry?: number; rz?: number; castShadow?: boolean; receiveShadow?: boolean }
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

function finalizeGeo(positions: number[], uvs: number[]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Authentic Double-Slope Parisian Mansard Roof BufferGeometry (*Toit à la Mansart*):
 * - Steep 72-degree lower zinc-slate skirt (70% of roof height)
 * - Crisp brisis transition into gentle upper hipped zinc crown (30% of roof height)
 */
function getMansardRoofGeo(
  ctx: ParisPrefabContext,
  w: number,
  d: number,
  roofH: number,
  overhang: number = 0.22
): THREE.BufferGeometry {
  const key = `paris_mansard_${w.toFixed(2)}_${d.toFixed(2)}_${roofH.toFixed(2)}_${overhang.toFixed(2)}`;
  return getCachedGeo(ctx, key, () => {
    const hw0 = w * 0.5 + overhang;
    const hd0 = d * 0.5 + overhang;
    const inset1 = Math.min(1.05, Math.min(w, d) * 0.16);
    const hw1 = Math.max(0.6, hw0 - inset1);
    const hd1 = Math.max(0.6, hd0 - inset1);
    const yBreak = roofH * 0.72;

    const inset2 = Math.min(hw1 * 0.55, hd1 * 0.55);
    const hw2 = Math.max(0.25, hw1 - inset2);
    const hd2 = Math.max(0.25, hd1 - inset2);

    const positions: number[] = [];
    const uvs: number[] = [];
    const uvScale = 3.2;

    // Bottom eave ring
    const bNW: Vec3 = [-hw0, 0, -hd0];
    const bNE: Vec3 = [hw0, 0, -hd0];
    const bSE: Vec3 = [hw0, 0, hd0];
    const bSW: Vec3 = [-hw0, 0, hd0];

    // Brisis knuckle ring
    const mNW: Vec3 = [-hw1, yBreak, -hd1];
    const mNE: Vec3 = [hw1, yBreak, -hd1];
    const mSE: Vec3 = [hw1, yBreak, hd1];
    const mSW: Vec3 = [-hw1, yBreak, hd1];

    // Terrasson top crown ring
    const tNW: Vec3 = [-hw2, roofH, -hd2];
    const tNE: Vec3 = [hw2, roofH, -hd2];
    const tSE: Vec3 = [hw2, roofH, hd2];
    const tSW: Vec3 = [-hw2, roofH, hd2];

    const uX0 = (hw0 * 2) / uvScale;
    const uZ0 = (hd0 * 2) / uvScale;
    const vLow = yBreak / uvScale;
    const vHigh = (roofH - yBreak + inset2) / uvScale;

    // Lower steep mansard slopes (N, S, W, E)
    pushQuad(positions, uvs, bNE, bNW, mNW, mNE, [0, 0], [uX0, 0], [uX0, vLow], [0, vLow]);
    pushQuad(positions, uvs, bSW, bSE, mSE, mSW, [0, 0], [uX0, 0], [uX0, vLow], [0, vLow]);
    pushQuad(positions, uvs, bNW, bSW, mSW, mNW, [0, 0], [uZ0, 0], [uZ0, vLow], [0, vLow]);
    pushQuad(positions, uvs, bSE, bNE, mNE, mSE, [0, 0], [uZ0, 0], [uZ0, vLow], [0, vLow]);

    // Upper gentle terrasson slopes (N, S, W, E) + flat zinc cap
    pushQuad(positions, uvs, mNE, mNW, tNW, tNE, [0, 0], [uX0, 0], [uX0, vHigh], [0, vHigh]);
    pushQuad(positions, uvs, mSW, mSE, tSE, tSW, [0, 0], [uX0, 0], [uX0, vHigh], [0, vHigh]);
    pushQuad(positions, uvs, mNW, mSW, tSW, tNW, [0, 0], [uZ0, 0], [uZ0, vHigh], [0, vHigh]);
    pushQuad(positions, uvs, mSE, mNE, tNE, tSE, [0, 0], [uZ0, 0], [uZ0, vHigh], [0, vHigh]);
    pushQuad(positions, uvs, tNW, tNE, tSE, tSW, [0, 0], [1, 0], [1, 1], [0, 1]);

    // Underside soffit
    pushQuad(positions, uvs, bNW, bNE, bSE, bSW, [0, 0], [1, 0], [1, 1], [0, 1]);

    return finalizeGeo(positions, uvs);
  });
}

function getArchRingGeo(
  ctx: ParisPrefabContext,
  halfSpan: number,
  archHeight: number,
  ringThick: number,
  depth: number,
  segments: number = 10
): THREE.BufferGeometry {
  const key = `paris_arch_${halfSpan.toFixed(2)}_${archHeight.toFixed(2)}_${ringThick.toFixed(2)}_${depth.toFixed(2)}_${segments}`;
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

      pushQuad(positions, uvs, [ix0, iy0, hz], [ix1, iy1, hz], [ox1, oy1, hz], [ox0, oy0, hz], [u0, 0], [u1, 0], [u1, 1], [u0, 1]);
      pushQuad(positions, uvs, [ox0, oy0, -hz], [ox1, oy1, -hz], [ix1, iy1, -hz], [ix0, iy0, -hz], [u0, 1], [u1, 1], [u1, 0], [u0, 0]);
      pushQuad(positions, uvs, [ix0, iy0, -hz], [ix1, iy1, -hz], [ix1, iy1, hz], [ix0, iy0, hz], [u0, 0], [u1, 0], [u1, 1], [u0, 1]);
      pushQuad(positions, uvs, [ox0, oy0, hz], [ox1, oy1, hz], [ox1, oy1, -hz], [ox0, oy0, -hz], [u0, 0], [u1, 0], [u1, 1], [u0, 1]);
    }
    return finalizeGeo(positions, uvs);
  });
}

/**
 * 3D Arched Parisian Zinc-Hooded Mansard Dormer Window (*Lucarne Parisienne*).
 */
function attachMansardDormer(
  ctx: ParisPrefabContext,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  rotY: number
): void {
  const { mats } = getCache(ctx);
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;

  addMesh(g, ctx.getBoxGeo(1.18, 1.32, 1.15), mats.limestoneTrim, 0, 0.66, 0);
  addMesh(g, ctx.getBoxGeo(0.76, 0.96, 0.08), mats.windowGlass, 0, 0.64, 0.57);
  // Cream French window muntins
  addMesh(g, ctx.getBoxGeo(0.06, 0.96, 0.1), mats.limestoneTrim, 0, 0.64, 0.58);
  addMesh(g, ctx.getBoxGeo(0.76, 0.06, 0.1), mats.limestoneTrim, 0, 0.68, 0.58);
  // Zinc arched dormer hood
  const hoodGeo = getCachedGeo(ctx, 'paris_dormer_hood', () => {
    const cyl = new THREE.CylinderGeometry(0.68, 0.68, 1.28, 10, 1, false, 0, Math.PI);
    cyl.rotateZ(Math.PI * 0.5);
    cyl.rotateY(Math.PI * 0.5);
    return cyl;
  });
  addMesh(g, hoodGeo, mats.zincRidge, 0, 1.28, 0.04);
  addMesh(g, ctx.getBoxGeo(1.34, 0.12, 0.28), mats.limestoneTrim, 0, 0.08, 0.56);

  parent.add(g);
}

/**
 * Iconic Parisian Brick Chimney Stack topped with 3 Terracotta Chimney Pots (*Mitrons de Cheminée*).
 */
function attachParisianChimneyCluster(
  ctx: ParisPrefabContext,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  rotY: number = 0
): void {
  const { mats } = getCache(ctx);
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;

  addMesh(g, ctx.getBoxGeo(1.55, 1.15, 0.62), mats.limestoneTrim, 0, 0.57, 0);
  addMesh(g, ctx.getBoxGeo(1.68, 0.14, 0.74), mats.stonePlinth, 0, 1.18, 0);

  const potGeo = getCachedGeo(
    ctx,
    'paris_chimney_pot',
    () => new THREE.CylinderGeometry(0.14, 0.19, 0.68, 7)
  );
  for (const px of [-0.46, 0, 0.46]) {
    addMesh(g, potGeo, mats.terracottaPot, px, 1.56, 0);
  }
  parent.add(g);
}

/**
 * Tall 3D Haussmann French Casement Window with Shutters, Scrolled Wrought-Iron Juliette Balcony
 * (or aligned continuous piano-nobile balcony integration), and Red Montmartre Geranium Flowerbox
 * (all strictly placed at y >= 3.8m so ground movement is snag-free).
 */
function attachParisianWindow(
  ctx: ParisPrefabContext,
  parent: THREE.Object3D,
  x: number,
  sillY: number,
  z: number,
  rotY: number,
  shutterMat: THREE.Material,
  balconyMode: 'none' | 'juliette' | 'continuous',
  hasGeraniums: boolean
): void {
  const { mats } = getCache(ctx);
  const g = new THREE.Group();
  g.position.set(x, sillY, z);
  g.rotation.y = rotY;

  // Carved Lutetian limestone frame & pediment lintel
  addMesh(g, ctx.getBoxGeo(1.52, 2.24, 0.1), mats.limestoneTrim, 0, 1.12, 0.03);
  addMesh(g, ctx.getBoxGeo(1.74, 0.16, 0.18), mats.limestoneTrim, 0, 2.28, 0.06);
  addMesh(g, ctx.getBoxGeo(1.68, 0.14, 0.2), mats.limestoneTrim, 0, -0.04, 0.07);

  // French casement glass + crisp cream mullions
  addMesh(g, ctx.getBoxGeo(1.18, 1.98, 0.06), mats.windowGlass, 0, 1.1, 0.06);
  addMesh(g, ctx.getBoxGeo(0.06, 1.98, 0.08), mats.limestoneTrim, 0, 1.1, 0.08);
  addMesh(g, ctx.getBoxGeo(1.18, 0.05, 0.08), mats.limestoneTrim, 0, 0.78, 0.08);
  addMesh(g, ctx.getBoxGeo(1.18, 0.05, 0.08), mats.limestoneTrim, 0, 1.46, 0.08);

  // Flanking open Parisian wooden shutters
  if (!ctx.isLowPowerGpu) {
    addMesh(g, ctx.getBoxGeo(0.36, 1.98, 0.06), shutterMat, -0.84, 1.1, 0.07);
    addMesh(g, ctx.getBoxGeo(0.36, 1.98, 0.06), shutterMat, 0.84, 1.1, 0.07);
  }

  // Wrought-iron Haussmann Juliette balcony railing (skipped when carried by continuous balcony band)
  if (balconyMode === 'juliette') {
    addMesh(g, ctx.getBoxGeo(1.86, 0.12, 0.36), mats.limestoneTrim, 0, -0.06, 0.16);
    addMesh(g, ctx.getBoxGeo(1.78, 0.06, 0.06), mats.iron, 0, 0.72, 0.31);
    addMesh(g, ctx.getBoxGeo(0.05, 0.76, 0.3), mats.iron, -0.86, 0.34, 0.16);
    addMesh(g, ctx.getBoxGeo(0.05, 0.76, 0.3), mats.iron, 0.86, 0.34, 0.16);
    for (let bx = -0.68; bx <= 0.69; bx += 0.34) {
      addMesh(g, ctx.getBoxGeo(0.04, 0.72, 0.04), mats.iron, bx, 0.34, 0.31);
    }
  }

  if (balconyMode !== 'none' && hasGeraniums && !ctx.isLowPowerGpu) {
    addMesh(g, ctx.getBoxGeo(1.26, 0.2, 0.2), mats.terracottaPot, 0, 0.68, 0.32);
    addMesh(g, ctx.getBoxGeo(1.2, 0.18, 0.24), mats.foliage, 0, 0.82, 0.32);
    addMesh(g, ctx.getBoxGeo(0.28, 0.16, 0.2), mats.geraniumRed, -0.36, 0.92, 0.34);
    addMesh(g, ctx.getBoxGeo(0.28, 0.16, 0.2), mats.geraniumRed, 0.04, 0.94, 0.34);
    addMesh(g, ctx.getBoxGeo(0.28, 0.16, 0.2), mats.geraniumRed, 0.4, 0.91, 0.34);
  }

  parent.add(g);
}

/**
 * Continuous Haussmann 2nd-floor (piano nobile) wrought-iron balcony band (*balcon filant*)
 * with carved limestone corbel ledge and vertical balusters.
 */
function attachContinuousHaussmannBalcony(
  ctx: ParisPrefabContext,
  parent: THREE.Object3D,
  x: number,
  sillY: number,
  z: number,
  rotY: number,
  spanLen: number
): void {
  if (spanLen < 1.4) return;
  const { mats } = getCache(ctx);
  const g = new THREE.Group();
  g.position.set(x, sillY, z);
  g.rotation.y = rotY;

  addMesh(g, ctx.getBoxGeo(spanLen, 0.14, 0.42), mats.limestoneTrim, 0, -0.07, 0.18);
  addMesh(g, ctx.getBoxGeo(spanLen, 0.06, 0.06), mats.iron, 0, 0.72, 0.34);
  addMesh(g, ctx.getBoxGeo(spanLen, 0.05, 0.05), mats.iron, 0, 0.02, 0.34);

  const half = spanLen * 0.5;
  addMesh(g, ctx.getBoxGeo(0.05, 0.74, 0.34), mats.iron, -half + 0.025, 0.36, 0.18);
  addMesh(g, ctx.getBoxGeo(0.05, 0.74, 0.34), mats.iron, half - 0.025, 0.36, 0.18);

  const balusterStep = ctx.isLowPowerGpu ? 0.95 : 0.48;
  for (let bx = -half + 0.32; bx <= half - 0.31; bx += balusterStep) {
    addMesh(g, ctx.getBoxGeo(0.038, 0.7, 0.038), mats.iron, bx, 0.36, 0.34);
  }

  if (!ctx.isLowPowerGpu) {
    const corbelStep = 2.4;
    for (let cx = -half + 0.55; cx <= half - 0.54; cx += corbelStep) {
      addMesh(g, ctx.getBoxGeo(0.14, 0.2, 0.28), mats.limestoneTrim, cx, -0.22, 0.12);
    }
  }

  parent.add(g);
}

/**
 * Charming 3D Parisian Ground-Floor Boutique / Boulangerie / Café Shopfront
 * (flush relief <= 0.14m below y = 2.6m so players never snag while strafing along walls!).
 */
function attachParisianShopfront(
  ctx: ParisPrefabContext,
  parent: THREE.Object3D,
  cx: number,
  baseY: number,
  cz: number,
  span: number,
  rotY: number,
  color?: 'burgundy' | 'forest' | 'navy' | 'ochre'
): void {
  const { mats } = getCache(ctx);
  const { wood, awning } = resolveShopMats(mats, color);
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.rotation.y = rotY;

  const shopW = Math.min(span - 1.4, 11.2);
  if (shopW < 3.4) return;

  // Wood-paneled Parisian storefront fascia & wainscot (flush 0.1m projection)
  addMesh(g, ctx.getBoxGeo(shopW, 3.15, 0.1), wood, 0, 1.58, 0.05);
  // Gilded signboard frieze band at y = 2.85m
  addMesh(g, ctx.getBoxGeo(shopW + 0.2, 0.44, 0.16), wood, 0, 2.92, 0.08);
  addMesh(g, ctx.getBoxGeo(shopW - 0.5, 0.08, 0.18), mats.gold, 0, 3.12, 0.09);
  addMesh(g, ctx.getBoxGeo(shopW - 0.5, 0.08, 0.18), mats.gold, 0, 2.72, 0.09);

  // Center double French café entrance door + warm golden glowing bakery/bistro vitrine windows
  addMesh(g, ctx.getBoxGeo(1.42, 2.45, 0.12), mats.woodDark, 0, 1.22, 0.07);
  addMesh(g, ctx.getBoxGeo(1.12, 1.55, 0.14), mats.shopGlassGlow, 0, 1.52, 0.08);
  addMesh(g, ctx.getBoxGeo(0.06, 1.55, 0.15), wood, 0, 1.52, 0.09);

  const sideWinW = Math.max(1.1, (shopW - 2.6) * 0.42);
  if (sideWinW >= 1.15) {
    const winOff = 0.95 + sideWinW * 0.5;
    for (const sx of [-1, 1]) {
      addMesh(g, ctx.getBoxGeo(sideWinW, 1.65, 0.13), mats.shopGlassGlow, sx * winOff, 1.58, 0.07);
      addMesh(g, ctx.getBoxGeo(sideWinW + 0.12, 0.12, 0.16), mats.brass, sx * winOff, 0.72, 0.08);
      // Warm pastry / wine bottle silhouettes inside vitrine
      addMesh(g, ctx.getBoxGeo(sideWinW * 0.6, 0.14, 0.08), mats.crepeGold, sx * winOff, 0.95, 0.1);
    }
  }

  // Overhead sloped striped Parisian shopfront canopy at y = 3.25m (strictly above player head height!)
  const canopy = addMesh(g, ctx.getBoxGeo(shopW + 0.1, 0.12, 1.35), awning, 0, 3.22, 0.65, {
    rx: 0.32,
    castShadow: true,
  });
  void canopy;

  // Flanking Belle Époque brass coach lanterns
  const lanternX = shopW * 0.5 - 0.25;
  for (const sx of [-1, 1]) {
    addMesh(g, ctx.getBoxGeo(0.18, 0.34, 0.18), mats.lampGlow, sx * lanternX, 2.42, 0.16);
    addMesh(g, ctx.getBoxGeo(0.24, 0.07, 0.24), mats.iron, sx * lanternX, 2.61, 0.16);
  }

  parent.add(g);
}

function isFacadeSpotObstructed(
  ctx: ParisPrefabContext,
  wx: number,
  sillY: number,
  wz: number,
  buildingId: string
): boolean {
  const ts = ctx.tileSize;
  const origin = ctx.gridOrigin;
  const pad = 0.55;

  // Skip windows/balconies buried behind or slicing through abutting +6m terraces/loggias
  for (const tr of PARIS_ARCHITECTURE.terraces) {
    if (tr.id === buildingId) continue;
    const x0 = origin + tr.gx0 * ts - pad;
    const x1 = origin + (tr.gx0 + tr.gw) * ts + pad;
    const z0 = origin + tr.gz0 * ts - pad;
    const z1 = origin + (tr.gz0 + tr.gd) * ts + pad;
    if (wx >= x0 && wx <= x1 && wz >= z0 && wz <= z1) {
      if (!tr.openUnderneath && sillY < tr.topY - 0.1) {
        return true;
      }
      if (tr.openUnderneath && sillY >= tr.topY - 2.35 && sillY <= tr.topY + 0.25) {
        return true;
      }
    }
  }

  // Skip windows/balconies overhanging adjacent stairs
  for (const st of PARIS_ARCHITECTURE.stairs) {
    const x0 = origin + st.gx0 * ts - pad;
    const x1 = origin + (st.gx0 + st.gw) * ts + pad;
    const z0 = origin + st.gz0 * ts - pad;
    const z1 = origin + (st.gz0 + st.gd) * ts + pad;
    if (wx >= x0 && wx <= x1 && wz >= z0 && wz <= z1) {
      if (sillY >= st.startY - 0.6 && sillY <= st.endY + 0.4) {
        return true;
      }
    }
  }

  // Skip windows on hidden shared party walls between touching buildings
  for (const other of PARIS_ARCHITECTURE.buildings) {
    if (other.id === buildingId) continue;
    const x0 = origin + other.gx0 * ts - 0.15;
    const x1 = origin + (other.gx0 + other.gw) * ts + 0.15;
    const z0 = origin + other.gz0 * ts - 0.15;
    const z1 = origin + (other.gz0 + other.gd) * ts + 0.15;
    if (wx >= x0 && wx <= x1 && wz >= z0 && wz <= z1) {
      if (sillY >= other.baseY - 0.2 && sillY < other.baseY + other.height - 0.5) {
        return true;
      }
    }
  }

  return false;
}

function decorateParisFacade(
  ctx: ParisPrefabContext,
  group: THREE.Object3D,
  opts: {
    cx: number;
    cz: number;
    w: number;
    d: number;
    baseY: number;
    height: number;
    seedStr: string;
    shopfrontSide?: 'n' | 's' | 'e' | 'w';
    shopfrontColor?: 'burgundy' | 'forest' | 'navy' | 'ochre';
    ladderWall?: ParisLadderWallSpec;
    ladderZones?: ReadonlyArray<ParisLadderSpec>;
    skipGroundPlinth?: boolean;
  }
): void {
  const { mats } = getCache(ctx);
  const { cx, cz, w, d, baseY, height, seedStr, shopfrontSide, shopfrontColor } = opts;
  const seed = hashId(seedStr);
  const halfArena = ctx.halfSize;
  const ladderSources = opts.ladderZones ?? PARIS_ARCHITECTURE.ladders;

  // Rusticated Lutetian limestone ground plinth (0..1.12m)
  if (!opts.skipGroundPlinth) {
    addMesh(group, ctx.getBoxGeo(w + 0.08, 1.1, d + 0.08), mats.stonePlinth, cx, baseY + 0.55, cz);
    addMesh(group, ctx.getBoxGeo(w + 0.14, 0.12, d + 0.14), mats.limestoneTrim, cx, baseY + 1.14, cz);
  }

  // Carved Parisian limestone stringcourse moldings & roof cornice (all >= 3.4m)
  for (const beltH of [3.5, 6.9, 10.2]) {
    if (beltH < height - 0.45) {
      addMesh(group, ctx.getBoxGeo(w + 0.24, 0.16, d + 0.24), mats.limestoneTrim, cx, baseY + beltH, cz);
    }
  }
  addMesh(group, ctx.getBoxGeo(w + 0.44, 0.32, d + 0.44), mats.limestoneTrim, cx, baseY + height - 0.14, cz);

  // Quoined Lutetian limestone corner pilasters
  const pilasterStart = opts.skipGroundPlinth ? baseY + 0.2 : baseY + 1.15;
  const pilasterH = Math.max(1.2, baseY + height - pilasterStart);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addMesh(
        group,
        ctx.getBoxGeo(0.44, pilasterH, 0.44),
        mats.limestoneTrim,
        cx + sx * (w * 0.5 - 0.08),
        pilasterStart + pilasterH * 0.5,
        cz + sz * (d * 0.5 - 0.08)
      );
    }
  }

  const stories: number[] = [];
  if (height >= 6.6) stories.push(4.05);
  if (height >= 9.8) stories.push(7.35);

  const shutterChoices = [mats.shutterCream, mats.shutterSage, mats.shutterBlue];
  const shutterMat = shutterChoices[seed % shutterChoices.length];

  const faces: ReadonlyArray<{
    side: 'n' | 's' | 'e' | 'w';
    span: number;
    rotY: number;
    fixedCoord: number;
    alongCenter: number;
    isBorderOutside: boolean;
  }> = [
    { side: 'n', span: w, rotY: Math.PI, fixedCoord: cz - d * 0.5, alongCenter: cx, isBorderOutside: cz - d * 0.5 <= -halfArena + 0.2 },
    { side: 's', span: w, rotY: 0, fixedCoord: cz + d * 0.5, alongCenter: cx, isBorderOutside: cz + d * 0.5 >= halfArena - 0.2 },
    { side: 'w', span: d, rotY: -Math.PI * 0.5, fixedCoord: cx - w * 0.5, alongCenter: cz, isBorderOutside: cx - w * 0.5 <= -halfArena + 0.2 },
    { side: 'e', span: d, rotY: Math.PI * 0.5, fixedCoord: cx + w * 0.5, alongCenter: cz, isBorderOutside: cx + w * 0.5 >= halfArena - 0.2 },
  ];

  for (const f of faces) {
    if (f.isBorderOutside) continue;

    // Resolve all ladders attached to this exact face
    const faceLadders: Array<{ coord: number; minY: number }> = [];
    if (opts.ladderWall && opts.ladderWall.side === f.side) {
      faceLadders.push({
        coord: opts.ladderWall.coord,
        minY: opts.ladderWall.minY ?? baseY,
      });
    }
    for (const lad of ladderSources) {
      if (lad.facing !== f.side) continue;
      const wallCoord = f.side === 'n' || f.side === 's' ? lad.z : lad.x;
      const alongCoord = f.side === 'n' || f.side === 's' ? lad.x : lad.z;
      if (
        Math.abs(wallCoord - f.fixedCoord) < 0.35 &&
        alongCoord >= f.alongCenter - f.span * 0.5 - 0.5 &&
        alongCoord <= f.alongCenter + f.span * 0.5 + 0.5 &&
        lad.topY > baseY + 0.5 &&
        lad.bottomY < baseY + height - 0.5
      ) {
        if (!faceLadders.some((existing) => Math.abs(existing.coord - alongCoord) < 0.5)) {
          faceLadders.push({ coord: alongCoord, minY: lad.bottomY });
        }
      }
    }

    // Frame each ladder's strip with clean recessed limestone service-shaft pilasters at +-0.65m
    for (const lad of faceLadders) {
      const shaftBottom = Math.min(baseY + height - 0.4, Math.max(pilasterStart, lad.minY));
      const shaftH = baseY + height - shaftBottom;
      if (shaftH > 0.4) {
        const isNS = f.side === 'n' || f.side === 's';
        const pw = isNS ? 0.22 : 0.24;
        const pd = isNS ? 0.24 : 0.22;
        for (const sOff of [-0.65, 0.65]) {
          const along = lad.coord + sOff;
          if (
            along > f.alongCenter - f.span * 0.5 + 0.28 &&
            along < f.alongCenter + f.span * 0.5 - 0.28
          ) {
            const px = isNS ? along : f.fixedCoord;
            const pz = isNS ? f.fixedCoord : along;
            addMesh(
              group,
              ctx.getBoxGeo(pw, shaftH, pd),
              mats.limestoneTrim,
              px,
              shaftBottom + shaftH * 0.5,
              pz
            );
          }
        }
      }
    }

    if (shopfrontSide === f.side && !opts.skipGroundPlinth) {
      const sx = f.side === 'n' || f.side === 's' ? cx : f.fixedCoord;
      const sz = f.side === 'n' || f.side === 's' ? f.fixedCoord : cz;
      attachParisianShopfront(ctx, group, sx, baseY, sz, f.span, f.rotY, shopfrontColor);
    }

    // Narrow side-walls carrying a ladder stay strictly blank stone + service shaft (zero windows/balconies)
    if (faceLadders.length > 0 && f.span <= 12.5) {
      continue;
    }

    const spacing = ctx.isLowPowerGpu ? 6.8 : 4.8;
    const bays = Math.max(1, Math.round(f.span / spacing));
    const bayStep = f.span / bays;

    // Mid-facade stone relief pilasters on wide Haussmann blocks (skip near ladder shafts)
    if (f.span >= 14.0 && bays >= 2) {
      for (let b = 1; b < bays; b++) {
        const divOff = -f.span * 0.5 + b * bayStep;
        const divAlong = f.alongCenter + divOff;
        if (faceLadders.some((lad) => Math.abs(divAlong - lad.coord) < 1.45)) continue;
        const px = f.side === 'n' || f.side === 's' ? divAlong : f.fixedCoord;
        const pz = f.side === 'n' || f.side === 's' ? f.fixedCoord : divAlong;
        const pw = f.side === 'n' || f.side === 's' ? 0.32 : 0.2;
        const pd = f.side === 'n' || f.side === 's' ? 0.2 : 0.32;
        addMesh(group, ctx.getBoxGeo(pw, pilasterH, pd), mats.limestoneTrim, px, pilasterStart + pilasterH * 0.5, pz);
      }
    }

    for (let sIdx = 0; sIdx < stories.length; sIdx++) {
      const sillY = baseY + stories[sIdx];
      const activeBays: boolean[] = [];

      for (let b = 0; b < bays; b++) {
        const off = -f.span * 0.5 + (b + 0.5) * bayStep;
        const alongCoord = f.alongCenter + off;
        const wx = f.side === 'n' || f.side === 's' ? alongCoord : f.fixedCoord;
        const wz = f.side === 'n' || f.side === 's' ? f.fixedCoord : alongCoord;

        const nearLadder = faceLadders.some((lad) => Math.abs(alongCoord - lad.coord) <= 2.2);
        const obstructed = nearLadder || isFacadeSpotObstructed(ctx, wx, sillY, wz, seedStr);
        activeBays.push(!obstructed);
      }

      // Align continuous Haussmann wrought-iron balcony bands on the piano nobile (sIdx === 0)
      const useContinuousBand = sIdx === 0;
      if (useContinuousBand) {
        let runStart = -1;
        const flushRun = (bStart: number, bEnd: number): void => {
          const offStart = -f.span * 0.5 + (bStart + 0.5) * bayStep;
          const offEnd = -f.span * 0.5 + (bEnd + 0.5) * bayStep;
          const reach = Math.min(bayStep * 0.48, 1.35);
          let segMin = Math.max(-f.span * 0.5 + 0.34, offStart - reach);
          let segMax = Math.min(f.span * 0.5 - 0.34, offEnd + reach);

          // Keep >= 1.4m clear of any ladder on this face
          for (const lad of faceLadders) {
            const ladOff = lad.coord - f.alongCenter;
            if (ladOff >= segMin - 1.4 && ladOff <= segMax + 1.4) {
              if (ladOff < (segMin + segMax) * 0.5) {
                segMin = Math.max(segMin, ladOff + 1.4);
              } else {
                segMax = Math.min(segMax, ladOff - 1.4);
              }
            }
          }

          const segLen = segMax - segMin;
          if (segLen >= 1.4) {
            const segMidOff = (segMin + segMax) * 0.5;
            const bx = f.side === 'n' || f.side === 's' ? f.alongCenter + segMidOff : f.fixedCoord;
            const bz = f.side === 'n' || f.side === 's' ? f.fixedCoord : f.alongCenter + segMidOff;
            attachContinuousHaussmannBalcony(ctx, group, bx, sillY, bz, f.rotY, segLen);
          }
        };

        for (let b = 0; b < bays; b++) {
          if (activeBays[b]) {
            if (runStart < 0) runStart = b;
          } else if (runStart >= 0) {
            flushRun(runStart, b - 1);
            runStart = -1;
          }
        }
        if (runStart >= 0) {
          flushRun(runStart, bays - 1);
        }
      }

      for (let b = 0; b < bays; b++) {
        if (!activeBays[b]) continue;
        const off = -f.span * 0.5 + (b + 0.5) * bayStep;
        const wx = f.side === 'n' || f.side === 's' ? f.alongCenter + off : f.fixedCoord;
        const wz = f.side === 'n' || f.side === 's' ? f.fixedCoord : f.alongCenter + off;
        const balconyMode: 'none' | 'juliette' | 'continuous' = useContinuousBand
          ? 'continuous'
          : (b + seed) % 2 === 0
            ? 'juliette'
            : 'none';
        const hasGeraniums = (b + sIdx + seed) % 2 === 0;
        attachParisianWindow(ctx, group, wx, sillY, wz, f.rotY, shutterMat, balconyMode, hasGeraniums);
      }
    }
  }
}

/**
 * Builds a low stone-and-wrought-iron Parisian terrace balustrade along selected edges,
 * leaving intentional combat drop-down / stair openings on open sides.
 */
function attachTerraceBalustrades(
  ctx: ParisPrefabContext,
  group: THREE.Object3D,
  idPrefix: string,
  cx: number,
  topY: number,
  cz: number,
  w: number,
  d: number,
  edges: string,
  district: DistrictId
): void {
  const { mats } = getCache(ctx);
  const railH = 0.92;
  const thick = 0.34;

  const addRailSegment = (segId: string, rx: number, rz: number, rw: number, rd: number): void => {
    // Low stone plinth + dark wrought-iron top rail (registered as walkable low-prop cover)
    ctx.addBoxCollider(segId, rx, topY, rz, rw, railH, rd, mats.limestoneTrim, {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      registerArenaBox: true,
      district,
      castShadow: false,
    });
    addMesh(group, ctx.getBoxGeo(rw + 0.06, 0.1, rd + 0.06), mats.iron, rx, topY + railH + 0.04, rz);
  };

  if (edges.includes('n')) {
    addRailSegment(`${idPrefix}_rail_n`, cx, cz - d * 0.5 + thick * 0.5, w, thick);
  }
  if (edges.includes('s')) {
    addRailSegment(`${idPrefix}_rail_s`, cx, cz + d * 0.5 - thick * 0.5, w, thick);
  }
  if (edges.includes('w')) {
    addRailSegment(`${idPrefix}_rail_w`, cx - w * 0.5 + thick * 0.5, cz, thick, d);
  }
  if (edges.includes('e')) {
    addRailSegment(`${idPrefix}_rail_e`, cx + w * 0.5 - thick * 0.5, cz, thick, d);
  }
}

/**
 * Stamps a bespoke 3D Parisian / Montmartre Townhouse or +12.0m Walkable Rooftop Mansion.
 */
export function buildParisBuilding(ctx: ParisPrefabContext, spec: ParisBuildingSpec): void {
  const { mats } = getCache(ctx);
  const ts = ctx.tileSize;
  const w = spec.gw * ts;
  const d = spec.gd * ts;
  const cx = ctx.gridOrigin + (spec.gx0 + spec.gw * 0.5) * ts;
  const cz = ctx.gridOrigin + (spec.gz0 + spec.gd * 0.5) * ts;
  const facadeMat = resolveFacadeMat(mats, spec.tone);

  const group = new THREE.Group();
  group.name = spec.id;

  // Main building collider & body
  ctx.addBoxCollider(spec.id, cx, spec.baseY, cz, w, spec.height, d, facadeMat, {
    isBankWall: true,
    isLowProp: false,
    isWalkable: Boolean(spec.walkableRoof),
    registerArenaBox: true,
    district: spec.district,
    castShadow: true,
    receiveShadow: true,
  });

  decorateParisFacade(ctx, group, {
    cx,
    cz,
    w,
    d,
    baseY: spec.baseY,
    height: spec.height,
    seedStr: spec.id,
    shopfrontSide: spec.shopfrontSide,
    shopfrontColor: spec.shopfrontColor,
    ladderWall: spec.ladderWall,
  });

  const roofBaseY = spec.baseY + spec.height;

  if (spec.roofStyle === 'walkable_terrace') {
    // Walkable +12.0m Parisian rooftop terrace deck + outer guard balustrades + corner chimney stacks
    addMesh(group, ctx.getBoxGeo(w - 0.16, 0.1, d - 0.16), mats.terraceDeck, cx, roofBaseY + 0.04, cz);
    if (spec.balustradeEdges) {
      attachTerraceBalustrades(
        ctx,
        group,
        spec.id,
        cx,
        roofBaseY,
        cz,
        w,
        d,
        spec.balustradeEdges,
        spec.district
      );
    }
    // Decorative corner Parisian lantern posts on walkable rooftop
    for (const sx of [-1, 1]) {
      const lx = cx + sx * (w * 0.5 - 0.55);
      const lz = cz + (cz < 0 ? -1 : 1) * (d * 0.5 - 0.55);
      addMesh(group, ctx.getBoxGeo(0.14, 2.2, 0.14), mats.iron, lx, roofBaseY + 1.1, lz);
      addMesh(group, ctx.getBoxGeo(0.28, 0.34, 0.28), mats.lampGlow, lx, roofBaseY + 2.32, lz);
    }
  } else {
    // Sculpted 3D Double-Slope Blue-Zinc Mansard Roof + Arched Dormers + Terracotta Chimneys
    const roofH = spec.roofHeight ?? 2.55;
    const mansardGeo = getMansardRoofGeo(ctx, w, d, roofH, 0.24);
    addMesh(group, mansardGeo, mats.zincSlate, cx, roofBaseY, cz, {
      castShadow: true,
      receiveShadow: true,
    });

    // Invisible roof-seal collider so players cannot land inside non-walkable sloped roofs
    ctx.addBoxCollider(`${spec.id}_roof_seal`, cx, roofBaseY, cz, w, roofH, d, mats.proxy, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: false,
      registerArenaBox: true,
      district: spec.district,
      castShadow: false,
      receiveShadow: false,
    });

    if (spec.hasDormers) {
      const halfArena = ctx.halfSize;
      if (w >= d) {
        const faceZSign = cz < 0 ? 1 : -1;
        if (Math.abs(cz + faceZSign * d * 0.5) < halfArena - 0.5) {
          const count = Math.max(1, Math.min(4, Math.floor(w / 6.2)));
          const step = w / count;
          for (let i = 0; i < count; i++) {
            const dx = cx - w * 0.5 + (i + 0.5) * step;
            const dz = cz + faceZSign * (d * 0.5 - 0.45);
            attachMansardDormer(ctx, group, dx, roofBaseY + 0.18, dz, faceZSign > 0 ? 0 : Math.PI);
          }
        }
      } else {
        const faceXSign = cx < 0 ? 1 : -1;
        if (Math.abs(cx + faceXSign * w * 0.5) < halfArena - 0.5) {
          const count = Math.max(1, Math.min(4, Math.floor(d / 6.2)));
          const step = d / count;
          for (let i = 0; i < count; i++) {
            const dz = cz - d * 0.5 + (i + 0.5) * step;
            const dx = cx + faceXSign * (w * 0.5 - 0.45);
            attachMansardDormer(
              ctx,
              group,
              dx,
              roofBaseY + 0.18,
              dz,
              faceXSign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5
            );
          }
        }
      }
    }

    if (spec.hasChimneys) {
      const alongX = w >= d;
      const off = Math.min(4.2, (alongX ? w : d) * 0.28);
      attachParisianChimneyCluster(
        ctx,
        group,
        alongX ? cx - off : cx,
        roofBaseY + roofH - 0.15,
        alongX ? cz : cz - off,
        alongX ? 0 : Math.PI * 0.5
      );
      if ((alongX ? w : d) >= 14) {
        attachParisianChimneyCluster(
          ctx,
          group,
          alongX ? cx + off : cx,
          roofBaseY + roofH - 0.15,
          alongX ? cz : cz + off,
          alongX ? 0 : Math.PI * 0.5
        );
      }
    }
  }

  ctx.rootGroup.add(group);
}

/**
 * Stamps a +6.0m Montmartre Bistro Terrace or Open-Arcade Covered Loggia Balcony.
 */
export function buildParisTerrace(ctx: ParisPrefabContext, spec: ParisTerraceSpec): void {
  const { mats } = getCache(ctx);
  const ts = ctx.tileSize;
  const w = spec.gw * ts;
  const d = spec.gd * ts;
  const cx = ctx.gridOrigin + (spec.gx0 + spec.gw * 0.5) * ts;
  const cz = ctx.gridOrigin + (spec.gz0 + spec.gd * 0.5) * ts;

  const group = new THREE.Group();
  group.name = spec.id;

  if (spec.openUnderneath) {
    // Vaulted open ground-floor Parisian stone arcade supporting a +6.0m walkable Loggia slab
    const slabH = 0.65;
    const headroom = spec.topY - slabH;
    ctx.addBoxCollider(`${spec.id}_deck`, cx, headroom, cz, w, slabH, d, mats.limestoneTrim, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: true,
      isBridge: true,
      registerArenaBox: true,
      district: spec.district,
      castShadow: true,
      receiveShadow: true,
    });
    addMesh(group, ctx.getBoxGeo(w - 0.12, 0.08, d - 0.12), mats.terraceDeck, cx, spec.topY + 0.03, cz);
    addMesh(group, ctx.getBoxGeo(w + 0.3, 0.24, d + 0.3), mats.limestoneTrim, cx, spec.topY - 0.12, cz);

    // Classical Parisian stone colonnade piers & semicircular arches along the two long sides
    const alongZ = d >= w;
    const spanLen = alongZ ? d : w;
    const bays = Math.max(1, Math.round(spanLen / 5.0));
    const bayLen = spanLen / bays;
    const pierW = 0.78;
    const archHalfSpan = Math.max(0.6, (bayLen - pierW) * 0.5);
    const archGeo = getArchRingGeo(ctx, archHalfSpan, 1.15, 0.28, pierW * 0.92, 9);

    for (const sideSign of [-1, 1]) {
      for (let i = 0; i <= bays; i++) {
        const off = -spanLen * 0.5 + i * bayLen;
        const px = alongZ ? cx + sideSign * (w * 0.5 - pierW * 0.5) : cx + off;
        const pz = alongZ ? cz + off : cz + sideSign * (d * 0.5 - pierW * 0.5);

        ctx.addBoxCollider(
          `${spec.id}_pier_${sideSign > 0 ? 'a' : 'b'}_${i}`,
          px,
          0,
          pz,
          pierW,
          headroom,
          pierW,
          mats.limestoneTrim,
          {
            isBankWall: true,
            isLowProp: false,
            isWalkable: false,
            registerArenaBox: true,
            district: spec.district,
            castShadow: true,
            receiveShadow: true,
          }
        );

        if (i < bays) {
          const midOff = off + bayLen * 0.5;
          const ax = alongZ ? px : cx + midOff;
          const az = alongZ ? cz + midOff : pz;
          addMesh(group, archGeo, mats.limestoneTrim, ax, headroom - 1.25, az, {
            ry: alongZ ? Math.PI * 0.5 : 0,
          });
        }
      }
    }

    // Optional Covered Loggia Mansard Canopy Roof overhead (+6.0m -> +10.9m) framing Chandeliers!
    if (spec.hasCoveredRoof) {
      const canopyH = spec.coveredRoofHeight ?? 4.9;
      const roofBottomY = spec.topY + canopyH;
      const colGeo = getCachedGeo(
        ctx,
        `paris_loggia_col_${canopyH.toFixed(2)}`,
        () => new THREE.CylinderGeometry(0.24, 0.28, canopyH, 10)
      );

      for (const sx of [-1, 1]) {
        for (let i = 0; i <= bays; i += Math.max(1, Math.floor(bays / 3))) {
          const off = -spanLen * 0.5 + i * bayLen;
          const px = alongZ ? cx + sx * (w * 0.5 - 0.45) : cx + off;
          const pz = alongZ ? cz + off : cz + sx * (d * 0.5 - 0.45);
          addMesh(group, colGeo, mats.limestoneTrim, px, spec.topY + canopyH * 0.5, pz, {
            castShadow: true,
          });
        }
      }

      addMesh(group, ctx.getBoxGeo(w + 0.36, 0.36, d + 0.36), mats.limestoneTrim, cx, roofBottomY + 0.18, cz);
      const canopyMansard = getMansardRoofGeo(ctx, w + 0.2, d + 0.2, 2.0, 0.24);
      addMesh(group, canopyMansard, mats.zincSlate, cx, roofBottomY + 0.36, cz, {
        castShadow: true,
      });

      // Seal canopy roof so airborne players land/slide cleanly over the top at +12.5m
      ctx.addBoxCollider(`${spec.id}_canopy_seal`, cx, roofBottomY, cz, w + 0.2, 2.2, d + 0.2, mats.proxy, {
        isBankWall: true,
        isLowProp: false,
        isWalkable: true,
        isBridge: true,
        registerArenaBox: true,
        district: 'rooftops',
        castShadow: false,
        receiveShadow: false,
      });
    }
  } else {
    // Solid stone Bistro Terrace pavilion (0..+6.0m) with ground-floor Parisian café shopfront!
    const facadeMat = resolveFacadeMat(mats, spec.tone ?? 'cream');
    ctx.addBoxCollider(spec.id, cx, 0, cz, w, spec.topY, d, facadeMat, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: true,
      registerArenaBox: true,
      district: spec.district,
      castShadow: true,
      receiveShadow: true,
    });
    addMesh(group, ctx.getBoxGeo(w - 0.14, 0.08, d - 0.14), mats.terraceDeck, cx, spec.topY + 0.03, cz);
    decorateParisFacade(ctx, group, {
      cx,
      cz,
      w,
      d,
      baseY: 0,
      height: spec.topY,
      seedStr: spec.id,
      shopfrontSide: spec.shopfrontSide,
      shopfrontColor: spec.shopfrontColor,
      ladderWall: spec.ladderWall,
    });
  }

  if (spec.balustradeEdges) {
    attachTerraceBalustrades(
      ctx,
      group,
      spec.id,
      cx,
      spec.topY,
      cz,
      w,
      d,
      spec.balustradeEdges,
      spec.district
    );
  }

  ctx.rootGroup.add(group);
}

/**
 * Builds the Signature Central Art Nouveau Hector Guimard "MÉTRO" Updraft Pit at (0, 0):
 * - Recessed walkable iron ventilation grate + glowing turbine rings
 * - 4 wide cardinal approach gaps (N, S, E, W) + 4 low diagonal limestone rim segments (never traps!)
 * - Sculptural emerald-verdigris Art Nouveau Guimard archway with "MÉTRO" sign & lily-bud lamps
 *   set outside the vertical launch column so overhead launch headroom is 100% clear!
 */
export function buildParisMetroPit(
  ctx: ParisPrefabContext,
  spec: ParisArchitecturalLayout['metroPit']
): void {
  const { mats } = getCache(ctx);
  const { cx, cz, pitHalfSize, rimRadius } = spec;
  const g = new THREE.Group();
  g.name = 'paris_central_metro_pit';

  const pitSpan = pitHalfSize * 2;

  // Recessed dark-iron circular turbine ventilation grating + glowing subterranean Metro core
  const pitDiscGeo = getCachedGeo(ctx, 'metro_pit_disc', () => {
    const d = new THREE.CylinderGeometry(pitHalfSize * 1.16, pitHalfSize * 1.16, 0.14, 32);
    return d;
  });
  addMesh(g, pitDiscGeo, mats.iron, cx, 0.04, cz);

  const coreGlowGeo = getCachedGeo(ctx, 'metro_core_glow_disc', () => {
    const d = new THREE.CircleGeometry(pitHalfSize * 0.94, 32);
    d.rotateX(-Math.PI * 0.5);
    return d;
  });
  addMesh(g, coreGlowGeo, mats.metroTurquoiseGlow, cx, 0.12, cz);

  const ring1Geo = getCachedGeo(ctx, 'metro_flat_ring_1', () => {
    const r = new THREE.RingGeometry(pitHalfSize * 0.68, pitHalfSize * 0.88, 32);
    r.rotateX(-Math.PI * 0.5);
    return r;
  });
  const ring2Geo = getCachedGeo(ctx, 'metro_flat_ring_2', () => {
    const r = new THREE.RingGeometry(pitHalfSize * 0.28, pitHalfSize * 0.44, 24);
    r.rotateX(-Math.PI * 0.5);
    return r;
  });
  addMesh(g, ring1Geo, mats.lampGlow, cx, 0.13, cz);
  addMesh(g, ring2Geo, mats.lampGlow, cx, 0.13, cz);

  // Criss-cross dark-iron & brass radial ventilation grille bars over the glowing shaft
  for (let i = -3; i <= 3; i++) {
    addMesh(g, ctx.getBoxGeo(pitSpan * 0.92, 0.05, 0.16), mats.brass, cx, 0.14, cz + i * 1.05);
    addMesh(g, ctx.getBoxGeo(0.14, 0.05, pitSpan * 0.92), mats.iron, cx + i * 1.05, 0.145, cz);
  }

  // 4 Diagonal Curved Stone & Art Nouveau Wrought-Iron Rim Segments (NW, NE, SW, SE)
  // Leaving wide 4.0m N/S/E/W cardinal strafing & approach openings!
  const diagDist = rimRadius * 0.86;
  const diagCorners: ReadonlyArray<{ id: string; sx: number; sz: number; yaw: number }> = [
    { id: 'nw', sx: -1, sz: -1, yaw: Math.PI * 0.25 },
    { id: 'ne', sx: 1, sz: -1, yaw: -Math.PI * 0.25 },
    { id: 'sw', sx: -1, sz: 1, yaw: -Math.PI * 0.25 },
    { id: 'se', sx: 1, sz: 1, yaw: Math.PI * 0.25 },
  ];
  for (const dc of diagCorners) {
    const rx = cx + dc.sx * diagDist;
    const rz = cz + dc.sz * diagDist;
    ctx.addBoxCollider(`paris_metro_rim_${dc.id}`, rx, 0, rz, 2.1, 0.72, 2.1, mats.limestoneTrim, {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      registerArenaBox: true,
      district: 'plaza',
    });
    // Carved stone plinth + emerald Guimard Art Nouveau scroll rail atop each quadrant
    addMesh(g, ctx.getBoxGeo(3.4, 0.56, 0.72), mats.limestoneTrim, rx, 0.28, rz, { ry: dc.yaw });
    addMesh(g, ctx.getBoxGeo(3.52, 0.14, 0.82), mats.stonePlinth, rx, 0.62, rz, { ry: dc.yaw });
    addMesh(g, ctx.getBoxGeo(3.2, 0.42, 0.12), mats.guimardGreen, rx, 0.9, rz, { ry: dc.yaw });
  }

  // Bold Hector Guimard Art Nouveau Cast-Iron "MÉTRO" Archway along the Northern Rim (outside launch column!)
  const archZ = cz - diagDist - 0.55;
  const spanHalfX = diagDist;
  const postGeo = getCachedGeo(
    ctx,
    'guimard_post_bold',
    () => new THREE.CylinderGeometry(0.22, 0.32, 4.8, 10)
  );
  const budGeo = getCachedGeo(ctx, 'guimard_bud_bold', () => new THREE.SphereGeometry(0.5, 10, 8));

  for (const sx of [-1, 1]) {
    const px = cx + sx * spanHalfX;
    addMesh(g, postGeo, mats.guimardGreen, px, 2.6, archZ, { castShadow: true });
    addMesh(g, ctx.getBoxGeo(0.22, 1.65, 0.22), mats.guimardGreen, px - sx * 0.38, 5.55, archZ, {
      rz: sx * 0.42,
    });
    addMesh(g, budGeo, mats.rubyLampGlow, px - sx * 0.8, 6.22, archZ + 0.15);
    addMesh(g, ctx.getBoxGeo(0.62, 0.16, 0.62), mats.guimardGreen, px - sx * 0.8, 6.58, archZ + 0.15);
  }

  const guimardArch = getArchRingGeo(ctx, spanHalfX, 1.55, 0.34, 0.32, 14);
  addMesh(g, guimardArch, mats.guimardGreen, cx, 4.75, archZ);
  addMesh(g, ctx.getBoxGeo(4.2, 1.48, 0.28), mats.guimardGreen, cx, 6.28, archZ);
  addMesh(g, ctx.getBoxGeo(3.9, 1.24, 0.34), mats.metroSignMat, cx, 6.28, archZ);

  // 12 Rising Translucent Updraft Wind Ribbons telegraphing the 16.5m/s vertical launch column
  if (ctx.registerUpdraftRibbon) {
    const ribbonGeo = getCachedGeo(ctx, 'metro_wind_ribbon', () => new THREE.BoxGeometry(0.16, 2.2, 0.16));
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const rad = (i % 3 === 0 ? 0.38 : 0.76) * pitHalfSize;
      const rx = cx + Math.cos(ang) * rad;
      const rz = cz + Math.sin(ang) * rad;
      const baseY = 0.2 + (i % 4) * 1.45;
      const ribbon = new THREE.Mesh(ribbonGeo, ctx.materials.windRibbon);
      ribbon.position.set(rx, baseY, rz);
      ctx.rootGroup.add(ribbon);
      ctx.registerUpdraftRibbon(ribbon, rx, baseY, rz);
    }
  }

  ctx.rootGroup.add(g);
}

/**
 * Stamps a Striped Parisian Café Bounce Awning shortcut (+0m -> +6m terraces or +12m rooftops).
 */
export function buildParisBounceAwning(
  ctx: ParisPrefabContext,
  spec: ParisBounceAwningSpec
): void {
  const { mats } = getCache(ctx);
  const wx = ctx.gridOrigin + (spec.gx + 0.5) * ctx.tileSize;
  const wz = ctx.gridOrigin + (spec.gz + 0.5) * ctx.tileSize;
  const w = spec.width ?? 4.2;
  const d = spec.depth ?? 2.8;
  const canopyY = spec.y + 2.35;

  const fabricMat =
    spec.color === 'forest'
      ? mats.stripedForest
      : spec.color === 'navy'
        ? mats.stripedNavy
        : mats.stripedBurgundy;

  const isSideways = Math.abs(Math.sin(spec.yaw)) > 0.7;
  const colW = isSideways ? d : w;
  const colD = isSideways ? w : d;

  // Walkable bounce-pad collider at canopy height
  ctx.addBoxCollider(
    spec.id,
    wx,
    canopyY - 0.22,
    wz,
    colW,
    0.34,
    colD,
    mats.proxy,
    {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      isBouncePad: true,
      bounceVelocity: spec.bounceVelocity,
      registerArenaBox: true,
      district: 'market',
      castShadow: false,
      receiveShadow: false,
    }
  );

  // Slender wrought-iron support legs
  const frameGroup = new THREE.Group();
  frameGroup.position.set(wx, spec.y, wz);
  frameGroup.rotation.y = spec.yaw;
  const legGeo = getCachedGeo(
    ctx,
    'paris_awning_leg',
    () => new THREE.CylinderGeometry(0.06, 0.08, 2.25, 6)
  );
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addMesh(frameGroup, legGeo, mats.iron, sx * (w * 0.45), 1.12, sz * (d * 0.42));
    }
  }
  ctx.rootGroup.add(frameGroup);

  // Animated striped canvas canopy pivot
  const animGroup = new THREE.Group();
  animGroup.position.set(wx, canopyY, wz);
  animGroup.rotation.y = spec.yaw;
  addMesh(animGroup, ctx.getBoxGeo(w, 0.16, d), fabricMat, 0, 0, 0, {
    rx: 0.14,
    castShadow: true,
  });
  // Scalloped front valance & gold trim bar
  addMesh(animGroup, ctx.getBoxGeo(w, 0.26, 0.08), fabricMat, 0, -0.22, d * 0.48);
  addMesh(animGroup, ctx.getBoxGeo(w + 0.06, 0.06, d + 0.06), mats.gold, 0, -0.06, 0);
  ctx.rootGroup.add(animGroup);

  if (ctx.registerAwningAnim) {
    ctx.registerAwningAnim(spec.id, animGroup, canopyY);
  }
}

/**
 * Stamps a Bespoke 3D Parisian Street Crêpe Cart (*Crêperie Ambulante*) with spoked wheels,
 * striped parasol canopy, cast-iron crêpe griddle, folded golden crêpes, and simple box collision.
 */
export function buildParisCrepeCart(ctx: ParisPrefabContext, spec: ParisCrepeCartSpec): void {
  const { mats } = getCache(ctx);
  const wx = ctx.gridOrigin + (spec.gx + 0.5) * ctx.tileSize;
  const wz = ctx.gridOrigin + (spec.gz + 0.5) * ctx.tileSize;
  const canopyMat = spec.color === 'forest' ? mats.stripedForest : mats.stripedBurgundy;
  const bodyMat = spec.color === 'forest' ? mats.shopForest : mats.shopBurgundy;

  // Simple smooth box collider lowered to 0.94m so players shoot cleanly over it at 1.25m pigeon-eye height
  ctx.addBoxCollider(spec.id, wx, spec.y, wz, 2.7, 0.94, 1.85, mats.proxy, {
    isBankWall: true,
    isLowProp: true,
    isWalkable: true,
    registerArenaBox: true,
    district: 'plaza',
    castShadow: false,
    receiveShadow: false,
  });

  const g = new THREE.Group();
  g.position.set(wx, spec.y, wz);
  g.rotation.y = spec.yaw;

  // Paneled wooden cart body & marble counter top (top ~0.87m, griddles ~0.94m)
  addMesh(g, ctx.getBoxGeo(2.45, 0.56, 1.45), bodyMat, 0, 0.50, 0, { castShadow: true });
  addMesh(g, ctx.getBoxGeo(2.6, 0.08, 1.6), mats.marbleTable, 0, 0.83, 0);
  addMesh(g, ctx.getBoxGeo(2.52, 0.06, 1.52), mats.gold, 0, 0.77, 0);

  // Spoked brass-rimmed wooden carriage wheels
  const wheelGeo = getCachedGeo(
    ctx,
    'crepe_cart_wheel_low',
    () => new THREE.CylinderGeometry(0.30, 0.30, 0.1, 12)
  );
  for (const sz of [-0.78, 0.78]) {
    addMesh(g, wheelGeo, mats.woodDark, -0.55, 0.30, sz, { rx: Math.PI * 0.5 });
    addMesh(g, wheelGeo, mats.brass, 0.65, 0.26, sz, { rx: Math.PI * 0.5 });
  }

  // Twin cast-iron crêpe griddles + golden crêpes + Nutella/berry jars
  const griddleGeo = getCachedGeo(
    ctx,
    'crepe_griddle',
    () => new THREE.CylinderGeometry(0.36, 0.38, 0.05, 12)
  );
  const crepeGeo = getCachedGeo(
    ctx,
    'crepe_disc',
    () => new THREE.CylinderGeometry(0.28, 0.28, 0.03, 10)
  );
  addMesh(g, griddleGeo, mats.iron, -0.52, 0.895, 0.05);
  addMesh(g, crepeGeo, mats.crepeGold, -0.52, 0.925, 0.05);
  addMesh(g, griddleGeo, mats.iron, 0.32, 0.895, 0.05);
  addMesh(g, crepeGeo, mats.crepeGold, 0.32, 0.925, 0.05);
  addMesh(g, ctx.getBoxGeo(0.18, 0.14, 0.18), mats.woodDark, 0.92, 0.94, -0.25);
  addMesh(g, ctx.getBoxGeo(0.16, 0.12, 0.16), mats.geraniumRed, 0.92, 0.93, 0.15);

  // Brass corner poles & pitched striped crêperie canopy
  for (const sx of [-1.1, 1.1]) {
    for (const sz of [-0.65, 0.65]) {
      addMesh(g, ctx.getBoxGeo(0.06, 1.92, 0.06), mats.brass, sx, 1.83, sz);
    }
  }
  const roofGeo = getMansardRoofGeo(ctx, 2.65, 1.75, 0.68, 0.18);
  addMesh(g, roofGeo, canopyMat, 0, 2.75, 0, { castShadow: true });

  ctx.rootGroup.add(g);
}

/**
 * Stamps Parisian Bistro Umbrella Table Clusters, Iconic Dark-Green Morris Advertising Columns,
 * the 88m Open North Champ-de-Mars Esplanade Balustrade & Belle Époque Streetlamps, and Chestnut Trees.
 */
export function buildParisEnvironmentDressings(
  ctx: ParisPrefabContext,
  layout: ParisArchitecturalLayout
): void {
  const { mats } = getCache(ctx);
  const group = new THREE.Group();
  group.name = 'paris_environment_dressings';

  // 0. Radial Parisian Cobblestone & Lutetian Sandstone Bistro Square Medallion Disc (radius = 27.5m)
  const radialPlazaMat = createRadialParisPlazaMat(ctx);
  const plazaDiscGeo = getCachedGeo(
    ctx,
    'paris_radial_plaza_disc',
    () => new THREE.CylinderGeometry(27.5, 27.5, 0.04, 56)
  );
  addMesh(group, plazaDiscGeo, radialPlazaMat, 0, 0.02, 0, { receiveShadow: true });

  // 1. 88m Open North Champ-de-Mars Esplanade Balustrade (gx 7..28 at z = -71.5m)
  // Waist-high stone-and-iron parapet that frames the Seine, Pont Alexandre III & Eiffel Tower completely unobstructed!
  const espX0 = ctx.gridOrigin + layout.northEsplanade.gxStart * ctx.tileSize;
  const espX1 = ctx.gridOrigin + (layout.northEsplanade.gxEnd + 1) * ctx.tileSize;
  const espW = espX1 - espX0;
  const espCx = (espX0 + espX1) * 0.5;
  const espZ = layout.northEsplanade.zEdge;

  ctx.addBoxCollider('paris_north_esplanade_balustrade', espCx, 0, espZ, espW, 1.08, 0.72, mats.limestoneTrim, {
    isBankWall: true,
    isLowProp: true,
    isWalkable: true,
    registerArenaBox: true,
    district: 'plaza',
  });
  addMesh(group, ctx.getBoxGeo(espW + 0.2, 0.16, 0.88), mats.stonePlinth, espCx, 1.12, espZ);

  // Belle Époque Parisian Streetlamps spaced along the North Eiffel Esplanade & Boulevard Corners
  const lampPostGeo = getCachedGeo(
    ctx,
    'paris_streetlamp_post',
    () => new THREE.CylinderGeometry(0.09, 0.15, 3.6, 8)
  );
  const lampBaseGeo = getCachedGeo(
    ctx,
    'paris_streetlamp_base',
    () => new THREE.CylinderGeometry(0.22, 0.3, 0.9, 8)
  );
  const lampGlobeGeo = getCachedGeo(
    ctx,
    'paris_streetlamp_globe',
    () => new THREE.CylinderGeometry(0.24, 0.16, 0.58, 7)
  );
  const lampCapGeo = getCachedGeo(
    ctx,
    'paris_streetlamp_cap',
    () => new THREE.ConeGeometry(0.28, 0.3, 7)
  );

  const placeStreetlamp = (lx: number, ly: number, lz: number): void => {
    addMesh(group, lampBaseGeo, mats.morrisGreen, lx, ly + 0.45, lz);
    addMesh(group, lampPostGeo, mats.morrisGreen, lx, ly + 2.2, lz, { castShadow: true });
    addMesh(group, lampGlobeGeo, mats.lampGlow, lx, ly + 4.18, lz);
    addMesh(group, lampCapGeo, mats.morrisGreen, lx, ly + 4.6, lz);
  };

  for (let lx = espX0 + 4.0; lx <= espX1 - 4.0; lx += 13.3) {
    addMesh(group, ctx.getBoxGeo(1.15, 1.32, 1.15), mats.limestoneTrim, lx, 0.66, espZ);
    placeStreetlamp(lx, 1.25, espZ);
  }

  // Plaza & street corner Belle Époque streetlamps
  const cornerLamps: ReadonlyArray<[number, number]> = [
    [-38, -24],
    [38, -24],
    [-38, 24],
    [38, 24],
    [-60, -28],
    [60, -28],
    [-60, 28],
    [60, 28],
    [-22, 60],
    [22, 60],
  ];
  for (const [lx, lz] of cornerLamps) {
    placeStreetlamp(lx, 0, lz);
  }

  // 2. Four Iconic Dark-Green Parisian Morris Advertising Columns (Colonne Morris)
  const morrisDrumGeo = getCachedGeo(
    ctx,
    'paris_morris_drum',
    () => new THREE.CylinderGeometry(0.68, 0.68, 2.85, 10)
  );
  const morrisBaseGeo = getCachedGeo(
    ctx,
    'paris_morris_base',
    () => new THREE.CylinderGeometry(0.82, 0.88, 0.58, 10)
  );
  const morrisRoofGeo = getCachedGeo(
    ctx,
    'paris_morris_roof',
    () => new THREE.ConeGeometry(1.02, 0.85, 10)
  );

  for (const mc of layout.morrisColumns) {
    ctx.addBoxCollider(mc.id, mc.x, 0, mc.z, 1.45, 4.1, 1.45, mats.proxy, {
      isBankWall: true,
      isLowProp: false,
      isWalkable: false,
      registerArenaBox: true,
      district: 'plaza',
      castShadow: false,
      receiveShadow: false,
    });
    addMesh(group, morrisBaseGeo, mats.morrisGreen, mc.x, 0.29, mc.z);
    addMesh(group, morrisDrumGeo, mats.morrisPosterMat, mc.x, 2.0, mc.z, { castShadow: true });
    addMesh(group, morrisRoofGeo, mats.morrisGreen, mc.x, 3.82, mc.z, { castShadow: true });
    addMesh(group, ctx.getBoxGeo(0.14, 0.45, 0.14), mats.gold, mc.x, 4.4, mc.z);
  }

  // 3. Clustered Parisian Bistro Umbrella Tables & Café Chairs
  const tableTopGeo = getCachedGeo(
    ctx,
    'bistro_table_top',
    () => new THREE.CylinderGeometry(0.72, 0.72, 0.07, 12)
  );
  const tablePedGeo = getCachedGeo(
    ctx,
    'bistro_table_ped',
    () => new THREE.CylinderGeometry(0.06, 0.22, 0.78, 7)
  );
  const umbrellaGeo = getCachedGeo(
    ctx,
    'bistro_umbrella_canopy',
    () => new THREE.ConeGeometry(1.55, 0.58, 8)
  );
  const chairSeatGeo = getCachedGeo(
    ctx,
    'bistro_chair_seat',
    () => new THREE.CylinderGeometry(0.24, 0.24, 0.05, 8)
  );

  const placeBistroCluster = (bc: ParisBistroClusterSpec): void => {
    // Simple low-prop table collider (easy to hop over, zero snag)
    ctx.addBoxCollider(bc.id, bc.x, bc.y, bc.z, 1.65, 0.85, 1.65, mats.proxy, {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      registerArenaBox: true,
      district: 'plaza',
      castShadow: false,
      receiveShadow: false,
    });

    const uMat =
      bc.umbrellaColor === 'forest'
        ? mats.stripedForest
        : bc.umbrellaColor === 'navy'
          ? mats.stripedNavy
          : bc.umbrellaColor === 'cream'
            ? mats.umbrellaCream
            : mats.stripedBurgundy;

    addMesh(group, tablePedGeo, mats.iron, bc.x, bc.y + 0.39, bc.z);
    addMesh(group, tableTopGeo, mats.marbleTable, bc.x, bc.y + 0.8, bc.z, { castShadow: true });
    addMesh(group, ctx.getBoxGeo(0.06, 2.35, 0.06), mats.woodDark, bc.x, bc.y + 1.2, bc.z);
    addMesh(group, umbrellaGeo, uMat, bc.x, bc.y + 2.52, bc.z, { castShadow: true });

    // 2 Rattan Parisian café chairs tucked close to the table
    for (const sx of [-0.82, 0.82]) {
      addMesh(group, chairSeatGeo, mats.woodWarm, bc.x + sx, bc.y + 0.46, bc.z);
      addMesh(group, ctx.getBoxGeo(0.06, 0.46, 0.36), mats.iron, bc.x + sx * 1.18, bc.y + 0.68, bc.z);
      addMesh(group, ctx.getBoxGeo(0.32, 0.45, 0.32), mats.iron, bc.x + sx, bc.y + 0.22, bc.z);
    }
  };

  for (const bc of layout.bistroClusters) {
    placeBistroCluster(bc);
  }

  // 4. Trimmed Multi-Canopy Parisian Chestnut & Plane Trees along Boulevards & Eiffel Avenue
  const trunkGeo = getCachedGeo(
    ctx,
    'paris_chestnut_trunk',
    () => new THREE.CylinderGeometry(0.2, 0.32, 3.0, 7)
  );
  const canopyMainGeo = getCachedGeo(
    ctx,
    'paris_chestnut_canopy_main',
    () => new THREE.SphereGeometry(1.75, 9, 7)
  );
  const canopySideGeo = getCachedGeo(
    ctx,
    'paris_chestnut_canopy_side',
    () => new THREE.SphereGeometry(1.25, 8, 6)
  );
  const foliageSunlitMat = ctx.trackMat(
    new THREE.MeshLambertMaterial({ color: 0x4f8a48 })
  );
  const treePositions: ReadonlyArray<[number, number]> = [
    // Grand Eiffel Tower Avenue promenade
    [-14.8, -30.5],
    [14.8, -30.5],
    [-14.8, -45.0],
    [14.8, -45.0],
    [-14.8, -59.5],
    [14.8, -59.5],
    // North Champ-de-Mars Esplanade flankers
    [-28.0, -63.5],
    [28.0, -63.5],
    [-42.0, -63.5],
    [42.0, -63.5],
    // West & East Outer Parisian Boulevards (centered in 16m boulevard lanes, clear of buildings, stairs & ladders)
    [-56.0, -42.0],
    [56.0, -42.0],
    [-56.0, -14.0],
    [56.0, -14.0],
    [-56.0, 14.0],
    [56.0, 14.0],
    [-56.0, 42.0],
    [56.0, 42.0],
    [-58.0, -28.0],
    [58.0, -28.0],
    [-58.0, 28.0],
    [58.0, 28.0],
    // South Boulevard Promenade
    [-22.0, 58.5],
    [22.0, 58.5],
  ];
  for (let i = 0; i < treePositions.length; i++) {
    const [tx, tz] = treePositions[i];
    ctx.addBoxCollider(`paris_tree_planter_${i}`, tx, 0, tz, 1.45, 0.56, 1.45, mats.stonePlinth, {
      isBankWall: false,
      isLowProp: true,
      isWalkable: true,
      registerArenaBox: true,
      district: 'market',
    });
    // Dark-iron Parisian soil grate atop planter
    addMesh(group, ctx.getBoxGeo(1.18, 0.06, 1.18), mats.iron, tx, 0.58, tz);
    addMesh(group, trunkGeo, mats.woodDark, tx, 2.05, tz, { castShadow: true });
    // Layered 3-puff organic chestnut crown
    addMesh(group, canopyMainGeo, mats.foliage, tx, 4.35, tz, { castShadow: true });
    addMesh(group, canopySideGeo, foliageSunlitMat, tx + 0.85, 4.9, tz - 0.55, { castShadow: true });
    addMesh(group, canopySideGeo, mats.foliage, tx - 0.8, 4.65, tz + 0.65, { castShadow: true });
  }

  // 5. Overhead Warm Parisian Guinguette Festoon String Lights draping across the Montmartre side lanes!
  if (!ctx.isLowPowerGpu) {
    const bulbGeo = getCachedGeo(ctx, 'paris_festoon_bulb', () => new THREE.SphereGeometry(0.11, 5, 4));
    const spans: ReadonlyArray<[number, number, number, number, number]> = [
      [-64, -52, 8.2, -16, 16], // West street festoons
      [52, 64, 8.2, -16, 16], // East street festoons
    ];
    for (const [x0, x1, yTop, zStart, zEnd] of spans) {
      for (let z = zStart; z <= zEnd; z += 16) {
        const steps = 7;
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          const bx = x0 + (x1 - x0) * t;
          const sag = Math.sin(t * Math.PI) * 0.65;
          addMesh(group, bulbGeo, mats.lampGlow, bx, yTop - sag, z);
        }
      }
    }
  }

  ctx.rootGroup.add(group);
}

/**
 * Stamps a 3D Wrought-Iron & Brass Parisian Rooftop Ladder mounted flush against a terrace or facade wall.
 */
export function buildParisLadder(ctx: ParisPrefabContext, spec: ParisLadderSpec): void {
  const { mats } = getCache(ctx);
  const g = new THREE.Group();
  g.name = spec.id;

  const rotY =
    spec.facing === 's'
      ? 0
      : spec.facing === 'n'
        ? Math.PI
        : spec.facing === 'e'
          ? Math.PI * 0.5
          : -Math.PI * 0.5;
  g.position.set(spec.x, spec.bottomY, spec.z);
  g.rotation.y = rotY;

  const climbH = Math.max(2.0, spec.topY - spec.bottomY);
  const totalRailH = climbH + 0.95; // extend 0.95m above roof edge for top safety handholds
  const halfW = 0.42;
  const standoffZ = 0.22;

  // Vertical wrought-iron side rails
  for (const sx of [-1, 1]) {
    addMesh(g, ctx.getBoxGeo(0.08, totalRailH, 0.08), mats.iron, sx * halfW, totalRailH * 0.5, standoffZ, {
      castShadow: true,
    });
    // Top roof-return grip bar curving onto the rooftop ledge
    addMesh(g, ctx.getBoxGeo(0.08, 0.08, 0.44), mats.iron, sx * halfW, totalRailH, standoffZ - 0.18);
  }

  // Brass rungs every 0.42m + periodic wall standoff brackets
  const rungCount = Math.max(4, Math.floor(climbH / 0.42));
  for (let r = 1; r <= rungCount; r++) {
    const ry = (r / (rungCount + 0.2)) * climbH;
    addMesh(g, ctx.getBoxGeo(halfW * 2, 0.06, 0.06), mats.brass, 0, ry, standoffZ);
    if (r % 4 === 1) {
      for (const sx of [-1, 1]) {
        addMesh(g, ctx.getBoxGeo(0.06, 0.06, 0.24), mats.iron, sx * halfW, ry, standoffZ - 0.12);
      }
    }
  }

  ctx.rootGroup.add(g);
}
