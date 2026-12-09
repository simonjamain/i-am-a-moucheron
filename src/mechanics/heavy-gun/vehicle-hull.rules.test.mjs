import assert from 'node:assert/strict';
import test from 'node:test';
import { sweptVehicle } from './vehicle-hull.rules.ts';
import { VEHICLE_PROFILES } from '../../catalog/vehicles.ts';
import { ACTOR_UNIT } from '../../common/scale.ts';

const identity = [0, 0, 0, 1];
// A vertical shot at `z` actor units behind the vehicle's centre, from far above to far below.
const verticalShot = (z) => [
  [0, 10 * ACTOR_UNIT, z * ACTOR_UNIT],
  [0, -10 * ACTOR_UNIT, z * ACTOR_UNIT],
];

test('a shot through the trailer of an articulated vehicle hits it, following the hitch', () => {
  const truck = (trailerAngle) => ({
    hull: VEHICLE_PROFILES.flaktruck,
    state: { p: [0, 0, 0], q: identity, trailerAngle },
  });
  const [start, end] = verticalShot(3.5);
  assert.notEqual(sweptVehicle(start, end, truck(0)), null, 'trailer straight behind');
  assert.equal(sweptVehicle(start, end, truck(Math.PI / 2)), null, 'trailer swung aside');
});

test('a rigid vehicle is one box', () => {
  const plane = { hull: VEHICLE_PROFILES.fighter, state: { p: [0, 0, 0], q: identity } };
  const [start, end] = verticalShot(0);
  assert.notEqual(sweptVehicle(start, end, plane), null);
  const [farStart, farEnd] = verticalShot(40);
  assert.equal(sweptVehicle(farStart, farEnd, plane), null);
});
