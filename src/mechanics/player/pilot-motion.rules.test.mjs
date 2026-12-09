// A player's own motion as its client reports it: a malformed walking body refuses the whole,
// every other field is brought back to its shape or rests.
import '../../../scripts/normal-dossiers.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkedPilotMotion } from './pilot-motion.rules.ts';

const ground = (body = {}) => ({
  scene: 'base',
  epoch: 'arena-1',
  body: { id: 1, x: 1, z: 2, vx: 0, vz: 0, face: 0, ...body },
});

test('a malformed walking body refuses the motion', () => {
  assert.equal(checkedPilotMotion({ ground: ground({ x: NaN }) }), null);
  assert.equal(checkedPilotMotion({ ground: { ...ground(), scene: 'moon' } }), null);
  assert.equal(checkedPilotMotion(null), null);
  assert.deepEqual(checkedPilotMotion({ ground: ground() }).ground, ground());
});

test('every other field takes its shape or its rest value', () => {
  const motion = checkedPilotMotion({
    vehicle: 'x'.repeat(200),
    seat: 'pilot',
    fire: 'yes',
    rounds: -4,
    skids: [[1, 2, 3, 4, 5, 6, 7, 8], 'skid', [NaN, 0, 0, 0, 0, 0, 0, 0]],
    turretDirection: [0, 1],
    missile: { shot: 'shot-1', p: [0, 0, 0], v: [NaN, 0, 0] },
  });
  assert.equal(motion.vehicle, null);
  assert.equal(motion.seat, 'pilot');
  assert.equal(motion.fire, false, 'only true fires');
  assert.equal(motion.rounds, 0);
  assert.deepEqual(motion.skids, [[1, 2, 3, 4, 5, 6, 7, 8]]);
  assert.equal(motion.turretDirection.length, 3);
  assert.equal(motion.missile, null);
  assert.equal(motion.ground, null);
});
