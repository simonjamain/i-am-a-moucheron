// The players' character: the same Meshy/Mixamo model and animations everywhere.
import type * as THREE from 'three/webgpu';
import type { Three } from '../../common/types.ts';
import { createCharacter, CHARACTER_HEIGHT, LEGACY_HEIGHT } from './character-model.ts';

type Character = ReturnType<typeof createCharacter>;

// Issue #111: players use the Meshy/Mixamo character, the same model and
// animations everywhere (office, purgatory, turret seat). Nobody carries a weapon.
// `appearance`: id from character-appearances.ts (default if unknown or not
// loaded yet). userData.setAppearance(id) swaps the model in place, keeping
// everything attached to the group.
export function makeHumanoid(THREE: Three, appearance?: unknown): THREE.Group {
  const model = new THREE.Group();
  let character: Character;
  function wear(id: unknown) {
    if (character) model.remove(character.container);
    character = createCharacter(THREE, id);
    character.container.scale.setScalar(LEGACY_HEIGHT / CHARACTER_HEIGHT);
    model.add(character.container);
    model.userData.character = character;
    model.userData.appearance = character.appearance;
  }
  model.userData = {
    setAppearance(id: unknown) {
      if (id !== character.appearance) wear(id);
    },
    // state: { speed, seated, falling, parachute }
    animate(deltaSeconds: number, state: Parameters<Character['update']>[1] = {}) {
      character.update(deltaSeconds, state);
    },
  };
  wear(appearance);
  return model;
}
