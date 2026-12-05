// Split wheels (and, for the tank, track belts) out of an articulated Meshy vehicle module
// so that they can turn and steer. The source meshes are single textured meshes whose
// pieces are welded islands (see import-meshy-vehicle.py); this script moves some islands
// of an existing `src/meshy-<vehicle>-data.ts` into their own parts. No triangle, UV or
// texture changes: every island keeps its vertices, re-expressed in the part's local
// frame (pivot at the island's centre, on the 0.0005 grid of the position encoding).
//
//   node scripts/split-vehicle-parts.mjs flaktruck [--dry-run]
//
// A vehicle that already has its split parts is refused, so the script can be re-run
// on the generated module only after restoring the unsplit one (git checkout).
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const GRID = 0.0005;

// Components are matched on their welded bounding boxes (model units).
const near = (value, target, tolerance) => Math.abs(value - target) <= tolerance;
const SPECS = {
  flaktruck: {
    file: 'src/elements/vehicles/flak-truck/flak-truck.data.ts',
    // Six tractor wheels (three axles), named in the physics order: for each axle from the
    // front, left (-x) then right (+x). Then the four trailer wheels.
    groups: [
      {
        from: 'body',
        parent: 'body',
        prefix: 'wheel',
        // ~150 triangles, 0.3 wide, 0.84 in diameter, 0.55 < |x| < 0.87.
        match: (island) =>
          island.tris >= 140 &&
          island.tris <= 160 &&
          near(island.size[0], 0.31, 0.06) &&
          near(island.size[1], 0.84, 0.08) &&
          Math.abs(island.centre[0]) > 0.5,
        order: (first, second) =>
          first.centre[2] - second.centre[2] || first.centre[0] - second.centre[0],
        expected: 6,
      },
      {
        from: 'trailer',
        parent: 'trailer',
        prefix: 'trailerWheel',
        match: (island) =>
          island.tris >= 148 &&
          island.tris <= 156 &&
          near(island.size[0], 0.29, 0.06) &&
          near(island.size[1], 0.7, 0.08) &&
          Math.abs(island.centre[0]) > 0.4,
        order: (first, second) =>
          first.centre[2] - second.centre[2] || first.centre[0] - second.centre[0],
        expected: 4,
      },
    ],
  },
};

// The medium tank: both track belts (`trackL`, `trackR`), the eight road wheels, the two idlers
// (front) and the two sprockets (rear) are islands of `body`. Named from the front, left (-x)
// then right (+x), so that the physics' and the renderer's indices agree.
const trackSide = (island) => Math.abs(island.centre[0]) > 0.6;
// Axles are at least 0.5 apart and the two wheels of one axle differ by less than 0.05 in z.
const byFront = (first, second) =>
  Math.round(first.centre[2] * 3) - Math.round(second.centre[2] * 3) ||
  first.centre[0] - second.centre[0];
SPECS.tank = {
  file: 'src/elements/vehicles/tank/tank.data.ts',
  groups: [
    {
      from: 'body',
      parent: 'body',
      prefix: 'track',
      names: ['trackL', 'trackR'],
      // ~95 triangles, 1.1 high and 3.4 long: a belt wraps the whole running gear.
      match: (island) =>
        trackSide(island) &&
        island.tris >= 90 &&
        island.tris <= 100 &&
        island.size[1] > 0.7 &&
        island.size[2] > 3.2,
      order: (first, second) => first.centre[0] - second.centre[0],
      expected: 2,
    },
    {
      from: 'body',
      parent: 'body',
      prefix: 'roadWheel',
      // 4 per side, 0.56 across, ~65 triangles, between the idler and the sprocket.
      match: (island) =>
        trackSide(island) &&
        island.tris >= 58 &&
        island.tris <= 70 &&
        near(island.size[1], 0.56, 0.06) &&
        island.centre[2] > -0.9 &&
        island.centre[2] < 1.45,
      order: byFront,
      expected: 8,
    },
    {
      from: 'body',
      parent: 'body',
      prefix: 'idler',
      match: (island) =>
        trackSide(island) &&
        island.tris >= 40 &&
        island.tris <= 60 &&
        near(island.size[1], 0.47, 0.06) &&
        island.centre[2] < -0.8,
      order: byFront,
      expected: 2,
    },
    {
      from: 'body',
      parent: 'body',
      prefix: 'sprocket',
      match: (island) =>
        trackSide(island) &&
        island.tris >= 50 &&
        island.tris <= 60 &&
        near(island.size[1], 0.47, 0.06) &&
        island.centre[2] > 1.45,
      order: byFront,
      expected: 2,
    },
  ],
};

export const decode = (text, Type) => {
  const bytes = Buffer.from(text, 'base64');
  return new Type(bytes.buffer, bytes.byteOffset, bytes.length / Type.BYTES_PER_ELEMENT);
};
export const encode = (array) =>
  Buffer.from(array.buffer, array.byteOffset, array.byteLength).toString('base64');

// Welded connected components of a part (by vertex position, so UV seams do not split an
// island), as lists of triangle indices with their bounding box.
export function components(part) {
  const positions = decode(part.positions, Int16Array),
    indices = decode(part.indices, Uint16Array);
  const key = new Map(),
    weld = new Int32Array(positions.length / 3);
  for (let vertex = 0; vertex < weld.length; vertex++) {
    const place =
      positions[3 * vertex] + ',' + positions[3 * vertex + 1] + ',' + positions[3 * vertex + 2];
    if (!key.has(place)) key.set(place, key.size);
    weld[vertex] = key.get(place);
  }
  const parent = Array.from({ length: key.size }, (_, index) => index);
  const find = (x) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const triangles = indices.length / 3;
  for (let triangle = 0; triangle < triangles; triangle++) {
    const root = find(weld[indices[3 * triangle]]);
    parent[find(weld[indices[3 * triangle + 1]])] = root;
    parent[find(weld[indices[3 * triangle + 2]])] = find(root);
  }
  const byRoot = new Map();
  for (let triangle = 0; triangle < triangles; triangle++) {
    const root = find(weld[indices[3 * triangle]]);
    if (!byRoot.has(root)) byRoot.set(root, []);
    byRoot.get(root).push(triangle);
  }
  return [...byRoot.values()].map((list) => {
    const min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity];
    for (const triangle of list)
      for (let corner = 0; corner < 3; corner++)
        for (let axis = 0; axis < 3; axis++) {
          const coordinate = positions[3 * indices[3 * triangle + corner] + axis] * GRID;
          min[axis] = Math.min(min[axis], coordinate);
          max[axis] = Math.max(max[axis], coordinate);
        }
    return {
      list,
      tris: list.length,
      min,
      max,
      centre: min.map((low, axis) => (low + max[axis]) / 2),
      size: max.map((high, axis) => high - min[axis]),
    };
  });
}

// Move the triangles `list` of `part` into a new part pivoting at `pivot` (in the part's
// own frame, on the grid); returns [remaining part, new part, with that pivot].
export function extract(part, lists, pivot, name) {
  const positions = decode(part.positions, Int16Array),
    uv = decode(part.uv, Uint16Array),
    indices = decode(part.indices, Uint16Array);
  const taken = new Set(lists);
  const keep = [],
    move = [];
  for (let triangle = 0; triangle < indices.length / 3; triangle++)
    (taken.has(triangle) ? move : keep).push(triangle);
  const rebuild = (triangles, offset) => {
    const map = new Map(),
      outPositions = [],
      outUv = [],
      outIndices = [];
    for (const triangle of triangles)
      for (let corner = 0; corner < 3; corner++) {
        const vertex = indices[3 * triangle + corner];
        if (!map.has(vertex)) {
          map.set(vertex, map.size);
          for (let axis = 0; axis < 3; axis++)
            outPositions.push(positions[3 * vertex + axis] - offset[axis]);
          outUv.push(uv[2 * vertex], uv[2 * vertex + 1]);
        }
        outIndices.push(map.get(vertex));
      }
    if (map.size > 65535) throw Error('part too large for 16-bit indices');
    return {
      positions: encode(Int16Array.from(outPositions)),
      uv: encode(Uint16Array.from(outUv)),
      indices: encode(Uint16Array.from(outIndices)),
    };
  };
  const grid = pivot.map((coordinate) => Math.round(coordinate / GRID));
  return [
    { ...part, ...rebuild(keep, [0, 0, 0]) },
    { part: name, pivot: grid.map((step) => +(step * GRID).toFixed(4)), ...rebuild(move, grid) },
  ];
}

export function split(data, spec) {
  const result = structuredClone(data);
  const names = new Set(result.parts.map((part) => part.part));
  for (const group of spec.groups) {
    const found = [];
    const source = () => result.parts.find((part) => part.part === group.from);
    const wanted = components(source()).filter(group.match).sort(group.order);
    if (wanted.length !== group.expected)
      throw Error(`${group.prefix}: expected ${group.expected} islands, matched ${wanted.length}`);
    wanted.forEach((component, wantedIndex) => {
      const name = group.names?.[wantedIndex] ?? group.prefix + wantedIndex;
      if (names.has(name)) throw Error(name + ' already exists: restore the unsplit module first');
      names.add(name);
      const sourceIndex = result.parts.findIndex((part) => part.part === group.from);
      // Component triangle lists refer to the part as it is now; split one island at a
      // time, recomputing (islands are few and the parts small).
      const fresh = components(source()).find(
        (island) =>
          island.tris === component.tris &&
          component.centre.every(
            (coordinate, axis) => Math.abs(coordinate - island.centre[axis]) < 1e-9,
          ),
      );
      const [rest, piece] = extract(source(), fresh.list, component.centre, name);
      result.parts[sourceIndex] = rest;
      result.parts.push(piece);
      // The island's centre is in the frame of the part it came from, which is the frame of
      // its parent node (the trailer's vertices are relative to the hitch). A rig node's
      // `position` is relative to its parent; its `pivot` is in the vehicle's frame.
      const parentPivot =
        group.parent === 'body'
          ? [0, 0, 0]
          : result.rig.find((node) => node.name === group.parent).pivot;
      const local = piece.pivot;
      piece.pivot = local.map((coordinate, axis) => +(coordinate + parentPivot[axis]).toFixed(4));
      result.rig.push({
        name,
        parent: group.parent,
        pivot: piece.pivot,
        position: local,
        quaternion: [0, 0, 0, 1],
      });
      found.push(piece.pivot);
    });
  }
  return result;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [vehicle, flag] = process.argv.slice(2);
  const spec = SPECS[vehicle];
  if (!spec) throw Error('usage: split-vehicle-parts.mjs ' + Object.keys(SPECS).join('|'));
  const url = pathToFileURL(path.resolve(spec.file)).href;
  const { MODEL_DATA } = await import(url);
  const result = split(MODEL_DATA, spec);
  const source = readFileSync(spec.file, 'utf8').split('\n');
  const header = source.filter(
    (line) => line.startsWith('//') && !line.includes('prettier-ignore'),
  );
  const note = `// Wheels split from the source islands by scripts/split-vehicle-parts.mjs (no triangle, UV or texture change).`;
  const text =
    [...header.filter((line) => !line.includes('split-vehicle-parts')), note].join('\n') +
    '\n// prettier-ignore\nexport const MODEL_DATA = ' +
    JSON.stringify(result) +
    ';\n';
  console.log(
    vehicle +
      ': ' +
      result.parts.length +
      ' parts (' +
      MODEL_DATA.parts.length +
      ' before), ' +
      result.parts.reduce((sum, part) => sum + decode(part.indices, Uint16Array).length / 3, 0) +
      ' triangles',
  );
  if (flag !== '--dry-run') writeFileSync(spec.file, text);
}
