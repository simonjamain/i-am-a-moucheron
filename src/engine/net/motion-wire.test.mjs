import assert from 'node:assert/strict';
import { validMotion } from './network.ts';
import {
  decodeMotionBatch,
  decodeMotionState,
  encodeMotionBatch,
  encodeMotionState,
  mergeMotion,
  motionDelta,
  MOTION_BATCH_BYTES,
} from './motion-wire.ts';

const json = (value) => JSON.parse(JSON.stringify(value));
let seed = 7;
const random = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
const randomOffset = (scale = 10) => (random() - 0.5) * scale;
const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () =>
    Math.floor(random() * 16).toString(16),
  );
const angle = randomOffset(6);
const foot = () => ({
  p: [randomOffset(), randomOffset(), randomOffset()],
  q: [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)],
  v: [randomOffset(), 0, randomOffset()],
  hp: 100,
  type: undefined,
  collective: 0,
  rotorPower: 1,
  wing: 1,
  engine: 1,
  fire: false,
  vehicle: null,
  seat: null,
  soul: null,
  landed: false,
  gas: 0.65,
  trailerAngle: 0,
  trailerPitch: 0,
  steer: 0,
  omega: [0, 0, 0],
  turret: -1,
  turretDirection: [randomOffset(1), randomOffset(1), randomOffset(1)],
  aimPoint: undefined,
  ground: {
    scene: 'base',
    epoch: uuid(),
    body: {
      id: 3,
      x: randomOffset(50),
      z: randomOffset(50),
      vx: randomOffset(),
      vz: randomOffset(),
      face: randomOffset(6),
      served: 1794205811325,
      queueTicket: 4,
      input: { x: 0, z: 1 },
      gone: false,
      y: null,
      vy: 0,
      parachute: false,
      grounded: true,
    },
  },
});
const fly = () => ({
  ...foot(),
  type: 'helicopter',
  hp: 187.25,
  vehicle: uuid(),
  seat: 'copilot',
  ground: null,
  fire: true,
  gas: 0.4321234,
  collective: -0.33,
  omega: [randomOffset(1), randomOffset(1), randomOffset(1)],
  aimPoint: [randomOffset(), randomOffset(), randomOffset()],
  extraFromNewerClient: { any: ['value', 1] },
});
const soul = () => ({
  ...foot(),
  ground: null,
  soul: { x: 1.5, z: 30, vx: 0.2, vz: -1, face: 0.4 },
});
// Compare with float32 tolerance; everything else exact.
function close(actual, expected, path = 'state') {
  if (typeof expected === 'number' && typeof actual === 'number') {
    const tolerance = Number.isInteger(expected)
      ? 0
      : Math.max(1e-6, Math.abs(expected) * 1e-6) + 5e-5;
    assert.ok(Math.abs(actual - expected) <= tolerance, path + ': ' + actual + ' vs ' + expected);
    return;
  }
  if (expected && typeof expected === 'object') {
    assert.equal(typeof actual, 'object', path);
    assert.deepEqual(
      Object.keys(actual ?? {}).sort(),
      Object.keys(expected).sort(),
      path + ' keys',
    );
    for (const key of Object.keys(expected)) close(actual[key], expected[key], path + '.' + key);
    return;
  }
  assert.deepEqual(actual, expected, path);
}
const sizes = {};
for (const [name, make] of Object.entries({ foot, fly, soul }))
  for (let round = 0; round < 300; round++) {
    const state = make();
    const bytes = encodeMotionState(state);
    const decoded = decodeMotionState(bytes);
    close(decoded, json(state));
    assert.equal(validMotion(decoded), validMotion(state), name + ' validity preserved');
    sizes[name] = [bytes.length, JSON.stringify(state).length];
  }
// Exact values where they matter: IDs, timestamps, integer counters, strings.
const exact = decodeMotionState(encodeMotionState(foot()));
assert.ok(Number.isInteger(exact.ground.body.served));
const fl = fly();
const flown = decodeMotionState(encodeMotionState(fl));
assert.equal(flown.vehicle, fl.vehicle, 'UUIDs are exact');
assert.equal(flown.seat, 'copilot');
assert.deepEqual(flown.extraFromNewerClient, fl.extraFromNewerClient, 'unknown fields survive');
// Values a codec does not accept travel in the JSON rest, unchanged.
const odd = decodeMotionState(
  encodeMotionState({
    ...foot(),
    wing: 0.5,
    q: [0, 0, 0, 1],
    p: [1, NaN, 2],
    seat: 'x'.repeat(300),
  }),
);
assert.equal(odd.wing, 0.5);
assert.deepEqual(odd.p, [1, null, 2], 'NaN becomes null as in JSON');
assert.equal(odd.seat.length, 300);
// Batches: shared bytes, split below the UDP payload size, ages and order kept.
const entries = Array.from({ length: 49 }, (_, entryIndex) => {
  const state = entryIndex % 2 ? fly() : foot();
  return {
    peer: 1 + entryIndex * 1337,
    seq: 1000 + entryIndex,
    captured: entryIndex % 2 ? 123456.7 + entryIndex : undefined,
    at: 5000 - entryIndex,
    key: entryIndex % 3 === 0,
    keyId: entryIndex,
    bytes: encodeMotionState(state),
    state,
  };
});
const chunks = encodeMotionBatch(5000, entries);
assert.ok(chunks.length > 1);
assert.ok(
  chunks.every((chunk) => chunk.length <= MOTION_BATCH_BYTES),
  'chunks fit the UDP payload',
);
const received = chunks.flatMap((chunk) => decodeMotionBatch(chunk.buffer.slice(0)).entries);
assert.equal(received.length, 49);
received.forEach((entry, entryIndex) => {
  assert.equal(entry.peer, entries[entryIndex].peer, 'motion index on 2 bytes');
  assert.equal(
    entry.captured,
    entries[entryIndex].captured === undefined ? null : Math.round(entries[entryIndex].captured),
    'capture time in whole ms',
  );
  assert.equal(entry.seq, entries[entryIndex].seq);
  assert.equal(entry.age, entryIndex);
  close(entry.state, json(entries[entryIndex].state));
});
assert.equal(decodeMotionBatch(Buffer.from(chunks[0])).time, 5000, 'Node buffers decode too');
// Malformed packets are rejected, never partially applied.
for (const bad of [new Uint8Array([0x4d]), new Uint8Array([1, 2, 3]), chunks[0].slice(0, -3)])
  assert.throws(() => decodeMotionBatch(bad), RangeError);
// Key frames and deltas: a delta holds only what differs from its key frame, nested objects
// field by field, removed fields as null; merging it back gives the state.
{
  const key = foot();
  assert.deepEqual(motionDelta(key, key), {}, 'unchanged: empty delta');
  const moved = json(key);
  moved.p = [1, 2, 3];
  moved.ground.body.x = 7;
  moved.ground.body.face = 0.5;
  const delta = motionDelta(key, moved);
  assert.deepEqual(Object.keys(delta).sort(), ['ground', 'p']);
  assert.deepEqual(delta.ground, { body: { x: 7, face: 0.5 } }, 'nested: only changed fields');
  close(json(mergeMotion(key, delta)), json(moved));
  // Through the wire: the merged state is the state (float32 precision).
  close(json(mergeMotion(key, decodeMotionState(encodeMotionState(delta)))), json(moved));
  // Boarding: the ground body goes, the vehicle comes.
  const aboard = { ...fly(), ground: null };
  const boarding = motionDelta(key, aboard);
  assert.equal(boarding.ground, null, 'a removed field goes as null');
  const merged = mergeMotion(key, decodeMotionState(encodeMotionState(boarding)));
  assert.ok(!merged.ground && validMotion(merged), 'the merged state is valid');
  // A pilot's delta is far smaller than its state: the vehicle id, type, seat, aim do not move.
  const flying = fly(),
    next = json(flying);
  next.p = [next.p[0] + 0.1, next.p[1], next.p[2]];
  next.q = [0, 0.1, 0, Math.sqrt(1 - 0.01)];
  next.v = [1, 2, 3];
  const whole = encodeMotionState(next).length,
    part = encodeMotionState(motionDelta(flying, next)).length;
  assert.ok(part * 2 < whole, `pilot delta ${part} B, whole state ${whole} B`);
}
const jsonBatch = entries.reduce(
  (sum, entry) =>
    sum + JSON.stringify({ v: 1, peer: entry.peer, seq: entry.seq, state: entry.state }).length,
  0,
);
const binaryBatch = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
console.log(
  'Motion wire: exact IDs/timestamps, float32 motion, rest JSON; sizes ' +
    JSON.stringify(sizes) +
    '; 49 peers ' +
    jsonBatch +
    ' B JSON in 49 messages -> ' +
    binaryBatch +
    ' B in ' +
    chunks.length +
    ' messages',
);
