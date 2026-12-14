import {
  MP_MODE_META,
  getMapMeta,
  getMapsForMode,
  type MpGameMode,
  type MpMapId,
  type MpPublicRoomSummary,
  type MpRoomConfig,
  type MpRoomSnapshot,
  type MpRoomVisibility,
} from '../../shared/MultiplayerTypes.js';
import type { MpConnectionStatus } from '../multiplayer/MultiplayerClient.js';

export interface MultiplayerUICallbacks {
  onCloseBrowser: () => void;
  onNicknameChange: (name: string) => void;
  onRefreshRooms: () => void;
  onJoinByCode: (code: string) => void;
  onJoinById: (roomId: string) => void;
  onCreateRoom: (config: Partial<MpRoomConfig> & { name: string }) => void;
  onLeaveRoom: () => void;
  onUpdateConfig: (patch: Partial<MpRoomConfig>) => void;
  onSwitchTeam: () => void;
  onAddBot: () => void;
  onRemoveBot: () => void;
  onKickPlayer: (playerId: string) => void;
  onStartMatch: () => void;
  onRematch: () => void;
  onReturnLobby: () => void;
}

export class MultiplayerUI {
  private callbacks: MultiplayerUICallbacks;

  // Browser DOM
  private browserOverlay = document.getElementById('mp-browser-overlay');
  private connPill = document.getElementById('mp-conn-pill');
  private nicknameInput = document.getElementById('mp-nickname-input') as HTMLInputElement | null;
  private joinCodeInput = document.getElementById('mp-join-code-input') as HTMLInputElement | null;
  private browserError = document.getElementById('mp-browser-error');
  private roomListEl = document.getElementById('mp-room-list');
  private createForm = document.getElementById('mp-create-form') as HTMLFormElement | null;
  private createNameInput = document.getElementById('mp-create-name') as HTMLInputElement | null;
  private createVisGroup = document.getElementById('mp-create-vis-group');
  private createModeGrid = document.getElementById('mp-create-mode-grid');
  private createMapSelect = document.getElementById('mp-create-map') as HTMLSelectElement | null;
  private createMapDesc = document.getElementById('mp-create-map-desc');
  private createLimitSelect = document.getElementById('mp-create-limit') as HTMLSelectElement | null;

  // Lobby DOM
  private lobbyOverlay = document.getElementById('mp-lobby-overlay');
  private lobbyKicker = document.getElementById('mp-lobby-kicker');
  private lobbyName = document.getElementById('mp-lobby-name');
  private lobbyCode = document.getElementById('mp-lobby-code');
  private lobbyError = document.getElementById('mp-lobby-error');
  private lobbyPlayersTitle = document.getElementById('mp-lobby-players-title');
  private lobbyRoster = document.getElementById('mp-lobby-roster');
  private switchTeamBtn = document.getElementById('mp-btn-switch-team') as HTMLButtonElement | null;
  private hostBadge = document.getElementById('mp-host-badge');
  private lobbyModeSelect = document.getElementById('mp-lobby-mode') as HTMLSelectElement | null;
  private lobbyMapSelect = document.getElementById('mp-lobby-map') as HTMLSelectElement | null;
  private lobbyVisSelect = document.getElementById('mp-lobby-vis') as HTMLSelectElement | null;
  private lobbyLimitSelect = document.getElementById('mp-lobby-limit') as HTMLSelectElement | null;
  private lobbyBotRow = document.getElementById('mp-lobby-bot-row');
  private startMatchBtn = document.getElementById('mp-btn-start-match') as HTMLButtonElement | null;
  private waitingHostNote = document.getElementById('mp-waiting-host-note');

  // In-Match HUD & Scoreboard DOM
  private matchHud = document.getElementById('mp-match-hud');
  private hudMode = document.getElementById('mp-hud-mode');
  private hudScore = document.getElementById('mp-hud-score');
  private hudTimer = document.getElementById('mp-hud-timer');
  private banner = document.getElementById('mp-banner');
  private bannerKicker = document.getElementById('mp-banner-kicker');
  private bannerTitle = document.getElementById('mp-banner-title');
  private bannerSub = document.getElementById('mp-banner-sub');
  private scoreboard = document.getElementById('mp-scoreboard');
  private sbKicker = document.getElementById('mp-sb-kicker');
  private sbTitle = document.getElementById('mp-sb-title');
  private sbMeta = document.getElementById('mp-sb-meta');
  private sbWinner = document.getElementById('mp-sb-winner');
  private sbTable = document.getElementById('mp-sb-table');
  private sbActions = document.getElementById('mp-sb-actions');
  private rematchBtn = document.getElementById('mp-btn-rematch') as HTMLButtonElement | null;
  private returnLobbyBtn = document.getElementById('mp-btn-return-lobby') as HTMLButtonElement | null;

  private selectedCreateMode: MpGameMode = 'ffa';
  private selectedCreateVis: MpRoomVisibility = 'public';
  private currentRoom: MpRoomSnapshot | null = null;
  private localPlayerId: string | null = null;
  private bannerHideTimer: number | null = null;
  private isMatchEndShown = false;

  constructor(callbacks: MultiplayerUICallbacks, initialNickname: string) {
    this.callbacks = callbacks;
    if (this.nicknameInput) {
      this.nicknameInput.value = initialNickname;
    }
    this.populateCreateOptions('ffa');
    this.bindEvents();
  }

  public showBrowser(): void {
    if (this.browserOverlay) this.browserOverlay.hidden = false;
    if (this.lobbyOverlay) this.lobbyOverlay.hidden = true;
    this.hideMatchOverlays();
    this.clearErrors();
  }

  public showLobby(room: MpRoomSnapshot, localPlayerId: string | null): void {
    this.currentRoom = room;
    this.localPlayerId = localPlayerId;
    if (this.browserOverlay) this.browserOverlay.hidden = true;
    if (this.lobbyOverlay) this.lobbyOverlay.hidden = false;
    this.hideMatchOverlays();
    this.renderLobby(room);
  }

  public hideAll(): void {
    if (this.browserOverlay) this.browserOverlay.hidden = true;
    if (this.lobbyOverlay) this.lobbyOverlay.hidden = true;
    this.hideMatchOverlays();
  }

  public hideMatchOverlays(): void {
    if (this.matchHud) this.matchHud.hidden = true;
    if (this.banner) this.banner.hidden = true;
    if (this.scoreboard) this.scoreboard.hidden = true;
    this.isMatchEndShown = false;
  }

  public setConnectionStatus(status: MpConnectionStatus, detail?: string): void {
    if (this.connPill) {
      this.connPill.dataset.status = status;
      this.connPill.textContent =
        status === 'connected'
          ? 'ONLINE'
          : status === 'connecting'
            ? 'CONNECTING...'
            : status === 'error'
              ? 'SERVER OFFLINE'
              : 'OFFLINE';
    }
    if (detail && (status === 'error' || status === 'disconnected' || status === 'connecting')) {
      this.showError(detail);
    } else if (status === 'connected') {
      this.clearErrors();
    }
  }

  public showError(message: string): void {
    if (this.browserError && !this.browserOverlay?.hidden) {
      this.browserError.textContent = message;
      this.browserError.hidden = false;
    }
    if (this.lobbyError && !this.lobbyOverlay?.hidden) {
      this.lobbyError.textContent = message;
      this.lobbyError.hidden = false;
    }
  }

  public clearErrors(): void {
    if (this.browserError) this.browserError.hidden = true;
    if (this.lobbyError) this.lobbyError.hidden = true;
  }

  public renderPublicRooms(rooms: MpPublicRoomSummary[]): void {
    if (!this.roomListEl) return;
    if (rooms.length === 0) {
      this.roomListEl.innerHTML =
        '<div class="mp-empty-state">No public rooms yet. Create one on the right or join via a 6-character code!</div>';
      return;
    }

    this.roomListEl.innerHTML = '';
    for (const r of rooms) {
      const mapMeta = getMapMeta(r.mapId);
      const row = document.createElement('div');
      row.className = 'mp-room-row';
      row.innerHTML = `
        <div class="mp-room-row-main">
          <div class="mp-room-row-title">${escapeHtml(r.name)}</div>
          <div class="mp-room-row-meta">
            <span class="mp-badge">${r.mode.toUpperCase()}</span>
            <span>${escapeHtml(mapMeta.name)}</span>
            <span>${r.playerCount}/${r.maxPlayers}</span>
            <span>${r.state === 'lobby' ? 'LOBBY' : 'IN MATCH'}</span>
          </div>
        </div>
        <button class="poster-btn primary mp-compact-btn" type="button" ${r.playerCount >= r.maxPlayers ? 'disabled' : ''}>
          ${r.playerCount >= r.maxPlayers ? 'FULL' : 'JOIN'}
        </button>
      `;
      const btn = row.querySelector('button');
      btn?.addEventListener('click', () => this.callbacks.onJoinById(r.id));
      this.roomListEl.appendChild(row);
    }
  }

  public renderLobby(room: MpRoomSnapshot): void {
    this.currentRoom = room;
    const isHost = room.hostId === this.localPlayerId;
    const modeMeta = MP_MODE_META[room.config.mode];

    if (this.lobbyKicker) {
      this.lobbyKicker.textContent = `${room.config.visibility.toUpperCase()} ROOM // ${modeMeta.label}`;
    }
    if (this.lobbyName) this.lobbyName.textContent = room.config.name;
    if (this.lobbyCode) this.lobbyCode.textContent = room.code;
    if (this.lobbyPlayersTitle) {
      this.lobbyPlayersTitle.textContent = `PLAYERS (${room.players.length}/${room.maxPlayers})`;
    }
    if (this.hostBadge) this.hostBadge.hidden = !isHost;
    if (this.switchTeamBtn) this.switchTeamBtn.hidden = !modeMeta.teamBased;
    if (this.lobbyBotRow) this.lobbyBotRow.hidden = !isHost;
    if (this.startMatchBtn) this.startMatchBtn.hidden = !isHost;
    if (this.waitingHostNote) this.waitingHostNote.hidden = isHost;

    // Sync host controls
    if (this.lobbyModeSelect) {
      this.lobbyModeSelect.value = room.config.mode;
      this.lobbyModeSelect.disabled = !isHost;
    }
    if (this.lobbyMapSelect) {
      this.populateMapSelect(this.lobbyMapSelect, room.config.mode, room.config.mapId);
      this.lobbyMapSelect.disabled = !isHost;
    }
    if (this.lobbyVisSelect) {
      this.lobbyVisSelect.value = room.config.visibility;
      this.lobbyVisSelect.disabled = !isHost;
    }
    if (this.lobbyLimitSelect) {
      this.populateLimitSelect(this.lobbyLimitSelect, room.config.mode, room.config.scoreLimit);
      this.lobbyLimitSelect.disabled = !isHost;
    }

    // Render roster
    if (!this.lobbyRoster) return;
    this.lobbyRoster.innerHTML = '';

    if (modeMeta.teamBased) {
      const cols = document.createElement('div');
      cols.className = 'mp-team-columns';
      const redCol = document.createElement('div');
      redCol.className = 'mp-team-col red';
      redCol.innerHTML = '<div class="mp-team-col-title">RED FLOCK</div>';
      const blueCol = document.createElement('div');
      blueCol.className = 'mp-team-col blue';
      blueCol.innerHTML = '<div class="mp-team-col-title">BLUE FLOCK</div>';

      for (const p of room.players) {
        const chip = this.createPlayerChip(p, isHost);
        if (p.team === 'blue') blueCol.appendChild(chip);
        else redCol.appendChild(chip);
      }
      cols.append(redCol, blueCol);
      this.lobbyRoster.appendChild(cols);
    } else {
      for (const p of room.players) {
        this.lobbyRoster.appendChild(this.createPlayerChip(p, isHost));
      }
    }
  }

  public updateMatchHud(room: MpRoomSnapshot, localPlayerId: string | null): void {
    this.currentRoom = room;
    this.localPlayerId = localPlayerId;
    if (this.matchHud) this.matchHud.hidden = false;
    const modeMeta = MP_MODE_META[room.config.mode];

    if (this.hudMode) {
      this.hudMode.textContent = modeMeta.roundBased
        ? `${modeMeta.shortLabel} • R${Math.max(1, room.roundNumber)}`
        : modeMeta.shortLabel;
    }

    if (this.hudScore) {
      if (modeMeta.teamBased) {
        this.hudScore.textContent = `RED ${room.teamScores.red} — ${room.teamScores.blue} BLUE (TO ${room.config.scoreLimit})`;
      } else {
        const sorted = [...room.players].sort((a, b) => b.kills - a.kills);
        const me = room.players.find((p) => p.id === localPlayerId);
        const rank = Math.max(1, sorted.findIndex((p) => p.id === localPlayerId) + 1);
        this.hudScore.textContent = `#${rank} • ${me?.kills ?? 0}/${room.config.scoreLimit} KILLS`;
      }
    }

    if (this.hudTimer) {
      this.hudTimer.textContent = formatClock(room.timeRemainingSec);
    }

    if (this.scoreboard && !this.scoreboard.hidden) {
      this.renderScoreboardTable(room);
    }
  }

  public showBanner(kicker: string, title: string, sub: string, autoHideMs?: number): void {
    if (this.bannerHideTimer !== null) {
      window.clearTimeout(this.bannerHideTimer);
      this.bannerHideTimer = null;
    }
    if (this.bannerKicker) this.bannerKicker.textContent = kicker;
    if (this.bannerTitle) this.bannerTitle.textContent = title;
    if (this.bannerSub) this.bannerSub.textContent = sub;
    if (this.banner) this.banner.hidden = false;

    if (autoHideMs && autoHideMs > 0) {
      this.bannerHideTimer = window.setTimeout(() => {
        if (this.banner) this.banner.hidden = true;
        this.bannerHideTimer = null;
      }, autoHideMs);
    }
  }

  public hideBanner(): void {
    if (this.bannerHideTimer !== null) {
      window.clearTimeout(this.bannerHideTimer);
      this.bannerHideTimer = null;
    }
    if (this.banner) this.banner.hidden = true;
  }

  public setScoreboardVisible(visible: boolean, room: MpRoomSnapshot | null): void {
    if (this.isMatchEndShown) return;
    if (!this.scoreboard) return;
    if (visible && room) {
      this.renderScoreboardTable(room);
      if (this.sbWinner) this.sbWinner.hidden = true;
      if (this.sbActions) this.sbActions.hidden = true;
      if (this.sbTitle) this.sbTitle.textContent = room.config.name;
      this.scoreboard.hidden = false;
    } else {
      this.scoreboard.hidden = true;
    }
  }

  public showMatchEnd(room: MpRoomSnapshot, winnerLabel: string, localPlayerId: string | null): void {
    this.currentRoom = room;
    this.localPlayerId = localPlayerId;
    this.isMatchEndShown = true;
    this.hideBanner();
    this.renderScoreboardTable(room);
    if (this.sbTitle) this.sbTitle.textContent = 'MATCH COMPLETE';
    if (this.sbWinner) {
      this.sbWinner.textContent = winnerLabel;
      this.sbWinner.hidden = false;
    }
    const isHost = room.hostId === localPlayerId;
    if (this.sbActions) this.sbActions.hidden = false;
    if (this.rematchBtn) this.rematchBtn.hidden = !isHost;
    if (this.returnLobbyBtn) this.returnLobbyBtn.hidden = !isHost;
    if (this.scoreboard) this.scoreboard.hidden = false;
  }

  // ---------- Internal Helpers ----------

  private renderScoreboardTable(room: MpRoomSnapshot): void {
    if (!this.sbTable) return;
    const mapMeta = getMapMeta(room.config.mapId);
    if (this.sbKicker) {
      this.sbKicker.textContent = `${MP_MODE_META[room.config.mode].label} // ${mapMeta.name.toUpperCase()}`;
    }
    if (this.sbMeta) {
      this.sbMeta.textContent = `ROOM CODE: ${room.code}`;
    }

    const sorted = [...room.players].sort((a, b) => {
      if (b.kills !== a.kills) return b.kills - a.kills;
      return a.deaths - b.deaths;
    });

    this.sbTable.innerHTML = `
      <div class="mp-sb-row header">
        <span>PIGEON</span>
        <span>TEAM</span>
        <span>KILLS</span>
        <span>DEATHS</span>
        <span>STATUS</span>
      </div>
    `;

    for (const p of sorted) {
      const row = document.createElement('div');
      row.className = `mp-sb-row ${p.team === 'red' ? 'team-red' : p.team === 'blue' ? 'team-blue' : ''}`;
      const selfTag = p.id === this.localPlayerId ? ' (YOU)' : '';
      const botTag = p.isBot ? '[BOT] ' : '';
      row.innerHTML = `
        <span>${escapeHtml(botTag + p.name + selfTag)}</span>
        <span>${p.team === 'none' ? 'FFA' : p.team.toUpperCase()}</span>
        <strong>${p.kills}</strong>
        <span>${p.deaths}</span>
        <span>${p.alive ? 'ALIVE' : 'OUT'}</span>
      `;
      this.sbTable.appendChild(row);
    }
  }

  private createPlayerChip(
    p: MpRoomSnapshot['players'][number],
    viewerIsHost: boolean
  ): HTMLElement {
    const el = document.createElement('div');
    el.className = `mp-player-chip ${p.id === this.localPlayerId ? 'is-self' : ''}`;
    const tags: string[] = [];
    if (p.isHost) tags.push('HOST');
    if (p.isBot) tags.push('BOT');
    if (p.id === this.localPlayerId) tags.push('YOU');

    const left = document.createElement('div');
    left.innerHTML = `<strong>${escapeHtml(p.name)}</strong>${
      tags.length > 0 ? `<span class="mp-player-tag">${tags.join(' • ')}</span>` : ''
    }`;
    el.appendChild(left);

    if (viewerIsHost && p.id !== this.localPlayerId) {
      const kick = document.createElement('button');
      kick.className = 'mp-kick-btn';
      kick.type = 'button';
      kick.textContent = p.isBot ? 'REMOVE' : 'KICK';
      kick.addEventListener('click', () => this.callbacks.onKickPlayer(p.id));
      el.appendChild(kick);
    }
    return el;
  }

  private populateCreateOptions(mode: MpGameMode): void {
    this.selectedCreateMode = mode;
    const modeMeta = MP_MODE_META[mode];
    if (this.createMapSelect) {
      this.populateMapSelect(this.createMapSelect, mode, modeMeta.defaultMapId);
      this.updateCreateMapDesc(this.createMapSelect.value as MpMapId);
    }
    if (this.createLimitSelect) {
      this.populateLimitSelect(this.createLimitSelect, mode, modeMeta.defaultScoreLimit);
    }
  }

  private populateMapSelect(
    select: HTMLSelectElement,
    mode: MpGameMode,
    selectedMap: MpMapId
  ): void {
    const maps = getMapsForMode(mode);
    select.innerHTML = '';
    for (const m of maps) {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = `[${m.sizeTag}] ${m.name}`;
      if (m.id === selectedMap) opt.selected = true;
      select.appendChild(opt);
    }
  }

  private populateLimitSelect(
    select: HTMLSelectElement,
    mode: MpGameMode,
    selectedLimit: number
  ): void {
    const meta = MP_MODE_META[mode];
    const unit = meta.roundBased ? 'Rounds' : 'Kills';
    select.innerHTML = '';
    for (const val of meta.scoreLimitOptions) {
      const opt = document.createElement('option');
      opt.value = String(val);
      opt.textContent = `First to ${val} ${unit}`;
      if (val === selectedLimit) opt.selected = true;
      select.appendChild(opt);
    }
  }

  private updateCreateMapDesc(mapId: MpMapId): void {
    if (!this.createMapDesc) return;
    const meta = getMapMeta(mapId);
    this.createMapDesc.textContent = meta.subtitle;
  }

  private bindEvents(): void {
    document.getElementById('mp-btn-close-browser')?.addEventListener('click', () => {
      this.callbacks.onCloseBrowser();
    });

    document.getElementById('mp-btn-refresh-rooms')?.addEventListener('click', () => {
      this.callbacks.onRefreshRooms();
    });

    this.nicknameInput?.addEventListener('change', () => {
      const val = this.nicknameInput?.value.trim() || 'Pigeon';
      this.callbacks.onNicknameChange(val);
    });

    document.getElementById('mp-btn-join-code')?.addEventListener('click', () => {
      const code = this.joinCodeInput?.value.trim().toUpperCase() || '';
      if (code.length < 4) {
        this.showError('Enter a valid 6-character room code.');
        return;
      }
      this.clearErrors();
      this.callbacks.onJoinByCode(code);
    });

    this.createVisGroup?.querySelectorAll<HTMLButtonElement>('[data-vis]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const vis = btn.dataset.vis === 'private' ? 'private' : 'public';
        this.selectedCreateVis = vis;
        this.createVisGroup?.querySelectorAll('.mp-seg').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
      });
    });

    this.createModeGrid?.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = (btn.dataset.mode ?? 'ffa') as MpGameMode;
        this.createModeGrid?.querySelectorAll('.mp-mode-chip').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        this.populateCreateOptions(mode);
      });
    });

    this.createMapSelect?.addEventListener('change', () => {
      if (this.createMapSelect) {
        this.updateCreateMapDesc(this.createMapSelect.value as MpMapId);
      }
    });

    this.createForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.clearErrors();
      const name = this.createNameInput?.value.trim() || 'Piazza Showdown';
      const mapId = (this.createMapSelect?.value ?? MP_MODE_META[this.selectedCreateMode].defaultMapId) as MpMapId;
      const scoreLimit = Number(this.createLimitSelect?.value ?? MP_MODE_META[this.selectedCreateMode].defaultScoreLimit);
      this.callbacks.onCreateRoom({
        name,
        visibility: this.selectedCreateVis,
        mode: this.selectedCreateMode,
        mapId,
        scoreLimit,
      });
    });

    document.getElementById('mp-btn-copy-code')?.addEventListener('click', () => {
      const code = this.currentRoom?.code;
      if (!code) return;
      navigator.clipboard?.writeText(code).catch(() => {});
      if (this.lobbyCode) {
        const prev = this.lobbyCode.textContent;
        this.lobbyCode.textContent = 'COPIED!';
        window.setTimeout(() => {
          if (this.lobbyCode && this.currentRoom?.code === code) {
            this.lobbyCode.textContent = prev;
          }
        }, 900);
      }
    });

    document.getElementById('mp-btn-leave-lobby')?.addEventListener('click', () => {
      this.callbacks.onLeaveRoom();
    });

    this.switchTeamBtn?.addEventListener('click', () => {
      this.callbacks.onSwitchTeam();
    });

    this.lobbyModeSelect?.addEventListener('change', () => {
      if (!this.lobbyModeSelect) return;
      this.callbacks.onUpdateConfig({ mode: this.lobbyModeSelect.value as MpGameMode });
    });

    this.lobbyMapSelect?.addEventListener('change', () => {
      if (!this.lobbyMapSelect) return;
      this.callbacks.onUpdateConfig({ mapId: this.lobbyMapSelect.value as MpMapId });
    });

    this.lobbyVisSelect?.addEventListener('change', () => {
      if (!this.lobbyVisSelect) return;
      this.callbacks.onUpdateConfig({
        visibility: this.lobbyVisSelect.value as MpRoomVisibility,
      });
    });

    this.lobbyLimitSelect?.addEventListener('change', () => {
      if (!this.lobbyLimitSelect) return;
      this.callbacks.onUpdateConfig({ scoreLimit: Number(this.lobbyLimitSelect.value) });
    });

    document.getElementById('mp-btn-add-bot')?.addEventListener('click', () => {
      this.callbacks.onAddBot();
    });

    document.getElementById('mp-btn-remove-bot')?.addEventListener('click', () => {
      this.callbacks.onRemoveBot();
    });

    this.startMatchBtn?.addEventListener('click', () => {
      this.clearErrors();
      this.callbacks.onStartMatch();
    });

    this.rematchBtn?.addEventListener('click', () => {
      this.callbacks.onRematch();
    });

    this.returnLobbyBtn?.addEventListener('click', () => {
      this.callbacks.onReturnLobby();
    });

    document.getElementById('mp-btn-end-leave')?.addEventListener('click', () => {
      this.callbacks.onLeaveRoom();
    });
  }
}

function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
