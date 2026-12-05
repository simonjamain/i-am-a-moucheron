import type * as THREE from 'three/webgpu';
import type { Three, XYZ } from '../../common/types.ts';

/** Yaw frame: rotation (its cosine and sine) around the box origin (x, z). */
export interface OrientedFrame {
  x: number;
  z: number;
  cosine: number;
  sine: number;
  /** Local axis-aligned rectangle (a Box3 at runtime). */
  bounds: THREE.Box3;
}
/** Axis-aligned bounds, optionally carrying a yaw frame for narrow-phase tests. */
export interface Collider {
  min: XYZ;
  max: XYZ;
  oriented?: OrientedFrame;
}
export type OrientedBox3 = THREE.Box3 & { oriented: OrientedFrame };

// Optional yaw frame on a Box3: min/max remain a broad-phase world AABB.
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
export function colliderBounds(box: Collider): Collider {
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
export function rayCollider(
  THREE: Three,
  ray: THREE.Ray,
  box: THREE.Box3 & { oriented?: OrientedFrame },
  target: THREE.Vector3,
): THREE.Vector3 | null {
  const frame = box.oriented;
  if (!frame) return ray.intersectBox(box, target);
  const origin = colliderPoint(box, ray.origin.toArray());
  const direction = ray.direction;
  const localRay = new THREE.Ray(
    new THREE.Vector3(...origin),
    new THREE.Vector3(
      frame.cosine * direction.x - frame.sine * direction.z,
      direction.y,
      frame.sine * direction.x + frame.cosine * direction.z,
    ),
  );
  if (!localRay.intersectBox(frame.bounds, target)) return null;
  const x = target.x,
    z = target.z;
  target.x = frame.x + frame.cosine * x + frame.sine * z;
  target.z = frame.z - frame.sine * x + frame.cosine * z;
  return target;
}
// Box3 adapters retain orientation through the existing clone/expand/contains
// paths used by aircraft and vacant hulls. Ray queries explicitly use the frame.
export function orientedBox(THREE: Three, broad: THREE.Box3, frame: OrientedFrame): OrientedBox3 {
  const box = broad as OrientedBox3;
  box.oriented = frame;
  box.containsPoint = function (this: OrientedBox3, point: THREE.Vector3) {
    return (
      point.y >= this.min.y && point.y <= this.max.y && colliderContainsXZ(this, point.x, point.z)
    );
  };
  box.clone = function (this: OrientedBox3) {
    return orientedBox(THREE, new THREE.Box3().copy(this), {
      ...this.oriented,
      bounds: this.oriented.bounds.clone(),
    });
  };
  box.expandByScalar = function (this: OrientedBox3, radius: number) {
    THREE.Box3.prototype.expandByScalar.call(this, radius);
    this.oriented.bounds.expandByScalar(radius);
    return this;
  };
  return box;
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
