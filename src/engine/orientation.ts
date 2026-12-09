// Orientations as the game writes them: three angles about the axes turned in a given order
// (the order of the letters: 'XYZ' turns about X, then the turned Y, then the turned Z), a
// heading, a view direction.
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { XYZ } from '../common/types.ts';

export type EulerOrder = 'XYZ' | 'YXZ' | 'ZXY' | 'ZYX' | 'YZX' | 'XZY';

const AXES = { X: Vector3.Right(), Y: Vector3.Up(), Z: Vector3.Backward(true) };
const turn = new Quaternion();
const lookMatrix = new Matrix();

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

/**
 * Rotation that turns -Z towards `direction` with +Y as close to `up` as it can (a camera's
 * view; a model whose front is -Z).
 */
export function lookRotation(
  direction: XYZ,
  up: XYZ = Vector3.UpReadOnly,
  target = new Quaternion(),
): Quaternion {
  const back = new Vector3(-direction.x, -direction.y, -direction.z).normalize();
  const side = Vector3.Cross(new Vector3(up.x, up.y, up.z), back);
  if (side.lengthSquared() < 1e-12) side.set(1, 0, 0);
  side.normalize();
  const above = Vector3.Cross(back, side);
  Matrix.FromValuesToRef(
    side.x,
    side.y,
    side.z,
    0,
    above.x,
    above.y,
    above.z,
    0,
    back.x,
    back.y,
    back.z,
    0,
    0,
    0,
    0,
    1,
    lookMatrix,
  );
  return Quaternion.FromRotationMatrixToRef(lookMatrix, target);
}
