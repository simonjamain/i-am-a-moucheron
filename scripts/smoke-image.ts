// Essai de partie contre un serveur déjà lancé, typiquement l'image Docker construite.
//
//   node scripts/smoke-image.ts http://127.0.0.1:3000
//
// Deux pairs WebRTC natifs (node-datachannel) négocient en HTTP, ouvrent les canaux de
// commandes et de mouvement en UDP, rejoignent la même salle, démarrent la partie et se
// voient bouger. `/healthz` seul ne prouve ni le module natif du runtime de l'image, ni
// la plage UDP publiée, ni l'adresse annoncée : ce script les traverse. Il ne prouve pas
// le WAN, le navigateur ni le rendu (docs/operations.md#limites-de-validation).
import assert from 'node:assert/strict';
import { PeerConnection, cleanup, type DataChannel } from 'node-datachannel';
import { decodeMotionBatch } from '../src/engine/net/motion-wire.ts';
import {
  ReplyAssembler,
  PROTOCOL,
  COMMAND_CHANNEL,
  MOTION_CHANNEL,
  STATE_PUSH_ID,
} from '../src/engine/net/udp-protocol.ts';

const base = (process.argv[2] || 'http://127.0.0.1:3000').replace(/\/$/, '');
const ROOM = 'SMOKE';
// Contre un serveur local (conteneur à ports publiés), le client n'annonce que la boucle
// locale : le conteneur ne peut alors pas le joindre par le pont Docker, et seule la
// plage UDP publiée avec l'adresse annoncée (UDP_ADVERTISE_ADDRESS) mène à la partie.
const host = new URL(base).hostname;
const bindAddress = host === '127.0.0.1' || host === 'localhost' ? '127.0.0.1' : undefined;

interface Reply {
  status: number;
  body: any;
  /** The room's state follows this reply. */
  state?: boolean;
}

async function until(test: () => boolean, what: string, ms = 10000): Promise<void> {
  const start = Date.now();
  while (!test()) {
    if (Date.now() - start > ms) throw Error('timeout: ' + what);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

async function peer(label: string) {
  const connection = new PeerConnection(label, {
    iceServers: [],
    enableIceTcp: false,
    ...(bindAddress ? { bindAddress } : {}),
  });
  const commands: DataChannel = connection.createDataChannel(COMMAND_CHANNEL, { unordered: false });
  const motion: DataChannel = connection.createDataChannel(MOTION_CHANNEL, {
    unordered: true,
    maxRetransmits: 0,
  });
  const assembler = new ReplyAssembler();
  const replies = new Map<number, Reply>();
  const peers: unknown[] = [];
  // A reply that announces the room's state gets it, as the browser does (UdpClient): as its
  // body, or as its body's `snapshot`. The other states are pushed (STATE_PUSH_ID).
  let awaitingState: { id: number; reply: Reply } | null = null;
  commands.onMessage((raw) => {
    const packet = JSON.parse(String(raw));
    const value = assembler.receive(packet) as Reply | null;
    if (!value) return;
    if (packet.id !== STATE_PUSH_ID && value.state) awaitingState = { id: packet.id, reply: value };
    else if (packet.id === STATE_PUSH_ID && awaitingState) {
      const { id, reply } = awaitingState;
      awaitingState = null;
      replies.set(id, {
        ...reply,
        body: reply.body ? { ...reply.body, snapshot: value.body } : value.body,
      });
    } else replies.set(packet.id, value);
  });
  motion.onMessage((raw) => {
    if (typeof raw === 'string') return;
    for (const entry of decodeMotionBatch(raw as Buffer).entries) peers.push(entry.peer);
  });
  await until(() => connection.gatheringState() === 'complete', label + ' ICE gathering');
  const response = await fetch(base + '/rtc/offer', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ v: PROTOCOL, sdp: connection.localDescription()?.sdp }),
  });
  const answer = await response.json();
  assert.equal(response.status, 200, label + ' offer: ' + JSON.stringify(answer));
  connection.setRemoteDescription(answer.sdp, 'answer' as any);
  await until(() => commands.isOpen() && motion.isOpen(), label + ' data channels open');
  const selected = connection.getSelectedCandidatePair();
  assert.equal(selected?.local.transportType.toLowerCase(), 'udp', label + ' plays over UDP');
  let seq = 0;
  const request = async (path: string, body: object = {}): Promise<Reply> => {
    const id = ++seq;
    commands.sendMessage(JSON.stringify({ v: PROTOCOL, id, path, body }));
    await until(() => replies.has(id), label + ' reply to ' + path);
    return replies.get(id)!;
  };
  // The next room state the server pushes (STATE_PUSH_ID on the command channel).
  const nextState = async (): Promise<Reply> => {
    replies.delete(STATE_PUSH_ID);
    await until(() => replies.has(STATE_PUSH_ID), label + ' pushed state');
    return replies.get(STATE_PUSH_ID)!;
  };
  return {
    connection,
    motion,
    peers,
    request,
    nextState,
    remote: selected?.remote.address + ':' + selected?.remote.port,
  };
}

const clients: PeerConnection[] = [];
try {
  const health = await (await fetch(base + '/healthz')).json();
  assert.deepEqual([health.ok, health.storage, health.transport], [true, 'ram', 'webrtc-udp']);
  assert.equal((await fetch(base + '/api/join', { method: 'POST' })).status, 410);
  assert.match(
    await (await fetch(base + '/')).text(),
    /<title>i am a moucheron<\/title>/,
    'game page served',
  );

  const alphaPeer = await peer('Alpha');
  clients.push(alphaPeer.connection);
  const bravoPeer = await peer('Bravo');
  clients.push(bravoPeer.connection);
  const alphaJoined = await alphaPeer.request('join', { code: ROOM, name: 'Alpha' });
  const bravoJoined = await bravoPeer.request('join', { code: ROOM, name: 'Bravo' });
  assert.equal(alphaJoined.status, 200, JSON.stringify(alphaJoined.body));
  assert.equal(bravoJoined.status, 200, JSON.stringify(bravoJoined.body));
  const started = await alphaPeer.request('start');
  assert.equal(started.status, 200);
  assert.equal(started.body.mission_started, 1, 'mission started');
  // Mouvement d'Alpha relayé à Bravo par le canal non fiable (lot binaire partagé).
  let motionSeq = 0;
  const send = () =>
    alphaPeer.motion.sendMessage(
      JSON.stringify({
        v: PROTOCOL,
        seq: ++motionSeq,
        incarnation: 0,
        occupation: 0,
        mode: 'foot',
        state: alphaJoined.body.state,
      }),
    );
  const pump = setInterval(send, 50);
  try {
    // Batches name a pilot by its motion index in the room (src/engine/net/motion-wire.ts).
    const alpha = bravoJoined.body.snapshot.pilots.find(
      (pilot: { id: string }) => pilot.id === alphaJoined.body.id,
    );
    await until(() => bravoPeer.peers.includes(alpha.motionIndex), 'Alpha motion relayed to Bravo');
  } finally {
    clearInterval(pump);
  }
  const pushed = await bravoPeer.nextState();
  assert.equal(pushed.status, 200);
  console.log(
    `Image smoke: 2 WebRTC peers over UDP (${alphaPeer.remote}, ${bravoPeer.remote}), joined ${ROOM}, mission started, motion relayed, state pushed.`,
  );
} finally {
  for (const pc of clients) pc.close();
  cleanup();
}
