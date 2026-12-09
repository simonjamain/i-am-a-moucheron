// End-to-end check (npm run e2e and CI job browser-e2e; not part of npm test): two real Chromium
// pages join the same room over WebTransport (UDP) with a certificate made at start, see each
// other in the room's state and receive each other's motion, without page errors.
//   npm run e2e  (vite build, then this script)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createGameServer } from '../src/app/server/index.js';
import { loadServerPhysics } from '../src/world/office/server/office.physics.ts';
import { roomPlayers } from '../src/mechanics/player/server/room-players.entities.ts';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require(
    process.env.PLAYWRIGHT_PATH || '/opt/node22/lib/node_modules/playwright',
  ));
}
await loadServerPhysics();
const app = await createGameServer({ webTransportPort: 24433 });
await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
const url = 'http://127.0.0.1:' + app.server.address().port + '/';
const browser = await chromium.launch();
// Software WebGL renders every pixel on the CPU; a small page keeps two browsers from starving
// each other on a shared runner. The scenario checks networking, not the picture.
const SMALL_VIEWPORT = { width: 320, height: 240 };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// `explain`: what to print when it times out, to tell a slow runner from a lost message.
const until = async (test, ms, label, explain = async () => '') => {
  const start = Date.now();
  while (!(await test())) {
    if (Date.now() - start > ms) throw Error('Timeout: ' + label + (await explain()));
    await sleep(50);
  }
};
const net = async (page) => (await page.textContent('#net'))?.trim() || '';
const received = async (page) =>
  Number(
    /mouvements reçus : (\d+)/.exec((await page.getAttribute('#net', 'title')) || '')?.[1] || 0,
  );
try {
  const pages = [];
  for (const name of ['Alpha', 'Bravo']) {
    const page = await browser.newPage({ viewport: SMALL_VIEWPORT });
    page.errors = [];
    page.on('pageerror', (error) => page.errors.push(error.message));
    await page.goto(url);
    // The lobby is usable once the loading screen has left: under software WebGL on a shared
    // runner, loading the models and compiling their shaders has taken a full minute.
    await page.locator('#loading').waitFor({ state: 'detached', timeout: 120000 });
    await page.fill('#name', name);
    await page.fill('#code', 'E2EMOTION');
    await page.click('#join');
    await until(async () => /^● UDP · /.test(await net(page)), 30000, name + ' joins over UDP');
    pages.push(page);
  }
  const room = app.game.rooms.get('E2EMOTION');
  assert.equal(roomPlayers(room.world).length, 2);
  // Alpha joined alone and sends no command since: it learns of Bravo from the room's patches.
  await until(async () => /· 2 PILOTES$/.test(await net(pages[0])), 10000, 'Alpha sees Bravo');
  // Software WebGL compiles every shader and draws every frame on the CPU, which also runs the
  // motion timer: on a shared runner, the first motions after a join can take tens of seconds.
  await until(
    async () => (await received(pages[0])) > 10 && (await received(pages[1])) > 10,
    60000,
    "each page receives the other's motion",
    async () => {
      const now = app.game.now();
      const silence = roomPlayers(room.world)
        .map((player) => player.name + ' silent for ' + (now - player.seen) + ' ms')
        .join(', ');
      const views = await Promise.all(
        pages.map(
          async (page) =>
            (await net(page)) + ' (' + (await page.getAttribute('#net', 'title')) + ')',
        ),
      );
      return '\nserver: ' + silence + '\npages: ' + views.join(' | ');
    },
  );
  for (const page of pages) assert.deepEqual(page.errors, [], 'no page error');
  console.log(
    'Browser motion: two pages over WebTransport, ' +
      (await received(pages[0])) +
      ' motions received by Alpha, no page error.',
  );
} finally {
  await browser.close();
  await app.close();
}
