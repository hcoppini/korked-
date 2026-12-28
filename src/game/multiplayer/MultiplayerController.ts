import * as THREE from 'three';
import {
  MP_COMPETITIVE_WEAPONS,
  MP_MAX_HP,
  MP_MODE_META,
  getReboundDamageMultiplier,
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
import type { HazardZone } from '../types/WorldTypes.js';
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
const QUICK_PLAY_TIMEOUT_MS = 2500;
const LOCAL_ARENA_REGEN_DELAY_MS = 3200;
const LOCAL_ARENA_REGEN_RATE = 32;
const LOCAL_ARENA_RESPAWN_MS = 1400;
const LOCAL_ARENA_SPAWN_PROTECT_MS = 1500;
const LOCAL_ARENA_MAPS: readonly MpMapId[] = [
  'venice_duel',
  'paris_duel',
  'newyork_duel',
];
const LOCAL_BOT_CALLSIGNS: ReadonlyArray<{
  name: string;
  plumage: PlumageId;
  headwear: HeadwearId;
  popgun: string;
}> = [
  { name: 'RialtoSlick', plumage: 'paris_indigo', headwear: 'beret', popgun: 'taped_street_bottle' },
  { name: 'MontmartreAce', plumage: 'ivory_dove', headwear: 'crown', popgun: 'champagne_cannon' },
  { name: 'MidtownGhost', plumage: 'obsidian_crow', headwear: 'none', popgun: 'crushed_soda_can' },
  { name: 'GondolaKid', plumage: 'nicobar_prism', headwear: 'beret', popgun: 'classic_bottle' },
];
const STORAGE_MP_PLUMAGE = 'dove_mp_plumage';
const STORAGE_MP_HEADWEAR = 'dove_mp_headwear';

interface LocalArenaActor {
  id: string;
  name: string;
  isBot: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  alive: boolean;
  hp: number;
  maxHp: number;
  kills: number;
  deaths: number;
  score: number;
  spawnProtectedUntilMs: number;
  respawnAtMs: number;
  lastDamagedAtMs: number;
  streakCount: number;
  multiKillCount: number;
  lastKillAtMs: number;
  wardrobe: MpWardrobeSync;
  strafeDir: number;
  strafeFlipAtMs: number;
  nextShotAtMs: number;
}

interface LocalPendingShot {
  attackerId: string;
  targetId: string;
  source: MpKillSource;
  weaponSlot: MpWeaponSlot;
  originX: number;
  originY: number;
  originZ: number;
  dirX: number;
  dirZ: number;
  impactAtMs: number;
  accuracy: number;
}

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
const _botLosFrom = new THREE.Vector3();
const _botLosDir = new THREE.Vector3();
const _botLosRay = new THREE.Raycaster();
const _botLosHits: THREE.Intersection[] = [];
const _hazardProbe = new THREE.Vector3();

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

  // Quick Play & Local CoD-Style Smart-Bot PvP Arena Fallback
  private quickPlayPhase: 'idle' | 'listing' | 'joining' | 'creating' | 'starting' = 'idle';
  private quickPlayTimer: number | null = null;
  private localBotArenaActive = false;
  private localArenaActors = new Map<string, LocalArenaActor>();
  private localPendingShots: LocalPendingShot[] = [];
  private localArenaTimeRemaining = 300;
  private localArenaProjSeq = 0;
  private localArenaWalls: THREE.Object3D[] = [];
  private localArenaSpawns: THREE.Vector3[] = [];
  private localArenaHazards: HazardZone[] = [];
  private localArenaMapIndex = 0;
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
        if (!this.localBotArenaActive) {
          this.clearRemotePlayers();
          this.currentRoom = null;
          this.loadedMapId = null;
          this.resetLocalHp(false);
        }
        if (this.quickPlayPhase !== 'idle' && !this.client.hasConfiguredServer()) {
          this.fallbackToLocalArena();
        }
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

  public quickPlay(name: string, wardrobe: MpWardrobeSync): void {
    this.cancelQuickPlay();
    this.stopLocalBotArena();
    this.localName = name;
    this.localWardrobe = this.mergeStoredCustomization(wardrobe);

    if (!this.client.hasConfiguredServer()) {
      this.startLocalBotArena();
      return;
    }

    this.quickPlayPhase = 'listing';
    this.quickPlayTimer = window.setTimeout(() => {
      if (this.quickPlayPhase !== 'idle') {
        this.fallbackToLocalArena();
      }
    }, QUICK_PLAY_TIMEOUT_MS);

    if (this.client.isConnected()) {
      this.sendHello();
      this.requestRoomList();
    } else {
      this.client.connect();
    }
  }

  public setLocalArenaWorld(
    bankWalls: THREE.Object3D[],
    spawnPoints: THREE.Vector3[],
    hazardZones: HazardZone[]
  ): void {
    this.localArenaWalls = bankWalls;
    this.localArenaSpawns = spawnPoints.map((p) => p.clone());
    this.localArenaHazards = hazardZones;
  }

  public isLocalBotArena(): boolean {
    return this.localBotArenaActive;
  }

  public disconnect(): void {
    this.cancelQuickPlay();
    this.stopLocalBotArena();
    this.clearRemotePlayers();
    this.currentRoom = null;
    this.loadedMapId = null;
    this.resetLocalHp(false);
    this.client.disconnect();
  }

  public updateIdentity(name: string, wardrobe: MpWardrobeSync): void {
    this.localName = name;
    this.localWardrobe = this.mergeStoredCustomization(wardrobe);
    if (this.localBotArenaActive) {
      const me = this.localArenaActors.get('local_player');
      if (me) {
        me.name = name;
        me.wardrobe = { ...this.localWardrobe };
      }
    }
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
    this.cancelQuickPlay();
    if (this.localBotArenaActive) {
      this.stopLocalBotArena();
      this.clearRemotePlayers();
      this.currentRoom = null;
      this.loadedMapId = null;
      this.resetLocalHp(false);
      this.hooks.onRoomUpdated(null);
      return;
    }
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
    if (this.localBotArenaActive) {
      this.startLocalBotArena(this.currentRoom?.config.mapId);
      return;
    }
    this.client.send({ type: 'room:rematch' });
  }

  public returnToLobby(): void {
    if (this.localBotArenaActive) {
      this.leaveRoom();
      return;
    }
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
    if (this.localBotArenaActive) {
      const me = this.localArenaActors.get('local_player');
      if (me && me.alive) {
        me.x = pos.x;
        me.y = pos.y;
        me.z = pos.z;
        me.yaw = yaw;
        me.pitch = pitch;
        me.vx = vel.x;
        me.vy = vel.y;
        me.vz = vel.z;
      }
      return;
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
    if (this.localBotArenaActive) return projId;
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
    if (this.localBotArenaActive) return;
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
    if (this.localBotArenaActive) {
      this.applyLocalArenaHit(
        'local_player',
        victimId,
        source,
        bounceCount,
        hitPoint.x,
        hitPoint.y,
        hitPoint.z,
        Boolean(isHeadshot),
        slot
      );
      return;
    }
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
    if (this.localBotArenaActive) {
      this.stepLocalBotArena(dt);
    }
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
        if (this.quickPlayPhase === 'listing') {
          const openRoom = msg.rooms.find(
            (r) => r.playerCount < r.maxPlayers && (r.mode === 'ffa' || r.mode === 'tdm')
          ) ?? msg.rooms.find((r) => r.playerCount < r.maxPlayers);
          if (openRoom) {
            this.quickPlayPhase = 'joining';
            this.joinRoomById(openRoom.id);
          } else {
            this.quickPlayPhase = 'creating';
            const mapId = LOCAL_ARENA_MAPS[this.localArenaMapIndex % LOCAL_ARENA_MAPS.length];
            this.localArenaMapIndex++;
            this.createRoom({
              name: `${this.localName}'s Arena`,
              visibility: 'public',
              mode: 'ffa',
              mapId,
              scoreLimit: 15,
            });
          }
        }
        break;
      }

      case 'room:error': {
        if (this.quickPlayPhase !== 'idle') {
          this.fallbackToLocalArena();
          return;
        }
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

        if (this.quickPlayPhase === 'creating' && msg.room.hostId === this.localPlayerId && msg.room.state === 'lobby') {
          this.quickPlayPhase = 'starting';
          this.addBot();
          this.addBot();
          this.addBot();
          this.startMatch();
          return;
        }
        if (this.quickPlayPhase === 'joining') {
          this.cancelQuickPlay();
        }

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
        this.cancelQuickPlay();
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
        this.cancelQuickPlay();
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

  // ---------- Quick Play & Local CoD-Style Smart-Bot PvP Arena ----------

  private cancelQuickPlay(): void {
    this.quickPlayPhase = 'idle';
    if (this.quickPlayTimer !== null) {
      window.clearTimeout(this.quickPlayTimer);
      this.quickPlayTimer = null;
    }
  }

  private fallbackToLocalArena(): void {
    this.cancelQuickPlay();
    this.client.disconnect();
    this.startLocalBotArena();
  }

  private stopLocalBotArena(): void {
    this.localBotArenaActive = false;
    this.localArenaActors.clear();
    this.localPendingShots.length = 0;
  }

  public startLocalBotArena(requestedMapId?: MpMapId): void {
    this.cancelQuickPlay();
    this.clearRemotePlayers();
    this.localArenaActors.clear();
    this.localPendingShots.length = 0;

    const mapId =
      requestedMapId ??
      LOCAL_ARENA_MAPS[this.localArenaMapIndex++ % LOCAL_ARENA_MAPS.length];

    this.localBotArenaActive = true;
    this.localPlayerId = 'local_player';
    this.localArenaTimeRemaining = 300;
    this.localHp = MP_MAX_HP;
    this.localMaxHp = MP_MAX_HP;
    this.localSpawnProtected = true;

    const now = Date.now();
    this.localArenaActors.set('local_player', {
      id: 'local_player',
      name: this.localName,
      isBot: false,
      x: 0,
      y: 0.1,
      z: 14,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      pitch: 0,
      alive: true,
      hp: MP_MAX_HP,
      maxHp: MP_MAX_HP,
      kills: 0,
      deaths: 0,
      score: 0,
      spawnProtectedUntilMs: now + LOCAL_ARENA_SPAWN_PROTECT_MS,
      respawnAtMs: 0,
      lastDamagedAtMs: 0,
      streakCount: 0,
      multiKillCount: 0,
      lastKillAtMs: 0,
      wardrobe: { ...this.localWardrobe },
      strafeDir: 1,
      strafeFlipAtMs: 0,
      nextShotAtMs: 0,
    });

    for (let i = 0; i < LOCAL_BOT_CALLSIGNS.length; i++) {
      const botMeta = LOCAL_BOT_CALLSIGNS[i];
      const botId = `local_bot_${i + 1}`;
      this.localArenaActors.set(botId, {
        id: botId,
        name: botMeta.name,
        isBot: true,
        x: 0,
        y: 0.1,
        z: -14,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: Math.PI,
        pitch: 0,
        alive: true,
        hp: MP_MAX_HP,
        maxHp: MP_MAX_HP,
        kills: 0,
        deaths: 0,
        score: 0,
        spawnProtectedUntilMs: now + LOCAL_ARENA_SPAWN_PROTECT_MS,
        respawnAtMs: 0,
        lastDamagedAtMs: 0,
        streakCount: 0,
        multiKillCount: 0,
        lastKillAtMs: 0,
        wardrobe: {
          popgun: botMeta.popgun,
          shiv: 'classic_toothpick',
          wingBling: 'none',
          plumage: botMeta.plumage,
          headwear: botMeta.headwear,
        },
        strafeDir: i % 2 === 0 ? 1 : -1,
        strafeFlipAtMs: now + 700 + i * 250,
        nextShotAtMs: now + 900 + i * 300,
      });
    }

    const initialSnapshot = this.buildLocalArenaSnapshot(mapId, 'playing');
    this.currentRoom = initialSnapshot;
    this.loadedMapId = mapId;
    // Loads map in GameApp and invokes setLocalArenaWorld(bankWalls, spawnPoints, hazardZones)
    this.hooks.onLoadMapAndStartMatch(mapId, initialSnapshot);

    // Place local player & bots on dry map spawn points
    const placed: Array<{ x: number; z: number }> = [];
    for (const actor of this.localArenaActors.values()) {
      const sp = this.pickLocalArenaSpawn(placed);
      actor.x = sp.x;
      actor.y = sp.y;
      actor.z = sp.z;
      actor.yaw = Math.atan2(-sp.x, -sp.z);
      placed.push({ x: sp.x, z: sp.z });
    }

    const syncedSnapshot = this.buildLocalArenaSnapshot(mapId, 'playing');
    this.currentRoom = syncedSnapshot;
    this.syncRemoteRoster(syncedSnapshot);

    for (const actor of this.localArenaActors.values()) {
      if (actor.id === 'local_player') continue;
      const rp = this.remotePlayers.get(actor.id);
      if (rp) {
        rp.applyTransform(
          {
            id: actor.id,
            x: actor.x,
            y: actor.y,
            z: actor.z,
            yaw: actor.yaw,
            pitch: 0,
            vx: 0,
            vy: 0,
            vz: 0,
            isGrounded: true,
            isSliding: false,
            isRushing: false,
            hasCork: true,
            alive: true,
            hp: actor.hp,
            maxHp: actor.maxHp,
            spawnProtected: true,
          },
          true
        );
      }
    }

    const me = this.localArenaActors.get('local_player')!;
    const localSpawn: MpSpawnAssignment = {
      playerId: 'local_player',
      x: me.x,
      y: me.y,
      z: me.z,
      yaw: me.yaw,
    };
    this.hooks.onLocalHpChange?.(this.localHp, this.localMaxHp, this.localSpawnProtected);
    this.hooks.onRoundStart(1, localSpawn, syncedSnapshot);
  }

  private buildLocalArenaSnapshot(
    mapId: MpMapId,
    state: MpRoomSnapshot['state'],
    winnerLabel: string | null = null
  ): MpRoomSnapshot {
    const now = Date.now();
    const players: MpPlayerInfo[] = [];
    for (const a of this.localArenaActors.values()) {
      players.push({
        id: a.id,
        name: a.name,
        isBot: a.isBot,
        isHost: a.id === 'local_player',
        team: 'none',
        alive: a.alive,
        hp: Math.round(a.hp),
        maxHp: a.maxHp,
        spawnProtected: now < a.spawnProtectedUntilMs,
        kills: a.kills,
        deaths: a.deaths,
        score: a.score,
        wardrobe: a.wardrobe,
      });
    }
    return {
      id: 'local_arena',
      code: 'BOTS',
      config: {
        name: 'Quick Play Arena',
        visibility: 'private',
        mode: 'ffa',
        mapId,
        scoreLimit: 15,
        roundTimeSec: 0,
        matchTimeSec: 300,
      },
      state,
      hostId: 'local_player',
      players,
      maxPlayers: 8,
      roundNumber: 1,
      teamScores: { red: 0, blue: 0 },
      timeRemainingSec: Math.max(0, Math.ceil(this.localArenaTimeRemaining)),
      countdownSec: 0,
      winnerLabel,
      winnerTeam: null,
    };
  }

  private pickLocalArenaSpawn(avoid: ReadonlyArray<{ x: number; z: number }>): {
    x: number;
    y: number;
    z: number;
  } {
    const candidates: Array<{ x: number; y: number; z: number }> = [];
    for (const p of this.localArenaSpawns) {
      if (!this.isLocalArenaHazard(p.x, p.y + 0.5, p.z)) {
        candidates.push({ x: p.x, y: p.y, z: p.z });
      }
    }
    if (candidates.length === 0) {
      candidates.push(
        { x: 0, y: 0.1, z: -14 },
        { x: 0, y: 0.1, z: 14 },
        { x: -12, y: 0.1, z: -10 },
        { x: 12, y: 0.1, z: 10 },
        { x: 12, y: 0.1, z: -10 },
        { x: -12, y: 0.1, z: 10 }
      );
    }
    if (avoid.length === 0) {
      return candidates[Math.floor(Math.random() * candidates.length)];
    }
    let best = candidates[0];
    let bestMinDistSq = -1;
    for (const c of candidates) {
      let minSq = Infinity;
      for (const a of avoid) {
        const dx = c.x - a.x;
        const dz = c.z - a.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < minSq) minSq = dSq;
      }
      if (minSq > bestMinDistSq) {
        bestMinDistSq = minSq;
        best = c;
      }
    }
    return best;
  }

  private isLocalArenaHazard(x: number, y: number, z: number): boolean {
    _hazardProbe.set(x, y, z);
    for (let i = 0; i < this.localArenaHazards.length; i++) {
      const hz = this.localArenaHazards[i];
      if (
        (hz.kind === 'canal_water' || hz.kind === 'rooftop_abyss') &&
        hz.bounds.containsPoint(_hazardProbe)
      ) {
        return true;
      }
    }
    return false;
  }

  private hasLocalArenaLos(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number
  ): boolean {
    if (this.localArenaWalls.length === 0) return true;
    _botLosFrom.set(x1, y1, z1);
    _botLosDir.set(x2 - x1, y2 - y1, z2 - z1);
    const dist = _botLosDir.length();
    if (dist <= 0.25) return true;
    _botLosDir.divideScalar(dist);
    _botLosRay.set(_botLosFrom, _botLosDir);
    _botLosRay.near = 0.1;
    _botLosRay.far = dist - 0.15;
    _botLosHits.length = 0;
    _botLosRay.intersectObjects(this.localArenaWalls, false, _botLosHits);
    for (let i = 0; i < _botLosHits.length; i++) {
      if (_botLosHits[i].object.userData?.isFloor) continue;
      return false;
    }
    return true;
  }

  private isLocalBotBlocked(x: number, z: number, fromX: number, fromZ: number): boolean {
    if (Math.abs(x) > 17.5 || Math.abs(z) > 17.5) return true;
    if (this.isLocalArenaHazard(x, 0.5, z)) return true;
    if (this.localArenaWalls.length === 0) return false;
    const dx = x - fromX;
    const dz = z - fromZ;
    const stepLen = Math.hypot(dx, dz);
    if (stepLen < 1e-4) return false;
    _botLosFrom.set(fromX, 0.65, fromZ);
    _botLosDir.set(dx / stepLen, 0, dz / stepLen);
    _botLosRay.set(_botLosFrom, _botLosDir);
    _botLosRay.near = 0.05;
    _botLosRay.far = stepLen + 0.55;
    _botLosHits.length = 0;
    _botLosRay.intersectObjects(this.localArenaWalls, false, _botLosHits);
    for (let i = 0; i < _botLosHits.length; i++) {
      if (_botLosHits[i].object.userData?.isFloor) continue;
      return true;
    }
    return false;
  }

  private stepLocalBotArena(dt: number): void {
    if (!this.currentRoom || this.currentRoom.state !== 'playing') return;
    const now = Date.now();
    const mapId = this.currentRoom.config.mapId;

    this.localArenaTimeRemaining = Math.max(0, this.localArenaTimeRemaining - dt);
    if (this.localArenaTimeRemaining <= 0) {
      let top: LocalArenaActor | null = null;
      for (const a of this.localArenaActors.values()) {
        if (!top || a.kills > top.kills || (a.kills === top.kills && a.score > top.score)) {
          top = a;
        }
      }
      this.finishLocalBotArena(top ? `${top.name} WINS!` : 'MATCH COMPLETE');
      return;
    }

    // 1. CoD-style auto health regeneration (+32 HP/s after 3.2s out of combat) + respawns
    for (const actor of this.localArenaActors.values()) {
      if (!actor.alive) {
        if (actor.respawnAtMs > 0 && now >= actor.respawnAtMs) {
          const avoid: Array<{ x: number; z: number }> = [];
          for (const other of this.localArenaActors.values()) {
            if (other.id !== actor.id && other.alive) {
              avoid.push({ x: other.x, z: other.z });
            }
          }
          const sp = this.pickLocalArenaSpawn(avoid);
          actor.x = sp.x;
          actor.y = sp.y;
          actor.z = sp.z;
          actor.vx = 0;
          actor.vy = 0;
          actor.vz = 0;
          actor.yaw = Math.atan2(-sp.x, -sp.z);
          actor.alive = true;
          actor.hp = MP_MAX_HP;
          actor.maxHp = MP_MAX_HP;
          actor.spawnProtectedUntilMs = now + LOCAL_ARENA_SPAWN_PROTECT_MS;
          actor.respawnAtMs = 0;
          actor.lastDamagedAtMs = 0;
          actor.streakCount = 0;
          actor.nextShotAtMs = now + 750 + Math.random() * 500;

          if (actor.id === 'local_player') {
            this.localHp = MP_MAX_HP;
            this.localMaxHp = MP_MAX_HP;
            this.localSpawnProtected = true;
            this.hooks.onLocalHpChange?.(this.localHp, this.localMaxHp, true);
            this.hooks.onLocalSpawn({
              playerId: 'local_player',
              x: sp.x,
              y: sp.y,
              z: sp.z,
              yaw: actor.yaw,
            });
          } else {
            const rp = this.remotePlayers.get(actor.id);
            rp?.applyTransform(
              {
                id: actor.id,
                x: actor.x,
                y: actor.y,
                z: actor.z,
                yaw: actor.yaw,
                pitch: 0,
                vx: 0,
                vy: 0,
                vz: 0,
                isGrounded: true,
                isSliding: false,
                isRushing: false,
                hasCork: true,
                alive: true,
                hp: actor.hp,
                maxHp: actor.maxHp,
                spawnProtected: true,
              },
              true
            );
          }
        }
        continue;
      }

      if (actor.hp < actor.maxHp) {
        if (actor.lastDamagedAtMs === 0 || now - actor.lastDamagedAtMs >= LOCAL_ARENA_REGEN_DELAY_MS) {
          actor.hp = Math.min(actor.maxHp, actor.hp + LOCAL_ARENA_REGEN_RATE * dt);
        }
      }

      if (actor.id === 'local_player') {
        const roundedHp = Math.round(actor.hp);
        const shielded = now < actor.spawnProtectedUntilMs;
        if (roundedHp !== this.localHp || shielded !== this.localSpawnProtected) {
          this.localHp = roundedHp;
          this.localSpawnProtected = shielded;
          this.hooks.onLocalHpChange?.(this.localHp, this.localMaxHp, shielded);
        }
      }
    }

    // 2. Resolve delayed bot shots with LOS & dodge check
    for (let i = this.localPendingShots.length - 1; i >= 0; i--) {
      const shot = this.localPendingShots[i];
      if (now < shot.impactAtMs) continue;
      this.localPendingShots.splice(i, 1);

      const attacker = this.localArenaActors.get(shot.attackerId);
      const victim = this.localArenaActors.get(shot.targetId);
      if (!attacker || !victim || !victim.alive) continue;
      if (now < victim.spawnProtectedUntilMs) continue;

      const victimEyeY = victim.id === 'local_player' ? victim.y - 0.5 : victim.y + 0.95;
      if (!this.hasLocalArenaLos(shot.originX, shot.originY, shot.originZ, victim.x, victimEyeY, victim.z)) {
        continue;
      }

      const relX = victim.x - shot.originX;
      const relZ = victim.z - shot.originZ;
      const along = relX * shot.dirX + relZ * shot.dirZ;
      if (along < 0) continue;
      const perpSq = relX * relX + relZ * relZ - along * along;
      const hitRadius = shot.source === 'toothpick' ? 1.15 : 0.78;
      if (perpSq > hitRadius * hitRadius) continue;

      if (Math.random() <= shot.accuracy) {
        this.applyLocalArenaHit(
          attacker.id,
          victim.id,
          shot.source,
          0,
          victim.x,
          victimEyeY,
          victim.z,
          false,
          shot.weaponSlot
        );
      }
    }

    // 3. Step Smart Bots
    for (const bot of this.localArenaActors.values()) {
      if (!bot.isBot || !bot.alive) continue;

      let target: LocalArenaActor | null = null;
      let bestScore = Infinity;
      for (const other of this.localArenaActors.values()) {
        if (other.id === bot.id || !other.alive) continue;
        const dx = other.x - bot.x;
        const dz = other.z - bot.z;
        const dSq = dx * dx + dz * dz;
        const targetY = other.id === 'local_player' ? other.y - 0.5 : other.y + 0.95;
        const hasLos = this.hasLocalArenaLos(bot.x, bot.y + 1.0, bot.z, other.x, targetY, other.z);
        const score = dSq * (hasLos ? 0.4 : 1.0);
        if (score < bestScore) {
          bestScore = score;
          target = other;
        }
      }

      if (!target) continue;

      const dx = target.x - bot.x;
      const dz = target.z - bot.z;
      const dist = Math.max(0.01, Math.hypot(dx, dz));
      let nx = dx / dist;
      let nz = dz / dist;
      const targetY = target.id === 'local_player' ? target.y - 0.5 : target.y + 0.95;
      const hasLos = this.hasLocalArenaLos(bot.x, bot.y + 1.0, bot.z, target.x, targetY, target.z);

      if (
        (mapId === 'venice_duel' || mapId === 'newyork_duel') &&
        Math.sign(bot.z) !== Math.sign(target.z) &&
        Math.abs(bot.z) < 6.0
      ) {
        const bridgeX = Math.abs(bot.x + 8) <= Math.abs(bot.x - 8) ? -8 : 8;
        if (Math.abs(bot.x - bridgeX) > 1.3) {
          const bdx = bridgeX - bot.x;
          const bdz = -bot.z;
          const bLen = Math.hypot(bdx, bdz) || 1;
          nx = bdx / bLen;
          nz = bdz / bLen;
        }
      }

      bot.yaw = Math.atan2(-(dx / dist), -(dz / dist));

      if (now >= bot.strafeFlipAtMs) {
        bot.strafeDir = Math.random() < 0.5 ? -1 : 1;
        bot.strafeFlipAtMs = now + 750 + Math.random() * 1100;
      }

      const speed = 5.6;
      const forwardBias = !hasLos ? 0.72 : dist > 13 ? 0.65 : dist < 5.5 ? -0.35 : 0.15;
      const strafeX = -nz * bot.strafeDir;
      const strafeZ = nx * bot.strafeDir;
      const vx = (nx * forwardBias + strafeX * (hasLos ? 0.7 : 0.85)) * speed;
      const vz = (nz * forwardBias + strafeZ * (hasLos ? 0.7 : 0.85)) * speed;

      const nextX = bot.x + vx * dt;
      const nextZ = bot.z + vz * dt;
      if (!this.isLocalBotBlocked(nextX, nextZ, bot.x, bot.z)) {
        bot.vx = vx;
        bot.vz = vz;
        bot.x = nextX;
        bot.z = nextZ;
      } else if (!this.isLocalBotBlocked(nextX, bot.z, bot.x, bot.z)) {
        bot.vx = vx;
        bot.vz = 0;
        bot.x = nextX;
        bot.strafeDir *= -1;
      } else if (!this.isLocalBotBlocked(bot.x, nextZ, bot.x, bot.z)) {
        bot.vx = 0;
        bot.vz = vz;
        bot.z = nextZ;
        bot.strafeDir *= -1;
      } else {
        bot.vx = 0;
        bot.vz = 0;
        bot.strafeDir *= -1;
      }

      const rp = this.remotePlayers.get(bot.id);
      rp?.applyTransform({
        id: bot.id,
        x: bot.x,
        y: bot.y,
        z: bot.z,
        yaw: bot.yaw,
        pitch: 0,
        vx: bot.vx,
        vy: 0,
        vz: bot.vz,
        isGrounded: true,
        isSliding: false,
        isRushing: false,
        hasCork: true,
        alive: bot.alive,
        hp: Math.round(bot.hp),
        maxHp: bot.maxHp,
        spawnProtected: now < bot.spawnProtectedUntilMs,
      });

      if (!hasLos || now < bot.nextShotAtMs) continue;

      const aimX = dx / dist;
      const aimZ = dz / dist;
      if (dist <= 2.3) {
        bot.nextShotAtMs = now + 1150;
        this.hooks.onRemoteStab({
          ownerId: bot.id,
          x: bot.x,
          y: bot.y + 1.0,
          z: bot.z,
          dx: aimX,
          dy: 0,
          dz: aimZ,
        });
        this.localPendingShots.push({
          attackerId: bot.id,
          targetId: target.id,
          source: 'toothpick',
          weaponSlot: 'shiv',
          originX: bot.x,
          originY: bot.y + 1.0,
          originZ: bot.z,
          dirX: aimX,
          dirZ: aimZ,
          impactAtMs: now + 180,
          accuracy: 0.65,
        });
      } else if (dist <= 26) {
        bot.nextShotAtMs = now + 900 + Math.random() * 800;
        const spread = 0.08;
        const sdx = aimX + (Math.random() - 0.5) * spread;
        const sdz = aimZ + (Math.random() - 0.5) * spread;
        const len = Math.hypot(sdx, sdz) || 1;
        const dirX = sdx / len;
        const dirZ = sdz / len;
        const originY = bot.y + 1.15;
        const dy = (targetY - originY) / dist;
        const dLen = Math.hypot(dirX, dy, dirZ) || 1;

        this.hooks.onRemoteFire({
          projId: `local_bot_cork_${++this.localArenaProjSeq}`,
          ownerId: bot.id,
          x: bot.x,
          y: originY,
          z: bot.z,
          dx: dirX / dLen,
          dy: dy / dLen,
          dz: dirZ / dLen,
          weaponSlot: 'popgun',
          speed: MP_DEFAULT_CORK_SPEED,
        });

        this.localPendingShots.push({
          attackerId: bot.id,
          targetId: target.id,
          source: 'direct',
          weaponSlot: 'popgun',
          originX: bot.x,
          originY,
          originZ: bot.z,
          dirX,
          dirZ,
          impactAtMs: now + Math.max(60, Math.round((dist / MP_DEFAULT_CORK_SPEED) * 1000)),
          accuracy: dist < 10 ? 0.52 : dist < 18 ? 0.34 : 0.18,
        });
      }
    }

    this.currentRoom = this.buildLocalArenaSnapshot(mapId, 'playing');
  }

  private applyLocalArenaHit(
    attackerId: string,
    victimId: string,
    source: MpKillSource,
    bounceCount: number,
    hitX: number,
    hitY: number,
    hitZ: number,
    isHeadshot: boolean,
    weaponSlot: MpWeaponSlot
  ): void {
    if (!this.currentRoom || this.currentRoom.state !== 'playing') return;
    const attacker = this.localArenaActors.get(attackerId);
    const victim = this.localArenaActors.get(victimId);
    if (!attacker || !attacker.alive || !victim || !victim.alive) return;
    const now = Date.now();
    if (source !== 'hazard' && now < victim.spawnProtectedUntilMs) return;

    const baseDmg =
      source === 'hazard' || source === 'toothpick' || source === 'railgun' || weaponSlot === 'shiv'
        ? 100
        : weaponSlot === 'scatter'
          ? 28
          : weaponSlot === 'seltzer'
            ? 34
            : 50;
    const effectiveBounce = source === 'ricochet' ? Math.max(1, bounceCount) : bounceCount;
    const reboundMul = getReboundDamageMultiplier(effectiveBounce);
    const headshotMul = isHeadshot ? 2.0 : 1.0;
    const damage = Math.round(baseDmg * reboundMul * headshotMul);

    victim.hp = Math.max(0, Math.round(victim.hp - damage));
    victim.lastDamagedAtMs = now;

    const dmgEvent: MpDamageEvent = {
      attackerId: attacker.id,
      attackerName: attacker.name,
      victimId: victim.id,
      victimName: victim.name,
      damage,
      remainingHp: victim.hp,
      maxHp: victim.maxHp,
      source,
      weaponSlot,
      bounceCount,
      isHeadshot,
      hitX,
      hitY,
      hitZ,
    };

    if (victim.id === 'local_player') {
      this.localHp = victim.hp;
      this.hooks.onLocalHpChange?.(this.localHp, this.localMaxHp, this.localSpawnProtected);
    } else {
      this.remotePlayers.get(victim.id)?.applyDamageVisual(victim.hp, victim.maxHp);
    }
    this.hooks.onDamageEvent?.(dmgEvent);

    if (victim.hp > 0) return;

    victim.alive = false;
    victim.hp = 0;
    victim.deaths += 1;
    victim.respawnAtMs = now + LOCAL_ARENA_RESPAWN_MS;
    victim.streakCount = 0;
    victim.multiKillCount = 0;
    victim.lastKillAtMs = 0;

    if (victim.id === 'local_player') {
      this.localHp = 0;
      this.localSpawnProtected = false;
      this.hooks.onLocalHpChange?.(0, this.localMaxHp, false);
    } else {
      this.remotePlayers.get(victim.id)?.setAlive(false);
    }

    attacker.kills += 1;
    attacker.streakCount += 1;
    attacker.multiKillCount =
      attacker.lastKillAtMs > 0 && now - attacker.lastKillAtMs <= 4500
        ? attacker.multiKillCount + 1
        : 1;
    attacker.lastKillAtMs = now;
    attacker.score += 1 + (bounceCount > 0 ? 1 : 0) + (isHeadshot ? 1 : 0);

    let streakLabel: string | undefined;
    if (attacker.multiKillCount >= 4 || attacker.streakCount >= 5) {
      streakLabel = 'UNCORKED STREAK!';
    } else if (attacker.multiKillCount === 3 || attacker.streakCount === 3) {
      streakLabel = 'TRIPLE POP';
    } else if (attacker.multiKillCount === 2) {
      streakLabel = 'DOUBLE POP';
    }

    const tags: string[] = [];
    if (isHeadshot) tags.push('HEADSHOT');
    if (bounceCount > 0) tags.push(`BANK x${bounceCount}`);
    if (source === 'toothpick') tags.push('SHIV');
    if (source === 'railgun') tags.push('RAILGUN');

    const mapId = this.currentRoom.config.mapId;
    const updatedRoom = this.buildLocalArenaSnapshot(mapId, 'playing');
    this.currentRoom = updatedRoom;

    const killEvent: MpKillEvent = {
      killerId: attacker.id,
      killerName: attacker.name,
      killerTeam: 'none',
      victimId: victim.id,
      victimName: victim.name,
      victimTeam: 'none',
      source,
      bounceCount,
      hitX,
      hitY,
      hitZ,
      isHeadshot,
      weaponSlot,
      tags,
      ...(streakLabel ? { streakLabel } : {}),
    };
    this.hooks.onKillEvent(killEvent, updatedRoom);

    if (attacker.kills >= updatedRoom.config.scoreLimit) {
      this.finishLocalBotArena(`${attacker.name} WINS!`);
    }
  }

  private finishLocalBotArena(winnerLabel: string): void {
    if (!this.currentRoom) return;
    const endSnapshot = this.buildLocalArenaSnapshot(
      this.currentRoom.config.mapId,
      'match_end',
      winnerLabel
    );
    this.currentRoom = endSnapshot;
    this.hooks.onMatchEnd(null, winnerLabel, endSnapshot);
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
