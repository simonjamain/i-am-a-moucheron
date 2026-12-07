// TCP fallback (WebSocket) for networks that block UDP: the real WsClient
// against the real server. Commands, shared motion batches in both directions
// with a native UDP peer of the same room, pilot resume, refusals.
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { PeerConnection, cleanup } from 'node-datachannel';
import { createGameServer } from './index.js';
import { WsClient } from '../../engine/net/ws-client.ts';
import {
  PROTOCOL,
  COMMAND_CHANNEL,
  MOTION_CHANNEL,
  ReplyAssembler,
  TCP_PATH,
} from '../../engine/net/udp-protocol.ts';
import { roomPlayers } from '../../mechanics/player/server/room-players.entities.ts';

globalThis.performance ??= (await import('node:perf_hooks')).performance;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (check, timeout = 10000) => {
  const started = Date.now();
  while (!check()) {
    if (Date.now() - started > timeout) throw Error('TCP fallback timeout');
    await sleep(10);
  }
};

const app = createGameServer({ portBegin: 26000, portEnd: 26049, bindAddress: '127.0.0.1' });
await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
const host = '127.0.0.1:' + app.server.address().port,
  url = 'ws://' + host + TCP_PATH;
const clients = [],
  natives = [];
const tcpClient = (options = {}) => {
  const motions = [],
    closes = [],
    states = [];
  const client = new WsClient({
    url,
    onMotion: (peer, state) => motions.push({ peer, state }),
    onState: (state) => states.push(state),
    onClose: (error) => closes.push(error.message),
    ...options,
  });
  client.motions = motions;
  client.states = states;
  client.closes = closes;
  clients.push(client);
  return client;
};
try {
  // Two TCP players in one room: commands and motion over WebSocket only.
  const alpha = await tcpClient().connect(),
    bravo = await tcpClient().connect();
  assert.equal(alpha.stats().tcp, 1);
  assert.equal(alpha.stats().udp, 0);
  const alphaJoined = await alpha.request('join', { code: 'TCP', name: 'Alpha' }),
    bravoJoined = await bravo.request('join', { code: 'TCP', name: 'Bravo' });
  alpha.observe(alphaJoined.snapshot, alphaJoined.id);
  bravo.observe(bravoJoined.snapshot, bravoJoined.id);
  // The room's pilots with their motion indexes (the batches name pilots by index).
  for (const client of [alpha, bravo]) client.reconcile(bravoJoined.snapshot.pilots);
  await until(() => bravo.states.length > 0);
  assert.equal(bravo.states[0].code, 'TCP', 'the room state is pushed over TCP');
  alpha.send({ ...alphaJoined.state, p: [1, 2, 3] });
  await until(() => bravo.motions.some((motion) => motion.peer === alphaJoined.id));
  assert.deepEqual(
    bravo.motions.find((motion) => motion.peer === alphaJoined.id).state.p,
    [1, 2, 3],
  );
  assert.ok(
    !alpha.motions.some((motion) => motion.peer === alphaJoined.id),
    'own motion is skipped',
  );
  const health = await (await fetch('http://' + host + '/healthz')).json();
  assert.equal(health.tcpConnections, 2);
  assert.equal(health.tcpFallback, true);

  // A native UDP player of the same room: motion crosses both transports.
  const connection = new PeerConnection('udp-peer', {
    iceServers: [],
    enableIceTcp: false,
    bindAddress: '127.0.0.1',
    portRangeBegin: 26100,
    portRangeEnd: 26149,
  });
  natives.push(connection);
  const commands = connection.createDataChannel(COMMAND_CHANNEL, { unordered: false });
  const motion = connection.createDataChannel(MOTION_CHANNEL, {
    unordered: true,
    maxRetransmits: 0,
  });
  let udpBatches = 0;
  motion.onMessage((raw) => typeof raw !== 'string' && udpBatches++);
  await until(() => connection.gatheringState() === 'complete');
  const offer = await (
    await fetch('http://' + host + '/rtc/offer', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ v: PROTOCOL, sdp: connection.localDescription().sdp }),
    })
  ).json();
  connection.setRemoteDescription(offer.sdp, 'answer');
  await until(() => commands.isOpen() && motion.isOpen());
  const assembler = new ReplyAssembler();
  let reply, joinReply;
  // The join's reply (id 1), with the room's state that follows it; later states are pushed.
  commands.onMessage((raw) => {
    const packet = JSON.parse(String(raw)),
      received = assembler.receive(packet);
    if (!received) return;
    if (packet.id === 1) joinReply = received;
    else if (joinReply && !reply)
      reply = { ...joinReply, body: { ...joinReply.body, snapshot: received.body } };
  });
  commands.sendMessage(
    JSON.stringify({ v: PROTOCOL, id: 1, path: 'join', body: { code: 'TCP', name: 'Udp' } }),
  );
  await until(() => reply);
  assert.equal(reply.status, 200);
  const udpId = reply.body.id;
  for (const client of [alpha, bravo]) client.reconcile(reply.body.snapshot.pilots);
  motion.sendMessage(
    JSON.stringify({
      v: PROTOCOL,
      seq: 1,
      incarnation: reply.body.snapshot.pilots.find((pilot) => pilot.id === udpId).incarnation,
      occupation: reply.body.snapshot.pilots.find((pilot) => pilot.id === udpId).occupation,
      mode: 'foot',
      state: { ...reply.body.state, p: [4, 5, 6] },
    }),
  );
  await until(() => alpha.motions.some((motion) => motion.peer === udpId), 5000);
  assert.deepEqual(alpha.motions.find((motion) => motion.peer === udpId).state.p, [4, 5, 6]);
  const before = udpBatches;
  bravo.send({ ...bravoJoined.state, p: [7, 8, 9] });
  await until(() => udpBatches > before, 5000);

  // Resume over a fresh TCP connection: same pilot, old connection closed.
  const a2 = await tcpClient().connect();
  const resumed = await a2.request('join', {
    code: 'TCP',
    name: 'Alpha',
    resume: alphaJoined.id,
    resumeKey: alphaJoined.resumeKey,
  });
  assert.equal(resumed.id, alphaJoined.id, 'same pilot resumed over TCP');
  await until(() => alpha.closed && alpha.closes.length === 1);
  assert.equal(roomPlayers(app.game.rooms.get('TCP').world).length, 3);

  // Refusals: foreign origin, unknown path, fallback disabled.
  const refused = (target, headers) =>
    new Promise((resolve) => {
      const ws = new WebSocket(target, { headers });
      ws.on('open', () => resolve('open'));
      ws.on('unexpected-response', (_, res) => resolve(res.statusCode));
      ws.on('error', () => resolve('error'));
    });
  assert.equal(await refused(url, { origin: 'https://evil.example' }), 403);
  assert.equal(await refused('ws://' + host + '/other'), 404);
  const closed = createGameServer({ tcpFallback: false, portBegin: 26200, portEnd: 26209 });
  await new Promise((resolve) => closed.server.listen(0, '127.0.0.1', resolve));
  try {
    const off = 'ws://127.0.0.1:' + closed.server.address().port + TCP_PATH;
    assert.equal(await refused(off), 404);
    await assert.rejects(tcpClient({ url: off }).connect(), /TCP refusée/);
  } finally {
    await closed.close();
  }
} finally {
  for (const client of clients) client.stop();
  for (const native of natives) native.close();
  await app.close();
  cleanup();
}
console.log('TCP fallback: WebSocket commands and motion, mixed with a UDP peer, resume, refusals');
