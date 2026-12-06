import assert from 'node:assert/strict';
import { deckWalker } from '../../mechanics/base/base.rules.ts';
import { Game } from './game.ts';
import { ROOM_STEP_SECONDS } from '../../common/server/room.ts';
import { GameSession } from './session.ts';
import { PROTOCOL, ReplyAssembler, STATE_PUSH_ID } from '../../engine/net/udp-protocol.ts';
import { MOTION_REFRESH_MS } from '../../engine/net/snapshot-wire.ts';
import { playerById } from '../../mechanics/player/server/room-players.entities.ts';

// 1. Shared room snapshots: pushed states reuse one snapshot for at most
// snapshotShareMs; commands and roster changes rebuild it at once.
let now = 700000;
const game = new Game({ now: () => now, snapshotShareMs: 50 });
const alpha = game.join({ code: 'SHARED', name: 'Alpha' }),
  bravo = game.join({ code: 'SHARED', name: 'Bravo' });
const sharedRoom = game.rooms.get('SHARED');
const sync = (id) => game.state('SHARED', id);
const first = sync(alpha.id);
sharedRoom.dollars += 5; // direct domain change, invisible until the window ends
now += 20;
const second = sync(bravo.id);
assert.equal(second.dollars, first.dollars, 'a state inside the window reuses the snapshot');
assert.equal(second.now, now, 'the reply time stays exact');
assert.equal(second.sentAt, now);
assert.deepEqual(second.damage, [], 'per-player damage is added to a copy');
assert.ok(second.pilots === first.pilots, 'the room part is shared, not cloned again');
now += 30;
assert.equal(sync(alpha.id).dollars, first.dollars + 5, 'the window expires after 50 ms');
sharedRoom.dollars += 1;
now += 5;
game.command('SHARED', alpha.id, 'start', {});
now += 5;
assert.equal(
  sync(bravo.id).mission_started,
  sharedRoom.mission_started,
  'other commands rebuild at once',
);
assert.equal(sync(bravo.id).dollars, sharedRoom.dollars);
const before = sync(alpha.id);
sharedRoom.next_wave_at = now - 1;
now += ROOM_STEP_SECONDS * 1000;
const wave = sync(bravo.id);
assert.equal(wave.wave, sharedRoom.wave, 'a new wave (roster key) never reuses the old room');
assert.notEqual(wave.wave, before.wave);
assert.ok(wave.roster?.length, 'and the matching roster is sent');
const exact = new Game({ now: () => now });
const exactAlpha = exact.join({ code: 'EXACT', name: 'Alpha' });
const exactSync = () => exact.state('EXACT', exactAlpha.id);
exactSync();
exact.rooms.get('EXACT').dollars += 3;
assert.equal(exactSync().dollars, 3, 'sharing is off by default');

// 2. Other players' positions in reliable messages refresh at 1 Hz; gameplay
// fields, the player's own data and discontinuities are sent at once.
now = 900000;
const clockedGame = new Game({ now: () => now });
const sent = [];
const session = new GameSession(clockedGame, {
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
  for (const packet of sent) {
    const decoded = assembler.receive(JSON.parse(packet));
    if (!decoded) continue;
    // The room's state that follows a reply is the command's result, as the browser reads it.
    if (JSON.parse(packet).id === STATE_PUSH_ID) state = decoded.body;
    else reply = decoded;
  }
  if (reply?.state)
    reply = { ...reply, body: reply.body ? { ...reply.body, snapshot: state } : state };
  assert.equal(reply?.status, 200, path);
  return reply.body;
};
// The room's state as the server pushes it on the same channel.
const pushed = () => {
  sent.length = 0;
  session.stateDueAt = -Infinity;
  session.pushStateIfDue();
  let reply;
  for (const packet of sent) reply = assembler.receive(JSON.parse(packet)) || reply;
  assert.equal(reply?.status, 200, 'pushed state');
  return reply.body;
};
const me = call('join', { code: 'HOLD', name: 'Me' });
const other = clockedGame.join({ code: 'HOLD', name: 'Other' });
const room = clockedGame.rooms.get('HOLD');
const mine = playerById(room.world, me.id),
  theirs = playerById(room.world, other.id);
const view = (snapshot) => snapshot.pilots.find((pilot) => pilot.id === other.id);
now += 1000;
const base = pushed();
const startP = view(base).state.p;
now += 200;
theirs.state = { ...theirs.state, p: [9, 9, 9], hp: 40 };
theirs.seen = now;
mine.state = { ...mine.state, hp: 77 };
const held = pushed();
assert.deepEqual(view(held).state.p, startP, 'another player position is held under 1 s');
assert.equal(view(held).seen, view(base).seen, 'its timestamp is held with it');
assert.equal(view(held).state.hp, 40, 'gameplay fields are never held');
assert.equal(
  held.pilots.find((pilot) => pilot.id === me.id).state.hp,
  77,
  'own data is never held',
);
const body = (snapshot) => snapshot.base.bodies.find((x) => x.entity === other.id);
const bodyBefore = body(held).x;
deckWalker(room.world, other.id).x += 3;
now += 200;
assert.equal(body(pushed()).x, bodyBefore, 'on-foot bodies are held too');
now += MOTION_REFRESH_MS;
const refreshed = pushed();
assert.deepEqual(view(refreshed).state.p, [9, 9, 9], 'positions refresh after 1 s');
assert.equal(body(refreshed).x, bodyBefore + 3);
now += 100;
theirs.incarnation++;
theirs.state = { ...theirs.state, p: [1, 1, 1] };
assert.deepEqual(view(pushed()).state.p, [1, 1, 1], 'a new life is sent at once');
console.log(
  'Shared snapshots (50 ms, rebuilt on commands and new rosters) and 1 Hz remote positions OK',
);
