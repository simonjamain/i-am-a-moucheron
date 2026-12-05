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
import {
  Refs,
  attach,
  defineComponent,
  spawn,
  tag,
  type Entity,
  type GameWorld,
} from '../engine/ecs/ecs.ts';

/** Where a ground insect stands on the office floor ([x, z] plane) and where it heads. */
export const WalkPose = defineComponent('WalkPose', {
  x: Float64Array,
  z: Float64Array,
  headingX: Float64Array,
  headingZ: Float64Array,
});
/**
 * Its walk: its roster index, whether it reached the bin (0 or 1), and until when (seconds of
 * the wave) it eats a bait or stays stuck on a tape.
 */
export const Walk = defineComponent('Walk', {
  rosterIndex: Uint32Array,
  arrived: Uint8Array,
  eatingUntil: Float64Array,
  stuckUntil: Float64Array,
});
/** What it remembers by name (server only): the structures and treats it dealt with. */
export interface WalkMemoryRecord {
  /** Bait types already eaten: an insect never returns to the same treat. */
  tasted: string[];
  baitId: string | null;
  stickyInside: string[];
  attackId: string | null;
  /** The smoothed waypoint it holds until reached, or until its map or target changes. */
  heldWaypoint: { target: string; flow: GroundFlow | null | undefined; point: GroundPoint } | null;
}
export const WalkMemory = new Refs<WalkMemoryRecord>();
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
  separation?: (walker: number, enemy: GroundEnemy) => readonly number[];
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

const dist = (from: GroundPoint, to: GroundPoint): number =>
  Math.hypot(from[0] - to[0], from[1] - to[1]);

/** The insect enters the world where its route puts it at `elapsed` (seconds of the wave). */
export function spawnGroundWalker(world: GameWorld, enemy: GroundEnemy, elapsed: number): Entity {
  const age = Math.max(0, elapsed - enemy.spawn - (enemy.entryHold || 0));
  const travelTime = Math.max(0.001, enemy.duration - (enemy.entryHold || 0));
  const fraction = Math.min(1, age / travelTime);
  const position = enemyRoutePosition(enemy, fraction);
  const walker = spawn(world);
  attach(world, walker, WalkPose, { x: position[0], z: position[2], headingX: 0, headingZ: 1 });
  attach(world, walker, Walk, { rosterIndex: enemy.id, arrived: fraction >= 1 ? 1 : 0 });
  WalkMemory.set(walker, {
    tasted: [],
    baitId: null,
    stickyInside: [],
    attackId: null,
    heldWaypoint: null,
  });
  tag(world, walker, WalkMemory);
  return walker;
}
function cross(origin: GroundPoint, first: GroundPoint, second: GroundPoint): number {
  return (
    (first[0] - origin[0]) * (second[1] - origin[1]) -
    (first[1] - origin[1]) * (second[0] - origin[0])
  );
}
// Check the swept segment, not only frame endpoints, to catch narrow sticky tape.
export function crossedSticky(
  from: GroundPoint,
  to: GroundPoint,
  tape: { a: GroundPoint; b: GroundPoint; width: number },
): boolean {
  const tapeStart = tape.a;
  const tapeEnd = tape.b;
  const width = tape.width / 2;
  if (
    cross(from, to, tapeStart) * cross(from, to, tapeEnd) <= 0 &&
    cross(tapeStart, tapeEnd, from) * cross(tapeStart, tapeEnd, to) <= 0 &&
    Math.max(Math.min(from[0], to[0]), Math.min(tapeStart[0], tapeEnd[0])) <=
      Math.min(Math.max(from[0], to[0]), Math.max(tapeStart[0], tapeEnd[0])) &&
    Math.max(Math.min(from[1], to[1]), Math.min(tapeStart[1], tapeEnd[1])) <=
      Math.min(Math.max(from[1], to[1]), Math.max(tapeStart[1], tapeEnd[1]))
  )
    return true;
  return (
    distanceToSegment(from, tapeStart, tapeEnd) <= width ||
    distanceToSegment(to, tapeStart, tapeEnd) <= width ||
    distanceToSegment(tapeStart, from, to) <= width ||
    distanceToSegment(tapeEnd, from, to) <= width
  );
}
function closestWall(
  point: GroundPoint,
  structures: readonly GroundStructure[],
): { item: Segment; distance: number } | undefined {
  return (
    structures.filter(
      (structure) => structure.kind === 'barricade' && structure.hp! > 0,
    ) as Segment[]
  )
    .map((wall) => ({ item: wall, distance: distanceToSegment(point, wall.a, wall.b) }))
    .sort(
      (first, second) =>
        first.distance - second.distance || (first.item.id < second.item.id ? -1 : 1),
    )[0];
}
/** Walks one insect (its slot `walker`) from `elapsed - deltaSeconds` to `elapsed`. */
export function advanceGroundWalker(
  walker: number,
  enemy: GroundEnemy,
  elapsed: number,
  deltaSeconds: number,
  world: GroundWorld,
): void {
  if (Walk.arrived.get(walker) || deltaSeconds <= 0) return;
  const memory = WalkMemory.get(walker)!;
  const speed = enemy.travelSpeed ?? enemy.speedMps;
  if (!Number.isFinite(speed) || speed <= 0) throw Error('Invalid ground speed');
  const structures = world.structures;
  const baits = structures.filter((structure) => structure.kind === 'sugar') as Bait[];
  const tapes = structures.filter((structure) => structure.kind === 'sticky') as Tape[];
  const size = GROUND_BODY_SIZES[enemy.type];
  if (!size) throw Error('Unsupported ground species');
  let remaining = deltaSeconds;
  let hops = 0;
  while (remaining > 0.000001 && hops++ < 1024 && !Walk.arrived.get(walker)) {
    const time = elapsed - remaining;
    const position: GroundPoint = [WalkPose.x.get(walker), WalkPose.z.get(walker)];
    const stuckUntil = Walk.stuckUntil.get(walker);
    if (stuckUntil > time) {
      const frozen = Math.min(remaining, stuckUntil - time);
      remaining -= frozen;
      continue;
    }
    const eatingUntil = Walk.eatingUntil.get(walker);
    if (eatingUntil) {
      if (eatingUntil > time) {
        remaining -= Math.min(remaining, eatingUntil - time);
        continue;
      }
      const last = baits.find((bait) => bait.id === memory.baitId);
      if (last) memory.tasted = finishMeal(memory.tasted, last.type);
      memory.baitId = null;
      Walk.eatingUntil.set(walker, 0);
    }
    const previouslyTargeted = baits.find((bait) => bait.id === memory.baitId);
    if (!previouslyTargeted) memory.baitId = null;
    if (!memory.baitId) {
      const eligible = baits.filter(
        (bait) => !memory.tasted.includes(bait.type) && world.baitFlow(bait)?.nextStep(position),
      );
      const selected = chooseBait(position, eligible, memory.tasted);
      if (selected) memory.baitId = selected.id;
    }
    const bait = baits.find((item) => item.id === memory.baitId);
    const goal = bait ? feedingPoint(bait) : groundGoal();
    if (dist(position, goal) < (bait ? 0.003 : 0.025)) {
      if (bait) {
        Walk.eatingUntil.set(
          walker,
          time + (GROUND_BAIT_TYPES[bait.type as keyof typeof GROUND_BAIT_TYPES]?.mealSeconds ?? 4),
        );
        continue;
      }
      Walk.arrived.set(walker, 1);
      break;
    }
    const flow = bait ? world.baitFlow(bait) : world.goalFlow;
    // Hold the current smoothed waypoint until it is reached or the map/target
    // changes, so the walked polyline is the forecast polyline.
    const held = memory.heldWaypoint;
    const target = bait ? 'bait:' + bait.id : 'goal';
    let next: GroundPoint | null | undefined;
    if (
      held &&
      held.target === target &&
      held.flow === flow &&
      dist(position, held.point) > 0.000001
    )
      next = held.point;
    else {
      next = flow?.waypoint ? flow.waypoint(position) : flow?.nextStep(position);
      memory.heldWaypoint = next ? { target, flow, point: next } : null;
    }
    if (!next) {
      if (bait) {
        memory.baitId = null;
        continue;
      }
      const wall = closestWall(position, structures);
      const attack = GROUND_ATTACK_DAMAGE[enemy.type] || 0;
      memory.attackId = wall?.item.id || null;
      if (!wall || !attack) break;
      if (wall.distance <= 0.06) {
        world.damageWall(wall.item.id, attack * remaining);
        remaining = 0;
        break;
      }
      const middle: GroundPoint = [
        (wall.item.a[0] + wall.item.b[0]) / 2,
        (wall.item.a[1] + wall.item.b[1]) / 2,
      ];
      next = middle;
    } else memory.attackId = null;
    const delta = dist(position, next);
    if (delta < 0.000001) break;
    let direction = [(next[0] - position[0]) / delta, (next[1] - position[1]) / delta];
    let pace = 1;
    if (world.separation && flow?.clear && !memory.attackId) {
      const push = world.separation(walker, enemy);
      const forward = push[0] * direction[0] + push[1] * direction[1];
      let sideways = push[0] * direction[1] - push[1] * direction[0];
      // A queue on the exact same line needs a preferred passing side; the
      // preference only acts under pressure, never as a fixed formation offset.
      if (forward < -0.05 && Math.abs(sideways) < 0.1) {
        let hash = 0;
        for (const character of String(Walk.rosterIndex.get(walker)))
          hash = Math.imul(hash, 31) + character.charCodeAt(0);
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
      const destination = position.map(
        (coordinate, axis) => coordinate + (candidate[axis] / length) * step,
      );
      // Both the avoidance step and the return toward the waypoint must remain
      // clear: no sideways teleport through furniture or freshly built walls.
      if (
        Math.abs(sideways) > 1e-6 &&
        flow.clear(position, destination) &&
        flow.clear(destination, next!)
      )
        direction = candidate.map((coordinate) => coordinate / length);
    }
    const contact = tapes.filter(
      (tape) => distanceToSegment(position, tape.a, tape.b) <= tape.width / 2,
    );
    const nearby = tapes.filter(
      (tape) => distanceToSegment(position, tape.a, tape.b) <= tape.width / 2 + 0.05,
    );
    memory.stickyInside = memory.stickyInside.filter((id) => nearby.some((tape) => tape.id === id));
    const effect = stickyTraversal(size);
    let multiplier = contact.length ? effect.speedMultiplier : 1;
    const step = Math.min(delta, speed * pace * remaining * multiplier);
    const destination = [position[0] + direction[0] * step, position[1] + direction[1] * step];
    const swept = tapes.filter((tape) => crossedSticky(position, destination, tape));
    if (swept.length && size === 'small') {
      const newTape = swept.find((tape) => !memory.stickyInside.includes(tape.id));
      if (newTape) {
        memory.stickyInside.push(newTape.id);
        Walk.stuckUntil.set(walker, time + effect.stopSeconds);
        continue;
      }
    }
    if (swept.length) multiplier = Math.min(multiplier, effect.speedMultiplier);
    const travelled = Math.min(delta, speed * pace * remaining * multiplier);
    WalkPose.x.set(walker, position[0] + direction[0] * travelled);
    WalkPose.z.set(walker, position[1] + direction[1] * travelled);
    WalkPose.headingX.set(walker, direction[0]);
    WalkPose.headingZ.set(walker, direction[1]);
    remaining -= travelled / (speed * pace * multiplier);
    if (travelled < delta - 0.000001) break;
  }
}
