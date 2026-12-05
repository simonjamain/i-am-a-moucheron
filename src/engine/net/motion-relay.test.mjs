// Server relay of the players' motion (src/engine/net/motion-relay.ts): key frames every second and when a
// player joins, deltas in between, encoded once per room; a receiver that loses packets still
// rebuilds every state it gets. Also measures the downlink volume of a 50-player room.
import assert from 'node:assert/strict';
import { KEY_FRAME_MS, MotionRelay } from './motion-relay.ts';
import {
  decodeMotionBatch,
  encodeMotionBatch,
  encodeMotionState,
  mergeMotion,
} from './motion-wire.ts';

// Same state at the wire's precision (float32, int16 quaternions), whatever the order of keys.
const close = (actual, expected, label) => {
  const near = (x, y, path) => {
    if (typeof x === 'number' && typeof y === 'number')
      return assert.ok(Math.abs(x - y) < 1e-3, `${label}: ${path} ${x} vs ${y}`);
    if (Array.isArray(x) && Array.isArray(y)) {
      assert.equal(x.length, y.length, `${label}: ${path} length`);
      return x.forEach((item, itemIndex) => near(item, y[itemIndex], `${path}[${itemIndex}]`));
    }
    if (x && y && typeof x === 'object' && typeof y === 'object') {
      const keys = (object) =>
        Object.keys(object)
          .filter((key) => object[key] !== undefined)
          .sort();
      assert.deepEqual(keys(x), keys(y), `${label}: ${path} keys`);
      return keys(x).forEach((key) => near(x[key], y[key], `${path}.${key}`));
    }
    assert.equal(x ?? null, y ?? null, `${label}: ${path}`);
  };
  near(actual, expected, 'state');
};
let seed = 3;
const random = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () =>
    Math.floor(random() * 16).toString(16),
  );

// A pilot flying and a walker, moving every tick; their other fields stay (vehicle, seat, aim…).
const pilot = (time, vehicle) => ({
  p: [Math.sin(time), 2 + time * 0.01, Math.cos(time)],
  q: [0, Math.sin(time / 2), 0, Math.cos(time / 2)],
  v: [Math.cos(time), 0.1, -Math.sin(time)],
  hp: 100,
  type: 'fighter',
  collective: 0,
  rotorPower: 1,
  wing: 0,
  engine: 1,
  fire: false,
  rounds: 0,
  vehicle,
  seat: 'pilot',
  soul: null,
  landed: false,
  gas: 0.8,
  trailerAngle: 0,
  trailerPitch: 0,
  steer: 0,
  omega: [0.1, 0.2, 0],
  turret: 0,
  turretDirection: [0, 0, -1],
  ground: null,
});
const walker = (time, epoch) => ({
  ...pilot(time, null),
  type: undefined,
  seat: null,
  engine: 0,
  gas: 0,
  landed: true,
  ground: {
    scene: 'base',
    epoch,
    body: {
      id: 3,
      x: time,
      z: -time,
      vx: 1,
      vz: -1,
      face: time / 10,
      served: 0,
      queueTicket: 0,
      input: { x: 0, z: 1 },
      gone: false,
      y: 0,
      vy: 0,
      parachute: false,
      grounded: true,
    },
  },
});

// A receiver: keeps each peer's key frame, rebuilds the states (src/engine/net/udp-client.ts).
const receiver = () => {
  const keys = new Map(),
    states = new Map();
  let skipped = 0;
  return {
    states,
    get skipped() {
      return skipped;
    },
    take(chunks) {
      for (const chunk of chunks)
        for (const entry of decodeMotionBatch(chunk).entries) {
          if (entry.key) keys.set(entry.peer, { id: entry.keyId, state: entry.state });
          const key = keys.get(entry.peer);
          if (!entry.key && key?.id !== entry.keyId) {
            skipped++;
            continue;
          }
          states.set(entry.peer, entry.key ? entry.state : mergeMotion(key.state, entry.state));
        }
    },
  };
};

// 1. Key frames every KEY_FRAME_MS, deltas in between, rebuilt exactly (float32 precision).
{
  const relay = new MotionRelay(),
    peer = 7,
    vehicle = uuid(),
    rx = receiver(),
    kinds = [];
  for (let time = 0; time <= 2000; time += 50) {
    const state = pilot(time / 1000, vehicle);
    relay.push('R', { peer, seq: time, at: time, state });
    const chunks = relay.flush(time).get('R');
    kinds.push(decodeMotionBatch(chunks[0]).entries[0].key);
    rx.take(chunks);
    close(rx.states.get(peer), state, `rebuilt at ${time} ms`);
  }
  assert.deepEqual(
    kinds.flatMap((key, sampleIndex) => (key ? [sampleIndex * 50] : [])),
    [0, KEY_FRAME_MS, 2 * KEY_FRAME_MS],
    'one key frame per second',
  );
}

// 2. Losses: a lost delta is repaired by the next one (deltas are cumulative); a lost key frame
// leaves its deltas waiting, never applied on the wrong base.
{
  const relay = new MotionRelay(),
    peer = 7,
    vehicle = uuid(),
    rx = receiver();
  let lastApplied = null;
  for (let time = 0; time <= 5000; time += 50) {
    const state = pilot(time / 1000, vehicle);
    relay.push('R', { peer, seq: time, at: time, state });
    const chunks = relay.flush(time).get('R');
    const lost = random() < 0.2;
    if (lost) continue;
    const before = rx.skipped;
    rx.take(chunks);
    if (rx.skipped === before) lastApplied = state;
    close(rx.states.get(peer), lastApplied, `at ${time} ms`);
  }
  assert.ok(lastApplied, 'states were applied despite 20 % loss');
}

// 3. A player joins: every peer goes whole at the next flush, whatever its key frame's age.
{
  const relay = new MotionRelay(),
    peer = 7,
    vehicle = uuid();
  relay.push('R', { peer, seq: 0, at: 0, state: pilot(0, vehicle) });
  relay.flush(0);
  relay.push('R', { peer, seq: 1, at: 50, state: pilot(0.05, vehicle) });
  relay.rekey('R');
  const [entry] = decodeMotionBatch(relay.flush(50).get('R')[0]).entries;
  assert.ok(entry.key, 'a newcomer receives key frames at once');
  const newcomer = receiver();
  newcomer.take([
    encodeMotionBatch(50, [{ ...entry, at: 50, bytes: encodeMotionState(entry.state) }])[0],
  ]);
  assert.ok(newcomer.states.has(peer));
}

// 4. Downlink volume of a 50-player room (half flying, half on foot), 20 flushes a second, with
// key frames and deltas versus every state whole (the former batches).
{
  const players = Array.from({ length: 50 }, (_, playerIndex) => ({
    peer: playerIndex + 1,
    vehicle: uuid(),
    epoch: uuid(),
    flying: playerIndex % 2 === 0,
  }));
  const relay = new MotionRelay();
  let deltaBytes = 0,
    wholeBytes = 0;
  for (let time = 0; time < 5000; time += 50) {
    const entries = [];
    for (const [playerIndex, player] of players.entries()) {
      const phase = time / 1000 + playerIndex;
      const state = player.flying ? pilot(phase, player.vehicle) : walker(phase, player.epoch);
      relay.push('R', { peer: player.peer, seq: time, at: time, state });
      entries.push({
        peer: player.peer,
        seq: time,
        at: time,
        key: true,
        keyId: 0,
        bytes: encodeMotionState(state),
      });
    }
    deltaBytes += relay
      .flush(time)
      .get('R')
      .reduce((sum, chunk) => sum + chunk.length, 0);
    wholeBytes += encodeMotionBatch(time, entries).reduce((sum, chunk) => sum + chunk.length, 0);
  }
  const perClient = (bytes) => bytes / 5 / 1024;
  console.log(
    `Motion relay: 50 players, per client ${perClient(wholeBytes).toFixed(1)} KiB/s whole -> ` +
      `${perClient(deltaBytes).toFixed(1)} KiB/s with key frames and deltas ` +
      `(${(wholeBytes / deltaBytes).toFixed(2)}x)`,
  );
  assert.ok(deltaBytes * 1.5 < wholeBytes, 'deltas cut the downlink by a third at least');
}
console.log('test-motion-relay ok');
