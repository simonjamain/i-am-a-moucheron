import type { XYZ } from '../../common/types.ts';

/** Axis-aligned bounds. */
export interface Bounds {
  min: XYZ;
  max: XYZ;
}
/** Yaw frame: rotation (its cosine and sine) around the box origin (x, z). */
export interface OrientedFrame {
  x: number;
  z: number;
  cosine: number;
  sine: number;
  /** Local axis-aligned rectangle. */
  bounds: Bounds;
}
/** Axis-aligned bounds, optionally carrying a yaw frame for narrow-phase tests. */
export interface Collider extends Bounds {
  oriented?: OrientedFrame;
}

/** Bounds from their two corners. */
export function boundsOf(
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
): Bounds {
  return { min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ } };
}
// Optional yaw frame on a collider: min/max remain a broad-phase world AABB.
// Narrow-phase queries use the local rectangle, preserving ordinary boxes.
export function colliderPoint(box: Collider, point: readonly number[]): readonly number[] {
  const frame = box.oriented;
  if (!frame) return point;
  const x = point[0] - frame.x,
    z = point[2] - frame.z;
  return [frame.cosine * x - frame.sine * z, point[1], frame.sine * x + frame.cosine * z];
}
/** Outward unit normal (world frame) of the face of `box` nearest to a point on its surface. */
export function colliderNormal(box: Collider, point: readonly number[]): [number, number, number] {
  const local = colliderPoint(box, point),
    bounds = colliderBounds(box);
  const faces: [number, [number, number, number]][] = [
    [Math.abs(local[0] - bounds.min.x), [-1, 0, 0]],
    [Math.abs(local[0] - bounds.max.x), [1, 0, 0]],
    [Math.abs(local[1] - bounds.min.y), [0, -1, 0]],
    [Math.abs(local[1] - bounds.max.y), [0, 1, 0]],
    [Math.abs(local[2] - bounds.min.z), [0, 0, -1]],
    [Math.abs(local[2] - bounds.max.z), [0, 0, 1]],
  ];
  const [, [nx, ny, nz]] = faces.reduce((best, face) => (face[0] < best[0] ? face : best));
  const frame = box.oriented;
  return frame
    ? [frame.cosine * nx + frame.sine * nz, ny, -frame.sine * nx + frame.cosine * nz]
    : [nx, ny, nz];
}
export function colliderBounds(box: Collider): Bounds {
  return box.oriented?.bounds || box;
}
export function colliderContainsXZ(box: Collider, x: number, z: number, margin = 0): boolean {
  const local = colliderPoint(box, [x, 0, z]),
    bounds = colliderBounds(box);
  return (
    local[0] >= bounds.min.x - margin &&
    local[0] <= bounds.max.x + margin &&
    local[2] >= bounds.min.z - margin &&
    local[2] <= bounds.max.z + margin
  );
}
/** True when `point` is inside `box` (its yaw frame included). */
export function colliderContains(box: Collider, point: XYZ, margin = 0): boolean {
  return (
    point.y >= box.min.y - margin &&
    point.y <= box.max.y + margin &&
    (box.oriented
      ? colliderContainsXZ(box, point.x, point.z, margin)
      : point.x >= box.min.x - margin &&
        point.x <= box.max.x + margin &&
        point.z >= box.min.z - margin &&
        point.z <= box.max.z + margin)
  );
}
/** `box` grown by `radius` on every side (a new collider). */
export function expandedCollider(box: Collider, radius: number): Collider {
  const grow = (bounds: Bounds): Bounds =>
    boundsOf(
      bounds.min.x - radius,
      bounds.min.y - radius,
      bounds.min.z - radius,
      bounds.max.x + radius,
      bounds.max.y + radius,
      bounds.max.z + radius,
    );
  const grown: Collider = grow(box);
  if (box.oriented) grown.oriented = { ...box.oriented, bounds: grow(box.oriented.bounds) };
  return grown;
}
/** Distance along a ray (unit or not) to where it enters `bounds`, or leaves it when it starts inside; null when it misses. */
function rayBounds(
  origin: readonly number[],
  direction: readonly number[],
  bounds: Bounds,
): number | null {
  let near = -Infinity,
    far = Infinity;
  const low = [bounds.min.x, bounds.min.y, bounds.min.z],
    high = [bounds.max.x, bounds.max.y, bounds.max.z];
  for (let axis = 0; axis < 3; axis++) {
    if (direction[axis] === 0) {
      if (origin[axis] < low[axis] || origin[axis] > high[axis]) return null;
      continue;
    }
    const first = (low[axis] - origin[axis]) / direction[axis],
      second = (high[axis] - origin[axis]) / direction[axis];
    near = Math.max(near, Math.min(first, second));
    far = Math.min(far, Math.max(first, second));
  }
  if (near > far || far < 0) return null;
  return near >= 0 ? near : far;
}
/** Where a ray meets `box` (see rayBounds), as a ray parameter; its yaw frame included. */
export function rayCollider(origin: XYZ, direction: XYZ, box: Collider): number | null {
  const frame = box.oriented;
  if (!frame)
    return rayBounds([origin.x, origin.y, origin.z], [direction.x, direction.y, direction.z], box);
  return rayBounds(
    colliderPoint(box, [origin.x, origin.y, origin.z]),
    [
      frame.cosine * direction.x - frame.sine * direction.z,
      direction.y,
      frame.sine * direction.x + frame.cosine * direction.z,
    ],
    frame.bounds,
  );
}
/** `broad` (a world AABB for the broad phase) with the yaw frame of its narrow-phase tests. */
export function orientedCollider<B extends Bounds>(broad: B, frame: OrientedFrame): B & Collider {
  return Object.assign(broad, { oriented: frame });
}

function rectangleCorners(
  x: number,
  z: number,
  halfX: number,
  halfZ: number,
  cosine: number,
  sine: number,
): Array<[number, number]> {
  return [
    [-halfX, -halfZ],
    [-halfX, halfZ],
    [halfX, halfZ],
    [halfX, -halfZ],
  ].map(([dx, dz]) => [x + cosine * dx + sine * dz, z - sine * dx + cosine * dz]);
}
export function footprintInsideCollider(
  box: Collider,
  point: { x: number; z: number },
  halfX: number,
  halfZ: number,
  angle: number,
): boolean {
  return rectangleCorners(point.x, point.z, halfX, halfZ, Math.cos(angle), Math.sin(angle)).every(
    ([x, z]) => colliderContainsXZ(box, x, z, 1e-9),
  );
}
export function footprintOverlapsCollider(
  box: Collider,
  point: { x: number; z: number },
  halfX: number,
  halfZ: number,
  angle: number,
): boolean {
  const cosine = Math.cos(angle),
    sine = Math.sin(angle),
    frame = box.oriented;
  const bounds = colliderBounds(box),
    boxCosine = frame?.cosine ?? 1,
    boxSine = frame?.sine ?? 0;
  const localX = (bounds.min.x + bounds.max.x) / 2,
    localZ = (bounds.min.z + bounds.max.z) / 2;
  const x = frame ? frame.x + boxCosine * localX + boxSine * localZ : localX,
    z = frame ? frame.z - boxSine * localX + boxCosine * localZ : localZ;
  const footprintCorners = rectangleCorners(point.x, point.z, halfX, halfZ, cosine, sine);
  const boxCorners = rectangleCorners(
    x,
    z,
    (bounds.max.x - bounds.min.x) / 2,
    (bounds.max.z - bounds.min.z) / 2,
    boxCosine,
    boxSine,
  );
  for (const [axisX, axisZ] of [
    [cosine, -sine],
    [sine, cosine],
    [boxCosine, -boxSine],
    [boxSine, boxCosine],
  ]) {
    const footprintSpan = footprintCorners.map((corner) => corner[0] * axisX + corner[1] * axisZ),
      boxSpan = boxCorners.map((corner) => corner[0] * axisX + corner[1] * axisZ);
    if (
      Math.max(...footprintSpan) <= Math.min(...boxSpan) ||
      Math.max(...boxSpan) <= Math.min(...footprintSpan)
    )
      return false;
  }
  return true;
}
