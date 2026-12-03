import assert from 'node:assert/strict';
import { Game } from '../../app/server/game.ts';
import { loadServerPhysics } from '../../office/server/office-physics.ts';
import { DELIVERY_SPEED } from '../delivery.ts';
import { dropParcel, parcels } from './deliveries.ts';

// A parcel falls under its parachute from where it was dropped, then becomes its item where it
// lands, and leaves the room's world.
await loadServerPhysics();
let now = 500000;
const game = new Game({ now: () => now });
game.join({ code: 'DROP', name: 'Largueur' });
const room = game.rooms.get('DROP');
const height = 0.05;
dropParcel(room.world, {
  item: 'radar',
  token: 'drop-radar-1',
  x: 1.5,
  y: height,
  z: 2.8,
  fromY: height,
  startedAt: now,
  at: now,
});
const entities = room.world.size;
now += 100;
game.advance(room);
const [parcel] = parcels(room.world);
assert.ok(parcel && parcel.y < height, 'it falls');
assert.ok(!room.equipment.some((station) => station?.kind === 'radar'));
now += ((height + 0.01) / DELIVERY_SPEED) * 1000;
for (const pilot of room.pilots.values()) pilot.seen = now;
game.advance(room);
assert.equal(parcels(room.world).length, 0, 'landed, it leaves the falling parcels');
assert.equal(room.world.size, entities - 1);
assert.ok(
  room.equipment.some((station) => station?.kind === 'radar'),
  'it becomes its equipment',
);
