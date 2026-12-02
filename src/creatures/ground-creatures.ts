import {
  chooseBait,
  distanceToSegment,
  finishMeal,
  stickyTraversal,
} from '../defenses/ground-defense.ts';
import { enemyRoutePosition } from '../waves/routes.ts';
import { feedingPoint, GROUND_BAIT_TYPES, groundGoal } from '../defenses/ground-defense-state.ts';
import type { GroundStructure } from '../defenses/ground-defense-state.ts';
import type { GroundFlow, GroundPoint } from '../defenses/ground-defense.ts';
import type { EnemyType } from '../common/types.ts';
import type { WaveEnemy } from '../waves/waves.ts';

/** Server-walked pose of one ground creature, serialized in snapshots ([x, z] plane). */
export interface GroundUnit {
  id: number;
  p: number[];
  dir: number[];
  /** Bait types already eaten: an insect never returns to the same treat. */
  tasted: string[];
  baitId: string | null;
  eatingUntil: number;
  stuckUntil: number;
  stickyInside: string[];
  arrived: boolean;
  attackId: string | null;
}
/** Roster fields the walk reads (a `WaveEnemy`). */
export type GroundEnemy = Pick<
  WaveEnemy,
  'id' | 'type' | 'spawn' | 'entryHold' | 'duration' | 'travelSpeed' | 'speedMps'
> &
  Parameters<typeof enemyRoutePosition>[0];
/** Room services the walk needs: structures, flow fields, wall damage, crowd push. */
export interface GroundWorld {
  structures: readonly GroundStructure[];
  goalFlow: GroundFlow | null | undefined;
  baitFlow(bait: GroundStructure): GroundFlow | null | undefined;
  damageWall(id: string, amount: number): void;
  separation?: (unit: GroundUnit, enemy: GroundEnemy) => readonly number[];
}
type Segment = GroundStructure & { a: number[]; b: number[] };
type Tape = Segment & { width: number };
type Bait = GroundStructure & { type: string; position: number[]; radius: number };

export const GROUND_BODY_SIZES: Readonly<Partial<Record<EnemyType, string>>> = Object.freeze({
  ant: 'small',
  spiderling: 'small',
  roach: 'medium',
  spider: 'medium',
  rat: 'large',
});
export const GROUND_ATTACK_DAMAGE: Readonly<Partial<Record<EnemyType, number>>> = Object.freeze({
  roach: 6,
  spider: 10,
  rat: 30,
});

// Server-only steering memory; kept out of the serialized unit snapshot.
const waypoints = new WeakMap<
  GroundUnit,
  { target: string; flow: GroundFlow | null | undefined; point: GroundPoint }
>();
const dist = (a: GroundPoint, b: GroundPoint): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function groundUnit(enemy: GroundEnemy, elapsed: number): GroundUnit {
  const age = Math.max(0, elapsed - enemy.spawn - (enemy.entryHold || 0));
  const travelTime = Math.max(0.001, enemy.duration - (enemy.entryHold || 0));
  const fraction = Math.min(1, age / travelTime);
  const p = enemyRoutePosition(enemy, fraction);
  return {
    id: enemy.id,
    p: [p[0], p[2]],
    dir: [0, 1],
    tasted: [],
    baitId: null,
    eatingUntil: 0,
    stuckUntil: 0,
    stickyInside: [],
    arrived: fraction >= 1,
    attackId: null,
  };
}
function cross(a: GroundPoint, b: GroundPoint, c: GroundPoint): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}
// Check the swept segment, not only frame endpoints, to catch narrow sticky tape.
export function crossedSticky(
  a: GroundPoint,
  b: GroundPoint,
  tape: { a: GroundPoint; b: GroundPoint; width: number },
): boolean {
  const c = tape.a;
  const d = tape.b;
  const width = tape.width / 2;
  if (
    cross(a, b, c) * cross(a, b, d) <= 0 &&
    cross(c, d, a) * cross(c, d, b) <= 0 &&
    Math.max(Math.min(a[0], b[0]), Math.min(c[0], d[0])) <=
      Math.min(Math.max(a[0], b[0]), Math.max(c[0], d[0])) &&
    Math.max(Math.min(a[1], b[1]), Math.min(c[1], d[1])) <=
      Math.min(Math.max(a[1], b[1]), Math.max(c[1], d[1]))
  )
    return true;
  return (
    distanceToSegment(a, c, d) <= width ||
    distanceToSegment(b, c, d) <= width ||
    distanceToSegment(c, a, b) <= width ||
    distanceToSegment(d, a, b) <= width
  );
}
function closestWall(
  p: GroundPoint,
  structures: readonly GroundStructure[],
): { item: Segment; d: number } | undefined {
  return (
    structures.filter(
      (structure) => structure.kind === 'barricade' && structure.hp! > 0,
    ) as Segment[]
  )
    .map((s) => ({ item: s, d: distanceToSegment(p, s.a, s.b) }))
    .sort((a, b) => a.d - b.d || (a.item.id < b.item.id ? -1 : 1))[0];
}
export function advanceGroundUnit(
  unit: GroundUnit,
  enemy: GroundEnemy,
  elapsed: number,
  deltaSeconds: number,
  world: GroundWorld,
): GroundUnit {
  if (unit.arrived || deltaSeconds <= 0) return unit;
  const speed = enemy.travelSpeed ?? enemy.speedMps;
  if (!Number.isFinite(speed) || speed <= 0) throw Error('Invalid ground speed');
  const structures = world.structures;
  const baits = structures.filter((structure) => structure.kind === 'sugar') as Bait[];
  const tapes = structures.filter((structure) => structure.kind === 'sticky') as Tape[];
  const size = GROUND_BODY_SIZES[enemy.type];
  if (!size) throw Error('Unsupported ground species');
  let remaining = deltaSeconds;
  let hops = 0;
  while (remaining > 0.000001 && hops++ < 1024 && !unit.arrived) {
    const time = elapsed - remaining;
    if (unit.stuckUntil > time) {
      const frozen = Math.min(remaining, unit.stuckUntil - time);
      remaining -= frozen;
      continue;
    }
    if (unit.eatingUntil) {
      if (unit.eatingUntil > time) {
        remaining -= Math.min(remaining, unit.eatingUntil - time);
        continue;
      }
      const last = baits.find((bait) => bait.id === unit.baitId);
      if (last) unit.tasted = finishMeal(unit.tasted, last.type);
      unit.baitId = null;
      unit.eatingUntil = 0;
    }
    const previouslyTargeted = baits.find((bait) => bait.id === unit.baitId);
    if (!previouslyTargeted) unit.baitId = null;
    if (!unit.baitId) {
      const eligible = baits.filter(
        (bait) => !unit.tasted.includes(bait.type) && world.baitFlow(bait)?.nextStep(unit.p),
      );
      const selected = chooseBait(unit.p, eligible, unit.tasted);
      if (selected) unit.baitId = selected.id;
    }
    const bait = baits.find((item) => item.id === unit.baitId);
    const goal = bait ? feedingPoint(bait) : groundGoal();
    if (dist(unit.p, goal) < (bait ? 0.003 : 0.025)) {
      if (bait) {
        unit.eatingUntil =
          time + (GROUND_BAIT_TYPES[bait.type as keyof typeof GROUND_BAIT_TYPES]?.mealSeconds ?? 4);
        continue;
      }
      unit.arrived = true;
      break;
    }
    const flow = bait ? world.baitFlow(bait) : world.goalFlow;
    // Hold the current smoothed waypoint until it is reached or the map/target
    // changes, so the walked polyline is the forecast polyline.
    const held = waypoints.get(unit);
    const target = bait ? 'bait:' + bait.id : 'goal';
    let next: GroundPoint | null | undefined;
    if (held && held.target === target && held.flow === flow && dist(unit.p, held.point) > 0.000001)
      next = held.point;
    else {
      next = flow?.waypoint ? flow.waypoint(unit.p) : flow?.nextStep(unit.p);
      if (next) waypoints.set(unit, { target, flow, point: next });
      else waypoints.delete(unit);
    }
    if (!next) {
      if (bait) {
        unit.baitId = null;
        continue;
      }
      const wall = closestWall(unit.p, structures);
      const attack = GROUND_ATTACK_DAMAGE[enemy.type] || 0;
      unit.attackId = wall?.item.id || null;
      if (!wall || !attack) break;
      if (wall.d <= 0.06) {
        world.damageWall(wall.item.id, attack * remaining);
        remaining = 0;
        break;
      }
      const middle: GroundPoint = [
        (wall.item.a[0] + wall.item.b[0]) / 2,
        (wall.item.a[1] + wall.item.b[1]) / 2,
      ];
      next = middle;
    } else unit.attackId = null;
    const delta = dist(unit.p, next);
    if (delta < 0.000001) break;
    let direction = [(next[0] - unit.p[0]) / delta, (next[1] - unit.p[1]) / delta];
    let pace = 1;
    if (world.separation && flow?.clear && !unit.attackId) {
      const push = world.separation(unit, enemy);
      const forward = push[0] * direction[0] + push[1] * direction[1];
      let sideways = push[0] * direction[1] - push[1] * direction[0];
      // A queue on the exact same line needs a preferred passing side; the
      // preference only acts under pressure, never as a fixed formation offset.
      if (forward < -0.05 && Math.abs(sideways) < 0.1) {
        let hash = 0;
        for (const ch of String(unit.id)) hash = Math.imul(hash, 31) + ch.charCodeAt(0);
        sideways += (hash & 1 ? 1 : -1) * -forward * 0.7;
      }
      // Yield to the insect ahead, but keep progress in a crowded passage.
      pace = Math.max(0.2, 1 + Math.min(0, forward) * 0.8);
      const candidate = [
        direction[0] + direction[1] * sideways * 2,
        direction[1] - direction[0] * sideways * 2,
      ];
      const length = Math.hypot(...candidate);
      const step = Math.min(delta, speed * remaining * pace);
      const destination = unit.p.map((v, i) => v + (candidate[i] / length) * step);
      // Both the avoidance step and the return toward the waypoint must remain
      // clear: no sideways teleport through furniture or freshly built walls.
      if (
        Math.abs(sideways) > 1e-6 &&
        flow.clear(unit.p, destination) &&
        flow.clear(destination, next!)
      )
        direction = candidate.map((v) => v / length);
    }
    const contact = tapes.filter(
      (tape) => distanceToSegment(unit.p, tape.a, tape.b) <= tape.width / 2,
    );
    const nearby = tapes.filter(
      (tape) => distanceToSegment(unit.p, tape.a, tape.b) <= tape.width / 2 + 0.05,
    );
    unit.stickyInside = unit.stickyInside.filter((id) => nearby.some((tape) => tape.id === id));
    const effect = stickyTraversal(size);
    let multiplier = contact.length ? effect.speedMultiplier : 1;
    const step = Math.min(delta, speed * pace * remaining * multiplier);
    const destination = [unit.p[0] + direction[0] * step, unit.p[1] + direction[1] * step];
    const swept = tapes.filter((tape) => crossedSticky(unit.p, destination, tape));
    if (swept.length && size === 'small') {
      const newTape = swept.find((tape) => !unit.stickyInside.includes(tape.id));
      if (newTape) {
        unit.stickyInside.push(newTape.id);
        unit.stuckUntil = time + effect.stopSeconds;
        continue;
      }
    }
    if (swept.length) multiplier = Math.min(multiplier, effect.speedMultiplier);
    const travelled = Math.min(delta, speed * pace * remaining * multiplier);
    unit.p = [unit.p[0] + direction[0] * travelled, unit.p[1] + direction[1] * travelled];
    unit.dir = direction;
    remaining -= travelled / (speed * pace * multiplier);
    if (travelled < delta - 0.000001) break;
  }
  return unit;
}
