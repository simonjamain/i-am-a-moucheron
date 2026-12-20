import assert from 'node:assert/strict';
import test from 'node:test';
import { testScene } from '../../../scripts/test-scene.mjs';
import {
  createMidgeRig,
  createStillMidge,
} from '../../elements/creatures/midge/client/midge.view.ts';
import { disposeModel } from './scene-nodes.ts';

/** The bone matrices the shader reads, as the scene prepares them before drawing. */
const drawn = (rig) => {
  rig.skeleton.prepare(true);
  return [...rig.skeleton.getTransformMatrices(rig.mesh)];
};

// A still rig (a corpse) is drawn in the pose it was given, and takes a new pose like any other.
test('a still rig keeps its pose and takes the next one', () => {
  const still = createMidgeRig(testScene),
    moving = createMidgeRig(testScene);
  still.pose(0.3).still();
  assert.deepEqual(drawn(still), drawn(moving.pose(0.3)));
  // Its nodes no longer move it: the skeleton is not computed again.
  const before = drawn(still);
  for (const node of Object.values(still.bones)) node.position.x += 1;
  assert.deepEqual(drawn(still), before);
  assert.deepEqual(drawn(still.pose(0.7)), drawn(moving.pose(0.7)));
  assert.notDeepEqual(drawn(still), before);
  assert.deepEqual(drawn(still.still()), drawn(moving));
});

// A still copy (a soul far down the queue) is drawn as a rig at rest, and shares its skeleton:
// removing one copy leaves the others their bones.
test('still copies are drawn as a rig at rest and outlive one another', () => {
  const rig = createMidgeRig(testScene),
    first = createStillMidge(testScene),
    second = createStillMidge(testScene);
  assert.deepEqual([...first.mesh.skeleton.getTransformMatrices(first.mesh)], drawn(rig));
  assert.equal(first.mesh.skeleton, second.mesh.skeleton);
  assert.deepEqual(
    first.mesh.getBoundingInfo().minimum.asArray(),
    rig.mesh.getBoundingInfo().minimum.asArray(),
  );
  assert.deepEqual(
    first.mesh.getBoundingInfo().maximum.asArray(),
    rig.mesh.getBoundingInfo().maximum.asArray(),
  );
  disposeModel(first.container);
  assert.ok(second.mesh.skeleton.bones.length > 0);
  assert.equal(testScene.skeletons.includes(second.mesh.skeleton), true);
});
