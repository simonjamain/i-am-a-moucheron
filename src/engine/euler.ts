// Rotations written as three angles about the axes, turned in a given order (the order of the
// letters: 'XYZ' turns about X, then the turned Y, then the turned Z).
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';

export type EulerOrder = 'XYZ' | 'YXZ' | 'ZXY' | 'ZYX' | 'YZX' | 'XZY';

const AXES = { X: Vector3.Right(), Y: Vector3.Up(), Z: Vector3.Backward(true) };
const turn = new Quaternion();

/** The rotation of the angles `x`, `y`, `z` (radians) turned in `order`. */
export function eulerQuaternion(
  x: number,
  y: number,
  z: number,
  order: EulerOrder = 'XYZ',
  target = new Quaternion(),
): Quaternion {
  const angles = { X: x, Y: y, Z: z };
  target.set(0, 0, 0, 1);
  for (const axis of order as Iterable<keyof typeof AXES>) {
    Quaternion.RotationAxisToRef(AXES[axis], angles[axis], turn);
    target.multiplyInPlace(turn);
  }
  return target;
}

/** Heading of a rotation: its angle about +Y when read as yaw, then pitch, then roll ('YXZ'). */
export const headingOf = (rotation: Quaternion): number => rotation.toEulerAngles().y;
