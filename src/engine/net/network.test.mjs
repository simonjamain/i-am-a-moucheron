import '../../../scripts/normal-dossiers.mjs';
import assert from 'node:assert/strict';
import { MotionTrack, validMotion } from './network.ts';
const motion = (x = 0) => ({
  p: [x, 16, 0],
  q: [0, 0, 0, 1],
  v: [10, 0, 0],
  hp: 100,
  wing: 1,
  engine: 1,
  fire: false,
  soul: null,
});
assert.equal(validMotion(motion()), true);
assert.equal(validMotion({ ...motion(), q: [0, 0, 0, 0] }), false);
assert.equal(validMotion({ ...motion(), p: [NaN, 0, 0] }), false);
const track = new MotionTrack();
track.push(motion(0), 0, 1, 'relay');
track.push(motion(1), 100, 2, 'relay');
assert.equal(track.sample(150).p[0], 0.5);
assert.equal(track.push(motion(99), 200, 1, 'relay'), false);
assert.equal(track.sample(1000).p[0], 2.5, 'prediction stops after 150 ms');
track.push(motion(50), 200, 3, 'relay');
assert.equal(track.samples.length, 1, 'teleport does not sweep through the room');
track.push(motion(2), 300, 1000, 'snapshot');
assert.equal(track.source, 'snapshot');
assert.equal(track.samples.length, 1, 'fallback resets the motion timeline');
const rotation = new MotionTrack();
rotation.push(motion(), 0, 1, 'relay');
rotation.push({ ...motion(1), q: [0, 1, 0, 0] }, 100, 2, 'relay');
assert.ok(Math.abs(rotation.sample(150).q[1] - Math.SQRT1_2) < 0.0001);
const soul = new MotionTrack();
soul.push({ ...motion(), soul: { x: 0, z: 4, vx: 1, vz: 0, face: Math.PI - 0.1 } }, 0, 1, 'relay');
soul.push(
  { ...motion(), soul: { x: 1, z: 4, vx: 1, vz: 0, face: -Math.PI + 0.1 } },
  100,
  2,
  'relay',
);
assert.ok(Math.abs(soul.sample(150).soul.face - Math.PI) < 0.0001);

// Sparse 4 Hz positions rendered at 60 Hz: compare visible step size after warm-up.
const sparse = new MotionTrack();
let last = 0,
  held = 0,
  lastHeld = 0,
  maxStep = 0,
  maxHeldStep = 0;
for (let frame = 0; frame <= 120; frame++) {
  const ms = (frame * 1000) / 60;
  if (frame % 15 === 0) {
    held = ms / 100;
    sparse.push(motion(held), ms, frame + 1, 'snapshot');
  }
  const displayed = sparse.sample(ms).p[0];
  if (frame > 30) {
    maxStep = Math.max(maxStep, Math.abs(displayed - last));
    maxHeldStep = Math.max(maxHeldStep, Math.abs(held - lastHeld));
  }
  last = displayed;
  lastHeld = held;
}
assert.ok(maxStep < 0.18 && maxHeldStep > 2.4, 'interpolation removes 250 ms position jumps');
console.log(
  `Motion simulation: max frame step ${maxHeldStep.toFixed(2)} → ${maxStep.toFixed(2)} units (10 units/s, 4 Hz samples, 60 Hz render; not an internet latency benchmark).`,
);

console.log(
  'PASS: jitter interpolation, quaternion rotation, bounded prediction, teleports, soul motion.',
);
const groundTrack = new MotionTrack(),
  groundState = (x) => ({
    ...motion(),
    ground: { scene: 'base', epoch: 'ground-e', body: { id: 1, x, z: 4, vx: 2, vz: 0, face: 0 } },
  });
assert.equal(validMotion(groundState(1)), true);
assert.equal(
  validMotion({
    ...groundState(1),
    ground: { scene: 'base', epoch: 'ground-e', body: { x: NaN } },
  }),
  false,
);
groundTrack.push(groundState(0), 0, 1, 'relay');
groundTrack.push(groundState(2), 100, 2, 'relay');
assert.equal(groundTrack.sample(150).ground.body.x, 1);
assert.equal(groundTrack.sample(1000).ground.body.x, 2.3);
console.log('PASS: ground body validation, interpolation and bounded relay extrapolation');
