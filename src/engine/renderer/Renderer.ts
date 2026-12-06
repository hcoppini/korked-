import * as THREE from 'three';
import { GameConfig } from '../../game/config/GameConfig.js';
import type { WorldGridBlueprint, WorldId } from '../../game/types/WorldTypes.js';

export class Renderer {
  public renderer: THREE.WebGLRenderer;
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;

  private container: HTMLElement;
  private readonly isTouchDevice: boolean;
  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private fillLight!: THREE.DirectionalLight;
  private skyMesh: THREE.Mesh | null = null;
  private skyGeo: THREE.SphereGeometry | null = null;
  private skyMat: THREE.MeshBasicMaterial | null = null;
  private skyTex: THREE.CanvasTexture | null = null;
  private skyCanvas: HTMLCanvasElement | null = null;
  private disposed = false;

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
      160
    );

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.getTargetPixelRatio());
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = !this.isTouchDevice;
    this.renderer.shadowMap.type = THREE.BasicShadowMap;

    this.container.appendChild(this.renderer.domElement);

    this.setupLighting();
    this.setupSkybox();
    this.setupResize();
  }

  private static detectTouchDevice(): boolean {
    const hasWindow = typeof window !== 'undefined';
    const hasNavigator = typeof navigator !== 'undefined';
    return (
      (hasWindow && 'ontouchstart' in window) ||
      (hasNavigator && navigator.maxTouchPoints > 0)
    );
  }

  private getTargetPixelRatio(): number {
    const dpr = (typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1;
    return Math.min(dpr, this.isTouchDevice ? 1.5 : 2);
  }

  private getViewportSize(): { width: number; height: number } {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth || 1);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight || 1);
    return { width, height };
  }

  private setupLighting(): void {
    // Golden-hour Rome sky/ground ambient bounce
    this.hemiLight = new THREE.HemisphereLight(
      GameConfig.colors.romeHemiSky,
      GameConfig.colors.romeHemiGround,
      0.9
    );
    this.scene.add(this.hemiLight);

    // Primary warm directional sunlight with full arena shadow coverage
    this.sunLight = new THREE.DirectionalLight(GameConfig.colors.romeSun, 1.25);
    this.sunLight.position.set(28, 46, 22);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 120;
    this.sunLight.shadow.camera.left = -56;
    this.sunLight.shadow.camera.right = 56;
    this.sunLight.shadow.camera.top = 56;
    this.sunLight.shadow.camera.bottom = -56;
    this.sunLight.shadow.bias = -0.0008;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);

    // Subtle unshadowed warm bounce fill for shaded alley corners (0 shadow-pass cost)
    this.fillLight = new THREE.DirectionalLight(0xf6b93b, 0.22);
    this.fillLight.position.set(-18, 12, -16);
    this.fillLight.castShadow = false;
    this.scene.add(this.fillLight);
  }

  private setupSkybox(): void {
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    this.skyCanvas = canvas;

    this.paintSkybox('venice');

    this.skyTex = new THREE.CanvasTexture(canvas);
    this.skyTex.colorSpace = THREE.SRGBColorSpace;
    this.skyTex.wrapS = THREE.RepeatWrapping;
    this.skyTex.wrapT = THREE.ClampToEdgeWrapping;

    this.skyGeo = new THREE.SphereGeometry(118, 24, 16);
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

    const palettes: Record<
      WorldId,
      {
        stops: readonly [number, string][];
        sunX: number;
        sunY: number;
        sunRadius: number;
        sunCore: string;
        sunGlow: readonly [string, string, string];
        cloudRgb: string;
        cloudAlphas: readonly [number, number, number, number];
        sunbeams: boolean;
      }
    > = {
      venice: {
        stops: [
          [0.0, '#2c6da8'],
          [0.24, '#5fa8d3'],
          [0.43, '#a9d9ee'],
          [0.52, '#f4e4c1'],
          [0.66, '#e6b88a'],
          [1.0, '#bd7e54'],
        ],
        sunX: 335,
        sunY: 98,
        sunRadius: 11,
        sunCore: '#fff9df',
        sunGlow: [
          'rgba(255, 250, 224, 0.96)',
          'rgba(255, 232, 168, 0.72)',
          'rgba(249, 179, 102, 0.28)',
        ],
        cloudRgb: '255, 246, 228',
        cloudAlphas: [0.38, 0.32, 0.36, 0.28],
        sunbeams: false,
      },
      paris: {
        stops: [
          [0.0, '#3a2b52'],
          [0.24, '#6d476c'],
          [0.42, '#b96a73'],
          [0.52, '#f0a36e'],
          [0.64, '#ffd194'],
          [1.0, '#4a3f55'],
        ],
        sunX: 335,
        sunY: 112,
        sunRadius: 13,
        sunCore: '#fff0cc',
        sunGlow: [
          'rgba(255, 234, 186, 0.96)',
          'rgba(255, 190, 128, 0.74)',
          'rgba(217, 118, 108, 0.32)',
        ],
        cloudRgb: '255, 204, 170',
        cloudAlphas: [0.34, 0.28, 0.32, 0.24],
        sunbeams: false,
      },
      cathedral: {
        stops: [
          [0.0, '#1c212c'],
          [0.26, '#2e3440'],
          [0.44, '#3b4252'],
          [0.53, '#5c6478'],
          [0.66, '#434c5e'],
          [1.0, '#222733'],
        ],
        sunX: 335,
        sunY: 86,
        sunRadius: 12,
        sunCore: '#fff6d1',
        sunGlow: [
          'rgba(255, 244, 198, 0.95)',
          'rgba(255, 226, 138, 0.68)',
          'rgba(240, 198, 108, 0.24)',
        ],
        cloudRgb: '34, 40, 52',
        cloudAlphas: [0.72, 0.64, 0.7, 0.58],
        sunbeams: true,
      },
    };

    const p = palettes[worldId];

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    for (const [offset, color] of p.stops) {
      grad.addColorStop(offset, color);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    if (p.sunbeams) {
      const rays: readonly [number, number, number][] = [
        [-115, -35, 0.16],
        [-45, 25, 0.22],
        [15, 78, 0.18],
        [75, 135, 0.14],
      ];
      for (const [dx0, dx1, alpha] of rays) {
        const beamGrad = ctx.createLinearGradient(p.sunX, p.sunY, p.sunX + (dx0 + dx1) * 0.5, h * 0.72);
        beamGrad.addColorStop(0.0, `rgba(255, 232, 158, ${alpha})`);
        beamGrad.addColorStop(1.0, 'rgba(255, 232, 158, 0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(p.sunX - 6, p.sunY);
        ctx.lineTo(p.sunX + 6, p.sunY);
        ctx.lineTo(p.sunX + dx1, h * 0.74);
        ctx.lineTo(p.sunX + dx0, h * 0.74);
        ctx.closePath();
        ctx.fill();
      }
    }

    const sunGlow = ctx.createRadialGradient(p.sunX, p.sunY, 4, p.sunX, p.sunY, 96);
    sunGlow.addColorStop(0.0, p.sunGlow[0]);
    sunGlow.addColorStop(0.18, p.sunGlow[1]);
    sunGlow.addColorStop(0.48, p.sunGlow[2]);
    sunGlow.addColorStop(1.0, 'rgba(255, 200, 120, 0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = p.sunCore;
    ctx.beginPath();
    ctx.arc(p.sunX, p.sunY, p.sunRadius, 0, Math.PI * 2);
    ctx.fill();

    const drawCloud = (cx: number, cy: number, rx: number, ry: number, alpha: number) => {
      ctx.fillStyle = `rgba(${p.cloudRgb}, ${alpha})`;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx - rx * 0.45, cy + ry * 0.18, rx * 0.62, ry * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx + rx * 0.48, cy + ry * 0.2, rx * 0.58, ry * 0.68, 0, 0, Math.PI * 2);
      ctx.fill();
    };

    drawCloud(96, 86, 44, 12, p.cloudAlphas[0]);
    drawCloud(210, 74, 56, 14, p.cloudAlphas[1]);
    drawCloud(428, 92, 48, 12, p.cloudAlphas[2]);
    drawCloud(310, 62, 36, 10, p.cloudAlphas[3]);

    if (p.sunbeams) {
      ctx.fillStyle = 'rgba(255, 224, 148, 0.14)';
      ctx.beginPath();
      ctx.ellipse(275, 78, 34, 6, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(395, 86, 36, 6, 0.1, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.skyTex) {
      this.skyTex.needsUpdate = true;
    }
  }

  public applyAtmosphere(atm: WorldGridBlueprint['atmosphere'], worldId?: WorldId): void {
    if (this.disposed) {
      return;
    }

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

    this.hemiLight.color.setHex(atm.hemiSky);
    this.hemiLight.groundColor.setHex(atm.hemiGround);
    this.sunLight.color.setHex(atm.sunColor);
    this.sunLight.intensity = atm.sunIntensity;

    this.paintSkybox(worldId ?? 'venice');
  }

  private setupResize(): void {
    window.addEventListener('resize', this.handleResize);
  }

  public render(): void {
    if (this.disposed) {
      return;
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

    this.hemiLight.dispose();
    this.sunLight.dispose();
    this.fillLight.dispose();
    this.renderer.dispose();

    const domElement = this.renderer.domElement;
    if (domElement.parentNode) {
      domElement.parentNode.removeChild(domElement);
    }
  }
}
