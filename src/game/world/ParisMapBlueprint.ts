import * as THREE from 'three';
import type {
  GridTileCode,
  WorldGridBlueprint,
  WorldPropPlacement,
} from '../types/WorldTypes.js';

export const PARIS_GRID_SIZE = 15;
export const PARIS_TILE_SIZE = 3.6;
export const PARIS_HALF_SIZE = (PARIS_GRID_SIZE * PARIS_TILE_SIZE) / 2; // 27m (54m x 54m)

export function gridToWorldX(gx: number): number {
  return (gx - 7) * PARIS_TILE_SIZE;
}

export function gridToWorldZ(gz: number): number {
  return (gz - 7) * PARIS_TILE_SIZE;
}

const W: GridTileCode = 'MANSARD_WALL';
const F: GridTileCode = 'BISTRO_TERRACE';
const C: GridTileCode = 'CAMPO_FLOOR';
const S: GridTileCode = 'CANAL';
const B: GridTileCode = 'BARGE_BRIDGE';
const P: GridTileCode = 'METRO_PIT';
const M: GridTileCode = 'MARKET_AWNING';
const L: GridTileCode = 'LOGGIA_BALCONY';
const K: GridTileCode = 'CREPE_CART';
const H: GridTileCode = 'WELLHEAD';
const I: GridTileCode = 'CORNER_PILLAR';
const UN: GridTileCode = 'STAIR_N';
const US: GridTileCode = 'STAIR_S';

/**
 * 15x15 Gold-Standard Concentric Dual-Playstyle Paris Arena (54m x 54m)
 * Rows: gz = 0..14 (North to South), Cols: gx = 0..14 (West to East)
 * Center tile (7, 7) maps to world (0, 0).
 *
 * - Outer Ring (gx=1..2, 12..13; gz=1..2, 12..13): Unobstructed 360-degree movement-demon circuit
 *   with smooth STAIR_S/N -> LOGGIA_BALCONY elevation lines, jumpable 1-tile Seine CANAL channels
 *   paired with BARGE_BRIDGE crossings, and 4 corner MARKET_AWNING bounce pads.
 * - Inner / Mid-Ring (gx=4..10, gz=4..10): Tactical cover pockets (CREPE_CART, CORNER_PILLAR,
 *   BISTRO_TERRACE, central WELLHEAD fountain, and 2 compact 1-tile METRO_PIT updraft vents).
 * - 4 Radial Cut-Through Lanes (gx=7, gz=7): Clean transitions between inner cover and outer circuit,
 *   with the North boulevard (gx=6..8, gz=0) framing the Eiffel Tower skyline dead-center.
 */
const PARIS_TILES: readonly (readonly GridTileCode[])[] = [
  // gx:  0   1   2   3   4   5   6   7   8   9  10  11  12  13  14
  /* 0 */ [W,  W,  W,  W,  S,  W,  C,  C,  C,  W,  S,  W,  W,  W,  W],
  /* 1 */ [W,  C,  C,  C,  S,  C,  C,  C,  C,  C,  S,  C,  C,  C,  W],
  /* 2 */ [W,  C,  M,  C,  B,  C,  F,  F,  F,  C,  B,  C,  M,  C,  W],
  /* 3 */ [W,  C,  C,  C,  C,  C,  F,  F,  F,  C,  C,  C,  C,  C,  W],
  /* 4 */ [W, US,  C,  C,  K,  F,  F,  P,  F,  F,  K,  C,  C, US,  W],
  /* 5 */ [W,  L,  C,  C,  F,  I,  F,  F,  F,  I,  F,  C,  C,  L,  W],
  /* 6 */ [C,  L,  C,  F,  F,  F,  F,  F,  F,  F,  F,  F,  C,  L,  C],
  /* 7 */ [C,  L,  C,  F,  F,  F,  F,  H,  F,  F,  F,  F,  C,  L,  C],
  /* 8 */ [C,  L,  C,  F,  F,  F,  F,  F,  F,  F,  F,  F,  C,  L,  C],
  /* 9 */ [W,  L,  C,  C,  F,  I,  F,  F,  F,  I,  F,  C,  C,  L,  W],
  /*10 */ [W, UN,  C,  C,  K,  F,  F,  P,  F,  F,  K,  C,  C, UN,  W],
  /*11 */ [W,  C,  C,  C,  C,  C,  F,  F,  F,  C,  C,  C,  C,  C,  W],
  /*12 */ [W,  C,  M,  C,  B,  C,  F,  F,  F,  C,  B,  C,  M,  C,  W],
  /*13 */ [W,  C,  C,  C,  S,  C,  C,  C,  C,  C,  S,  C,  C,  C,  W],
  /*14 */ [W,  W,  W,  W,  S,  W,  C,  C,  C,  W,  S,  W,  W,  W,  W],
];

const PARIS_PROPS: readonly WorldPropPlacement[] = [
  // 4 Belle Epoque boulevard & plaza chandelier lanterns
  { id: 'paris_chandelier_fountain', kind: 'chandelier', gx: 7, gz: 7, y: 5.4 },
  { id: 'paris_chandelier_west_lane', kind: 'chandelier', gx: 3, gz: 7, y: 5.0 },
  { id: 'paris_chandelier_east_lane', kind: 'chandelier', gx: 11, gz: 7, y: 5.0 },
  { id: 'paris_chandelier_north_boulevard', kind: 'chandelier', gx: 7, gz: 2, y: 5.0 },

  // 6 angled Parisian cafe mirror ricochet targets along radial lanes & circuit corners
  { id: 'paris_sign_nw_circuit', kind: 'guild_sign', gx: 3, gz: 3, y: 2.2, yaw: Math.PI * 0.25 },
  { id: 'paris_sign_ne_circuit', kind: 'guild_sign', gx: 11, gz: 3, y: 2.2, yaw: -Math.PI * 0.25 },
  { id: 'paris_sign_sw_circuit', kind: 'guild_sign', gx: 3, gz: 11, y: 2.2, yaw: -Math.PI * 0.25 },
  { id: 'paris_sign_se_circuit', kind: 'guild_sign', gx: 11, gz: 11, y: 2.2, yaw: Math.PI * 0.25 },
  { id: 'paris_sign_west_loggia', kind: 'guild_sign', gx: 2, gz: 6, y: 2.2, yaw: Math.PI * 0.5 },
  { id: 'paris_sign_east_loggia', kind: 'guild_sign', gx: 12, gz: 8, y: 2.2, yaw: -Math.PI * 0.5 },

  // 4 Montmartre Bronze Bells flanking the Metro updraft vents & balconies
  { id: 'paris_bell_metro_n', kind: 'bronze_bell', gx: 6, gz: 4, y: 1.9 },
  { id: 'paris_bell_metro_s', kind: 'bronze_bell', gx: 8, gz: 10, y: 1.9 },
  { id: 'paris_bell_balcony_w', kind: 'bronze_bell', gx: 1, gz: 7, y: 4.5 },
  { id: 'paris_bell_balcony_e', kind: 'bronze_bell', gx: 13, gz: 7, y: 4.5 },

  // 6 Champagne & Crepe Kegs (fizz_cooler) in cover pockets & outer circuit
  { id: 'paris_keg_nw_pocket', kind: 'fizz_cooler', gx: 5, gz: 4, y: 0.08 },
  { id: 'paris_keg_ne_pocket', kind: 'fizz_cooler', gx: 9, gz: 4, y: 0.08 },
  { id: 'paris_keg_sw_pocket', kind: 'fizz_cooler', gx: 5, gz: 10, y: 0.08 },
  { id: 'paris_keg_se_pocket', kind: 'fizz_cooler', gx: 9, gz: 10, y: 0.08 },
  { id: 'paris_keg_north_barge', kind: 'fizz_cooler', gx: 7, gz: 1, y: 0.0 },
  { id: 'paris_keg_south_barge', kind: 'fizz_cooler', gx: 7, gz: 13, y: 0.0 },
];

export const PARIS_MAP_BLUEPRINT: WorldGridBlueprint = {
  id: 'paris',
  title: 'PARIS',
  subtitle: 'PLACE MONTMARTRE & SEINE CIRCUIT',
  gridSize: PARIS_GRID_SIZE,
  tileSize: PARIS_TILE_SIZE,
  halfSize: PARIS_HALF_SIZE,
  tiles: PARIS_TILES,
  props: PARIS_PROPS,
  atmosphere: {
    skyColor: 0xe89b72,
    fogColor: 0xd99e82,
    fogDensity: 0.0068,
    sunColor: 0xffd89b,
    sunIntensity: 1.85,
    hemiSky: 0xffd2a6,
    hemiGround: 0x564663,
  },
  landmark: {
    name: 'Eiffel Tower & Montmartre Skyline',
    position: { x: 0, y: 0, z: -58 },
    flyInStart: { x: 16, y: 15, z: 24 },
    flyInLookAt: { x: 0, y: 11, z: -48 },
  },
  templateMetrics: {
    innerCoverRadius: 10.8,
    outerCircuitRadius: 21.6,
    jumpableChannelWidth: 3.6,
  },
};

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

function disableRaycast(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    child.raycast = NOOP_RAYCAST;
  });
}

function buildEiffelTower(): THREE.Group {
  const tower = new THREE.Group();
  tower.name = 'paris_eiffel_tower';

  const ironMat = new THREE.MeshLambertMaterial({
    color: 0x3b332d,
    emissive: 0x261a14,
    emissiveIntensity: 0.25,
  });
  const warmIronMat = new THREE.MeshLambertMaterial({
    color: 0x52453b,
    emissive: 0x6b3e1f,
    emissiveIntensity: 0.28,
  });
  const stoneMat = new THREE.MeshLambertMaterial({ color: 0xd9ccb4 });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffd782 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xfff0b8 });

  // Four stone foundation pedestals + curved lower lattice legs (y = 0..15m)
  const legSpread = 9.4;
  const legCorners: ReadonlyArray<[number, number]> = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];

  const pedestalGeo = new THREE.BoxGeometry(3.4, 2.2, 3.4);
  const lowerLegGeo = new THREE.BoxGeometry(2.1, 14.2, 2.1);
  const midLegGeo = new THREE.BoxGeometry(1.45, 14.0, 1.45);
  const strutGeo = new THREE.BoxGeometry(0.42, 6.2, 0.42);

  for (const [sx, sz] of legCorners) {
    const ped = new THREE.Mesh(pedestalGeo, stoneMat);
    ped.position.set(sx * legSpread, 1.1, sz * legSpread);
    tower.add(ped);

    // Lower swept leg leaning inward toward 1st deck
    const lowerLeg = new THREE.Mesh(lowerLegGeo, ironMat);
    lowerLeg.position.set(sx * 7.2, 7.6, sz * 7.2);
    lowerLeg.rotation.z = sx * 0.29;
    lowerLeg.rotation.x = -sz * 0.29;
    tower.add(lowerLeg);

    // Mid-tier leg leaning inward from 1st deck (y=14) to 2nd deck (y=28)
    const midLeg = new THREE.Mesh(midLegGeo, warmIronMat);
    midLeg.position.set(sx * 3.8, 20.8, sz * 3.8);
    midLeg.rotation.z = sx * 0.19;
    midLeg.rotation.x = -sz * 0.19;
    tower.add(midLeg);

    // Cross-brace accent strut
    const brace = new THREE.Mesh(strutGeo, warmIronMat);
    brace.position.set(sx * 5.2, 11.4, sz * 5.2);
    brace.rotation.z = -sx * 0.65;
    brace.rotation.x = sz * 0.65;
    tower.add(brace);
  }

  // Iconic base arches spanning the 4 faces between the lower legs
  const archSpanGeo = new THREE.BoxGeometry(11.6, 1.35, 1.2);
  for (const zSign of [-1, 1]) {
    const arch = new THREE.Mesh(archSpanGeo, warmIronMat);
    arch.position.set(0, 9.6, zSign * 6.4);
    tower.add(arch);
  }
  const archSpanSideGeo = new THREE.BoxGeometry(1.2, 1.35, 11.6);
  for (const xSign of [-1, 1]) {
    const arch = new THREE.Mesh(archSpanSideGeo, warmIronMat);
    arch.position.set(xSign * 6.4, 9.6, 0);
    tower.add(arch);
  }

  // 1st Observation Deck (y = 14.2m) + golden evening gallery band
  const deck1 = new THREE.Mesh(new THREE.BoxGeometry(12.2, 1.45, 12.2), ironMat);
  deck1.position.set(0, 14.2, 0);
  tower.add(deck1);

  const deck1Glow = new THREE.Mesh(new THREE.BoxGeometry(12.45, 0.36, 12.45), glowMat);
  deck1Glow.position.set(0, 14.55, 0);
  tower.add(deck1Glow);

  // 2nd Observation Deck (y = 27.6m) + golden gallery band
  const deck2 = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.2, 7.2), ironMat);
  deck2.position.set(0, 27.6, 0);
  tower.add(deck2);

  const deck2Glow = new THREE.Mesh(new THREE.BoxGeometry(7.45, 0.3, 7.45), glowMat);
  deck2Glow.position.set(0, 27.9, 0);
  tower.add(deck2Glow);

  // Upper Tapered Spire (y = 28..50m)
  const spireLower = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 2.55, 13.0, 4), warmIronMat);
  spireLower.position.set(0, 34.4, 0);
  spireLower.rotation.y = Math.PI * 0.25;
  tower.add(spireLower);

  const spireUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.18, 9.5, 4), ironMat);
  spireUpper.position.set(0, 45.2, 0);
  spireUpper.rotation.y = Math.PI * 0.25;
  tower.add(spireUpper);

  // 3rd Summit Platform (y = 50.2m) + Lantern Crown + Antenna Mast
  const summitDeck = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.9, 2.8), ironMat);
  summitDeck.position.set(0, 50.2, 0);
  tower.add(summitDeck);

  const lanternCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 1.6, 8), beaconMat);
  lanternCrown.position.set(0, 51.4, 0);
  tower.add(lanternCrown);

  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.22, 7.0, 6), ironMat);
  antenna.position.set(0, 55.6, 0);
  tower.add(antenna);

  const beaconTip = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), beaconMat);
  beaconTip.position.set(0, 59.2, 0);
  tower.add(beaconTip);

  return tower;
}

function buildParisianStreetlamp(
  x: number,
  z: number,
  postGeo: THREE.CylinderGeometry,
  baseGeo: THREE.CylinderGeometry,
  armGeo: THREE.BoxGeometry,
  lanternGeo: THREE.CylinderGeometry,
  capGeo: THREE.ConeGeometry,
  ironGreenMat: THREE.Material,
  lampGlowMat: THREE.Material
): THREE.Group {
  const lamp = new THREE.Group();
  lamp.position.set(x, 0, z);

  const base = new THREE.Mesh(baseGeo, ironGreenMat);
  base.position.y = 0.42;
  const post = new THREE.Mesh(postGeo, ironGreenMat);
  post.position.y = 2.05;
  const arm = new THREE.Mesh(armGeo, ironGreenMat);
  arm.position.y = 3.55;
  const lantern = new THREE.Mesh(lanternGeo, lampGlowMat);
  lantern.position.y = 3.92;
  const cap = new THREE.Mesh(capGeo, ironGreenMat);
  cap.position.y = 4.32;

  lamp.add(base, post, arm, lantern, cap);
  return lamp;
}

/**
 * Builds the iconic Parisian skyline & street-level landmark group:
 * - Towering Eiffel Tower lattice silhouette at (0, 0, -58) with warm evening deck lighting
 * - Distant Haussmann mansard skyline & Sacre-Coeur basilica dome silhouette
 * - Classic dark-green Morris/Wallace-style Parisian streetlamps
 * - Deep crimson & gold Parisian bistro awning banners & Seine stone parapet accents
 *
 * All meshes have raycast disabled so they act as pure atmospheric/architectural framing.
 */
export function createParisLandmarkGroup(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'paris_landmark_group';

  // 1. Towering Eiffel Tower Silhouette on the Northern Horizon
  const eiffel = buildEiffelTower();
  eiffel.position.set(0, 0, -58);
  root.add(eiffel);

  // 2. Distant Parisian Mansard Skyline & Sacre-Coeur Dome Silhouette
  const distantLimestoneMat = new THREE.MeshLambertMaterial({ color: 0xc8b49e });
  const distantMansardMat = new THREE.MeshLambertMaterial({ color: 0x45505c });
  const sacreCoeurMat = new THREE.MeshLambertMaterial({
    color: 0xf1e8dc,
    emissive: 0x5c4636,
    emissiveIntensity: 0.18,
  });

  const skylineBlocks: ReadonlyArray<{ x: number; z: number; w: number; h: number; d: number }> = [
    { x: -34, z: -48, w: 16, h: 12, d: 10 },
    { x: -18, z: -50, w: 12, h: 10.5, d: 9 },
    { x: 18, z: -50, w: 12, h: 11, d: 9 },
    { x: 34, z: -48, w: 16, h: 12.5, d: 10 },
    { x: -46, z: -26, w: 10, h: 11, d: 16 },
    { x: 46, z: -26, w: 10, h: 11.5, d: 16 },
  ];

  for (const blk of skylineBlocks) {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(blk.w, blk.h, blk.d),
      distantLimestoneMat
    );
    body.position.set(blk.x, blk.h * 0.5 - 0.6, blk.z);
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(blk.w + 0.4, 2.2, blk.d + 0.4),
      distantMansardMat
    );
    roof.position.set(blk.x, blk.h + 0.5, blk.z);
    root.add(body, roof);
  }

  // Sacre-Coeur White-Domed Basilica Silhouette on the distant NE Montmartre hill
  const basilica = new THREE.Group();
  basilica.name = 'paris_sacre_coeur_silhouette';
  basilica.position.set(44, 2.0, -46);
  const basilicaBase = new THREE.Mesh(new THREE.BoxGeometry(11, 7, 8), sacreCoeurMat);
  basilicaBase.position.y = 3.5;
  const mainDome = new THREE.Mesh(new THREE.SphereGeometry(3.1, 10, 8), sacreCoeurMat);
  mainDome.scale.set(1.0, 1.35, 1.0);
  mainDome.position.set(0, 8.6, 0);
  const sideDomeL = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 6), sacreCoeurMat);
  sideDomeL.scale.set(1.0, 1.25, 1.0);
  sideDomeL.position.set(-3.8, 7.6, 0);
  const sideDomeR = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 6), sacreCoeurMat);
  sideDomeR.scale.set(1.0, 1.25, 1.0);
  sideDomeR.position.set(3.8, 7.6, 0);
  basilica.add(basilicaBase, mainDome, sideDomeL, sideDomeR);
  root.add(basilica);

  // 3. Classic Dark-Green Morris / Wallace-Style Parisian Streetlamps
  const ironGreenMat = new THREE.MeshLambertMaterial({ color: 0x1b4332 });
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe49e });
  const postGeo = new THREE.CylinderGeometry(0.08, 0.11, 3.3, 8);
  const baseGeo = new THREE.CylinderGeometry(0.18, 0.26, 0.85, 8);
  const armGeo = new THREE.BoxGeometry(0.52, 0.1, 0.12);
  const lanternGeo = new THREE.CylinderGeometry(0.22, 0.15, 0.58, 6);
  const capGeo = new THREE.ConeGeometry(0.26, 0.28, 6);

  const lampPositions: ReadonlyArray<[number, number]> = [
    // Flanking the North Eiffel-view Boulevard gate
    [gridToWorldX(5.45), gridToWorldZ(0.4)],
    [gridToWorldX(8.55), gridToWorldZ(0.4)],
    // Flanking the South Boulevard gate
    [gridToWorldX(5.45), gridToWorldZ(13.6)],
    [gridToWorldX(8.55), gridToWorldZ(13.6)],
    // Flanking the West & East Radial Boulevard gates
    [gridToWorldX(0.4), gridToWorldZ(5.45)],
    [gridToWorldX(0.4), gridToWorldZ(8.55)],
    [gridToWorldX(13.6), gridToWorldZ(5.45)],
    [gridToWorldX(13.6), gridToWorldZ(8.55)],
  ];

  for (const [lx, lz] of lampPositions) {
    root.add(
      buildParisianStreetlamp(
        lx,
        lz,
        postGeo,
        baseGeo,
        armGeo,
        lanternGeo,
        capGeo,
        ironGreenMat,
        lampGlowMat
      )
    );
  }

  // 4. Parisian Bistro Crimson & Gold Valance Trim Banners framing the N/S Boulevard Gates
  const bistroCrimsonMat = new THREE.MeshLambertMaterial({ color: 0x8f1d2c });
  const bistroGoldMat = new THREE.MeshLambertMaterial({ color: 0xe6b84c });
  const bannerPositions: ReadonlyArray<{ x: number; z: number; rotY: number }> = [
    { x: gridToWorldX(5), z: gridToWorldZ(0.55), rotY: 0 },
    { x: gridToWorldX(9), z: gridToWorldZ(0.55), rotY: 0 },
    { x: gridToWorldX(5), z: gridToWorldZ(13.45), rotY: Math.PI },
    { x: gridToWorldX(9), z: gridToWorldZ(13.45), rotY: Math.PI },
  ];
  const valanceGeo = new THREE.BoxGeometry(3.2, 0.45, 0.36);
  const goldTrimGeo = new THREE.BoxGeometry(3.24, 0.08, 0.38);

  for (const bp of bannerPositions) {
    const banner = new THREE.Group();
    banner.position.set(bp.x, 3.1, bp.z);
    banner.rotation.y = bp.rotY;
    const cloth = new THREE.Mesh(valanceGeo, bistroCrimsonMat);
    const trim = new THREE.Mesh(goldTrimGeo, bistroGoldMat);
    trim.position.y = -0.22;
    banner.add(cloth, trim);
    root.add(banner);
  }

  // 5. Seine Stone Parapet & Dark-Green Bouquiniste Book-Box Accents along N/S Channels
  const parapetStoneMat = new THREE.MeshLambertMaterial({ color: 0xd8cbb4 });
  const parapetGeo = new THREE.BoxGeometry(0.42, 0.72, 3.2);
  const bookBoxGeo = new THREE.BoxGeometry(0.48, 0.34, 1.45);
  const channelCols = [4, 10];
  const channelRows = [0, 14];

  for (const gx of channelCols) {
    for (const gz of channelRows) {
      const cx = gridToWorldX(gx);
      const cz = gridToWorldZ(gz);
      for (const side of [-1, 1]) {
        const px = cx + side * (PARIS_TILE_SIZE * 0.5 + 0.16);
        const parapet = new THREE.Mesh(parapetGeo, parapetStoneMat);
        parapet.position.set(px, 0.36, cz);
        const bookBox = new THREE.Mesh(bookBoxGeo, ironGreenMat);
        bookBox.position.set(px, 0.88, cz);
        root.add(parapet, bookBox);
      }
    }
  }

  disableRaycast(root);
  return root;
}
