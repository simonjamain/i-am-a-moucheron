import { activeLayout, layoutSolids } from '../../world/office/office-layouts.rules.ts';
import type { Collider } from '../../engine/physics/oriented-collider.ts';
import type { Vec3, Vec3Like } from '../../common/types.ts';

interface Navigation {
  boxes: Collider[];
  groundBoxes: Collider[];
}
const clearance = 0.018,
  groundClearance = 0.025;
// Obstacle boxes of each layout, built once.
const navCache = new Map<string, Navigation>();
function navigation(): Navigation {
  const layout = activeLayout();
  let nav = navCache.get(layout.id);
  if (!nav) {
    const boxes = layoutSolids(layout).filter((box) => {
      const size = [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z];
      return !(Math.min(...size) < 0.025 && (Math.abs(box.min.x) > 4.09 || box.min.z < -3.49));
    });
    nav = { boxes, groundBoxes: boxes.filter((box) => box.min.y <= 0.0007 && box.max.y > 0.0001) };
    navCache.set(layout.id, nav);
  }
  return nav;
}
const floorCache = new Map<string, Vec3Like[]>();
export function blockedSegment(from: Vec3Like, to: Vec3Like, ground: boolean = false): boolean {
  const grid = navigation();
  return (ground ? grid.groundBoxes : grid.boxes).some((box) => {
    if (box.max.y < 0.0001 || (ground && box.min.y > 0.01)) return false;
    let low = 0,
      high = 1;
    for (let axis = 0; axis < 3; axis++) {
      const key = (['x', 'y', 'z'] as const)[axis],
        pad = axis === 1 ? 0 : ground ? groundClearance : clearance;
      const min = box.min[key] - pad,
        max = box.max[key] + pad,
        delta = to[axis] - from[axis];
      if (Math.abs(delta) < 1e-12) {
        if (from[axis] < min || from[axis] > max) return false;
      } else {
        let x = (min - from[axis]) / delta,
          y = (max - from[axis]) / delta;
        if (x > y) [x, y] = [y, x];
        low = Math.max(low, x);
        high = Math.min(high, y);
        if (low > high) return false;
      }
    }
    return high >= 0 && low <= 1;
  });
}
// Small deterministic A* floor grid. Corridors are simplified only with a clear
// line of sight, so smoothing cannot cut through a table leg or bookcase.
export function floorPath(start: Vec3Like, end: Vec3Like): Vec3Like[] {
  const key = activeLayout().id + JSON.stringify([start, end]);
  if (floorCache.has(key)) return floorCache.get(key)!;
  const step = 0.16,
    minX = -4.0,
    minZ = -3.4,
    nx = 51,
    nz = 43,
    y = 0.0007;
  const cellPosition = (id: number): Vec3 => [
    minX + (id % nx) * step,
    y,
    minZ + Math.floor(id / nx) * step,
  ];
  const cell = (point: Vec3Like): number =>
    Math.max(0, Math.min(nz - 1, Math.round((point[2] - minZ) / step))) * nx +
    Math.max(0, Math.min(nx - 1, Math.round((point[0] - minX) / step)));
  const free = (id: number): boolean => !blockedSegment(cellPosition(id), cellPosition(id), true);
  const nearest = (point: Vec3Like): number =>
    Array.from({ length: nx * nz }, (_, cellId) => cellId)
      .filter(free)
      .sort(
        (firstCell, secondCell) =>
          Math.hypot(cellPosition(firstCell)[0] - point[0], cellPosition(firstCell)[2] - point[2]) -
          Math.hypot(
            cellPosition(secondCell)[0] - point[0],
            cellPosition(secondCell)[2] - point[2],
          ),
      )[0];
  let startCell = cell(start),
    goal = cell(end);
  if (!free(startCell)) startCell = nearest(start);
  if (!free(goal)) goal = nearest(end);
  const open = new Set([startCell]),
    cost = new Map([[startCell, 0]]),
    parent = new Map<number, number>();
  const heuristic = (id: number): number =>
    Math.abs((id % nx) - (goal % nx)) + Math.abs(Math.floor(id / nx) - Math.floor(goal / nx));
  while (open.size) {
    let current: number | null = null,
      best = Infinity;
    for (const id of open) {
      const score = cost.get(id)! + heuristic(id);
      if (score < best) {
        best = score;
        current = id;
      }
    }
    if (current === goal) {
      const path: Vec3Like[] = [];
      for (let id: number | undefined = current; id !== undefined; id = parent.get(id))
        path.push(cellPosition(id));
      path.reverse();
      if (!blockedSegment(start, path[0], true)) path.unshift(start);
      if (!blockedSegment(path.at(-1)!, end, true)) path.push(end);
      const simple = [path[0]];
      let pathIndex = 0;
      while (pathIndex < path.length - 1) {
        let next = pathIndex + 1;
        while (next + 1 < path.length && !blockedSegment(path[pathIndex], path[next + 1], true))
          next++;
        simple.push(path[next]);
        pathIndex = next;
      }
      floorCache.set(key, simple);
      return simple;
    }
    open.delete(current!);
    for (const delta of [-1, 1, -nx, nx]) {
      const id = current! + delta;
      if (
        id < 0 ||
        id >= nx * nz ||
        Math.abs((id % nx) - (current! % nx)) +
          Math.abs(Math.floor(id / nx) - Math.floor(current! / nx)) !==
          1
      )
        continue;
      if (!free(id) || blockedSegment(cellPosition(current!), cellPosition(id), true)) continue;
      const next = cost.get(current!)! + 1;
      if (next >= (cost.get(id) ?? Infinity)) continue;
      cost.set(id, next);
      parent.set(id, current!);
      open.add(id);
    }
  }
  throw Error('No floor route between portals and bin');
}
