import assert from 'node:assert/strict';
import { createGameWorld } from '../../../engine/ecs/ecs.ts';
import { InPurgatory, walkerById } from '../../walking/walk-arena.components.ts';
import {
  InsectSoul,
  PlayerSoul,
  StaffSoul,
  addSoul,
  leaveQueue,
  soulOfPlayer,
  souls,
} from './souls.entities.ts';

const room = { world: createGameWorld(64), soulSeq: 0 };
const insect = addSoul(room, 'enemy', '1:0', 'Moucheron');
const player = addSoul(room, 'player', 'p1', 'Alice');
const saint = addSoul(room, 'enemy', 'staff:saint', 'Saint Pierre', 'saint');

// What a soul is decides its tag; the queue keeps the order of arrival.
assert.deepEqual(souls(room.world), [insect, player, saint]);
assert.deepEqual(souls(room.world, PlayerSoul), [player]);
assert.deepEqual(souls(room.world, StaffSoul), [saint]);
assert.deepEqual(souls(room.world, InsectSoul), [insect]);
assert.equal(walkerById(room.world, InPurgatory, saint.id), saint);
assert.equal(soulOfPlayer(room.world, 'p1'), player);

// A soul is a walker of the purgatory: an insect's stands on its queue place, a player walks.
assert.ok(insect.fixed);
assert.ok(!player.fixed);
assert.equal(insect.health, insect.maxHealth);

// A player who leaves the queue leaves the world.
leaveQueue(room.world, 'p1');
assert.deepEqual(souls(room.world), [insect, saint]);
assert.equal(soulOfPlayer(room.world, 'p1'), undefined);
assert.equal(room.world.size, 2);
