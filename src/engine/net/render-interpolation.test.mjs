// The frame loop of src/app/client/client.ts (fixed 1/120 s steps from an accumulator) against screens of
// several refresh rates, with and without jitter: how evenly a vehicle moving at constant speed
// advances from one displayed frame to the next, and whether it ever steps back.
import assert from 'node:assert/strict';
import { RenderInterpolation, blend } from './render-interpolation.ts';

const STEP = 1 / 120;
const SPEED = 60; // units per second
function simulate(refreshHertz, { jitter = 0, interpolate, seconds = 20, seed = 7 }) {
  let rnd = seed;
  const random = () => ((rnd = (rnd * 1664525 + 1013904223) % 4294967296) / 4294967296) * 2 - 1;
  const body = { x: 0, q: [0, 0, 0, 1] };
  const target = {
    read: () => [body.x, 0, 0, ...body.q],
    write: (pose) => {
      body.x = pose[0];
      body.q = [pose[3], pose[4], pose[5], pose[6]];
    },
  };
  const view = new RenderInterpolation();
  let backlogSeconds = 0,
    now = 0;
  const shown = [];
  const frames = [];
  while (now < seconds) {
    const deltaSeconds = Math.max(0.001, 1 / refreshHertz + (jitter * random()) / refreshHertz);
    now += deltaSeconds;
    backlogSeconds += Math.min(deltaSeconds, 0.25);
    if (interpolate) view.restore(target);
    while (backlogSeconds >= STEP) {
      if (interpolate) view.step(target, () => (body.x += SPEED * STEP));
      else body.x += SPEED * STEP;
      backlogSeconds -= STEP;
    }
    if (interpolate) view.show(target, backlogSeconds / STEP);
    shown.push(body.x);
    frames.push(deltaSeconds);
  }
  // Advance per frame relative to what the clock says it should be.
  const ratios = [];
  let back = 0;
  for (let frame = 5; frame < shown.length; frame++) {
    const advance = shown[frame] - shown[frame - 1];
    if (advance < 0) back++;
    ratios.push(advance / (SPEED * frames[frame]));
  }
  const mean = ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length;
  const spread = Math.sqrt(
    ratios.reduce((sum, ratio) => sum + (ratio - mean) ** 2, 0) / ratios.length,
  );
  return { spread, back, worst: Math.max(...ratios.map((ratio) => Math.abs(ratio - 1))) };
}

const rows = [];
for (const refreshHertz of [60, 75, 90, 120, 144, 165]) {
  for (const jitter of [0, 0.3]) {
    const raw = simulate(refreshHertz, { jitter, interpolate: false }),
      smooth = simulate(refreshHertz, { jitter, interpolate: true });
    rows.push([refreshHertz, jitter, raw.spread, smooth.spread, raw.worst, smooth.worst]);
    assert.equal(smooth.back, 0, `${refreshHertz} Hz: never steps back`);
    // On a 120 Hz-multiple screen without jitter the steps already line up: no worse than before.
    assert.ok(smooth.spread <= raw.spread + 1e-6, `${refreshHertz} Hz jitter ${jitter}: not worse`);
    if (refreshHertz === 75 || refreshHertz === 144 || refreshHertz === 165 || jitter > 0)
      assert.ok(
        smooth.spread < 0.5 * raw.spread + 1e-6,
        `${refreshHertz} Hz jitter ${jitter}: at least twice as even (${raw.spread.toFixed(3)} → ${smooth.spread.toFixed(3)})`,
      );
  }
}
console.log('Hz  jitter  spread before → after   worst before → after');
for (const [refreshHertz, jitter, spreadBefore, spreadAfter, worstBefore, worstAfter] of rows)
  console.log(
    String(refreshHertz).padEnd(4),
    String(jitter).padEnd(7),
    spreadBefore.toFixed(3),
    '→',
    spreadAfter.toFixed(3),
    '      ',
    worstBefore.toFixed(2),
    '→',
    worstAfter.toFixed(2),
  );

// Blending: shortest rotation, unit quaternion, endpoints exact; a moved vehicle is not blended.
{
  const from = [0, 0, 0, 0, 0, 0, 1],
    to = [10, 0, 0, 0, 0, Math.sin(0.5), Math.cos(0.5)];
  assert.deepEqual(blend(from, to, 0).slice(0, 3), [0, 0, 0]);
  assert.deepEqual(blend(from, to, 1).slice(0, 3), [10, 0, 0]);
  const mid = blend(from, [10, 0, 0, 0, 0, -Math.sin(0.5), -Math.cos(0.5)], 0.5);
  assert.ok(Math.abs(Math.hypot(...mid.slice(3)) - 1) < 1e-9, 'unit quaternion');
  assert.ok(Math.abs(mid[5]) < 0.3, 'the opposite sign is the same rotation: short way round');
  const body = { pose: [0, 0, 0, 0, 0, 0, 1] };
  const target = { read: () => [...body.pose], write: (pose) => (body.pose = [...pose]) };
  const view = new RenderInterpolation();
  view.step(target, () => (body.pose = [1, 0, 0, 0, 0, 0, 1]));
  view.step(target, () => (body.pose = [2, 0, 0, 0, 0, 0, 1]));
  view.show(target, 0.5);
  assert.equal(body.pose[0], 1.5, 'half way between the last two steps');
  view.restore(target);
  assert.equal(body.pose[0], 2, 'the stepped pose is back for the next step');
  view.show(target, 0.5);
  body.pose = [500, 0, 0, 0, 0, 0, 1]; // something teleports the vehicle between frames
  view.restore(target);
  assert.equal(body.pose[0], 500, 'a moved vehicle is left where it is');
  view.step(target, () => (body.pose = [5000, 0, 0, 0, 0, 0, 1]));
  view.show(target, 0.5);
  assert.equal(body.pose[0], 5000, 'a teleport is not blended');
}
console.log('test-render-interpolation ok');
