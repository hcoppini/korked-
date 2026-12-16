import * as THREE from 'three';
import {
  MP_COMPETITIVE_WEAPONS,
  MP_MAX_HP,
  MP_MODE_META,
  type HeadwearId,
  type MpDamageEvent,
  type MpKillEvent,
  type MpKillSource,
  type MpMapId,
  type MpPlayerInfo,
  type MpProjectileFireEvent,
  type MpPublicRoomSummary,
  type MpRoomConfig,
  type MpRoomSnapshot,
  type MpSpawnAssignment,
  type MpStabEvent,
  type MpTeam,
  type MpWardrobeSync,
  type MpWeaponSlot,
  type PlumageId,
  type ServerToClientMessage,
} from '../../shared/MultiplayerTypes.js';
import { MultiplayerClient, type MpConnectionStatus } from './MultiplayerClient.js';
import { RemotePlayer } from './RemotePlayer.js';

export interface MultiplayerControllerHooks {
  onConnectionStatus: (status: MpConnectionStatus, detail?: string) => void;
  onPublicRooms: (rooms: MpPublicRoomSummary[]) => void;
  onRoomUpdated: (room: MpRoomSnapshot | null) => void;
  onError: (message: string) => void;
  onKicked: (reason: string) => void;
  onLoadMapAndStartMatch: (mapId: MpMapId, room: MpRoomSnapshot) => void;
  onCountdown: (seconds: number, room: MpRoomSnapshot) => void;
  onRoundStart: (
    roundNumber: number,
    localSpawn: MpSpawnAssignment | null,
    room: MpRoomSnapshot
  ) => void;
  onLocalSpawn: (spawn: MpSpawnAssignment) => void;
  onRemoteFire: (event: MpProjectileFireEvent) => void;
  onRemoteStab: (event: MpStabEvent) => void;
  onDamageEvent?: (event: MpDamageEvent) => void;
  onLocalHpChange?: (hp: number, maxHp: number, spawnProtected: boolean) => void;
  onKillEvent: (event: MpKillEvent, room: MpRoomSnapshot) => void;
  onRoundEnd: (
    roundNumber: number,
    winnerTeam: MpTeam | null,
    winnerLabel: string,
    room: MpRoomSnapshot
  ) => void;
  onMatchEnd: (
    winnerTeam: MpTeam | null,
    winnerLabel: string,
    room: MpRoomSnapshot
  ) => void;
  onReturnToLobby: (room: MpRoomSnapshot) => void;
}

const SEND_INTERVAL_SEC = 1 / 20; // 20 Hz
const MP_DEFAULT_CORK_SPEED = 52;
const MP_DEFAULT_AIM_RANGE = 140;
const STORAGE_MP_PLUMAGE = 'dove_mp_plumage';
const STORAGE_MP_HEADWEAR = 'dove_mp_headwear';

const VALID_PLUMAGES = new Set<PlumageId>([
  'street_grey',
  'ivory_dove',
  'paris_indigo',
  'nicobar_prism',
  'obsidian_crow',
]);

const VALID_HEADWEAR = new Set<HeadwearId>([
  'none',
  'beret',
  'crown',
  'broken_halo',
]);

const _aimCamPos = new THREE.Vector3();
const _aimCamDir = new THREE.Vector3();
const _aimTarget = new THREE.Vector3();
const _aimRay = new THREE.Raycaster();
const _aimHits: THREE.Intersection[] = [];

export class MultiplayerController {
  public readonly client: MultiplayerClient;
  private scene: THREE.Scene;
  private hooks: MultiplayerControllerHooks;
  private remotePlayers = new Map<string, RemotePlayer>();
  private localPlayerId: string | null = null;
  private currentRoom: MpRoomSnapshot | null = null;
  private loadedMapId: MpMapId | null = null;
  private localName = 'Pigeon';
  private localWardrobe: MpWardrobeSync = {
    popgun: 'classic_bottle',
    shiv: 'classic_toothpick',
    wingBling: 'none',
  };
  private localHp = MP_MAX_HP;
  private localMaxHp = MP_MAX_HP;
  private localSpawnProtected = false;
  private localWeaponSlot: MpWeaponSlot = 'popgun';
  private sendAccumulator = 0;
  private projSeq = 0;
  private unsubMsg: () => void;
  private unsubStatus: () => void;
  private readonly handleCustomizationChanged = (ev: Event): void => {
    const detail = (ev as CustomEvent<Partial<MpWardrobeSync> | undefined>).detail;
    const next: MpWardrobeSync = {
      popgun: detail?.popgun || this.localWardrobe.popgun,
      shiv: detail?.shiv || this.localWardrobe.shiv,
      wingBling: detail?.wingBling || this.localWardrobe.wingBling,
      plumage: detail?.plumage ?? this.localWardrobe.plumage,
      headwear: detail?.headwear ?? this.localWardrobe.headwear,
    };
    this.localWardrobe = this.mergeStoredCustomization(next);
    if (this.client.isConnected()) {
      this.sendHello();
    }
  };

  constructor(scene: THREE.Scene, hooks: MultiplayerControllerHooks) {
    this.scene = scene;
    this.hooks = hooks;
    this.client = new MultiplayerClient();

    this.unsubStatus = this.client.onStatus((status, detail) => {
      if (status === 'disconnected') {
        this.clearRemotePlayers();
        this.currentRoom = null;
        this.loadedMapId = null;
        this.resetLocalHp(false);
      }
      this.hooks.onConnectionStatus(status, detail);
    });

    this.unsubMsg = this.client.onMessage((msg) => this.handleServerMessage(msg));

    if (typeof window !== 'undefined') {
      window.addEventListener('dove:mp-customization-changed', this.handleCustomizationChanged);
    }
  }

  public connect(name: string, wardrobe: MpWardrobeSync): void {
    this.localName = name;
    this.localWardrobe = this.mergeStoredCustomization(wardrobe);
    this.client.connect();
    if (this.client.isConnected()) {
      this.sendHello();
      this.requestRoomList();
    }
  }

  public disconnect(): void {
    this.clearRemotePlayers();
    this.currentRoom = null;
    this.loadedMapId = null;
    this.resetLocalHp(false);
    this.client.disconnect();
  }

  public updateIdentity(name: string, wardrobe: MpWardrobeSync): void {
    this.localName = name;
    this.localWardrobe = this.mergeStoredCustomization(wardrobe);
    if (this.client.isConnected()) {
      this.sendHello();
    }
  }

  public getLocalHp(): { hp: number; maxHp: number; spawnProtected: boolean } {
    return {
      hp: this.localHp,
      maxHp: this.localMaxHp,
      spawnProtected: this.localSpawnProtected,
    };
  }

  public isWeaponAllowedInMp(slot: MpWeaponSlot): boolean {
    return MP_COMPETITIVE_WEAPONS.includes(slot);
  }

  public setLocalWeaponSlot(slot: MpWeaponSlot): void {
    this.localWeaponSlot = this.sanitizeWeaponSlot(slot);
  }

  public getLocalPlayerId(): string | null {
    return this.localPlayerId;
  }

  public getRoom(): MpRoomSnapshot | null {
    return this.currentRoom;
  }

  public getLocalPlayerInfo(): MpPlayerInfo | null {
    if (!this.currentRoom || !this.localPlayerId) return null;
    return this.currentRoom.players.find((p) => p.id === this.localPlayerId) ?? null;
  }

  public isInActiveMatch(): boolean {
    if (!this.currentRoom) return false;
    return (
      this.currentRoom.state === 'countdown' ||
      this.currentRoom.state === 'playing' ||
      this.currentRoom.state === 'round_end' ||
      this.currentRoom.state === 'match_end'
    );
  }

  public isLocalPlayerAlive(): boolean {
    return this.getLocalPlayerInfo()?.alive ?? false;
  }

  public getRemotePlayers(): RemotePlayer[] {
    return Array.from(this.remotePlayers.values());
  }

  public getRemotePlayer(id: string): RemotePlayer | undefined {
    return this.remotePlayers.get(id);
  }

  // ---------- Room Actions ----------

  public requestRoomList(): void {
    this.client.send({ type: 'rooms:list' });
  }

  public createRoom(config: Partial<MpRoomConfig> & { name: string }): void {
    this.client.send({ type: 'room:create', config });
  }

  public joinRoomById(roomId: string): void {
    this.client.send({ type: 'room:join', roomId });
  }

  public joinRoomByCode(code: string): void {
    this.client.send({ type: 'room:join', code: code.trim().toUpperCase() });
  }

  public leaveRoom(): void {
    this.client.send({ type: 'room:leave' });
    this.clearRemotePlayers();
    this.currentRoom = null;
    this.loadedMapId = null;
    this.hooks.onRoomUpdated(null);
  }

  public updateRoomConfig(patch: Partial<MpRoomConfig>): void {
    this.client.send({ type: 'room:update_config', patch });
  }

  public switchTeam(team?: MpTeam): void {
    this.client.send({ type: 'room:switch_team', team });
  }

  public addBot(team?: MpTeam): void {
    this.client.send({ type: 'room:add_bot', team });
  }

  public removeBot(botId?: string): void {
    this.client.send({ type: 'room:remove_bot', botId });
  }

  public kickPlayer(playerId: string): void {
    this.client.send({ type: 'room:kick', playerId });
  }

  public startMatch(): void {
    this.client.send({ type: 'room:start' });
  }

  public rematch(): void {
    this.client.send({ type: 'room:rematch' });
  }

  public returnToLobby(): void {
    this.client.send({ type: 'room:return_lobby' });
  }

  // ---------- Combat & State Sync ----------

  public sendLocalTransform(
    dt: number,
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    yaw: number,
    pitch: number,
    isGrounded: boolean,
    isSliding: boolean,
    isRushing: boolean,
    hasCork: boolean,
    weaponSlot?: MpWeaponSlot
  ): void {
    if (!this.currentRoom || this.currentRoom.state !== 'playing') return;
    if (!this.isLocalPlayerAlive()) return;
    if (weaponSlot !== undefined) {
      this.localWeaponSlot = this.sanitizeWeaponSlot(weaponSlot);
    }
    this.sendAccumulator += dt;
    if (this.sendAccumulator < SEND_INTERVAL_SEC) return;
    this.sendAccumulator = 0;

    this.client.send({
      type: 'player:state',
      x: Number(pos.x.toFixed(3)),
      y: Number(pos.y.toFixed(3)),
      z: Number(pos.z.toFixed(3)),
      yaw: Number(yaw.toFixed(3)),
      pitch: Number(pitch.toFixed(3)),
      vx: Number(vel.x.toFixed(2)),
      vy: Number(vel.y.toFixed(2)),
      vz: Number(vel.z.toFixed(2)),
      isGrounded,
      isSliding,
      isRushing,
      hasCork,
      weaponSlot: this.localWeaponSlot,
    });
  }

  public sendFireCork(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    weaponSlot?: MpWeaponSlot,
    speed?: number
  ): string {
    const projId = `p_${this.localPlayerId ?? 'loc'}_${++this.projSeq}`;
    const slot = this.sanitizeWeaponSlot(weaponSlot ?? this.localWeaponSlot);
    const resolvedSpeed =
      speed !== undefined && Number.isFinite(speed) && speed > 0
        ? speed
        : MP_DEFAULT_CORK_SPEED;
    this.client.send({
      type: 'combat:fire',
      projId,
      x: origin.x,
      y: origin.y,
      z: origin.z,
      dx: dir.x,
      dy: dir.y,
      dz: dir.z,
      weaponSlot: slot,
      speed: resolvedSpeed,
    });
    return projId;
  }

  /**
   * Aligns projectile fire direction from the viewmodel muzzle to the camera crosshair ray target.
   */
  public computeAimedDirection(
    camera: THREE.Camera,
    muzzlePos: THREE.Vector3,
    outDir: THREE.Vector3,
    maxRange = MP_DEFAULT_AIM_RANGE
  ): THREE.Vector3 {
    const range = maxRange > 0 ? maxRange : MP_DEFAULT_AIM_RANGE;
    camera.updateMatrixWorld();
    camera.getWorldPosition(_aimCamPos);
    camera.getWorldDirection(_aimCamDir).normalize();

    _aimTarget.copy(_aimCamPos).addScaledVector(_aimCamDir, range);
    _aimRay.set(_aimCamPos, _aimCamDir);
    _aimRay.near = 0.35;
    _aimRay.far = range;
    _aimRay.layers.set(0);

    let closestDist = range;

    // Prioritize alive remote player torso/head hitboxes along the crosshair ray.
    for (const rp of this.remotePlayers.values()) {
      if (!rp.isAlive()) continue;
      _aimHits.length = 0;
      _aimRay.intersectObject(rp.mesh, true, _aimHits);
      for (let i = 0; i < _aimHits.length; i++) {
        const hit = _aimHits[i];
        if (hit.distance >= 0.35 && hit.distance < closestDist) {
          closestDist = hit.distance;
          _aimTarget.copy(hit.point);
          break;
        }
      }
    }

    // Check visible world geometry on layer 0 (skipping player hitboxes, sprites, and camera children).
    _aimHits.length = 0;
    _aimRay.intersectObjects(this.scene.children, true, _aimHits);
    for (let i = 0; i < _aimHits.length; i++) {
      const hit = _aimHits[i];
      if (hit.distance < 0.35 || hit.distance >= closestDist) break;
      const obj = hit.object;
      if (!(obj instanceof THREE.Mesh)) continue;
      if (!isObjectVisibleInHierarchy(obj) || isMpPlayerObject(obj) || isDescendantOf(obj, camera)) {
        continue;
      }
      closestDist = hit.distance;
      _aimTarget.copy(hit.point);
      break;
    }

    outDir.subVectors(_aimTarget, muzzlePos);
    if (outDir.lengthSq() < 1e-6 || outDir.dot(_aimCamDir) <= 0.1) {
      return outDir.copy(_aimCamDir);
    }
    return outDir.normalize();
  }

  public sendStab(origin: THREE.Vector3, dir: THREE.Vector3): void {
    this.client.send({
      type: 'combat:stab',
      x: origin.x,
      y: origin.y,
      z: origin.z,
      dx: dir.x,
      dy: dir.y,
      dz: dir.z,
    });
  }

  public reportHit(
    victimId: string,
    source: MpKillSource,
    bounceCount: number,
    hitPoint: THREE.Vector3,
    isHeadshot?: boolean,
    weaponSlot?: MpWeaponSlot
  ): void {
    const slot = this.sanitizeWeaponSlot(weaponSlot ?? this.localWeaponSlot);
    this.client.send({
      type: 'combat:hit',
      victimId,
      source,
      bounceCount,
      hitX: hitPoint.x,
      hitY: hitPoint.y,
      hitZ: hitPoint.z,
      weaponSlot: slot,
      isHeadshot: Boolean(isHeadshot),
    });
  }

  public update(dt: number): void {
    for (const rp of this.remotePlayers.values()) {
      rp.update(dt);
    }
  }

  public dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('dove:mp-customization-changed', this.handleCustomizationChanged);
    }
    this.unsubMsg();
    this.unsubStatus();
    this.disconnect();
  }

  // ---------- Internal ----------

  private sanitizeWeaponSlot(slot: MpWeaponSlot): MpWeaponSlot {
    return this.isWeaponAllowedInMp(slot) ? slot : 'popgun';
  }

  private mergeStoredCustomization(wardrobe: MpWardrobeSync): MpWardrobeSync {
    const merged: MpWardrobeSync = { ...wardrobe };
    try {
      if (!merged.plumage && typeof window !== 'undefined' && window.localStorage) {
        const storedPlumage = window.localStorage.getItem(STORAGE_MP_PLUMAGE) as PlumageId | null;
        if (storedPlumage && VALID_PLUMAGES.has(storedPlumage)) {
          merged.plumage = storedPlumage;
        }
      }
      if (!merged.headwear && typeof window !== 'undefined' && window.localStorage) {
        const storedHeadwear = window.localStorage.getItem(STORAGE_MP_HEADWEAR) as HeadwearId | null;
        if (storedHeadwear && VALID_HEADWEAR.has(storedHeadwear)) {
          merged.headwear = storedHeadwear;
        }
      }
    } catch {
      // Ignore storage access failures in restricted environments
    }
    return merged;
  }

  private resetLocalHp(spawnProtected: boolean): void {
    const changed =
      this.localHp !== MP_MAX_HP ||
      this.localMaxHp !== MP_MAX_HP ||
      this.localSpawnProtected !== spawnProtected;
    this.localHp = MP_MAX_HP;
    this.localMaxHp = MP_MAX_HP;
    this.localSpawnProtected = spawnProtected;
    if (changed) {
      this.hooks.onLocalHpChange?.(
        this.localHp,
        this.localMaxHp,
        this.localSpawnProtected
      );
    }
  }

  private sendHello(): void {
    this.client.send({
      type: 'hello',
      name: this.localName,
      wardrobe: this.localWardrobe,
    });
  }

  private handleServerMessage(msg: ServerToClientMessage): void {
    switch (msg.type) {
      case 'welcome': {
        this.localPlayerId = msg.playerId;
        this.sendHello();
        this.requestRoomList();
        break;
      }

      case 'rooms:list_result': {
        this.hooks.onPublicRooms(msg.rooms);
        break;
      }

      case 'room:error': {
        this.hooks.onError(msg.message);
        break;
      }

      case 'room:kicked': {
        this.clearRemotePlayers();
        this.currentRoom = null;
        this.loadedMapId = null;
        this.resetLocalHp(false);
        this.hooks.onKicked(msg.reason);
        break;
      }

      case 'room:state': {
        const prevState = this.currentRoom?.state ?? null;
        this.currentRoom = msg.room;
        this.syncRemoteRoster(msg.room);
        this.hooks.onRoomUpdated(msg.room);

        if (msg.room.state === 'lobby' && prevState && prevState !== 'lobby') {
          this.loadedMapId = null;
          this.resetLocalHp(false);
          this.hooks.onReturnToLobby(msg.room);
        } else if (msg.room.state === 'playing' && this.loadedMapId !== msg.room.config.mapId) {
          this.loadedMapId = msg.room.config.mapId;
          this.hooks.onLoadMapAndStartMatch(msg.room.config.mapId, msg.room);
        }
        break;
      }

      case 'match:countdown': {
        this.currentRoom = msg.room;
        this.syncRemoteRoster(msg.room);
        if (this.loadedMapId !== msg.room.config.mapId) {
          this.loadedMapId = msg.room.config.mapId;
          this.hooks.onLoadMapAndStartMatch(msg.room.config.mapId, msg.room);
        }
        this.hooks.onCountdown(msg.seconds, msg.room);
        break;
      }

      case 'match:round_start': {
        this.currentRoom = msg.room;
        this.syncRemoteRoster(msg.room);
        if (this.loadedMapId !== msg.room.config.mapId) {
          this.loadedMapId = msg.room.config.mapId;
          this.hooks.onLoadMapAndStartMatch(msg.room.config.mapId, msg.room);
        }
        this.localHp = MP_MAX_HP;
        this.localMaxHp = MP_MAX_HP;
        this.localSpawnProtected = true;
        this.hooks.onLocalHpChange?.(
          this.localHp,
          this.localMaxHp,
          this.localSpawnProtected
        );
        let localSpawn: MpSpawnAssignment | null = null;
        for (const sp of msg.spawns) {
          if (sp.playerId === this.localPlayerId) {
            localSpawn = sp;
          } else {
            const rp = this.remotePlayers.get(sp.playerId);
            if (rp) {
              rp.applyTransform(
                {
                  id: sp.playerId,
                  x: sp.x,
                  y: sp.y,
                  z: sp.z,
                  yaw: sp.yaw,
                  pitch: 0,
                  vx: 0,
                  vy: 0,
                  vz: 0,
                  isGrounded: true,
                  isSliding: false,
                  isRushing: false,
                  hasCork: true,
                  alive: true,
                },
                true
              );
            }
          }
        }
        this.hooks.onRoundStart(msg.roundNumber, localSpawn, msg.room);
        break;
      }

      case 'match:spawn': {
        if (msg.spawn.playerId === this.localPlayerId) {
          this.localHp = MP_MAX_HP;
          this.localMaxHp = MP_MAX_HP;
          this.localSpawnProtected = true;
          this.hooks.onLocalHpChange?.(
            this.localHp,
            this.localMaxHp,
            this.localSpawnProtected
          );
          this.hooks.onLocalSpawn(msg.spawn);
        }
        break;
      }

      case 'match:snapshot': {
        if (this.currentRoom) {
          this.currentRoom.timeRemainingSec = msg.timeRemainingSec;
          this.currentRoom.teamScores = msg.teamScores;
        }
        for (const t of msg.transforms) {
          if (t.id === this.localPlayerId) {
            const nextHp = t.hp !== undefined ? Math.max(0, t.hp) : this.localHp;
            const nextMaxHp = t.maxHp !== undefined ? Math.max(1, t.maxHp) : this.localMaxHp;
            const nextProtected =
              t.spawnProtected !== undefined
                ? Boolean(t.spawnProtected)
                : this.localSpawnProtected;
            if (
              nextHp !== this.localHp ||
              nextMaxHp !== this.localMaxHp ||
              nextProtected !== this.localSpawnProtected
            ) {
              this.localHp = nextHp;
              this.localMaxHp = nextMaxHp;
              this.localSpawnProtected = nextProtected;
              this.hooks.onLocalHpChange?.(
                this.localHp,
                this.localMaxHp,
                this.localSpawnProtected
              );
            }
            continue;
          }
          const rp = this.remotePlayers.get(t.id);
          if (rp) {
            rp.applyTransform(t);
          }
        }
        break;
      }

      case 'combat:fire': {
        if (msg.event.ownerId !== this.localPlayerId) {
          this.hooks.onRemoteFire(msg.event);
        }
        break;
      }

      case 'combat:stab': {
        if (msg.event.ownerId !== this.localPlayerId) {
          this.hooks.onRemoteStab(msg.event);
        }
        break;
      }

      case 'combat:damage': {
        if (msg.event.victimId === this.localPlayerId) {
          this.localHp = Math.max(0, msg.event.remainingHp);
          this.localMaxHp = Math.max(1, msg.event.maxHp);
          this.hooks.onLocalHpChange?.(
            this.localHp,
            this.localMaxHp,
            this.localSpawnProtected
          );
        } else {
          const rp = this.remotePlayers.get(msg.event.victimId);
          if (rp) {
            rp.applyDamageVisual(msg.event.remainingHp, msg.event.maxHp);
          }
        }
        this.hooks.onDamageEvent?.(msg.event);
        break;
      }

      case 'combat:kill': {
        this.currentRoom = msg.room;
        this.syncRemoteRoster(msg.room);
        this.hooks.onKillEvent(msg.event, msg.room);
        break;
      }

      case 'match:round_end': {
        this.currentRoom = msg.room;
        this.syncRemoteRoster(msg.room);
        this.hooks.onRoundEnd(msg.roundNumber, msg.winnerTeam, msg.winnerLabel, msg.room);
        break;
      }

      case 'match:end': {
        this.currentRoom = msg.room;
        this.syncRemoteRoster(msg.room);
        this.hooks.onMatchEnd(msg.winnerTeam, msg.winnerLabel, msg.room);
        break;
      }
    }
  }

  private syncRemoteRoster(room: MpRoomSnapshot): void {
    const activeIds = new Set<string>();
    const modeMeta = MP_MODE_META[room.config.mode];

    for (const p of room.players) {
      if (p.id === this.localPlayerId) continue;
      activeIds.add(p.id);
      const existing = this.remotePlayers.get(p.id);
      if (existing) {
        existing.syncInfo(p);
      } else {
        const rp = new RemotePlayer(
          this.scene,
          p,
          (victimId, source, bounceCount, hitPoint, isHeadshot) => {
            this.reportHit(
              victimId,
              source,
              bounceCount,
              hitPoint,
              isHeadshot,
              this.localWeaponSlot
            );
          },
          () => {
            if (!modeMeta.teamBased) return false;
            const localInfo = this.getLocalPlayerInfo();
            return !!localInfo && localInfo.team !== 'none' && localInfo.team === rp.team;
          }
        );
        this.remotePlayers.set(p.id, rp);
      }
    }

    for (const [id, rp] of this.remotePlayers) {
      if (!activeIds.has(id)) {
        rp.dispose();
        this.remotePlayers.delete(id);
      }
    }
  }

  private clearRemotePlayers(): void {
    for (const rp of this.remotePlayers.values()) {
      rp.dispose();
    }
    this.remotePlayers.clear();
  }
}

function isObjectVisibleInHierarchy(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

function isMpPlayerObject(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.name.startsWith('mp_player_')) return true;
    cur = cur.parent;
  }
  return false;
}

function isDescendantOf(obj: THREE.Object3D, ancestor: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur === ancestor) return true;
    cur = cur.parent;
  }
  return false;
}
