import { encodeReplyV1 } from '../../../scripts/fixtures/udp-reply-v1.mjs';
import assert from 'node:assert/strict';
import {
  encodeReply,
  encodeReplyText,
  ReplyAssembler,
  CHUNK_BYTES,
  MAX_REPLY_BYTES,
} from '../../engine/net/udp-protocol.ts';
for (const reply of [
  { status: 200, body: { message: 'Été 🦟', quoted: '\\"\n\t' } },
  { status: 409, body: { error: 'Commande déjà traitée.' } },
  {
    status: 200,
    body: {
      roster: Array.from({ length: 900 }, (_, id) => ({
        id,
        type: 'midge',
        hp: 100,
        p: [id / 100, 0.4, 1.2],
      })),
    },
  },
  {
    status: 200,
    body: { boundary: 'é'.repeat(CHUNK_BYTES - 42) + '🦟' + 'x'.repeat(CHUNK_BYTES) },
  },
]) {
  const text = JSON.stringify(reply);
  const expected = encodeReplyV1(JSON.parse(text), 17);
  assert.deepEqual(encodeReply(reply, 17), expected);
  const actual = encodeReplyText(text, 17);
  assert.deepEqual(actual, expected, 'wire packets must be byte-for-byte identical');
  const assembler = new ReplyAssembler();
  let result;
  for (const chunk of actual.toReversed()) result = assembler.receive(JSON.parse(chunk)) ?? result;
  assert.deepEqual(result, reply);
}
assert.throws(() => encodeReplyText('x'.repeat(MAX_REPLY_BYTES + 1), 1), /volumineux/);
assert.throws(() => encodeReplyText({}, 1), /JSON/);
console.log(
  'PASS: serialized UDP reply chunks preserve exact packets, errors, Unicode, boundaries, reverse assembly and size limits.',
);

// Place the high surrogate at the last UTF-16 unit of the first chunk.
const splitText = '{"x":"' + 'a'.repeat(CHUNK_BYTES - 7) + '🦟"}';
assert.equal(splitText.indexOf('🦟'), CHUNK_BYTES - 1);
const splitChunks = encodeReplyText(splitText, 18);
assert.deepEqual(splitChunks, encodeReplyV1(JSON.parse(splitText), 18));
const splitAssembler = new ReplyAssembler();
let splitResult;
for (const packet of splitChunks.toReversed())
  splitResult = splitAssembler.receive(JSON.parse(packet)) ?? splitResult;
assert.deepEqual(splitResult, JSON.parse(splitText));

// Exercise the session boundary, including its immutable cache rather than just
// invoking the encoder twice with the same object. The room's state follows the reply as a
// pushed state (id 0): a repeated command gets the same reply, then the state as it is now.
const { GameSession } = await import('./session.ts');
let executions = 0;
const packets = [];
const body = {
  id: 'pilot',
  resumeKey: '🦟'.repeat(7000),
  snapshot: {
    code: 'REPLAY',
    roster: ['initial'],
    kills: [],
    enemyDamage: {},
    note: 'at join',
  },
};
const session = new GameSession(
  {
    join() {
      executions++;
      return body;
    },
    player: () => ({ room: {}, player: { life: 'alive', mode: 'foot' } }),
    state: () => ({ ...body.snapshot }),
  },
  { send: (packet) => packets.push(packet), now: () => 100000, close() {} },
);
const request = JSON.stringify({
  v: 1,
  id: 1,
  path: 'join',
  body: { code: 'REPLAY', name: 'Player' },
});
const replyPackets = (sent) => sent.filter((packet) => JSON.parse(packet).id === 1);
// The browser decodes the states in order, each against the previous one.
const stateAssembler = new ReplyAssembler();
const stateOf = (sent) => {
  const assembler = stateAssembler;
  let state;
  for (const packet of sent.filter((packet) => JSON.parse(packet).id === 0))
    state = assembler.receive(JSON.parse(packet)) ?? state;
  return state;
};
session.command(request);
assert.equal(executions, 1);
const initial = packets.splice(0);
assert.ok(replyPackets(initial).length > 1, 'a multi-chunk reply');
const joined = (() => {
  const assembler = new ReplyAssembler();
  let reply;
  for (const packet of replyPackets(initial))
    reply = assembler.receive(JSON.parse(packet)) ?? reply;
  return reply;
})();
assert.equal(joined.state, true, 'the reply announces the state');
assert.equal(joined.body.snapshot, undefined, 'the reply carries no snapshot');
assert.equal(stateOf(initial).body.note, 'at join', 'the state follows the reply');
body.resumeKey = 'mutated';
body.snapshot.note = 'now';
session.command(request);
assert.equal(executions, 1);
assert.deepEqual(
  replyPackets(packets),
  replyPackets(initial),
  'replay preserves the whole original reply after source mutation',
);
assert.equal(stateOf(packets).body.note, 'now', 'a replay is followed by the current state');
console.log(
  'PASS: split Unicode surrogate pairs, immutable multi-chunk session replay, state after the reply.',
);
