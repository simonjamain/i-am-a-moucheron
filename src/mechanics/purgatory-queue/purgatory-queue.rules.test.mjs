import assert from 'node:assert/strict';
import test from 'node:test';
import { createGameWorld } from '../../engine/ecs/ecs.ts';
import { Game } from '../../app/server/game.ts';
import { InPurgatory, bodyView, walkersOf } from '../walking/walk-arena.components.ts';
import { acceptPurgatory } from './purgatory-queue.rules.ts';
import { addSoul } from './server/souls.entities.ts';

const row = (id, served = 0) => [id, '1:' + id, 'midge', id, 3, 3, served];
const wire = (queue, epoch = 'e1') => ({
  epoch,
  time: 1000,
  revision: 1,
  events: [],
  eventSeq: 0,
  host: null,
  desk: null,
  bodies: [],
  queue,
});
const bodies = (world) =>
  walkersOf(world, InPurgatory)
    .map(bodyView)
    .sort((first, second) => first.id - second.id);

// A client that keeps the rows it already took (the very arrays, as src/engine/net/room-view.ts
// hands them) ends with the queue of a client that takes every row anew.
test('a queue taken row by row is the queue taken whole', () => {
  const kept = createGameWorld(),
    whole = createGameWorld();
  const first = Array.from({ length: 40 }, (_, index) => row(index + 1));
  let keptArena = acceptPurgatory(kept, null, wire(first), 'me');
  assert.equal(walkersOf(kept, InPurgatory).length, 40);
  // The first soul left, the second is being served, two came, the others are the same rows.
  const second = [row(2, 700), ...first.slice(2), row(41), row(42)];
  keptArena = acceptPurgatory(kept, keptArena, wire(second), 'me');
  acceptPurgatory(whole, null, wire(second.map((known) => [...known])), 'me');
  assert.deepEqual(bodies(kept), bodies(whole));
  assert.equal(bodies(kept)[0].served, 700);
  assert.equal(bodies(kept)[0].z, bodies(whole)[0].z);
  // Another game (a new epoch) with the same rows: every soul is taken anew.
  keptArena = acceptPurgatory(kept, keptArena, wire(second, 'e2'), 'me');
  assert.deepEqual(bodies(kept), bodies(whole));
});

// The room holds a bounded number of entities: a queue that fills it must not stop the game.
test('an insect killed when the room is full is served at once', () => {
  let now = 100000;
  const game = new Game({ now: () => now });
  game.join({ code: 'FULL', name: 'Alpha' });
  const room = game.rooms.get('FULL');
  game.advance(room);
  game.startWave(room);
  now += 1000;
  game.advance(room);
  let queued = 0;
  while (room.world.size < room.world.capacity - 1024)
    addSoul(room, 'enemy', 'filler:' + queued++, 'Moucheron');
  const souls = walkersOf(room.world, InPurgatory).length,
    dollars = room.dollars;
  assert.ok(game.defeatEnemy(room, 0) !== false);
  assert.ok(room.kills.has(0));
  assert.equal(walkersOf(room.world, InPurgatory).length, souls, 'no soul joins a full room');
  assert.ok(room.dollars > dollars, 'the insect pays as if Saint Pierre had served it');
});
