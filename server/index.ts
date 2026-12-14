import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import type { ClientToServerMessage } from '../src/shared/MultiplayerTypes.js';
import { RoomManager } from './RoomManager.js';

export interface MultiplayerServerHandle {
  httpServer: http.Server;
  wss: WebSocketServer;
  roomManager: RoomManager;
  port: number;
  close: () => Promise<void>;
}

const HEARTBEAT_INTERVAL_MS = 25_000;

export function createMultiplayerServer(
  port = Number(process.env.PORT ?? 3001),
  host = process.env.HOST ?? '0.0.0.0'
): Promise<MultiplayerServerHandle> {
  return new Promise((resolve, reject) => {
    const roomManager = new RoomManager();

    const httpServer = http.createServer((req, res) => {
      if (req.url === '/' || req.url === '/api/health' || req.url === '/healthz') {
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(
          JSON.stringify({
            ok: true,
            service: 'corked-mp',
            ...roomManager.getStats(),
          })
        );
        return;
      }
      res.writeHead(404);
      res.end('Not Found');
    });

    const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
    const aliveSockets = new WeakMap<WebSocket, boolean>();

    const heartbeatTimer = setInterval(() => {
      for (const ws of wss.clients) {
        if (aliveSockets.get(ws) === false) {
          ws.terminate();
          continue;
        }
        aliveSockets.set(ws, false);
        ws.ping();
      }
    }, HEARTBEAT_INTERVAL_MS);

    wss.on('connection', (ws) => {
      aliveSockets.set(ws, true);
      ws.on('pong', () => {
        aliveSockets.set(ws, true);
      });

      const client = roomManager.registerClient(ws);

      ws.on('message', (raw) => {
        try {
          const parsed = JSON.parse(raw.toString()) as ClientToServerMessage;
          if (!parsed || typeof parsed.type !== 'string') return;
          roomManager.handleMessage(client, parsed);
        } catch {
          // Ignore malformed client payloads
        }
      });

      ws.on('close', () => {
        roomManager.unregisterClient(client.id);
      });

      ws.on('error', () => {
        roomManager.unregisterClient(client.id);
      });
    });

    httpServer.on('error', reject);
    httpServer.listen(port, host, () => {
      const addr = httpServer.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : port;
      resolve({
        httpServer,
        wss,
        roomManager,
        port: actualPort,
        close: () =>
          new Promise<void>((resClose) => {
            clearInterval(heartbeatTimer);
            for (const client of wss.clients) {
              client.terminate();
            }
            wss.close(() => {
              httpServer.close(() => resClose());
            });
          }),
      });
    });
  });
}

// Run standalone when invoked directly (e.g. `tsx server/index.ts`)
const isDirectEntry =
  process.argv[1] !== undefined &&
  path.resolve(fileURLToPath(import.meta.url)).toLowerCase() ===
    path.resolve(process.argv[1]).toLowerCase();

if (isDirectEntry) {
  createMultiplayerServer()
    .then(({ port }) => {
      console.log(`[CORKED-MP] WebSocket server listening on ws://localhost:${port}/ws`);
    })
    .catch((err) => {
      console.error('[CORKED-MP] Failed to start server:', err);
      process.exit(1);
    });
}
