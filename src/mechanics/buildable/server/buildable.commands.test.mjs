// Who may build from a vehicle: the server reads what the vehicle builds (`Builder`, from its
// recipe's `builder` part), never the vehicle's name.
import assert from 'node:assert/strict';
import { Game } from '../../../app/server/game.ts';
import { roomPlayers } from '../../player/server/room-players.entities.ts';
import { VEHICLES } from '../../../catalog/vehicles.ts';

const game = new Game({ now: () => 100000 });
const { id } = game.join({ code: 'BUILDERS', name: 'Alpha' });
const room = game.rooms.get('BUILDERS');
room.dollars = 1000;
const player = roomPlayers(room.world).find((pilot) => pilot.id === id);
const sentryNear = (vehicle) => ({
  action: 'build',
  kind: 'sentry',
  a: [vehicle.state.p[0] + 0.05, vehicle.state.p[2]],
  angle: 0,
  epoch: room.base.epoch,
});
/** Seats the player in a new vehicle of `type`, resting on the office floor. */
function aboard(type, seat) {
  const vehicle = game.createVehicle(room, type, 'purchase');
  Object.assign(vehicle.state, {
    p: [0.4, VEHICLES[type].gear, 0.4],
    q: [0, 0, 0, 1],
    v: [0, 0, 0],
    landed: true,
  });
  player.mode = 'flight';
  player.vehicle_id = vehicle.id;
  player.seat = seat;
  return vehicle;
}
const build = (body) => () => game.command('BUILDERS', id, 'ground-defense', body);

// A vehicle without a `builder` part builds nothing.
const fighter = aboard('fighter', 'pilot');
assert.throws(build(sentryNear(fighter)), /réservée/);

// Building behind the vehicle (`rear`) belongs to its driver.
const castor = aboard('castor', 'pilot');
const before = room.dollars;
build(sentryNear(castor))();
assert.ok(room.dollars < before, 'the Castor driver builds and pays');

// Dropping below it (`airdrop`) belongs to every seat.
const flyingCastor = aboard('flyingcastor', 'passenger2');
assert.doesNotThrow(build({ ...sentryNear(flyingCastor), action: 'build' }));
