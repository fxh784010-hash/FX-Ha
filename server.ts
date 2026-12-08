import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import { Server, WebSocketTransport, matchMaker } from 'colyseus';
import { HorizonRoom } from './server/HorizonRoom.ts';
import { MULTIPLAYER_ROOM_NAME } from './src/multiplayer/multiplayerLogic.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer(): Promise<void> {
  const transport = new WebSocketTransport({
    pingInterval: 3000,
    pingMaxRetries: 3,
  });

  const gameServer = new Server({
    transport,
    greet: false,
    express: async (app) => {
      app.disable('x-powered-by');

      app.get('/api/multiplayer/health', (_req, res) => {
        res.json({
          ok: true,
          engine: 'colyseus',
          roomName: MULTIPLAYER_ROOM_NAME,
          timestamp: Date.now(),
        });
      });

      app.get('/api/multiplayer/rooms', async (_req, res) => {
        try {
          const listings = await matchMaker.query({
            name: MULTIPLAYER_ROOM_NAME,
            private: false,
          });
          const rooms = listings.map((r) => {
            const meta = (r.metadata ?? {}) as Record<string, unknown>;
            return {
              roomId: r.roomId,
              roomTitle:
                typeof meta.roomTitle === 'string' && meta.roomTitle.length > 0
                  ? meta.roomTitle
                  : 'العالم العام · Public Horizon',
              roomType: meta.roomType === 'private' ? 'private' : 'public',
              clients: typeof r.clients === 'number' ? r.clients : 0,
              maxClients: typeof r.maxClients === 'number' ? r.maxClients : 16,
              locked: Boolean(r.locked),
            };
          });
          res.json({ ok: true, rooms });
        } catch {
          res.status(500).json({ ok: false, rooms: [] });
        }
      });

      if (!isProduction) {
        const { createServer: createViteServer } = await import('vite');
        const vite = await createViteServer({
          server: { middlewareMode: true, hmr: false },
          appType: 'spa',
        });
        app.use(vite.middlewares);
      } else {
        const distDir = path.resolve(process.cwd(), 'dist');
        app.use(express.static(distDir));
        app.get('*', (_req, res) => {
          res.sendFile(path.join(distDir, 'index.html'));
        });
      }
    },
  });

  gameServer.define(MULTIPLAYER_ROOM_NAME, HorizonRoom);
  await gameServer.listen(PORT, '0.0.0.0');
  console.log(`FX: LOST HORIZON server listening on http://0.0.0.0:${PORT}`);
}

startServer().catch((err) => {
  console.error('Failed to start FX: LOST HORIZON server:', err);
  process.exit(1);
});
