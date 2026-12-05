// A vehicle moving at constant speed whose displayed target changes source: the pilot's
// delayed stream, then the server's latest snapshot (the pilot got out), then the stream again
// (someone boards). The old display chased the target with lerp(1 − e^(−24·dt)).
import assert from 'node:assert/strict';
import { PoseSmoother } from './pose-smoother.ts';

const SPEED = 40,
  DELAY = 0.16,
  SNAPSHOT = 0.1;
const truth = (time) => SPEED * time;
function run(hz, smoother) {
  const dt = 1 / hz;
  let shown = null;
  const advances = [];
  for (let time = 0; time < 8; time += dt) {
    const phase = Math.floor(time / 2) % 2; // 0: stream (delayed), 1: snapshot (latest, 10 Hz)
    let raw;
    if (phase === 0) raw = truth(time - DELAY);
    else {
      const sent = Math.floor(time / SNAPSHOT) * SNAPSHOT; // the last snapshot's time
      raw = truth(sent) + SPEED * (time - sent); // extrapolated by its age
    }
    let next;
    if (smoother === 'lerp') {
      next = shown === null ? raw : shown + (raw - shown) * (1 - Math.exp(-24 * dt));
    } else next = smoother.update([raw, 0, 0], [SPEED, 0, 0], dt)[0];
    if (shown !== null && time > 1) advances.push((next - shown) / (SPEED * dt));
    shown = next;
  }
  return {
    back: advances.filter((advance) => advance < 0).length,
    worst: Math.max(...advances.map((advance) => Math.abs(advance - 1))),
    min: Math.min(...advances),
  };
}
for (const hz of [60, 144]) {
  const old = run(hz, 'lerp'),
    now = run(hz, new PoseSmoother());
  console.log(
    `${hz} Hz  backward frames ${old.back} → ${now.back}   slowest frame ${old.min.toFixed(2)} → ${now.min.toFixed(2)}   worst deviation ${old.worst.toFixed(2)} → ${now.worst.toFixed(2)}`,
  );
  assert.ok(old.back > 0, hz + ' Hz: the old display slides backwards at the source change');
  assert.equal(now.back, 0, hz + ' Hz: the new one never goes backwards');
  assert.ok(now.min > 0.4, hz + ' Hz: and does not stall either');
}
// Steady state: no lag at all from one frame time to another.
{
  const smoother = new PoseSmoother();
  let last = 0,
    time = 0;
  for (let frame = 0; frame < 200; frame++) {
    const dt = frame % 7 === 0 ? 0.1 : 1 / 60;
    time += dt;
    last = smoother.update([truth(time), 0, 0], [SPEED, 0, 0], dt)[0] - truth(time);
  }
  assert.ok(Math.abs(last) < 1e-6, 'no lag when the target is continuous');
}
// A vehicle at rest corrected by a snapshot glides to it, whatever its direction.
{
  const smoother = new PoseSmoother();
  smoother.update([0, 0, 0], [0, 0, 0], 1 / 60);
  let position = [0, 0, 0];
  for (let frame = 0; frame < 120; frame++)
    position = smoother.update([3, 0, 0], [0, 0, 0], 1 / 60);
  assert.ok(Math.abs(position[0] - 3) < 0.05, 'converges on a stationary target');
  smoother.reset();
  assert.deepEqual(smoother.update([9, 9, 9], [0, 0, 0], 1 / 60), [9, 9, 9], 'reset: no blending');
}
console.log('test-pose-smoother ok');
