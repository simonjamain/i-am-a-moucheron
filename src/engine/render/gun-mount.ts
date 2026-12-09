// A gunner's mount: a yaw node holding an elevation node and the muzzles, turned so that the
// visible barrel follows the projectile's direction, without roll.
import { Quaternion, type Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

/** What aimGun turns on a gunner's mount: its elevation node and muzzles. */
export interface GunMountParts {
  pitch: TransformNode;
  muzzle: TransformNode;
  coaxMuzzle: TransformNode;
}

/** Marks `mount` (the yaw node) as a gun mount with its elevation node and muzzles. */
export function gunMount<M extends TransformNode>(
  mount: M,
  pitch: TransformNode,
  muzzle: TransformNode,
  coaxMuzzle: TransformNode = muzzle,
): M {
  mount.metadata = { ...mount.metadata, pitch, muzzle, coaxMuzzle } satisfies GunMountParts;
  return mount;
}

/** The parts gunMount stored on `mount`. */
export const gunMountParts = (mount: TransformNode): GunMountParts =>
  mount.metadata as GunMountParts;

/**
 * Turns the mount's yaw and elevation so the barrel points along `worldDirection`;
 * `parentRotation` is the world rotation of the mount's parent (null: the world).
 */
export function aimGun(
  mount: TransformNode,
  worldDirection: Vector3,
  parentRotation: Quaternion | null = null,
): void {
  const direction = worldDirection.normalizeToNew();
  if (parentRotation) direction.applyRotationQuaternionInPlace(Quaternion.Inverse(parentRotation));
  mount.rotationQuaternion = null;
  mount.rotation.set(0, Math.atan2(-direction.x, -direction.z), 0);
  const { pitch } = gunMountParts(mount);
  pitch.rotationQuaternion = null;
  pitch.rotation.set(Math.asin(Math.max(-1, Math.min(1, direction.y))), 0, 0);
}
