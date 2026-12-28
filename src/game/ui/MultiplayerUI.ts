import {
  MP_MAX_HP,
  MP_MODE_META,
  getMapMeta,
  getMapsForMode,
  type HeadwearId,
  type MpGameMode,
  type MpKillEvent,
  type MpMapId,
  type MpPublicRoomSummary,
  type MpRoomConfig,
  type MpRoomSnapshot,
  type MpRoomVisibility,
  type MpWardrobeSync,
  type PlumageId,
} from '../../shared/MultiplayerTypes.js';
import type { PopgunVariantId, ShivVariantId } from '../types/CombatTypes.js';
import type { MpConnectionStatus } from '../multiplayer/MultiplayerClient.js';
import { isBrokenHaloUnlocked } from '../combat/BossDropAbilities.js';

export interface MultiplayerUICallbacks {
  onQuickPlay?: () => void;
  onOpenRooms?: () => void;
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
  onCustomizationChange?: (wardrobe: MpWardrobeSync) => void;
}

const STORAGE_PLUMAGE = 'dove_mp_plumage';
const STORAGE_HEADWEAR = 'dove_mp_headwear';
const STORAGE_POPGUN = 'dove_mp_popgun';
const STORAGE_SHIV = 'dove_mp_shiv';
const STORAGE_ARCHANGEL_DEFEATED = 'dove_archangel_defeated';

const PLUMAGE_OPTIONS: ReadonlyArray<{
  id: PlumageId;
  label: string;
  primary: string;
  accent: string;
}> = [
  { id: 'street_grey', label: 'Street Grey', primary: '#7c8590', accent: '#3f7d6b' },
  { id: 'ivory_dove', label: 'Ivory Dove', primary: '#f4eee4', accent: '#e6c87a' },
  { id: 'paris_indigo', label: 'Paris Indigo', primary: '#1e2a4a', accent: '#2563eb' },
  { id: 'nicobar_prism', label: 'Nicobar Prism', primary: '#125e57', accent: '#c026d3' },
  { id: 'obsidian_crow', label: 'Obsidian Crow', primary: '#18181b', accent: '#991b1b' },
];

const HEADWEAR_OPTIONS: ReadonlyArray<{
  id: HeadwearId;
  label: string;
  requiresArchangel?: boolean;
}> = [
  { id: 'none', label: 'None' },
  { id: 'beret', label: 'Parisian Beret' },
  { id: 'crown', label: 'Street Crown' },
  { id: 'broken_halo', label: 'Broken Halo', requiresArchangel: true },
];

const POPGUN_OPTIONS: ReadonlyArray<{
  id: PopgunVariantId;
  label: string;
  primary: string;
  accent: string;
}> = [
  { id: 'classic_bottle', label: 'Classic Fizz', primary: '#8b2635', accent: '#e0b86b' },
  { id: 'crushed_soda_can', label: 'Cola Can', primary: '#d62828', accent: '#cfd8dc' },
  { id: 'taped_street_bottle', label: 'Street Glass', primary: '#2e7d4f', accent: '#9aa5b1' },
  { id: 'champagne_cannon', label: 'Champagne', primary: '#d4a024', accent: '#fff3c4' },
];

const SHIV_OPTIONS: ReadonlyArray<{
  id: ShivVariantId;
  label: string;
  primary: string;
  accent: string;
}> = [
  { id: 'classic_toothpick', label: 'Olive Pick', primary: '#f5cd79', accent: '#7a9e3e' },
  { id: 'rusty_tin_shiv', label: 'Tin-Can Shiv', primary: '#7b848c', accent: '#a6532e' },
  { id: 'pretzel_stick', label: 'Pretzel Spike', primary: '#a6632b', accent: '#f2efe9' },
  { id: 'bent_fork', label: 'Espresso Fork', primary: '#b8c2cc', accent: '#5c6773' },
];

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

  // Pigeon Customization state
  private selectedPlumage: PlumageId = 'street_grey';
  private selectedHeadwear: HeadwearId = 'none';
  private selectedPopgun: PopgunVariantId = 'classic_bottle';
  private selectedShiv: ShivVariantId = 'classic_toothpick';
  private archangelUnlocked = false;
  private customPanelEl: HTMLElement | null = null;
  private damageToastEl: HTMLElement | null = null;
  private damageToastTimer: number | null = null;
  private hudHpEl: HTMLElement | null = null;

  constructor(callbacks: MultiplayerUICallbacks, initialNickname: string) {
    this.callbacks = callbacks;
    if (this.nicknameInput) {
      this.nicknameInput.value = initialNickname;
    }
    this.loadStoredCustomization();
    this.injectCustomStyles();
    this.mountQuickPlayControls();
    this.mountCustomizationPanel();
    this.normalizeArenaCopy();
    this.populateCreateOptions('ffa');
    this.bindEvents();
  }

  public getWardrobe(): MpWardrobeSync {
    return {
      popgun: this.selectedPopgun,
      shiv: this.selectedShiv,
      wingBling: 'none',
      plumage: this.selectedPlumage,
      headwear: this.selectedHeadwear,
    };
  }

  public setArchangelUnlocked(unlocked: boolean): void {
    this.archangelUnlocked = unlocked;
    if (!unlocked && this.selectedHeadwear === 'broken_halo') {
      this.selectedHeadwear = 'none';
      safeStorageSet(STORAGE_HEADWEAR, this.selectedHeadwear);
      this.emitCustomizationChange();
    }
    this.renderCustomizationSelections();
  }

  public showDamageToast(damage: number, isHeadshot: boolean, bounceCount: number): void {
    const toast = this.ensureDamageToast();
    const tags: string[] = [];
    if (isHeadshot) tags.push('HEADSHOT');
    if (bounceCount > 0) tags.push(`BANK x${bounceCount}`);
    const tagStr = tags.length > 0 ? `<span class="mp-dmg-tags">${tags.join(' • ')}</span>` : '';
    toast.innerHTML = `<strong>-${Math.max(1, Math.round(damage))} HP</strong>${tagStr}`;
    toast.classList.toggle('is-headshot', isHeadshot);
    toast.classList.toggle('is-bank', bounceCount > 0);
    toast.hidden = false;
    toast.classList.remove('is-pop');
    // Force reflow so rapid consecutive hits replay pop animation
    void toast.offsetWidth;
    toast.classList.add('is-pop');

    if (this.damageToastTimer !== null) {
      window.clearTimeout(this.damageToastTimer);
    }
    this.damageToastTimer = window.setTimeout(() => {
      if (this.damageToastEl) this.damageToastEl.hidden = true;
      this.damageToastTimer = null;
    }, 950);
  }

  public setLocalHp(hp: number, maxHp: number): void {
    const el = this.ensureHudHpEl();
    if (!el) return;
    const clamped = Math.max(0, Math.round(hp));
    const ratio = maxHp > 0 ? clamped / maxHp : 0;
    el.textContent = `${clamped} HP`;
    el.classList.toggle('is-mid', ratio <= 0.5 && ratio > 0.25);
    el.classList.toggle('is-low', ratio <= 0.25);
  }

  public formatKillTags(ev: MpKillEvent): string {
    const tags: string[] = [];
    if (ev.isHeadshot) tags.push('HEADSHOT');
    if (ev.bounceCount > 0) {
      tags.push(`BANK x${ev.bounceCount}`);
    } else if (ev.source === 'ricochet') {
      tags.push('BANK');
    }
    if (ev.source === 'railgun') {
      tags.push('RAILGUN');
    } else if (ev.source === 'toothpick' || ev.weaponSlot === 'shiv') {
      tags.push('SHIV');
    } else if (ev.source === 'hazard') {
      tags.push('HAZARD');
    }
    if (Array.isArray(ev.tags)) {
      for (const extra of ev.tags) {
        if (extra && !tags.includes(extra)) tags.push(extra);
      }
    }
    return tags.join(' • ');
  }

  public showBrowser(): void {
    this.normalizeArenaCopy();
    if (this.browserOverlay) this.browserOverlay.hidden = false;
    if (this.lobbyOverlay) this.lobbyOverlay.hidden = true;
    this.hideMatchOverlays();
    this.clearErrors();
  }

  public showLobby(room: MpRoomSnapshot, localPlayerId: string | null): void {
    this.currentRoom = room;
    this.localPlayerId = localPlayerId;
    this.refreshArchangelUnlockFromStorage();
    if (this.browserOverlay) this.browserOverlay.hidden = true;
    if (this.lobbyOverlay) this.lobbyOverlay.hidden = false;
    this.hideMatchOverlays();
    this.renderLobby(room);
    this.renderCustomizationSelections();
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
    if (this.damageToastEl) this.damageToastEl.hidden = true;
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
            : 'BOT ARENA READY';
    }
    if (detail && status === 'connecting') {
      this.showError(detail);
    } else {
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
      this.roomListEl.innerHTML = `
        <div class="mp-empty-state">
          <div>No public online rooms active right now. Join a friend via 6-character code, create a room, or drop straight into Smart-Bot PvP!</div>
          <button id="mp-btn-empty-quickplay" class="poster-btn primary mp-compact-btn" type="button" style="margin-top: 10px;">
            QUICK PLAY (BOT ARENA)
          </button>
        </div>
      `;
      document
        .getElementById('mp-btn-empty-quickplay')
        ?.addEventListener('click', () => this.callbacks.onQuickPlay?.());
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
    if (this.bannerKicker) this.bannerKicker.textContent = replaceChamberCopy(kicker);
    if (this.bannerTitle) this.bannerTitle.textContent = replaceChamberCopy(title);
    if (this.bannerSub) this.bannerSub.textContent = replaceChamberCopy(sub);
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
      const hpLabel = p.alive ? `${Math.max(0, Math.round(p.hp ?? MP_MAX_HP))} HP` : 'OUT';
      row.innerHTML = `
        <span>${escapeHtml(botTag + p.name + selfTag)}</span>
        <span>${p.team === 'none' ? 'FFA' : p.team.toUpperCase()}</span>
        <strong>${p.kills}</strong>
        <span>${p.deaths}</span>
        <span>${hpLabel}</span>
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

  // ---------- Pigeon Customization Panel ----------

  private loadStoredCustomization(): void {
    this.refreshArchangelUnlockFromStorage();

    const storedPlumage = safeStorageGet(STORAGE_PLUMAGE);
    if (storedPlumage && PLUMAGE_OPTIONS.some((o) => o.id === storedPlumage)) {
      this.selectedPlumage = storedPlumage as PlumageId;
    }

    const storedHeadwear = safeStorageGet(STORAGE_HEADWEAR);
    if (storedHeadwear && HEADWEAR_OPTIONS.some((o) => o.id === storedHeadwear)) {
      if (storedHeadwear === 'broken_halo' && !this.archangelUnlocked) {
        this.selectedHeadwear = 'none';
      } else {
        this.selectedHeadwear = storedHeadwear as HeadwearId;
      }
    }

    const storedPopgun = safeStorageGet(STORAGE_POPGUN);
    if (storedPopgun && POPGUN_OPTIONS.some((o) => o.id === storedPopgun)) {
      this.selectedPopgun = storedPopgun as PopgunVariantId;
    }

    const storedShiv = safeStorageGet(STORAGE_SHIV);
    if (storedShiv && SHIV_OPTIONS.some((o) => o.id === storedShiv)) {
      this.selectedShiv = storedShiv as ShivVariantId;
    }
  }

  private refreshArchangelUnlockFromStorage(): void {
    this.archangelUnlocked =
      safeStorageGet(STORAGE_ARCHANGEL_DEFEATED) === '1' || isBrokenHaloUnlocked();
  }

  private normalizeArenaCopy(): void {
    const browserKicker = this.browserOverlay?.querySelector('.mp-kicker');
    if (browserKicker && browserKicker.textContent) {
      browserKicker.textContent = replaceChamberCopy(browserKicker.textContent);
    }
    if (this.sbKicker && this.sbKicker.textContent) {
      this.sbKicker.textContent = replaceChamberCopy(this.sbKicker.textContent);
    }
  }

  private injectCustomStyles(): void {
    if (document.getElementById('mp-custom-style')) return;
    const style = document.createElement('style');
    style.id = 'mp-custom-style';
    style.textContent = `
      .mp-custom-panel {
        background: rgba(253, 246, 233, 0.03);
        border: 1px solid rgba(253, 246, 233, 0.14);
        padding: 14px 16px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .mp-custom-grid {
        display: grid;
        grid-template-columns: 1.1fr 1fr;
        gap: 14px;
      }
      @media (max-width: 820px) {
        .mp-custom-grid {
          grid-template-columns: 1fr;
        }
      }
      .mp-custom-group {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .mp-custom-label {
        font-family: var(--font-mono);
        font-size: 11px;
        letter-spacing: 0.14em;
        color: var(--stone);
        text-transform: uppercase;
      }
      .mp-custom-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .mp-custom-chip {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        background: rgba(10, 9, 8, 0.85);
        border: 1px solid rgba(253, 246, 233, 0.22);
        color: var(--cream);
        font-family: var(--font-mono);
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.06em;
        padding: 7px 10px;
        cursor: pointer;
        transition: border-color 120ms ease, background 120ms ease, color 120ms ease;
      }
      .mp-custom-chip:hover:not(:disabled) {
        border-color: var(--gold);
        color: var(--gold);
      }
      .mp-custom-chip.active {
        border-color: var(--gold);
        background: rgba(255, 211, 42, 0.14);
        color: var(--gold);
        box-shadow: 0 0 0 1px rgba(255, 211, 42, 0.35) inset;
      }
      .mp-custom-chip.is-locked,
      .mp-custom-chip:disabled {
        opacity: 0.48;
        cursor: not-allowed;
        border-style: dashed;
      }
      .mp-swatch-dot {
        width: 14px;
        height: 14px;
        border-radius: 999px;
        border: 1px solid rgba(253, 246, 233, 0.55);
        flex-shrink: 0;
      }
      .mp-lock-hint {
        font-size: 10px;
        color: #fbbf24;
        letter-spacing: 0.04em;
        opacity: 0.9;
      }
      .mp-custom-arena-badge {
        font-family: var(--font-mono);
        font-size: 10px;
        letter-spacing: 0.14em;
        color: var(--gold);
        border: 1px solid rgba(255, 211, 42, 0.35);
        background: rgba(255, 211, 42, 0.08);
        padding: 3px 8px;
      }
      .mp-damage-toast {
        position: fixed;
        top: 56%;
        left: 50%;
        transform: translate(-50%, 0);
        z-index: 60;
        pointer-events: none;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 5px 12px;
        background: rgba(18, 15, 13, 0.88);
        border: 1px solid rgba(253, 246, 233, 0.35);
        color: var(--cream);
        font-family: var(--font-mono);
        font-size: 13px;
        letter-spacing: 0.08em;
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
      }
      .mp-damage-toast.is-headshot {
        border-color: #f87171;
        color: #fecaca;
      }
      .mp-damage-toast.is-bank {
        border-color: var(--gold);
        color: var(--gold);
      }
      .mp-damage-toast .mp-dmg-tags {
        font-size: 11px;
        font-weight: 700;
        color: var(--gold);
      }
      .mp-damage-toast.is-pop {
        animation: mpDmgPop 220ms ease-out;
      }
      @keyframes mpDmgPop {
        from { transform: translate(-50%, 8px) scale(0.92); opacity: 0.4; }
        to { transform: translate(-50%, 0) scale(1); opacity: 1; }
      }
      .mp-hud-hp {
        font-family: var(--font-mono);
        font-size: 13px;
        font-weight: 800;
        letter-spacing: 0.08em;
        color: #4ade80;
        padding: 2px 8px;
        border: 1px solid rgba(74, 222, 128, 0.4);
        background: rgba(20, 83, 45, 0.35);
      }
      .mp-hud-hp.is-mid {
        color: #fbbf24;
        border-color: rgba(251, 191, 36, 0.45);
        background: rgba(120, 53, 15, 0.35);
      }
      .mp-hud-hp.is-low {
        color: #f87171;
        border-color: rgba(248, 113, 113, 0.55);
        background: rgba(127, 29, 29, 0.45);
      }
    `;
    document.head.appendChild(style);
  }

  private mountQuickPlayControls(): void {
    // Update Title screen primary MP button to 1-click QUICK PLAY + add ROOMS / FRIEND CODE secondary button
    const quickBtn = document.getElementById('btn-play-classic');
    if (quickBtn) {
      const span = quickBtn.querySelector('span');
      if (span) {
        span.textContent = 'MULTIPLAYER — QUICK PLAY';
      } else {
        quickBtn.textContent = 'MULTIPLAYER — QUICK PLAY';
      }
      quickBtn.setAttribute(
        'title',
        '1-Click Drop-In PvP (Online or Instant Smart-Bot Arena)'
      );
      if (!document.getElementById('btn-play-mp-rooms')) {
        const roomsBtn = document.createElement('button');
        roomsBtn.id = 'btn-play-mp-rooms';
        roomsBtn.type = 'button';
        roomsBtn.className = 'poster-btn';
        roomsBtn.title = 'Browse Rooms, Create Private Lobby, or Join with Friend Code';
        roomsBtn.innerHTML = '<span>ROOMS / FRIEND CODE</span>';
        roomsBtn.addEventListener('click', () => {
          this.callbacks.onOpenRooms?.();
        });
        quickBtn.insertAdjacentElement('afterend', roomsBtn);
      }
    }

    // Add 1-click QUICK PLAY button inside Room Browser header
    const headerRight = this.browserOverlay?.querySelector('.mp-header-right');
    if (headerRight && !document.getElementById('mp-btn-browser-quickplay')) {
      const qpBtn = document.createElement('button');
      qpBtn.id = 'mp-btn-browser-quickplay';
      qpBtn.type = 'button';
      qpBtn.className = 'poster-btn primary mp-compact-btn';
      qpBtn.textContent = 'QUICK PLAY';
      qpBtn.addEventListener('click', () => {
        this.callbacks.onQuickPlay?.();
      });
      headerRight.insertAdjacentElement('afterbegin', qpBtn);
    }

    this.ensureHudHpEl();
  }

  private ensureHudHpEl(): HTMLElement | null {
    if (this.hudHpEl) return this.hudHpEl;
    if (!this.matchHud) return null;
    const existing = document.getElementById('mp-hud-hp');
    if (existing) {
      this.hudHpEl = existing;
      return existing;
    }
    const el = document.createElement('span');
    el.id = 'mp-hud-hp';
    el.className = 'mp-hud-hp';
    el.textContent = `${MP_MAX_HP} HP`;
    this.matchHud.insertAdjacentElement('afterbegin', el);
    this.hudHpEl = el;
    return el;
  }

  private mountCustomizationPanel(): void {
    const shell = this.lobbyOverlay?.querySelector('.mp-shell');
    if (!shell || shell.querySelector('#mp-pigeon-customization')) return;

    const panel = document.createElement('section');
    panel.id = 'mp-pigeon-customization';
    panel.className = 'mp-custom-panel';
    panel.innerHTML = `
      <div class="mp-panel-head">
        <h3>PIGEON CUSTOMIZATION</h3>
        <span class="mp-custom-arena-badge">100 HP • REBOUND ARENA</span>
      </div>
      <div class="mp-custom-grid">
        <div class="mp-custom-group">
          <div class="mp-custom-label">PLUMAGE</div>
          <div class="mp-custom-chips" data-custom-group="plumage"></div>
          <div class="mp-custom-label">HEADWEAR</div>
          <div class="mp-custom-chips" data-custom-group="headwear"></div>
        </div>
        <div class="mp-custom-group">
          <div class="mp-custom-label">POPGUN FINISH</div>
          <div class="mp-custom-chips" data-custom-group="popgun"></div>
          <div class="mp-custom-label">SHIV FINISH</div>
          <div class="mp-custom-chips" data-custom-group="shiv"></div>
        </div>
      </div>
    `;

    const plumageWrap = panel.querySelector('[data-custom-group="plumage"]');
    if (plumageWrap) {
      for (const opt of PLUMAGE_OPTIONS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mp-custom-chip';
        btn.dataset.plumage = opt.id;
        btn.innerHTML = `
          <span class="mp-swatch-dot" style="background: linear-gradient(135deg, ${opt.primary} 55%, ${opt.accent} 55%);"></span>
          <span>${escapeHtml(opt.label)}</span>
        `;
        btn.addEventListener('click', () => {
          this.selectedPlumage = opt.id;
          safeStorageSet(STORAGE_PLUMAGE, opt.id);
          this.renderCustomizationSelections();
          this.emitCustomizationChange();
        });
        plumageWrap.appendChild(btn);
      }
    }

    const headwearWrap = panel.querySelector('[data-custom-group="headwear"]');
    if (headwearWrap) {
      for (const opt of HEADWEAR_OPTIONS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mp-custom-chip';
        btn.dataset.headwear = opt.id;
        btn.addEventListener('click', () => {
          if (opt.requiresArchangel && !this.archangelUnlocked) return;
          this.selectedHeadwear = opt.id;
          safeStorageSet(STORAGE_HEADWEAR, opt.id);
          this.renderCustomizationSelections();
          this.emitCustomizationChange();
        });
        headwearWrap.appendChild(btn);
      }
    }

    const popgunWrap = panel.querySelector('[data-custom-group="popgun"]');
    if (popgunWrap) {
      for (const opt of POPGUN_OPTIONS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mp-custom-chip';
        btn.dataset.popgun = opt.id;
        btn.innerHTML = `
          <span class="mp-swatch-dot" style="background: linear-gradient(135deg, ${opt.primary} 55%, ${opt.accent} 55%);"></span>
          <span>${escapeHtml(opt.label)}</span>
        `;
        btn.addEventListener('click', () => {
          this.selectedPopgun = opt.id;
          safeStorageSet(STORAGE_POPGUN, opt.id);
          this.renderCustomizationSelections();
          this.emitCustomizationChange();
        });
        popgunWrap.appendChild(btn);
      }
    }

    const shivWrap = panel.querySelector('[data-custom-group="shiv"]');
    if (shivWrap) {
      for (const opt of SHIV_OPTIONS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mp-custom-chip';
        btn.dataset.shiv = opt.id;
        btn.innerHTML = `
          <span class="mp-swatch-dot" style="background: linear-gradient(135deg, ${opt.primary} 55%, ${opt.accent} 55%);"></span>
          <span>${escapeHtml(opt.label)}</span>
        `;
        btn.addEventListener('click', () => {
          this.selectedShiv = opt.id;
          safeStorageSet(STORAGE_SHIV, opt.id);
          this.renderCustomizationSelections();
          this.emitCustomizationChange();
        });
        shivWrap.appendChild(btn);
      }
    }

    const lobbyGrid = shell.querySelector('.mp-lobby-grid');
    if (lobbyGrid) {
      lobbyGrid.insertAdjacentElement('afterend', panel);
    } else {
      shell.appendChild(panel);
    }
    this.customPanelEl = panel;
    this.renderCustomizationSelections();
  }

  private renderCustomizationSelections(): void {
    if (!this.customPanelEl) return;

    this.customPanelEl
      .querySelectorAll<HTMLButtonElement>('[data-plumage]')
      .forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.plumage === this.selectedPlumage);
      });

    this.customPanelEl
      .querySelectorAll<HTMLButtonElement>('[data-headwear]')
      .forEach((btn) => {
        const id = btn.dataset.headwear as HeadwearId;
        const meta = HEADWEAR_OPTIONS.find((o) => o.id === id);
        const locked = Boolean(meta?.requiresArchangel && !this.archangelUnlocked);
        btn.disabled = locked;
        btn.classList.toggle('is-locked', locked);
        btn.classList.toggle('active', !locked && id === this.selectedHeadwear);
        if (locked) {
          btn.title = 'Defeat The Archangel to unlock';
          btn.innerHTML = `<span>${escapeHtml(meta?.label ?? id)}</span><span class="mp-lock-hint">Defeat The Archangel</span>`;
        } else {
          btn.title = meta?.label ?? id;
          btn.innerHTML = `<span>${escapeHtml(meta?.label ?? id)}</span>`;
        }
      });

    this.customPanelEl
      .querySelectorAll<HTMLButtonElement>('[data-popgun]')
      .forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.popgun === this.selectedPopgun);
      });

    this.customPanelEl
      .querySelectorAll<HTMLButtonElement>('[data-shiv]')
      .forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.shiv === this.selectedShiv);
      });
  }

  private emitCustomizationChange(): void {
    const wardrobe = this.getWardrobe();
    this.callbacks.onCustomizationChange?.(wardrobe);
    window.dispatchEvent(
      new CustomEvent('dove:mp-customization-changed', { detail: wardrobe })
    );
  }

  private ensureDamageToast(): HTMLElement {
    if (this.damageToastEl) return this.damageToastEl;
    const existing = document.getElementById('mp-damage-toast');
    if (existing) {
      this.damageToastEl = existing;
      return existing;
    }
    const el = document.createElement('div');
    el.id = 'mp-damage-toast';
    el.className = 'mp-damage-toast';
    el.hidden = true;
    document.body.appendChild(el);
    this.damageToastEl = el;
    return el;
  }
}

function replaceChamberCopy(text: string): string {
  return text
    .replace(/CLASSIC\s+1-CHAMBER(\s+PVP)?/gi, '100 HP • REBOUND ARENA')
    .replace(/1-CHAMBER/gi, '100 HP • REBOUND ARENA');
}

function safeStorageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota / privacy mode failures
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
