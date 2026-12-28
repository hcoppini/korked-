import * as THREE from 'three';
import { audioSynth } from '../../engine/audio/AudioSynth.js';
import { GameConfig } from '../config/GameConfig.js';
import { BotSteering, resolveColliderSet } from '../ai/BotSteering.js';
import type { ColliderSet } from '../types/WorldTypes.js';
import type {
  BotRole,
  CorkMode,
  DamageResult,
  HitMeta,
  ProjectileTarget,
  RunnerTactic,
} from '../types/CombatTypes.js';

export type ThermalHighlightState = 'none' | 'infrared' | 'locked';
export type BotHitMeta = HitMeta & { pierceArmor?: boolean };

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

export interface BotUpdateExtras {
  requestAttackToken?: (botId: string) => boolean;
  releaseAttackToken?: (botId: string) => void;
  playerElevatedCampTimer?: number;
  isClassicMode?: boolean;
  playerVelocity?: THREE.Vector3;
  onEnforcerSlam?: (origin: THREE.Vector3, isBoss: boolean) => void;
}

export interface BotSpawnOptions {
  role?: BotRole;
  isBoss?: boolean;
  id?: string;
  perchBounds?: THREE.Box3;
  isPassive?: boolean;
}

const MATTE_PLUMAGE_ROUGHNESS = 0.82;
const MATTE_PLUMAGE_METALNESS = 0.04;

interface PlumageMaterials {
  body: THREE.MeshStandardMaterial;
  head: THREE.MeshStandardMaterial;
  breast: THREE.MeshStandardMaterial;
  wing: THREE.MeshStandardMaterial;
  wingBar: THREE.MeshStandardMaterial;
  tail: THREE.MeshStandardMaterial;
  neck: THREE.MeshStandardMaterial;
  neckHighlight: THREE.MeshStandardMaterial;
  beak: THREE.MeshStandardMaterial;
  sneakerUpper: THREE.MeshStandardMaterial;
}

interface SharedBotAssets {
  bodyGeo: THREE.SphereGeometry;
  breastGeo: THREE.SphereGeometry;
  neckGeo: THREE.CylinderGeometry;
  neckHighlightGeo: THREE.TorusGeometry;
  headGeo: THREE.SphereGeometry;
  eyeGeo: THREE.SphereGeometry;
  pupilGeo: THREE.SphereGeometry;
  beakGeo: THREE.ConeGeometry;
  cereGeo: THREE.SphereGeometry;
  wingGeo: THREE.BoxGeometry;
  wingBarGeo: THREE.BoxGeometry;
  wingSmearGeo: THREE.BoxGeometry;
  tailGeo: THREE.BoxGeometry;
  tailBandGeo: THREE.BoxGeometry;
  thighGeo: THREE.CylinderGeometry;
  tarsusGeo: THREE.CylinderGeometry;
  sneakerMidsoleGeo: THREE.BoxGeometry;
  sneakerUpperGeo: THREE.BoxGeometry;
  sneakerToeCapGeo: THREE.BoxGeometry;
  helmetBodyGeo: THREE.CylinderGeometry;
  helmetRimGeo: THREE.TorusGeometry;
  helmetLabelGeo: THREE.CylinderGeometry;
  helmetLidGeo: THREE.CylinderGeometry;
  contactShadowGeo: THREE.PlaneGeometry;
  // Sniper: Brass ocular monocle scope geometries
  plagueLensGeo: THREE.CylinderGeometry;
  plagueLensRimGeo: THREE.TorusGeometry;
  sniperScopeHousingGeo: THREE.CylinderGeometry;
  sniperScopeGlintGeo: THREE.OctahedronGeometry;
  popgunBarrelGeo: THREE.CylinderGeometry;
  popgunGripGeo: THREE.CylinderGeometry;
  popgunRingGeo: THREE.CylinderGeometry;
  popgunCorkGeo: THREE.CylinderGeometry;
  muzzleGlowGeo: THREE.TorusGeometry;
  toothpickShaftGeo: THREE.ConeGeometry;
  toothpickBandGeo: THREE.CylinderGeometry;
  oliveGeo: THREE.SphereGeometry;
  bottleLabelGeo: THREE.CylinderGeometry;
  sniperBarrelGeo: THREE.CylinderGeometry;
  sniperLaserGeo: THREE.CylinderGeometry;
  hitProxyGeo: THREE.CylinderGeometry;
  headHitboxGeo: THREE.SphereGeometry;
  // Role-differentiated plumage palettes
  plumage: {
    basic: PlumageMaterials;
    runner: PlumageMaterials;
    lobber: PlumageMaterials;
    enforcer: PlumageMaterials;
    sniper: PlumageMaterials;
  };
  // Sniper ocular scope & barrel materials
  plagueLensMat: THREE.MeshBasicMaterial;
  plagueBrassMat: THREE.MeshStandardMaterial;
  sniperBarrelMat: THREE.MeshStandardMaterial;
  sniperGlintMat: THREE.MeshBasicMaterial;
  // Shared anatomy, sneakers, helmet & weapon materials
  eyeMat: THREE.MeshBasicMaterial;
  pupilMat: THREE.MeshBasicMaterial;
  cereMat: THREE.MeshStandardMaterial;
  wingSmearMat: THREE.MeshStandardMaterial;
  tailBandMat: THREE.MeshStandardMaterial;
  legSkinMat: THREE.MeshStandardMaterial;
  sneakerRubberMat: THREE.MeshStandardMaterial;
  helmetMetalMat: THREE.MeshStandardMaterial;
  helmetLabelMat: THREE.MeshStandardMaterial;
  helmetDarkMat: THREE.MeshStandardMaterial;
  contactShadowMat: THREE.MeshBasicMaterial;
  baseSilhouetteRimMat: THREE.MeshBasicMaterial;
  popgunMat: THREE.MeshStandardMaterial;
  popgunRingMat: THREE.MeshStandardMaterial;
  popgunCorkMat: THREE.MeshStandardMaterial;
  toothpickMat: THREE.MeshStandardMaterial;
  toothpickBandMat: THREE.MeshStandardMaterial;
  oliveMat: THREE.MeshStandardMaterial;
  bottleLabelMat: THREE.MeshStandardMaterial;
  hitProxyMat: THREE.MeshBasicMaterial;
  // Shared Prada Infrared & Railgun Lock thermal materials
  thermalBodyMat: THREE.MeshStandardMaterial;
  thermalWingMat: THREE.MeshStandardMaterial;
  thermalAccentMat: THREE.MeshStandardMaterial;
  thermalRimMat: THREE.MeshBasicMaterial;
  lockedBodyMat: THREE.MeshStandardMaterial;
  lockedWingMat: THREE.MeshStandardMaterial;
  lockedAccentMat: THREE.MeshStandardMaterial;
  lockedRimMat: THREE.MeshBasicMaterial;
  carbonatedRimMat: THREE.MeshBasicMaterial;
}

let sharedAssets: SharedBotAssets | null = null;

function createMattePlumageMaterial(
  params: THREE.MeshStandardMaterialParameters
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    roughness: MATTE_PLUMAGE_ROUGHNESS,
    metalness: MATTE_PLUMAGE_METALNESS,
    ...params,
  });
}

function createPlumageMaterials(spec: {
  body: THREE.MeshStandardMaterialParameters;
  head: THREE.MeshStandardMaterialParameters;
  breast: THREE.MeshStandardMaterialParameters;
  wing: THREE.MeshStandardMaterialParameters;
  wingBar: THREE.MeshStandardMaterialParameters;
  tail: THREE.MeshStandardMaterialParameters;
  neck: THREE.MeshStandardMaterialParameters;
  neckHighlight: THREE.MeshStandardMaterialParameters;
  beak: THREE.MeshStandardMaterialParameters;
  sneakerUpper: THREE.MeshStandardMaterialParameters;
}): PlumageMaterials {
  return {
    body: createMattePlumageMaterial(spec.body),
    head: createMattePlumageMaterial(spec.head),
    breast: createMattePlumageMaterial(spec.breast),
    wing: createMattePlumageMaterial(spec.wing),
    wingBar: createMattePlumageMaterial(spec.wingBar),
    tail: createMattePlumageMaterial(spec.tail),
    neck: createMattePlumageMaterial(spec.neck),
    neckHighlight: createMattePlumageMaterial(spec.neckHighlight),
    beak: createMattePlumageMaterial(spec.beak),
    sneakerUpper: createMattePlumageMaterial({ roughness: 0.72, ...spec.sneakerUpper }),
  };
}

function createContactShadowMaterial(): THREE.MeshBasicMaterial {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
      grad.addColorStop(0.0, 'rgba(9, 13, 20, 0.56)');
      grad.addColorStop(0.55, 'rgba(9, 13, 20, 0.28)');
      grad.addColorStop(1.0, 'rgba(9, 13, 20, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(canvas);
      tex.needsUpdate = true;
      return new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
    }
  }
  return new THREE.MeshBasicMaterial({
    color: 0x090d14,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
}

function getSharedAssets(): SharedBotAssets {
  if (sharedAssets !== null) {
    return sharedAssets;
  }

  const bodyGeo = new THREE.SphereGeometry(0.36, 8, 7);
  bodyGeo.scale(1.0, 1.24, 1.38);

  const breastGeo = new THREE.SphereGeometry(0.24, 7, 6);
  breastGeo.scale(0.95, 1.15, 0.72);

  const neckGeo = new THREE.CylinderGeometry(0.21, 0.26, 0.22, 8);
  const neckHighlightGeo = new THREE.TorusGeometry(0.225, 0.028, 6, 12);
  neckHighlightGeo.rotateX(Math.PI / 2);

  const headGeo = new THREE.SphereGeometry(0.22, 7, 7);
  const eyeGeo = new THREE.SphereGeometry(0.068, 6, 6);
  const pupilGeo = new THREE.SphereGeometry(0.035, 5, 5);

  const beakGeo = new THREE.ConeGeometry(0.068, 0.20, 5);
  beakGeo.rotateX(Math.PI / 2);

  const cereGeo = new THREE.SphereGeometry(0.044, 6, 5);
  cereGeo.scale(1.12, 0.72, 0.85);

  const wingGeo = new THREE.BoxGeometry(0.10, 0.34, 0.50);
  const wingBarGeo = new THREE.BoxGeometry(0.114, 0.29, 0.052);
  const wingSmearGeo = new THREE.BoxGeometry(0.112, 0.14, 0.16);
  const tailGeo = new THREE.BoxGeometry(0.28, 0.06, 0.36);
  const tailBandGeo = new THREE.BoxGeometry(0.288, 0.066, 0.10);

  // Articulated legs & chunky stylized street sneakers
  const thighGeo = new THREE.CylinderGeometry(0.048, 0.032, 0.10, 6);
  const tarsusGeo = new THREE.CylinderGeometry(0.020, 0.018, 0.11, 6);
  const sneakerMidsoleGeo = new THREE.BoxGeometry(0.092, 0.038, 0.168);
  const sneakerUpperGeo = new THREE.BoxGeometry(0.084, 0.056, 0.136);
  const sneakerToeCapGeo = new THREE.BoxGeometry(0.082, 0.036, 0.052);

  // Enforcer crushed tin-can helmet geometries
  const helmetBodyGeo = new THREE.CylinderGeometry(0.245, 0.235, 0.22, 10);
  helmetBodyGeo.scale(1.06, 1.0, 0.94);
  const helmetRimGeo = new THREE.TorusGeometry(0.24, 0.022, 6, 12);
  helmetRimGeo.rotateX(Math.PI / 2);
  const helmetLabelGeo = new THREE.CylinderGeometry(0.252, 0.246, 0.105, 10, 1, true);
  helmetLabelGeo.scale(1.06, 1.0, 0.94);
  const helmetLidGeo = new THREE.CylinderGeometry(0.21, 0.23, 0.026, 10);
  helmetLidGeo.scale(1.06, 1.0, 0.94);

  const contactShadowGeo = new THREE.PlaneGeometry(1.18, 1.18);
  contactShadowGeo.rotateX(-Math.PI / 2);

  // Sniper: Brass ocular monocle scope
  const plagueLensGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.028, 12);
  plagueLensGeo.rotateX(Math.PI / 2);
  const plagueLensRimGeo = new THREE.TorusGeometry(0.070, 0.012, 6, 12);
  const sniperScopeHousingGeo = new THREE.CylinderGeometry(0.044, 0.044, 0.15, 8);
  sniperScopeHousingGeo.rotateX(Math.PI / 2);
  const sniperScopeGlintGeo = new THREE.OctahedronGeometry(0.070, 0);

  const popgunBarrelGeo = new THREE.CylinderGeometry(0.032, 0.036, 0.14, 8);
  popgunBarrelGeo.rotateX(Math.PI / 2);
  const popgunGripGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.24, 8);
  popgunGripGeo.rotateX(Math.PI / 2);
  const bottleLabelGeo = new THREE.CylinderGeometry(0.071, 0.071, 0.12, 8);
  bottleLabelGeo.rotateX(Math.PI / 2);
  const popgunRingGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.05, 8);
  popgunRingGeo.rotateX(Math.PI / 2);
  const popgunCorkGeo = new THREE.CylinderGeometry(0.028, 0.024, 0.075, 7);
  popgunCorkGeo.rotateX(Math.PI / 2);
  const muzzleGlowGeo = new THREE.TorusGeometry(0.065, 0.018, 6, 12);

  const toothpickShaftGeo = new THREE.ConeGeometry(0.032, 0.62, 6);
  toothpickShaftGeo.rotateX(Math.PI / 2);
  const toothpickBandGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.06, 6);
  toothpickBandGeo.rotateX(Math.PI / 2);
  const oliveGeo = new THREE.SphereGeometry(0.052, 7, 6);
  oliveGeo.scale(1.0, 1.0, 1.28);
  const sniperBarrelGeo = new THREE.CylinderGeometry(0.024, 0.030, 0.42, 8);
  sniperBarrelGeo.rotateX(Math.PI / 2);
  const sniperLaserGeo = new THREE.CylinderGeometry(0.026, 0.026, 1.0, 6);
  sniperLaserGeo.rotateX(Math.PI / 2);
  sniperLaserGeo.translate(0, 0, 0.5);
  const hitProxyGeo = new THREE.CylinderGeometry(
    GameConfig.combat.botRadius,
    GameConfig.combat.botRadius,
    0.80,
    8
  );
  const headHitboxGeo = new THREE.SphereGeometry(0.32, 8, 7);

  // Authentic urban gray plaza pigeons (basic & runner flock)
  const basicPlumage = createPlumageMaterials({
    body: { color: 0x7c8590 },
    head: { color: 0x68717c },
    breast: { color: 0x9aa3ae },
    wing: { color: 0x7c8590 },
    wingBar: { color: 0x2f353d },
    tail: { color: 0x68717c },
    neck: { color: 0x3f7d6b, emissive: 0x1e473c, emissiveIntensity: 0.16 },
    neckHighlight: { color: 0x6b4c7a, emissive: 0x3b2647, emissiveIntensity: 0.16 },
    beak: { color: 0x2f353d },
    sneakerUpper: { color: 0xe11d48 },
  });

  const runnerPlumage = createPlumageMaterials({
    body: { color: 0x68717c },
    head: { color: 0x57606b },
    breast: { color: 0x8c95a0 },
    wing: { color: 0x7c8590 },
    wingBar: { color: 0x2f353d },
    tail: { color: 0x57606b },
    neck: { color: 0x3f7d6b, emissive: 0x1e473c, emissiveIntensity: 0.18 },
    neckHighlight: { color: 0x6b4c7a, emissive: 0x3b2647, emissiveIntensity: 0.18 },
    beak: { color: 0x2f353d },
    sneakerUpper: { color: 0xf97316 },
  });

  // Crisp bright white v2 shotgunner pigeons (high combat readability against gray flock)
  const lobberPlumage = createPlumageMaterials({
    body: { color: 0xf4f6f8 },
    head: { color: 0xffffff },
    breast: { color: 0xf8fafc },
    wing: { color: 0xdfe4ea },
    wingBar: { color: 0xc84b31 },
    tail: { color: 0xe2e8f0 },
    neck: { color: 0xd97706, emissive: 0x92400e, emissiveIntensity: 0.18 },
    neckHighlight: { color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.16 },
    beak: { color: 0x475569 },
    sneakerUpper: { color: 0xdc2626 },
  });

  const enforcerPlumage = createPlumageMaterials({
    body: { color: 0x334155 },
    head: { color: 0x1e293b },
    breast: { color: 0xe2e8f0 },
    wing: { color: 0x475569 },
    wingBar: { color: 0x0f172a },
    tail: { color: 0x1e293b },
    neck: { color: 0x7e22ce, emissive: 0x3b0764, emissiveIntensity: 0.26 },
    neckHighlight: { color: 0x10b981, emissive: 0x065f46, emissiveIntensity: 0.28 },
    beak: { color: 0x334155 },
    sneakerUpper: { color: 0x10b981 },
  });

  const sniperPlumage = createPlumageMaterials({
    body: { color: 0x0f172a },
    head: { color: 0x020617 },
    breast: { color: 0x1e3a8a },
    wing: { color: 0x1e293b },
    wingBar: { color: 0x020617 },
    tail: { color: 0x020617 },
    neck: { color: 0x1d4ed8, emissive: 0x1e3a8a, emissiveIntensity: 0.24 },
    neckHighlight: { color: 0x38bdf8, emissive: 0x0c4a6e, emissiveIntensity: 0.26 },
    beak: { color: 0x0f172a },
    sneakerUpper: { color: 0x38bdf8 },
  });

  sharedAssets = {
    bodyGeo,
    breastGeo,
    neckGeo,
    neckHighlightGeo,
    headGeo,
    eyeGeo,
    pupilGeo,
    beakGeo,
    cereGeo,
    wingGeo,
    wingBarGeo,
    wingSmearGeo,
    tailGeo,
    tailBandGeo,
    thighGeo,
    tarsusGeo,
    sneakerMidsoleGeo,
    sneakerUpperGeo,
    sneakerToeCapGeo,
    helmetBodyGeo,
    helmetRimGeo,
    helmetLabelGeo,
    helmetLidGeo,
    contactShadowGeo,
    plagueLensGeo,
    plagueLensRimGeo,
    sniperScopeHousingGeo,
    sniperScopeGlintGeo,
    popgunBarrelGeo,
    popgunGripGeo,
    popgunRingGeo,
    popgunCorkGeo,
    muzzleGlowGeo,
    toothpickShaftGeo,
    toothpickBandGeo,
    oliveGeo,
    bottleLabelGeo,
    sniperBarrelGeo,
    sniperLaserGeo,
    hitProxyGeo,
    headHitboxGeo,
    plumage: {
      basic: basicPlumage,
      runner: runnerPlumage,
      lobber: lobberPlumage,
      enforcer: enforcerPlumage,
      sniper: sniperPlumage,
    },
    plagueLensMat: new THREE.MeshBasicMaterial({ color: 0x090d16 }),
    plagueBrassMat: new THREE.MeshStandardMaterial({
      color: 0xd97706,
      emissive: 0x78350f,
      emissiveIntensity: 0.3,
      roughness: 0.38,
      metalness: 0.55,
    }),
    sniperBarrelMat: new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0x0f172a,
      emissiveIntensity: 0.2,
      roughness: 0.42,
      metalness: 0.48,
    }),
    sniperGlintMat: new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      toneMapped: false,
    }),
    eyeMat: new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
    pupilMat: new THREE.MeshBasicMaterial({ color: 0x111111 }),
    cereMat: createMattePlumageMaterial({ color: 0xece4d4 }),
    wingSmearMat: createMattePlumageMaterial({ color: 0xe5e7eb }),
    tailBandMat: createMattePlumageMaterial({ color: 0x2f353d }),
    legSkinMat: createMattePlumageMaterial({ color: 0xe87a5d }),
    sneakerRubberMat: new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.78,
      metalness: 0.04,
    }),
    helmetMetalMat: new THREE.MeshStandardMaterial({
      color: 0xb8c2cc,
      roughness: 0.36,
      metalness: 0.76,
    }),
    helmetLabelMat: new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.78,
      metalness: 0.04,
    }),
    helmetDarkMat: new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.55,
      metalness: 0.45,
    }),
    contactShadowMat: createContactShadowMaterial(),
    baseSilhouetteRimMat: new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    }),
    popgunMat: createMattePlumageMaterial({
      color: 0x1e5631,
      emissive: 0x10b981,
      emissiveIntensity: 0.35,
    }),
    popgunRingMat: new THREE.MeshStandardMaterial({
      color: 0xf1c40f,
      roughness: 0.4,
      metalness: 0.45,
    }),
    popgunCorkMat: createMattePlumageMaterial({ color: GameConfig.colors.cork }),
    toothpickMat: createMattePlumageMaterial({ color: GameConfig.colors.toothpick }),
    toothpickBandMat: createMattePlumageMaterial({ color: 0xe74c3c }),
    oliveMat: createMattePlumageMaterial({ color: 0x6b8e23 }),
    bottleLabelMat: createMattePlumageMaterial({ color: 0xf7ebd2 }),
    hitProxyMat: new THREE.MeshBasicMaterial({ visible: false }),
    thermalBodyMat: createMattePlumageMaterial({
      color: 0xff4d2e,
      emissive: 0xff2400,
      emissiveIntensity: 1.05,
    }),
    thermalWingMat: createMattePlumageMaterial({
      color: 0xff7a1a,
      emissive: 0xd93800,
      emissiveIntensity: 0.9,
    }),
    thermalAccentMat: createMattePlumageMaterial({
      color: 0xffbe2e,
      emissive: 0xf97316,
      emissiveIntensity: 0.85,
    }),
    thermalRimMat: new THREE.MeshBasicMaterial({
      color: 0xffae34,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    }),
    lockedBodyMat: createMattePlumageMaterial({
      color: 0xffd32a,
      emissive: 0xff5500,
      emissiveIntensity: 1.45,
    }),
    lockedWingMat: createMattePlumageMaterial({
      color: 0xff3b1f,
      emissive: 0xff2200,
      emissiveIntensity: 1.35,
    }),
    lockedAccentMat: createMattePlumageMaterial({
      color: 0xfff066,
      emissive: 0xffb703,
      emissiveIntensity: 1.35,
    }),
    lockedRimMat: new THREE.MeshBasicMaterial({
      color: 0xfff066,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
    }),
    carbonatedRimMat: new THREE.MeshBasicMaterial({
      color: 0xbef264,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
  };

  return sharedAssets;
}

// Module-level zero-allocation scratch objects
const _losRaycaster = new THREE.Raycaster();
const _losHits: THREE.Intersection[] = [];
const _losOrigin = new THREE.Vector3();
const _losTarget = new THREE.Vector3();
const _losDir = new THREE.Vector3();
const _desiredMuzzle = new THREE.Vector3();
const _muzzleDir = new THREE.Vector3();
const _safeMuzzle = new THREE.Vector3();
const _shootDir = new THREE.Vector3();
const _fanDir = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _botForwardXZ = new THREE.Vector3();

const RUNNER_TACTIC_CYCLE: readonly RunnerTactic[] = [
  'chaser', 'interceptor', 'pincer',
  'chaser', 'interceptor', 'pincer',
  'chaser', 'interceptor', 'pincer',
  'chaser', 'interceptor', 'pincer',
  'chaser', 'interceptor', 'pincer',
  'chaser', 'interceptor', 'pincer',
  'chaser', 'interceptor',
];

function isFloorObject(obj: THREE.Object3D): boolean {
  let curr: THREE.Object3D | null = obj;
  while (curr !== null) {
    if (curr.userData?.isFloor === true) {
      return true;
    }
    curr = curr.parent;
  }
  return false;
}

export class Bot {
  private static nextId: number = 1;

  public readonly id: string;
  public readonly role: BotRole;
  public readonly isBoss: boolean;
  public readonly isPassive: boolean;
  public mesh: THREE.Group;
  public isDead: boolean = false;
  public hp: number;
  public maxHp: number;
  private readonly initialFeathers: number;
  public position: THREE.Vector3;
  public isRushing: boolean = false;
  private _isCarbonated: boolean = false;
  private decoyTarget: THREE.Vector3 | null = null;
  private freezeTimer: number = 0;
  private hpFlashTimer: number = 0;

  private velocity: THREE.Vector3 = new THREE.Vector3();
  private verticalVel: number = 0;
  private scene: THREE.Scene;
  private legacyOnShoot: ((pos: THREE.Vector3, dir: THREE.Vector3) => void) | undefined;
  private steering: BotSteering;
  private initialSpawnResolved: boolean = false;
  private readonly flankRole: number;
  private readonly runnerTactic: RunnerTactic;
  private readonly runnerMoveSpeed: number;
  private readonly interceptLeadDist: number;
  private readonly pincerSign: number;
  private readonly pincerAngleRad: number;
  private readonly perchBounds: THREE.Box3 | null;

  // Wing-Pounce state (Runners)
  private isPouncingWindup: boolean = false;
  private pounceWindupTimer: number = 0;
  private isPouncingAirborne: boolean = false;
  private pounceCooldownTimer: number = 0;
  private pounceVelX: number = 0;
  private pounceVelZ: number = 0;
  private readonly pounceTarget: THREE.Vector3 = new THREE.Vector3();

  // Enforcer Ground Fizz-Wave Slam state
  private isSlamWindingUp: boolean = false;
  private slamWindupTimer: number = 0;
  private slamCooldownTimer: number = 0.9 + Math.random() * 0.7;

  // Sniper Gull Laser state
  private sniperAimLocked: boolean = false;
  private sniperLaserMesh: THREE.Mesh | null = null;
  private sniperLaserMat: THREE.MeshBasicMaterial | null = null;

  // Combat & Telegraph state
  private hasCork: boolean = true;
  private hasHelmet: boolean = false;
  private rushTimer: number = 0;
  private shootCooldown: number;
  private reloadTimer: number = 0;
  private meleeCooldownTimer: number = 0;
  private meleeWindupTimer: number = 0;
  private isMeleeWindingUp: boolean = false;
  private isWindingUp: boolean = false;
  private windupTimer: number = 0;
  private hasAttackToken: boolean = false;
  private releaseTokenFn: ((botId: string) => void) | null = null;
  private readonly lockedAimTarget: THREE.Vector3 = new THREE.Vector3();
  private hasLineOfSight: boolean = false;
  private losCheckTimer: number = 0;

  // Animation state
  private walkPhase: number = Math.random() * Math.PI * 2;
  private stabTimer: number = 0;
  private flinchTimer: number = 0;
  private blinkTimer: number = 1.4 + Math.random() * 2.4;
  private blinkDuration: number = 0;
  private spotReactTimer: number = 0;
  private wasInSight: boolean = false;
  private outOfSightTimer: number = 10;
  private readonly voicePitch: number = 0.82 + Math.random() * 0.36;

  // Mesh hierarchy & per-instance telegraph material
  private visualRoot!: THREE.Group;
  private headMesh!: THREE.Mesh;
  private iceBlockGeo!: THREE.OctahedronGeometry;
  private iceBlockMat!: THREE.MeshLambertMaterial;
  private iceBlockMesh!: THREE.Mesh;
  private hpBarGroup!: THREE.Group;
  private hpBarBgGeo!: THREE.PlaneGeometry;
  private hpBarFillGeo!: THREE.PlaneGeometry;
  private hpBarBgMat!: THREE.MeshBasicMaterial;
  private hpBarFillMat!: THREE.MeshBasicMaterial;
  private hpBarBgMesh!: THREE.Mesh;
  private hpBarFillMesh!: THREE.Mesh;
  private hpBarTickGeo: THREE.PlaneGeometry | null = null;
  private hpBarTickMat: THREE.MeshBasicMaterial | null = null;
  private hpBarTickMeshes: THREE.Mesh[] = [];
  private eyeMeshes: THREE.Mesh[] = [];
  private browMeshes: THREE.Mesh[] = [];
  private wingLeftPivot!: THREE.Group;
  private wingRightPivot!: THREE.Group;
  private legLeftPivot!: THREE.Group;
  private legRightPivot!: THREE.Group;
  private helmetGroup: THREE.Group | null = null;
  private popgunGroup!: THREE.Group;
  private popgunCorkMesh!: THREE.Mesh;
  private toothpickGroup!: THREE.Group;
  private muzzleRingMat!: THREE.MeshStandardMaterial;
  private lobberBottleMat: THREE.MeshStandardMaterial | null = null;
  private sniperGlintMesh: THREE.Mesh | null = null;
  private thermalHighlight: ThermalHighlightState = 'none';
  private readonly thermalEntries: Array<{
    mesh: THREE.Mesh;
    baseMat: THREE.Material;
    slot: 'body' | 'wing' | 'accent';
  }> = [];
  private readonly thermalRimMeshes: Array<{
    mesh: THREE.Mesh;
    baseScale: number;
    highlightScale: number;
  }> = [];

  private cachedTarget: ProjectileTarget;

  constructor(scene: THREE.Scene, spawnPos: THREE.Vector3, idOrOpts?: string | BotSpawnOptions);
  constructor(
    startPos: THREE.Vector3,
    scene: THREE.Scene,
    onBotShoot: (pos: THREE.Vector3, dir: THREE.Vector3) => void,
    id?: string
  );
  constructor(
    sceneOrStartPos: THREE.Scene | THREE.Vector3,
    spawnPosOrScene: THREE.Vector3 | THREE.Scene,
    idOrOnBotShoot?: string | ((pos: THREE.Vector3, dir: THREE.Vector3) => void) | BotSpawnOptions,
    maybeId?: string
  ) {
    if (sceneOrStartPos instanceof THREE.Vector3) {
      this.position = sceneOrStartPos.clone();
      this.scene = spawnPosOrScene as THREE.Scene;
      this.legacyOnShoot = typeof idOrOnBotShoot === 'function' ? idOrOnBotShoot : undefined;
      this.id = typeof maybeId === 'string' ? maybeId : `bot_${Bot.nextId++}`;
      this.role = 'lobber';
      this.isBoss = false;
      this.isPassive = false;
      this.perchBounds = null;
    } else {
      this.scene = sceneOrStartPos;
      this.position = (spawnPosOrScene as THREE.Vector3).clone();
      this.legacyOnShoot = undefined;
      if (typeof idOrOnBotShoot === 'object' && idOrOnBotShoot !== null) {
        this.role = idOrOnBotShoot.role ?? 'runner';
        this.isBoss = Boolean(idOrOnBotShoot.isBoss);
        this.isPassive = Boolean(idOrOnBotShoot.isPassive);
        this.id = idOrOnBotShoot.id ?? `bot_${Bot.nextId++}`;
        this.perchBounds = idOrOnBotShoot.perchBounds ? idOrOnBotShoot.perchBounds.clone() : null;
      } else {
        this.role = 'runner';
        this.isBoss = false;
        this.isPassive = false;
        this.id = typeof idOrOnBotShoot === 'string' ? idOrOnBotShoot : `bot_${Bot.nextId++}`;
        this.perchBounds = null;
      }
    }

    if (this.isPassive) {
      this.maxHp = 60;
      this.initialFeathers = 1;
      this.hasHelmet = false;
      this.hasCork = false;
      this.isRushing = false;
    } else if (this.role === 'enforcer') {
      this.maxHp = this.isBoss ? 220 : 150;
      this.initialFeathers = this.isBoss ? 4 : 3;
      this.hasHelmet = true;
      this.hasCork = false;
      this.isRushing = true;
    } else if (this.role === 'sniper') {
      this.maxHp = 80;
      this.initialFeathers = 2;
      this.hasCork = true;
      this.isRushing = false;
    } else if (this.role === 'lobber') {
      this.maxHp = 80;
      this.initialFeathers = 2;
      this.hasCork = true;
      this.isRushing = false;
    } else {
      this.maxHp = 60;
      this.initialFeathers = 1;
      this.hasCork = false;
      this.isRushing = true;
    }
    this.hp = this.maxHp;

    const seq = Bot.nextId;
    this.runnerTactic = RUNNER_TACTIC_CYCLE[seq % RUNNER_TACTIC_CYCLE.length];
    this.runnerMoveSpeed =
      GameConfig.bots.runnerSpeedMin +
      Math.random() * (GameConfig.bots.runnerSpeedMax - GameConfig.bots.runnerSpeedMin);
    this.interceptLeadDist = 4.0 + Math.random() * 2.0;
    this.pincerSign = seq % 2 === 0 ? 1 : -1;
    this.pincerAngleRad = THREE.MathUtils.degToRad(35 + Math.random() * 15);

    this.shootCooldown =
      this.role === 'sniper' ? 0.7 + Math.random() * 0.55 : 0.55 + Math.random() * 0.55;
    this.flankRole = Bot.nextId + Math.floor(Math.random() * 4);
    this.steering = new BotSteering(Math.random());

    this.mesh = this.buildPigeonMesh();
    this.mesh.position.copy(this.position);
    if (!this.isPassive) {
      if (this.role === 'enforcer') {
        if (this.isBoss) {
          this.mesh.scale.set(1.78, 1.46, 1.66);
        } else {
          this.mesh.scale.set(1.48, 1.22, 1.38);
        }
      } else if (this.role === 'runner') {
        this.mesh.scale.set(0.86, 0.88, 0.98);
      } else if (this.role === 'sniper') {
        this.mesh.scale.set(0.92, 1.08, 0.94);
      }
    }
    this.updateWeaponVisuals();
    const barScale =
      !this.isPassive && this.role === 'enforcer'
        ? this.isBoss
          ? 1.35
          : 1.18
        : 1.0;
    this.hpBarGroup.scale.set(
      barScale / this.mesh.scale.x,
      barScale / this.mesh.scale.y,
      barScale / this.mesh.scale.z
    );
    this.scene.add(this.mesh);

    this.cachedTarget = {
      id: this.id,
      role: this.role,
      mesh: this.mesh,
      getTargetCenter: (out: THREE.Vector3): THREE.Vector3 => {
        const yOff = this.role === 'enforcer' ? 0.9 : 0.75;
        return out.set(this.position.x, this.position.y + yOff, this.position.z);
      },
      isAlive: (): boolean => !this.isDead,
      onHit: (
        isRicochet: boolean,
        _hitPoint: THREE.Vector3,
        _bounceCount: number,
        meta?: BotHitMeta
      ): DamageResult => {
        // When meta?.damage is provided (e.g. CorkProjectile rebound + headshot calc),
        // use it directly so multipliers are never double-applied.
        let resolvedDamage: number;
        if (meta?.damage !== undefined) {
          resolvedDamage = meta.damage;
        } else {
          const baseDamage =
            meta?.isParried || meta?.mode === 'railgun' ? 100 : 35;
          resolvedDamage = meta?.isHeadshot ? baseDamage * 2.0 : baseDamage;
        }
        return this.applyDamage(resolvedDamage, isRicochet, meta);
      },
    };
  }

  private getRolePlumage(assets: SharedBotAssets): PlumageMaterials {
    if (this.isPassive) {
      return assets.plumage.basic;
    }
    switch (this.role) {
      case 'runner':
        return assets.plumage.runner;
      case 'lobber':
        return assets.plumage.lobber;
      case 'enforcer':
        return assets.plumage.enforcer;
      case 'sniper':
        return assets.plumage.sniper;
      default:
        return assets.plumage.basic;
    }
  }

  private buildPigeonMesh(): THREE.Group {
    const assets = getSharedAssets();
    const plumage = this.getRolePlumage(assets);
    const activeRole = this.isPassive ? 'basic' : this.role;
    const root = new THREE.Group();
    root.name = this.id;

    this.visualRoot = new THREE.Group();
    root.add(this.visualRoot);

    const contactShadow = new THREE.Mesh(assets.contactShadowGeo, assets.contactShadowMat);
    contactShadow.position.set(0, 0.015, 0.02);
    if (activeRole === 'enforcer') {
      contactShadow.scale.setScalar(1.32);
    }
    contactShadow.castShadow = false;
    contactShadow.receiveShadow = false;
    contactShadow.raycast = NOOP_RAYCAST;
    contactShadow.renderOrder = 1;
    root.add(contactShadow);

    const hitProxy = new THREE.Mesh(assets.hitProxyGeo, assets.hitProxyMat);
    hitProxy.name = 'bot_hitbox';
    hitProxy.position.set(0, 0.41, 0);
    hitProxy.castShadow = false;
    hitProxy.receiveShadow = false;
    root.add(hitProxy);

    // 1. Torso + Breast patch (differentiated by plumage color + silhouette)
    const body = new THREE.Mesh(assets.bodyGeo, plumage.body);
    body.position.set(0, 0.48, 0);
    if (activeRole === 'runner') {
      body.scale.set(0.90, 0.96, 1.08);
    } else if (activeRole === 'enforcer') {
      body.scale.set(1.34, 1.12, 1.18);
    }
    body.castShadow = true;
    this.registerThermalMesh(body, plumage.body, 'body');
    const bodyRim = new THREE.Mesh(assets.bodyGeo, assets.baseSilhouetteRimMat);
    bodyRim.scale.setScalar(1.045);
    bodyRim.visible = true;
    bodyRim.castShadow = false;
    bodyRim.receiveShadow = false;
    bodyRim.raycast = NOOP_RAYCAST;
    body.add(bodyRim);
    this.thermalRimMeshes.push({ mesh: bodyRim, baseScale: 1.045, highlightScale: 1.08 });
    this.visualRoot.add(body);

    const breast = new THREE.Mesh(assets.breastGeo, plumage.breast);
    if (activeRole === 'enforcer') {
      breast.scale.set(1.46, 1.28, 1.38);
      breast.position.set(0, 0.48, 0.27);
    } else {
      breast.position.set(0, 0.49, 0.24);
    }
    this.registerThermalMesh(breast, plumage.breast, 'accent');
    this.visualRoot.add(breast);

    // 2. Iridescent neck ring
    const neck = new THREE.Mesh(assets.neckGeo, plumage.neck);
    neck.position.set(0, 0.74, 0.19);
    this.registerThermalMesh(neck, plumage.neck, 'accent');
    this.visualRoot.add(neck);
    const neckSheen = new THREE.Mesh(assets.neckHighlightGeo, plumage.neckHighlight);
    neckSheen.position.set(0, 0.77, 0.20);
    this.registerThermalMesh(neckSheen, plumage.neckHighlight, 'accent');
    this.visualRoot.add(neckSheen);

    // 3. Head, eyes & beak
    const head = new THREE.Mesh(assets.headGeo, plumage.head);
    head.position.set(0, 0.94, 0.25);
    head.castShadow = true;
    head.userData.isHeadshot = true;
    this.headMesh = head;
    this.registerThermalMesh(head, plumage.head, 'body');
    const headRim = new THREE.Mesh(assets.headGeo, assets.baseSilhouetteRimMat);
    headRim.scale.setScalar(1.058);
    headRim.visible = true;
    headRim.castShadow = false;
    headRim.receiveShadow = false;
    headRim.raycast = NOOP_RAYCAST;
    head.add(headRim);
    this.thermalRimMeshes.push({ mesh: headRim, baseScale: 1.058, highlightScale: 1.1 });
    this.visualRoot.add(head);

    if (activeRole === 'enforcer') {
      const helmet = new THREE.Group();
      helmet.name = 'enforcer_tin_helmet';
      helmet.position.set(0, 0.11, -0.02);
      helmet.rotation.set(-0.16, 0.12, -0.14);

      const canBody = new THREE.Mesh(assets.helmetBodyGeo, assets.helmetMetalMat);
      canBody.position.y = 0.06;
      canBody.castShadow = true;
      canBody.userData.isHeadshot = true;
      this.registerThermalMesh(canBody, assets.helmetMetalMat, 'accent');
      helmet.add(canBody);

      const canLabel = new THREE.Mesh(assets.helmetLabelGeo, assets.helmetLabelMat);
      canLabel.position.y = 0.065;
      canLabel.userData.isHeadshot = true;
      this.registerThermalMesh(canLabel, assets.helmetLabelMat, 'wing');
      helmet.add(canLabel);

      const canRim = new THREE.Mesh(assets.helmetRimGeo, assets.helmetDarkMat);
      canRim.position.y = -0.045;
      canRim.userData.isHeadshot = true;
      helmet.add(canRim);

      const canLid = new THREE.Mesh(assets.helmetLidGeo, assets.helmetMetalMat);
      canLid.position.set(0.015, 0.168, -0.01);
      canLid.rotation.set(0.18, 0, 0.22);
      canLid.userData.isHeadshot = true;
      this.registerThermalMesh(canLid, assets.helmetMetalMat, 'accent');
      helmet.add(canLid);

      helmet.visible = this.hasHelmet;
      head.add(helmet);
      this.helmetGroup = helmet;
    }

    const headHitbox = new THREE.Mesh(assets.headHitboxGeo, assets.hitProxyMat);
    headHitbox.name = 'bot_head_hitbox';
    headHitbox.position.set(0, 0.95, 0.26);
    headHitbox.castShadow = false;
    headHitbox.receiveShadow = false;
    headHitbox.userData.isHeadshot = true;
    this.visualRoot.add(headHitbox);

    const leftEye = new THREE.Mesh(assets.eyeGeo, assets.eyeMat);
    leftEye.position.set(-0.125, 0.98, 0.36);
    leftEye.userData.isHeadshot = true;
    this.visualRoot.add(leftEye);
    this.eyeMeshes.push(leftEye);

    const leftPupil = new THREE.Mesh(assets.pupilGeo, assets.pupilMat);
    leftPupil.position.set(-0.135, 0.98, 0.398);
    leftPupil.userData.isHeadshot = true;
    this.visualRoot.add(leftPupil);
    this.eyeMeshes.push(leftPupil);

    // Chunky angry street-pigeon brow ridge (gritty boomer-shooter glare)
    const browGeo = new THREE.BoxGeometry(0.09, 0.024, 0.038);
    const leftBrow = new THREE.Mesh(browGeo, assets.pupilMat);
    leftBrow.position.set(-0.125, 1.035, 0.395);
    leftBrow.rotation.z = -0.28;
    leftBrow.userData.isHeadshot = true;
    this.visualRoot.add(leftBrow);
    this.browMeshes.push(leftBrow);

    const beak = new THREE.Mesh(assets.beakGeo, plumage.beak);
    beak.position.set(0, 0.91, 0.47);
    beak.userData.isHeadshot = true;
    this.visualRoot.add(beak);

    const beakCere = new THREE.Mesh(assets.cereGeo, assets.cereMat);
    beakCere.position.set(0, 0.935, 0.405);
    beakCere.userData.isHeadshot = true;
    this.visualRoot.add(beakCere);

    if (activeRole === 'sniper') {
      // Crisp brass sniper monocle/ocular scope on the right eye + pulsing gold glint
      const lens = new THREE.Mesh(assets.plagueLensGeo, assets.plagueLensMat);
      lens.position.set(0.125, 0.98, 0.405);
      lens.userData.isHeadshot = true;
      this.registerThermalMesh(lens, assets.plagueLensMat, 'wing');
      this.visualRoot.add(lens);

      const lensRim = new THREE.Mesh(assets.plagueLensRimGeo, assets.plagueBrassMat);
      lensRim.position.set(0.125, 0.98, 0.415);
      lensRim.userData.isHeadshot = true;
      this.registerThermalMesh(lensRim, assets.plagueBrassMat, 'accent');
      this.visualRoot.add(lensRim);

      const scopeHousing = new THREE.Mesh(assets.sniperScopeHousingGeo, assets.plagueBrassMat);
      scopeHousing.position.set(0.125, 0.98, 0.455);
      scopeHousing.userData.isHeadshot = true;
      this.registerThermalMesh(scopeHousing, assets.plagueBrassMat, 'accent');
      this.visualRoot.add(scopeHousing);

      this.sniperGlintMesh = new THREE.Mesh(assets.sniperScopeGlintGeo, assets.sniperGlintMat);
      this.sniperGlintMesh.position.set(0.125, 0.98, 0.545);
      this.sniperGlintMesh.userData.isHeadshot = true;
      this.registerThermalMesh(this.sniperGlintMesh, assets.sniperGlintMat, 'accent');
      this.visualRoot.add(this.sniperGlintMesh);

      this.sniperLaserMat = new THREE.MeshBasicMaterial({
        color: GameConfig.colors.sniperLaser,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        toneMapped: false,
      });
      this.sniperLaserMesh = new THREE.Mesh(assets.sniperLaserGeo, this.sniperLaserMat);
      this.sniperLaserMesh.visible = false;
      this.sniperLaserMesh.frustumCulled = false;
      this.sniperLaserMesh.castShadow = false;
      this.sniperLaserMesh.receiveShadow = false;
      this.sniperLaserMesh.raycast = () => {};
      this.scene.add(this.sniperLaserMesh);
    } else {
      const rightEye = new THREE.Mesh(assets.eyeGeo, assets.eyeMat);
      rightEye.position.set(0.125, 0.98, 0.36);
      rightEye.userData.isHeadshot = true;
      this.visualRoot.add(rightEye);
      this.eyeMeshes.push(rightEye);

      const rightPupil = new THREE.Mesh(assets.pupilGeo, assets.pupilMat);
      rightPupil.position.set(0.135, 0.98, 0.398);
      rightPupil.userData.isHeadshot = true;
      this.visualRoot.add(rightPupil);
      this.eyeMeshes.push(rightPupil);

      const rightBrow = new THREE.Mesh(browGeo, assets.pupilMat);
      rightBrow.position.set(0.125, 1.035, 0.395);
      rightBrow.rotation.z = 0.28;
      rightBrow.userData.isHeadshot = true;
      this.visualRoot.add(rightBrow);
      this.browMeshes.push(rightBrow);
    }

    // 4. Flappable wings with twin wing-bars + plaza white wing smears + tail
    const wingX = activeRole === 'enforcer' ? 0.44 : 0.33;
    const isEnforcer = activeRole === 'enforcer';
    const isPlazaPigeon = activeRole === 'basic' || activeRole === 'runner';

    this.wingLeftPivot = new THREE.Group();
    this.wingLeftPivot.position.set(-wingX, 0.56, 0.0);
    const wingLeft = new THREE.Mesh(assets.wingGeo, plumage.wing);
    wingLeft.position.set(-0.04, -0.04, -0.04);
    if (isEnforcer) {
      wingLeft.scale.set(1.15, 1.08, 1.08);
    }
    wingLeft.castShadow = true;
    this.registerThermalMesh(wingLeft, plumage.wing, 'wing');
    this.wingLeftPivot.add(wingLeft);
    for (const barZ of [0.03, -0.10]) {
      const bar = new THREE.Mesh(assets.wingBarGeo, plumage.wingBar);
      bar.position.set(-0.04, -0.04, barZ);
      bar.rotation.x = 0.14;
      if (isEnforcer) {
        bar.scale.set(1.15, 1.08, 1.45);
      }
      this.registerThermalMesh(bar, plumage.wingBar, 'wing');
      this.wingLeftPivot.add(bar);
    }
    if (isPlazaPigeon) {
      const smearL = new THREE.Mesh(assets.wingSmearGeo, assets.wingSmearMat);
      smearL.position.set(-0.042, 0.03, -0.02);
      this.registerThermalMesh(smearL, assets.wingSmearMat, 'wing');
      this.wingLeftPivot.add(smearL);
    }
    this.visualRoot.add(this.wingLeftPivot);

    this.wingRightPivot = new THREE.Group();
    this.wingRightPivot.position.set(wingX, 0.56, 0.0);
    const wingRight = new THREE.Mesh(assets.wingGeo, plumage.wing);
    wingRight.position.set(0.04, -0.04, -0.04);
    if (isEnforcer) {
      wingRight.scale.set(1.15, 1.08, 1.08);
    }
    wingRight.castShadow = true;
    this.registerThermalMesh(wingRight, plumage.wing, 'wing');
    this.wingRightPivot.add(wingRight);
    for (const barZ of [0.03, -0.10]) {
      const bar = new THREE.Mesh(assets.wingBarGeo, plumage.wingBar);
      bar.position.set(0.04, -0.04, barZ);
      bar.rotation.x = 0.14;
      if (isEnforcer) {
        bar.scale.set(1.15, 1.08, 1.45);
      }
      this.registerThermalMesh(bar, plumage.wingBar, 'wing');
      this.wingRightPivot.add(bar);
    }
    if (isPlazaPigeon) {
      const smearR = new THREE.Mesh(assets.wingSmearGeo, assets.wingSmearMat);
      smearR.position.set(0.042, 0.03, -0.02);
      this.registerThermalMesh(smearR, assets.wingSmearMat, 'wing');
      this.wingRightPivot.add(smearR);
    }
    this.visualRoot.add(this.wingRightPivot);

    const tail = new THREE.Mesh(assets.tailGeo, plumage.tail);
    tail.position.set(0, 0.36, -0.46);
    tail.rotation.x = 0.42;
    tail.castShadow = true;
    this.registerThermalMesh(tail, plumage.tail, 'wing');
    this.visualRoot.add(tail);

    if (isPlazaPigeon) {
      const tailBand = new THREE.Mesh(assets.tailBandGeo, assets.tailBandMat);
      tailBand.position.set(0, 0.31, -0.58);
      tailBand.rotation.x = 0.42;
      this.registerThermalMesh(tailBand, assets.tailBandMat, 'wing');
      this.visualRoot.add(tailBand);
    }

    // 4b. Articulated legs with chunky stylized street sneakers
    const legOffsetX = isEnforcer ? 0.21 : 0.125;
    const createLeg = (x: number): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.24, 0.03);
      if (isEnforcer) {
        pivot.scale.setScalar(1.12);
      }

      const thigh = new THREE.Mesh(assets.thighGeo, plumage.body);
      thigh.position.set(0, -0.04, 0);
      thigh.castShadow = true;
      this.registerThermalMesh(thigh, plumage.body, 'body');
      pivot.add(thigh);

      const tarsus = new THREE.Mesh(assets.tarsusGeo, assets.legSkinMat);
      tarsus.position.set(0, -0.125, 0.01);
      tarsus.castShadow = true;
      this.registerThermalMesh(tarsus, assets.legSkinMat, 'accent');
      pivot.add(tarsus);

      const sneakerUpper = new THREE.Mesh(assets.sneakerUpperGeo, plumage.sneakerUpper);
      sneakerUpper.position.set(0, -0.172, 0.042);
      sneakerUpper.castShadow = true;
      this.registerThermalMesh(sneakerUpper, plumage.sneakerUpper, 'accent');
      pivot.add(sneakerUpper);

      const sneakerMidsole = new THREE.Mesh(assets.sneakerMidsoleGeo, assets.sneakerRubberMat);
      sneakerMidsole.position.set(0, -0.212, 0.048);
      sneakerMidsole.castShadow = true;
      this.registerThermalMesh(sneakerMidsole, assets.sneakerRubberMat, 'wing');
      pivot.add(sneakerMidsole);

      const sneakerToeCap = new THREE.Mesh(assets.sneakerToeCapGeo, assets.sneakerRubberMat);
      sneakerToeCap.position.set(0, -0.184, 0.112);
      sneakerToeCap.castShadow = true;
      this.registerThermalMesh(sneakerToeCap, assets.sneakerRubberMat, 'wing');
      pivot.add(sneakerToeCap);

      this.visualRoot.add(pivot);
      return pivot;
    };

    this.legLeftPivot = createLeg(-legOffsetX);
    this.legRightPivot = createLeg(legOffsetX);

    // 5. Held Mortar / Ranged Launcher (compact bottle launcher for Lobber; barrel for Sniper)
    this.popgunGroup = new THREE.Group();
    this.popgunGroup.position.set(0.28, 0.58, 0.24);
    if (activeRole === 'lobber') {
      this.popgunGroup.scale.setScalar(1.22);
      this.lobberBottleMat = createMattePlumageMaterial({
        color: 0xff6b1a,
        emissive: 0xea580c,
        emissiveIntensity: 0.78,
      });
    }

    const bottleMat = this.lobberBottleMat ?? assets.popgunMat;
    const bottleBody = new THREE.Mesh(assets.popgunGripGeo, bottleMat);
    bottleBody.position.set(0, 0, 0.04);
    this.registerThermalMesh(bottleBody, bottleMat, 'accent');
    this.popgunGroup.add(bottleBody);

    const bottleLabel = new THREE.Mesh(assets.bottleLabelGeo, assets.bottleLabelMat);
    bottleLabel.position.set(0, 0, 0.04);
    this.registerThermalMesh(bottleLabel, assets.bottleLabelMat, 'accent');
    this.popgunGroup.add(bottleLabel);

    const bottleNeck = new THREE.Mesh(assets.popgunBarrelGeo, bottleMat);
    bottleNeck.position.set(0, 0, 0.21);
    this.registerThermalMesh(bottleNeck, bottleMat, 'accent');
    this.popgunGroup.add(bottleNeck);

    if (activeRole === 'sniper') {
      const sniperBarrel = new THREE.Mesh(assets.sniperBarrelGeo, assets.sniperBarrelMat);
      sniperBarrel.position.set(0, 0.02, 0.36);
      this.registerThermalMesh(sniperBarrel, assets.sniperBarrelMat, 'wing');
      this.popgunGroup.add(sniperBarrel);
    }

    const brassRing = new THREE.Mesh(assets.popgunRingGeo, assets.popgunRingMat);
    brassRing.position.set(0, 0, 0.25);
    this.popgunGroup.add(brassRing);

    this.popgunCorkMesh = new THREE.Mesh(assets.popgunCorkGeo, assets.popgunCorkMat);
    this.popgunCorkMesh.position.set(0, 0, 0.30);
    this.popgunGroup.add(this.popgunCorkMesh);

    this.muzzleRingMat = new THREE.MeshStandardMaterial({
      color: GameConfig.colors.enemyOrbColor,
      emissive: 0xfacc15,
      emissiveIntensity: 0,
      roughness: 0.5,
      metalness: 0.1,
    });
    const muzzleGlow = new THREE.Mesh(assets.muzzleGlowGeo, this.muzzleRingMat);
    muzzleGlow.position.set(0, 0, 0.29);
    this.popgunGroup.add(muzzleGlow);

    this.visualRoot.add(this.popgunGroup);

    // 6. Held Olive Toothpick (Runners / Enforcers / Rushing)
    this.toothpickGroup = new THREE.Group();
    this.toothpickGroup.position.set(0.28, 0.60, 0.30);

    const shaft = new THREE.Mesh(assets.toothpickShaftGeo, assets.toothpickMat);
    shaft.position.set(0, 0, 0.16);
    this.toothpickGroup.add(shaft);

    const olive = new THREE.Mesh(assets.oliveGeo, assets.oliveMat);
    olive.position.set(0, 0, 0.31);
    this.toothpickGroup.add(olive);

    const band = new THREE.Mesh(assets.toothpickBandGeo, assets.toothpickBandMat);
    band.position.set(0, 0, -0.08);
    this.toothpickGroup.add(band);

    this.visualRoot.add(this.toothpickGroup);

    // 7. Glacier crystalline ice-block encasement (hidden by default)
    this.iceBlockGeo = new THREE.OctahedronGeometry(0.74, 1);
    this.iceBlockMat = new THREE.MeshLambertMaterial({
      color: 0x67e8f9,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.45,
      flatShading: true,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    this.iceBlockMesh = new THREE.Mesh(this.iceBlockGeo, this.iceBlockMat);
    this.iceBlockMesh.name = 'bot_ice_block';
    this.iceBlockMesh.position.set(0, 0.62, 0.02);
    this.iceBlockMesh.scale.set(0.88, 1.12, 1.02);
    this.iceBlockMesh.visible = false;
    this.iceBlockMesh.castShadow = false;
    this.iceBlockMesh.receiveShadow = false;
    this.iceBlockMesh.raycast = NOOP_RAYCAST;
    root.add(this.iceBlockMesh);

    // 8. World-space floating HP bar (hidden at full HP or when dead)
    this.hpBarGroup = new THREE.Group();
    this.hpBarGroup.position.set(0, 1.54, 0);
    this.hpBarGroup.visible = false;

    this.hpBarBgGeo = new THREE.PlaneGeometry(0.94, 0.11);
    this.hpBarBgMat = new THREE.MeshBasicMaterial({
      color: 0x090d16,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.hpBarBgMesh = new THREE.Mesh(this.hpBarBgGeo, this.hpBarBgMat);
    this.hpBarBgMesh.castShadow = false;
    this.hpBarBgMesh.receiveShadow = false;
    this.hpBarBgMesh.raycast = NOOP_RAYCAST;
    this.hpBarBgMesh.renderOrder = 12;
    this.hpBarGroup.add(this.hpBarBgMesh);

    this.hpBarFillGeo = new THREE.PlaneGeometry(0.88, 0.068);
    this.hpBarFillGeo.translate(0.44, 0, 0);
    this.hpBarFillMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.hpBarFillMesh = new THREE.Mesh(this.hpBarFillGeo, this.hpBarFillMat);
    this.hpBarFillMesh.position.set(-0.44, 0, 0.004);
    this.hpBarFillMesh.castShadow = false;
    this.hpBarFillMesh.receiveShadow = false;
    this.hpBarFillMesh.raycast = NOOP_RAYCAST;
    this.hpBarFillMesh.renderOrder = 13;
    this.hpBarGroup.add(this.hpBarFillMesh);

    const segments = Math.max(1, Math.round(this.maxHp / 50));
    if (segments > 1) {
      this.hpBarTickGeo = new THREE.PlaneGeometry(0.018, 0.078);
      this.hpBarTickMat = new THREE.MeshBasicMaterial({
        color: 0x090d16,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      for (let i = 1; i < segments; i++) {
        const tickMesh = new THREE.Mesh(this.hpBarTickGeo, this.hpBarTickMat);
        tickMesh.position.set(-0.44 + (i / segments) * 0.88, 0, 0.008);
        tickMesh.castShadow = false;
        tickMesh.receiveShadow = false;
        tickMesh.raycast = NOOP_RAYCAST;
        tickMesh.renderOrder = 14;
        this.hpBarGroup.add(tickMesh);
        this.hpBarTickMeshes.push(tickMesh);
      }
    }

    root.add(this.hpBarGroup);

    return root;
  }

  private registerThermalMesh(
    mesh: THREE.Mesh,
    baseMat: THREE.Material,
    slot: 'body' | 'wing' | 'accent'
  ): void {
    this.thermalEntries.push({ mesh, baseMat, slot });
  }

  public get isCarbonated(): boolean {
    return this._isCarbonated;
  }

  public set isCarbonated(value: boolean) {
    const next = Boolean(value);
    if (this._isCarbonated === next) return;
    this._isCarbonated = next;
    this.syncHighlightVisuals();
  }

  public setThermalHighlight(state: ThermalHighlightState): void {
    const nextState: ThermalHighlightState = this.isDead ? 'none' : state;
    if (this.thermalHighlight === nextState) {
      return;
    }
    this.thermalHighlight = nextState;
    this.syncHighlightVisuals();
  }

  private syncHighlightVisuals(): void {
    const assets = getSharedAssets();
    const effectiveThermal: ThermalHighlightState = this.isDead ? 'none' : this.thermalHighlight;
    const showCarbonated = !this.isDead && effectiveThermal === 'none' && this._isCarbonated;
    const showHighlightRim = effectiveThermal !== 'none' || showCarbonated;
    const showAnyRim = !this.isDead;
    const rimMat =
      effectiveThermal === 'locked'
        ? assets.lockedRimMat
        : effectiveThermal === 'infrared'
          ? assets.thermalRimMat
          : showCarbonated
            ? assets.carbonatedRimMat
            : assets.baseSilhouetteRimMat;

    for (let i = 0; i < this.thermalRimMeshes.length; i++) {
      const entry = this.thermalRimMeshes[i];
      entry.mesh.visible = showAnyRim;
      if (showAnyRim) {
        entry.mesh.material = rimMat;
        entry.mesh.scale.setScalar(showHighlightRim ? entry.highlightScale : entry.baseScale);
      }
    }

    for (let i = 0; i < this.thermalEntries.length; i++) {
      const entry = this.thermalEntries[i];
      if (effectiveThermal === 'none') {
        entry.mesh.material = entry.baseMat;
      } else if (effectiveThermal === 'locked') {
        entry.mesh.material =
          entry.slot === 'body'
            ? assets.lockedBodyMat
            : entry.slot === 'wing'
              ? assets.lockedWingMat
              : assets.lockedAccentMat;
      } else {
        entry.mesh.material =
          entry.slot === 'body'
            ? assets.thermalBodyMat
            : entry.slot === 'wing'
              ? assets.thermalWingMat
              : assets.thermalAccentMat;
      }
    }
  }

  private updateWeaponVisuals(): void {
    if (this.isPassive) {
      this.popgunGroup.visible = false;
      this.popgunCorkMesh.visible = false;
      this.toothpickGroup.visible = false;
      return;
    }
    this.popgunGroup.visible =
      (this.role === 'lobber' && !this.isRushing) || this.role === 'sniper';
    this.popgunCorkMesh.visible = this.hasCork;
    this.toothpickGroup.visible =
      (this.role !== 'lobber' && this.role !== 'sniper') || this.isRushing;
  }

  public get feathers(): number {
    if (this.isDead || this.hp <= 0) return 0;
    return Math.max(1, Math.ceil((this.hp / Math.max(1, this.maxHp)) * this.initialFeathers));
  }

  public set feathers(value: number) {
    if (!Number.isFinite(value) || value <= 0) {
      this.hp = 0;
      this.updateHpBarVisuals();
      return;
    }
    const ratio = Math.min(1, value / Math.max(1, this.initialFeathers));
    this.hp = Math.round(ratio * this.maxHp);
    this.updateHpBarVisuals();
  }

  public getProjectileTarget(): ProjectileTarget {
    return this.cachedTarget;
  }

  public getHeadCenter(out: THREE.Vector3): THREE.Vector3 {
    this.mesh.updateMatrixWorld(true);
    return this.headMesh.getWorldPosition(out);
  }

  public isFrozen(): boolean {
    return this.freezeTimer > 0;
  }

  public applyFreeze(duration: number = 1.8): void {
    if (this.isDead || duration <= 0) return;
    this.freezeTimer = Math.max(this.freezeTimer, duration);
    this.isWindingUp = false;
    this.isMeleeWindingUp = false;
    this.isPouncingWindup = false;
    this.isSlamWindingUp = false;
    this.sniperAimLocked = false;
    this.muzzleRingMat.emissiveIntensity = 0;
    if (this.sniperLaserMesh) {
      this.sniperLaserMesh.visible = false;
    }
    this.releaseCurrentToken();
    this.iceBlockMesh.visible = true;
    this.updateHpBarVisuals();
  }

  private updateHpBarVisuals(): void {
    const shouldShow = !this.isDead && (this.hp < this.maxHp || this.isFrozen());
    this.hpBarGroup.visible = shouldShow;
    if (!shouldShow) return;

    const ratio = Math.max(0, Math.min(1, this.hp / Math.max(1, this.maxHp)));
    this.hpBarFillMesh.scale.x = Math.max(0.001, ratio);
    this.hpBarFillMesh.visible = ratio > 0;

    if (this.hpFlashTimer > 0) {
      this.hpBarFillMat.color.setHex(0xffffff);
    } else if (this.isFrozen()) {
      this.hpBarFillMat.color.setHex(0x38bdf8);
    } else {
      this.hpBarFillMat.color.setHex(0xef4444);
    }
  }

  private updateHpBar(dt: number, playerPos: THREE.Vector3): void {
    if (this.hpFlashTimer > 0) {
      this.hpFlashTimer = Math.max(0, this.hpFlashTimer - dt);
    }
    this.updateHpBarVisuals();
    if (this.hpBarGroup.visible) {
      this.hpBarGroup.lookAt(playerPos.x, playerPos.y, playerPos.z);
    }
  }

  public isMidMeleeWindup(): boolean {
    return this.isMeleeWindingUp;
  }

  public launchUpward(velY: number): void {
    if (this.isDead) return;
    this.verticalVel = Math.max(this.verticalVel, velY);
  }

  public launchAirborne(velY: number): void {
    if (this.isDead) return;
    this.verticalVel = Math.max(this.verticalVel, velY);
    this.isPouncingWindup = false;
    this.isSlamWindingUp = false;
  }

  public setDecoyTarget(pos: THREE.Vector3 | null): void {
    if (this.isDead) {
      this.decoyTarget = null;
      return;
    }
    if (pos) {
      if (!this.decoyTarget) {
        this.decoyTarget = pos.clone();
      } else {
        this.decoyTarget.copy(pos);
      }
    } else {
      this.decoyTarget = null;
    }
  }

  public onCorkMissed(): void {
    if (this.isDead) return;
    this.releaseCurrentToken();
    this.startRush();
  }

  private releaseCurrentToken(): void {
    if (this.hasAttackToken && this.releaseTokenFn) {
      this.releaseTokenFn(this.id);
    }
    this.hasAttackToken = false;
  }

  private startRush(): void {
    if (this.isDead) return;
    this.releaseCurrentToken();
    this.isRushing = true;
    this.rushTimer = GameConfig.bots.rushDuration;
    this.hasCork = false;
    this.isWindingUp = false;
    this.windupTimer = 0;
    this.muzzleRingMat.emissiveIntensity = 0;
    this.updateWeaponVisuals();
  }

  public applyDamage(damage: number, isRicochet: boolean, meta?: BotHitMeta): DamageResult {
    if (this.isDead) {
      return {
        killed: false,
        armorBroken: false,
        armorClanged: false,
        damageDealt: 0,
        remainingHp: 0,
        maxHp: this.maxHp,
        isHeadshot: Boolean(meta?.isHeadshot),
        frozen: false,
      };
    }

    const mode = meta?.mode;
    const isRailgun = mode === 'railgun';
    const isParry = Boolean(meta?.isParried);
    const pierceArmor = Boolean(meta?.pierceArmor);
    const isHeadshot = Boolean(meta?.isHeadshot);

    let armorClanged = false;
    let effectiveDamage = damage;

    // Armored Enforcer front tin-can helmet softens the first direct front Snap-Pop hit, then shatters
    if (
      this.role === 'enforcer' &&
      this.hasHelmet &&
      !isRicochet &&
      !isRailgun &&
      !isParry &&
      !pierceArmor &&
      mode === 'snap' &&
      meta?.direction
    ) {
      this.mesh.getWorldDirection(_botForwardXZ);
      _botForwardXZ.y = 0;
      if (_botForwardXZ.lengthSq() > 1e-4) {
        _botForwardXZ.normalize();
        const frontDot = _botForwardXZ.x * meta.direction.x + _botForwardXZ.z * meta.direction.z;
        if (frontDot < -0.22) {
          armorClanged = true;
          effectiveDamage = damage * 0.5;
          const sp = audioSynth.computeSpatial(this.position);
          if (sp.gain > 0.004) {
            audioSynth.playArmorClang(sp.gain, sp.pan);
          }
        }
      }
    }

    if (meta?.statusEffect === 'freeze') {
      this.applyFreeze(1.8);
    }

    const wasFrozen = this.isFrozen();

    let armorBroken = false;
    if (this.role === 'enforcer' && this.hasHelmet) {
      this.hasHelmet = false;
      armorBroken = true;
      if (this.helmetGroup) {
        this.helmetGroup.visible = false;
      }
    }

    const prevHp = this.hp;
    const targetDamage = Math.max(0, Math.round(effectiveDamage));
    this.hp = Math.max(0, prevHp - targetDamage);
    const damageDealt = prevHp - this.hp;

    if (this.hp <= 0) {
      const isBankShot =
        isRicochet ||
        isRailgun ||
        isParry ||
        damage >= GameConfig.combat.ricochetDamage;
      this.die(isBankShot);
      return {
        killed: true,
        armorBroken,
        armorClanged,
        damageDealt,
        remainingHp: 0,
        maxHp: this.maxHp,
        isHeadshot,
        frozen: wasFrozen,
      };
    }

    if (damageDealt > 0) {
      this.hpFlashTimer = 0.12;
    }
    this.flinchTimer = armorBroken ? 0.25 : 0.20;
    if (armorBroken) {
      const sp = audioSynth.computeSpatial(this.position);
      if (sp.gain > 0.004) {
        audioSynth.playFeatherBreak(sp.gain, sp.pan);
      }
    }
    this.updateHpBarVisuals();

    return {
      killed: false,
      armorBroken,
      armorClanged,
      damageDealt,
      remainingHp: Math.max(0, this.hp),
      maxHp: this.maxHp,
      isHeadshot,
      frozen: wasFrozen,
    };
  }

  public takeDamage(damage: number, isRicochet: boolean): boolean {
    return this.applyDamage(damage, isRicochet).killed;
  }

  private die(isBankShot: boolean = false): void {
    if (this.isDead) return;
    this._isCarbonated = false;
    this.decoyTarget = null;
    this.freezeTimer = 0;
    this.hpFlashTimer = 0;
    this.iceBlockMesh.visible = false;
    this.hpBarGroup.visible = false;
    this.setThermalHighlight('none');
    this.isDead = true;
    this.isRushing = false;
    this.isWindingUp = false;
    this.isMeleeWindingUp = false;
    this.isPouncingWindup = false;
    this.isPouncingAirborne = false;
    this.isSlamWindingUp = false;
    if (this.sniperLaserMesh) {
      this.sniperLaserMesh.visible = false;
    }
    this.releaseCurrentToken();
    this.muzzleRingMat.emissiveIntensity = 0;
    audioSynth.playKillChime(isBankShot);
    this.scene.remove(this.mesh);
  }

  /** Creates a lightweight tumbling ragdoll clone of the pigeon body for clip-worthy knockback deaths. */
  public createRagdollClone(): THREE.Group {
    const ragdoll = new THREE.Group();
    ragdoll.position.set(this.position.x, this.position.y + 0.48, this.position.z);
    ragdoll.rotation.y = this.mesh.rotation.y;

    const clone = this.visualRoot.clone(true);
    clone.position.set(0, -0.45, 0);
    clone.rotation.set(0, 0, 0);
    clone.traverse((child) => {
      child.raycast = NOOP_RAYCAST;
    });
    ragdoll.add(clone);
    return ragdoll;
  }

  public dispose(): void {
    this.isDead = true;
    this.freezeTimer = 0;
    this.hpFlashTimer = 0;
    this.isRushing = false;
    this.isWindingUp = false;
    this.isMeleeWindingUp = false;
    this.isPouncingWindup = false;
    this.isPouncingAirborne = false;
    this.isSlamWindingUp = false;
    if (this.sniperLaserMesh) {
      this.sniperLaserMesh.visible = false;
      this.sniperLaserMesh.removeFromParent();
      this.sniperLaserMesh = null;
    }
    if (this.sniperLaserMat) {
      this.sniperLaserMat.dispose();
      this.sniperLaserMat = null;
    }
    if (this.lobberBottleMat) {
      this.lobberBottleMat.dispose();
      this.lobberBottleMat = null;
    }
    this.sniperGlintMesh = null;
    this.releaseCurrentToken();
    this.legacyOnShoot = undefined;
    this.iceBlockMesh.visible = false;
    this.iceBlockMesh.removeFromParent();
    this.iceBlockGeo.dispose();
    this.iceBlockMat.dispose();
    this.hpBarGroup.visible = false;
    this.hpBarGroup.removeFromParent();
    this.hpBarBgGeo.dispose();
    this.hpBarFillGeo.dispose();
    this.hpBarBgMat.dispose();
    this.hpBarFillMat.dispose();
    for (let i = 0; i < this.hpBarTickMeshes.length; i++) {
      this.hpBarTickMeshes[i].removeFromParent();
    }
    this.hpBarTickMeshes.length = 0;
    this.hpBarTickGeo?.dispose();
    this.hpBarTickGeo = null;
    this.hpBarTickMat?.dispose();
    this.hpBarTickMat = null;
    this.mesh.removeFromParent();
    this.muzzleRingMat.dispose();
  }

  private checkLineOfSight(
    playerPos: THREE.Vector3,
    aimY: number,
    colliderSet: ColliderSet
  ): boolean {
    _losOrigin.set(this.position.x, this.position.y + 0.88, this.position.z);
    _losTarget.set(playerPos.x, aimY, playerPos.z);
    _losDir.subVectors(_losTarget, _losOrigin);
    const dist = _losDir.length();
    if (dist <= 0.15) {
      return true;
    }
    _losDir.divideScalar(dist);

    _losRaycaster.set(_losOrigin, _losDir);
    _losRaycaster.near = 0.05;
    _losRaycaster.far = dist;
    _losHits.length = 0;
    _losRaycaster.intersectObjects(colliderSet.moveColliders, true, _losHits);

    for (let i = 0; i < _losHits.length; i++) {
      const hit = _losHits[i];
      if (isFloorObject(hit.object)) {
        continue;
      }
      if (hit.distance < dist - 0.15) {
        return false;
      }
    }
    return true;
  }

  private computeSafeMuzzle(playerPos: THREE.Vector3, aimY: number, colliderSet: ColliderSet): void {
    _losOrigin.set(this.position.x, this.position.y + 0.88, this.position.z);

    _forward.set(playerPos.x - this.position.x, 0, playerPos.z - this.position.z);
    const fLen = _forward.length();
    if (fLen > 1e-4) {
      _forward.divideScalar(fLen);
    } else {
      _forward.set(0, 0, 1);
    }

    const rightX = -_forward.z;
    const rightZ = _forward.x;

    const forwardOffset = fLen >= 0.72 ? 0.56 : Math.max(0.04, fLen * 0.5);
    const sideOffset = fLen >= 0.72 ? 0.24 : 0.24 * (fLen / 0.72);

    _desiredMuzzle.set(
      this.position.x + _forward.x * forwardOffset + rightX * sideOffset,
      this.position.y + 0.72 + (aimY - (this.position.y + 0.72)) * 0.08,
      this.position.z + _forward.z * forwardOffset + rightZ * sideOffset
    );

    _muzzleDir.subVectors(_desiredMuzzle, _losOrigin);
    const muzzleDist = _muzzleDir.length();
    if (muzzleDist <= 1e-4) {
      _safeMuzzle.copy(_losOrigin);
      return;
    }
    _muzzleDir.divideScalar(muzzleDist);

    _losRaycaster.set(_losOrigin, _muzzleDir);
    _losRaycaster.near = 0.02;
    _losRaycaster.far = muzzleDist + 0.05;
    _losHits.length = 0;
    _losRaycaster.intersectObjects(colliderSet.moveColliders, true, _losHits);

    let clampedDist = muzzleDist;
    const minClamp = Math.min(0.16, muzzleDist * 0.5);
    for (let i = 0; i < _losHits.length; i++) {
      const hit = _losHits[i];
      if (isFloorObject(hit.object)) {
        continue;
      }
      if (hit.distance < clampedDist) {
        clampedDist = Math.max(minClamp, hit.distance - 0.12);
      }
    }

    _safeMuzzle.copy(_losOrigin).addScaledVector(_muzzleDir, clampedDist);
  }

  private resolveSupportY(x: number, z: number, prevY: number, colliderSet: ColliderSet): number {
    let supportY = -Infinity;
    const boxes = colliderSet.arenaBoxes;
    for (let i = 0; i < boxes.length; i++) {
      const arenaBox = boxes[i];
      if (!arenaBox.isWalkable && arenaBox.box.max.y <= 0.05) continue;
      const box = arenaBox.box;
      if (box.max.y > prevY + 0.45) continue;
      if (
        x >= box.min.x - 0.22 &&
        x <= box.max.x + 0.22 &&
        z >= box.min.z - 0.22 &&
        z <= box.max.z + 0.22
      ) {
        if (box.max.y > supportY) {
          supportY = box.max.y;
        }
      }
    }
    return supportY === -Infinity ? 0 : supportY;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    colliders: ColliderSet | THREE.Object3D[],
    onShoot?: (
      origin: THREE.Vector3,
      dir: THREE.Vector3,
      isMortar?: boolean,
      modeOverride?: CorkMode,
      isPrimary?: boolean
    ) => void,
    onMeleePlayer?: (damage: number) => void,
    otherBotPositions?: readonly THREE.Vector3[],
    extras?: BotUpdateExtras
  ): void {
    if (this.isDead) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (
      !playerPos ||
      !Number.isFinite(playerPos.x) ||
      !Number.isFinite(playerPos.y) ||
      !Number.isFinite(playerPos.z)
    ) {
      return;
    }

    if (extras?.releaseAttackToken) {
      this.releaseTokenFn = extras.releaseAttackToken;
    }

    const safeDt = dt > 0.5 ? 0.5 : dt;
    const colliderSet = resolveColliderSet(colliders);

    if (!this.initialSpawnResolved) {
      this.steering.resolveCollisions(this.position, null, colliderSet);
      this.steering.resetAnchor(this.position);
      this.mesh.position.copy(this.position);
      this.initialSpawnResolved = true;
    }

    const prevY = this.position.y;
    const supportY = this.resolveSupportY(this.position.x, this.position.z, prevY, colliderSet);

    // Gravity pop for Fizz Cooler launches, Wing-Pounce, and terrace drop-offs
    if (this.position.y > supportY || this.verticalVel > 0) {
      this.verticalVel -= 22.0 * safeDt;
      this.position.y += this.verticalVel * safeDt;
      const postSupportY = this.resolveSupportY(
        this.position.x,
        this.position.z,
        Math.max(prevY, this.position.y),
        colliderSet
      );
      if (this.position.y <= postSupportY && this.verticalVel <= 0) {
        this.position.y = postSupportY;
        this.verticalVel = 0;
        this.isPouncingAirborne = false;
      }
    } else if (this.position.y < supportY) {
      this.position.y = supportY;
      this.verticalVel = 0;
      this.isPouncingAirborne = false;
    }

    if (this.freezeTimer > 0) {
      this.freezeTimer = Math.max(0, this.freezeTimer - safeDt);
      this.velocity.set(0, 0, 0);
      this.pounceVelX = 0;
      this.pounceVelZ = 0;
      if (this.freezeTimer > 0) {
        this.iceBlockMesh.visible = true;
        const pulse = 1.0 + Math.sin(performance.now() * 0.012) * 0.045;
        this.iceBlockMesh.scale.set(0.88 * pulse, 1.12 * pulse, 1.02 * pulse);
        this.iceBlockMat.opacity = 0.42 + Math.sin(performance.now() * 0.01) * 0.08;
        this.mesh.position.copy(this.position);
        this.updateHpBar(safeDt, playerPos);
        return;
      }
      this.iceBlockMesh.visible = false;
      this.updateHpBarVisuals();
    }

    if (this.isPassive) {
      this.velocity.set(0, 0, 0);
      this.mesh.position.copy(this.position);
      const passiveDist = Math.hypot(playerPos.x - this.position.x, playerPos.z - this.position.z);
      if (passiveDist > 1e-4) {
        this.mesh.lookAt(playerPos.x, this.position.y, playerPos.z);
      }
      this.updateProceduralAnimation(safeDt);
      return;
    }

    const aimY = playerPos.y >= 0.9 ? playerPos.y - 0.25 : playerPos.y + 0.85;

    // 1. Periodic Line-of-Sight update (~13 Hz for tighter engagement responsiveness)
    this.losCheckTimer -= safeDt;
    if (this.losCheckTimer <= 0) {
      this.losCheckTimer = 0.075;
      const prevLos = this.hasLineOfSight;
      this.hasLineOfSight = this.checkLineOfSight(playerPos, aimY, colliderSet);
      if (this.hasLineOfSight && !prevLos && this.outOfSightTimer >= 4.0) {
        this.spotReactTimer = 0.22;
        const sp = audioSynth.computeSpatial(this.position, 32);
        const vol = sp.gain * 0.55;
        if (vol > 0.04) {
          audioSynth.playPigeonCoo(this.voicePitch, vol, sp.pan);
        }
      }
      this.wasInSight = this.hasLineOfSight;
    }
    if (this.wasInSight) {
      this.outOfSightTimer = 0;
    } else {
      this.outOfSightTimer += safeDt;
    }

    const dx = playerPos.x - this.position.x;
    const dz = playerPos.z - this.position.z;
    const horizDist = Math.hypot(dx, dz);

    if (this.pounceCooldownTimer > 0) {
      this.pounceCooldownTimer = Math.max(0, this.pounceCooldownTimer - safeDt);
    }
    if (this.slamCooldownTimer > 0) {
      this.slamCooldownTimer = Math.max(0, this.slamCooldownTimer - safeDt);
    }

    // 2. Role-tuned Steering, Wing-Pounce & Collision Resolution
    if (this.role === 'sniper') {
      // Sniper Gull holds its rooftop/high perch and pivots smoothly toward player
      this.velocity.set(0, 0, 0);
      if (this.perchBounds) {
        this.position.x = Math.max(
          this.perchBounds.min.x + 0.35,
          Math.min(this.perchBounds.max.x - 0.35, this.position.x)
        );
        this.position.z = Math.max(
          this.perchBounds.min.z + 0.35,
          Math.min(this.perchBounds.max.z - 0.35, this.position.z)
        );
      }
    } else if (this.role === 'runner' && this.isPouncingAirborne) {
      this.velocity.set(this.pounceVelX, 0, this.pounceVelZ);
      this.position.x += this.pounceVelX * safeDt;
      this.position.z += this.pounceVelZ * safeDt;
      this.steering.resolveCollisions(this.position, this.velocity, colliderSet);
      this.pounceVelX = this.velocity.x;
      this.pounceVelZ = this.velocity.z;
    } else if (this.role === 'runner' && this.isPouncingWindup) {
      this.velocity.set(0, 0, 0);
      this.pounceWindupTimer -= safeDt;
      if (this.pounceWindupTimer <= 0) {
        this.isPouncingWindup = false;
        this.isPouncingAirborne = true;
        this.pounceCooldownTimer = GameConfig.bots.runnerPounceCooldownSec;
        const dy = Math.max(
          1.2,
          Math.min(
            GameConfig.bots.runnerPounceMaxHeight + 0.3,
            this.pounceTarget.y - this.position.y
          )
        );
        const g = 22.0;
        const vy = Math.sqrt(2 * g * (dy + 0.85));
        this.verticalVel = vy;
        const disc = Math.max(0, vy * vy - 2 * g * dy);
        const flightTime = (vy + Math.sqrt(disc)) / g;
        const pdx = playerPos.x - this.position.x;
        const pdz = playerPos.z - this.position.z;
        const pDist = Math.hypot(pdx, pdz);
        const hSpeed =
          pDist > 0.2 ? Math.min(14.5, Math.max(5.5, pDist / Math.max(0.35, flightTime))) : 0;
        this.pounceVelX = pDist > 1e-4 ? (pdx / pDist) * hSpeed : 0;
        this.pounceVelZ = pDist > 1e-4 ? (pdz / pDist) * hSpeed : 0;
        const sp = audioSynth.computeSpatial(this.position);
        if (sp.gain > 0.004) {
          audioSynth.playFlap(sp.gain * 0.85, sp.pan);
        }
      }
    } else if (this.role === 'enforcer' && this.isSlamWindingUp) {
      this.velocity.set(0, 0, 0);
      this.slamWindupTimer -= safeDt;
      if (this.slamWindupTimer <= 0) {
        this.isSlamWindingUp = false;
        this.slamCooldownTimer = GameConfig.bots.enforcerSlamCooldownSec;
        this.stabTimer = 0.25;
        extras?.onEnforcerSlam?.(this.position.clone(), this.isBoss);
      }
    } else {
      const hasDecoy = this.decoyTarget !== null;
      const steerTarget = this.decoyTarget ?? playerPos;
      const playerFeetY = Math.max(0, playerPos.y - 1.15);
      const elevDiff = playerFeetY - this.position.y;
      if (
        !hasDecoy &&
        this.role === 'runner' &&
        !this.isMeleeWindingUp &&
        this.pounceCooldownTimer <= 0 &&
        this.position.y <= supportY + 0.1 &&
        elevDiff >= 1.1 &&
        elevDiff <= GameConfig.bots.runnerPounceMaxHeight + 0.35 &&
        horizDist >= 1.8 &&
        horizDist <= 15.5
      ) {
        // Trigger ~0.3s crouch telegraph before Wing-Pounce onto mid terraces / rooftops (<= 6m)
        this.isPouncingWindup = true;
        this.pounceWindupTimer = GameConfig.bots.runnerPounceTelegraphSec;
        this.pounceTarget.set(
          playerPos.x,
          Math.min(
            this.position.y + GameConfig.bots.runnerPounceMaxHeight + 0.25,
            playerFeetY + 0.2
          ),
          playerPos.z
        );
        this.velocity.set(0, 0, 0);
      } else {
        const isRunner = this.role === 'runner';
        const roleSpeed = isRunner
          ? this.runnerMoveSpeed
          : this.role === 'enforcer'
            ? GameConfig.bots.enforcerSpeed
            : GameConfig.bots.lobberSpeed;
        const sepRadius = isRunner ? GameConfig.bots.runnerSeparationRadius : 3.4;
        const prefMin = hasDecoy ? 0.6 : this.role === 'lobber' ? 10.0 : 1.5;
        const prefMax = hasDecoy ? 1.6 : this.role === 'lobber' ? 17.0 : 4.0;

        this.steering.update({
          pos: this.position,
          velocity: this.velocity,
          playerPos: steerTarget,
          playerVelocity: hasDecoy ? undefined : extras?.playerVelocity,
          colliders: colliderSet,
          dt: safeDt,
          isRushing: hasDecoy || this.role !== 'lobber' || this.isRushing,
          hasLineOfSight: hasDecoy ? true : this.hasLineOfSight,
          otherBotPositions,
          flankRole: this.flankRole,
          runnerTactic: isRunner ? this.runnerTactic : undefined,
          interceptLeadDist: isRunner ? this.interceptLeadDist : undefined,
          pincerSign: isRunner ? this.pincerSign : undefined,
          pincerAngleRad: isRunner ? this.pincerAngleRad : undefined,
          walkSpeed: roleSpeed,
          exactSpeed: isRunner ? this.runnerMoveSpeed : undefined,
          separationRadius: sepRadius,
          tightenSeparationInChutes: isRunner,
          preferredRangeMin: prefMin,
          preferredRangeMax: prefMax,
        });
      }
    }

    const postDx = playerPos.x - this.position.x;
    const postDz = playerPos.z - this.position.z;
    const postHorizDist = Math.hypot(postDx, postDz);
    const lookTarget = this.decoyTarget ?? playerPos;
    const lookHorizDist = Math.hypot(
      lookTarget.x - this.position.x,
      lookTarget.z - this.position.z
    );

    this.mesh.position.copy(this.position);
    const lockRot =
      !this.decoyTarget &&
      ((this.role === 'lobber' && this.isWindingUp) ||
        (this.role === 'sniper' && this.isWindingUp && this.sniperAimLocked));
    if (!lockRot && lookHorizDist > 1e-4) {
      // Lock rotation during Lobber telegraph and Sniper final 0.25s lock so player sidesteps cleanly!
      this.mesh.lookAt(lookTarget.x, this.position.y, lookTarget.z);
    }

    if (this.meleeCooldownTimer > 0) {
      this.meleeCooldownTimer = Math.max(0, this.meleeCooldownTimer - safeDt);
    }

    // 3. Melee roles (Street Runners & Armored Enforcers) + Enforcer Ground Fizz-Wave Slam
    if (this.decoyTarget) {
      this.isWindingUp = false;
      this.isMeleeWindingUp = false;
      this.isSlamWindingUp = false;
      this.sniperAimLocked = false;
      this.muzzleRingMat.emissiveIntensity = 0;
      if (this.sniperLaserMesh) {
        this.sniperLaserMesh.visible = false;
      }
      this.releaseCurrentToken();
    } else if (this.role === 'runner' || this.role === 'enforcer' || this.isRushing) {
      if (this.isMeleeWindingUp) {
        this.meleeWindupTimer -= safeDt;
        if (this.meleeWindupTimer <= 0) {
          this.isMeleeWindingUp = false;
          if (
            postHorizDist <= GameConfig.combat.botMeleeRange + 0.45 &&
            Math.abs(aimY - (this.position.y + 0.85)) <= 1.9
          ) {
            this.stabTimer = 0.24;
            this.meleeCooldownTimer = GameConfig.bots.meleeCooldown;
            const sp = audioSynth.computeSpatial(this.position);
            if (sp.gain > 0.004) {
              audioSynth.playToothpickStab(sp.gain, sp.pan);
            }
            onMeleePlayer?.(GameConfig.combat.toothpickDamage);
          }
        }
      } else if (
        !this.isSlamWindingUp &&
        !this.isPouncingWindup &&
        postHorizDist <= GameConfig.combat.botMeleeRange &&
        Math.abs(aimY - (this.position.y + 0.85)) <= 1.8 &&
        this.meleeCooldownTimer <= 0 &&
        this.checkLineOfSight(playerPos, aimY, colliderSet)
      ) {
        this.isMeleeWindingUp = true;
        this.meleeWindupTimer =
          this.role === 'enforcer'
            ? GameConfig.bots.enforcerMeleeWindupSec
            : GameConfig.bots.runnerMeleeWindupSec;
      } else if (
        this.role === 'enforcer' &&
        !this.isSlamWindingUp &&
        !this.isMeleeWindingUp &&
        this.slamCooldownTimer <= 0 &&
        this.position.y <= supportY + 0.15 &&
        postHorizDist <= GameConfig.bots.enforcerSlamRange &&
        Math.abs(aimY - (this.position.y + 0.9)) <= 3.2 &&
        this.hasLineOfSight &&
        extras?.onEnforcerSlam
      ) {
        this.isSlamWindingUp = true;
        this.slamWindupTimer = GameConfig.bots.enforcerSlamTelegraphSec;
        const sp = audioSynth.computeSpatial(this.position);
        if (sp.gain > 0.004) {
          audioSynth.playBottleShake(sp.gain * 0.85, sp.pan);
        }
      }

      if (this.role === 'lobber' && this.isRushing) {
        this.rushTimer -= safeDt;
        if (this.rushTimer <= 0) {
          this.isRushing = false;
          this.hasCork = true;
          this.shootCooldown = 0.45 + Math.random() * 0.35;
          this.updateWeaponVisuals();
        }
      }
    } else if (this.role === 'sniper') {
      // 4a. Sniper Gull Ranged Engagement (tracking laser -> 0.25s lock -> fast bolt)
      if (this.isWindingUp) {
        this.windupTimer -= safeDt;
        const isLocked = this.windupTimer <= GameConfig.bots.sniperLockSec;
        if (!isLocked) {
          this.lockedAimTarget.set(playerPos.x, aimY, playerPos.z);
        } else if (!this.sniperAimLocked) {
          this.sniperAimLocked = true;
          const sp = audioSynth.computeSpatial(this.position);
          if (sp.gain > 0.004) {
            audioSynth.playSniperLock(sp.gain, sp.pan);
          }
        }

        this.computeSafeMuzzle(this.lockedAimTarget, this.lockedAimTarget.y, colliderSet);

        if (this.sniperLaserMesh && this.sniperLaserMat) {
          const laserDist = _safeMuzzle.distanceTo(this.lockedAimTarget);
          if (laserDist > 0.1) {
            this.sniperLaserMesh.visible = true;
            this.sniperLaserMesh.position.copy(_safeMuzzle);
            this.sniperLaserMesh.lookAt(this.lockedAimTarget);
            const widthScale = isLocked ? 2.4 : 1.15;
            this.sniperLaserMesh.scale.set(widthScale, widthScale, laserDist);
            this.sniperLaserMat.color.setHex(
              isLocked ? 0xfff3a1 : GameConfig.colors.sniperLaser
            );
            this.sniperLaserMat.opacity = isLocked ? 0.98 : 0.78;
          }
        }

        if (this.windupTimer <= 0) {
          this.isWindingUp = false;
          this.sniperAimLocked = false;
          this.muzzleRingMat.emissiveIntensity = 0;
          if (this.sniperLaserMesh) {
            this.sniperLaserMesh.visible = false;
          }

          _shootDir.subVectors(this.lockedAimTarget, _safeMuzzle);
          const sLen = _shootDir.length();
          if (sLen > 1e-4) {
            _shootDir.divideScalar(sLen);
          } else {
            _shootDir.set(0, 0, 1);
          }

          const shootCb = onShoot ?? this.legacyOnShoot;
          shootCb?.(_safeMuzzle.clone(), _shootDir.clone(), false, 'sniper_bolt', true);

          this.releaseCurrentToken();
          this.shootCooldown = GameConfig.bots.sniperCooldownSec * 0.82 + Math.random() * 0.5;
        }
      } else {
        if (this.sniperLaserMesh) {
          this.sniperLaserMesh.visible = false;
        }
        this.shootCooldown -= safeDt;
        if (this.shootCooldown <= 0 && postHorizDist <= GameConfig.bots.sniperRange) {
          const canSee = this.checkLineOfSight(playerPos, aimY, colliderSet);
          this.hasLineOfSight = canSee;
          if (canSee) {
            const granted = extras?.requestAttackToken
              ? extras.requestAttackToken(this.id)
              : true;
            if (granted) {
              this.hasAttackToken = true;
              this.isWindingUp = true;
              this.sniperAimLocked = false;
              this.windupTimer = GameConfig.bots.sniperTrackSec;
              this.lockedAimTarget.set(playerPos.x, aimY, playerPos.z);
            } else {
              this.shootCooldown = 0.18;
            }
          } else {
            this.shootCooldown = 0.15;
          }
        }
      }
    } else {
      // 4b. Bottle Lobber Ranged Engagement (0.45s Locked Telegraph + 3-Orb Horizontal Fan)
      if (!this.hasCork) {
        this.reloadTimer -= safeDt;
        if (this.reloadTimer <= 0) {
          this.hasCork = true;
          this.updateWeaponVisuals();
        }
      }

      if (this.isWindingUp) {
        this.windupTimer -= safeDt;
        if (this.windupTimer <= 0) {
          this.isWindingUp = false;
          this.muzzleRingMat.emissiveIntensity = 0;

          const isAntiCampMortar =
            (extras?.playerElevatedCampTimer ?? 0) >= GameConfig.player.perchAntiCampSec;

          this.computeSafeMuzzle(this.lockedAimTarget, this.lockedAimTarget.y, colliderSet);
          _shootDir.subVectors(this.lockedAimTarget, _safeMuzzle);
          const sLen = _shootDir.length();
          if (sLen > 1e-4) {
            _shootDir.divideScalar(sLen);
          } else {
            _shootDir.set(0, 0, 1);
          }

          if (isAntiCampMortar) {
            // Loft arcing mortar orb toward perch
            _shootDir.y += 0.42;
            _shootDir.normalize();
          }

          const shootCb = onShoot ?? this.legacyOnShoot;
          const spreadRad = THREE.MathUtils.degToRad(GameConfig.bots.lobberFanSpreadDeg);
          const fanOffsets = [-spreadRad, 0, spreadRad];
          for (let f = 0; f < 3; f++) {
            const ang = fanOffsets[f];
            const c = Math.cos(ang);
            const s = Math.sin(ang);
            _fanDir
              .set(
                _shootDir.x * c - _shootDir.z * s,
                _shootDir.y,
                _shootDir.x * s + _shootDir.z * c
              )
              .normalize();
            shootCb?.(
              _safeMuzzle.clone(),
              _fanDir.clone(),
              isAntiCampMortar,
              'enemy_orb',
              f === 1
            );
          }

          this.releaseCurrentToken();
          this.hasCork = false;
          this.reloadTimer = 1.05;
          this.shootCooldown = 1.25 + Math.random() * 0.85;
          this.updateWeaponVisuals();
        }
      } else {
        this.shootCooldown -= safeDt;
        const playerCamping =
          (extras?.playerElevatedCampTimer ?? 0) >= GameConfig.player.perchAntiCampSec;
        if (
          this.hasCork &&
          this.shootCooldown <= 0 &&
          postHorizDist <= GameConfig.bots.shootRange
        ) {
          const canSee = playerCamping || this.checkLineOfSight(playerPos, aimY, colliderSet);
          this.hasLineOfSight = canSee;
          if (canSee) {
            const granted = extras?.requestAttackToken
              ? extras.requestAttackToken(this.id)
              : true;
            if (granted) {
              this.hasAttackToken = true;
              this.isWindingUp = true;
              this.windupTimer = GameConfig.bots.lobberTelegraphSec;
              // Lock aim target at telegraph start so slides/air-dodges beat it cleanly!
              this.lockedAimTarget.set(playerPos.x, aimY, playerPos.z);
              const sp = audioSynth.computeSpatial(this.position);
              if (sp.gain > 0.004) {
                audioSynth.playBottleShake(sp.gain * 0.8, sp.pan);
              }
            } else {
              this.shootCooldown = 0.18;
            }
          } else {
            this.shootCooldown = 0.15;
          }
        }
      }
    }

    this.updateProceduralAnimation(safeDt);
    this.updateHpBar(safeDt, playerPos);
  }

  private updateProceduralAnimation(dt: number): void {
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const baseSpd =
      this.role === 'runner'
        ? GameConfig.bots.runnerSpeed
        : this.role === 'enforcer'
          ? GameConfig.bots.enforcerSpeed
          : GameConfig.bots.lobberSpeed;
    const isEnforcer = this.role === 'enforcer' && !this.isPassive;
    const isRunner = this.role === 'runner' && !this.isPassive;
    const speedRatio = Math.min(1.6, horizSpeed / baseSpd);
    const cadence = isEnforcer ? 8.2 : isRunner ? 17.5 : 11.5;

    if (speedRatio > 0.05) {
      this.walkPhase += dt * cadence * Math.max(0.6, speedRatio);
    }

    const stride = Math.sin(this.walkPhase);
    const hopAmp = isEnforcer ? 0.075 : 0.045;
    const hop = Math.abs(stride) * hopAmp * Math.min(1, speedRatio);
    let flinchOffset = 0;
    let flinchPitch = 0;
    if (this.flinchTimer > 0) {
      this.flinchTimer = Math.max(0, this.flinchTimer - dt);
      const t = this.flinchTimer / 0.22;
      flinchOffset = Math.sin(t * Math.PI) * 0.08;
      flinchPitch = -Math.sin(t * Math.PI) * 0.22;
    }

    // Startled spot-hop reaction + periodic blinking & intense brow glare
    let spotHop = 0;
    let spotStretchY = 1.0;
    let spotSquashXZ = 1.0;
    if (this.spotReactTimer > 0) {
      this.spotReactTimer = Math.max(0, this.spotReactTimer - dt);
      const st = this.spotReactTimer / 0.22;
      const arc = Math.sin(st * Math.PI);
      spotHop = arc * 0.24;
      spotStretchY = 1.0 + arc * 0.18;
      spotSquashXZ = 1.0 - arc * 0.1;
    }

    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkDuration = 0.11;
      this.blinkTimer = 1.6 + Math.random() * 2.6;
    }
    if (this.blinkDuration > 0) {
      this.blinkDuration = Math.max(0, this.blinkDuration - dt);
    }

    const isAggressiveWindup =
      this.isWindingUp ||
      this.isMeleeWindingUp ||
      this.isPouncingWindup ||
      this.isSlamWindingUp;
    const eyeScaleY =
      this.blinkDuration > 0
        ? 0.12
        : this.flinchTimer > 0 || this.spotReactTimer > 0
          ? 1.32
          : isAggressiveWindup
            ? 0.62
            : 1.0;
    const eyeScaleXZ =
      this.flinchTimer > 0 || this.spotReactTimer > 0 ? 1.2 : 1.0;
    for (let i = 0; i < this.eyeMeshes.length; i++) {
      this.eyeMeshes[i].scale.set(eyeScaleXZ, eyeScaleY, eyeScaleXZ);
    }
    const browY =
      this.flinchTimer > 0 || this.spotReactTimer > 0
        ? 1.06
        : isAggressiveWindup
          ? 1.015
          : 1.035;
    for (let i = 0; i < this.browMeshes.length; i++) {
      this.browMeshes[i].position.y = browY;
    }

    const fizzSwell = this._isCarbonated
      ? 1.06 + Math.sin(performance.now() * 0.016) * 0.035
      : 1.0;

    if (this.isPouncingWindup) {
      // Crouch telegraph (~0.3s) before Wing-Pounce
      this.visualRoot.scale.set(fizzSwell, 0.68 * fizzSwell, fizzSwell);
      this.visualRoot.position.y = -0.14;
      this.visualRoot.rotation.z = 0;
      this.visualRoot.rotation.x = 0.42;
      this.wingLeftPivot.rotation.z = -1.15;
      this.wingRightPivot.rotation.z = 1.15;
      this.legLeftPivot.rotation.set(-0.45, 0, 0);
      this.legRightPivot.rotation.set(-0.45, 0, 0);
    } else if (this.isSlamWindingUp) {
      const slamT =
        1.0 - Math.max(0, this.slamWindupTimer / GameConfig.bots.enforcerSlamTelegraphSec);
      this.visualRoot.scale.set(fizzSwell, fizzSwell, fizzSwell);
      this.visualRoot.position.y = Math.sin(slamT * Math.PI) * 0.48 + flinchOffset;
      this.visualRoot.rotation.z = 0;
      this.visualRoot.rotation.x = -0.22 * Math.sin(slamT * Math.PI);
      this.wingLeftPivot.rotation.z = -(0.88 + slamT * 0.35);
      this.wingRightPivot.rotation.z = 0.88 + slamT * 0.35;
      this.legLeftPivot.rotation.set(0.55 * slamT, 0, 0);
      this.legRightPivot.rotation.set(0.55 * slamT, 0, 0);
    } else {
      if (isEnforcer) {
        const waddleBounce = Math.abs(stride) * Math.min(1, speedRatio);
        const stretchY = 1.0 - waddleBounce * 0.065;
        const squashXZ = 1.0 + waddleBounce * 0.055;
        this.visualRoot.scale.set(
          fizzSwell * squashXZ * spotSquashXZ,
          fizzSwell * stretchY * spotStretchY,
          fizzSwell * squashXZ * spotSquashXZ
        );
      } else {
        this.visualRoot.scale.set(
          fizzSwell * spotSquashXZ,
          fizzSwell * spotStretchY,
          fizzSwell * spotSquashXZ
        );
      }
      const sprintLean =
        isRunner ? 0.28 : this.isMeleeWindingUp ? -0.18 : 0.08 * Math.min(1, speedRatio);
      // Lively pigeon waddle, neck-bob & curious idle sway so birds never look stiff
      const idleClock = performance.now() * 0.003;
      const idlePeck = speedRatio < 0.2 ? Math.sin(idleClock * 1.8 + this.voicePitch * 7) * 0.09 : 0;
      const strideBobPitch = Math.sin(this.walkPhase * 2.0) * 0.08 * Math.min(1, speedRatio);

      this.visualRoot.position.y = hop * 1.45 + flinchOffset + spotHop;
      const rollAmp = isEnforcer ? 0.22 : 0.13;
      this.visualRoot.rotation.z =
        stride * rollAmp * Math.min(1, speedRatio) +
        (speedRatio < 0.2 ? Math.sin(idleClock + this.voicePitch * 5) * 0.05 : 0);
      this.visualRoot.rotation.x = sprintLean + strideBobPitch + idlePeck + flinchPitch;

      const spotWingFlare = this.spotReactTimer > 0 ? 0.65 : 0;
      const wingBase = (this.isMeleeWindingUp ? 0.72 : isRunner ? 0.42 : 0.14) + spotWingFlare;
      const wingFlap = this.isPouncingAirborne
        ? Math.sin(performance.now() * 0.032) * 0.55
        : isRunner
          ? Math.sin(this.walkPhase * 1.6) * 0.32
          : Math.sin(this.walkPhase * 1.4) * 0.16 * Math.min(1, speedRatio) +
            Math.sin(idleClock * 2.0) * 0.04;
      this.wingLeftPivot.rotation.z = -(wingBase + wingFlap);
      this.wingRightPivot.rotation.z = wingBase + wingFlap;

      if (this.isPouncingAirborne) {
        this.legLeftPivot.rotation.set(0.75, 0, -0.08);
        this.legRightPivot.rotation.set(0.75, 0, 0.08);
      } else {
        const strideAmp = (isRunner ? 0.96 : isEnforcer ? 0.72 : 0.84) * Math.min(1.15, speedRatio);
        const legSwing = stride * strideAmp;
        const waddleSplay = Math.abs(stride) * 0.07 * Math.min(1, speedRatio);
        this.legLeftPivot.rotation.set(legSwing, 0, -waddleSplay);
        this.legRightPivot.rotation.set(-legSwing, 0, waddleSplay);
      }
    }

    // Piazza Spritz Mortar shake & glow telegraph (0.45s) / Sniper laser charge
    if (this.isWindingUp && this.role === 'lobber') {
      const pulse = 1.0 - Math.max(0, this.windupTimer / GameConfig.bots.lobberTelegraphSec);
      const shake = Math.sin(pulse * Math.PI * 10) * 0.16;
      const throb = 0.5 + 0.5 * Math.sin(pulse * Math.PI * 8);
      this.popgunGroup.rotation.x = -0.32 * pulse + shake;
      this.popgunGroup.position.z = 0.28 - 0.05 * pulse;
      this.popgunGroup.scale.setScalar(1.22 + 0.14 * throb);
      this.muzzleRingMat.emissiveIntensity = 1.0 + pulse * 1.8;
      if (this.lobberBottleMat) {
        this.lobberBottleMat.color.setHex(0xff9f43);
        this.lobberBottleMat.emissive.setHex(0xff5500);
        this.lobberBottleMat.emissiveIntensity = 1.55 + pulse * 1.45 + throb * 0.65;
      }
    } else if (this.isWindingUp && this.role === 'sniper') {
      this.popgunGroup.rotation.x = 0;
      this.popgunGroup.position.z = 0.28;
      this.muzzleRingMat.emissiveIntensity = this.sniperAimLocked ? 2.6 : 1.1;
    } else {
      this.popgunGroup.rotation.x = 0;
      this.popgunGroup.position.z = 0.28;
      this.muzzleRingMat.emissiveIntensity = 0;
      if (this.lobberBottleMat) {
        this.popgunGroup.scale.setScalar(1.22);
        this.lobberBottleMat.color.setHex(0xff6b1a);
        this.lobberBottleMat.emissive.setHex(0xea580c);
        this.lobberBottleMat.emissiveIntensity = 0.78;
      }
    }

    if (this.sniperGlintMesh) {
      const glintScale = this.isWindingUp
        ? this.sniperAimLocked
          ? 1.7
          : 1.25
        : 0.92 + 0.16 * Math.sin(performance.now() * 0.008);
      this.sniperGlintMesh.scale.setScalar(glintScale);
      this.sniperGlintMesh.rotation.y += dt * 3.2;
    }

    // Toothpick lunge / melee windup
    if (this.isMeleeWindingUp) {
      this.toothpickGroup.position.z = 0.18;
      this.toothpickGroup.rotation.x = -0.45;
    } else if (this.stabTimer > 0) {
      this.stabTimer = Math.max(0, this.stabTimer - dt);
      const stabNorm = 1.0 - this.stabTimer / 0.24;
      const lunge = Math.sin(stabNorm * Math.PI) * 0.34;
      this.toothpickGroup.position.z = 0.30 + lunge;
      this.toothpickGroup.rotation.x = lunge * 0.25;
    } else {
      this.toothpickGroup.position.z = 0.30;
      this.toothpickGroup.rotation.x = 0;
    }
  }
}
