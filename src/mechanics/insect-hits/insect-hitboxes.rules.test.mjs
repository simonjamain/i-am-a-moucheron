// Hit volumes of the insects (src/mechanics/insect-hits/insect-hitboxes.rules.ts): a volume moves
// only when a query may touch it, and a shot still meets what it would meet with every volume
// moved at every frame.
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { loadPhysics } from '../../engine/physics/havok.ts';
import { testScene } from '../../../scripts/test-scene.mjs';
import { InsectHitboxes } from './insect-hitboxes.rules.ts';

const havok = await loadPhysics();
const scene = testScene;
let seed = 7;
const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const between = (low, high) => low + random() * (high - low);

// A swarm in a 2 m cube: midges (spheres) and longer insects (capsules), some of them scaled.
const insects = new Map();
for (let index = 0; index < 300; index++) {
  const model = new TransformNode('insect' + index, scene);
  model.metadata =
    index % 3
      ? { sphereRadius: 0.012 }
      : { hitEllipsoid: [0.01, 0.008, 0.03], hitCentre: [0, 0.004, 0.01], hitTolerance: 1.3 };
  model.rotationQuaternion = new Quaternion();
  model.scaling.setAll(index % 5 ? 1 : 2.5);
  insects.set(index, model);
}
const moveSwarm = (stride) => {
  for (const model of insects.values()) {
    model.position.addInPlaceFromFloats(
      between(-stride, stride),
      between(-stride, stride),
      between(-stride, stride),
    );
    Quaternion.RotationYawPitchRollToRef(
      between(0, 6),
      between(0, 6),
      between(0, 6),
      model.rotationQuaternion,
    );
  }
};
for (const model of insects.values())
  model.position.set(between(-1, 1), between(-1, 1), between(-1, 1));

const lazy = new InsectHitboxes(havok);
// The reference moves every volume before each query, as a frame used to.
const eager = new InsectHitboxes(havok);
const moveEvery = () => eager.contact(Vector3.Zero(), 1e6);
const killed = new Set();
let hits = 0,
  blasts = 0;
for (let frame = 0; frame < 45; frame++) {
  // Still, creeping, then leaping insects; one dies now and then.
  moveSwarm([0, 0.004, 0.3][frame % 3]);
  if (frame % 7 === 3) killed.add(Math.floor(between(0, 300)));
  lazy.sync(insects, killed);
  eager.sync(insects, killed);
  // Most frames fire a few shots, some none: volumes left behind must not be met later.
  const shots = frame % 4 === 1 ? 0 : 12;
  for (let shot = 0; shot < shots; shot++) {
    const origin = new Vector3(between(-1.2, 1.2), between(-1.2, 1.2), between(-1.2, 1.2));
    // Aimed near an insect, where it is or a little aside: such small volumes are seldom met by chance.
    const aimed = insects.get(Math.floor(between(0, 300))).position;
    const direction = aimed
      .subtract(origin)
      .addInPlaceFromFloats(between(-0.02, 0.02), between(-0.02, 0.02), between(-0.02, 0.02));
    const far = between(0.05, 3);
    moveEvery();
    const expected = eager.nearest(origin, direction, far, killed),
      found = lazy.nearest(origin, direction, far, killed);
    assert.equal(found?.id, expected?.id, 'frame ' + frame + ': same insect met');
    if (expected) {
      hits++;
      // Havok computes in single precision: the two worlds agree to its rounding.
      assert.ok(Math.abs(found.distance - expected.distance) < 1e-5, 'same distance');
    }
    const centre = new Vector3(between(-1, 1), between(-1, 1), between(-1, 1));
    const radius = between(0.01, 0.4);
    moveEvery();
    const byId = (first, second) => first.id - second.id;
    const expectedBlast = eager.within(centre, radius).sort(byId),
      foundBlast = lazy.within(centre, radius).sort(byId);
    blasts += expectedBlast.length;
    assert.deepEqual(
      foundBlast.map((entry) => entry.id),
      expectedBlast.map((entry) => entry.id),
      'frame ' + frame + ': same insects within the blast',
    );
  }
}
// The scenario does meet insects, or it would prove nothing.
assert.ok(hits > 100 && blasts > 200, 'shots and blasts meet insects: ' + hits + ', ' + blasts);
lazy.dispose();
eager.dispose();
