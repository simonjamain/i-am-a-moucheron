// Insect hit volumes for the tests (src/mechanics/insect-hits/insect-hitboxes.rules.ts): one shared physics world, brought
// in line with the given insects before each query, like the client does once a frame.
import { loadPhysics } from '../src/engine/physics/havok.ts';
import * as THREE from 'three/webgpu';
import { InsectHitboxes } from '../src/mechanics/insect-hits/insect-hitboxes.rules.ts';

const havok = await loadPhysics();
export const hitboxes = new InsectHitboxes(THREE, havok);
/** Same call as the old per-model test: the nearest insect on a ray, or null. */
export function nearestInsectHit(
  _T,
  origin,
  direction,
  insects,
  maxDistance = 60,
  excluded = null,
) {
  hitboxes.sync(insects, excluded);
  return hitboxes.nearest(origin, direction, maxDistance, excluded);
}
/** Whether a point (padded) touches an insect's volume. */
export function insectContact(_T, point, model, padding = 0.3) {
  hitboxes.sync(new Map([[0, model]]));
  return hitboxes.contact(point, padding) !== null;
}
/** What the client's `insectBoxes()` gives for a map of insects. */
export const insectBoxesFor = (insects) => ({
  sync: () => {},
  nearest: (origin, direction, maxDistance, excluded) =>
    nearestInsectHit(THREE, origin, direction, insects, maxDistance, excluded),
});
