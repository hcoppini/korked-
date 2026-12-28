import * as THREE from 'three';
import type {
  DamageResult,
  HitMeta,
  PopgunVariantId,
  ProjectileTarget,
  ShivVariantId,
  WardrobeLoadout,
  WingBlingId,
} from '../types/CombatTypes.js';
import {
  DEFAULT_WARDROBE_LOADOUT,
  resolveDioramaFinish,
} from '../config/GameConfig.js';
import {
  createPlayerWorldModel,
  type PlayerWorldModelHandle,
} from '../combat/WeaponViewmodel.js';
import {
  MP_MAX_HP,
  type HeadwearId,
  type MpKillSource,
  type MpPlayerInfo,
  type MpPlayerTransform,
  type MpTeam,
  type MpWardrobeSync,
  type PlumageId,
} from '../../shared/MultiplayerTypes.js';

export type RemotePlayerHitCallback = (
  victimId: string,
  source: MpKillSource,
  bounceCount: number,
  hitPoint: THREE.Vector3,
  isHeadshot?: boolean
) => void;

const _headWorldPos = new THREE.Vector3();
const _extrapolatedTarget = new THREE.Vector3();
const _shieldColor = new THREE.Color();
const _shieldCyan = new THREE.Color(0x38bdf8);
const _shieldGold = new THREE.Color(0xfacc15);

interface CachedFlashMaterial {
  mat: THREE.Material;
  baseColor?: THREE.Color;
  baseEmissive?: THREE.Color;
  baseEmissiveIntensity: number;
}

const TEAM_COLORS: Record<MpTeam, number> = {
  red: 0xef4444,
  blue: 0x38bdf8,
  none: 0xffd32a,
};

const TEAM_CSS: Record<MpTeam, string> = {
  red: '#ef4444',
  blue: '#38bdf8',
  none: '#ffd32a',
};

export class RemotePlayer implements ProjectileTarget {
  public readonly id: string;
  public name: string;
  public team: MpTeam;
  public isBot: boolean;
  public readonly group: THREE.Group;
  /** Raycastable torso hitbox mesh used by CorkProjectile and melee cones */
  public readonly mesh: THREE.Mesh;
  /** Raycastable head hitbox sphere attached as child of torso mesh */
  public readonly headMesh: THREE.Mesh;

  private scene: THREE.Scene;
  private worldModel: PlayerWorldModelHandle;
  private hitboxGeo: THREE.CylinderGeometry;
  private headHitboxGeo: THREE.SphereGeometry;
  private hitboxMat: THREE.MeshBasicMaterial;
  private teamRingGeo: THREE.RingGeometry;
  private teamRingMat: THREE.MeshBasicMaterial;
  private teamRingMesh: THREE.Mesh;
  private shieldRingGeo: THREE.RingGeometry;
  private shieldRingMat: THREE.MeshBasicMaterial;
  private shieldRingMesh: THREE.Mesh;
  private nameplateSprite: THREE.Sprite;
  private nameplateCanvas: HTMLCanvasElement;
  private nameplateCtx: CanvasRenderingContext2D | null;
  private nameplateTexture: THREE.CanvasTexture;
  private nameplateMat: THREE.SpriteMaterial;
  private flashMaterials: CachedFlashMaterial[] = [];
  private lastWardrobeKey = '';

  private currentPos = new THREE.Vector3();
  private targetPos = new THREE.Vector3();
  private snapshotVel = new THREE.Vector3();
  private timeSinceSnapshot = 0;
  private prevPos = new THREE.Vector3();
  private smoothedSpeed = 0;
  private currentYaw = 0;
  private targetYaw = 0;
  private alive = true;
  private hp = MP_MAX_HP;
  private maxHp = MP_MAX_HP;
  private spawnProtected = false;
  private hitFlashTimer = 0;
  private isGrounded = true;
  private isSliding = false;
  private isRushing = false;
  private animTime = Math.random() * 10;
  private onLocalHit: RemotePlayerHitCallback;
  private isTeammateCheck: () => boolean;
  private disposed = false;

  constructor(
    scene: THREE.Scene,
    info: MpPlayerInfo,
    onLocalHit: RemotePlayerHitCallback,
    isTeammateCheck: () => boolean
  ) {
    this.scene = scene;
    this.id = info.id;
    this.name = info.name;
    this.team = info.team;
    this.isBot = info.isBot;
    this.alive = info.alive;
    this.hp = info.hp ?? MP_MAX_HP;
    this.maxHp = Math.max(1, info.maxHp ?? MP_MAX_HP);
    this.spawnProtected = Boolean(info.spawnProtected);
    this.onLocalHit = onLocalHit;
    this.isTeammateCheck = isTeammateCheck;

    this.group = new THREE.Group();
    this.group.name = `mp_player_${info.id}`;

    const plumage: PlumageId = info.wardrobe.plumage ?? 'street_grey';
    const headwear: HeadwearId = info.wardrobe.headwear ?? 'none';
    const loadout = toWardrobeLoadout(info.wardrobe);
    this.worldModel = createPlayerWorldModel(
      loadout,
      resolveDioramaFinish(loadout),
      plumage,
      headwear
    );
    this.worldModel.setPlumage(plumage);
    this.worldModel.setHeadwear(headwear);
    this.worldModel.setLayer(0);
    this.group.add(this.worldModel.group);
    this.lastWardrobeKey = makeWardrobeKey(info.wardrobe);
    this.rebuildMaterialFlashCache();

    // Fair torso cylinder + dedicated head sphere hitbox (recursive raycast via this.mesh)
    this.hitboxGeo = new THREE.CylinderGeometry(0.48, 0.48, 1.12, 8);
    this.hitboxMat = new THREE.MeshBasicMaterial({
      visible: false,
      transparent: true,
      opacity: 0,
    });
    this.mesh = new THREE.Mesh(this.hitboxGeo, this.hitboxMat);
    this.mesh.position.set(0, 0.58, 0);
    this.mesh.name = `mp_hitbox_${info.id}`;
    this.group.add(this.mesh);

    this.headHitboxGeo = new THREE.SphereGeometry(0.29, 8, 6);
    this.headMesh = new THREE.Mesh(this.headHitboxGeo, this.hitboxMat);
    this.headMesh.position.set(0, 0.72, 0.14);
    this.headMesh.name = `mp_head_hitbox_${info.id}`;
    this.mesh.add(this.headMesh);

    // Subtle ground ring in team/FFA color for instant silhouette clarity
    this.teamRingGeo = new THREE.RingGeometry(0.42, 0.56, 20);
    this.teamRingGeo.rotateX(-Math.PI / 2);
    this.teamRingMat = new THREE.MeshBasicMaterial({
      color: TEAM_COLORS[info.team],
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
    });
    this.teamRingMesh = new THREE.Mesh(this.teamRingGeo, this.teamRingMat);
    this.teamRingMesh.position.set(0, 0.04, 0);
    this.group.add(this.teamRingMesh);

    // Translucent cyan-gold aura ring around feet when spawnProtected
    this.shieldRingGeo = new THREE.RingGeometry(0.6, 0.76, 24);
    this.shieldRingGeo.rotateX(-Math.PI / 2);
    this.shieldRingMat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.45,
    });
    this.shieldRingMesh = new THREE.Mesh(this.shieldRingGeo, this.shieldRingMat);
    this.shieldRingMesh.position.set(0, 0.05, 0);
    this.shieldRingMesh.visible = this.spawnProtected;
    this.group.add(this.shieldRingMesh);

    // Overhead nameplate sprite (single persistent 320x92 CanvasTexture; zero per-hit reallocations)
    this.nameplateCanvas = document.createElement('canvas');
    this.nameplateCanvas.width = 320;
    this.nameplateCanvas.height = 92;
    this.nameplateCtx = this.nameplateCanvas.getContext('2d');
    this.nameplateTexture = new THREE.CanvasTexture(this.nameplateCanvas);
    this.nameplateMat = new THREE.SpriteMaterial({
      map: this.nameplateTexture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.nameplateSprite = new THREE.Sprite(this.nameplateMat);
    this.nameplateSprite.position.set(0, 1.98, 0);
    this.nameplateSprite.scale.set(2.3, 0.66, 1);
    this.group.add(this.nameplateSprite);
    this.rebuildNameplate();

    this.group.visible = this.alive;
    this.scene.add(this.group);
  }

  public syncInfo(info: MpPlayerInfo): void {
    const nextHp = info.hp ?? this.hp;
    const nextMaxHp = Math.max(1, info.maxHp ?? this.maxHp);
    const nextShield = Boolean(info.spawnProtected);
    const needsPlate =
      this.name !== info.name ||
      this.team !== info.team ||
      Math.ceil(this.hp) !== Math.ceil(nextHp) ||
      this.maxHp !== nextMaxHp ||
      this.spawnProtected !== nextShield;

    this.name = info.name;
    this.team = info.team;
    this.isBot = info.isBot;
    this.hp = nextHp;
    this.maxHp = nextMaxHp;
    this.spawnProtected = nextShield;
    this.shieldRingMesh.visible = this.spawnProtected;
    this.setAlive(info.alive);

    const nextWardrobeKey = makeWardrobeKey(info.wardrobe);
    if (nextWardrobeKey !== this.lastWardrobeKey) {
      this.lastWardrobeKey = nextWardrobeKey;
      this.restoreMaterialFlash();
      const plumage: PlumageId = info.wardrobe.plumage ?? 'street_grey';
      const headwear: HeadwearId = info.wardrobe.headwear ?? 'none';
      const loadout = toWardrobeLoadout(info.wardrobe);
      this.worldModel.applyWardrobeLoadout(
        { ...loadout, plumage, headwear },
        resolveDioramaFinish(loadout)
      );
      this.worldModel.setPlumage(plumage);
      this.worldModel.setHeadwear(headwear);
      this.rebuildMaterialFlashCache();
    }

    if (this.hitFlashTimer <= 0) {
      this.teamRingMat.color.setHex(TEAM_COLORS[info.team]);
    }

    if (needsPlate) {
      this.rebuildNameplate();
    }
  }

  public applyDamageVisual(remainingHp: number, maxHp: number): void {
    const clampedHp = Math.max(0, remainingHp);
    const clampedMax = Math.max(1, maxHp);
    const needsPlate =
      Math.ceil(this.hp) !== Math.ceil(clampedHp) || this.maxHp !== clampedMax;
    this.hp = clampedHp;
    this.maxHp = clampedMax;
    this.hitFlashTimer = 0.2;
    this.teamRingMat.color.setHex(0xffffff);
    this.teamRingMat.opacity = 0.96;
    this.nameplateMat.color.setHex(0xffb4b4);
    this.applyMaterialFlash(true);
    if (needsPlate) {
      this.rebuildNameplate();
    }
  }

  public applyTransform(t: MpPlayerTransform, snap = false): void {
    this.targetPos.set(t.x, t.y, t.z);
    this.snapshotVel.set(t.vx || 0, t.vy || 0, t.vz || 0);
    this.timeSinceSnapshot = 0;
    this.targetYaw = t.yaw;
    this.isGrounded = t.isGrounded;
    this.isSliding = t.isSliding;
    this.isRushing = t.isRushing;
    this.setAlive(t.alive);

    const nextHp = t.hp ?? this.hp;
    const nextMaxHp = Math.max(1, t.maxHp ?? this.maxHp);
    const nextShield =
      t.spawnProtected !== undefined ? Boolean(t.spawnProtected) : this.spawnProtected;
    const needsPlate =
      Math.ceil(this.hp) !== Math.ceil(nextHp) ||
      this.maxHp !== nextMaxHp ||
      this.spawnProtected !== nextShield;
    this.hp = nextHp;
    this.maxHp = nextMaxHp;
    this.spawnProtected = nextShield;
    this.shieldRingMesh.visible = this.spawnProtected;
    if (needsPlate) {
      this.rebuildNameplate();
    }

    if (snap || this.currentPos.distanceToSquared(this.targetPos) > 100) {
      this.currentPos.copy(this.targetPos);
      this.currentYaw = this.targetYaw;
      this.group.position.copy(this.currentPos);
      this.group.rotation.y = this.currentYaw + Math.PI;
    }
  }

  public setAlive(alive: boolean): void {
    this.alive = alive;
    this.group.visible = alive;
  }

  public isAlive(): boolean {
    return this.alive && !this.disposed;
  }

  public getPosition(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.currentPos);
  }

  public getTargetCenter(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.currentPos.x, this.currentPos.y + 0.72, this.currentPos.z);
  }

  public onHit(
    isRicochet: boolean,
    hitPoint: THREE.Vector3,
    bounceCount: number,
    meta?: HitMeta
  ): DamageResult {
    if (!this.alive || this.isTeammateCheck()) {
      return { killed: false, armorBroken: false };
    }
    this.headMesh.getWorldPosition(_headWorldPos);
    const isHeadshot =
      hitPoint.y - this.currentPos.y >= 1.04 ||
      hitPoint.distanceTo(_headWorldPos) <= 0.36;
    const source: MpKillSource =
      meta?.mode === 'thrown_shiv'
        ? 'toothpick'
        : meta?.mode === 'railgun' || meta?.mode === 'archangel_beam'
          ? 'railgun'
          : isRicochet || bounceCount > 0
            ? 'ricochet'
            : 'direct';
    this.onLocalHit(this.id, source, bounceCount, hitPoint, isHeadshot);
    return { killed: false, armorBroken: false };
  }

  public update(dt: number): void {
    if (this.disposed || !this.alive) return;
    this.animTime += dt;

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      if (this.hitFlashTimer > 0) {
        const whitePhase = this.hitFlashTimer > 0.08;
        this.teamRingMat.color.setHex(whitePhase ? 0xffffff : 0xff4d4d);
        this.teamRingMat.opacity = 0.96;
        this.nameplateMat.color.setHex(whitePhase ? 0xffffff : 0xff9494);
        this.applyMaterialFlash(whitePhase);
      } else {
        this.teamRingMat.color.setHex(TEAM_COLORS[this.team]);
        this.teamRingMat.opacity = 0.75;
        this.nameplateMat.color.setHex(0xffffff);
        this.restoreMaterialFlash();
      }
    }

    this.shieldRingMesh.visible = this.spawnProtected;
    if (this.spawnProtected) {
      const pulse = 0.5 + 0.5 * Math.sin(this.animTime * 6.5);
      _shieldColor.copy(_shieldCyan).lerp(_shieldGold, pulse * 0.65);
      this.shieldRingMat.color.copy(_shieldColor);
      this.shieldRingMat.opacity = 0.28 + pulse * 0.24;
    }

    this.prevPos.copy(this.currentPos);
    this.timeSinceSnapshot = Math.min(0.15, this.timeSinceSnapshot + dt);
    _extrapolatedTarget
      .copy(this.targetPos)
      .addScaledVector(this.snapshotVel, this.timeSinceSnapshot);

    const alpha = Math.min(1, dt * 18);
    this.currentPos.lerp(_extrapolatedTarget, alpha);
    this.currentYaw = lerpAngle(this.currentYaw, this.targetYaw, alpha);

    const safeDt = Math.max(0.001, dt);
    const instSpeed = Math.hypot(
      this.currentPos.x - this.prevPos.x,
      this.currentPos.z - this.prevPos.z
    ) / safeDt;
    const velSpeed = Math.hypot(this.snapshotVel.x, this.snapshotVel.z);
    this.smoothedSpeed +=
      (Math.max(instSpeed, velSpeed * 0.7) - this.smoothedSpeed) * Math.min(1, dt * 10);

    this.group.position.copy(this.currentPos);
    // PlayerWorldModel faces +Z by default while yaw=0 faces -Z
    this.group.rotation.y = this.currentYaw + Math.PI;

    const pose = this.isSliding
      ? 'crouch'
      : !this.isGrounded
        ? 'fly_in'
        : this.isRushing
          ? 'launch'
          : this.smoothedSpeed > 0.65
            ? 'run'
            : 'idle';
    this.worldModel.setPose(pose, this.animTime);
    this.worldModel.setAnimeEyes(this.isRushing);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.restoreMaterialFlash();
    this.flashMaterials.length = 0;
    this.scene.remove(this.group);
    this.worldModel.dispose();
    this.hitboxGeo.dispose();
    this.headHitboxGeo.dispose();
    this.hitboxMat.dispose();
    this.teamRingGeo.dispose();
    this.teamRingMat.dispose();
    this.shieldRingGeo.dispose();
    this.shieldRingMat.dispose();
    this.nameplateTexture.dispose();
    this.nameplateMat.dispose();
  }

  private rebuildMaterialFlashCache(): void {
    this.flashMaterials.length = 0;
    const seen = new Set<THREE.Material>();
    this.worldModel.group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat || seen.has(mat)) continue;
        seen.add(mat);
        const lit = mat as THREE.MeshLambertMaterial;
        if (lit.emissive instanceof THREE.Color) {
          this.flashMaterials.push({
            mat,
            baseEmissive: lit.emissive.clone(),
            baseEmissiveIntensity: lit.emissiveIntensity ?? 1,
          });
        } else if ((mat as THREE.MeshBasicMaterial).color instanceof THREE.Color) {
          this.flashMaterials.push({
            mat,
            baseColor: (mat as THREE.MeshBasicMaterial).color.clone(),
            baseEmissiveIntensity: 1,
          });
        }
      }
    });
  }

  private applyMaterialFlash(whitePhase: boolean): void {
    const hex = whitePhase ? 0xffffff : 0xff6b6b;
    for (let i = 0; i < this.flashMaterials.length; i++) {
      const entry = this.flashMaterials[i];
      if (entry.baseEmissive) {
        const lit = entry.mat as THREE.MeshLambertMaterial;
        lit.emissive.setHex(hex);
        lit.emissiveIntensity = whitePhase ? 0.92 : 0.45;
      } else if (entry.baseColor) {
        (entry.mat as THREE.MeshBasicMaterial).color.setHex(hex);
      }
    }
  }

  private restoreMaterialFlash(): void {
    for (let i = 0; i < this.flashMaterials.length; i++) {
      const entry = this.flashMaterials[i];
      if (entry.baseEmissive) {
        const lit = entry.mat as THREE.MeshLambertMaterial;
        lit.emissive.copy(entry.baseEmissive);
        lit.emissiveIntensity = entry.baseEmissiveIntensity;
      } else if (entry.baseColor) {
        (entry.mat as THREE.MeshBasicMaterial).color.copy(entry.baseColor);
      }
    }
  }

  private rebuildNameplate(): void {
    const canvas = this.nameplateCanvas;
    const ctx = this.nameplateCtx;
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // Pill background
      ctx.fillStyle = 'rgba(18, 16, 14, 0.84)';
      roundRect(ctx, 12, 8, 296, 76, 10);
      ctx.fill();

      // Team color left accent bar
      ctx.fillStyle = TEAM_CSS[this.team];
      roundRect(ctx, 12, 8, 12, 76, 6);
      ctx.fill();

      // Header row: player name + optional [SHIELD] badge
      const prefix = this.isBot ? '[BOT] ' : '';
      const displayName = `${prefix}${this.name}`.slice(0, 18);
      ctx.fillStyle = '#fdf6e9';
      ctx.font = '700 22px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(displayName, 34, 30, this.spawnProtected ? 176 : 258);

      if (this.spawnProtected) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
        roundRect(ctx, 214, 17, 82, 24, 5);
        ctx.fill();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
        ctx.lineWidth = 1.5;
        roundRect(ctx, 214, 17, 82, 24, 5);
        ctx.stroke();

        ctx.fillStyle = '#67e8f9';
        ctx.font = '700 13px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('[SHIELD]', 255, 30);
      }

      // HP bar track & fill
      const hpRatio = Math.max(0, Math.min(1, this.hp / Math.max(1, this.maxHp)));
      const barX = 34;
      const barY = 52;
      const barW = 212;
      const barH = 14;

      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      roundRect(ctx, barX, barY, barW, barH, 5);
      ctx.fill();

      if (hpRatio > 0) {
        const fillColor =
          hpRatio > 0.5 ? '#22c55e' : hpRatio >= 0.25 ? '#f59e0b' : '#ef4444';
        const fillW = Math.max(8, Math.round(barW * hpRatio));
        ctx.fillStyle = fillColor;
        roundRect(ctx, barX, barY, fillW, barH, 5);
        ctx.fill();
      }

      // Numeric HP readout
      ctx.fillStyle = '#e6d5b8';
      ctx.font = '700 15px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${Math.ceil(this.hp)}`, 294, barY + barH / 2 + 1);
    }

    this.nameplateTexture.needsUpdate = true;
  }
}

function makeWardrobeKey(w: MpWardrobeSync): string {
  return `${w.popgun}|${w.shiv}|${w.wingBling}|${w.plumage ?? 'street_grey'}|${w.headwear ?? 'none'}`;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function toWardrobeLoadout(sync: MpWardrobeSync): WardrobeLoadout {
  return {
    popgun: (sync.popgun || DEFAULT_WARDROBE_LOADOUT.popgun) as PopgunVariantId,
    shiv: (sync.shiv || DEFAULT_WARDROBE_LOADOUT.shiv) as ShivVariantId,
    wingBling: (sync.wingBling || DEFAULT_WARDROBE_LOADOUT.wingBling) as WingBlingId,
  };
}
