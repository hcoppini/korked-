import type { WebSocket } from 'ws';
import {
  MP_MAX_HP,
  MP_MODE_META,
  getMapsForMode,
  type ClientToServerMessage,
  type HeadwearId,
  type MpGameMode,
  type MpMapId,
  type MpPublicRoomSummary,
  type MpRoomConfig,
  type MpTeam,
  type MpWardrobeSync,
  type PlumageId,
  type ServerToClientMessage,
} from '../src/shared/MultiplayerTypes.js';
import { MatchEngine, type ServerPlayerState } from './MatchEngine.js';

export interface ConnectedClient {
  id: string;
  ws: WebSocket;
  name: string;
  wardrobe: MpWardrobeSync;
  roomId: string | null;
}

const DEFAULT_WARDROBE: MpWardrobeSync = {
  popgun: 'classic_bottle',
  shiv: 'classic_toothpick',
  wingBling: 'none',
  plumage: 'street_grey',
  headwear: 'none',
};

const VALID_PLUMAGES: readonly PlumageId[] = [
  'street_grey',
  'ivory_dove',
  'paris_indigo',
  'nicobar_prism',
  'obsidian_crow',
];

const VALID_HEADWEARS: readonly HeadwearId[] = [
  'none',
  'beret',
  'crown',
  'broken_halo',
];

const BOT_HEADWEARS: readonly HeadwearId[] = ['none', 'beret', 'crown'];

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BOT_NAMES = [
  'RialtoSlick',
  'MontmartreAce',
  'MidtownGhost',
  'GondolaKid',
  'FizzBaron',
  'BistroBlade',
  'SkylineAce',
];

export class RoomManager {
  private clients = new Map<string, ConnectedClient>();
  private rooms = new Map<string, MatchEngine>();
  private codeToRoomId = new Map<string, string>();
  private clientSeq = 0;
  private roomSeq = 0;
  private botSeq = 0;

  public registerClient(ws: WebSocket): ConnectedClient {
    const id = `p_${++this.clientSeq}_${Math.random().toString(36).slice(2, 6)}`;
    const client: ConnectedClient = {
      id,
      ws,
      name: `Pigeon${100 + (this.clientSeq % 900)}`,
      wardrobe: { ...DEFAULT_WARDROBE },
      roomId: null,
    };
    this.clients.set(id, client);
    this.send(client, { type: 'welcome', playerId: id, serverVersion: '1.0.0' });
    return client;
  }

  public unregisterClient(clientId: string): void {
    const client = this.clients.get(clientId);
    if (!client) return;
    if (client.roomId) {
      this.leaveRoom(client);
    }
    this.clients.delete(clientId);
  }

  public getStats(): { clients: number; rooms: number; publicRooms: number } {
    let publicRooms = 0;
    for (const room of this.rooms.values()) {
      if (room.config.visibility === 'public') publicRooms++;
    }
    return {
      clients: this.clients.size,
      rooms: this.rooms.size,
      publicRooms,
    };
  }

  public handleMessage(client: ConnectedClient, msg: ClientToServerMessage): void {
    switch (msg.type) {
      case 'hello': {
        const cleanName = sanitizeName(msg.name);
        if (cleanName) client.name = cleanName;
        if (msg.wardrobe) {
          client.wardrobe = {
            popgun: String(msg.wardrobe.popgun || 'classic_bottle'),
            shiv: String(msg.wardrobe.shiv || 'classic_toothpick'),
            wingBling: String(msg.wardrobe.wingBling || 'none'),
            plumage: sanitizePlumage(msg.wardrobe.plumage),
            headwear: sanitizeHeadwear(msg.wardrobe.headwear),
          };
        }
        // Sync updated name/wardrobe if already in a room
        if (client.roomId) {
          const room = this.rooms.get(client.roomId);
          const p = room?.players.get(client.id);
          if (room && p) {
            p.name = client.name;
            p.wardrobe = { ...client.wardrobe };
            this.broadcastRoomState(room);
          }
        }
        break;
      }

      case 'rooms:list': {
        this.send(client, {
          type: 'rooms:list_result',
          rooms: this.getPublicRooms(),
        });
        break;
      }

      case 'room:create': {
        this.createRoom(client, msg.config);
        break;
      }

      case 'room:join': {
        this.joinRoom(client, msg.roomId, msg.code);
        break;
      }

      case 'room:leave': {
        this.leaveRoom(client);
        break;
      }

      case 'room:update_config': {
        const room = this.getClientRoom(client);
        if (!room) return;
        if (room.hostId !== client.id) {
          this.send(client, { type: 'room:error', message: 'Only the host can change room settings.' });
          return;
        }
        if (room.state !== 'lobby' && room.state !== 'match_end') {
          this.send(client, { type: 'room:error', message: 'Cannot change settings during an active match.' });
          return;
        }
        this.applyConfigPatch(room, msg.patch);
        this.broadcastRoomState(room);
        break;
      }

      case 'room:switch_team': {
        const room = this.getClientRoom(client);
        if (!room) return;
        const modeMeta = MP_MODE_META[room.config.mode];
        if (!modeMeta.teamBased) return;
        if (room.state !== 'lobby' && room.state !== 'match_end') return;
        const p = room.players.get(client.id);
        if (!p) return;
        const targetTeam: MpTeam =
          msg.team === 'red' || msg.team === 'blue'
            ? msg.team
            : p.team === 'red'
              ? 'blue'
              : 'red';
        const maxPerTeam = Math.ceil(modeMeta.maxPlayers / 2);
        let countOnTarget = 0;
        for (const other of room.players.values()) {
          if (other.team === targetTeam) countOnTarget++;
        }
        if (countOnTarget >= maxPerTeam) {
          this.send(client, { type: 'room:error', message: `${targetTeam.toUpperCase()} team is full.` });
          return;
        }
        p.team = targetTeam;
        this.broadcastRoomState(room);
        break;
      }

      case 'room:add_bot': {
        const room = this.getClientRoom(client);
        if (!room) return;
        if (room.hostId !== client.id) {
          this.send(client, { type: 'room:error', message: 'Only the host can add bots.' });
          return;
        }
        if (room.state !== 'lobby' && room.state !== 'match_end') return;
        const modeMeta = MP_MODE_META[room.config.mode];
        if (room.players.size >= modeMeta.maxPlayers) {
          this.send(client, { type: 'room:error', message: 'Room is already full.' });
          return;
        }
        const team = this.assignTeamForNewMember(room, msg.team);
        const botId = `bot_${++this.botSeq}`;
        const botName = BOT_NAMES[(this.botSeq - 1) % BOT_NAMES.length];
        const botPlumage = VALID_PLUMAGES[(this.botSeq - 1) % VALID_PLUMAGES.length];
        const botHeadwear = BOT_HEADWEARS[(this.botSeq - 1) % BOT_HEADWEARS.length];
        room.players.set(botId, createInitialServerPlayer(botId, botName, true, false, team, {
          popgun: 'taped_street_bottle',
          shiv: 'rusty_tin_shiv',
          wingBling: 'bottle_cap_ring',
          plumage: botPlumage,
          headwear: botHeadwear,
        }));
        this.broadcastRoomState(room);
        break;
      }

      case 'room:remove_bot': {
        const room = this.getClientRoom(client);
        if (!room) return;
        if (room.hostId !== client.id) return;
        if (room.state !== 'lobby' && room.state !== 'match_end') return;
        let targetBotId = msg.botId;
        if (!targetBotId) {
          // Remove last added bot
          for (const p of room.players.values()) {
            if (p.isBot) targetBotId = p.id;
          }
        }
        if (targetBotId) {
          const target = room.players.get(targetBotId);
          if (target?.isBot) {
            room.players.delete(targetBotId);
            this.broadcastRoomState(room);
          }
        }
        break;
      }

      case 'room:kick': {
        const room = this.getClientRoom(client);
        if (!room || room.hostId !== client.id) return;
        if (msg.playerId === client.id) return;
        const targetPlayer = room.players.get(msg.playerId);
        if (!targetPlayer) return;
        if (targetPlayer.isBot) {
          room.players.delete(msg.playerId);
          this.broadcastRoomState(room);
          return;
        }
        const targetClient = this.clients.get(msg.playerId);
        if (targetClient) {
          this.send(targetClient, { type: 'room:kicked', reason: 'Removed by room host.' });
          this.leaveRoom(targetClient);
        }
        break;
      }

      case 'room:start': {
        const room = this.getClientRoom(client);
        if (!room) return;
        if (room.hostId !== client.id) {
          this.send(client, { type: 'room:error', message: 'Only the host can start the match.' });
          return;
        }
        if (room.state !== 'lobby' && room.state !== 'match_end') return;
        const err = room.startMatch();
        if (err) {
          this.send(client, { type: 'room:error', message: err });
        }
        break;
      }

      case 'room:rematch': {
        const room = this.getClientRoom(client);
        if (!room || room.hostId !== client.id) return;
        const err = room.startMatch();
        if (err) {
          this.send(client, { type: 'room:error', message: err });
        }
        break;
      }

      case 'room:return_lobby': {
        const room = this.getClientRoom(client);
        if (!room || room.hostId !== client.id) return;
        room.returnToLobby();
        break;
      }

      case 'player:state': {
        const room = this.getClientRoom(client);
        if (!room) return;
        room.handlePlayerState(client.id, {
          x: msg.x,
          y: msg.y,
          z: msg.z,
          yaw: msg.yaw,
          pitch: msg.pitch,
          vx: msg.vx,
          vy: msg.vy,
          vz: msg.vz,
          isGrounded: msg.isGrounded,
          isSliding: msg.isSliding,
          isRushing: msg.isRushing,
          hasCork: msg.hasCork,
          weaponSlot: msg.weaponSlot,
        });
        break;
      }

      case 'combat:fire': {
        const room = this.getClientRoom(client);
        if (!room) return;
        room.handleCombatFire(
          client.id,
          msg.projId,
          msg.x,
          msg.y,
          msg.z,
          msg.dx,
          msg.dy,
          msg.dz,
          msg.weaponSlot,
          msg.speed
        );
        break;
      }

      case 'combat:stab': {
        const room = this.getClientRoom(client);
        if (!room) return;
        room.handleCombatStab(client.id, msg.x, msg.y, msg.z, msg.dx, msg.dy, msg.dz);
        break;
      }

      case 'combat:hit': {
        const room = this.getClientRoom(client);
        if (!room) return;
        room.handleCombatHit(
          client.id,
          msg.victimId,
          msg.source,
          msg.bounceCount,
          msg.hitX,
          msg.hitY,
          msg.hitZ,
          msg.weaponSlot,
          msg.isHeadshot
        );
        break;
      }
    }
  }

  public getPublicRooms(): MpPublicRoomSummary[] {
    const list: MpPublicRoomSummary[] = [];
    for (const room of this.rooms.values()) {
      if (room.config.visibility !== 'public') continue;
      const modeMeta = MP_MODE_META[room.config.mode];
      const host = room.players.get(room.hostId);
      list.push({
        id: room.roomId,
        code: room.code,
        name: room.config.name,
        mode: room.config.mode,
        mapId: room.config.mapId,
        state: room.state,
        playerCount: room.players.size,
        maxPlayers: modeMeta.maxPlayers,
        hostName: host?.name ?? 'Host',
      });
    }
    return list;
  }

  private createRoom(
    client: ConnectedClient,
    partial: Partial<MpRoomConfig> & { name: string }
  ): void {
    if (client.roomId) {
      this.leaveRoom(client);
    }

    const mode: MpGameMode = isValidMode(partial.mode) ? partial.mode : 'ffa';
    const modeMeta = MP_MODE_META[mode];
    const allowedMaps = getMapsForMode(mode);
    const requestedMap = partial.mapId;
    const mapId: MpMapId =
      requestedMap && allowedMaps.some((m) => m.id === requestedMap)
        ? requestedMap
        : modeMeta.defaultMapId;

    const scoreLimit =
      typeof partial.scoreLimit === 'number' && partial.scoreLimit >= 1 && partial.scoreLimit <= 100
        ? Math.round(partial.scoreLimit)
        : modeMeta.defaultScoreLimit;

    const config: MpRoomConfig = {
      name: sanitizeRoomName(partial.name) || `${client.name}'s Room`,
      visibility: partial.visibility === 'private' ? 'private' : 'public',
      mode,
      mapId,
      scoreLimit,
      roundTimeSec: modeMeta.defaultRoundTimeSec,
      matchTimeSec: modeMeta.defaultMatchTimeSec,
    };

    const roomId = `room_${++this.roomSeq}`;
    const code = this.generateUniqueCode();

    const engine = new MatchEngine(roomId, code, client.id, config, {
      broadcast: (msg) => this.broadcastToRoom(roomId, msg),
      sendToPlayer: (playerId, msg) => {
        const c = this.clients.get(playerId);
        if (c) this.send(c, msg);
      },
    });

    const team: MpTeam = modeMeta.teamBased ? 'red' : 'none';
    engine.players.set(
      client.id,
      createInitialServerPlayer(client.id, client.name, false, true, team, client.wardrobe)
    );

    this.rooms.set(roomId, engine);
    this.codeToRoomId.set(code, roomId);
    client.roomId = roomId;

    this.broadcastRoomState(engine);
  }

  private joinRoom(client: ConnectedClient, roomId?: string, code?: string): void {
    let targetRoom: MatchEngine | undefined;
    if (code) {
      const normalized = code.trim().toUpperCase();
      const id = this.codeToRoomId.get(normalized);
      if (id) targetRoom = this.rooms.get(id);
    } else if (roomId) {
      targetRoom = this.rooms.get(roomId);
    }

    if (!targetRoom) {
      this.send(client, { type: 'room:error', message: 'Room not found. Check the room code and try again.' });
      return;
    }

    if (client.roomId === targetRoom.roomId) {
      this.send(client, { type: 'room:state', room: targetRoom.getSnapshot() });
      return;
    }

    const modeMeta = MP_MODE_META[targetRoom.config.mode];
    if (targetRoom.players.size >= modeMeta.maxPlayers) {
      this.send(client, { type: 'room:error', message: 'This room is full.' });
      return;
    }

    if (client.roomId) {
      this.leaveRoom(client);
    }

    const team = this.assignTeamForNewMember(targetRoom);
    const playerState = createInitialServerPlayer(
      client.id,
      client.name,
      false,
      false,
      team,
      client.wardrobe
    );
    targetRoom.players.set(client.id, playerState);
    client.roomId = targetRoom.roomId;

    if (targetRoom.state === 'playing') {
      targetRoom.spawnLateJoinerIfAllowed(playerState);
    }

    this.broadcastRoomState(targetRoom);
  }

  private leaveRoom(client: ConnectedClient): void {
    if (!client.roomId) return;
    const roomId = client.roomId;
    client.roomId = null;
    const room = this.rooms.get(roomId);
    if (!room) return;

    room.players.delete(client.id);

    // Check if any human players remain
    let nextHuman: ServerPlayerState | null = null;
    for (const p of room.players.values()) {
      if (!p.isBot) {
        nextHuman = p;
        break;
      }
    }

    if (!nextHuman) {
      // Tear down empty room (or bots-only room)
      room.dispose();
      this.rooms.delete(roomId);
      this.codeToRoomId.delete(room.code);
      return;
    }

    // Migrate host if the host left
    if (room.hostId === client.id) {
      room.hostId = nextHuman.id;
      nextHuman.isHost = true;
    }

    this.broadcastRoomState(room);
  }

  private applyConfigPatch(room: MatchEngine, patch: Partial<MpRoomConfig>): void {
    const prevMode = room.config.mode;
    if (patch.name !== undefined) {
      const clean = sanitizeRoomName(patch.name);
      if (clean) room.config.name = clean;
    }
    if (patch.visibility === 'public' || patch.visibility === 'private') {
      room.config.visibility = patch.visibility;
    }
    if (patch.mode && isValidMode(patch.mode)) {
      room.config.mode = patch.mode;
    }

    const modeMeta = MP_MODE_META[room.config.mode];
    const allowedMaps = getMapsForMode(room.config.mode);

    if (patch.mapId && allowedMaps.some((m) => m.id === patch.mapId)) {
      room.config.mapId = patch.mapId;
    } else if (!allowedMaps.some((m) => m.id === room.config.mapId)) {
      room.config.mapId = modeMeta.defaultMapId;
    }

    if (patch.scoreLimit !== undefined && typeof patch.scoreLimit === 'number') {
      room.config.scoreLimit = Math.max(1, Math.min(100, Math.round(patch.scoreLimit)));
    } else if (room.config.mode !== prevMode) {
      room.config.scoreLimit = modeMeta.defaultScoreLimit;
    }

    room.config.roundTimeSec = modeMeta.defaultRoundTimeSec;
    room.config.matchTimeSec = modeMeta.defaultMatchTimeSec;

    // Trim excess bots if switching to a smaller mode (e.g. FFA -> 1v1)
    if (room.players.size > modeMeta.maxPlayers) {
      for (const p of Array.from(room.players.values())) {
        if (room.players.size <= modeMeta.maxPlayers) break;
        if (p.isBot) room.players.delete(p.id);
      }
    }

    // Rebalance teams when mode switches between FFA and team-based
    if (modeMeta.teamBased) {
      let red = 0;
      let blue = 0;
      for (const p of room.players.values()) {
        if (p.team === 'red') red++;
        else if (p.team === 'blue') blue++;
        else {
          p.team = red <= blue ? 'red' : 'blue';
          if (p.team === 'red') red++;
          else blue++;
        }
      }
    } else {
      for (const p of room.players.values()) {
        p.team = 'none';
      }
    }
  }

  private assignTeamForNewMember(room: MatchEngine, preferred?: MpTeam): MpTeam {
    const modeMeta = MP_MODE_META[room.config.mode];
    if (!modeMeta.teamBased) return 'none';

    let red = 0;
    let blue = 0;
    for (const p of room.players.values()) {
      if (p.team === 'red') red++;
      else if (p.team === 'blue') blue++;
    }
    const maxPerTeam = Math.ceil(modeMeta.maxPlayers / 2);
    if (preferred === 'red' && red < maxPerTeam) return 'red';
    if (preferred === 'blue' && blue < maxPerTeam) return 'blue';
    return red <= blue ? 'red' : 'blue';
  }

  private getClientRoom(client: ConnectedClient): MatchEngine | null {
    if (!client.roomId) return null;
    return this.rooms.get(client.roomId) ?? null;
  }

  private broadcastRoomState(room: MatchEngine): void {
    this.broadcastToRoom(room.roomId, {
      type: 'room:state',
      room: room.getSnapshot(),
    });
  }

  private broadcastToRoom(roomId: string, msg: ServerToClientMessage): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const raw = JSON.stringify(msg);
    for (const player of room.players.values()) {
      if (player.isBot) continue;
      const client = this.clients.get(player.id);
      if (client && client.ws.readyState === 1) {
        client.ws.send(raw);
      }
    }
  }

  private send(client: ConnectedClient, msg: ServerToClientMessage): void {
    if (client.ws.readyState === 1) {
      client.ws.send(JSON.stringify(msg));
    }
  }

  private generateUniqueCode(): string {
    for (let attempt = 0; attempt < 32; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
      }
      if (!this.codeToRoomId.has(code)) return code;
    }
    return `CK${Date.now().toString(36).slice(-4).toUpperCase()}`;
  }
}

function createInitialServerPlayer(
  id: string,
  name: string,
  isBot: boolean,
  isHost: boolean,
  team: MpTeam,
  wardrobe: MpWardrobeSync
): ServerPlayerState {
  return {
    id,
    name,
    isBot,
    isHost,
    team,
    alive: true,
    hp: MP_MAX_HP,
    maxHp: MP_MAX_HP,
    kills: 0,
    deaths: 0,
    score: 0,
    wardrobe: { ...wardrobe },
    x: 0,
    y: 0.1,
    z: 0,
    yaw: 0,
    pitch: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    isGrounded: true,
    isSliding: false,
    isRushing: false,
    hasCork: true,
    weaponSlot: 'popgun',
    spawnProtectedUntilMs: 0,
    respawnAtMs: 0,
    lastHitClaimMs: 0,
    lastDamagedAtMs: 0,
    streakCount: 0,
    multiKillCount: 0,
    lastKillAtMs: 0,
    botStrafeDir: 1,
    botStrafeFlipAtMs: 0,
    botNextShotAtMs: 0,
    botRushEndAtMs: 0,
  };
}

function sanitizePlumage(raw: unknown): PlumageId {
  return typeof raw === 'string' && (VALID_PLUMAGES as readonly string[]).includes(raw)
    ? (raw as PlumageId)
    : 'street_grey';
}

function sanitizeHeadwear(raw: unknown): HeadwearId {
  return typeof raw === 'string' && (VALID_HEADWEARS as readonly string[]).includes(raw)
    ? (raw as HeadwearId)
    : 'none';
}

function isValidMode(mode: unknown): mode is MpGameMode {
  return mode === 'ffa' || mode === 'tdm' || mode === '1v1' || mode === '2v2';
}

function sanitizeName(raw: string): string {
  return String(raw || '')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .slice(0, 18);
}

function sanitizeRoomName(raw: string): string {
  return String(raw || '')
    .replace(/[^\w\s\-!?#]/g, '')
    .trim()
    .slice(0, 28);
}
