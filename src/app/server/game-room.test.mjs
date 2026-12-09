// The room over a real connection (src/engine/net/game-connection.ts on its WebSocket fallback):
// joining, commands and their replies, other players' motion, refusals, drops and leaving.
import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { matchMaker } from '@colyseus/core';
import { createGameServer } from './index.js';
import { PRESENCE_MS } from './game.ts';
import { GameConnection } from '../../engine/net/game-connection.ts';
import { initialState } from '../../mechanics/player/pilot.components.ts';
import { playerById, roomPlayers } from '../../mechanics/player/server/room-players.entities.ts';

const app = await createGameServer();
await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
globalThis.location = new URL('http://127.0.0.1:' + app.server.address().port + '/');
after(() => app.close());

const until = async (condition, what) => {
  for (let attempt = 0; attempt < 200 && !condition(); attempt++)
    await new Promise((resolve) => setTimeout(resolve, 25));
  assert.ok(condition(), what);
};

test('two players share a room: motion, commands, refusals and leaving', async () => {
  const motions = [];
  const alpha = new GameConnection({ onMotion: (motion) => motions.push(motion) });
  const bravo = new GameConnection();
  const alphaJoined = await alpha.join({ code: 'NETTEST', name: 'Alpha' });
  const bravoJoined = await bravo.join({ code: 'nettest', name: 'Bravo' });
  assert.equal(alpha.transport, 'tcp', 'Node has no WebTransport: the WebSocket carries the game');
  assert.equal(bravoJoined.snapshot.code, 'NETTEST', 'room codes match whatever their case');
  await until(() => alpha.snapshot().pilots.length === 2, 'each sees the other pilot');
  const room = app.game.rooms.get('NETTEST');

  // Motion goes by the unreliable channel and reaches the other player, checked: a malformed
  // one stops at the server, a field the game does not know does not travel, and the motion of
  // a vehicle its sender does not pilot is not relayed.
  bravo.observe(bravo.snapshot(), bravoJoined.id);
  const own = { ...initialState(), missile: null };
  bravo.send({
    pilotMotion: { ...own, ground: { scene: 'base', body: 'flat' } },
    vehicleMotion: null,
  });
  bravo.send({
    pilotMotion: { ...own, fire: true, sneaky: 'field' },
    vehicleMotion: { id: 'vehicle-x', p: [1, 2, 3], q: [0, 0, 0, 1], v: [0, 0, 0], hp: 50 },
  });
  await until(() => motions.some((motion) => motion.peer === bravoJoined.id), 'motion arrives');
  const [relayed] = motions;
  assert.equal(relayed.seq, 2, 'numbered as it was sent, the malformed one dropped');
  assert.equal(relayed.pilotMotion.fire, false, 'only a player in a seat with a gun fires');
  assert.equal('sneaky' in relayed.pilotMotion, false);
  assert.equal(relayed.vehicleMotion, null, 'a vehicle moves by its pilot alone');

  // A command whose answer is the room: the reply carries the state after it.
  const started = await alpha.request('start', {});
  assert.equal(started.phase, 'prep', 'the reply is the room after the command');
  await assert.rejects(alpha.request('nope', {}), (error) => error.status === 404);

  // Over the rate, commands are refused one by one and the connection stays.
  const statuses = [];
  for (let batch = 0; batch < 5; batch++)
    await Promise.all(
      Array.from({ length: 30 }, () =>
        alpha.request('ground-report', {}).then(
          () => statuses.push(200),
          (error) => statuses.push(error.status),
        ),
      ),
    );
  assert.ok(statuses.includes(429), 'commands over the rate get 429');
  assert.equal(alpha.closed, false);

  // Leaving on purpose frees the seat at once.
  bravo.leave();
  await until(
    () =>
      !roomPlayers(room.world).some((player) => player.id === bravoJoined.id && player.vehicle_id),
    'the seat is freed',
  );
  await until(
    () => !alpha.snapshot().pilots.some((pilot) => pilot.id === bravoJoined.id),
    'the leaver is gone from the room',
  );
  assert.ok(alphaJoined.id);
  alpha.leave();
});

test('a dropped connection comes back to the same pilot', async () => {
  let reconnected = false;
  const player = new GameConnection({
    onReconnecting: (reconnecting) => (reconnected ||= !reconnecting),
  });
  const joined = await player.join({ code: 'DROPTEST', name: 'Revenant' });
  const room = app.game.rooms.get('DROPTEST');
  // Colyseus waits 5 s of uptime before reconnecting a room: not in a test.
  player['room'].reconnection.minUptime = 0;
  void player['room'].leave(false);
  await until(() => reconnected, 'it reconnects by itself');
  assert.ok(playerById(room.world, joined.id), 'the pilot was kept');
  const state = await player.request('start', {});
  assert.ok(
    state.pilots.some((pilot) => pilot.id === joined.id),
    'and plays on',
  );
  player.leave();
});

test('a connected player stays while its page sends nothing', async () => {
  // A page that compiles its shaders, or hidden in the background, may fall silent for long.
  const silent = new GameConnection();
  const joined = await silent.join({ code: 'SILENT', name: 'Muet' });
  const room = app.game.rooms.get('SILENT');
  const clock = app.game.now;
  const start = clock();
  app.game.now = () => start + PRESENCE_MS * 2;
  try {
    matchMaker.getLocalRoomById(silent['room'].roomId).step();
    assert.ok(playerById(room.world, joined.id), 'its pilot is kept');
  } finally {
    app.game.now = clock;
  }
  silent.leave();
});
