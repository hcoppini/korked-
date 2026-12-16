import {
  MP_MAX_HP,
  MP_MODE_META,
  MP_SPAWN_PROTECTION_MS,
  getReboundDamageMultiplier,
  type MpDamageEvent,
  type MpKillEvent,
  type MpKillSource,
  type MpPlayerInfo,
  type MpPlayerTransform,
  type MpRoomConfig,
  type MpRoomSnapshot,
  type MpRoomState,
  type MpSpawnAssignment,
  type MpTeam,
  type MpWeaponSlot,
  type ServerToClientMessage,
} from '../src/shared/MultiplayerTypes.js';
import {
  SERVER_MAP_SPAWNS,
  pickSafestSpawn,
  pickTeamSpawn,
} from './MapSpawns.js';

export interface ServerPlayerState extends MpPlayerInfo {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  vx: number;
  vy: number;
  vz: number;
  isGrounded: boolean;
  isSliding: boolean;
  isRushing: boolean;
  hasCork: boolean;
  weaponSlot: MpWeaponSlot;
  spawnProtectedUntilMs: number;
  respawnAtMs: number;
  lastHitClaimMs: number;
  // Bot AI fields
  botStrafeDir: number;
  botStrafeFlipAtMs: number;
  botNextShotAtMs: number;
  botRushEndAtMs: number;
}

export interface MatchEngineCallbacks {
  broadcast: (msg: ServerToClientMessage) => void;
  sendToPlayer: (playerId: string, msg: ServerToClientMessage) => void;
}

const TICK_RATE_HZ = 20;
const TICK_INTERVAL_MS = 1000 / TICK_RATE_HZ;
const COUNTDOWN_DURATION_SEC = 3;
const ROUND_END_DELAY_SEC = 2.5;
const RESPAWN_DELAY_MS = 2000;
const MIN_HIT_CLAIM_INTERVAL_MS = 25;

export class MatchEngine {
  public readonly roomId: string;
  public readonly code: string;
  public config: MpRoomConfig;
  public state: MpRoomState = 'lobby';
  public hostId: string;
  public players = new Map<string, ServerPlayerState>();
  public roundNumber = 0;
  public teamScores = { red: 0, blue: 0 };
  public timeRemainingSec = 0;
  public countdownSec = 0;
  public winnerLabel: string | null = null;
  public winnerTeam: MpTeam | null = null;

  private tickHandle: ReturnType<typeof setInterval> | null = null;
  private tickCounter = 0;
  private phaseEndAtMs = 0;
  private lastCountdownWhole = -1;
  private callbacks: MatchEngineCallbacks;
  private botProjCounter = 0;

  constructor(
    roomId: string,
    code: string,
    hostId: string,
    config: MpRoomConfig,
    callbacks: MatchEngineCallbacks
  ) {
    this.roomId = roomId;
    this.code = code;
    this.hostId = hostId;
    this.config = config;
    this.callbacks = callbacks;
  }

  public getSnapshot(): MpRoomSnapshot {
    const modeMeta = MP_MODE_META[this.config.mode];
    const now = Date.now();
    const playerList: MpPlayerInfo[] = [];
    for (const p of this.players.values()) {
      playerList.push({
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        isHost: p.id === this.hostId,
        team: p.team,
        alive: p.alive,
        hp: p.hp,
        maxHp: p.maxHp,
        spawnProtected: now < p.spawnProtectedUntilMs,
        kills: p.kills,
        deaths: p.deaths,
        score: p.score,
        wardrobe: p.wardrobe,
      });
    }

    return {
      id: this.roomId,
      code: this.code,
      config: { ...this.config },
      state: this.state,
      hostId: this.hostId,
      players: playerList,
      maxPlayers: modeMeta.maxPlayers,
      roundNumber: this.roundNumber,
      teamScores: { ...this.teamScores },
      timeRemainingSec: Math.max(0, Math.ceil(this.timeRemainingSec)),
      countdownSec: Math.max(0, Math.ceil(this.countdownSec)),
      winnerLabel: this.winnerLabel,
      winnerTeam: this.winnerTeam,
    };
  }

  public startMatch(): string | null {
    const modeMeta = MP_MODE_META[this.config.mode];
    if (this.players.size < 2) {
      return 'Need at least 2 players (or add a bot) to start the match.';
    }

    if (modeMeta.teamBased) {
      let redCount = 0;
      let blueCount = 0;
      for (const p of this.players.values()) {
        if (p.team === 'red') redCount++;
        else if (p.team === 'blue') blueCount++;
      }
      if (redCount === 0 || blueCount === 0) {
        return 'Both RED and BLUE teams need at least 1 player to start.';
      }
    }

    // Reset scores & stats
    this.roundNumber = 0;
    this.teamScores = { red: 0, blue: 0 };
    this.winnerLabel = null;
    this.winnerTeam = null;
    for (const p of this.players.values()) {
      p.kills = 0;
      p.deaths = 0;
      p.score = 0;
      p.alive = true;
      p.hp = MP_MAX_HP;
      p.maxHp = MP_MAX_HP;
      p.spawnProtectedUntilMs = 0;
      p.hasCork = true;
      p.isRushing = false;
      p.respawnAtMs = 0;
    }

    this.state = 'countdown';
    this.countdownSec = COUNTDOWN_DURATION_SEC;
    this.lastCountdownWhole = COUNTDOWN_DURATION_SEC;
    this.phaseEndAtMs = Date.now() + COUNTDOWN_DURATION_SEC * 1000;

    this.callbacks.broadcast({
      type: 'match:countdown',
      seconds: COUNTDOWN_DURATION_SEC,
      room: this.getSnapshot(),
    });

    this.ensureTickLoop();
    return null;
  }

  public returnToLobby(): void {
    this.stopTickLoop();
    this.state = 'lobby';
    this.roundNumber = 0;
    this.teamScores = { red: 0, blue: 0 };
    this.timeRemainingSec = 0;
    this.countdownSec = 0;
    this.winnerLabel = null;
    this.winnerTeam = null;
    for (const p of this.players.values()) {
      p.alive = true;
      p.hp = MP_MAX_HP;
      p.maxHp = MP_MAX_HP;
      p.spawnProtectedUntilMs = 0;
      p.hasCork = true;
      p.isRushing = false;
      p.kills = 0;
      p.deaths = 0;
      p.score = 0;
      p.respawnAtMs = 0;
    }
    this.callbacks.broadcast({ type: 'room:state', room: this.getSnapshot() });
  }

  public dispose(): void {
    this.stopTickLoop();
  }

  public handlePlayerState(
    playerId: string,
    payload: Omit<MpPlayerTransform, 'id' | 'alive'>
  ): void {
    const p = this.players.get(playerId);
    if (!p || !p.alive) return;
    p.x = payload.x;
    p.y = payload.y;
    p.z = payload.z;
    p.yaw = payload.yaw;
    p.pitch = payload.pitch;
    p.vx = payload.vx;
    p.vy = payload.vy;
    p.vz = payload.vz;
    p.isGrounded = payload.isGrounded;
    p.isSliding = payload.isSliding;
    p.isRushing = payload.isRushing;
    p.hasCork = payload.hasCork;
    if (payload.weaponSlot !== undefined) {
      p.weaponSlot = sanitizeWeaponSlot(payload.weaponSlot);
    }
  }

  public handleCombatFire(
    playerId: string,
    projId: string,
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    weaponSlot?: MpWeaponSlot,
    speed?: number
  ): void {
    const p = this.players.get(playerId);
    if (!p || !p.alive || this.state !== 'playing') return;
    const resolvedSlot = sanitizeWeaponSlot(weaponSlot ?? p.weaponSlot);
    p.weaponSlot = resolvedSlot;
    p.hasCork = true;
    p.isRushing = false;
    this.callbacks.broadcast({
      type: 'combat:fire',
      event: {
        projId,
        ownerId: playerId,
        x,
        y,
        z,
        dx,
        dy,
        dz,
        weaponSlot: resolvedSlot,
        ...(typeof speed === 'number' && Number.isFinite(speed) ? { speed } : {}),
      },
    });
  }

  public handleCombatStab(
    playerId: string,
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number
  ): void {
    const p = this.players.get(playerId);
    if (!p || !p.alive || this.state !== 'playing') return;
    this.callbacks.broadcast({
      type: 'combat:stab',
      event: { ownerId: playerId, x, y, z, dx, dy, dz },
    });
  }

  public handleCombatHit(
    attackerId: string,
    victimId: string,
    source: MpKillSource,
    bounceCount: number,
    hitX: number,
    hitY: number,
    hitZ: number,
    weaponSlot?: MpWeaponSlot,
    isHeadshot?: boolean
  ): boolean {
    if (this.state !== 'playing') return false;
    const attacker = this.players.get(attackerId);
    const victim = this.players.get(victimId);
    if (!victim || !victim.alive) return false;

    const now = Date.now();
    if (source !== 'hazard') {
      if (!attacker || !attacker.alive) return false;
      if (attacker.id === victim.id) return false;
      if (now < victim.spawnProtectedUntilMs) return false;

      // Reject friendly fire in team modes
      const modeMeta = MP_MODE_META[this.config.mode];
      if (modeMeta.teamBased && attacker.team !== 'none' && attacker.team === victim.team) {
        return false;
      }

      // Basic rate-limit sanity check
      if (now - attacker.lastHitClaimMs < MIN_HIT_CLAIM_INTERVAL_MS) {
        return false;
      }
      attacker.lastHitClaimMs = now;

      // Basic melee distance sanity check
      if (source === 'toothpick') {
        const dx = attacker.x - victim.x;
        const dy = attacker.y - victim.y;
        const dz = attacker.z - victim.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq > 8.5 * 8.5) {
          return false;
        }
      }
    }

    const resolvedSlot =
      source === 'toothpick'
        ? 'shiv'
        : source === 'hazard'
          ? undefined
          : sanitizeWeaponSlot(weaponSlot ?? attacker?.weaponSlot);

    return this.applyDamage(
      attacker ?? null,
      victim,
      source,
      bounceCount,
      hitX,
      hitY,
      hitZ,
      resolvedSlot,
      Boolean(isHeadshot)
    );
  }

  public spawnLateJoinerIfAllowed(player: ServerPlayerState): void {
    if (this.state !== 'playing') return;
    const modeMeta = MP_MODE_META[this.config.mode];
    if (modeMeta.roundBased) {
      // Join as spectator until next round
      player.alive = false;
      return;
    }

    const avoid: Array<{ x: number; z: number }> = [];
    for (const other of this.players.values()) {
      if (other.id !== player.id && other.alive) {
        avoid.push({ x: other.x, z: other.z });
      }
    }
    const sp = pickSafestSpawn(this.config.mapId, player.team, avoid);
    this.placePlayerAtSpawn(player, sp);
    this.callbacks.sendToPlayer(player.id, {
      type: 'match:spawn',
      spawn: { playerId: player.id, x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw },
    });
  }

  private applyDamage(
    attacker: ServerPlayerState | null,
    victim: ServerPlayerState,
    source: MpKillSource,
    bounceCount: number,
    hitX: number,
    hitY: number,
    hitZ: number,
    weaponSlot: MpWeaponSlot | undefined,
    isHeadshot: boolean
  ): boolean {
    if (!victim.alive) return false;
    const now = Date.now();
    if (source !== 'hazard' && now < victim.spawnProtectedUntilMs) {
      return false;
    }

    const baseDamage = getBaseWeaponDamage(source, weaponSlot);
    const reboundMultiplier = getReboundDamageMultiplier(bounceCount);
    const headshotMultiplier = isHeadshot ? 2.0 : 1.0;
    const damage = Math.round(baseDamage * reboundMultiplier * headshotMultiplier);

    victim.hp = Math.max(0, victim.hp - damage);

    const damageEvent: MpDamageEvent = {
      attackerId: attacker ? attacker.id : null,
      attackerName: attacker ? attacker.name : 'ARENA HAZARD',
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

    this.callbacks.broadcast({
      type: 'combat:damage',
      event: damageEvent,
    });

    if (victim.hp <= 0) {
      this.applyElimination(
        attacker,
        victim,
        source,
        bounceCount,
        hitX,
        hitY,
        hitZ,
        weaponSlot,
        isHeadshot
      );
    }

    return true;
  }

  private applyElimination(
    attacker: ServerPlayerState | null,
    victim: ServerPlayerState,
    source: MpKillSource,
    bounceCount: number,
    hitX: number,
    hitY: number,
    hitZ: number,
    weaponSlot?: MpWeaponSlot,
    isHeadshot = false
  ): void {
    const modeMeta = MP_MODE_META[this.config.mode];
    const now = Date.now();

    victim.alive = false;
    victim.hp = 0;
    victim.deaths += 1;
    victim.isRushing = false;
    victim.hasCork = false;

    if (attacker && attacker.id !== victim.id) {
      attacker.kills += 1;
      let scoreGain = 1;
      if (source === 'ricochet' || bounceCount > 0) scoreGain += 1;
      if (isHeadshot) scoreGain += 1;
      attacker.score += scoreGain;
      attacker.hasCork = true;
      attacker.isRushing = false;

      if (this.config.mode === 'tdm') {
        if (attacker.team === 'red') this.teamScores.red += 1;
        else if (attacker.team === 'blue') this.teamScores.blue += 1;
      }
    }

    if (!modeMeta.roundBased) {
      victim.respawnAtMs = now + RESPAWN_DELAY_MS;
    }

    const tags: string[] = [];
    if (isHeadshot) tags.push('HEADSHOT');
    if (bounceCount > 0) tags.push(`BANK x${bounceCount}`);
    if (source === 'toothpick') tags.push('SHIV');

    const killEvent: MpKillEvent = {
      killerId: attacker ? attacker.id : null,
      killerName: attacker ? attacker.name : 'ARENA HAZARD',
      killerTeam: attacker ? attacker.team : 'none',
      victimId: victim.id,
      victimName: victim.name,
      victimTeam: victim.team,
      source,
      bounceCount,
      hitX,
      hitY,
      hitZ,
      isHeadshot,
      weaponSlot,
      tags,
    };

    this.callbacks.broadcast({
      type: 'combat:kill',
      event: killEvent,
      room: this.getSnapshot(),
    });

    // Check win conditions
    if (modeMeta.roundBased) {
      this.checkRoundCompletion();
    } else if (this.config.mode === 'ffa') {
      if (attacker && attacker.kills >= this.config.scoreLimit) {
        this.finishMatch(null, `${attacker.name} WINS!`);
      }
    } else if (this.config.mode === 'tdm') {
      if (this.teamScores.red >= this.config.scoreLimit) {
        this.finishMatch('red', 'RED FLOCK WINS!');
      } else if (this.teamScores.blue >= this.config.scoreLimit) {
        this.finishMatch('blue', 'BLUE FLOCK WINS!');
      }
    }
  }

  private startNextRound(): void {
    const modeMeta = MP_MODE_META[this.config.mode];
    this.roundNumber += 1;
    this.state = 'playing';
    this.timeRemainingSec = modeMeta.roundBased
      ? this.config.roundTimeSec || modeMeta.defaultRoundTimeSec
      : this.config.matchTimeSec || modeMeta.defaultMatchTimeSec;
    this.phaseEndAtMs = Date.now() + this.timeRemainingSec * 1000;

    const spawns: MpSpawnAssignment[] = [];
    let redIdx = 0;
    let blueIdx = 0;
    let ffaIdx = 0;

    for (const p of this.players.values()) {
      const slot =
        p.team === 'red' ? redIdx++ : p.team === 'blue' ? blueIdx++ : ffaIdx++;
      const sp = pickTeamSpawn(this.config.mapId, p.team, slot);
      this.placePlayerAtSpawn(p, sp);
      spawns.push({
        playerId: p.id,
        x: sp.x,
        y: sp.y,
        z: sp.z,
        yaw: sp.yaw,
      });
    }

    this.callbacks.broadcast({
      type: 'match:round_start',
      roundNumber: this.roundNumber,
      spawns,
      room: this.getSnapshot(),
    });
  }

  private placePlayerAtSpawn(
    p: ServerPlayerState,
    sp: { x: number; y: number; z: number; yaw: number }
  ): void {
    const now = Date.now();
    p.x = sp.x;
    p.y = sp.y;
    p.z = sp.z;
    p.yaw = sp.yaw;
    p.pitch = 0;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.alive = true;
    p.hp = MP_MAX_HP;
    p.maxHp = MP_MAX_HP;
    p.spawnProtectedUntilMs = now + MP_SPAWN_PROTECTION_MS;
    p.hasCork = true;
    p.isRushing = false;
    p.isSliding = false;
    p.isGrounded = true;
    p.respawnAtMs = 0;
    p.botNextShotAtMs = now + 900 + Math.random() * 800;
  }

  private checkRoundCompletion(): void {
    if (this.state !== 'playing') return;
    let redAlive = 0;
    let blueAlive = 0;
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      if (p.team === 'red') redAlive++;
      else if (p.team === 'blue') blueAlive++;
    }

    if (redAlive > 0 && blueAlive > 0) return;

    let roundWinner: MpTeam | null = null;
    let label = 'ROUND DRAW';
    if (redAlive > 0 && blueAlive === 0) {
      roundWinner = 'red';
      this.teamScores.red += 1;
      label = this.getTeamRoundLabel('red');
    } else if (blueAlive > 0 && redAlive === 0) {
      roundWinner = 'blue';
      this.teamScores.blue += 1;
      label = this.getTeamRoundLabel('blue');
    }

    this.concludeRound(roundWinner, label);
  }

  private getTeamRoundLabel(team: MpTeam): string {
    if (this.config.mode === '1v1') {
      for (const p of this.players.values()) {
        if (p.team === team) return `${p.name} TAKES THE ROUND`;
      }
    }
    return team === 'red' ? 'RED FLOCK TAKES THE ROUND' : 'BLUE FLOCK TAKES THE ROUND';
  }

  private concludeRound(winnerTeam: MpTeam | null, winnerLabel: string): void {
    if (this.teamScores.red >= this.config.scoreLimit) {
      const label =
        this.config.mode === '1v1'
          ? `${this.getSingleTeamPlayerName('red')} WINS THE DUEL!`
          : 'RED FLOCK WINS THE MATCH!';
      this.finishMatch('red', label);
      return;
    }
    if (this.teamScores.blue >= this.config.scoreLimit) {
      const label =
        this.config.mode === '1v1'
          ? `${this.getSingleTeamPlayerName('blue')} WINS THE DUEL!`
          : 'BLUE FLOCK WINS THE MATCH!';
      this.finishMatch('blue', label);
      return;
    }

    this.state = 'round_end';
    this.phaseEndAtMs = Date.now() + ROUND_END_DELAY_SEC * 1000;
    this.callbacks.broadcast({
      type: 'match:round_end',
      roundNumber: this.roundNumber,
      winnerTeam,
      winnerLabel,
      room: this.getSnapshot(),
    });
  }

  private getSingleTeamPlayerName(team: MpTeam): string {
    for (const p of this.players.values()) {
      if (p.team === team) return p.name;
    }
    return team.toUpperCase();
  }

  private finishMatch(winnerTeam: MpTeam | null, winnerLabel: string): void {
    this.state = 'match_end';
    this.winnerTeam = winnerTeam;
    this.winnerLabel = winnerLabel;
    this.stopTickLoop();
    this.callbacks.broadcast({
      type: 'match:end',
      winnerTeam,
      winnerLabel,
      room: this.getSnapshot(),
    });
  }

  private ensureTickLoop(): void {
    if (this.tickHandle) return;
    this.tickHandle = setInterval(() => this.tick(), TICK_INTERVAL_MS);
  }

  private stopTickLoop(): void {
    if (this.tickHandle) {
      clearInterval(this.tickHandle);
      this.tickHandle = null;
    }
  }

  private tick(): void {
    const now = Date.now();
    this.tickCounter += 1;

    if (this.state === 'countdown') {
      const rem = (this.phaseEndAtMs - now) / 1000;
      this.countdownSec = Math.max(0, rem);
      const whole = Math.ceil(this.countdownSec);
      if (whole !== this.lastCountdownWhole && whole > 0) {
        this.lastCountdownWhole = whole;
        this.callbacks.broadcast({
          type: 'match:countdown',
          seconds: whole,
          room: this.getSnapshot(),
        });
      }
      if (now >= this.phaseEndAtMs) {
        this.startNextRound();
      }
      return;
    }

    if (this.state === 'round_end') {
      if (now >= this.phaseEndAtMs) {
        this.startNextRound();
      }
      return;
    }

    if (this.state !== 'playing') return;

    const modeMeta = MP_MODE_META[this.config.mode];
    this.timeRemainingSec = Math.max(0, (this.phaseEndAtMs - now) / 1000);

    // Process respawns for respawn-based modes (FFA / TDM)
    if (!modeMeta.roundBased) {
      for (const p of this.players.values()) {
        if (!p.alive && p.respawnAtMs > 0 && now >= p.respawnAtMs) {
          const avoid: Array<{ x: number; z: number }> = [];
          for (const other of this.players.values()) {
            if (other.id !== p.id && other.alive) {
              avoid.push({ x: other.x, z: other.z });
            }
          }
          const sp = pickSafestSpawn(this.config.mapId, p.team, avoid);
          this.placePlayerAtSpawn(p, sp);
          if (!p.isBot) {
            this.callbacks.sendToPlayer(p.id, {
              type: 'match:spawn',
              spawn: { playerId: p.id, x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw },
            });
          }
        }
      }
    }

    // Step optional server bots
    this.stepBots(now, TICK_INTERVAL_MS / 1000);

    // Check timer expiration
    if (now >= this.phaseEndAtMs) {
      if (modeMeta.roundBased) {
        let redAlive = 0;
        let blueAlive = 0;
        for (const p of this.players.values()) {
          if (!p.alive) continue;
          if (p.team === 'red') redAlive++;
          else if (p.team === 'blue') blueAlive++;
        }
        if (redAlive > blueAlive) {
          this.teamScores.red += 1;
          this.concludeRound('red', this.getTeamRoundLabel('red'));
        } else if (blueAlive > redAlive) {
          this.teamScores.blue += 1;
          this.concludeRound('blue', this.getTeamRoundLabel('blue'));
        } else {
          this.concludeRound(null, 'TIME UP — DRAW');
        }
      } else if (this.config.mode === 'tdm') {
        if (this.teamScores.red > this.teamScores.blue) {
          this.finishMatch('red', 'RED FLOCK WINS ON TIME!');
        } else if (this.teamScores.blue > this.teamScores.red) {
          this.finishMatch('blue', 'BLUE FLOCK WINS ON TIME!');
        } else {
          this.finishMatch(null, 'MATCH DRAW!');
        }
      } else {
        // FFA highest kills
        let topPlayer: ServerPlayerState | null = null;
        for (const p of this.players.values()) {
          if (!topPlayer || p.kills > topPlayer.kills || (p.kills === topPlayer.kills && p.score > topPlayer.score)) {
            topPlayer = p;
          }
        }
        this.finishMatch(null, topPlayer ? `${topPlayer.name} WINS!` : 'MATCH COMPLETE');
      }
      return;
    }

    // Broadcast 20 Hz transform snapshot
    const transforms: MpPlayerTransform[] = [];
    for (const p of this.players.values()) {
      transforms.push({
        id: p.id,
        x: p.x,
        y: p.y,
        z: p.z,
        yaw: p.yaw,
        pitch: p.pitch,
        vx: p.vx,
        vy: p.vy,
        vz: p.vz,
        isGrounded: p.isGrounded,
        isSliding: p.isSliding,
        isRushing: p.isRushing,
        hasCork: p.hasCork,
        alive: p.alive,
        hp: p.hp,
        maxHp: p.maxHp,
        weaponSlot: p.weaponSlot,
        spawnProtected: now < p.spawnProtectedUntilMs,
      });
    }

    this.callbacks.broadcast({
      type: 'match:snapshot',
      tick: this.tickCounter,
      timeRemainingSec: Math.ceil(this.timeRemainingSec),
      teamScores: { ...this.teamScores },
      transforms,
    });
  }

  private stepBots(now: number, dt: number): void {
    const modeMeta = MP_MODE_META[this.config.mode];
    const bounds = SERVER_MAP_SPAWNS[this.config.mapId].botBounds;

    for (const bot of this.players.values()) {
      if (!bot.isBot || !bot.alive) continue;

      bot.isRushing = false;
      bot.hasCork = true;

      // Find nearest alive enemy
      let target: ServerPlayerState | null = null;
      let bestDistSq = Infinity;
      for (const other of this.players.values()) {
        if (other.id === bot.id || !other.alive) continue;
        if (modeMeta.teamBased && other.team === bot.team) continue;
        const dx = other.x - bot.x;
        const dz = other.z - bot.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          target = other;
        }
      }

      if (!target) continue;

      const dx = target.x - bot.x;
      const dz = target.z - bot.z;
      const dist = Math.max(0.01, Math.sqrt(dx * dx + dz * dz));
      const nx = dx / dist;
      const nz = dz / dist;

      // Face target
      bot.yaw = Math.atan2(-nx, -nz);
      bot.pitch = 0;

      if (now >= bot.botStrafeFlipAtMs) {
        bot.botStrafeDir = Math.random() < 0.5 ? -1 : 1;
        bot.botStrafeFlipAtMs = now + 900 + Math.random() * 1400;
      }

      const moveSpeed = 5.4;
      const forwardBias = dist > 14 ? 0.65 : dist < 6 ? -0.35 : 0.15;
      const strafeX = -nz * bot.botStrafeDir;
      const strafeZ = nx * bot.botStrafeDir;

      const vx = (nx * forwardBias + strafeX * 0.65) * moveSpeed;
      const vz = (nz * forwardBias + strafeZ * 0.65) * moveSpeed;

      bot.vx = vx;
      bot.vz = vz;
      bot.x = Math.max(-bounds, Math.min(bounds, bot.x + vx * dt));
      bot.z = Math.max(-bounds, Math.min(bounds, bot.z + vz * dt));
      bot.y = 0.1;

      // Bot attack decision (repeatable shots without 1-chamber lock)
      if (now >= bot.botNextShotAtMs) {
        if (dist <= 2.7) {
          bot.botNextShotAtMs = now + 950;
          this.callbacks.broadcast({
            type: 'combat:stab',
            event: {
              ownerId: bot.id,
              x: bot.x,
              y: bot.y + 1.0,
              z: bot.z,
              dx: nx,
              dy: 0,
              dz: nz,
            },
          });
          if (now >= target.spawnProtectedUntilMs && Math.random() < 0.65) {
            this.applyDamage(
              bot,
              target,
              'toothpick',
              0,
              target.x,
              target.y + 0.9,
              target.z,
              'shiv',
              false
            );
          }
        } else if (dist <= 26) {
          bot.botNextShotAtMs = now + 1100 + Math.random() * 900;

          const spread = 0.08;
          const sdx = nx + (Math.random() - 0.5) * spread;
          const sdz = nz + (Math.random() - 0.5) * spread;
          const len = Math.hypot(sdx, sdz) || 1;
          const projId = `bot_cork_${++this.botProjCounter}`;
          const botWeapon = sanitizeWeaponSlot(bot.weaponSlot);

          this.callbacks.broadcast({
            type: 'combat:fire',
            event: {
              projId,
              ownerId: bot.id,
              x: bot.x,
              y: bot.y + 1.15,
              z: bot.z,
              dx: sdx / len,
              dy: 0,
              dz: sdz / len,
              weaponSlot: botWeapon,
            },
          });

          // Fair probabilistic hit check for bot shots at close/medium range
          const hitChance = dist < 10 ? 0.38 : dist < 18 ? 0.22 : 0.12;
          if (now >= target.spawnProtectedUntilMs && Math.random() < hitChance) {
            this.applyDamage(
              bot,
              target,
              'direct',
              0,
              target.x,
              target.y + 0.9,
              target.z,
              botWeapon,
              false
            );
          }
        }
      }
    }
  }
}

function sanitizeWeaponSlot(slot?: MpWeaponSlot): MpWeaponSlot {
  switch (slot) {
    case 'popgun':
    case 'scatter':
    case 'seltzer':
    case 'glacier':
    case 'prism':
    case 'shiv':
      return slot;
    case 'archangel':
    default:
      return 'popgun';
  }
}

function getBaseWeaponDamage(source: MpKillSource, weaponSlot?: MpWeaponSlot): number {
  if (source === 'hazard') return 100;
  if (source === 'toothpick' || weaponSlot === 'shiv') return 55;
  switch (weaponSlot) {
    case 'scatter':
      return 22;
    case 'seltzer':
      return 26;
    case 'glacier':
      return 42;
    case 'prism':
      return 40;
    case 'popgun':
    default:
      return 38;
  }
}
