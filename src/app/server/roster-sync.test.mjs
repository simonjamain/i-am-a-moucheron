import assert from 'node:assert/strict';
import { Game } from './game.ts';
import { GameSession } from './session.ts';
import { PROTOCOL, ReplyAssembler, STATE_PUSH_ID } from '../../engine/net/udp-protocol.ts';
import { debugSwarmRoster } from '../../mechanics/waves/waves.rules.ts';
import { playerById } from '../../mechanics/player/server/room-players.entities.ts';

let now = 123000,
  id = 0,
  chunks = [];
const game = new Game({ now: () => now });
const session = new GameSession(game, {
  now: () => now,
  send: (packet) => chunks.push(packet),
  relay() {},
  close() {},
});
const assembler = new ReplyAssembler();
function command(path, body = {}) {
  chunks = [];
  session.command(JSON.stringify({ v: PROTOCOL, id: ++id, path, body }));
  let reply, state;
  for (const packet of chunks) {
    const decoded = assembler.receive(JSON.parse(packet));
    if (!decoded) continue;
    // The room's state that follows a reply is the command's result, as the browser reads it.
    if (JSON.parse(packet).id === STATE_PUSH_ID) state = decoded.body;
    else reply = decoded;
  }
  if (reply?.state)
    reply = { ...reply, body: reply.body ? { ...reply.body, snapshot: state } : state };
  assert.equal(reply?.status, 200, 'command succeeds: ' + path);
  return reply.body;
}
const joined = command('join', { code: 'ROSTERBCH', name: 'Test' });
assert.ok(joined.snapshot.roster?.length > 0, 'join sends canonical roster');
// The room's state as the server pushes it, decoded after the replies (same channel, same order).
let lastPushed = '';
const sync = () => {
  chunks = [];
  session.stateDueAt = -Infinity;
  session.pushStateIfDue();
  let pushed;
  for (const packet of chunks) pushed = assembler.receive(JSON.parse(packet)) || pushed;
  assert.equal(pushed?.status, 200, 'state pushed');
  lastPushed = chunks.join('');
  return pushed.body;
};
const first = sync();
assert.ok(!Object.hasOwn(first, 'roster'), 'join established roster baseline');
assert.deepEqual(first.kills, joined.snapshot.kills);
const second = sync();
assert.ok(!Object.hasOwn(second, 'roster'), 'same roster omitted from every pushed state');
assert.equal(second.total, first.total);
const room = game.rooms.get('ROSTERBCH');
game.startWave(room);
const newWave = sync();
assert.ok(newWave.roster?.length > 0, 'a different wave forces a fresh roster');
assert.notEqual(newWave.wave, first.wave);
assert.ok(!Object.hasOwn(sync(), 'roster'));
// Mid-wave roster growth (as brood offspring do): only appended insects are sent.
room.plan.roster.push(
  ...debugSwarmRoster(
    { midge: 12, ant: 1 },
    {
      room: room.code,
      wave: room.wave,
      started: room.started,
      now: room.started,
      balance: room.balance,
      firstId: room.plan.roster.length,
      revision: room.rosterRevision + 1,
    },
  ),
);
room.rosterRevision++;
const added = sync();
assert.equal(added.rosterRevision, 1);
assert.equal(added.roster.length, newWave.roster.length + 13);
assert.ok(lastPushed.includes('rosterAddGroups'), 'spawn sends only appended insects');
assert.ok(!Object.hasOwn(sync(), 'roster'), 'unchanged debug roster omitted');
// Nobody fires on foot in the office: the hit comes from a fixed gun operator.
playerById(room.world, joined.id).mode = 'turret';
const hit = command('hit', { wave: room.wave, enemy: 0, amount: 30, shot: 'roster-test' });
assert.ok(!Object.hasOwn(hit, 'roster'), 'hit must not resend thousands of insects');
assert.equal(hit.enemyDamage[0], 30, 'damage uses the fixed default multiplier');
assert.equal(sync().enemyDamage[0], 30, 'unchanged damage reconstructed from prior response');
assert.ok(
  lastPushed.includes('enemyDamageChanged'),
  'wire transmits changes instead of full damage map',
);
console.log('PASS: join, shared roster, delta damage, wave and appended-roster revisions.');
