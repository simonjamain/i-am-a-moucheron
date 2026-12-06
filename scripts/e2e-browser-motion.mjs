// End-to-end check (npm run e2e and CI job browser-e2e; not part of npm test): two real Chromium pages join
// the same room on a local UDP server; each must receive the other's motion as
// shared binary batches, decoded by the game's own module, without page errors.
//   npm run e2e  (vite build, then this script) [bind-ip]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createGameServer } from '../src/app/server/index.js';
import { decodeMotionBatch } from '../src/engine/net/motion-wire.ts';
import { roomPlayers } from '../src/mechanics/player/server/room-players.entities.ts';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require(
    process.env.PLAYWRIGHT_PATH || '/opt/node-tools/node_modules/playwright',
  ));
}
const bindAddress = process.argv[2] || '127.0.0.1';
const app = createGameServer({ portBegin: 23100, portEnd: 23199, bindAddress });
await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
const url = 'http://127.0.0.1:' + app.server.address().port + '/';
const browser = await chromium.launch({
  args: ['--allow-loopback-in-peer-connection', '--disable-features=WebRtcHideLocalIpsWithMdns'],
});
// Software WebGL renders every pixel on the CPU; a small page keeps two
// browsers from starving each other on a shared runner (the server drops a
// pilot silent for 15 s). The scenario checks networking, not the picture.
const SMALL_VIEWPORT = { width: 320, height: 240 };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (test, ms, label) => {
  const start = Date.now();
  while (!(await test())) {
    if (Date.now() - start > ms) throw Error('Timeout: ' + label);
    await sleep(50);
  }
};
// Test harness: complete ICE gathering after the first candidate (see
// e2e-browser-resume.mjs), and keep the binary messages of the motion channel.
const harness = () => {
  const Native = RTCPeerConnection;
  globalThis.motionMessages = [];
  globalThis.RTCPeerConnection = class extends Native {
    constructor(...args) {
      super(...args);
      this.gathered = false;
      this.addEventListener('icecandidate', (event) => {
        if (event.candidate && !this.gathered)
          setTimeout(() => {
            this.gathered = true;
            this.dispatchEvent(new Event('icegatheringstatechange'));
          }, 300);
      });
    }
    get iceGatheringState() {
      return this.gathered ? 'complete' : super.iceGatheringState;
    }
    createDataChannel(label, options) {
      const channel = super.createDataChannel(label, options);
      if (label.startsWith('motion'))
        channel.addEventListener('message', (event) => {
          if (event.data instanceof ArrayBuffer && motionMessages.length < 200)
            motionMessages.push(event.data);
        });
      return channel;
    }
  };
};
try {
  const pages = [];
  for (const name of ['Alpha', 'Bravo']) {
    const page = await browser.newPage({ viewport: SMALL_VIEWPORT });
    page.errors = [];
    page.on('pageerror', (error) => page.errors.push(error.message));
    await page.addInitScript(harness);
    await page.goto(url);
    // The lobby is usable once the loading screen has left (see e2e-loading).
    await page.locator('#loading').waitFor({ state: 'detached', timeout: 60000 });
    await page.fill('#name', name);
    await page.fill('#code', 'E2EMOTION');
    await page.click('#join');
    await until(
      async () => /^● UDP · /.test((await page.textContent('#net'))?.trim() || ''),
      30000,
      name + ' joins over UDP',
    );
    pages.push(page);
  }
  const room = app.game.rooms.get('E2EMOTION');
  const ids = roomPlayers(room.world).map((player) => player.id);
  assert.equal(ids.length, 2);
  // Alpha joined alone and sends no command since: it learns of Bravo only from a room state
  // the server pushes (src/app/server/session.ts).
  await until(
    async () => /· 2 PILOTES$/.test((await pages[0].textContent('#net'))?.trim() || ''),
    10000,
    'Alpha receives the room state the server pushes',
  );
  await until(
    async () => (await pages[0].evaluate(() => motionMessages.length)) > 10,
    10000,
    'binary motion batches reach the browser',
  );
  // Decode with the game's own module. The first batches may carry
  // only Alpha's own echo, so wait until Bravo's motion is among them instead
  // of decoding once: a slow runner delivers it later, not never.
  // Without a capture time a batch entry is useless to receivers (see below).
  const decodePeers = async () => {
    const batches = await pages[0].evaluate(() =>
      motionMessages.map((data) => Array.from(new Uint8Array(data))),
    );
    const timed = new Set(),
      all = new Set();
    for (const bytes of batches)
      for (const entry of decodeMotionBatch(new Uint8Array(bytes).buffer).entries) {
        all.add(entry.peer);
        // Senders attach their capture time; receivers space samples by it.
        if (Number.isFinite(entry.captured)) timed.add(entry.peer);
      }
    return { timed: [...timed], all: [...all], batches: batches.length };
  };
  // Batches name a pilot by its motion index in the room (src/engine/net/motion-wire.ts).
  const bravo = roomPlayers(room.world).find((player) => player.name === 'Bravo').motionIndex;
  try {
    await until(
      async () => (await decodePeers()).timed.includes(bravo),
      45000,
      'Alpha receives Bravo motion, with its capture time, in shared batches',
    );
  } catch (error) {
    // Say what each side saw, so a runner-only failure can be diagnosed.
    const sessions = [...app.connections].map((connection) => ({
      pilot: connection.session.player?.id,
      name: connection.session.player?.name,
      transport: connection.transport,
      lastSeq: connection.session.lastSeq,
      lastMotionMsAgo: Number.isFinite(connection.session.lastAt)
        ? Date.now() - connection.session.lastAt
        : null,
    }));
    throw new Error(
      error.message +
        ' | bravo=' +
        bravo +
        ' alpha-saw=' +
        JSON.stringify(await decodePeers()) +
        ' room=' +
        JSON.stringify(
          roomPlayers(room.world).map((player) => [player.id.slice(0, 4), player.name]),
        ) +
        ' server-sessions=' +
        JSON.stringify(sessions),
    );
  }
  const sizes = await pages[0].evaluate(() =>
    motionMessages.map((motionMessage) => motionMessage.byteLength),
  );
  assert.ok(Math.max(...sizes) <= 1100, 'batches fit the UDP payload');
  for (const page of pages) assert.deepEqual(page.errors, [], 'no page error');
  console.log(
    'Browser motion: ' +
      sizes.length +
      ' binary batches received by Alpha (max ' +
      Math.max(...sizes) +
      ' B), Bravo decoded, no page error.',
  );
} finally {
  await browser.close();
  await app.close();
}
