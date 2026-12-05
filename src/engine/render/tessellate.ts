// Subdivision of a triangle mesh so that no edge is longer than `maxEdge`: an edge that is too
// long is split at its middle, once for every triangle that shares it (so no crack opens), and
// (lengths measured with the per-axis `axes` weights, to cut along some directions only) the triangles are re-cut accordingly, keeping their winding. New vertices take the average of
// the positions and of the UVs of the edge's ends, so a texture mapped on the original
// triangles is unchanged. Used to give the tank's track belts enough vertices to bend.
export interface TriangleMesh {
  /** x, y, z per vertex. */
  positions: Float32Array;
  /** u, v per vertex. */
  uv: Float32Array;
  /** Optional x, y, z per vertex; interpolated like the positions. */
  normals?: Float32Array;
  indices: Uint16Array | Uint32Array;
}

export function tessellate(
  mesh: TriangleMesh,
  maxEdge: number,
  axes: readonly [number, number, number] = [1, 1, 1],
  passes = 8,
): TriangleMesh {
  const positions = Array.from(mesh.positions),
    uv = Array.from(mesh.uv),
    normals = mesh.normals ? Array.from(mesh.normals) : null;
  let indices = Array.from(mesh.indices);
  const length = (from: number, to: number): number =>
    Math.hypot(
      (positions[3 * from] - positions[3 * to]) * axes[0],
      (positions[3 * from + 1] - positions[3 * to + 1]) * axes[1],
      (positions[3 * from + 2] - positions[3 * to + 2]) * axes[2],
    );
  for (let pass = 0; pass < passes; pass++) {
    const middles = new Map<string, number>();
    const middle = (from: number, to: number): number => {
      const key = from < to ? from + ',' + to : to + ',' + from;
      let found = middles.get(key);
      if (found === undefined) {
        found = positions.length / 3;
        for (let axis = 0; axis < 3; axis++)
          positions.push((positions[3 * from + axis] + positions[3 * to + axis]) / 2);
        if (normals)
          for (let axis = 0; axis < 3; axis++)
            normals.push((normals[3 * from + axis] + normals[3 * to + axis]) / 2);
        uv.push((uv[2 * from] + uv[2 * to]) / 2, (uv[2 * from + 1] + uv[2 * to + 1]) / 2);
        middles.set(key, found);
      }
      return found;
    };
    const out: number[] = [];
    let changed = false;
    for (let indexIndex = 0; indexIndex < indices.length; indexIndex += 3) {
      const [first, second, third] = [
        indices[indexIndex],
        indices[indexIndex + 1],
        indices[indexIndex + 2],
      ];
      const splitFirst = length(first, second) > maxEdge,
        splitSecond = length(second, third) > maxEdge,
        splitThird = length(third, first) > maxEdge;
      const count = +splitFirst + +splitSecond + +splitThird;
      if (!count) {
        out.push(first, second, third);
        continue;
      }
      changed = true;
      if (count === 3) {
        const [middleFirst, middleSecond, middleThird] = [
          middle(first, second),
          middle(second, third),
          middle(third, first),
        ];
        out.push(
          first,
          middleFirst,
          middleThird,
          middleFirst,
          second,
          middleSecond,
          middleThird,
          middleSecond,
          third,
          middleFirst,
          middleSecond,
          middleThird,
        );
      } else if (count === 1) {
        // Rotate so that the long edge is start-end.
        const [start, end, opposite] = splitFirst
          ? [first, second, third]
          : splitSecond
            ? [second, third, first]
            : [third, first, second];
        const split = middle(start, end);
        out.push(start, split, opposite, split, end, opposite);
      } else {
        // Two long edges meet at `shared`: shared-following and preceding-shared are long,
        // following-preceding short.
        const [shared, following, preceding] =
          splitFirst && splitSecond
            ? [second, third, first]
            : splitSecond && splitThird
              ? [third, first, second]
              : [first, second, third];
        const [splitFollowing, splitPreceding] = [
          middle(shared, following),
          middle(preceding, shared),
        ];
        out.push(
          shared,
          splitFollowing,
          splitPreceding,
          splitFollowing,
          following,
          preceding,
          splitFollowing,
          preceding,
          splitPreceding,
        );
      }
    }
    indices = out;
    if (!changed) break;
  }
  const Index = positions.length / 3 > 65535 ? Uint32Array : Uint16Array;
  return {
    positions: Float32Array.from(positions),
    uv: Float32Array.from(uv),
    ...(normals ? { normals: Float32Array.from(normals) } : {}),
    indices: Index.from(indices),
  };
}
