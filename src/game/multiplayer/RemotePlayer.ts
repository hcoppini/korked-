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
import type {
  MpKillSource,
  MpPlayerInfo,
  MpPlayerTransform,
  MpTeam,
  MpWardrobeSync,
} from '../../shared/MultiplayerTypes.js';

export type RemotePlayerHitCallback = (
  victimId: string,
  source: MpKillSource,
  bounceCount: number,
  hitPoint: THREE.Vector3
) => void;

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
  /** Raycastable hitbox mesh used by CorkProjectile and melee cones */
  public readonly mesh: THREE.Mesh;

  private scene: THREE.Scene;
  private worldModel: PlayerWorldModelHandle;
  private hitboxGeo: THREE.CylinderGeometry;
  private hitboxMat: THREE.MeshBasicMaterial;
  private teamRingGeo: THREE.RingGeometry;
  private teamRingMat: THREE.MeshBasicMaterial;
  private teamRingMesh: THREE.Mesh;
  private nameplateSprite: THREE.Sprite;
  private nameplateTexture: THREE.CanvasTexture | null = null;
  private nameplateMat: THREE.SpriteMaterial;

  private currentPos = new THREE.Vector3();
  private targetPos = new THREE.Vector3();
  private prevPos = new THREE.Vector3();
  private smoothedSpeed = 0;
  private currentYaw = 0;
  private targetYaw = 0;
  private alive = true;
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
    this.onLocalHit = onLocalHit;
    this.isTeammateCheck = isTeammateCheck;

    this.group = new THREE.Group();
    this.group.name = `mp_player_${info.id}`;

    const loadout = toWardrobeLoadout(info.wardrobe);
    this.worldModel = createPlayerWorldModel(loadout, resolveDioramaFinish(loadout));
    this.worldModel.setLayer(0);
    this.group.add(this.worldModel.group);

    // Invisible generous hitbox cylinder for clean 1-chamber raycasts
    this.hitboxGeo = new THREE.CylinderGeometry(0.55, 0.55, 1.55, 8);
    this.hitboxMat = new THREE.MeshBasicMaterial({
      visible: false,
      transparent: true,
      opacity: 0,
    });
    this.mesh = new THREE.Mesh(this.hitboxGeo, this.hitboxMat);
    this.mesh.position.set(0, 0.78, 0);
    this.mesh.name = `mp_hitbox_${info.id}`;
    this.group.add(this.mesh);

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

    // Overhead nameplate sprite
    this.nameplateMat = new THREE.SpriteMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.nameplateSprite = new THREE.Sprite(this.nameplateMat);
    this.nameplateSprite.position.set(0, 1.95, 0);
    this.nameplateSprite.scale.set(2.3, 0.55, 1);
    this.group.add(this.nameplateSprite);
    this.rebuildNameplate();

    this.group.visible = this.alive;
    this.scene.add(this.group);
  }

  public syncInfo(info: MpPlayerInfo): void {
    const needsPlate = this.name !== info.name || this.team !== info.team;
    this.name = info.name;
    this.team = info.team;
    this.isBot = info.isBot;
    this.setAlive(info.alive);

    const loadout = toWardrobeLoadout(info.wardrobe);
    this.worldModel.applyWardrobeLoadout(loadout, resolveDioramaFinish(loadout));
    this.teamRingMat.color.setHex(TEAM_COLORS[info.team]);

    if (needsPlate) {
      this.rebuildNameplate();
    }
  }

  public applyTransform(t: MpPlayerTransform, snap = false): void {
    this.targetPos.set(t.x, t.y, t.z);
    this.targetYaw = t.yaw;
    this.isGrounded = t.isGrounded;
    this.isSliding = t.isSliding;
    this.isRushing = t.isRushing;
    this.setAlive(t.alive);

    if (snap || this.currentPos.distanceToSquared(this.targetPos) > 100) {
      this.currentPos.copy(this.targetPos);
      this.currentYaw = this.targetYaw;
      this.group.position.copy(this.currentPos);
      this.group.rotation.y = this.currentYaw;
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
    return out.set(this.currentPos.x, this.currentPos.y + 0.85, this.currentPos.z);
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
    const source: MpKillSource =
      meta?.mode === 'thrown_shiv'
        ? 'toothpick'
        : isRicochet || bounceCount > 0
          ? 'ricochet'
          : 'direct';
    this.onLocalHit(this.id, source, bounceCount, hitPoint);
    return { killed: true, armorBroken: false };
  }

  public update(dt: number): void {
    if (this.disposed || !this.alive) return;
    this.animTime += dt;

    this.prevPos.copy(this.currentPos);
    const alpha = Math.min(1, dt * 16);
    this.currentPos.lerp(this.targetPos, alpha);
    this.currentYaw = lerpAngle(this.currentYaw, this.targetYaw, alpha);

    const safeDt = Math.max(0.001, dt);
    const instSpeed = Math.hypot(
      this.currentPos.x - this.prevPos.x,
      this.currentPos.z - this.prevPos.z
    ) / safeDt;
    this.smoothedSpeed += (instSpeed - this.smoothedSpeed) * Math.min(1, dt * 10);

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
    this.scene.remove(this.group);
    this.worldModel.dispose();
    this.hitboxGeo.dispose();
    this.hitboxMat.dispose();
    this.teamRingGeo.dispose();
    this.teamRingMat.dispose();
    this.nameplateTexture?.dispose();
    this.nameplateMat.dispose();
  }

  private rebuildNameplate(): void {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 76;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // Pill background
      ctx.fillStyle = 'rgba(18, 16, 14, 0.78)';
      roundRect(ctx, 12, 12, 296, 52, 10);
      ctx.fill();

      // Team color left accent bar
      ctx.fillStyle = TEAM_CSS[this.team];
      roundRect(ctx, 12, 12, 12, 52, 6);
      ctx.fill();

      // Label text
      ctx.fillStyle = '#fdf6e9';
      ctx.font = '700 26px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const prefix = this.isBot ? '[BOT] ' : '';
      ctx.fillText(`${prefix}${this.name}`.slice(0, 18), 166, 39);
    }

    this.nameplateTexture?.dispose();
    this.nameplateTexture = new THREE.CanvasTexture(canvas);
    this.nameplateTexture.needsUpdate = true;
    this.nameplateMat.map = this.nameplateTexture;
    this.nameplateMat.needsUpdate = true;
  }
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
