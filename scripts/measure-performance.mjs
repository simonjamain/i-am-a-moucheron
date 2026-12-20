// Performance scenario (docs/performance.md): one Chromium page plays wave WAVE of a debug room
// for SECONDS seconds; prints where the page's main thread and the server's room spend time.
//   npx vite build --minify false && node scripts/measure-performance.mjs
// Software WebGL: the numbers compare two builds on one machine, they are not a player's FPS.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { createGameServer } from '../src/app/server/index.js';
import { loadServerPhysics } from '../src/world/office/server/office.physics.ts';
import { addSoul } from '../src/mechanics/purgatory-queue/server/souls.entities.ts';
import { roomPlayers } from '../src/mechanics/player/server/room-players.entities.ts';
import { roomVehicles } from '../src/mechanics/vehicle/server/room-vehicles.entities.ts';
import { seatsOf } from '../src/mechanics/seating/seat-posts.rules.ts';
import { Seating } from '../src/mechanics/seating/seating.components.ts';
import { ENEMY_TYPES } from '../src/mechanics/waves/waves.rules.ts';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require(
    process.env.PLAYWRIGHT_PATH || '/opt/node22/lib/node_modules/playwright',
  ));
}
const WAVE = Number(process.env.WAVE || 12);
const SECONDS = Number(process.env.SECONDS || 20);
const WARMUP_SECONDS = Number(process.env.WARMUP || 8);
const TOP = Number(process.env.TOP || 45);
// Insects killed per second from the wave's start (their souls then queue in the purgatory).
const KILLS = Number(process.env.KILLS || 0);
// Souls waiting in the purgatory's queue, seen by the player from inside it.
const SOULS = Number(process.env.SOULS || 0);
// The player flies an aircraft and fires, instead of standing at the base.
const PILOT = !!process.env.PILOT;
// A WebGL call (createBuffer, createTexture…) whose call stacks are printed, most frequent first.
const TRACE = process.env.TRACE || '';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

await loadServerPhysics();
const app = await createGameServer({ webTransportPort: 24434 });
await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
const url = 'http://127.0.0.1:' + app.server.address().port + '/';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 240 } });
  page.on('pageerror', (error) => console.error('page error:', error.message));
  // What is measured is the main thread: draw calls reach no rasteriser (software WebGL would
  // spend the whole frame there), and each animation frame's callback is timed.
  await page.addInitScript((traced) => {
    const gl = WebGL2RenderingContext.prototype;
    window.__stacks = {};
    for (const draw of [
      'drawElements',
      'drawArrays',
      'drawElementsInstanced',
      'drawArraysInstanced',
      'drawRangeElements',
    ])
      gl[draw] = () => void window.__draws++;
    window.__frameMs = [];
    window.__draws = 0;
    // What the page asks of the graphics card besides drawing: a count that keeps growing
    // during a steady wave is a leak or shaders compiled in play.
    window.__gpu = {};
    for (const call of [
      'linkProgram',
      'createTexture',
      'deleteTexture',
      'createBuffer',
      'deleteBuffer',
      'createVertexArray',
      'deleteVertexArray',
    ]) {
      const original = gl[call];
      window.__gpu[call] = 0;
      gl[call] = function (...args) {
        window.__gpu[call]++;
        if (call === traced && window.__tracing) {
          Error.stackTraceLimit = 40;
          const stack = new Error().stack.split('\n').slice(2, 24).join('\n');
          window.__stacks[stack] = (window.__stacks[stack] || 0) + 1;
        }
        return original.apply(this, args);
      };
    }
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) =>
      request((now) => {
        const started = performance.now();
        callback(now);
        window.__frameMs.push(performance.now() - started);
      });
  }, TRACE);
  await page.goto(url);
  await page.locator('#loading').waitFor({ state: 'detached', timeout: 180000 });
  await page.fill('#name', 'Mesure');
  await page.fill('#code', 'MESURE');
  await page.click('#join');
  while (!/^● /.test((await page.textContent('#net'))?.trim() || '')) await sleep(100);
  const room = app.game.rooms.get('MESURE');
  room.lab.enabled = true;
  app.game.setLabWave(room, WAVE);
  app.game.startWave(room);
  console.log('wave', WAVE, 'roster', app.game.plan(room).roster.length);
  // SOULS insects' souls wait in the purgatory's queue, and the player is among them.
  if (SOULS) {
    const species = Object.keys(ENEMY_TYPES);
    for (let soul = 0; soul < SOULS; soul++)
      addSoul(room, 'enemy', 'mesure:' + soul, 'Âme', species[soul % species.length]);
    const [player] = roomPlayers(room.world);
    app.game.toPurgatory(room, player, { x: 0, z: 0 });
    console.log('souls', SOULS, 'in the queue, the player in the purgatory');
  }
  // PILOT: the player flies the room's first aircraft, full throttle, firing straight ahead.
  if (PILOT) {
    const [player] = roomPlayers(room.world);
    const [aircraft] = roomVehicles(room.world);
    app.game.assign(room, player, aircraft, seatsOf(Seating.get(aircraft.entity))[0]);
    await sleep(1500);
    await page.mouse.move(640, 360);
    await page.mouse.down();
    await page.keyboard.down('KeyZ');
    console.log('the player pilots a', aircraft.type);
  }
  let killed = 0;
  const killer = setInterval(() => {
    for (let count = 0; count < KILLS / 10; count++) app.game.defeatEnemy(room, killed++);
  }, 100);
  await sleep(WARMUP_SECONDS * 1000);

  // Server: time of each room step and of each view written.
  const timed = (owner, name, into) => {
    const original = owner[name];
    owner[name] = function (...args) {
      const started = performance.now();
      try {
        return original.apply(this, args);
      } finally {
        into.push(performance.now() - started);
      }
    };
    return () => (owner[name] = original);
  };
  const advances = [],
    snapshots = [];
  const restore = [timed(app.game, 'advance', advances), timed(app.game, 'snapshot', snapshots)];

  const session = await page.context().newCDPSession(page);
  await session.send('Profiler.enable');
  await session.send('Profiler.setSamplingInterval', { interval: 200 });
  await page.evaluate(
    () => ((window.__frameMs.length = 0), (window.__draws = 0), (window.__tracing = true)),
  );
  const gpuBefore = await page.evaluate(() => ({ ...window.__gpu }));
  await session.send('Profiler.start');
  await sleep(SECONDS * 1000);
  const { profile } = await session.send('Profiler.stop');
  const frames = await page.evaluate(() => window.__frameMs);
  const draws = await page.evaluate(() => window.__draws);
  const gpuAfter = await page.evaluate(() => window.__gpu);
  const heap = await page.evaluate(() => performance.memory?.usedJSHeapSize);
  clearInterval(killer);
  for (const undo of restore) undo();
  if (process.env.PROFILE_OUT) writeFileSync(process.env.PROFILE_OUT, JSON.stringify(profile));

  const stats = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const at = (share) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
    const mean = sorted.reduce((sum, value) => sum + value, 0) / (sorted.length || 1);
    return `n=${sorted.length} mean=${mean.toFixed(2)} p50=${at(0.5)?.toFixed(2)} p95=${at(0.95)?.toFixed(2)} max=${sorted.at(-1)?.toFixed(2)} ms`;
  };
  console.log('frame (main)   :', stats(frames));
  console.log('draw calls     :', (draws / frames.length).toFixed(0), 'per frame');
  console.log(
    'GPU objects    :',
    Object.keys(gpuAfter)
      .map((call) => call + ' +' + (gpuAfter[call] - gpuBefore[call]))
      .join(', '),
  );
  if (TRACE)
    for (const [stack, count] of Object.entries(await page.evaluate(() => window.__stacks))
      .sort((first, second) => second[1] - first[1])
      .slice(0, 4))
      console.log(`${TRACE} x${count}\n${stack}`);
  console.log('server advance :', stats(advances));
  console.log('server snapshot:', stats(snapshots));
  if (KILLS) console.log('insects killed :', killed);
  console.log('page heap      :', (heap / 1e6).toFixed(1), 'MB');

  // Self time per function, and total time under each function (inclusive).
  const byId = new Map(profile.nodes.map((node) => [node.id, node]));
  const parent = new Map();
  for (const node of profile.nodes)
    for (const child of node.children ?? []) parent.set(child, node.id);
  const selfTime = new Map(),
    totalTime = new Map();
  const label = (node) =>
    (node.callFrame.functionName || '(anonymous)') +
    ' ' +
    node.callFrame.url.split('/').pop() +
    ':' +
    node.callFrame.lineNumber;
  let all = 0;
  profile.samples.forEach((id, index) => {
    const delta = profile.timeDeltas[index] / 1000;
    all += delta;
    const leaf = byId.get(id);
    selfTime.set(label(leaf), (selfTime.get(label(leaf)) ?? 0) + delta);
    const seen = new Set();
    for (let at = id; at !== undefined; at = parent.get(at)) {
      const name = label(byId.get(at));
      if (seen.has(name)) continue;
      seen.add(name);
      totalTime.set(name, (totalTime.get(name) ?? 0) + delta);
    }
  });
  const print = (title, table) => {
    console.log('\n' + title);
    for (const [name, ms] of [...table].sort((a, b) => b[1] - a[1]).slice(0, TOP))
      console.log(
        ((ms / all) * 100).toFixed(1).padStart(5) +
          '%  ' +
          ms.toFixed(0).padStart(6) +
          ' ms  ' +
          name,
      );
  };
  print('SELF', selfTime);
  print('TOTAL', totalTime);
} finally {
  await browser.close();
  await app.close();
}
