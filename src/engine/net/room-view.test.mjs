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
  groundAgents: { 3: { p: [1, 2, 3], dir: [0, 0, 1] } },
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
    patch() {
      decoder.decode(encoder.encode());
      encoder.discardChanges();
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
  assert.deepEqual(snapshot.groundAgents[3], { p: [1, 2, 3], dir: [0, 0, 1] });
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

test('a pilot who left the room leaves the view', () => {
  const connection = link();
  writeRoomView(connection.view, state(1), [], 'w2');
  connection.join();
  writeRoomView(connection.view, state(2, { pilots: [] }), [], 'w2');
  connection.patch();
  assert.deepEqual(connection.read().pilots, []);
});
