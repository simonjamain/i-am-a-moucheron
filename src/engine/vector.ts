// Component-wise operations on vectors held as plain arrays (`[x, y, z]`, quaternions as
// `[x, y, z, w]`): the form positions and velocities take in records and on the network.
// Every result is a new array.

export type Vector = readonly number[];
/** An operand that is only read by index (a typed array will do). */
type Indexed = ArrayLike<number>;

export function add(vector: Vector, offset: Indexed): number[] {
  return vector.map((component, axis) => component + offset[axis]);
}
export function subtract(vector: Vector, other: Indexed): number[] {
  return vector.map((component, axis) => component - other[axis]);
}
export function scale(vector: Vector, factor: number): number[] {
  return vector.map((component) => component * factor);
}
/** `vector + offset × factor`. */
export function addScaled(vector: Vector, offset: Indexed, factor: number): number[] {
  return vector.map((component, axis) => component + offset[axis] * factor);
}
export function dot(first: Vector, second: Indexed): number {
  return first.reduce((sum, component, axis) => sum + component * second[axis], 0);
}
export function distance(from: Indexed, to: Vector): number {
  return Math.hypot(...subtract(to, from));
}
/** The unit vector along `vector`; a zero vector stays zero. */
export function normalize(vector: Vector): number[] {
  return scale(vector, 1 / (Math.hypot(...vector) || 1));
}
/** The point at `fraction` of the way from `from` to `to`. */
export function lerp(from: Vector, to: Indexed, fraction: number): number[] {
  return from.map((component, axis) => component + (to[axis] - component) * fraction);
}
/** `vector` turned by the unit quaternion `orientation` ([x, y, z, w]). */
export function rotate(orientation: Indexed, vector: Indexed): [number, number, number] {
  const [x, y, z] = [vector[0], vector[1], vector[2]],
    [turnX, turnY, turnZ, turnW] = [orientation[0], orientation[1], orientation[2], orientation[3]];
  const crossX = 2 * (turnY * z - turnZ * y),
    crossY = 2 * (turnZ * x - turnX * z),
    crossZ = 2 * (turnX * y - turnY * x);
  return [
    x + turnW * crossX + turnY * crossZ - turnZ * crossY,
    y + turnW * crossY + turnZ * crossX - turnX * crossZ,
    z + turnW * crossZ + turnX * crossY - turnY * crossX,
  ];
}
/** The opposite turn of a unit quaternion. */
export function conjugate(orientation: Indexed): number[] {
  return [-orientation[0], -orientation[1], -orientation[2], orientation[3]];
}
