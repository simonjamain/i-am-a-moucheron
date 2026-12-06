import assert from 'node:assert/strict';
import { segmentSphere } from '../../mechanics/heavy-gun/ordnance.components.ts';
import { sweptSphereMayTouch } from './swept-broadphase.ts';

// Conservative bounding box: false positives allowed, false negatives not.
const cases = [
  [[0, 0, 0], [1, 0, 0], [0.5, 0, 0], 0.01],
  [[0, 0, 0], [1, 0, 0], [0.5, 1, 0], 1],
  [[1, 0, 0], [0, 0, 0], [0.5, 0, 0], 0.01],
  [[0, 0, 0], [0, 0, 0], [0, 0, 0], 0.01],
  [[0, 0, 0], [0, 0, 0], [4, 0, 0], 0.01],
];
let seed = 0x1234abcd;
const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
for (let trial = 0; trial < 50 * 900; trial++) {
  const start = Array.from({ length: 3 }, () => (rand() - 0.5) * 4);
  const end = start.map((coordinate) => coordinate + (rand() - 0.5) * 0.4);
  const centre = Array.from({ length: 3 }, () => (rand() - 0.5) * 4);
  cases.push([start, end, centre, 0.002 + rand() * 0.1]);
}
for (const [start, end, centre, radius] of cases) {
  if (segmentSphere(start, end, centre, radius) !== null)
    assert.equal(sweptSphereMayTouch(start, end, centre, radius), true, 'no missed exact hit');
}
assert.equal(sweptSphereMayTouch([0, 0, 0], [1, 0, 0], [2, 0, 0], 0.1), false);
console.log('PASS: conservative swept-sphere broad phase (45,000 randomized pairs).');
