// A walking world for the tests that call stepWalker (src/mechanics/base/sortie.rules.ts): the character mover
// (src/engine/physics/character-mover.ts) over the given solids (and the decor's triangles when there is one). One world
// per list of solids, re-synchronised on every call (cheap when nothing moved).
import { loadPhysics } from '../src/engine/physics/havok.ts';
import { WalkerWorld } from '../src/engine/physics/walker-world.ts';

const havok = await loadPhysics();
const worlds = new WeakMap(),
  bare = new WalkerWorld(havok); // the floor alone: every test that passes no solids shares it
export function walkerWorld(colliders = [], decor = undefined) {
  if (!colliders.length && !decor) return bare;
  let world = worlds.get(colliders);
  if (!world) worlds.set(colliders, (world = new WalkerWorld(havok)));
  world.sync(colliders, decor ?? undefined);
  return world;
}
