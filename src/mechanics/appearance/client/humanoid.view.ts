// The players' character: the same Meshy/Mixamo model and animations everywhere.
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { nodeData } from '../../../engine/render/scene-nodes.ts';
import { createCharacter, CHARACTER_HEIGHT, LEGACY_HEIGHT } from './character.view.ts';

type Character = ReturnType<typeof createCharacter>;

// Issue #111: players use the Meshy/Mixamo character, the same model and
// animations everywhere (office, purgatory, turret seat). Nobody carries a weapon.
// `appearance`: id from appearance.rules.ts (default if unknown or not
// loaded yet). metadata.setAppearance(id) swaps the model in place, keeping
// everything attached to the node.
export function makeHumanoid(scene: Scene, appearance?: unknown): TransformNode {
  const model = new TransformNode('humanoide', scene);
  let character: Character;
  const data = nodeData(model);
  function wear(id: unknown) {
    if (character) character.dispose();
    character = createCharacter(scene, id);
    character.container.scaling.setAll(LEGACY_HEIGHT / CHARACTER_HEIGHT);
    character.container.parent = model;
    data.character = character;
    data.appearance = character.appearance;
  }
  data.setAppearance = (id: unknown) => {
    if (id !== character.appearance) wear(id);
  };
  // state: { speed, seated, falling, parachute }
  data.animate = (deltaSeconds: number, state: Parameters<Character['update']>[1] = {}) => {
    character.update(deltaSeconds, state);
  };
  wear(appearance);
  return model;
}
