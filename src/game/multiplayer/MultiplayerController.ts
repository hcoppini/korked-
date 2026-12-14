import * as THREE from 'three';
import {
  MP_MODE_META,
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
  private sendAccumulator = 0;
  private projSeq = 0;
  private unsubMsg: () => void;
  private unsubStatus: () => void;

  constructor(scene: THREE.Scene, hooks: MultiplayerControllerHooks) {
    this.scene = scene;
    this.hooks = hooks;
    this.client = new MultiplayerClient();

    this.unsubStatus = this.client.onStatus((status, detail) => {
      if (status === 'disconnected') {
        this.clearRemotePlayers();
        this.currentRoom = null;
        this.loadedMapId = null;
      }
      this.hooks.onConnectionStatus(status, detail);
    });

    this.unsubMsg = this.client.onMessage((msg) => this.handleServerMessage(msg));
  }

  public connect(name: string, wardrobe: MpWardrobeSync): void {
    this.localName = name;
    this.localWardrobe = { ...wardrobe };
    this.client.connect();
    if (this.client.getStatus() === 'connected') {
      this.sendHello();
      this.requestRoomList();
    }
  }

  public disconnect(): void {
    this.clearRemotePlayers();
    this.currentRoom = null;
    this.loadedMapId = null;
    this.client.disconnect();
  }

  public updateIdentity(name: string, wardrobe: MpWardrobeSync): void {
    this.localName = name;
    this.localWardrobe = { ...wardrobe };
    if (this.client.getStatus() === 'connected') {
      this.sendHello();
    }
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
    hasCork: boolean
  ): void {
    if (!this.currentRoom || this.currentRoom.state !== 'playing') return;
    if (!this.isLocalPlayerAlive()) return;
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
    });
  }

  public sendFireCork(origin: THREE.Vector3, dir: THREE.Vector3): string {
    const projId = `p_${this.localPlayerId ?? 'loc'}_${++this.projSeq}`;
    this.client.send({
      type: 'combat:fire',
      projId,
      x: origin.x,
      y: origin.y,
      z: origin.z,
      dx: dir.x,
      dy: dir.y,
      dz: dir.z,
    });
    return projId;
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
    hitPoint: THREE.Vector3
  ): void {
    this.client.send({
      type: 'combat:hit',
      victimId,
      source,
      bounceCount,
      hitX: hitPoint.x,
      hitY: hitPoint.y,
      hitZ: hitPoint.z,
    });
  }

  public update(dt: number): void {
    for (const rp of this.remotePlayers.values()) {
      rp.update(dt);
    }
  }

  public dispose(): void {
    this.unsubMsg();
    this.unsubStatus();
    this.disconnect();
  }

  // ---------- Internal ----------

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
          if (t.id === this.localPlayerId) continue;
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
          (victimId, source, bounceCount, hitPoint) => {
            this.reportHit(victimId, source, bounceCount, hitPoint);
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
