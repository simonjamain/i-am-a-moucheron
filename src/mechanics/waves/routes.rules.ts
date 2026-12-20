import { floorPath, blockedSegment } from './route-navigation.rules.ts';
import { staticGroundFlow } from '../ground-walk/ground-navigation.rules.ts';
import { activeLayout } from '../../world/office/office-layouts.rules.ts';
import { distance, lerp } from '../../engine/vector.ts';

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
      const point = lerp(from, to, fraction);
      const previous = samples.at(-1)!;
      samples.push({
        p: point,
        distance: previous.distance + distance(previous.p, point),
      });
    }
  }
  return { samples, length: samples.at(-1)!.distance, portal, points };
}
// A flyer placed in the room (debug mode): straight to the nearest point of a
// vent's usual course (over furniture if needed), then the rest of that course.
function joinCorridor(start: readonly number[]): { portal: number; points: RoutePoint[] } {
  let best: {
    distance: number;
    portal: number;
    points: RoutePoint[];
    sampleIndex: number;
    point: RoutePoint;
  } | null = null;
  for (let portal = 0; portal < PORTALS.air.length; portal++) {
    const points = airPoints(portal),
      { samples } = sampleRoute(points, portal);
    for (let sampleIndex = 1; sampleIndex < samples.length; sampleIndex++) {
      const distanceFromStart = distance(start, samples[sampleIndex].p);
      if (!best || distanceFromStart < best.distance)
        best = {
          distance: distanceFromStart,
          portal,
          points,
          sampleIndex,
          point: samples[sampleIndex].p,
        };
    }
  }
  const segment = Math.ceil(best!.sampleIndex / SEGMENT_SAMPLES) - 1;
  const rest = best!.points.slice(segment + 1);
  const join = best!.sampleIndex % SEGMENT_SAMPLES === 0 ? [] : [best!.point];
  return { portal: best!.portal, points: liftOverFurniture([[...start], ...join, ...rest]) };
}
/**
 * Each insect's route and the layout it was found in: the swarm asks for it twice per insect and
 * per frame, and the fields that choose a route never change once the insect is in the roster.
 */
const routesOf = new WeakMap<RouteEnemy, { layout: string; route: EnemyRoute }>();
export function enemyRoute(enemy: RouteEnemy): EnemyRoute {
  const known = routesOf.get(enemy);
  if (known && known.layout === activeLayout().id) return known.route;
  const route = routeFor(enemy);
  routesOf.set(enemy, { layout: activeLayout().id, route });
  return route;
}
function routeFor(enemy: RouteEnemy): EnemyRoute {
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
    // field the server walks (ground-creatures.rules.ts) and the forecast draws.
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
  let low = 1,
    high = route.samples.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (route.samples[middle].distance < distance) low = middle + 1;
    else high = middle;
  }
  const before = route.samples[low - 1],
    after = route.samples[low],
    fraction = (distance - before.distance) / Math.max(1e-12, after.distance - before.distance);
  return lerp(before.p, after.p, fraction);
}
export function routeDuration(enemy: RouteEnemy): number {
  const speed = enemy.travelSpeed ?? enemy.speedMps;
  if (!Number.isFinite(speed) || speed! <= 0) throw Error('Vitesse ennemie invalide.');
  return enemyRoute(enemy).length / speed!;
}
