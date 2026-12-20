import assert from 'node:assert/strict';
import test from 'node:test';
import { Decoder, Encoder } from '@colyseus/schema';
import { RoomView, RoomViewReader, newRoomView, writeRoomView } from './room-view.ts';

const pilot = (x) => ({
  id: 'pilot-1',
  name: 'Ada',
  mode: 'air',
  state: {
    p: [x, 2, 3],
    q: [0, 0, 0, 1],
    v: [0.5, 0, 0],
    hp: 80,
    fire: true,
    wing: 1,
    engine: 1,
    vehicle: 'plane-1',
    seat: 'pilot',
    ground: {
      scene: 'base',
      epoch: 'e1',
      body: { id: 4, x: 1, z: 2, vx: 0, vz: 0, face: 0.5, input: { x: 1, z: 0 } },
    },
  },
  post: { turret: 2, boarding: null, equipmentBoarding: null, walkSpawn: null, spawnMessage: null },
});
const state = (x, extra = {}) => ({
  code: 'ROOM',
  wave: 2,
  phase: 'combat',
  now: 1000 + x,
  sentAt: 1000 + x,
  pilots: [pilot(x)],
  vehicles: [],
  groundAgents: { 3: { p: [1, 2], dir: [-0.6, 0.8] } },
  damage: [],
  ...extra,
});

// A client decodes what the server's encoder sends: the full state on joining, then patches
// that carry only what changed.
function link() {
  const view = newRoomView(),
    encoder = new Encoder(view),
    decoder = new Decoder(new RoomView()),
    reader = new RoomViewReader();
  return {
    view,
    join: () => decoder.decode(encoder.encodeAll()),
    /** Sends what changed; returns its size in bytes. */
    patch() {
      const bytes = encoder.encode();
      decoder.decode(bytes);
      encoder.discardChanges();
      return bytes.length;
    },
    read: () => reader.read(decoder.state),
  };
}

test('a client reads back the room the server wrote, motion and records together', () => {
  const connection = link();
  writeRoomView(connection.view, state(1), [{ type: 'fly', hp: 3 }], 'w2');
  connection.join();
  const snapshot = connection.read();
  assert.equal(snapshot.code, 'ROOM');
  assert.equal(snapshot.phase, 'combat');
  assert.equal(snapshot.now, 1001);
  assert.deepEqual(snapshot.roster, [{ type: 'fly', hp: 3 }]);
  const [received] = snapshot.pilots;
  assert.equal(received.name, 'Ada');
  assert.deepEqual(received.state.p, [1, 2, 3]);
  assert.equal(received.state.fire, true);
  assert.equal(received.state.vehicle, 'plane-1');
  assert.equal(received.post.turret, 2);
  assert.deepEqual(received.state.ground.body.input, { x: 1, z: 0 });
  // A ground insect's heading travels as an angle: the same direction within 0.0001.
  assert.deepEqual(snapshot.groundAgents[3].p, [1, 2]);
  assert.ok(Math.abs(snapshot.groundAgents[3].dir[0] + 0.6) < 1e-4);
  assert.ok(Math.abs(snapshot.groundAgents[3].dir[1] - 0.8) < 1e-4);
});

test('motion moves in patches; a grown roster only adds its new insects', () => {
  const connection = link();
  writeRoomView(connection.view, state(1), [{ type: 'fly' }], 'w2');
  connection.join();
  const first = connection.read();
  writeRoomView(connection.view, state(5), [{ type: 'fly' }, { type: 'wasp' }], 'w2');
  connection.patch();
  const second = connection.read();
  assert.deepEqual(second.pilots[0].state.p, [5, 2, 3]);
  assert.deepEqual(second.roster, [{ type: 'fly' }, { type: 'wasp' }]);
  assert.notEqual(second.roster, first.roster);
  writeRoomView(connection.view, state(6, { wave: 3 }), [{ type: 'moth' }], 'w3');
  connection.patch();
  assert.deepEqual(connection.read().roster, [{ type: 'moth' }]);
});

test('the roster a state carries is sent once, insect by insect', () => {
  const connection = link();
  const roster = Array.from({ length: 500 }, (_, id) => ({ id, type: 'fly', hp: 3, route: 4 }));
  writeRoomView(connection.view, state(1, { roster }), roster, 'w2');
  connection.join();
  connection.patch();
  // An insect's offspring joins the wave: the patch holds the newcomer, not the 500 others.
  const grown = [...roster, { id: 500, type: 'spiderling', hp: 1, route: 4 }];
  writeRoomView(connection.view, state(1, { roster: grown }), grown, 'w2');
  assert.ok(connection.patch() < 200);
  assert.deepEqual(connection.read().roster, grown);
});

test('a pilot who left the room leaves the view', () => {
  const connection = link();
  writeRoomView(connection.view, state(1), [], 'w2');
  connection.join();
  writeRoomView(connection.view, state(2, { pilots: [] }), [], 'w2');
  connection.patch();
  assert.deepEqual(connection.read().pilots, []);
});

const arena = (time, queue) => ({
  epoch: 'e1',
  time,
  revision: time,
  events: [],
  eventSeq: 0,
  bodies: [],
  queue,
});
const row = (id, served = 0) => [id, '1:' + id, 'midge', id, 3, 3, served];
const vehicle = (revision) => ({
  id: 'plane-1',
  type: 'fighter',
  state: { p: [0, 0, 0], hp: 100 },
  supplies: { fuel: 300, ammo: { pilot: 500 }, revision },
});

test('a long queue costs a patch only the rows that changed', () => {
  const connection = link();
  const queue = Array.from({ length: 500 }, (_, index) => row(index + 1));
  writeRoomView(connection.view, state(1, { arena: arena(10, queue) }), [], 'w2');
  connection.join();
  connection.patch();
  const first = connection.read();
  assert.deepEqual(first.arena.queue, queue);
  assert.equal(first.arena.time, 10);
  assert.equal(first.arena.revision, 10);
  // The first soul is being served, the second left, a new one came: the others stay the very
  // rows the client already holds.
  const next = [row(1, 500), ...queue.slice(2).map((kept) => [...kept]), row(501)];
  writeRoomView(connection.view, state(1, { arena: arena(60, next) }), [], 'w2');
  const patch = connection.patch();
  assert.ok(patch < 400, `the patch carries three rows, not the queue (${patch} bytes)`);
  const second = connection.read();
  assert.deepEqual(
    second.arena.queue.toSorted((before, after) => before[0] - after[0]),
    next,
  );
  assert.equal(second.arena.time, 60);
  const held = new Map(first.arena.queue.map((known) => [known[0], known]));
  for (const received of second.arena.queue)
    if (received[0] > 1 && received[0] <= 500) assert.equal(received, held.get(received[0]));
});

test('what changes at every step travels as a number, not with its record', () => {
  const connection = link();
  const still = (now, seen, revision) => ({
    ...state(1, {
      now,
      pilots: [{ ...pilot(1), seen }],
      vehicles: [vehicle(revision)],
      base: arena(now, undefined),
    }),
  });
  writeRoomView(connection.view, still(1000, 990, 7), [], 'w2');
  connection.join();
  connection.patch();
  writeRoomView(connection.view, still(1050, 1040, 8), [], 'w2');
  const patch = connection.patch();
  assert.ok(patch < 80, `a still room sends its clocks alone (${patch} bytes)`);
  const snapshot = connection.read();
  assert.equal(snapshot.pilots[0].seen, 1040);
  assert.equal(snapshot.pilots[0].name, 'Ada');
  assert.deepEqual(snapshot.vehicles[0].supplies, { fuel: 300, ammo: { pilot: 500 }, revision: 8 });
  assert.equal(snapshot.base.time, 1050);
  assert.equal(snapshot.base.revision, 1050);
  assert.equal(snapshot.base.epoch, 'e1');
});
