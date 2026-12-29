import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';
import {
  MultiplayerRoomManager,
  WS_MAX_MESSAGE_BYTES,
  WS_STALE_TIMEOUT_MS,
} from './src/game/roomProtocol.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

interface TrackedSocket extends WebSocket {
  isAlive?: boolean;
  clientId?: string;
  windowStart?: number;
  windowCount?: number;
}

const roomManager = new MultiplayerRoomManager();

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState !== ws.OPEN) return;
  // Drop only oversized non-essential sync bursts if a slow mobile socket backs up excessively
  if (
    ws.bufferedAmount > 262144 &&
    (payload.type === 'players_sync' || payload.type === 'npcs_sync')
  ) {
    return;
  }
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore transient send errors on closing sockets
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);

  app.get('/api/health', (_req, res) => {
    const stats = roomManager.getStats();
    res.json({ ok: true, rooms: stats.rooms, players: stats.players });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: WS_MAX_MESSAGE_BYTES,
    perMessageDeflate: false,
  });

  wss.on('connection', (rawWs: WebSocket) => {
    const ws = rawWs as TrackedSocket;
    const clientId = `p_${crypto.randomBytes(6).toString('hex')}`;
    ws.clientId = clientId;
    ws.isAlive = true;
    ws.windowStart = Date.now();
    ws.windowCount = 0;

    ws.on('pong', () => {
      ws.isAlive = true;
      roomManager.touchClient(clientId);
    });

    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      const now = Date.now();
      if (!ws.windowStart || now - ws.windowStart >= 1000) {
        ws.windowStart = now;
        ws.windowCount = 1;
      } else {
        ws.windowCount = (ws.windowCount ?? 0) + 1;
        if (ws.windowCount > 140) return;
      }

      ws.isAlive = true;
      let parsed: unknown;
      try {
        parsed = JSON.parse(data.toString('utf8'));
      } catch {
        return;
      }
      if (!parsed || typeof parsed !== 'object') return;
      const msg = parsed as Record<string, unknown>;
      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'ping') {
        roomManager.touchClient(clientId, now);
        sendJson(ws, { type: 'pong', t: typeof msg.t === 'number' ? msg.t : now });
        return;
      }

      if (type === 'join') {
        const modeRaw = msg.mode;
        const mode =
          modeRaw === 'public' || modeRaw === 'private_host' || modeRaw === 'private_join'
            ? modeRaw
            : null;
        if (!mode) {
          sendJson(ws, { type: 'error', errorKey: 'joinFailed' });
          return;
        }
        const res = roomManager.joinRoom({
          clientId,
          mode,
          roomCode: typeof msg.roomCode === 'string' ? msg.roomCode : undefined,
          targetPlayers: typeof msg.targetPlayers === 'number' ? msg.targetPlayers : Number(msg.targetPlayers),
          reconnectKey: typeof msg.reconnectKey === 'string' ? msg.reconnectKey : undefined,
          playerState: msg.state,
          send: (packet) => sendJson(ws, packet),
          close: () => {
            try {
              ws.close(4000, 'replaced');
            } catch {
              // ignore
            }
          },
          nowMs: now,
        });
        if (!res.ok) {
          sendJson(ws, { type: 'error', errorKey: res.errorKey });
        }
        return;
      }

      if (type === 'leave') {
        roomManager.leaveRoom(clientId);
        return;
      }

      roomManager.handlePacket(clientId, msg, now);
    });

    ws.on('close', () => {
      roomManager.leaveRoom(clientId);
    });

    ws.on('error', () => {
      roomManager.leaveRoom(clientId);
    });
  });

  // 20 Hz batched player position broadcast across rooms with >= 2 players
  const syncInterval = setInterval(() => {
    roomManager.flushSyncTick();
  }, 50);

  // Heartbeat ping/pong every 10s + stale room client pruning for dropped mobile links
  const heartbeatInterval = setInterval(() => {
    const now = Date.now();
    wss.clients.forEach((rawClient) => {
      const client = rawClient as TrackedSocket;
      if (client.isAlive === false) {
        if (client.clientId) roomManager.leaveRoom(client.clientId);
        try {
          client.terminate();
        } catch {
          // ignore
        }
        return;
      }
      client.isAlive = false;
      try {
        client.ping();
      } catch {
        // ignore
      }
    });
    roomManager.pruneStale(now, WS_STALE_TIMEOUT_MS);
  }, 10000);

  let viteClose: (() => Promise<void>) | null = null;
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    viteClose = () => vite.close();
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtml = path.resolve(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).end();
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT} (ws: /ws)`);
  });

  const shutdown = () => {
    clearInterval(syncInterval);
    clearInterval(heartbeatInterval);
    try {
      wss.close();
    } catch {
      // ignore
    }
    if (viteClose) {
      void viteClose();
    }
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
