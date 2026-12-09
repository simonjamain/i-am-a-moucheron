// The world's solids for queries, shared by the office and the purgatory: rays, people
// walking, the camera's clearance, the insects' hit volumes. Each is a physics world refreshed
// once a frame and whenever the list of solids changes length.
import type { Havok } from '../../engine/physics/havok.ts';
import * as THREE from 'three/webgpu';
import { SolidQuery } from '../../engine/physics/solid-query.ts';
import { WalkerWorld } from '../../engine/physics/walker-world.ts';
import { InsectHitboxes } from '../../mechanics/insect-hits/insect-hitboxes.rules.ts';
import { followMoving } from '../../mechanics/chase-camera/camera-follow.rules.ts';
import { clearEye } from '../../mechanics/chase-camera/camera-clearance.rules.ts';

type Solids = Parameters<SolidQuery['sync']>[0];
/** The office's props: probed by rays, added to the walkers' world. */
type Decor =
  | (NonNullable<Parameters<SolidQuery['sync']>[1]> &
      NonNullable<Parameters<WalkerWorld['sync']>[1]>)
  | null
  | undefined;

/** What the queries read from the game (src/app/client/client.ts passes `game`). */
export interface WorldQueriesContext {
  readonly havok: Havok | null;
  /** The frame being drawn: the query worlds are refreshed once per frame. */
  readonly frameIndex: number;
  readonly office: { readonly decor: Decor };
  readonly camera: THREE.PerspectiveCamera;
}

/** A physics world kept in step with `solids` and the office's decor. */
function refreshed<World extends SolidQuery | WalkerWorld>(
  ctx: WorldQueriesContext,
  solids: Solids,
  make: () => World,
) {
  let world: World | null = null,
    syncedFrame = -1,
    syncedSize = -1;
  return (): World => {
    world ??= make();
    if (syncedFrame !== ctx.frameIndex || syncedSize !== solids.length) {
      world.sync(solids, ctx.office.decor ?? undefined);
      syncedFrame = ctx.frameIndex;
      syncedSize = solids.length;
    }
    return world;
  };
}

/**
 * Queries on `solids` (the office's and the purgatory's boxes, kept in place by the caller)
 * and the props' real triangles (office.decor, see office-collision.physics.ts).
 */
export function createWorldQueries(ctx: WorldQueriesContext, solids: Solids) {
  const solidWorld = refreshed(ctx, solids, () => new SolidQuery(ctx.havok!));
  /** Nearest solid along a ray, for shots and sights; null before the physics engine is loaded. */
  const solidQuery = (): SolidQuery | null => (ctx.havok ? solidWorld() : null);
  /** Where people walk: the character mover (walker-world.ts). */
  const walkers = refreshed(ctx, solids, () => new WalkerWorld(ctx.havok!));
  let insectHitboxes: InsectHitboxes | null = null;
  /**
   * The insects' hit volumes (sphere for a midge, capsule for the others), moved onto their
   * models every frame (insect-hitboxes.rules.ts); only shots look at them.
   */
  function insectBoxes(): InsectHitboxes | null {
    if (!insectHitboxes && ctx.havok) insectHitboxes = new InsectHitboxes(THREE, ctx.havok);
    return insectHitboxes;
  }
  const rayOrigin = [0, 0, 0],
    rayDirection = [0, 0, 0];
  /** Nearest solid along a ray (unit direction), within `far`. */
  function solidRayHit(ray: THREE.Ray, far: number) {
    ray.origin.toArray(rayOrigin);
    ray.direction.toArray(rayDirection);
    return solidQuery()?.hit(rayOrigin, rayDirection, far) ?? null;
  }
  /** Distance to the nearest solid along a ray, Infinity when nothing is hit. */
  function solidRayDistance(ray: THREE.Ray, far: number): number {
    return solidRayHit(ray, far)?.distance ?? Infinity;
  }
  /** Camera clearance (camera-clearance.rules.ts): the nearest solid from a point along a direction. */
  function castCamera() {
    return (origin: THREE.Vector3Like, direction: THREE.Vector3Like, far: number) =>
      solidRayDistance(
        new THREE.Ray(
          new THREE.Vector3(origin.x, origin.y, origin.z),
          new THREE.Vector3(direction.x, direction.y, direction.z),
        ),
        far,
      );
  }
  /** Chase camera: follows the wanted eye (eased), but never ends behind a solid. */
  function followClear(
    target: THREE.Vector3Like,
    wanted: THREE.Vector3Like,
    velocity: THREE.Vector3,
    deltaSeconds: number,
  ) {
    const cast = castCamera();
    const eye = clearEye(target, wanted, cast);
    followMoving(ctx.camera.position, eye, velocity, 10, deltaSeconds);
    const safe = clearEye(target, ctx.camera.position, cast);
    ctx.camera.position.set(safe.x, safe.y, safe.z);
  }
  return {
    solids: solidQuery,
    walkers,
    insectBoxes,
    solidRayHit,
    solidRayDistance,
    castCamera,
    followClear,
  };
}
