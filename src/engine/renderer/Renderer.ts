import * as THREE from 'three';
import { GameConfig } from '../../game/config/GameConfig.js';
import type { WorldGridBlueprint, WorldId } from '../../game/types/WorldTypes.js';

export const RENDER_LAYER_WORLD = 0;
export const RENDER_LAYER_LOCAL_PLAYER_3P = 1;

export type EnvironmentFreezeState = 'normal' | 'freeze' | 'blizzard' | 'thaw';
export type BossAtmosphereMode = 'none' | 'ice_freeze' | 'nicobar_prism' | 'archangel_divine';

export interface CorkedAtmosphereUserData {
  skyColor: number;
  sunColor: number;
  freezeAmount: number;
}

interface BossAtmosphereOverride {
  skyColor: number;
  fogColor: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  sunColor: number;
  sunIntensityMult: number;
  fillColor: number;
  skyDomeTint: number;
}

const BOSS_ATMOSPHERE_PRESETS: Record<
  Exclude<BossAtmosphereMode, 'none' | 'ice_freeze'>,
  BossAtmosphereOverride
> = {
  nicobar_prism: {
    skyColor: 0x1b1536,
    fogColor: 0x1b1536,
    fogDensity: 0.008,
    hemiSky: 0x8b6dff,
    hemiGround: 0x22163b,
    sunColor: 0xc4b5fd,
    sunIntensityMult: 0.85,
    fillColor: 0x4e3b88,
    skyDomeTint: 0x261d4a,
  },
  archangel_divine: {
    skyColor: 0x2b2012,
    fogColor: 0x4a3518,
    fogDensity: 0.0085,
    hemiSky: 0xffd97d,
    hemiGround: 0x6b4b1e,
    sunColor: 0xffe29a,
    sunIntensityMult: 1.25,
    fillColor: 0xffc95c,
    skyDomeTint: 0x4d3618,
  },
};

const WORLD_SUN_POSITIONS: Record<BaseWorldTheme, readonly [number, number, number]> = {
  venice: [-48, 68, 38],
  paris: [73, 46, -22],
  newyork: [36, 46, -69],
};

interface AtmosphereBaseline {
  skyColor: number;
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  fillColor: number;
}

const FREEZE_PALETTE = {
  skyColor: 0x94c5e8,
  fogColor: 0xb8dcf2,
  sunColor: 0xdbeafe,
  hemiSky: 0xe0f2fe,
  hemiGround: 0x476580,
  fillColor: 0x7dd3fc,
  skyDomeTint: 0xaad6f2,
} as const;

const BLIZZARD_PALETTE = {
  skyColor: 0x7eaed3,
  fogColor: 0x9bc4df,
  sunColor: 0xc8def5,
  hemiSky: 0xcbe6fb,
  hemiGround: 0x3b5670,
  fillColor: 0x67c4f2,
  skyDomeTint: 0x89b7d9,
} as const;

type BaseWorldTheme = 'venice' | 'paris' | 'newyork';

function toBaseWorldTheme(worldId: WorldId): BaseWorldTheme {
  if (worldId === 'paris' || worldId === 'paris_duel') return 'paris';
  if (worldId === 'newyork' || worldId === 'newyork_duel') return 'newyork';
  return 'venice';
}

export class Renderer {
  public renderer: THREE.WebGLRenderer;
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;

  private container: HTMLElement;
  private readonly isTouchDevice: boolean;
  private readonly isSoftwareRenderer: boolean;
  private shadowWarmupFrames = 2;
  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private fillLight!: THREE.DirectionalLight;
  private skyMesh: THREE.Mesh | null = null;
  private skyGeo: THREE.SphereGeometry | null = null;
  private skyMat: THREE.MeshBasicMaterial | null = null;
  private skyTex: THREE.CanvasTexture | null = null;
  private skyCanvas: HTMLCanvasElement | null = null;
  private pmremGenerator: THREE.PMREMGenerator | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private disposed = false;

  private baselineAtmosphere: AtmosphereBaseline = {
    skyColor: GameConfig.colors.romeSky,
    fogColor: GameConfig.colors.romeFog,
    fogDensity: 0.014,
    sunColor: GameConfig.colors.romeSun,
    sunIntensity: 2.35,
    hemiSky: GameConfig.colors.romeHemiSky,
    hemiGround: GameConfig.colors.romeHemiGround,
    fillColor: 0x7fd8d2,
  };
  private currentFreezeBlend = 0;
  private targetFreezeBlend = 0;
  private currentFogDensityMult = 1.0;
  private targetFogDensityMult = 1.0;
  private bossAtmosphereMode: BossAtmosphereMode = 'none';
  private atmosphereDirty = false;

  private readonly scratchColorA = new THREE.Color();
  private readonly scratchColorB = new THREE.Color();
  private readonly scratchColorC = new THREE.Color();

  private readonly handleResize = (): void => {
    if (this.disposed) {
      return;
    }

    const { width, height } = this.getViewportSize();
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.getTargetPixelRatio());
    this.renderer.setSize(width, height);
  };

  constructor(container: HTMLElement) {
    this.container = container;
    this.isTouchDevice = Renderer.detectTouchDevice();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(GameConfig.colors.romeSky);
    this.scene.fog = new THREE.FogExp2(GameConfig.colors.romeFog, 0.014);

    const { width, height } = this.getViewportSize();
    this.camera = new THREE.PerspectiveCamera(
      GameConfig.player.baseFov,
      width / height,
      0.1,
      680
    );
    this.camera.layers.enable(RENDER_LAYER_WORLD);
    this.camera.layers.disable(RENDER_LAYER_LOCAL_PLAYER_3P);

    this.isSoftwareRenderer = Renderer.probeSoftwareRenderer();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareRenderer,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.getTargetPixelRatio());
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = !this.isTouchDevice;
    this.renderer.shadowMap.type = this.isSoftwareRenderer
      ? THREE.BasicShadowMap
      : THREE.PCFSoftShadowMap;
    if (this.isSoftwareRenderer) {
      // Bake crisp architectural shadows once on load/world switch instead of re-rasterizing 100% static buildings every frame on CPU WebGL
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
    }

    this.container.appendChild(this.renderer.domElement);

    this.setupLighting();
    this.setupSkybox();
    this.setupResize();

    this.scene.userData.__corkedRendererBridge = {
      setBossAtmosphere: (mode: BossAtmosphereMode): void => {
        this.setBossAtmosphere(mode);
      },
    };
    this.syncSceneAtmosphereUserData();
  }

  private static probeSoftwareRenderer(): boolean {
    try {
      if (typeof document === 'undefined') return false;
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return false;
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const name = String(
        dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
      );
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /swiftshader|llvmpipe|software|mesa offscreen/i.test(name);
    } catch {
      return false;
    }
  }

  private static detectTouchDevice(): boolean {
    const hasWindow = typeof window !== 'undefined';
    if (hasWindow && typeof window.matchMedia === 'function') {
      const hasCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
      const hasFinePointer = window.matchMedia('(pointer: fine)').matches;
      return hasCoarsePointer && !hasFinePointer;
    }
    const hasNavigator = typeof navigator !== 'undefined';
    return (
      (hasWindow && 'ontouchstart' in window) ||
      (hasNavigator && navigator.maxTouchPoints > 0)
    );
  }

  private getTargetPixelRatio(): number {
    const dpr = (typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1;
    if (this.isSoftwareRenderer) {
      return Math.min(dpr, 0.65);
    }
    return Math.min(dpr, this.isTouchDevice ? 1.5 : 2);
  }

  private getViewportSize(): { width: number; height: number } {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth || 1);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight || 1);
    return { width, height };
  }

  private setupLighting(): void {
    // Golden-hour sky/ground ambient bounce
    this.hemiLight = new THREE.HemisphereLight(
      GameConfig.colors.romeHemiSky,
      GameConfig.colors.romeHemiGround,
      this.isSoftwareRenderer ? 1.08 : 0.85
    );
    this.scene.add(this.hemiLight);

    // Primary warm golden directional sunlight covering the full 144m x 144m arena
    this.sunLight = new THREE.DirectionalLight(GameConfig.colors.romeSun, 2.35);
    this.sunLight.position.set(-48, 68, 38);
    this.sunLight.castShadow = true;
    const shadowRes = this.isTouchDevice || this.isSoftwareRenderer ? 1024 : 2048;
    this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 220;
    this.sunLight.shadow.camera.left = -88;
    this.sunLight.shadow.camera.right = 88;
    this.sunLight.shadow.camera.top = 88;
    this.sunLight.shadow.camera.bottom = -88;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.038;
    this.scene.add(this.sunLight);

    // Cool-emerald lagoon/sky bounce fill so shadow faces glow with Mediterranean light
    this.fillLight = new THREE.DirectionalLight(0x7fd8d2, this.isSoftwareRenderer ? 0.44 : 0.32);
    this.fillLight.position.set(42, 18, -36);
    this.fillLight.castShadow = false;
    this.scene.add(this.fillLight);
  }

  private buildEnvironmentMap(worldId: WorldId): void {
    if (this.disposed || this.isSoftwareRenderer) {
      return;
    }

    const configs: Record<
      BaseWorldTheme,
      {
        zenith: number;
        horizon: number;
        nadir: number;
        sunColor: number;
        sunIntensity: number;
        sunPos: readonly [number, number, number];
        sidePanelA: number;
        sidePanelB: number;
        bottomPanel: number;
      }
    > = {
      venice: {
        zenith: 0x1f5fa6,
        horizon: 0xf6e2be,
        nadir: 0x1b7a74,
        sunColor: 0xfff2cf,
        sunIntensity: 4.2,
        sunPos: [-24, 34, 19],
        sidePanelA: 0xd97d48, // Warm terracotta facade bounce
        sidePanelB: 0xeab66a, // Sunlit ochre bounce
        bottomPanel: 0x1f8e88, // Emerald-blue Venetian lagoon bounce
      },
      paris: {
        zenith: 0x386ca8,
        horizon: 0xf6d8ad,
        nadir: 0x7a6d62,
        sunColor: 0xffe8be,
        sunIntensity: 3.9,
        sunPos: [36.5, 23, -11],
        sidePanelA: 0xe8cfa8, // Warm Lutetian limestone bounce
        sidePanelB: 0x9ab6d4, // Parisian zinc-sky bounce
        bottomPanel: 0x8c7f70, // Warm cobblestone bounce
      },
      newyork: {
        zenith: 0x5686b8,
        horizon: 0xebe3d5,
        nadir: 0x6e655a,
        sunColor: 0xfff3de,
        sunIntensity: 3.8,
        sunPos: [18, 23, -34.5],
        sidePanelA: 0xdacbb4, // Warm Midtown limestone bounce
        sidePanelB: 0xc49c84, // Warm Manhattan brownstone bounce
        bottomPanel: 0x73695d,
      },
    };

    const cfg = configs[toBaseWorldTheme(worldId)];
    const envScene = new THREE.Scene();
    const disposables: Array<{ dispose(): void }> = [];

    try {
      if (!this.pmremGenerator) {
        this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
      }

      // Procedural gradient sky dome for ambient IBL dome radiance
      const domeGeo = new THREE.SphereGeometry(40, 24, 16);
      const posAttr = domeGeo.attributes.position;
      const colors = new Float32Array(posAttr.count * 3);
      const zenithCol = new THREE.Color(cfg.zenith);
      const horizonCol = new THREE.Color(cfg.horizon);
      const nadirCol = new THREE.Color(cfg.nadir);
      const tempCol = new THREE.Color();

      for (let i = 0; i < posAttr.count; i++) {
        const ny = posAttr.getY(i) / 40;
        if (ny >= 0) {
          tempCol.copy(horizonCol).lerp(zenithCol, Math.pow(ny, 0.55));
        } else {
          tempCol.copy(horizonCol).lerp(nadirCol, Math.pow(-ny, 0.65));
        }
        colors[i * 3] = tempCol.r;
        colors[i * 3 + 1] = tempCol.g;
        colors[i * 3 + 2] = tempCol.b;
      }
      domeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const domeMat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.BackSide,
        depthWrite: false,
      });
      disposables.push(domeGeo, domeMat);
      envScene.add(new THREE.Mesh(domeGeo, domeMat));

      // Bright HDR-boosted sun disc for crisp PBR specular highlights
      const sunGeo = new THREE.CircleGeometry(6.8, 24);
      const sunMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(cfg.sunColor).multiplyScalar(cfg.sunIntensity),
        side: THREE.DoubleSide,
      });
      disposables.push(sunGeo, sunMat);
      const sunMesh = new THREE.Mesh(sunGeo, sunMat);
      sunMesh.position.set(cfg.sunPos[0], cfg.sunPos[1], cfg.sunPos[2]);
      sunMesh.lookAt(0, 0, 0);
      envScene.add(sunMesh);

      // Warm side bounce panels & bottom lagoon/ground panel
      const panelGeo = new THREE.PlaneGeometry(34, 16);
      disposables.push(panelGeo);

      const panelSpecs: readonly { pos: readonly [number, number, number]; color: number; mult: number }[] = [
        { pos: [26, 2, 0], color: cfg.sidePanelA, mult: 1.35 },
        { pos: [-26, 2, 0], color: cfg.sidePanelB, mult: 1.25 },
        { pos: [0, 2, -26], color: cfg.sidePanelA, mult: 1.15 },
        { pos: [0, 2, 26], color: cfg.sidePanelB, mult: 1.2 },
      ];
      for (const spec of panelSpecs) {
        const panelMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(spec.color).multiplyScalar(spec.mult),
          side: THREE.DoubleSide,
        });
        disposables.push(panelMat);
        const panel = new THREE.Mesh(panelGeo, panelMat);
        panel.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
        panel.lookAt(0, 0, 0);
        envScene.add(panel);
      }

      const bottomGeo = new THREE.PlaneGeometry(56, 56);
      const bottomMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(cfg.bottomPanel).multiplyScalar(1.2),
        side: THREE.DoubleSide,
      });
      disposables.push(bottomGeo, bottomMat);
      const bottomPanel = new THREE.Mesh(bottomGeo, bottomMat);
      bottomPanel.position.set(0, -18, 0);
      bottomPanel.rotation.x = -Math.PI / 2;
      envScene.add(bottomPanel);

      const nextEnvRT = this.pmremGenerator.fromScene(envScene, 0.035);
      if (this.envRT) {
        this.envRT.dispose();
      }
      this.envRT = nextEnvRT;
      this.scene.environment = nextEnvRT.texture;
    } catch {
      // Restricted software/headless WebGL contexts may lack float texture extensions
    } finally {
      for (const resource of disposables) {
        resource.dispose();
      }
    }
  }

  private setupSkybox(): void {
    this.buildEnvironmentMap('venice');
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    this.skyCanvas = canvas;

    this.paintSkybox('venice');

    this.skyTex = new THREE.CanvasTexture(canvas);
    this.skyTex.colorSpace = THREE.SRGBColorSpace;
    this.skyTex.wrapS = THREE.RepeatWrapping;
    this.skyTex.wrapT = THREE.ClampToEdgeWrapping;

    this.skyGeo = new THREE.SphereGeometry(560, 32, 20);
    this.skyMat = new THREE.MeshBasicMaterial({
      map: this.skyTex,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    this.skyMesh = new THREE.Mesh(this.skyGeo, this.skyMat);
    this.skyMesh.renderOrder = -10;
    this.skyMesh.frustumCulled = false;
    this.skyMesh.raycast = () => {};
    this.scene.add(this.skyMesh);
  }

  private paintSkybox(worldId: WorldId = 'venice'): void {
    const canvas = this.skyCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const sx = w / 512;
    const sy = h / 256;

    // Match Venice sun dome corona to directional sunLight (-48, 68, 38) in equirectangular UV space
    const venicePhi = Math.atan2(38, 48);
    const veniceTheta = Math.acos(68 / Math.hypot(-48, 68, 38));
    const veniceSunX = (venicePhi / (Math.PI * 2)) * w;
    const veniceSunY = (veniceTheta / Math.PI) * h;

    const palettes: Record<
      BaseWorldTheme,
      {
        stops: readonly [number, string][];
        sunX: number;
        sunY: number;
        sunRadius: number;
        glowRadius: number;
        sunCore: string;
        sunGlow: readonly [string, string, string];
        sunGlowFade?: string;
        cloudRgb: string;
        cloudUndersideRgb?: string;
        cloudHighlightRgb?: string;
        cloudAlphas: readonly [number, number, number, number];
        sunbeams: boolean;
        painterlyCumulus: boolean;
      }
    > = {
      venice: {
        stops: [
          [0.0, '#1f5fa6'],
          [0.21, '#4a98d4'],
          [0.39, '#9bd3ec'],
          [0.49, '#f6e2be'],
          [0.56, '#ecc48f'],
          [0.72, '#cf9464'],
          [1.0, '#9e6742'],
        ],
        sunX: veniceSunX,
        sunY: veniceSunY,
        sunRadius: 24,
        glowRadius: 210,
        sunCore: '#fffbef',
        sunGlow: [
          'rgba(255, 250, 224, 0.96)',
          'rgba(255, 226, 152, 0.68)',
          'rgba(249, 179, 102, 0.24)',
        ],
        cloudRgb: '255, 248, 232',
        cloudUndersideRgb: '154, 168, 212',
        cloudAlphas: [0.58, 0.52, 0.54, 0.48],
        sunbeams: false,
        painterlyCumulus: true,
      },
      paris: {
        stops: [
          [0.0, '#2c5e9e'],
          [0.2, '#5c8fc6'],
          [0.37, '#9cc2e2'],
          [0.48, '#f7e1bc'],
          [0.56, '#f3be84'],
          [0.72, '#c88d68'],
          [1.0, '#78655c'],
        ],
        sunX: 280 * sx,
        sunY: 104 * sy,
        sunRadius: 19 * sx,
        glowRadius: 165 * sx,
        sunCore: '#fff9e6',
        sunGlow: [
          'rgba(255, 246, 214, 0.96)',
          'rgba(255, 214, 146, 0.68)',
          'rgba(244, 166, 104, 0.26)',
        ],
        cloudRgb: '255, 245, 226',
        cloudUndersideRgb: '156, 168, 206',
        cloudAlphas: [0.52, 0.46, 0.48, 0.4],
        sunbeams: true,
        painterlyCumulus: true,
      },
      newyork: {
        stops: [
          [0.0, '#4a7eb3'],
          [0.23, '#7da8d4'],
          [0.39, '#b8d1e6'],
          [0.5, '#efe7da'],
          [0.58, '#dfd6c7'],
          [0.76, '#9c9284'],
          [1.0, '#5e564c'],
        ],
        sunX: 345 * sx,
        sunY: 106 * sy,
        sunRadius: 17 * sx,
        glowRadius: 145 * sx,
        sunCore: '#fffcf0',
        sunGlow: [
          'rgba(255, 250, 235, 0.96)',
          'rgba(245, 236, 218, 0.68)',
          'rgba(218, 206, 188, 0.26)',
        ],
        sunGlowFade: 'rgba(239, 231, 218, 0)',
        cloudRgb: '252, 248, 240',
        cloudUndersideRgb: '164, 174, 188',
        cloudHighlightRgb: '255, 253, 248',
        cloudAlphas: [0.46, 0.38, 0.42, 0.34],
        sunbeams: false,
        painterlyCumulus: true,
      },
    };

    const p = palettes[toBaseWorldTheme(worldId)];

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    for (const [offset, color] of p.stops) {
      grad.addColorStop(offset, color);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    if (p.sunbeams) {
      const rays: readonly [number, number, number][] = [
        [-115 * sx, -35 * sx, 0.16],
        [-45 * sx, 25 * sx, 0.22],
        [15 * sx, 78 * sx, 0.18],
        [75 * sx, 135 * sx, 0.14],
      ];
      for (const [dx0, dx1, alpha] of rays) {
        const beamGrad = ctx.createLinearGradient(p.sunX, p.sunY, p.sunX + (dx0 + dx1) * 0.5, h * 0.72);
        beamGrad.addColorStop(0.0, `rgba(255, 232, 158, ${alpha})`);
        beamGrad.addColorStop(1.0, 'rgba(255, 232, 158, 0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(p.sunX - 6 * sx, p.sunY);
        ctx.lineTo(p.sunX + 6 * sx, p.sunY);
        ctx.lineTo(p.sunX + dx1, h * 0.74);
        ctx.lineTo(p.sunX + dx0, h * 0.74);
        ctx.closePath();
        ctx.fill();
      }
    }

    const drawSunAt = (sunX: number) => {
      const sunGlow = ctx.createRadialGradient(sunX, p.sunY, 4 * sx, sunX, p.sunY, p.glowRadius);
      sunGlow.addColorStop(0.0, p.sunGlow[0]);
      sunGlow.addColorStop(0.18, p.sunGlow[1]);
      sunGlow.addColorStop(0.48, p.sunGlow[2]);
      sunGlow.addColorStop(1.0, p.sunGlowFade ?? 'rgba(255, 200, 120, 0)');
      ctx.fillStyle = sunGlow;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = p.sunCore;
      ctx.beginPath();
      ctx.arc(sunX, p.sunY, p.sunRadius, 0, Math.PI * 2);
      ctx.fill();
    };

    drawSunAt(p.sunX);
    if (p.sunX < p.glowRadius) {
      drawSunAt(p.sunX + w);
    } else if (p.sunX > w - p.glowRadius) {
      drawSunAt(p.sunX - w);
    }

    const drawSoftPuff = (
      px: number,
      py: number,
      rx: number,
      ry: number,
      rgb: string,
      alpha: number
    ) => {
      const clampedAlpha = Math.max(0, Math.min(1, alpha));
      if (clampedAlpha <= 0 || rx <= 0 || ry <= 0) {
        return;
      }

      const paintAt = (cx: number) => {
        ctx.save();
        ctx.translate(cx, py);
        ctx.scale(rx, ry);
        const puffGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        puffGrad.addColorStop(0.0, `rgba(${rgb}, ${clampedAlpha})`);
        puffGrad.addColorStop(0.38, `rgba(${rgb}, ${clampedAlpha * 0.72})`);
        puffGrad.addColorStop(0.72, `rgba(${rgb}, ${clampedAlpha * 0.24})`);
        puffGrad.addColorStop(1.0, `rgba(${rgb}, 0)`);
        ctx.fillStyle = puffGrad;
        ctx.beginPath();
        ctx.arc(0, 0, 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };

      paintAt(px);
      if (px - rx < 0) {
        paintAt(px + w);
      } else if (px + rx > w) {
        paintAt(px - w);
      }
    };

    if (p.painterlyCumulus && p.cloudUndersideRgb) {
      const drawCumulusBank = (cx: number, cy: number, rx: number, ry: number, alpha: number) => {
        const undersideLobes: readonly [number, number, number, number, number][] = [
          [0, 0.26, 1.12, 0.92, 0.56],
          [-0.52, 0.3, 0.84, 0.76, 0.5],
          [0.54, 0.3, 0.8, 0.74, 0.5],
          [-0.94, 0.36, 0.58, 0.56, 0.4],
          [0.96, 0.36, 0.56, 0.54, 0.4],
        ];
        for (const [ox, oy, srX, srY, mult] of undersideLobes) {
          drawSoftPuff(cx + rx * ox, cy + ry * oy, rx * srX, ry * srY, p.cloudUndersideRgb!, alpha * mult);
        }

        const bodyLobes: readonly [number, number, number, number, number][] = [
          [0, 0.04, 1.06, 0.98, 1.0],
          [-0.5, 0.14, 0.8, 0.82, 0.92],
          [0.52, 0.16, 0.78, 0.8, 0.92],
          [-0.92, 0.24, 0.56, 0.58, 0.76],
          [0.95, 0.24, 0.54, 0.56, 0.76],
          [-0.22, -0.22, 0.66, 0.72, 0.9],
          [0.24, -0.16, 0.62, 0.68, 0.88],
          [0.02, -0.34, 0.5, 0.58, 0.82],
        ];
        for (const [ox, oy, srX, srY, mult] of bodyLobes) {
          drawSoftPuff(cx + rx * ox, cy + ry * oy, rx * srX, ry * srY, p.cloudRgb, alpha * mult);
        }

        const highlightLobes: readonly [number, number, number, number, number][] = [
          [-0.16, -0.32, 0.56, 0.5, 0.68],
          [0.18, -0.26, 0.5, 0.46, 0.62],
          [-0.46, -0.06, 0.46, 0.42, 0.52],
          [0.46, -0.04, 0.44, 0.4, 0.48],
        ];
        for (const [ox, oy, srX, srY, mult] of highlightLobes) {
          drawSoftPuff(cx + rx * ox, cy + ry * oy, rx * srX, ry * srY, p.cloudHighlightRgb ?? '255, 253, 244', alpha * mult);
        }
      };

      const banks: readonly [number, number, number, number, number][] = [
        [165, 118, 92, 22, p.cloudAlphas[3] * 0.78],
        [585, 110, 102, 24, p.cloudAlphas[1] * 0.8],
        [840, 126, 86, 20, p.cloudAlphas[3] * 0.74],
        [240, 178, 112, 26, p.cloudAlphas[0]],
        [455, 154, 134, 31, p.cloudAlphas[1]],
        [680, 186, 116, 26, p.cloudAlphas[2]],
        [885, 164, 122, 28, p.cloudAlphas[3]],
        [35, 192, 94, 22, p.cloudAlphas[2] * 0.88],
      ];
      for (const [cx, cy, rx, ry, alpha] of banks) {
        drawCumulusBank(cx, cy, rx, ry, alpha);
      }
    } else {
      const drawCloud = (cx: number, cy: number, rx: number, ry: number, alpha: number) => {
        const puffs: readonly [number, number, number, number, number][] = [
          [0, 0, 1.15, 1.05, 1.0],
          [-0.48, 0.18, 0.78, 0.84, 0.88],
          [0.5, 0.2, 0.74, 0.8, 0.88],
          [-0.18, -0.2, 0.62, 0.68, 0.8],
          [0.24, -0.14, 0.56, 0.62, 0.76],
        ];
        for (const [ox, oy, srX, srY, mult] of puffs) {
          drawSoftPuff(cx + rx * ox, cy + ry * oy, rx * srX, ry * srY, p.cloudRgb, alpha * mult);
        }
      };

      drawCloud(96 * sx, 86 * sy, 48 * sx, 14 * sy, p.cloudAlphas[0]);
      drawCloud(210 * sx, 74 * sy, 62 * sx, 16 * sy, p.cloudAlphas[1]);
      drawCloud(428 * sx, 92 * sy, 52 * sx, 14 * sy, p.cloudAlphas[2]);
      drawCloud(310 * sx, 62 * sy, 40 * sx, 12 * sy, p.cloudAlphas[3]);
    }

    if (p.sunbeams) {
      drawSoftPuff(275 * sx, 78 * sy, 40 * sx, 9 * sy, '255, 224, 148', 0.16);
      drawSoftPuff(395 * sx, 86 * sy, 42 * sx, 9 * sy, '255, 224, 148', 0.16);
    }

    if (this.skyTex) {
      this.skyTex.needsUpdate = true;
    }
  }

  public applyAtmosphere(atm: WorldGridBlueprint['atmosphere'], worldId?: WorldId): void {
    if (this.disposed) {
      return;
    }

    const resolvedWorldId: WorldId = worldId ?? 'venice';

    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(atm.skyColor);
    } else {
      this.scene.background = new THREE.Color(atm.skyColor);
    }

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(atm.fogColor);
      this.scene.fog.density = atm.fogDensity;
    } else {
      this.scene.fog = new THREE.FogExp2(atm.fogColor, atm.fogDensity);
    }

    const theme = toBaseWorldTheme(resolvedWorldId);
    const sunPos = WORLD_SUN_POSITIONS[theme];
    this.sunLight.position.set(sunPos[0], sunPos[1], sunPos[2]);

    this.hemiLight.color.setHex(atm.hemiSky);
    this.hemiLight.groundColor.setHex(atm.hemiGround);
    this.sunLight.color.setHex(atm.sunColor);
    this.sunLight.intensity = atm.sunIntensity ?? 2.35;

    const fillColors: Record<BaseWorldTheme, number> = {
      venice: 0x7fd8d2,
      paris: 0xa88cb8,
      newyork: 0xe2e8f0,
    };
    const resolvedFillColor = fillColors[theme];
    this.fillLight.color.setHex(resolvedFillColor);

    this.baselineAtmosphere = {
      skyColor: atm.skyColor,
      fogColor: atm.fogColor,
      fogDensity: atm.fogDensity,
      sunColor: atm.sunColor,
      sunIntensity: atm.sunIntensity ?? 2.35,
      hemiSky: atm.hemiSky,
      hemiGround: atm.hemiGround,
      fillColor: resolvedFillColor,
    };
    this.currentFreezeBlend = 0;
    this.targetFreezeBlend = 0;
    this.currentFogDensityMult = 1.0;
    this.targetFogDensityMult = 1.0;
    this.bossAtmosphereMode = 'none';
    this.atmosphereDirty = false;
    if (this.skyMat) {
      this.skyMat.color.setHex(0xffffff);
    }

    this.paintSkybox(resolvedWorldId);
    this.buildEnvironmentMap(resolvedWorldId);
    this.syncSceneAtmosphereUserData();
    if (this.isSoftwareRenderer) {
      this.shadowWarmupFrames = 2;
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  public setLocalPlayerThirdPersonVisible(visible: boolean): void {
    if (this.disposed) {
      return;
    }
    if (visible) {
      this.camera.layers.enable(RENDER_LAYER_LOCAL_PLAYER_3P);
    } else {
      this.camera.layers.disable(RENDER_LAYER_LOCAL_PLAYER_3P);
    }
  }

  public setBossAtmosphere(mode: BossAtmosphereMode): void {
    if (this.disposed || this.bossAtmosphereMode === mode) {
      return;
    }
    this.bossAtmosphereMode = mode;
    this.atmosphereDirty = true;
    this.applyResolvedAtmosphere();
  }

  public setEnvironmentFreezeState(state: EnvironmentFreezeState): void {
    if (this.disposed) {
      return;
    }
    switch (state) {
      case 'freeze':
        this.targetFreezeBlend = 0.8;
        this.targetFogDensityMult = 1.35;
        break;
      case 'blizzard':
        this.targetFreezeBlend = 1.0;
        this.targetFogDensityMult = 1.75;
        break;
      case 'thaw':
      case 'normal':
      default:
        this.targetFreezeBlend = 0.0;
        this.targetFogDensityMult = 1.0;
        break;
    }
    this.atmosphereDirty = true;
  }

  private syncSceneAtmosphereUserData(): void {
    const skyHex =
      this.scene.background instanceof THREE.Color
        ? this.scene.background.getHex()
        : this.baselineAtmosphere.skyColor;
    const sunHex = this.sunLight.color.getHex();
    const effectiveFreeze =
      this.bossAtmosphereMode === 'ice_freeze'
        ? Math.max(this.currentFreezeBlend, 0.85)
        : this.currentFreezeBlend;
    this.scene.userData.__corkedAtmosphereState = {
      skyColor: skyHex,
      sunColor: sunHex,
      freezeAmount: THREE.MathUtils.clamp(effectiveFreeze, 0, 1),
    } satisfies CorkedAtmosphereUserData;
  }

  private applyResolvedAtmosphere(): void {
    const base = this.baselineAtmosphere;
    const darkBoss =
      this.bossAtmosphereMode === 'nicobar_prism' ||
      this.bossAtmosphereMode === 'archangel_divine'
        ? BOSS_ATMOSPHERE_PRESETS[this.bossAtmosphereMode]
        : null;

    if (darkBoss) {
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.setHex(darkBoss.skyColor);
      } else {
        this.scene.background = new THREE.Color(darkBoss.skyColor);
      }
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.setHex(darkBoss.fogColor);
        this.scene.fog.density = Math.max(
          base.fogDensity * this.currentFogDensityMult,
          darkBoss.fogDensity
        );
      }
      this.hemiLight.color.setHex(darkBoss.hemiSky);
      this.hemiLight.groundColor.setHex(darkBoss.hemiGround);
      this.sunLight.color.setHex(darkBoss.sunColor);
      this.sunLight.intensity = base.sunIntensity * darkBoss.sunIntensityMult;
      this.fillLight.color.setHex(darkBoss.fillColor);
      if (this.skyMat) {
        this.skyMat.color.setHex(darkBoss.skyDomeTint);
      }
      this.atmosphereDirty = false;
      this.syncSceneAtmosphereUserData();
      return;
    }

    const effectiveFreezeBlend =
      this.bossAtmosphereMode === 'ice_freeze'
        ? Math.max(this.currentFreezeBlend, 0.8)
        : this.currentFreezeBlend;
    const effectiveFogMult =
      this.bossAtmosphereMode === 'ice_freeze'
        ? Math.max(this.currentFogDensityMult, 1.35)
        : this.currentFogDensityMult;

    const freezeT = THREE.MathUtils.clamp(effectiveFreezeBlend / 0.8, 0, 1);
    const blizzardT = THREE.MathUtils.clamp((effectiveFreezeBlend - 0.8) / 0.2, 0, 1);

    if (this.scene.background instanceof THREE.Color) {
      this.applyBlendedColor(
        this.scene.background,
        base.skyColor,
        FREEZE_PALETTE.skyColor,
        BLIZZARD_PALETTE.skyColor,
        freezeT,
        blizzardT
      );
    }

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.applyBlendedColor(
        this.scene.fog.color,
        base.fogColor,
        FREEZE_PALETTE.fogColor,
        BLIZZARD_PALETTE.fogColor,
        freezeT,
        blizzardT
      );
      const targetDensity = base.fogDensity * effectiveFogMult;
      this.scene.fog.density =
        this.bossAtmosphereMode === 'ice_freeze'
          ? Math.max(targetDensity, 0.011)
          : targetDensity;
    }

    this.applyBlendedColor(
      this.hemiLight.color,
      base.hemiSky,
      FREEZE_PALETTE.hemiSky,
      BLIZZARD_PALETTE.hemiSky,
      freezeT,
      blizzardT
    );
    this.applyBlendedColor(
      this.hemiLight.groundColor,
      base.hemiGround,
      FREEZE_PALETTE.hemiGround,
      BLIZZARD_PALETTE.hemiGround,
      freezeT,
      blizzardT
    );
    this.applyBlendedColor(
      this.sunLight.color,
      base.sunColor,
      FREEZE_PALETTE.sunColor,
      BLIZZARD_PALETTE.sunColor,
      freezeT,
      blizzardT
    );
    this.sunLight.intensity = base.sunIntensity * (1 - 0.18 * freezeT - 0.10 * blizzardT);
    this.applyBlendedColor(
      this.fillLight.color,
      base.fillColor,
      FREEZE_PALETTE.fillColor,
      BLIZZARD_PALETTE.fillColor,
      freezeT,
      blizzardT
    );

    if (this.skyMat) {
      this.applyBlendedColor(
        this.skyMat.color,
        0xffffff,
        FREEZE_PALETTE.skyDomeTint,
        BLIZZARD_PALETTE.skyDomeTint,
        freezeT,
        blizzardT
      );
    }
    this.atmosphereDirty = false;
    this.syncSceneAtmosphereUserData();
  }

  private applyBlendedColor(
    target: THREE.Color,
    baseHex: number,
    freezeHex: number,
    blizzardHex: number,
    freezeT: number,
    blizzardT: number
  ): void {
    this.scratchColorA.setHex(baseHex);
    this.scratchColorB.setHex(freezeHex);
    this.scratchColorA.lerp(this.scratchColorB, freezeT);
    if (blizzardT > 0) {
      this.scratchColorC.setHex(blizzardHex);
      this.scratchColorA.lerp(this.scratchColorC, blizzardT);
    }
    target.copy(this.scratchColorA);
  }

  public updateAtmosphereEffects(dt: number): void {
    if (this.disposed || !Number.isFinite(dt) || dt <= 0) {
      return;
    }

    const blendDiff = Math.abs(this.targetFreezeBlend - this.currentFreezeBlend);
    const fogDiff = Math.abs(this.targetFogDensityMult - this.currentFogDensityMult);
    if (blendDiff < 0.0005 && fogDiff < 0.0005) {
      if (
        !this.atmosphereDirty &&
        this.currentFreezeBlend === this.targetFreezeBlend &&
        this.currentFogDensityMult === this.targetFogDensityMult
      ) {
        return;
      }
      this.currentFreezeBlend = this.targetFreezeBlend;
      this.currentFogDensityMult = this.targetFogDensityMult;
    } else {
      const step = Math.min(dt, 0.1);
      const alpha = 1 - Math.exp(-3.2 * step);
      this.currentFreezeBlend += (this.targetFreezeBlend - this.currentFreezeBlend) * alpha;
      this.currentFogDensityMult += (this.targetFogDensityMult - this.currentFogDensityMult) * alpha;
    }

    this.applyResolvedAtmosphere();
  }

  private setupResize(): void {
    window.addEventListener('resize', this.handleResize);
  }

  public render(): void {
    if (this.disposed) {
      return;
    }
    if (this.isSoftwareRenderer && this.shadowWarmupFrames > 0) {
      this.shadowWarmupFrames--;
      this.renderer.shadowMap.needsUpdate = true;
    }
    if (this.skyMesh) {
      this.skyMesh.position.copy(this.camera.position);
    }
    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    window.removeEventListener('resize', this.handleResize);

    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }

    if (this.skyMesh) {
      this.scene.remove(this.skyMesh);
      this.skyMesh = null;
    }
    this.skyGeo?.dispose();
    this.skyMat?.dispose();
    this.skyTex?.dispose();
    this.skyGeo = null;
    this.skyMat = null;
    this.skyTex = null;
    this.skyCanvas = null;

    this.scene.environment = null;
    this.envRT?.dispose();
    this.envRT = null;
    this.pmremGenerator?.dispose();
    this.pmremGenerator = null;

    this.hemiLight.dispose();
    this.sunLight.dispose();
    this.fillLight.dispose();
    try {
      this.renderer.getContext().getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // Ignore if context already lost
    }
    this.renderer.dispose();

    const domElement = this.renderer.domElement;
    if (domElement.parentNode) {
      domElement.parentNode.removeChild(domElement);
    }
  }
}
