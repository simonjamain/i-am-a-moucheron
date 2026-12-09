import type { XYZ } from '../../common/types.ts';

/** A rotation as the physics gives and takes it: a unit quaternion. */
export interface Rotation {
  x: number;
  y: number;
  z: number;
  w: number;
}

export const IDENTITY: Rotation = Object.freeze({ x: 0, y: 0, z: 0, w: 1 });

/** `vector` turned by the unit quaternion `rotation`. */
export function rotate(rotation: Rotation, vector: XYZ): XYZ {
  const { x, y, z, w } = rotation,
    crossX = 2 * (y * vector.z - z * vector.y),
    crossY = 2 * (z * vector.x - x * vector.z),
    crossZ = 2 * (x * vector.y - y * vector.x);
  return {
    x: vector.x + w * crossX + (y * crossZ - z * crossY),
    y: vector.y + w * crossY + (z * crossX - x * crossZ),
    z: vector.z + w * crossZ + (x * crossY - y * crossX),
  };
}

/** `first` then `second` in the frame `first` makes (the quaternion product first · second). */
export function composeRotations(first: Rotation, second: Rotation): Rotation {
  return {
    x: first.w * second.x + first.x * second.w + first.y * second.z - first.z * second.y,
    y: first.w * second.y - first.x * second.z + first.y * second.w + first.z * second.x,
    z: first.w * second.z + first.x * second.y - first.y * second.x + first.z * second.w,
    w: first.w * second.w - first.x * second.x - first.y * second.y - first.z * second.z,
  };
}

/** The opposite turn of a unit quaternion. */
export function inverseRotation(rotation: Rotation): Rotation {
  return { x: -rotation.x, y: -rotation.y, z: -rotation.z, w: rotation.w };
}

/** A turn of `angle` radians about the axis (x, y, z), which need not be unit length. */
export function axisRotation(x: number, y: number, z: number, angle: number): Rotation {
  const sine = Math.sin(angle / 2),
    length = Math.hypot(x, y, z) || 1;
  return {
    x: (x / length) * sine,
    y: (y / length) * sine,
    z: (z / length) * sine,
    w: Math.cos(angle / 2),
  };
}

/** A turn of `angle` radians about the vertical. */
export const yawRotation = (angle: number): Rotation => ({
  x: 0,
  y: Math.sin(angle / 2),
  z: 0,
  w: Math.cos(angle / 2),
});
