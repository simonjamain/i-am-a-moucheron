import { floorPath, blockedSegment } from './route-navigation.ts';
import { staticGroundFlow } from '../defenses/ground-defense.ts';
import { activeLayout } from '../office/layouts.ts';

/** A route point: [x, y, z] in metres (a fresh array, mutable by the caller). */
export type RoutePoint = number[];
export interface RouteSample {
  p: RoutePoint;
  distance: number;
}
export interface EnemyRoute {
  samples: RouteSample[];
  length: number;
  portal: number;
  points: RoutePoint[];
}
/** Fields of an enemy that choose and time its route. */
export interface RouteEnemy {
  ground?: boolean;
  routeSeed?: number;
  portalIndex?: number;
  approach?: string;
  airStart?: readonly number[] | null;
  spawnPoint?: readonly number[] | null;
  travelSpeed?: number;
  speedMps?: number;
}
export const MIN_SPAWN_DISTANCE = 3;
// Portals describe the decorative vent/hole, not the first living position.
export const VISIBLE_SPAWN_INSET = 0.04;
export function portalExit(portal: readonly number[]): RoutePoint {
  const point = [...portal];
  if (Math.abs(point[0]) > 4) point[0] -= Math.sign(point[0]) * VISIBLE_SPAWN_INSET;
  else if (point[2] < -3.4) point[2] += VISIBLE_SPAWN_INSET;
  else if (point[2] > 3.4) point[2] -= VISIBLE_SPAWN_INSET;
  return point;
}
// Vents and floor holes of the active layout (live view, see layouts.js).
export const PORTALS = {
  get air() {
    return activeLayout().portals.air;
  },
  get ground() {
    return activeLayout().portals.ground;
  },
};
// Routes depend on the layout: the cache key carries its id.
const routeCache = new Map<string, EnemyRoute>();
// Flight path from a vent: the layout's own course. Flight routes stay below the
// cloud layer (OFFICE_CLOUD_TOP): swarms remain readable, never veiled.
function airPoints(portal: number): RoutePoint[] {
  const course: RoutePoint[] = activeLayout().airRoutes[portal].map((point) => [...point]);
  course[0] = portalExit(course[0]);
  return liftOverFurniture(course);
}
// Raise detours above static furniture; final descent is next to the bin.
function liftOverFurniture(points: RoutePoint[]): RoutePoint[] {
  for (let pointIndex = 1; pointIndex < points.length; pointIndex++)
    if (blockedSegment(points[pointIndex - 1], points[pointIndex])) {
      points.splice(
        pointIndex,
        0,
        [points[pointIndex - 1][0], 2.1, points[pointIndex - 1][2]],
        [points[pointIndex][0], 2.1, points[pointIndex][2]],
      );
      pointIndex += 2;
    }
  return points;
}
const SEGMENT_SAMPLES = 48;
function sampleRoute(points: RoutePoint[], portal: number): EnemyRoute {
  const samples: RouteSample[] = [{ p: points[0], distance: 0 }];
  for (let pointIndex = 0; pointIndex < points.length - 1; pointIndex++) {
    const from = points[pointIndex],
      to = points[pointIndex + 1];
    for (let sampleIndex = 1; sampleIndex <= SEGMENT_SAMPLES; sampleIndex++) {
      const fraction = sampleIndex / SEGMENT_SAMPLES;
      const point = from.map((coordinate, axis) => coordinate + (to[axis] - coordinate) * fraction);
      const prev = samples.at(-1)!;
      samples.push({
        p: point,
        distance:
          prev.distance + Math.hypot(...point.map((coordinate, axis) => coordinate - prev.p[axis])),
      });
    }
  }
  return { samples, length: samples.at(-1)!.distance, portal, points };
}
// A flyer placed in the room (debug mode): straight to the nearest point of a
// vent's usual course (over furniture if needed), then the rest of that course.
function joinCorridor(start: readonly number[]): { portal: number; points: RoutePoint[] } {
  let best: { d: number; portal: number; points: RoutePoint[]; k: number; p: RoutePoint } | null =
    null;
  for (let portal = 0; portal < PORTALS.air.length; portal++) {
    const points = airPoints(portal),
      { samples } = sampleRoute(points, portal);
    for (let sampleIndex = 1; sampleIndex < samples.length; sampleIndex++) {
      const distanceFromStart = Math.hypot(
        ...samples[sampleIndex].p.map((coordinate, axis) => coordinate - start[axis]),
      );
      if (!best || distanceFromStart < best.d)
        best = { d: distanceFromStart, portal, points, k: sampleIndex, p: samples[sampleIndex].p };
    }
  }
  const segment = Math.ceil(best!.k / SEGMENT_SAMPLES) - 1;
  const rest = best!.points.slice(segment + 1);
  const join = best!.k % SEGMENT_SAMPLES === 0 ? [] : [best!.p];
  return { portal: best!.portal, points: liftOverFurniture([[...start], ...join, ...rest]) };
}
export function enemyRoute(enemy: RouteEnemy): EnemyRoute {
  const portalCount = enemy.ground ? PORTALS.ground.length : PORTALS.air.length;
  const seed = (Math.imul(enemy.routeSeed || 1, 1664525) + 1013904223) >>> 0;
  let portal =
    Number.isInteger(enemy.portalIndex) &&
    enemy.portalIndex! >= 0 &&
    enemy.portalIndex! < portalCount
      ? enemy.portalIndex!
      : enemy.approach === 'intro'
        ? enemy.ground
          ? 0
          : 1
        : Math.floor((seed / 4294967296) * portalCount);
  const layout = activeLayout();
  const key =
    layout.id +
    ':' +
    (enemy.airStart
      ? 'air-start:' + enemy.airStart.join(':')
      : enemy.spawnPoint
        ? 'brood:' + enemy.spawnPoint.join(':')
        : (enemy.ground ? 'ground:' : 'air:') + portal);
  if (routeCache.has(key)) return routeCache.get(key)!;
  let points: RoutePoint[];
  if (enemy.airStart) ({ portal, points } = joinCorridor(enemy.airStart));
  else if (enemy.ground || enemy.spawnPoint) {
    // Most direct floor path to the bin around furniture: the same smoothed flow
    // field the server walks (ground-creatures.ts) and the forecast draws.
    const start = enemy.spawnPoint
      ? [enemy.spawnPoint[0], 0.0007, enemy.spawnPoint[2]]
      : portalExit(PORTALS.ground[portal]);
    const floor = staticGroundFlow()
      .smoothRoute([start[0], start[2]])
      ?.map(([x, z]): RoutePoint => [x, 0.0007, z]);
    // floorPath returns fresh arrays (typed ArrayLike there).
    points =
      floor ||
      (floorPath(start, [layout.groundGoal[0], 0.0007, layout.groundGoal[1]]) as RoutePoint[]);
    points[0] = start;
    points.push(...layout.groundFinish.map((point) => [...point]));
  } else points = airPoints(portal);
  const route = sampleRoute(points, portal);
  if (routeCache.size > 256) routeCache.delete(routeCache.keys().next().value!);
  routeCache.set(key, route);
  return route;
}
export function enemyRoutePosition(enemy: RouteEnemy, progress: number): RoutePoint {
  const route = enemyRoute(enemy),
    distance = Math.max(0, Math.min(1, progress)) * route.length;
  let lo = 1,
    hi = route.samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (route.samples[mid].distance < distance) lo = mid + 1;
    else hi = mid;
  }
  const before = route.samples[lo - 1],
    after = route.samples[lo],
    fraction = (distance - before.distance) / Math.max(1e-12, after.distance - before.distance);
  return before.p.map((coordinate, axis) => coordinate + (after.p[axis] - coordinate) * fraction);
}
export function routeDuration(enemy: RouteEnemy): number {
  const speed = enemy.travelSpeed ?? enemy.speedMps;
  if (!Number.isFinite(speed) || speed! <= 0) throw Error('Vitesse ennemie invalide.');
  return enemyRoute(enemy).length / speed!;
}
