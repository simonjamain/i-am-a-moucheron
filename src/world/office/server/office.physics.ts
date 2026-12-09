// The server's physics engine and the decor's solids per layout, read by the vehicles nobody
// drives (src/mechanics/vehicle/server/parked-vehicles.system.ts), airdrops and deliveries.
import { loadPhysics, type Havok } from '../../../engine/physics/havok.ts';
import { SolidQuery } from '../../../engine/physics/solid-query.ts';
import { DecorCollision } from '../office-collision.physics.ts';
import { MODEL_DATA } from '../office-pack.data.ts';
import { LAYOUTS } from '../office-layouts.rules.ts';
import type { Collider } from '../../../engine/physics/oriented-collider.ts';

// Physics of the vehicles nobody drives (src/mechanics/vehicle/server/parked-vehicles.system.ts). The engine (Havok, a
// WebAssembly module) is loaded at start-up, and the decor's triangles of a layout are built
// once per process.
let havok: Havok | null = null;
let havokLoading: Promise<unknown> | null = null;
export function physicsEngine(): Havok | null {
  havokLoading ??= loadPhysics().then(
    (loaded) => (havok = loaded),
    (error) => {
      console.warn('Physique serveur indisponible :', error?.message ?? error);
    },
  );
  return havok;
}
// Airdrops and deliveries query the solids synchronously: the server awaits this at start-up.
export const loadServerPhysics = () => (physicsEngine(), havokLoading);
// One query world per layout for the airdrops and deliveries (boxes and props' triangles).
const grounds = new Map<string, SolidQuery>();
export function groundFor(layoutId: string, solids: readonly Collider[]) {
  if (!havok) return null;
  let ground = grounds.get(layoutId);
  if (!ground) grounds.set(layoutId, (ground = new SolidQuery(havok)));
  ground.sync(solids, decorFor(layoutId));
  return ground;
}
const decors = new Map<string, DecorCollision | null>();
export function decorFor(layoutId: string) {
  if (!havok) return null;
  let decor = decors.get(layoutId);
  if (!decor) {
    const found = LAYOUTS.find((layout) => layout.id === layoutId);
    decor = found ? new DecorCollision(havok, MODEL_DATA, found.props) : null;
    decors.set(layoutId, decor);
  }
  return decor;
}
