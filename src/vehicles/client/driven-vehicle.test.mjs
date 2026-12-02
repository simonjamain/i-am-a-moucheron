// The vehicle a client drives (src/vehicles/client/driven-vehicle.ts): the throttle moves it,
// the game's state is written back each step, and a pose the game moves it to (respawn, server
// correction) is adopted rather than fought.
import assert from 'node:assert/strict';
import { MAP } from '../../common/scale.ts';
import { loadRapier } from '../../engine/physics/physics-world.ts';
import { VEHICLES } from '../fleet.ts';
import { DrivenVehicle } from './driven-vehicle.ts';

const R = await loadRapier(() => import('@dimforge/rapier3d-compat'));
const DT = 1 / 60;
const solids = [];
const driven = new DrivenVehicle(R, solids);
const state = (x) => ({
  p: [x, VEHICLES.castor.gear + 0.002, 0],
  q: [0, 0, 0, 1],
  v: [0, 0, 0],
  hp: 100,
  fuelAvailable: true,
});
const drive = (s, forward, seconds) => {
  for (let t = 0; t < seconds; t += DT)
    driven.step('c1', 'castor', s, { forward, turn: 0 }, DT, null);
};

// Settles, then drives forward (-Z) under the throttle.
const castor = state(0);
drive(castor, 0, 1);
const z0 = castor.p[2];
drive(castor, 1, 2);
assert.ok(z0 - castor.p[2] > MAP.metres(0.2), `moves forward: ${z0} -> ${castor.p[2]}`);
assert.equal(castor.landed, true, 'the rig writes back the game state');
assert.ok(castor.gas > 0.9, 'and the throttle it applied');

// The game moves it (respawn): the rig starts from there.
const moved = { ...castor, p: [MAP.metres(3), castor.p[1], 0], v: [0, 0, 0] };
drive(moved, 0, 0.5);
assert.ok(Math.abs(moved.p[0] - MAP.metres(3)) < MAP.metres(0.1), `adopted: ${moved.p[0]}`);

// Another vehicle (a new id) gets its own rig; an unknown or flying type is left alone.
const tank = { ...state(MAP.metres(-3)) };
driven.step('t1', 'tank', tank, { forward: 0, turn: 0 }, DT, null);
assert.ok(driven.rig(), 'a rig for the tank');
const plane = { ...state(0) };
driven.step('p1', 'fighter', plane, { forward: 1, turn: 0 }, DT, null);
assert.deepEqual(plane.p, state(0).p, 'aircraft are not driven here');
console.log('PASS: driven vehicle moves, writes back, adopts teleports, one rig per vehicle.');
