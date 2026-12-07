import { supportedPlacement } from '../../mechanics/shop/shop.rules.ts';
import { LAYOUTS, layoutSolids } from '../../world/office/office-layouts.rules.ts';
import { ACTOR_UNIT, MAP } from '../../common/scale.ts';
import { OFFICE_LAYOUT } from '../../world/office/office-layout.rules.ts';
import assert from 'node:assert/strict';
import { PeerConnection, cleanup } from 'node-datachannel';
import { createGameServer } from './index.js';
import { decodeMotionBatch } from '../../engine/net/motion-wire.ts';
import {
  ReplyAssembler,
  PROTOCOL,
  COMMAND_CHANNEL,
  MOTION_CHANNEL,
  STATE_PUSH_ID,
} from '../../engine/net/udp-protocol.ts';
import { solidQuery } from '../../../scripts/solid-harness.mjs';
import { roomVehicles } from '../../mechanics/vehicle/server/room-vehicles.entities.ts';
import { unhostVehicle } from '../../mechanics/vehicle/server/parked-vehicles.system.ts';
import { PlayerSoul, souls } from '../../mechanics/purgatory-queue/server/souls.entities.ts';
import { playerById, roomPlayers } from '../../mechanics/player/server/room-players.entities.ts';

const app = createGameServer({
  portBegin: 22000,
  portEnd: 22099,
  bindAddress: '127.0.0.1',
  offerTimeout: 5000,
});
await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + app.server.address().port;
const clients = [];
const until = async (test, ms = 5000) => {
  const start = Date.now();
  while (!test()) {
    if (Date.now() - start > ms) throw Error('RTC test timeout');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
};
async function client() {
  const connection = new PeerConnection('test', {
    iceServers: [],
    enableIceTcp: false,
    bindAddress: '127.0.0.1',
    portRangeBegin: 22100,
    portRangeEnd: 22199,
  });
  const commands = connection.createDataChannel(COMMAND_CHANNEL, { unordered: false });
  const motion = connection.createDataChannel(MOTION_CHANNEL, {
    unordered: true,
    maxRetransmits: 0,
  });
  const assembler = new ReplyAssembler(),
    replies = new Map(),
    packets = [];
  // A reply that announces the room's state gets it, as the browser does (UdpClient): as its
  // body, or as its body's `snapshot`. The other states are pushed (STATE_PUSH_ID).
  let awaitingState = null;
  commands.onMessage((raw) => {
    const packet = JSON.parse(String(raw)),
      assembled = assembler.receive(packet);
    if (!assembled) return;
    if (packet.id !== STATE_PUSH_ID && assembled.state)
      awaitingState = { id: packet.id, reply: assembled };
    else if (packet.id === STATE_PUSH_ID && awaitingState) {
      const { id, reply } = awaitingState;
      awaitingState = null;
      replies.set(id, {
        ...reply,
        body: reply.body ? { ...reply.body, snapshot: assembled.body } : assembled.body,
      });
    } else replies.set(packet.id, assembled);
  });
  // The server relays motion as shared binary batches (src/engine/net/motion-wire.ts).
  motion.onMessage((raw) => {
    if (typeof raw === 'string') packets.push(JSON.parse(raw));
    else for (const entry of decodeMotionBatch(raw).entries) packets.push(entry);
  });
  clients.push(connection);
  await until(() => connection.gatheringState() === 'complete');
  const response = await fetch(base + '/rtc/offer', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ v: PROTOCOL, sdp: connection.localDescription().sdp }),
  });
  const answer = await response.json();
  assert.equal(response.status, 200, JSON.stringify(answer));
  connection.setRemoteDescription(answer.sdp, 'answer');
  await until(() => commands.isOpen() && motion.isOpen());
  assert.equal(connection.getSelectedCandidatePair().local.transportType.toLowerCase(), 'udp');
  let seq = 0;
  const request = async (path, body = {}, commandId = ++seq) => {
    replies.delete(commandId);
    commands.sendMessage(JSON.stringify({ v: PROTOCOL, id: commandId, path, body }));
    await until(() => replies.has(commandId));
    return { id: commandId, ...replies.get(commandId) };
  };
  // The next room state the server pushes (id 0 on the command channel), sent after this call.
  const nextState = async () => {
    replies.delete(STATE_PUSH_ID);
    await until(() => replies.has(STATE_PUSH_ID));
    return replies.get(STATE_PUSH_ID);
  };
  return { connection, commands, motion, replies, packets, request, nextState };
}
try {
  const health = await (await fetch(base + '/healthz')).json();
  assert.equal(health.storage, 'ram');
  assert.equal((await fetch(base + '/api/join', { method: 'POST' })).status, 410);
  const alphaClient = await client(),
    bravoClient = await client();
  const alphaJoined = await alphaClient.request('join', { code: 'NATIVE', name: 'Alpha' }),
    bravoJoined = await bravoClient.request('join', { code: 'NATIVE', name: 'Bravo' });
  assert.equal(alphaJoined.status, 200);
  assert.equal(bravoJoined.status, 200);
  assert.equal(roomPlayers(app.game.rooms.get('NATIVE').world).length, 2);
  const roomSnapshot = alphaJoined.body.snapshot;
  // The room-wide debug switch travels over UDP (separate room: exiting resets it).
  const debugClient = await client();
  const dj = await debugClient.request('join', { code: 'NATIVEDBG', name: 'Debug' });
  const debug = await debugClient.request('lab', {
    epoch: dj.body.snapshot.base.epoch,
    action: 'enable',
  });
  assert.equal(debug.status, 200);
  assert.equal(debug.body.lab.enabled, true);
  assert.equal(app.game.rooms.get('NATIVE').lab.enabled, false, 'other rooms stay normal');

  const started = await alphaClient.request('start');
  assert.equal(started.body.mission_started, 1);
  const prep = started.body.preparation;
  assert.equal(prep.cards, undefined, 'announcement only, no vote');
  assert.equal(started.body.phase, 'prep');
  const shared = await bravoClient.nextState();
  assert.deepEqual(shared.body.preparation, prep, 'both players see the same announcement');
  // Replaying the same command ID returns its original result, without another player.
  const duplicate = await alphaClient.request(
    'join',
    { code: 'NATIVE', name: 'Spoof' },
    alphaJoined.id,
  );
  assert.equal(duplicate.body.id, alphaJoined.body.id);
  const replay = await alphaClient.request('start', { id: bravoJoined.body.id });
  assert.equal(replay.body.mission_started, 1);
  await alphaClient.request('start', {}, replay.id);
  assert.equal(app.game.rooms.get('NATIVE').mission_started, 1);
  const state = alphaJoined.body.state;
  alphaClient.motion.sendMessage(
    JSON.stringify({ v: PROTOCOL, seq: 2, incarnation: 0, occupation: 0, mode: 'foot', state }),
  );
  await until(() => bravoClient.packets.length > 0);
  // Batches name the sender by its motion index in the room (src/engine/net/motion-wire.ts).
  const alpha = playerById(app.game.rooms.get('NATIVE').world, alphaJoined.body.id);
  assert.equal(bravoClient.packets[0].peer, alpha.motionIndex);
  assert.ok(bravoClient.packets[0].key, 'the first state of a peer goes whole');
  alphaClient.motion.sendMessage(
    JSON.stringify({ v: PROTOCOL, seq: 1, incarnation: 0, occupation: 0, mode: 'foot', state }),
  );
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(bravoClient.packets.length, 1, 'stale motion discarded');
  const dead = await alphaClient.request('death', { incarnation: 0 });
  assert.equal(dead.body.pilots.find((pilot) => pilot.id === alphaJoined.body.id).life, 'dead');
  assert.equal(
    dead.body.pilots.find((pilot) => pilot.id === alphaJoined.body.id).state.awaitingPurgatory,
    true,
  );
  assert.ok(!dead.body.souls.some((soul) => soul.entity === alphaJoined.body.id));
  assert.equal((await alphaClient.request('fan')).status, 409);
  const entry = await alphaClient.request('enter-purgatory', { incarnation: 1 });
  assert.equal(entry.status, 200);
  const repeatEntry = await alphaClient.request('enter-purgatory', { incarnation: 1 });
  assert.equal(repeatEntry.status, 200);
  const nativeRoom = app.game.rooms.get('NATIVE');
  assert.equal(
    souls(nativeRoom.world, PlayerSoul).filter((soul) => soul.entity === alphaJoined.body.id)
      .length,
    1,
    'a repeated entry queues one soul',
  );
  const snap = await bravoClient.nextState();
  assert.equal(snap.body.pilots.find((pilot) => pilot.id === alphaJoined.body.id).life, 'dead');
  const gameRoom = app.game.rooms.get('NATIVE'),
    bomber = [...roomVehicles(gameRoom.world)].find((vehicle) => vehicle.type === 'bomber');
  app.game.assign(gameRoom, playerById(gameRoom.world, bravoJoined.body.id), bomber, 'pilot', null);
  // Place the airborne fixture clear of the pad furniture, so a 1 ms clock
  // advance cannot legitimately consume the bomb before this snapshot assertion.
  bomber.state.p = [2, 2, 2];
  bomber.state.landed = false;
  const bomb = await bravoClient.request('heavy-fire', {
    weapon: 'bomb',
    shot: 'native-bomb',
    direction: [0, 0, -1],
  });
  assert.equal(bomb.status, 200);
  assert.equal(
    bomb.body.vehicles.find((vehicle) => vehicle.id === bomber.id).supplies.ammo.bomb,
    29,
  );
  assert.ok(bomb.body.ordnance.some((round) => round.shot === 'native-bomb'));
  const person = playerById(gameRoom.world, bravoJoined.body.id);
  app.game.release(gameRoom, person);
  person.mode = 'foot';
  // The room bills its paid services (refuelling, rearming) once a second from the common
  // fund: hold them while the exact balance is checked, or a bill can land between the two.
  gameRoom.lastPaidServiceAt = Number.MAX_SAFE_INTEGER;
  gameRoom.dollars = 100;
  const sign = await bravoClient.request('purchase-sign', {
    item: 'radar',
    request: 'native-radar-order',
    expectedPrice: 10,
    signature: true,
    epoch: gameRoom.base.epoch,
    incarnation: person.incarnation,
  });
  assert.equal(sign.status, 200);
  assert.equal(sign.body.dollars, 90);
  const observedOrder = await alphaClient.nextState();
  assert.ok(
    observedOrder.body.purchases.some(
      (purchase) => purchase.owner === person.id && purchase.item === 'radar',
    ),
  );
  const purchased = await bravoClient.request('purchase-sign', {
    item: 'spitfire',
    request: 'native-spit-order',
    expectedPrice: 75,
    signature: true,
    epoch: gameRoom.base.epoch,
    incarnation: person.incarnation,
  });
  assert.equal(purchased.status, 200);
  gameRoom.lastPaidServiceAt = undefined;
  const position = supportedPlacement(
    { x: 1.5, y: 0, z: 2.8 },
    solidQuery(layoutSolids(LAYOUTS[0])),
    [],
    'spitfire',
  );
  assert.ok(position);
  Object.assign(app.game.base(gameRoom, person), {
    x: (position.x - OFFICE_LAYOUT.base.originX) / ACTOR_UNIT,
    z: (OFFICE_LAYOUT.base.originZ - position.z) / ACTOR_UNIT,
    y: position.y,
    grounded: true,
  });
  const placed = await bravoClient.request('place-purchase', {
    token: 'native-spit-order',
    position,
    epoch: gameRoom.base.epoch,
    incarnation: person.incarnation,
  });
  assert.equal(placed.status, 200);
  const spit = [...roomVehicles(gameRoom.world)].find((vehicle) => vehicle.type === 'spitfire');
  unhostVehicle(gameRoom.world, spit.id); // moved by hand below: the server's physics must not carry it elsewhere
  spit.state.p = [1.5, 2, -0.5];
  spit.state.landed = false;
  Object.assign(app.game.base(gameRoom, person), {
    x: (1.5 - OFFICE_LAYOUT.base.originX) / ACTOR_UNIT,
    z: OFFICE_LAYOUT.base.originZ / ACTOR_UNIT,
    y: 2 - MAP.metres(0.9),
    grounded: true,
  });
  // Reconnection: a fresh connection resumes the same pilot; the server closes
  // the old connection; a dropped connection leaves the pilot resumable.
  {
    const first = await client();
    const joined = await first.request('join', { code: 'RESUME', name: 'Echo' });
    assert.equal(joined.status, 200);
    const pilot = joined.body.id,
      key = joined.body.resumeKey,
      resumeRoom = app.game.rooms.get('RESUME');
    const second = await client();
    const resumed = await second.request('join', {
      code: 'RESUME',
      name: 'Echo',
      resumeKey: key,
      resume: pilot,
    });
    assert.equal(resumed.status, 200, JSON.stringify(resumed.body));
    assert.equal(resumed.body.id, pilot, 'the same pilot is resumed');
    assert.equal(resumed.body.resumed, true);
    assert.equal(roomPlayers(resumeRoom.world).length, 1, 'no second pilot is created');
    await until(() => !first.commands.isOpen(), 5000);
    assert.equal((await second.nextState()).status, 200);
    const intruder = await client();
    const refused = await intruder.request('join', {
      code: 'RESUME',
      resumeKey: 'wrong',
      resume: pilot,
    });
    assert.equal(refused.status, 410, 'a wrong identity key cannot resume');
    assert.equal(roomPlayers(resumeRoom.world).length, 1);
    second.connection.close();
    await until(
      () =>
        ![...app.connections].some(
          (connection) => connection.session.player?.id === pilot && !connection.session.closed,
        ),
      15000,
    );
    const third = await client();
    const again = await third.request('join', {
      code: 'RESUME',
      resumeKey: key,
      resume: pilot,
    });
    assert.equal(again.status, 200, 'a dropped connection leaves the pilot resumable');
    assert.equal(again.body.id, pilot);
  }
  console.log(
    'Native RTC: two clients, UDP confirmed, pilot resume after reconnection, reliable commands/replay, lossy relay, prepaid purchase, Spitfire, shared wash/sparkles, office pistol refused, HTTP gameplay refused.',
  );
  // New vehicles share the same native UDP sessions and command leases.
  await alphaClient.request('reset');
  const driver = playerById(gameRoom.world, alphaJoined.body.id),
    operator = playerById(gameRoom.world, bravoJoined.body.id);
  const helicopter = app.game.createVehicle(gameRoom, 'helicopter');
  helicopter.state.p = [2, 2, 2];
  helicopter.state.q = [0, 0, 0, 1];
  app.game.assign(gameRoom, driver, helicopter, 'pilot', null);
  app.game.assign(gameRoom, operator, helicopter, 'copilot', null);
  const rocket = await alphaClient.request('heavy-fire', {
    weapon: 'rocket',
    shot: 'udp-rocket',
    occupation: driver.occupation,
    vehicle: helicopter.id,
    direction: [0, 0, -1],
  });
  assert.equal(rocket.status, 200);
  assert.equal(
    rocket.body.vehicles.find((vehicle) => vehicle.id === helicopter.id).supplies.ammo.rocket,
    29,
  );
  const launch = await bravoClient.request('heavy-fire', {
    weapon: 'missile',
    shot: 'udp-missile',
    occupation: operator.occupation,
    vehicle: helicopter.id,
    direction: [0, 0, -1],
  });
  assert.equal(launch.status, 200);
  const observer = await alphaClient.nextState();
  assert.equal(observer.status, 200);
  assert.equal(
    observer.body.vehicles.find((vehicle) => vehicle.id === helicopter.id).state.hp,
    200,
  );
  assert.ok(observer.body.ordnance.some((round) => round.shot === 'udp-missile'));
  // The copilot's browser detonates its missile and reports the impact.
  const detonation = await bravoClient.request('heavy-impact', {
    shot: 'udp-missile',
    weapon: 'missile',
    p: [2, 2, 1],
    enemies: [],
    vehicles: [],
    players: [],
    kills: [],
  });
  assert.equal(detonation.status, 200);
  assert.ok(!detonation.body.ordnance.some((round) => round.shot === 'udp-missile'));
  assert.ok(
    detonation.body.effects.some(
      (effect) => effect.shot === 'udp-missile' && effect.kind === 'blast',
    ),
  );
  const truck = app.game.createVehicle(gameRoom, 'flaktruck');
  truck.state.p = [-2, 2, 2];
  truck.state.q = [0, 0, 0, 1];
  app.game.assign(gameRoom, driver, truck, 'pilot', null);
  app.game.assign(gameRoom, operator, truck, 'cannon', null);
  const proximity = await bravoClient.request('heavy-fire', {
    weapon: 'proximity',
    shot: 'udp-proximity',
    occupation: operator.occupation,
    vehicle: truck.id,
    direction: [0, Math.sin(Math.PI / 36), -Math.cos(Math.PI / 36)],
    proximity: 12.5,
  });
  assert.equal(proximity.status, 200);
  const view = await alphaClient.nextState();
  assert.equal(
    view.body.vehicles.find((vehicle) => vehicle.id === truck.id).supplies.ammo.proximity,
    99,
  );
  assert.ok(
    view.body.ordnance.some((round) => round.shot === 'udp-proximity' && round.proximity === 12.5),
  );
  assert.equal(
    (
      await alphaClient.request('heavy-fire', {
        weapon: 'proximity',
        shot: 'udp-driver-blocked',
        direction: [0, 0, -1],
      })
    ).status,
    409,
  );
  console.log(
    'Support vehicles over two native UDP peers: H2 200 HP/rockets/missile/detonation, D2 settings/stocks, observer snapshots and seat authorization.',
  );
  // A closed negotiation must settle its HTTP request and release its slot.
  class NeverGathers {
    onDataChannel() {}
    onStateChange() {}
    onGatheringStateChange() {}
    setRemoteDescription() {}
    close() {}
  }
  const failing = createGameServer({ Peer: NeverGathers, offerTimeout: 10 });
  await new Promise((resolve) => failing.server.listen(0, '127.0.0.1', resolve));
  try {
    for (let attempt = 0; attempt < 18; attempt++) {
      const result = await fetch(
        'http://127.0.0.1:' + failing.server.address().port + '/rtc/offer',
        {
          method: 'POST',
          body: JSON.stringify({ v: 1, sdp: 'm=application' }),
          signal: AbortSignal.timeout(1000),
        },
      );
      assert.equal(result.status, 400, 'failed negotiation releases admission capacity');
    }
    assert.equal(failing.connections.size, 0);
  } finally {
    await failing.close();
  }
} finally {
  for (const client of clients) client.close();
  await app.close();
  cleanup();
}
