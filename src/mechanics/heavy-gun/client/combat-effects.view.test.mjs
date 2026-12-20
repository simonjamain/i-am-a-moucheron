import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { testScene } from '../../../../scripts/test-scene.mjs';
import { CombatEffects } from './combat-effects.view.ts';

/** What an effect shows: where it stands, and each of its meshes' place, size, turn and opacity. */
const shown = (effects) =>
  effects.items.map((effect) => ({
    at: effect.group.position.asArray(),
    turn: effect.group.rotationQuaternion?.asArray() ?? null,
    enabled: effect.group.isEnabled(),
    meshes: effect.group.getChildMeshes(false).map((mesh) => ({
      name: mesh.name,
      enabled: mesh.isEnabled(),
      position: mesh.position.asArray(),
      scaling: mesh.scaling.asArray(),
      rotation: mesh.rotation.asArray(),
      alpha: mesh.material.alpha,
    })),
  }));
const play = (effects, seconds) => {
  for (let elapsed = 0; elapsed < seconds; elapsed += 1 / 60) effects.update(1 / 60);
};

// An effect that ended serves again (its meshes and materials are kept): the next one must show
// exactly what a newly built one shows, from its first frame to its last.
test('a blast shown again is the blast built anew', () => {
  const again = new CombatEffects(testScene),
    anew = new CombatEffects(testScene);
  again.blast(new Vector3(1, 2, 3), 0.5);
  play(again, 5);
  assert.equal(again.items.length, 0, 'the first blast ended');
  const meshes = testScene.meshes.length;
  again.blast(new Vector3(4, 5, 6), 0.5);
  assert.equal(testScene.meshes.length, meshes, 'no mesh is built for the second blast');
  anew.blast(new Vector3(4, 5, 6), 0.5);
  assert.deepEqual(shown(again), shown(anew));
  for (const seconds of [0.1, 0.5, 2]) {
    play(again, seconds);
    play(anew, seconds);
    assert.deepEqual(shown(again), shown(anew));
  }
});

test('a muzzle flash shown again is the flash built anew', () => {
  const again = new CombatEffects(testScene),
    anew = new CombatEffects(testScene);
  again.muzzle(new Vector3(1, 0, 0), new Vector3(0, 1, 0));
  play(again, 0.2);
  assert.equal(again.items.length, 0, 'the first flash ended');
  const meshes = testScene.meshes.length;
  for (const effects of [again, anew]) effects.muzzle(new Vector3(0, 3, 0), new Vector3(1, 0, 0));
  assert.equal(testScene.meshes.length, meshes + 2, 'only the new flash builds its two meshes');
  assert.deepEqual(shown(again), shown(anew));
  again.update(1 / 60);
  anew.update(1 / 60);
  assert.deepEqual(shown(again), shown(anew));
});
