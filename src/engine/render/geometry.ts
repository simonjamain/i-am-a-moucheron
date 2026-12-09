// Meshes built from the game's own vertex arrays (imported models, generated shapes). Their
// triangles turn counter-clockwise when seen from the front, as the importers write them; Babylon
// is told so (`sideOrientation`), so the arrays are used as they are.
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
// Thin instances: without this import their methods are silent stubs (nothing drawn).
import '@babylonjs/core/Meshes/thinInstanceMesh.js';
import { Material } from '@babylonjs/core/Materials/material.js';
import type { Node } from '@babylonjs/core/node.js';
import type { Scene } from '@babylonjs/core/scene.js';

/** Vertex arrays: xyz positions, optional triangle indices (else consecutive triples), uv, xyz normals, rgba colours. */
export interface VertexArrays {
  positions: ArrayLike<number>;
  indices?: ArrayLike<number> | null;
  uvs?: ArrayLike<number> | null;
  normals?: ArrayLike<number> | null;
  colors?: ArrayLike<number> | null;
}

/**
 * Babylon's vertex data for `arrays`; normals computed when missing. `flat`: every triangle
 * gets its own corners and its face's normal (a faceted surface).
 */
export function vertexDataOf(arrays: VertexArrays, flat = false): VertexData {
  const source = flat ? unindexed(arrays) : arrays;
  const data = new VertexData();
  data.positions = Float32Array.from(source.positions);
  const count = data.positions.length / 3;
  data.indices = source.indices
    ? Uint32Array.from(source.indices)
    : Uint32Array.from({ length: count }, (_, vertexIndex) => vertexIndex);
  if (source.uvs) data.uvs = Float32Array.from(source.uvs);
  if (source.colors) data.colors = Float32Array.from(source.colors);
  if (source.normals && !flat) data.normals = Float32Array.from(source.normals);
  else data.normals = vertexNormals(data.positions, data.indices);
  return data;
}

/**
 * Smooth normals: at each vertex, the sum of its triangles' normals weighted by their areas
 * (triangles counter-clockwise from the front).
 */
export function vertexNormals(
  positions: ArrayLike<number>,
  indices: ArrayLike<number>,
): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let face = 0; face < indices.length; face += 3) {
    const first = indices[face] * 3,
      second = indices[face + 1] * 3,
      third = indices[face + 2] * 3;
    const towardsThirdX = positions[third] - positions[second],
      towardsThirdY = positions[third + 1] - positions[second + 1],
      towardsThirdZ = positions[third + 2] - positions[second + 2];
    const towardsFirstX = positions[first] - positions[second],
      towardsFirstY = positions[first + 1] - positions[second + 1],
      towardsFirstZ = positions[first + 2] - positions[second + 2];
    const x = towardsThirdY * towardsFirstZ - towardsThirdZ * towardsFirstY,
      y = towardsThirdZ * towardsFirstX - towardsThirdX * towardsFirstZ,
      z = towardsThirdX * towardsFirstY - towardsThirdY * towardsFirstX;
    for (const corner of [first, second, third]) {
      normals[corner] += x;
      normals[corner + 1] += y;
      normals[corner + 2] += z;
    }
  }
  for (let vertex = 0; vertex < normals.length; vertex += 3) {
    const length = Math.hypot(normals[vertex], normals[vertex + 1], normals[vertex + 2]) || 1;
    normals[vertex] /= length;
    normals[vertex + 1] /= length;
    normals[vertex + 2] /= length;
  }
  return normals;
}

/** A mesh of `scene` drawing `arrays` (see vertexDataOf). */
export function meshFromArrays(
  name: string,
  scene: Scene,
  arrays: VertexArrays,
  options: { flat?: boolean; updatable?: boolean } = {},
): Mesh {
  const mesh = new Mesh(name, scene);
  frontCounterClockwise(mesh);
  vertexDataOf(arrays, options.flat).applyToMesh(mesh, options.updatable ?? false);
  return mesh;
}

/** Tells Babylon that `mesh`'s triangles turn counter-clockwise seen from the front. */
export function frontCounterClockwise(mesh: Mesh): void {
  mesh.sideOrientation = Material.CounterClockWiseSideOrientation;
}

/** Every triangle with its own three corners (attributes copied along). */
function unindexed(arrays: VertexArrays): VertexArrays {
  if (!arrays.indices) return arrays;
  const { indices } = arrays;
  const copy = (values: ArrayLike<number> | null | undefined, size: number) => {
    if (!values) return null;
    const out = new Float32Array(indices.length * size);
    for (let corner = 0; corner < indices.length; corner++)
      for (let component = 0; component < size; component++)
        out[corner * size + component] = values[indices[corner] * size + component];
    return out;
  };
  return {
    positions: copy(arrays.positions, 3)!,
    uvs: copy(arrays.uvs, 2),
    colors: copy(arrays.colors, 4),
  };
}

/** A `width` × `height` rectangle in the xy plane, facing +Z (three.js's PlaneGeometry). */
export function facingPlane(name: string, scene: Scene, width: number, height: number): Mesh {
  const halfWidth = width / 2,
    halfHeight = height / 2;
  return meshFromArrays(name, scene, {
    positions: [
      -halfWidth,
      -halfHeight,
      0,
      halfWidth,
      -halfHeight,
      0,
      halfWidth,
      halfHeight,
      0,
      -halfWidth,
      halfHeight,
      0,
    ],
    uvs: [0, 0, 1, 0, 1, 1, 0, 1],
    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
    indices: [0, 1, 2, 0, 2, 3],
  });
}

/** A flat ring on the ground plane (y = 0) between two radii, facing up. */
export function groundRing(
  name: string,
  scene: Scene,
  innerRadius: number,
  outerRadius: number,
  segments: number,
): Mesh {
  const positions: number[] = [],
    normals: number[] = [],
    indices: number[] = [];
  for (let segment = 0; segment <= segments; segment++) {
    const angle = (segment / segments) * Math.PI * 2;
    const cosine = Math.cos(angle),
      sine = Math.sin(angle);
    positions.push(innerRadius * cosine, 0, -innerRadius * sine);
    positions.push(outerRadius * cosine, 0, -outerRadius * sine);
    normals.push(0, 1, 0, 0, 1, 0);
    if (segment < segments) {
      const inner = segment * 2;
      indices.push(inner, inner + 1, inner + 3, inner, inner + 3, inner + 2);
    }
  }
  return meshFromArrays(name, scene, { positions, normals, indices });
}

/**
 * A shown copy of `template` with geometry of its own, to carry thin instances: Babylon keeps
 * their buffers in the geometry, which plain clones share.
 */
export function instancedCopy(template: Mesh, name: string, parent: Node | null = null): Mesh {
  const mesh = template.clone(name, parent, true, false);
  mesh.makeGeometryUnique();
  mesh.setEnabled(true);
  return mesh;
}

/**
 * Draws `count` thin instances of `mesh`, and nothing at zero: Babylon draws a mesh left with
 * no instance as a plain mesh (its model once, where the mesh stands).
 */
export function showInstances(mesh: Mesh, count: number): void {
  mesh.thinInstanceCount = count;
  mesh.isVisible = count > 0;
}
