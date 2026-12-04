import * as THREE from 'three';
import { GameConfig } from '../../game/config/GameConfig.js';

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

    // Primary warm directional sunlight with full 50x50 shadow coverage
    this.sunLight = new THREE.DirectionalLight(GameConfig.colors.romeSun, 1.25);
    this.sunLight.position.set(22, 36, 16);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 90;
    this.sunLight.shadow.camera.left = -36;
    this.sunLight.shadow.camera.right = 36;
    this.sunLight.shadow.camera.top = 36;
    this.sunLight.shadow.camera.bottom = -36;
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
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Golden-hour Mediterranean Rome sky gradient (zenith -> sunlit horizon -> terracotta haze)
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0.0, '#4f7ea8');
    grad.addColorStop(0.24, '#88acc4');
    grad.addColorStop(0.42, '#e8be8c');
    grad.addColorStop(0.52, '#f9dc9c');
    grad.addColorStop(0.64, '#edd0a8');
    grad.addColorStop(1.0, '#c28b62');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Warm sun glow aligned toward sunLight azimuth (+X, +Z)
    const sunX = 335;
    const sunY = 104;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 96);
    sunGlow.addColorStop(0.0, 'rgba(255, 250, 224, 0.96)');
    sunGlow.addColorStop(0.16, 'rgba(255, 232, 168, 0.72)');
    sunGlow.addColorStop(0.45, 'rgba(249, 179, 102, 0.28)');
    sunGlow.addColorStop(1.0, 'rgba(249, 179, 102, 0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Crisp sun core
    ctx.fillStyle = '#fff9df';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 11, 0, Math.PI * 2);
    ctx.fill();

    // Stylized low-contrast sunset cloud bands
    const drawCloud = (cx: number, cy: number, rx: number, ry: number, alpha: number) => {
      ctx.fillStyle = `rgba(255, 241, 214, ${alpha})`;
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

    drawCloud(96, 86, 42, 11, 0.34);
    drawCloud(210, 74, 54, 13, 0.28);
    drawCloud(428, 92, 46, 11, 0.32);
    drawCloud(310, 62, 34, 9, 0.24);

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
