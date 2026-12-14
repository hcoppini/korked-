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

  constructor(serverUrl?: string) {
    this.serverUrl = serverUrl ?? resolveDefaultWsUrl();
  }

  public getStatus(): MpConnectionStatus {
    return this.status;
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
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.setStatus('connecting');
    try {
      const ws = new WebSocket(this.serverUrl);
      this.ws = ws;

      ws.addEventListener('open', () => {
        if (this.ws !== ws) return;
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
        this.setStatus('disconnected', 'Disconnected from multiplayer server.');
      });

      ws.addEventListener('error', () => {
        if (this.ws !== ws) return;
        this.setStatus('error', 'Unable to reach multiplayer server. Start it with "npm run dev:mp".');
      });
    } catch {
      this.setStatus('error', 'WebSocket connection failed.');
    }
  }

  public disconnect(): void {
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
  const envUrl = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_MP_SERVER_URL;
  if (envUrl && envUrl.trim().length > 0) {
    return envUrl.trim();
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}
