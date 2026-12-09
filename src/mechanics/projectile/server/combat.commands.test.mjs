// What a seat may fire and where it leaves: the server reads the vehicle's magazines
// (`Magazines`) and its heavy gun (`HeavyGun`), from its recipe, never the vehicle's name.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from '../../../app/server/game.ts';
import { roomPlayers } from '../../player/server/room-players.entities.ts';
import { VEHICLES } from '../../../catalog/vehicles.ts';
import { inFlight } from '../../heavy-gun/server/ordnance.entities.ts';

/** A player seated at `seat` of a new vehicle of `type`, resting on the office floor. */
function aboard(type, seat) {
  const game = new Game({ now: () => 100000 });
  const { id } = game.join({ code: 'GUNNERS', name: 'Alpha' });
  const room = game.rooms.get('GUNNERS');
  const player = roomPlayers(room.world).find((pilot) => pilot.id === id);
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
  const command = (name, body) => game.command('GUNNERS', id, name, body);
  return { room, vehicle, command };
}

test("a machine gun's rounds are counted against its seat's magazine", () => {
  const { vehicle, command } = aboard('tank', 'top');
  const before = vehicle.supplies.ammo.top;
  const { reply } = command('aircraft-fire', { shots: ['a', 'b'], weapon: 'top' });
  assert.equal(reply.allowed, true);
  assert.equal(vehicle.supplies.ammo.top, before - 2);
  assert.throws(
    () => command('aircraft-fire', { shots: ['c'], weapon: 'coax' }),
    /Poste armé requis/,
    'the coaxial gun belongs to the cannon seat',
  );
});

test('a heavy weapon fires only from the seat its magazine names', () => {
  const { vehicle, command } = aboard('tank', 'cannon');
  const before = vehicle.supplies.ammo.he;
  command('heavy-fire', { shot: 'one', weapon: 'he', direction: [0, 0, -1] });
  assert.equal(vehicle.supplies.ammo.he, before - 1);
  const driver = aboard('tank', 'pilot');
  assert.throws(
    () => driver.command('heavy-fire', { shot: 'two', weapon: 'he', direction: [0, 0, -1] }),
    /Arme indisponible/,
  );
});

test("a heavy round leaves from the vehicle's muzzle, not its centre", () => {
  const { room, vehicle, command } = aboard('tank', 'cannon');
  command('heavy-fire', { shot: 'one', weapon: 'he', direction: [0, 0, -1] });
  const [shell] = inFlight(room.world);
  const fromCentre = Math.hypot(...shell.p.map((value, axis) => value - vehicle.state.p[axis]));
  assert.ok(fromCentre > 0.01, 'the shell leaves the barrel, ahead of the hull');
});
