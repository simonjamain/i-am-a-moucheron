// The server's physics engine and the decor's solids per layout, read by the vehicles nobody
// drives (src/mechanics/vehicle/server/parked-vehicles.system.ts), airdrops and deliveries.
import { loadRapier } from '../../../engine/physics/physics-world.ts';
import { SolidQuery } from '../../../engine/physics/solid-query.ts';
import { DecorCollision } from '../office-collision.physics.ts';
import { MODEL_DATA } from '../office-pack.data.ts';
import { LAYOUTS } from '../office-layouts.rules.ts';
import type { Collider } from '../../../engine/physics/oriented-collider.ts';

// Physics of the vehicles nobody drives (src/mechanics/vehicle/server/parked-vehicles.system.ts). The engine (a 4 MB WebAssembly
// module) is loaded the first time a pilot leaves such an aircraft, and the decor's
// triangles of a layout are built once per process (about 150 ms).
let rapier: typeof import('@dimforge/rapier3d-compat') | null = null;
let rapierLoading: Promise<unknown> | null = null;
export function physicsEngine() {
  rapierLoading ??= loadRapier(() => import('@dimforge/rapier3d-compat')).then(
    (RAPIER) => (rapier = RAPIER),
    (error) => {
      console.warn('Physique serveur indisponible :', error?.message ?? error);
    },
  );
  return rapier;
}
// Airdrops and deliveries query the solids synchronously: the server awaits this at start-up.
export const loadServerPhysics = () => (physicsEngine(), rapierLoading);
// One query world per layout for the airdrops and deliveries (boxes and props' triangles).
const grounds = new Map<string, SolidQuery>();
export function groundFor(layoutId: string, solids: readonly Collider[]) {
  if (!rapier) return null;
  let ground = grounds.get(layoutId);
  if (!ground) grounds.set(layoutId, (ground = new SolidQuery(rapier)));
  ground.sync(solids, decorFor(layoutId));
  return ground;
}
const decors = new Map<string, DecorCollision | null>();
export function decorFor(layoutId: string) {
  if (!rapier) return null;
  let decor = decors.get(layoutId);
  if (!decor) {
    const found = LAYOUTS.find((layout) => layout.id === layoutId);
    decor = found ? new DecorCollision(rapier, MODEL_DATA, found.props) : null;
    decors.set(layoutId, decor);
  }
  return decor;
}
