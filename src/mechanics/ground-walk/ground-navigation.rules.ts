import { activeLayout, layoutSolids } from '../../world/office/office-layouts.rules.ts';
import type { Collider } from '../../engine/physics/oriented-collider.ts';

/** Horizontal floor point [x, z] in office metres (tuple or plain array). */
export type GroundPoint = readonly number[];
/** One straight barricade piece between two floor points. */
export interface GroundBarricade {
  id?: string;
  a: GroundPoint;
  b: GroundPoint;
  thickness?: number;
}
export interface GroundFlowOptions {
  /** [minX, minZ, maxX, maxZ]. */
  bounds: readonly number[];
  cellSize: number;
  goal: GroundPoint;
  barricades?: readonly GroundBarricade[];
  staticObstacles?: readonly Collider[];
}
export interface GroundBait {
  id: unknown;
  type: string;
  position: GroundPoint;
  radius: number;
}
export type GroundFlow = ReturnType<typeof buildGroundFlow>;
// Deterministic, room-shared ground navigation primitives (office metres).
// These are independent of the airborne route system. Keep this module free of
// heavy imports: routes.js imports it.
export const GROUND_BOUNDS = Object.freeze([-4.12, -3.51, 4.12, 3.51]);
export const GROUND_CELL = 0.05;
// Where ground insects head for, at the foot of the active layout's bin.
export const groundGoal = () => activeLayout().groundGoal;
// Furniture footprints that block insects on the floor (desk legs, boxes, rows of
// shelves, partition walls…): every solid standing on the floor inside the walking
// area. The floor itself, the room walls and their skirting boards lie outside it.
const obstacleCache = new Map<string, Collider[]>();
export function groundStaticObstacles(): Collider[] {
  const layout = activeLayout();
  let list = obstacleCache.get(layout.id);
  const [x0, z0, x1, z1] = GROUND_BOUNDS;
  if (!list)
    obstacleCache.set(
      layout.id,
      (list = layoutSolids(layout).filter(
        (box) =>
          box.min.y < 0.01 &&
          box.max.y > 0.01 &&
          box.max.x > x0 &&
          box.min.x < x1 &&
          box.max.z > z0 &&
          box.min.z < z1,
      )),
    );
  return list;
}
export function distanceToSegment(
  point: GroundPoint,
  start: GroundPoint,
  end: GroundPoint,
): number {
  const dx = end[0] - start[0],
    dz = end[1] - start[1];
  const lengthSquared = dx * dx + dz * dz;
  const fraction = lengthSquared
    ? Math.max(
        0,
        Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dz) / lengthSquared),
      )
    : 0;
  return Math.hypot(point[0] - (start[0] + fraction * dx), point[1] - (start[1] + fraction * dz));
}
const NEIGHBOURS = [
  [0, -1],
  [-1, 0],
  [1, 0],
  [0, 1],
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];
// Rebuild only when geometry changes; every insect reads the same flow field.
export function buildGroundFlow({
  bounds,
  cellSize,
  goal,
  barricades = [],
  staticObstacles = [],
}: GroundFlowOptions) {
  if (!Number.isFinite(cellSize) || cellSize <= 0) throw Error('Invalid cell size');
  const [minX, minZ, maxX, maxZ] = bounds;
  if (![...bounds, ...goal].every(Number.isFinite) || minX >= maxX || minZ >= maxZ)
    throw Error('Invalid ground bounds');
  const width = Math.ceil((maxX - minX) / cellSize);
  const height = Math.ceil((maxZ - minZ) / cellSize);
  if (width * height > 100000) throw Error('Ground grid budget exceeded');
  const index = (x: number, z: number): number => z * width + x;
  const inside = (x: number, z: number): boolean => x >= 0 && z >= 0 && x < width && z < height;
  const cell = (point: GroundPoint): [number, number] => [
    Math.floor((point[0] - minX) / cellSize),
    Math.floor((point[1] - minZ) / cellSize),
  ];
  const center = (x: number, z: number): GroundPoint => [
    minX + (x + 0.5) * cellSize,
    minZ + (z + 0.5) * cellSize,
  ];
  const blocked = new Uint8Array(width * height);
  for (let z = 0; z < height; z++)
    for (let x = 0; x < width; x++) {
      const point = center(x, z);
      if (
        barricades.some(
          (wall) => distanceToSegment(point, wall.a, wall.b) <= (wall.thickness ?? cellSize) / 2,
        ) ||
        staticObstacles.some(
          (box) =>
            point[0] >= box.min.x - 0.02 &&
            point[0] <= box.max.x + 0.02 &&
            point[1] >= box.min.z - 0.02 &&
            point[1] <= box.max.z + 0.02,
        )
      )
        blocked[index(x, z)] = 1;
    }
  const [gx, gz] = cell(goal);
  if (!inside(gx, gz)) throw Error('Ground goal is outside the grid');
  const costs = new Float64Array(width * height).fill(Infinity);
  const next = new Int32Array(width * height).fill(-1);
  const heap: [cost: number, node: number][] = [];
  const push = (node: number, cost: number): void => {
    heap.push([cost, node]);
    for (let child = heap.length - 1; child > 0;) {
      const parent = (child - 1) >> 1;
      if (heap[parent][0] <= heap[child][0]) break;
      [heap[parent], heap[child]] = [heap[child], heap[parent]];
      child = parent;
    }
  };
  const pop = () => {
    const first = heap[0],
      tail = heap.pop();
    if (heap.length) {
      heap[0] = tail!;
      for (let parent = 0; ;) {
        const left = parent * 2 + 1,
          right = left + 1;
        let smallest = parent;
        if (left < heap.length && heap[left][0] < heap[smallest][0]) smallest = left;
        if (right < heap.length && heap[right][0] < heap[smallest][0]) smallest = right;
        if (smallest === parent) break;
        [heap[parent], heap[smallest]] = [heap[smallest], heap[parent]];
        parent = smallest;
      }
    }
    return first;
  };
  const target = index(gx, gz);
  // A player may close the goal completely. Keep a valid unreachable field
  // so destructive species can open a breach rather than crashing the room.
  if (!blocked[target]) {
    costs[target] = 0;
    push(target, 0);
  }
  while (heap.length) {
    const [cost, current] = pop();
    if (cost !== costs[current]) continue;
    const x = current % width,
      z = Math.floor(current / width);
    for (const [dx, dz] of NEIGHBOURS) {
      const nx = x + dx,
        nz = z + dz;
      if (!inside(nx, nz) || blocked[index(nx, nz)]) continue;
      if (dx && dz && (blocked[index(x + dx, z)] || blocked[index(x, z + dz)])) continue;
      const neighbour = index(nx, nz);
      const candidate = cost + (dx && dz ? Math.SQRT2 : 1) * cellSize;
      if (candidate + 1e-12 >= costs[neighbour]) continue;
      costs[neighbour] = candidate;
      next[neighbour] = current;
      push(neighbour, candidate);
    }
  }
  function route(from: GroundPoint): GroundPoint[] | null {
    const [x, z] = cell(from);
    if (!inside(x, z)) return null;
    let node = index(x, z);
    if (!Number.isFinite(costs[node])) return null;
    const points = [from];
    for (let steps = 0; node !== target && steps < costs.length; steps++) {
      node = next[node];
      if (node < 0) return null;
      points.push(center(node % width, Math.floor(node / width)));
    }
    if (node !== target) return null;
    points.push(goal);
    return points;
  }
  // Any-angle smoothing over the flow field: from a position, keep the furthest
  // successor on the downhill chain that is still in straight, unobstructed view.
  // The preview and the server both chain these waypoints, so the drawn path is
  // exactly the one walked while the map does not change.
  const sample = cellSize / 4;
  // Conservative corridor: the 2×2 cells nearest to a sample must be free, keeping roughly half
  // a cell of extra margin from furniture and walls. `corridorBlocked[index(x, z)]` says whether
  // any of the four cells (x, z) to (x + 1, z + 1) is blocked or outside the grid.
  const cellBlocked = (x: number, z: number): boolean =>
    !inside(x, z) || blocked[index(x, z)] === 1;
  const corridorBlocked = new Uint8Array(width * height);
  for (let z = 0; z < height; z++)
    for (let x = 0; x < width; x++)
      if (
        cellBlocked(x, z) ||
        cellBlocked(x + 1, z) ||
        cellBlocked(x, z + 1) ||
        cellBlocked(x + 1, z + 1)
      )
        corridorBlocked[index(x, z)] = 1;
  function clear(from: GroundPoint, to: GroundPoint): boolean {
    const fromX = from[0],
      fromZ = from[1],
      spanX = to[0] - fromX,
      spanZ = to[1] - fromZ;
    const distance = Math.hypot(spanX, spanZ);
    const steps = Math.max(1, Math.ceil(distance / sample));
    for (let stepIndex = 0; stepIndex <= steps; stepIndex++) {
      const fraction = stepIndex / steps;
      const fx = (fromX + spanX * fraction - minX) / cellSize - 0.5,
        fz = (fromZ + spanZ * fraction - minZ) / cellSize - 0.5;
      const x = Math.floor(fx),
        z = Math.floor(fz);
      if (fx !== x && fz !== z) {
        // The usual sample, strictly between cell centres: its four cells in one read.
        if (x < 0 || z < 0 || x >= width || z >= height || corridorBlocked[z * width + x])
          return false;
      } else {
        // A sample aligned with a row or a column of centres touches one or two cells only.
        const lastX = Math.ceil(fx),
          lastZ = Math.ceil(fz);
        for (let cellX = x; cellX <= lastX; cellX++)
          for (let cellZ = z; cellZ <= lastZ; cellZ++) if (cellBlocked(cellX, cellZ)) return false;
      }
    }
    return true;
  }
  function waypoint(from: GroundPoint): GroundPoint | null {
    const [x, z] = cell(from);
    if (!inside(x, z)) return null;
    let node = index(x, z);
    if (!Number.isFinite(costs[node])) return null;
    if (node === target) return goal;
    let best: GroundPoint | null = null;
    for (let steps = 0; steps < 512; steps++) {
      node = next[node];
      if (node < 0) return best;
      const point = node === target ? goal : center(node % width, Math.floor(node / width));
      if (best && !clear(from, point)) return best;
      best = point;
      if (node === target) return goal;
    }
    return best;
  }
  function smoothRoute(from: GroundPoint): GroundPoint[] | null {
    if (!route(from)) return null;
    const points = [from];
    for (
      let point: GroundPoint | null = from, guard = 0;
      point !== goal && guard < costs.length;
      guard++
    ) {
      point = waypoint(point);
      if (!point) return null;
      points.push(point);
    }
    return points;
  }
  function nextStep(from: GroundPoint): GroundPoint | null {
    const [x, z] = cell(from);
    if (!inside(x, z)) return null;
    const here = index(x, z);
    if (!Number.isFinite(costs[here])) return null;
    const nextCell = next[here];
    return nextCell === -1 ? goal : center(nextCell % width, Math.floor(nextCell / width));
  }
  return {
    width,
    height,
    blocked,
    costs,
    route,
    smoothRoute,
    waypoint,
    clear,
    nextStep,
    reachable: (point: GroundPoint): boolean => route(point) !== null,
  };
}
// Attraction is deterministic; an insect cannot switch targets mid-meal.
export function chooseBait<B extends GroundBait>(
  position: GroundPoint,
  baits: readonly B[],
  tasted: Iterable<string> = [],
): B | null {
  const excluded = new Set(tasted);
  return (
    baits
      .filter(
        (bait) =>
          !excluded.has(bait.type) &&
          Math.hypot(position[0] - bait.position[0], position[1] - bait.position[1]) <= bait.radius,
      )
      .map((bait) => ({
        bait,
        distance: Math.hypot(position[0] - bait.position[0], position[1] - bait.position[1]),
      }))
      .sort(
        (first, second) =>
          first.distance - second.distance ||
          String(first.bait.id).localeCompare(String(second.bait.id), 'en'),
      )[0]?.bait ?? null
  );
}
export function finishMeal(tasted: Iterable<string>, type: string): string[] {
  return [...new Set([...tasted, type])];
}
export function stickyTraversal(gabarit: string): { stopSeconds: number; speedMultiplier: number } {
  // Gameplay tuning values belong in the future species balance table.
  if (gabarit === 'small') return { stopSeconds: 3, speedMultiplier: 1 };
  if (gabarit === 'medium') return { stopSeconds: 0, speedMultiplier: 0.3 };
  if (gabarit === 'large') return { stopSeconds: 0, speedMultiplier: 0.9 };
  throw Error('Unknown ground insect size');
}

const emptyFlows = new Map<string, GroundFlow>();
// Flow field of an undefended room, shared by nominal routes and their timing.
export function staticGroundFlow(): GroundFlow {
  const id = activeLayout().id;
  if (!emptyFlows.has(id))
    emptyFlows.set(
      id,
      buildGroundFlow({
        bounds: GROUND_BOUNDS,
        cellSize: GROUND_CELL,
        goal: groundGoal(),
        staticObstacles: groundStaticObstacles(),
      }),
    );
  return emptyFlows.get(id)!;
}
