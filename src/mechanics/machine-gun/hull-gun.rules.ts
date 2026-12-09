import { Vector3, type Quaternion } from '@babylonjs/core/Maths/math.vector.js';

// The medium tank's driver machine gun sits in the hull: it follows the driver's
// aim inside a cone of +/-15 degrees around the hull's forward axis (-Z).
export const HULL_GUN_CONE = (15 * Math.PI) / 180;

// `direction` (world) limited to the cone of half-angle `limit` around `axis`.
export function clampToCone(
  direction: Vector3,
  axis: Vector3,
  limit: number = HULL_GUN_CONE,
): Vector3 {
  const forward = axis.normalizeToNew();
  const wanted = direction.normalizeToNew();
  const angle = Math.acos(Math.max(-1, Math.min(1, Vector3.Dot(wanted, forward))));
  if (!(angle > limit)) return wanted;
  // Sideways part of the wanted direction, rebuilt at exactly `limit` from the axis.
  const side = wanted.subtractInPlace(forward.scale(Vector3.Dot(wanted, forward)));
  if (side.lengthSquared() < 1e-12) return forward;
  return forward
    .scaleInPlace(Math.cos(limit))
    .addInPlace(side.normalize().scaleInPlace(Math.sin(limit)));
}

// World direction of the hull gun for a hull orientation and the driver's aim.
export function hullGunDirection(hull: Quaternion, aim: Vector3): Vector3 {
  return clampToCone(aim, new Vector3(0, 0, -1).applyRotationQuaternionInPlace(hull));
}
