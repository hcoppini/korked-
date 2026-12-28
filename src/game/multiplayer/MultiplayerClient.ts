import type {
  ClientToServerMessage,
  ServerToClientMessage,
} from '../../shared/MultiplayerTypes.js';

export type MpConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export type MpMessageListener = (msg: ServerToClientMessage) => void;
export type MpStatusListener = (status: MpConnectionStatus, detail?: string) => void;

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private status: MpConnectionStatus = 'disconnected';
  private messageListeners = new Set<MpMessageListener>();
  private statusListeners = new Set<MpStatusListener>();
  private serverUrl: string;
  private shouldReconnect = false;
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;

  constructor(serverUrl?: string) {
    this.serverUrl = normalizeWsUrl(serverUrl ?? resolveDefaultWsUrl());
  }

  public getStatus(): MpConnectionStatus {
    return this.status;
  }

  public isConnected(): boolean {
    return this.status === 'connected' && this.ws?.readyState === WebSocket.OPEN;
  }

  public getServerUrl(): string {
    return this.serverUrl;
  }

  public hasConfiguredServer(): boolean {
    if (hasExplicitServerConfig()) return true;
    const isLocal =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    return isLocal;
  }

  public onMessage(listener: MpMessageListener): () => void {
    this.messageListeners.add(listener);
    return () => this.messageListeners.delete(listener);
  }

  public onStatus(listener: MpStatusListener): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  public connect(): void {
    if (!this.hasConfiguredServer()) {
      this.shouldReconnect = false;
      this.clearReconnectTimer();
      this.setStatus('disconnected', 'Local Smart-Bot Arena ready.');
      return;
    }
    this.shouldReconnect = true;
    this.clearReconnectTimer();
    this.openSocket();
  }

  private openSocket(): void {
    if (!this.hasConfiguredServer()) {
      this.shouldReconnect = false;
      this.setStatus('disconnected', 'Local Smart-Bot Arena ready.');
      return;
    }
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const hostLabel = formatHostLabel(this.serverUrl);
    this.setStatus(
      'connecting',
      this.reconnectAttempts > 0
        ? `Joining arena server... (${this.reconnectAttempts + 1})`
        : 'Connecting to multiplayer arena...'
    );

    try {
      const ws = new WebSocket(this.serverUrl);
      this.ws = ws;

      ws.addEventListener('open', () => {
        if (this.ws !== ws) return;
        this.reconnectAttempts = 0;
        this.clearReconnectTimer();
        this.setStatus('connected');
      });

      ws.addEventListener('message', (ev) => {
        if (this.ws !== ws) return;
        try {
          const parsed = JSON.parse(String(ev.data)) as ServerToClientMessage;
          if (!parsed || typeof parsed.type !== 'string') return;
          for (const listener of this.messageListeners) {
            listener(parsed);
          }
        } catch {
          // Ignore malformed server packets
        }
      });

      ws.addEventListener('close', () => {
        if (this.ws !== ws) return;
        this.ws = null;
        if (this.shouldReconnect && this.reconnectAttempts < 6) {
          this.scheduleReconnect(hostLabel);
        } else {
          this.setStatus('disconnected', 'Local Smart-Bot Arena ready.');
        }
      });

      ws.addEventListener('error', () => {
        if (this.ws !== ws) return;
        if (this.shouldReconnect && this.reconnectAttempts < 6) {
          this.setStatus(
            'connecting',
            'Waking arena server... or click Quick Play for instant Smart-Bot PvP!'
          );
        } else {
          this.shouldReconnect = false;
          this.setStatus('disconnected', 'Local Smart-Bot Arena ready.');
        }
      });
    } catch {
      this.shouldReconnect = false;
      this.setStatus('disconnected', 'Local Smart-Bot Arena ready.');
    }
  }

  private scheduleReconnect(_hostLabel: string): void {
    this.clearReconnectTimer();
    this.reconnectAttempts += 1;
    this.setStatus(
      'connecting',
      `Connecting to arena server... (${this.reconnectAttempts}/6)`
    );
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.shouldReconnect) {
        this.openSocket();
      }
    }, 2500);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  public disconnect(): void {
    this.shouldReconnect = false;
    this.reconnectAttempts = 0;
    this.clearReconnectTimer();
    if (!this.ws) return;
    const ws = this.ws;
    this.ws = null;
    try {
      ws.close();
    } catch {
      // ignore
    }
    this.setStatus('disconnected');
  }

  public send(msg: ClientToServerMessage): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  private setStatus(status: MpConnectionStatus, detail?: string): void {
    this.status = status;
    for (const listener of this.statusListeners) {
      listener(status, detail);
    }
  }
}

function hasExplicitServerConfig(): boolean {
  try {
    const param = new URLSearchParams(window.location.search).get('mpServer');
    if (param && param.trim().length > 0) return true;
  } catch {
    // ignore
  }
  const envUrl = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_MP_SERVER_URL;
  return Boolean(envUrl && envUrl.trim().length > 0);
}

function resolveDefaultWsUrl(): string {
  // 1. Optional runtime URL query override: ?mpServer=wss://...
  try {
    const param = new URLSearchParams(window.location.search).get('mpServer');
    if (param && param.trim().length > 0) {
      return param.trim();
    }
  } catch {
    // ignore
  }

  // 2. Build-time env var (Vercel & Poki production builds)
  const envUrl = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_MP_SERVER_URL;
  if (envUrl && envUrl.trim().length > 0) {
    return envUrl.trim();
  }

  // 3. Same-origin /ws (local Vite proxy dev mode)
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

function normalizeWsUrl(raw: string): string {
  let url = raw.trim();
  // Strip accidental "VITE_MP_SERVER_URL = " prefix if pasted whole
  url = url.replace(/^VITE_MP_SERVER_URL\s*=\s*/i, '').trim();
  if (/^https:\/\//i.test(url)) {
    url = url.replace(/^https:\/\//i, 'wss://');
  } else if (/^http:\/\//i.test(url)) {
    url = url.replace(/^http:\/\//i, 'ws://');
  } else if (!/^wss?:\/\//i.test(url)) {
    url = `wss://${url}`;
  }
  try {
    const parsed = new URL(url);
    if (!parsed.pathname || parsed.pathname === '/') {
      parsed.pathname = '/ws';
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

function formatHostLabel(wsUrl: string): string {
  try {
    const parsed = new URL(wsUrl);
    return `${parsed.host}${parsed.pathname}`;
  } catch {
    return wsUrl;
  }
}
