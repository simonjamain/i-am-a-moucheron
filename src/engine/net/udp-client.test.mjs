import assert from 'node:assert/strict';
import { UdpClient } from './udp-client.ts';
import { encodeMotionBatch, encodeMotionState, motionDelta } from './motion-wire.ts';
import {
  encodeReply,
  ReplyAssembler,
  udpDescription,
  udpCandidate,
  CHUNK_BYTES,
  STATE_PUSH_ID,
} from './udp-protocol.ts';

let fetches = 0,
  protocol = 'udp';
class Peer extends EventTarget {
  constructor(config) {
    super();
    this.config = config;
    this.channels = [];
    this.iceGatheringState = 'complete';
    this.connectionState = 'new';
  }
  createDataChannel(label, options) {
    const channel = {
      label,
      options,
      readyState: 'connecting',
      bufferedAmount: 0,
      sent: [],
      send(data) {
        this.sent.push(data);
      },
      close() {
        this.readyState = 'closed';
      },
    };
    this.channels.push(channel);
    return channel;
  }
  async createOffer() {
    return {
      type: 'offer',
      sdp: 'v=0\r\na=candidate:1 1 UDP 1 127.0.0.1 4000 typ host\r\na=candidate:2 1 TCP 1 127.0.0.1 5000 typ host\r\n',
    };
  }
  async setLocalDescription(description) {
    this.localDescription = description;
  }
  async setRemoteDescription(description) {
    this.remoteDescription = description;
    for (const channel of this.channels) channel.readyState = 'open';
  }
  async getStats() {
    return new Map([
      ['l', { type: 'local-candidate', protocol }],
      ['r', { type: 'remote-candidate', protocol }],
      [
        'p',
        {
          type: 'candidate-pair',
          localCandidateId: 'l',
          remoteCandidateId: 'r',
          state: 'succeeded',
          nominated: true,
        },
      ],
    ]);
  }
  close() {
    this.connectionState = 'closed';
  }
}
const fetcher = async (url, opts) => {
  fetches++;
  assert.equal(url, '/rtc/offer');
  assert.doesNotMatch(JSON.parse(opts.body).sdp, /candidate:2/);
  return { ok: true, json: async () => ({ sdp: 'answer' }) };
};
const errors = [],
  client = new UdpClient({ Peer, fetcher, onClose: (error) => errors.push(error) });
await client.connect();
const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = function (...args) {
    assert.equal(this, globalThis, 'browser fetch retains Window receiver');
    return fetcher(...args);
  };
  const defaults = new UdpClient({ Peer });
  await defaults.connect();
  defaults.stop();
} finally {
  globalThis.fetch = originalFetch;
}
assert.equal(client.protocol, 'udp');
assert.deepEqual(client.peerConnection.channels[0].options, { ordered: true });
assert.deepEqual(client.peerConnection.channels[1].options, { ordered: false, maxRetransmits: 0 });
const request = client.request('purchase-sign', { item: 'radar', request: 'id-000001' });
const message = JSON.parse(client.commands.sent.at(-1));
assert.equal(message.path, 'purchase-sign');
for (const chunk of encodeReply(
  { status: 200, body: { text: 'x'.repeat(CHUNK_BYTES * 3) } },
  message.id,
).reverse())
  client.commands.onmessage({ data: chunk });
assert.equal((await request).text.length, CHUNK_BYTES * 3);
const rejected = client.request('sign', { form: 2 }),
  last = JSON.parse(client.commands.sent.at(-1));
for (const chunk of encodeReply({ status: 409, body: { error: 'ordre' } }, last.id))
  client.commands.onmessage({ data: chunk });
await assert.rejects(rejected, (error) => error.status === 409 && error.message === 'ordre');
assert.equal(fetches, 2, 'gameplay never uses fetch');
// A reply that announces the room's state resolves with the state the server sends right after
// it; a state that follows no reply is pushed to onState.
const pushedStates = [];
client.onState = (pushed) => pushedStates.push(pushed);
const deliver = (value, id) => {
  for (const chunk of encodeReply(value, id)) client.commands.onmessage({ data: chunk });
};
const started = client.request('start', {}),
  startId = JSON.parse(client.commands.sent.at(-1)).id;
deliver({ status: 200, state: true }, startId);
deliver(
  { status: 200, body: { code: 'ROOM', rosterRevision: 0, rosterGroups: [], dollars: 1 } },
  STATE_PUSH_ID,
);
assert.equal((await started).dollars, 1, 'the command resolves with the state after its reply');
assert.equal(pushedStates.length, 0, 'that state is the reply, not a push');
const joining = client.request('join', {}),
  joinId = JSON.parse(client.commands.sent.at(-1)).id;
deliver({ status: 200, body: { id: 'me' }, state: true }, joinId);
deliver({ status: 200, body: { $patch: { o: { dollars: { $: 2 } } } } }, STATE_PUSH_ID);
const joinedRoom = await joining;
assert.equal(joinedRoom.id, 'me');
assert.equal(joinedRoom.snapshot.dollars, 2, 'a reply with a body gets the state as its snapshot');
deliver({ status: 200, body: { $patch: { o: { dollars: { $: 3 } } } } }, STATE_PUSH_ID);
assert.equal(pushedStates.at(-1).dollars, 3, 'a state after no reply is pushed');
const waiting = client.request('start', {}),
  waitingId = JSON.parse(client.commands.sent.at(-1)).id;
deliver({ status: 200, state: true }, waitingId);
await Promise.resolve();
client.onState = () => {};
const state = {
  p: [0, 0, 0],
  q: [0, 0, 0, 1],
  v: [0, 0, 0],
  hp: 100,
  wing: 1,
  engine: 1,
  fire: false,
};
client.send(state);
assert.equal(client.motion.sent.length, 1);
client.motion.bufferedAmount = 5000;
client.send(state);
assert.equal(client.motion.sent.length, 1, 'drop congested movement');
const pending = client.request('start', {});
client.fail(Error('UDP lost'));
await assert.rejects(pending, /UDP lost/);
await assert.rejects(waiting, /UDP lost/, 'a command waiting for its state fails with the link');
assert.equal(client.pending.size, 0);
assert.equal(client.assembler.messages.size, 0);
assert.equal(errors.length, 1);
await assert.rejects(client.request('start', {}), /indisponible/);
assert.equal(fetches, 2, 'no HTTP fallback after failure');
// A transient ICE 'disconnected' state must not end the game; a long one must.
{
  const closes = [];
  const flaky = new UdpClient({
    Peer,
    fetcher,
    disconnectGrace: 40,
    onClose: (error) => closes.push(error),
  });
  await flaky.connect();
  flaky.peerConnection.connectionState = 'disconnected';
  flaky.peerConnection.onconnectionstatechange();
  flaky.peerConnection.connectionState = 'connected';
  flaky.peerConnection.onconnectionstatechange();
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(flaky.closed, false, 'a recovered disconnection keeps the connection');
  assert.equal(closes.length, 0);
  flaky.peerConnection.connectionState = 'disconnected';
  flaky.peerConnection.onconnectionstatechange();
  assert.equal(flaky.closed, false, 'the grace period starts before closing');
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(flaky.closed, true, 'a lasting disconnection closes the connection');
  assert.equal(closes.length, 1);
  const failed = new UdpClient({ Peer, fetcher, disconnectGrace: 10000 });
  await failed.connect();
  failed.peerConnection.connectionState = 'failed';
  failed.peerConnection.onconnectionstatechange();
  assert.equal(failed.closed, true, "'failed' still closes at once");
}
protocol = 'tcp';
const incompatible = new UdpClient({ Peer, fetcher });
await assert.rejects(incompatible.connect(), /UDP non confirmé|UDP non confirmé|UDP non confirm/);
assert.equal(incompatible.closed, true);
assert.equal(incompatible.peerConnection.connectionState, 'closed');
const assembler = new ReplyAssembler();
assert.throws(() => assembler.receive({ v: 1, id: 1, part: 0, count: 99999, data: 'bad' }));
assert.ok(udpCandidate('candidate:1 1 UDP 100 1.2.3.4 5000 typ host'));
assert.equal(udpCandidate('candidate:1 1 TCP 100 1.2.3.4 5000 typ host'), false);
assert.doesNotMatch(
  udpDescription(
    'a=candidate:1 1 TCP 100 host 5000 typ host\r\na=candidate:2 1 UDP 1 host 5001 typ host',
  ),
  / TCP /,
);
// Shared binary motion batches: own entry skipped, members only, newer
// sequences only, server batch age removed from the receive time.
{
  protocol = 'udp';
  const seen = [];
  const batchClient = new UdpClient({
    Peer,
    fetcher,
    onMotion: (peer, motion, time, seq) => seen.push({ peer, seq, time }),
  });
  await batchClient.connect();
  const me = '11111111-1111-4111-8111-111111111111',
    other = '22222222-2222-4222-8222-222222222222',
    stranger = '33333333-3333-4333-8333-333333333333';
  batchClient.observe({ pilots: [{ id: me, incarnation: 0, occupation: 0, mode: 'foot' }] }, me);
  // Pilots and their motion indexes, as in the room snapshot: batches name them by index.
  const [ME, OTHER, STRANGER] = [1, 2, 3];
  batchClient.reconcile([
    { id: me, motionIndex: ME },
    { id: other, motionIndex: OTHER },
  ]);
  const bytes = encodeMotionState(state);
  const send = (entries) => {
    for (const chunk of encodeMotionBatch(10000, entries))
      batchClient.motion.onmessage({
        data: chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.length),
      });
  };
  const before = performance.now();
  send([
    { peer: ME, seq: 5, at: 10000, key: true, keyId: 0, bytes },
    { peer: OTHER, seq: 7, at: 9900, key: true, keyId: 0, bytes },
    { peer: STRANGER, seq: 1, at: 10000, key: true, keyId: 0, bytes },
  ]);
  assert.deepEqual(
    seen.map((entry) => entry.peer),
    [other],
    'only other room members are applied',
  );
  const after = performance.now();
  // Receive time = now - age (100 ms here), where now lies between the two readings: exact
  // whatever the load, unlike a fixed tolerance on the time spent between them.
  assert.ok(
    seen[0].time >= before - 100 - 1e-6 && seen[0].time <= after - 100 + 1e-6,
    'the batch age is removed from the receive time',
  );
  send([{ peer: OTHER, seq: 6, at: 10000, key: true, keyId: 0, bytes }]);
  assert.equal(seen.length, 1, 'older sequences are ignored');
  // Deltas are applied on their key frame; one whose key frame was lost waits for the next.
  const moved = { ...state, p: [state.p[0] + 1, state.p[1], state.p[2]] };
  const delta = encodeMotionState(motionDelta(state, moved));
  send([{ peer: OTHER, seq: 8, at: 10000, key: false, keyId: 0, bytes: delta }]);
  assert.equal(seen.length, 2, 'a delta on the known key frame is applied');
  send([{ peer: OTHER, seq: 9, at: 10000, key: false, keyId: 1, bytes: delta }]);
  assert.equal(seen.length, 2, 'a delta on an unknown key frame waits for the next key frame');
  send([{ peer: OTHER, seq: 10, at: 10000, key: true, keyId: 1, bytes }]);
  send([{ peer: OTHER, seq: 11, at: 10000, key: false, keyId: 1, bytes: delta }]);
  assert.equal(seen.length, 4, 'the next key frame and its deltas apply again');
  batchClient.motion.onmessage({ data: new Uint8Array([0x4d, 1, 2]).buffer });
  assert.equal(batchClient.closed, false, 'a malformed batch is dropped, not fatal');
  batchClient.stop();
}
console.log(
  'Browser transport contract: UDP gate, reliable/lossy options, chunks, command errors, congestion, no HTTP fallback.',
);
