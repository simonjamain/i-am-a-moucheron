import assert from 'node:assert/strict';
import { createGameWorld } from '../../engine/ecs/ecs.ts';
import {
  InsectSoul,
  PlayerSoul,
  StaffSoul,
  addSoul,
  leaveQueue,
  pruneSouls,
  soulOf,
  souls,
} from './souls.ts';

const room = { code: 'SOULS', world: createGameWorld(64), soulSeq: 0 };
const insect = addSoul(room, 'enemy', '1:0', 'Moucheron');
const player = addSoul(room, 'player', 'p1', 'Alice');
const saint = addSoul(room, 'enemy', 'staff:saint', 'Saint Pierre', 'purgatory', 'saint');

// What a soul is decides its tag; the queue keeps the order of arrival.
assert.deepEqual(souls(room.world), [insect, player, saint]);
assert.deepEqual(souls(room.world, PlayerSoul), [player]);
assert.deepEqual(souls(room.world, StaffSoul), [saint]);
assert.deepEqual(souls(room.world, InsectSoul), [insect]);
assert.equal(soulOf(room.world, saint.id), saint);

// A player who leaves the queue is gone, and gone souls leave the world.
leaveQueue(room.world, 'p1');
assert.equal(player.status, 'gone');
assert.equal(insect.status, 'waiting');
pruneSouls(room.world);
assert.deepEqual(souls(room.world), [insect, saint]);
assert.equal(room.world.size, 2);
