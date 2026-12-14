import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import type { ClientToServerMessage } from '../src/shared/MultiplayerTypes.js';
import { RoomManager } from './RoomManager.js';

export interface MultiplayerServerHandle {
  httpServer: http.Server;
  wss: WebSocketServer;
  roomManager: RoomManager;
  port: number;
  close: () => Promise<void>;
}

export function createMultiplayerServer(port = Number(process.env.PORT ?? 3001)): Promise<MultiplayerServerHandle> {
  return new Promise((resolve, reject) => {
    const roomManager = new RoomManager();

    const httpServer = http.createServer((req, res) => {
      if (req.url === '/api/health') {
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

    wss.on('connection', (ws) => {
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
    httpServer.listen(port, () => {
      const addr = httpServer.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : port;
      resolve({
        httpServer,
        wss,
        roomManager,
        port: actualPort,
        close: () =>
          new Promise<void>((resClose) => {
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
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();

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
