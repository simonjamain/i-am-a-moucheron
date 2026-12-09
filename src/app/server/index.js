// The game server (docs/networking.md): one HTTP server serves the browser client, the health
// check and Colyseus matchmaking, and carries the WebSocket fallback; WebTransport runs on its
// own UDP port. Rooms are Colyseus rooms (src/app/server/game-room.ts) over one Game.
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { matchMaker, createAuthContext } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { clientAssets } from './client-assets.ts';
import { Game } from './game.ts';
import { GameRoom, MAX_COMMAND_BYTES } from './game-room.ts';
import { roomCode } from './game.ts';
import { loadServerPhysics } from '../../world/office/server/office.physics.ts';
import { listenWebTransport, webTransportCertificate } from './web-transport.ts';

/** Matchmaking: POST /matchmake/<method>/game, answered with a seat and the WebTransport port. */
const MATCHMAKE = /^\/matchmake\/(joinOrCreate|join|create)\/game$/;

export async function createGameServer({
  game = new Game(),
  webTransportPort = 0,
  webTransportHost = '127.0.0.1',
  certificateFiles = {},
  // Vite in middleware mode instead of the built dist/ (npm run dev).
  dev = process.env.GAME_DEV === '1',
} = {}) {
  GameRoom.game = game;
  const serveClient = clientAssets(dev);
  const webTransport = webTransportPort
    ? await listenWebTransport(
        webTransportPort,
        webTransportHost,
        await webTransportCertificate(certificateFiles),
      )
    : null;
  const json = (response, status, value) => {
    response.writeHead(status, {
      'content-type': 'application/json',
      'cache-control': 'no-store',
    });
    response.end(JSON.stringify(value));
  };
  // Works behind a TLS proxy without trusting arbitrary forwarded hosts.
  const sameOrigin = (request) => {
    const origin = request.headers.origin;
    if (!origin) return true;
    try {
      const url = new URL(origin);
      return ['http:', 'https:'].includes(url.protocol) && url.host === request.headers.host;
    } catch {
      return false;
    }
  };
  const server = http.createServer(async (request, response) => {
    try {
      const path = new URL(request.url, 'http://localhost').pathname;
      if (path === '/healthz')
        return json(response, 200, {
          ok: true,
          transport: webTransport ? 'webtransport' : 'websocket',
          storage: 'ram',
          rooms: game.rooms.size,
        });
      const matchmake = MATCHMAKE.exec(path);
      if (matchmake) {
        if (request.method !== 'POST') return json(response, 405, { error: 'POST requis.' });
        if (!sameOrigin(request)) return json(response, 403, { error: 'Origine refusée.' });
        let raw = '';
        for await (const part of request) {
          raw += part;
          if (raw.length > MAX_COMMAND_BYTES) return json(response, 413, { error: 'Trop long.' });
        }
        try {
          // One spelling per room: rooms are matched by their code as given.
          const options = JSON.parse(raw || '{}');
          if (!options || typeof options !== 'object' || Array.isArray(options))
            throw SyntaxError('options');
          options.code = roomCode(options);
          const seat = await matchMaker.controller.invokeMethod(
            matchmake[1],
            'game',
            options,
            createAuthContext({
              headers: new Headers(request.headers),
              remoteAddress: request.socket.remoteAddress,
            }),
          );
          return json(response, 200, {
            ...seat,
            ...(webTransport ? { webTransport: webTransport.endpoint } : {}),
          });
        } catch (error) {
          return json(response, error.status || 400, {
            error: error instanceof SyntaxError ? 'Requête invalide.' : error.message,
          });
        }
      }
      if (request.method !== 'GET' && request.method !== 'HEAD')
        return json(response, 405, { error: 'GET requis.' });
      return serveClient(request, response, path);
    } catch {
      if (!response.headersSent) json(response, 400, { error: 'Requête invalide.' });
      else response.end();
    }
  });
  await matchMaker.setup();
  // Each room code is its own room: players naming it are matched together.
  matchMaker.defineRoomType('game', GameRoom).filterBy(['code']);
  await matchMaker.accept();
  const sockets = new WebSocketTransport({ server, maxPayload: MAX_COMMAND_BYTES + 1024 });
  return {
    server,
    game,
    webTransport: webTransport?.endpoint ?? null,
    close: async () => {
      await matchMaker.gracefullyShutdown().catch(() => {});
      webTransport?.close();
      sockets.shutdown();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argument = (name, fallback) => {
    const index = process.argv.indexOf(name);
    return index >= 0 ? process.argv[index + 1] : fallback;
  };
  // The airdrops and deliveries query the solids synchronously: the physics engine is ready first.
  await loadServerPhysics();
  const port = Number(process.env.PORT || argument('--port', 3000));
  const host = process.env.HOST || argument('--host', '0.0.0.0');
  const app = await createGameServer({
    webTransportPort: Number(process.env.WEBTRANSPORT_PORT || 4433),
    webTransportHost: host,
    certificateFiles: {
      cert: process.env.WEBTRANSPORT_CERT,
      key: process.env.WEBTRANSPORT_KEY,
    },
  });
  app.server.listen(port, host, () =>
    console.log(
      'i am a moucheron — RAM — HTTP ' + port + ' — WebTransport UDP ' + app.webTransport?.port,
    ),
  );
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.once(signal, () => app.close().then(() => process.exit(0)));
}
