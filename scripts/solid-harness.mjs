// The solid queries a heavy-weapon world gives src/mechanics/heavy-gun/heavy-sim.system.ts (world.solidSegment,
// world.solidNearest), answered by Rapier over the given boxes (src/engine/physics/solid-query.ts), like the
// browser does. Synchronised when the view is made: take a new one after the boxes change.
import { loadRapier } from '../src/engine/physics/physics-world.ts';
import { SolidQuery } from '../src/engine/physics/solid-query.ts';

const RAPIER = await loadRapier(() => import('@dimforge/rapier3d-compat'));
const queries = new WeakMap();
export function solidQuery(boxes = [], decor = null) {
  let query = queries.get(boxes);
  if (!query) queries.set(boxes, (query = new SolidQuery(RAPIER)));
  query.sync(boxes, decor);
  return query;
}
export function solidView(boxes = [], decor = null) {
  const query = solidQuery(boxes, decor);
  return {
    solidSegment: (from, to) => query.segment(from, to),
    solidNearest: (point, radius) => query.nearest(point, radius),
  };
}
