// A vehicle's motion as its pilot reports it: a malformed pose refuses the whole, a control
// out of range is brought back, a missing one takes its rest value.
import '../../../scripts/normal-dossiers.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkedVehicleMotion } from './vehicle-motion.rules.ts';

const reported = (fields = {}) => ({
  id: 'vehicle-1',
  p: [1, 2, 3],
  q: [0, 0, 0, 1],
  v: [4, 0, 0],
  hp: 80,
  ...fields,
});

test('a malformed id, pose or hit points refuse the motion', () => {
  for (const fields of [
    { id: '' },
    { id: 7 },
    { p: [NaN, 0, 0] },
    { p: [0, 0] },
    { q: [0, 0, 0, 0] },
    { v: 'fast' },
    { hp: -1 },
    { hp: Infinity },
  ])
    assert.equal(checkedVehicleMotion(reported(fields)), null, JSON.stringify(fields));
  assert.equal(checkedVehicleMotion(null), null);
  assert.equal(checkedVehicleMotion('vehicle-1'), null);
});

test('controls are brought within their range, a missing one rests', () => {
  const motion = checkedVehicleMotion(
    reported({ gas: 3, steer: -9, collective: 'up', trailerAngle: 100, landed: 'yes', wing: 0 }),
  );
  assert.equal(motion.gas, 1);
  assert.equal(motion.steer, -1);
  assert.equal(motion.collective, 0, 'malformed: at rest');
  assert.ok(motion.trailerAngle > 0 && motion.trailerAngle < 100);
  assert.equal(motion.landed, false, 'only true lands');
  assert.equal(motion.wing, 0);
  assert.equal(motion.engine, 1, 'missing: running');
  assert.equal(motion.rotorPower, 1);
  assert.deepEqual(motion.omega, [0, 0, 0]);
});

test('only the known fields are kept', () => {
  const motion = checkedVehicleMotion(reported({ type: 'tank', ready: 1, extra: { deep: true } }));
  assert.equal('type' in motion, false);
  assert.equal('ready' in motion, false);
  assert.equal('extra' in motion, false);
});
