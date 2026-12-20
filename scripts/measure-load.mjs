// Loading scenario (docs/performance.md): a Chromium with an empty cache opens the page and
// joins a room, ROUNDS times; prints the bytes transferred, the times to the home page and into
// the room, and what the page asked of WebGL meanwhile. PROFILE_OUT keeps the last CPU profile.
//   npx vite build && node scripts/measure-load.mjs
// Software WebGL: the times compare two builds on one machine.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { createGameServer } from '../src/app/server/index.js';
import { loadServerPhysics } from '../src/world/office/server/office.physics.ts';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require(
    process.env.PLAYWRIGHT_PATH || '/opt/node22/lib/node_modules/playwright',
  ));
}
// STUB_DRAWS=1: draw calls reach no rasteriser (software WebGL spends most of a frame there).
const STUB_DRAWS = !!process.env.STUB_DRAWS;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
await loadServerPhysics();
const app = await createGameServer({ webTransportPort: 24435 });
await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
const url = 'http://127.0.0.1:' + app.server.address().port + '/';
const browser = await chromium.launch();
try {
  for (let round = 0; round < Number(process.env.ROUNDS || 2); round++) {
    const context = await browser.newContext({ viewport: { width: 320, height: 240 } });
    const page = await context.newPage();
    page.on('pageerror', (error) => console.error('page error:', error.message));
    await page.addInitScript((stubbed) => {
      const gl = WebGL2RenderingContext.prototype;
      if (stubbed)
        for (const draw of [
          'drawElements',
          'drawArrays',
          'drawElementsInstanced',
          'drawArraysInstanced',
          'drawRangeElements',
        ])
          gl[draw] = () => {};
      window.__gl = {};
      for (const call of [
        'compileShader',
        'linkProgram',
        'getProgramParameter',
        'getShaderParameter',
        'texImage2D',
        'texSubImage2D',
        'bufferData',
        'getUniformLocation',
        'readPixels',
      ]) {
        const original = gl[call];
        window.__gl[call] = [0, 0];
        gl[call] = function (...args) {
          const started = performance.now();
          try {
            return original.apply(this, args);
          } finally {
            window.__gl[call][0]++;
            window.__gl[call][1] += performance.now() - started;
          }
        };
      }
    }, STUB_DRAWS);
    const session = await context.newCDPSession(page);
    await session.send('Performance.enable');
    await session.send('Profiler.enable');
    await session.send('Profiler.setSamplingInterval', { interval: 500 });
    await session.send('Profiler.start');
    const started = performance.now();
    await page.goto(url);
    await page.locator('#loading').waitFor({ state: 'detached', timeout: 180000 });
    const home = performance.now() - started;
    await page.fill('#name', 'Mesure');
    await page.fill('#code', 'CHARGE' + round);
    const clicked = performance.now();
    await page.click('#join');
    while (!/^● /.test((await page.textContent('#net'))?.trim() || '')) await sleep(20);
    const joined = performance.now() - clicked;
    await sleep(1500);
    const { profile } = await session.send('Profiler.stop');
    if (process.env.PROFILE_OUT) writeFileSync(process.env.PROFILE_OUT, JSON.stringify(profile));
    const resources = await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .map((entry) => [entry.name.split('/').pop(), entry.transferSize, entry.decodedBodySize])
        .sort((first, second) => second[2] - first[2])
        .slice(0, 6),
    );
    const totals = await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .reduce(
          (sum, entry) => [sum[0] + entry.transferSize, sum[1] + entry.decodedBodySize],
          [0, 0],
        ),
    );
    console.log('transferred', totals[0], 'decoded', totals[1]);
    console.log(
      Object.entries(await page.evaluate(() => window.__gl))
        .map(([call, [count, spent]]) => `${call} ${count}× ${spent.toFixed(0)} ms`)
        .join(', '),
    );
    const { metrics } = await session.send('Performance.getMetrics');
    console.log(
      metrics
        .filter((metric) => /Duration/.test(metric.name))
        .map((metric) => `${metric.name} ${(metric.value * 1000).toFixed(0)}`)
        .join(', '),
    );
    const heap = await page.evaluate(() => performance.memory.usedJSHeapSize / 1e6);
    console.log(
      `round ${round}: home ${home.toFixed(0)} ms, join ${joined.toFixed(0)} ms, heap ${heap.toFixed(0)} MB`,
    );
    if (!round) console.log(resources.map((row) => row.join(' ')).join('\n'));
    await context.close();
  }
} finally {
  await browser.close();
  process.exit(0);
}
