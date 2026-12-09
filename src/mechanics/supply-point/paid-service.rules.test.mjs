import assert from 'node:assert/strict';
import { fullAmmo, FUEL_SECONDS } from '../magazine/logistics.rules.ts';
import { advancePaidService, fairServiceShares, withinService } from './paid-service.rules.ts';
import { VEHICLE_PROFILES } from '../../catalog/vehicles.ts';

const station = { kind: 'refuel', x: 0, y: 0, z: 0 };
const vehicle = (id, position = [0, 0.03, 0], type = 'fighter', supplyPoint) => ({
  id,
  type,
  magazines: VEHICLE_PROFILES[type].magazines,
  supplyPoint,
  state: { p: position, landed: false, hp: 50, engine: 1, wing: 1, v: [2, 0, 0] },
  supplies: {
    fuel: 0,
    ammo: Object.fromEntries(
      (type === 'castor' ? [] : Object.keys(VEHICLE_PROFILES[type].magazines)).map((key) => [
        key,
        0,
      ]),
    ),
    revision: 0,
  },
});

assert.deepEqual(fairServiceShares([1, 1, 5], 1.5), [0.5, 0.5, 0.5]);
assert.deepEqual(
  fairServiceShares([0.1, 1, 5], 1.5).map((share) => +share.toFixed(6)),
  [0.1, 0.7, 0.7],
);
const first = vehicle('a');
const second = vehicle('b');
assert.ok(withinService(first, [station]), 'moving airborne plane must receive service');
assert.ok(!withinService(vehicle('far', [1, 0, 0]), [station]));
const noMoney = advancePaidService([first], [station], 0);
assert.equal(noMoney.spent, 0);
assert.equal(first.state.hp, 50);
assert.equal(first.supplies.fuel, 0);
assert.equal(advancePaidService([first], [station], -5).dollars, -5, 'existing bank debt survives');
assert.equal(first.state.hp, 50, 'no service can be bought while in debt');
const limited = advancePaidService([first, second], [station], 0.1);
assert.ok(Math.abs(limited.spent - 0.1) < 1e-9);
assert.equal(limited.dollars, 0);
assert.ok(first.state.hp > 50);
assert.equal(first.state.hp, second.state.hp);
assert.equal(first.supplies.fuel, second.supplies.fuel);
assert.equal(first.supplies.revision, 1);
const outside = vehicle('outside', [2, 0, 0]);
assert.equal(advancePaidService([outside], [station], 20).spent, 0);
assert.equal(outside.state.hp, 50);
const solo = vehicle('solo');
const partial = advancePaidService([solo], [station], 20, {}, 5);
const full = advancePaidService([solo], [station], 20 - partial.spent, {}, 5);
assert.equal(solo.state.hp, 100);
assert.equal(solo.supplies.fuel, FUEL_SECONDS);
assert.equal(solo.supplies.ammo.pilot, fullAmmo(VEHICLE_PROFILES.fighter.magazines).pilot);
assert.ok(partial.spent + full.spent > 0 && partial.spent + full.spent < 20);
const mobile = vehicle('mobile', [0, 0.3, 0]);
const castor = vehicle('castor', [0, 0.3, 0], 'castor', { radius: 0.5 });
assert.ok(withinService(mobile, [], [castor]));
assert.ok(withinService(castor, []), 'a vehicle that serves serves itself');
assert.ok(!withinService(vehicle('far-mobile', [0, 0.3, 0.6]), [], [castor]), 'out of its reach');
console.log('Paid service: fair allocation, moving flight, no free recharge, capacities OK');
