// Essai de partie contre un serveur déjà lancé, typiquement l'image Docker construite.
//
//   node scripts/smoke-image.ts http://127.0.0.1:3000
//
// Deux joueurs passent par le client du jeu (src/engine/net/game-connection.ts), en WebTransport
// sur UDP grâce au client WebTransport natif de Node : ils rejoignent la même salle, démarrent la
// partie et reçoivent le mouvement l'un de l'autre. `/healthz` seul ne prouve ni le module
// natif de l'image, ni le port UDP publié, ni le certificat : ce script les traverse. Il ne
// prouve pas le WAN, le navigateur ni le rendu (docs/operations.md#limites-de-validation).
import assert from 'node:assert/strict';
import { WebTransport, quicheLoaded } from '@fails-components/webtransport';
import { GameConnection } from '../src/engine/net/game-connection.ts';
import { initialState } from '../src/mechanics/player/pilot.components.ts';

const base = (process.argv[2] || 'http://127.0.0.1:3000').replace(/\/$/, '');
const ROOM = 'SMOKE';
await quicheLoaded;
Object.assign(globalThis, { WebTransport, location: new URL(base + '/') });

async function until(test: () => boolean, what: string, ms = 10000): Promise<void> {
  const start = Date.now();
  while (!test()) {
    if (Date.now() - start > ms) throw Error('timeout: ' + what);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

const players: GameConnection[] = [];
try {
  const health = await (await fetch(base + '/healthz')).json();
  assert.deepEqual([health.ok, health.storage, health.transport], [true, 'ram', 'webtransport']);
  assert.match(
    await (await fetch(base + '/')).text(),
    /<title>i am a moucheron<\/title>/,
    'game page served',
  );
  const seen: string[] = [];
  const alpha = new GameConnection();
  const bravo = new GameConnection({ onMotion: ({ peer }) => seen.push(peer) });
  players.push(alpha, bravo);
  const alphaJoined = await alpha.join({ code: ROOM, name: 'Alpha' });
  await bravo.join({ code: ROOM, name: 'Bravo' });
  assert.equal(alpha.transport, 'udp', 'Alpha plays over WebTransport (UDP)');
  assert.equal(bravo.transport, 'udp', 'Bravo plays over WebTransport (UDP)');
  const started = (await alpha.request('start', {})) as { mission_started: number };
  assert.equal(started.mission_started, 1, 'mission started');
  // Le mouvement d'Alpha arrive à Bravo, relayé en datagramme.
  alpha.observe(alpha.snapshot(), alphaJoined.id);
  const pump = setInterval(
    () => alpha.send({ pilotMotion: { ...initialState(), missile: null }, vehicleMotion: null }),
    50,
  );
  try {
    await until(() => seen.includes(alphaJoined.id), 'Alpha motion relayed to Bravo');
  } finally {
    clearInterval(pump);
  }
  await until(() => bravo.snapshot().pilots.length === 2, 'Bravo sees both pilots');
  console.log(
    `Image smoke: 2 players over WebTransport, joined ${ROOM}, mission started, motion relayed.`,
  );
} finally {
  for (const player of players) player.leave();
  setTimeout(() => process.exit(process.exitCode ?? 0), 500);
}
