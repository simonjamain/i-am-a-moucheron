// Components the room's entities of several domains share on the server (docs/ecs.md): a ground
// structure, an equipment station and a fortification, which is both, keep their hit points and
// rounds here.
import { defineComponent } from '../../engine/ecs/ecs.ts';

/** Hit points. */
export const Durability = defineComponent('Durability', {
  hp: Float64Array,
  maxHp: Float64Array,
});
/** Rounds left. */
export const Magazine = defineComponent('Magazine', { ammo: Float64Array });
