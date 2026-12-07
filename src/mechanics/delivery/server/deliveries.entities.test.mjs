import assert from 'node:assert/strict';
import { Game } from '../../../app/server/game.ts';
import { loadServerPhysics } from '../../../world/office/server/office.physics.ts';
import { DELIVERY_SPEED } from '../delivery.components.ts';
import { dropParcel, parcels } from './deliveries.entities.ts';
import { stationList } from '../../station/server/stations.entities.ts';
import { roomPlayers } from '../../player/server/room-players.entities.ts';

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
now += 100;
game.advance(room);
const entities = room.world.size;
const [parcel] = parcels(room.world);
assert.ok(parcel && parcel.y < height, 'it falls');
assert.ok(!stationList(room.world).some((station) => station.kind === 'radar'));
now += ((height + 0.01) / DELIVERY_SPEED) * 1000;
for (const pilot of roomPlayers(room.world)) pilot.seen = now;
game.advance(room);
assert.equal(parcels(room.world).length, 0, 'landed, it leaves the falling parcels');
assert.equal(room.world.size, entities, 'the parcel left the world, its station entered it');
assert.ok(
  stationList(room.world).some((station) => station.kind === 'radar'),
  'it becomes its equipment',
);
