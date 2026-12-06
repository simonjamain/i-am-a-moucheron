import assert from 'node:assert/strict';
import { Game } from './game.ts';
import { GameSession } from './session.ts';
import { PROTOCOL, ReplyAssembler, STATE_PUSH_ID } from '../../engine/net/udp-protocol.ts';
import { roomVehicles } from '../../mechanics/vehicle/server/room-vehicles.entities.ts';
import { playerById } from '../../mechanics/player/server/room-players.entities.ts';

// Regression: firing a machine gun from a vehicle sent a reply that is not a
// room snapshot (aircraft-fire), encoded as a snapshot patch since v248. The
// browser's decoder then threw on the next message and closed the connection:
// a disconnection/reconnection loop while firing, stable again on foot.
let now = 900000;
const game = new Game({ now: () => now });
const sent = [];
const session = new GameSession(game, {
  now: () => now,
  send: (packet) => sent.push(packet),
  relay() {},
  close() {},
});
const assembler = new ReplyAssembler();
let id = 0;
const call = (path, body = {}) => {
  sent.length = 0;
  session.command(JSON.stringify({ v: PROTOCOL, id: ++id, path, body }));
  let reply, state;
  // The browser decodes every reply in order; any exception closes the link.
  for (const packet of sent) {
    const decoded = assembler.receive(JSON.parse(packet));
    if (!decoded) continue;
    // The room's state that follows a reply is the command's result, as the browser reads it.
    if (JSON.parse(packet).id === STATE_PUSH_ID) state = decoded.body;
    else reply = decoded;
  }
  if (reply?.state)
    reply = { ...reply, body: reply.body ? { ...reply.body, snapshot: state } : state };
  assert.ok(reply, 'reply to ' + path);
  return reply;
};
// The room's state, pushed on the same channel and decoded in the same order.
const pushed = () => {
  sent.length = 0;
  session.stateDueAt = -Infinity;
  session.pushStateIfDue();
  let state;
  for (const packet of sent) state = assembler.receive(JSON.parse(packet)) || state;
  assert.ok(state, 'pushed state');
  return state;
};
const joined = call('join', { code: 'FIRE', name: 'Gunner' }).body;
const room = game.rooms.get('FIRE');
const pilot = playerById(room.world, joined.id);
const plane = [...roomVehicles(room.world)].find((vehicle) => vehicle.type === 'fighter');
game.assign(room, pilot, plane, 'pilot', null);
now += 100;
assert.equal(pushed().status, 200);
for (let burst = 0; burst < 5; burst++) {
  now += 100;
  const fired = call('aircraft-fire', {
    shots: ['b' + burst + 'a', 'b' + burst + 'b'],
    vehicle: plane.id,
    seat: 'pilot',
  });
  assert.equal(fired.status, 200);
  assert.equal(fired.body.allowed, true, 'the fire report keeps its own fields');
  assert.deepEqual(fired.body.shots, ['b' + burst + 'a', 'b' + burst + 'b']);
  now += 100;
  const synced = pushed();
  assert.equal(synced.status, 200, 'the next pushed state still decodes');
  assert.equal(synced.body.code, 'FIRE', 'and is a complete room snapshot');
  assert.ok(synced.body.pilots.some((pilot) => pilot.id === joined.id));
}
console.log('Fire replies in a vehicle: decoded alongside snapshot patches, no broken link.');
