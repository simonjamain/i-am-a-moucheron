// Where a ray meets a mesh's triangles, posed as drawn: a skinned mesh (a walking pilot) is
// tested in its current pose, not its bind pose.
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Ray } from '@babylonjs/core/Culling/ray.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';

/** The nearest triangle a ray meets on a mesh. */
export interface MeshHit {
  point: Vector3;
  distance: number;
  mesh: AbstractMesh;
  /** World normal of the triangle met (towards the side it faces). */
  normal: Vector3;
}

const inverse = new Matrix(),
  localRay = new Ray(Vector3.Zero(), Vector3.Forward()),
  edge1 = new Vector3(),
  edge2 = new Vector3(),
  across = new Vector3(),
  toOrigin = new Vector3(),
  turned = new Vector3();

/**
 * The nearest triangle of `mesh` within `maxDistance` along the ray `origin` + t·`direction`
 * (`direction` a unit vector), or null.
 */
export function rayMeshHit(
  origin: Vector3,
  direction: Vector3,
  maxDistance: number,
  mesh: AbstractMesh,
): MeshHit | null {
  const world = mesh.computeWorldMatrix(true);
  if (!(mesh as Mesh).skeleton) {
    const ray = new Ray(origin, direction, maxDistance);
    const picked = ray.intersectsMesh(mesh, false);
    if (!picked.hit || !picked.pickedPoint) return null;
    const normal = picked.getNormal(true, false) ?? new Vector3(0, 1, 0);
    return { point: picked.pickedPoint, distance: picked.distance, mesh, normal };
  }
  // Skinned: the posed positions, in the mesh's frame.
  const positions = (mesh as Mesh).getPositionData(true, true);
  const indices = mesh.getIndices();
  if (!positions || !indices) return null;
  world.invertToRef(inverse);
  Vector3.TransformCoordinatesToRef(origin, inverse, localRay.origin);
  Vector3.TransformNormalToRef(direction, inverse, localRay.direction);
  const scale = localRay.direction.length();
  localRay.direction.scaleInPlace(1 / scale);
  const localMax = maxDistance * scale;
  let best = Infinity,
    bestFace = -1;
  const corner = (index: number, target: Vector3) =>
    target.set(positions[index * 3], positions[index * 3 + 1], positions[index * 3 + 2]);
  const first = new Vector3(),
    second = new Vector3(),
    third = new Vector3();
  for (let face = 0; face < indices.length; face += 3) {
    corner(indices[face], first);
    corner(indices[face + 1], second);
    corner(indices[face + 2], third);
    second.subtractToRef(first, edge1);
    third.subtractToRef(first, edge2);
    Vector3.CrossToRef(localRay.direction, edge2, across);
    const determinant = Vector3.Dot(edge1, across);
    if (Math.abs(determinant) < 1e-12) continue;
    localRay.origin.subtractToRef(first, toOrigin);
    const u = Vector3.Dot(toOrigin, across) / determinant;
    if (u < 0 || u > 1) continue;
    Vector3.CrossToRef(toOrigin, edge1, turned);
    const v = Vector3.Dot(localRay.direction, turned) / determinant;
    if (v < 0 || u + v > 1) continue;
    const distance = Vector3.Dot(edge2, turned) / determinant;
    if (distance < 0 || distance > localMax || distance >= best) continue;
    best = distance;
    bestFace = face;
  }
  if (bestFace < 0) return null;
  corner(indices[bestFace], first);
  corner(indices[bestFace + 1], second);
  corner(indices[bestFace + 2], third);
  const normal = Vector3.Cross(second.subtract(first), third.subtract(first));
  Vector3.TransformNormalToRef(normal, world, normal);
  normal.normalize();
  const distance = best / scale;
  return { point: origin.add(direction.scale(distance)), distance, mesh, normal };
}

/** The nearest hit over `meshes` (shown ones only). */
export function nearestRayMeshHit(
  origin: Vector3,
  direction: Vector3,
  maxDistance: number,
  meshes: Iterable<AbstractMesh>,
): MeshHit | null {
  let best: MeshHit | null = null;
  for (const mesh of meshes) {
    if (!mesh.isEnabled() || !mesh.isVisible) continue;
    const hit = rayMeshHit(origin, direction, best?.distance ?? maxDistance, mesh);
    if (hit && (!best || hit.distance < best.distance)) best = hit;
  }
  return best;
}
