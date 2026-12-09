import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import { nearestRayMeshHit, type MeshHit } from '../../engine/render/mesh-ray.ts';
import {
  boundsOf,
  colliderContains,
  rayCollider,
  type Bounds,
} from '../../engine/physics/oriented-collider.ts';

export type HitUserData =
  { sphereRadius: number } | { hitEllipsoid: number[]; hitCentre: number[] };

/** A solid model prepared once per frame (see solidTarget). */
export interface SolidTarget<E extends object = Record<string, unknown>> {
  model: TransformNode;
  meshes: AbstractMesh[];
  box: Bounds;
  extra: E;
}

/** The meshes of `model` a projectile can meet: shown, and not marked `projectileSolid: false`. */
function solidMeshes(model: TransformNode): AbstractMesh[] {
  return model
    .getChildMeshes(false)
    .concat((model as AbstractMesh).getBoundingInfo ? [model as AbstractMesh] : [])
    .filter(
      (mesh) => mesh.isEnabled() && mesh.isVisible && mesh.metadata?.projectileSolid !== false,
    );
}

// Projectile collisions use physical meshes only. Labels are UI billboards:
// testing them would make hitboxes view-dependent.
export function nearestMeshHit(
  origin: Vector3,
  direction: Vector3,
  maxDistance: number,
  model: TransformNode,
): MeshHit | null {
  return nearestRayMeshHit(origin, direction, maxDistance, solidMeshes(model));
}

// A solid target (vehicle, pilot) prepared once per frame for every projectile
// slice of that frame: its solid meshes listed once, and a padded world box (the
// animated pose can leave the bind-pose box) rejects the rays that cannot touch it
// before any triangle is tested.
export function solidTarget<E extends object>(
  model: TransformNode,
  extra: E,
  padding = 0.3,
): SolidTarget<E> | null {
  model.computeWorldMatrix(true);
  const meshes = solidMeshes(model);
  if (!meshes.length) return null;
  const min = new Vector3(Infinity, Infinity, Infinity),
    max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const mesh of meshes) {
    mesh.computeWorldMatrix(true);
    const box = mesh.getBoundingInfo().boundingBox;
    min.minimizeInPlace(box.minimumWorld);
    max.maximizeInPlace(box.maximumWorld);
  }
  const pad = max.subtract(min).scaleInPlace(padding);
  return {
    model,
    meshes,
    box: boundsOf(
      min.x - pad.x,
      min.y - pad.y,
      min.z - pad.z,
      max.x + pad.x,
      max.y + pad.y,
      max.z + pad.z,
    ),
    extra,
  };
}
// Nearest triangle hit over prepared targets within `maxDistance`. `skipVehicle`
// excludes the target whose extra.vehicle equals it (the shooter's own vehicle).
// Same order and tie rule as testing each model in turn with nearestMeshHit.
export function nearestSolidHit<E extends { vehicle?: unknown }>(
  origin: Vector3,
  direction: Vector3,
  maxDistance: number,
  targets: Iterable<SolidTarget<E>>,
  skipVehicle: unknown = undefined,
): (MeshHit & E) | null {
  let best: (MeshHit & E) | null = null;
  for (const target of targets) {
    if (skipVehicle !== undefined && target.extra.vehicle === skipVehicle) continue;
    if (!colliderContains(target.box, origin)) {
      const entry = rayCollider(origin, direction, target.box);
      if (entry === null || entry > maxDistance) continue;
    }
    const hit = nearestRayMeshHit(origin, direction, maxDistance, target.meshes);
    if (hit && (!best || hit.distance < best.distance)) best = { ...hit, ...target.extra };
  }
  return best;
}
// Hit-volume user data of a species: equal radii on the origin make a sphere
// (cheap ray test, no matrix); anything else is an ellipsoid. The sphere is
// stored like the midge's, whose radius is normalised by 1.2 (see hitRadius).
export function hitUserData({
  centre,
  radii,
}: {
  centre: readonly number[];
  radii: readonly number[];
}): HitUserData {
  const [radius] = radii;
  if (radii.every((other) => other === radius) && centre.every((offset) => offset === 0))
    return { sphereRadius: radius * 1.2 };
  return { hitEllipsoid: [...radii], hitCentre: [...centre] };
}
