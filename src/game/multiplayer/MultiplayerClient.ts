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

  public onMessage(listener: MpMessageListener): () => void {
    this.messageListeners.add(listener);
    return () => this.messageListeners.delete(listener);
  }

  public onStatus(listener: MpStatusListener): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  public connect(): void {
    this.shouldReconnect = true;
    this.clearReconnectTimer();
    this.openSocket();
  }

  private openSocket(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const hostLabel = formatHostLabel(this.serverUrl);
    this.setStatus(
      'connecting',
      this.reconnectAttempts > 0
        ? `Waking server (${hostLabel})... attempt ${this.reconnectAttempts + 1}`
        : `Connecting to ${hostLabel}...`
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
        if (this.shouldReconnect && this.reconnectAttempts < 20) {
          this.scheduleReconnect(hostLabel);
        } else {
          this.setStatus('disconnected', `Disconnected from ${hostLabel}.`);
        }
      });

      ws.addEventListener('error', () => {
        if (this.ws !== ws) return;
        const isLocal =
          window.location.hostname === 'localhost' ||
          window.location.hostname === '127.0.0.1';
        const sameOriginVercel =
          !isLocal && this.serverUrl.includes(window.location.host);
        if (sameOriginVercel) {
          this.shouldReconnect = false;
          this.setStatus(
            'error',
            `VITE_MP_SERVER_URL is not set on this build (tried ${hostLabel}). Add it in Vercel Env Vars and redeploy.`
          );
          return;
        }
        if (this.shouldReconnect && this.reconnectAttempts < 20) {
          this.setStatus(
            'connecting',
            `Waking multiplayer server (${hostLabel})... Render free tier can take ~30–50s on first connect.`
          );
        } else {
          this.setStatus(
            'error',
            isLocal
              ? 'Unable to reach multiplayer server. Start it with "npm run dev:mp".'
              : `Could not reach multiplayer server (${hostLabel}).`
          );
        }
      });
    } catch {
      this.setStatus('error', `Invalid WebSocket URL: ${this.serverUrl}`);
    }
  }

  private scheduleReconnect(hostLabel: string): void {
    this.clearReconnectTimer();
    this.reconnectAttempts += 1;
    this.setStatus(
      'connecting',
      `Waking server (${hostLabel})... retrying (${this.reconnectAttempts}/20)`
    );
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.shouldReconnect) {
        this.openSocket();
      }
    }, 3000);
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
