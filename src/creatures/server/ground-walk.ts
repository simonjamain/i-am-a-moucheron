// The wave's ground insects as entities of the room's ECS world (docs/ecs.md): one entity per
// insect that started walking, `GroundWalker` to its walk state, and the system of the room's
// step (src/app/server/room-schedule.ts) that walks them.
import { Refs, despawn, idOf, slots, spawn, tag, type GameWorld } from '../../engine/ecs/ecs.ts';
import { advanceGroundCrowd } from '../ground-crowd.ts';
import { groundUnit, type GroundUnit } from '../ground-creatures.ts';
import {
  damageBarricade,
  feedingPoint,
  floorStructures,
  groundFlow,
} from '../../defenses/ground-defense-state.ts';
import type { RoomSystem } from '../../common/server/room.ts';
import type { WavePlan } from '../../waves/waves.ts';
import type { Room } from '../../common/server/room.ts';

/** The insect's walk on the office floor; its roster index is `id`. */
export const GroundWalker = new Refs<GroundUnit>();

/** The walking insects by roster index. */
export function groundUnits(world: GameWorld): Map<number, GroundUnit> {
  const units = new Map<number, GroundUnit>();
  for (const slot of slots(world, [GroundWalker])) {
    const unit = GroundWalker.get(slot)!;
    units.set(unit.id, unit);
  }
  return units;
}

/** The insects of a former wave leave the world. */
export function clearGroundUnits(world: GameWorld): void {
  for (const slot of [...slots(world, [GroundWalker])]) {
    GroundWalker.set(slot, undefined);
    despawn(world, idOf(slot));
  }
}

// What clients need to draw ground insects: position, heading and arrival.
// Steering memory (baits tasted, meals, tapes, wall attacks) stays on the
// server. Precision: 1e-6 map unit (~0.05 % of an ant), 1e-4 for the heading.
const roundTo = (digits: number) => (value: number) => +value.toFixed(digits);
const position = roundTo(6),
  heading = roundTo(4);
export function groundUnitsView(world: GameWorld) {
  const view: Record<number, { p: number[]; dir: number[]; arrived?: true }> = {};
  for (const [id, unit] of groundUnits(world))
    view[id] = {
      p: [position(unit.p[0]), position(unit.p[1])],
      dir: [heading(unit.dir[0]), heading(unit.dir[1])],
      ...(unit.arrived ? { arrived: true as const } : {}),
    };
  return view;
}

/**
 * The roster's living insects that reached the bin: a ground insect walked there, a flyer (or
 * any insect before the ground walk starts) ended its route.
 */
export function escapedEnemies<
  Enemy extends { id: number; ground?: boolean; spawn: number; duration: number },
>(
  world: GameWorld,
  room: { kills: Set<number>; groundEnabled: boolean; started: number },
  roster: readonly Enemy[],
  now: number,
): Enemy[] {
  const units = groundUnits(world),
    elapsed = (now - room.started) / 1000;
  return roster.filter(
    (enemy, index) =>
      !room.kills.has(index) &&
      (enemy.ground && room.groundEnabled
        ? units.get(enemy.id)?.arrived === true
        : elapsed >= enemy.spawn + enemy.duration),
  );
}

/** What the walk of ground insects asks of the room's rules (src/app/server/game.ts). */
interface GroundWalkRules {
  plan(room: Room): WavePlan;
}
export const walkGroundCreatures: RoomSystem<GroundWalkRules> = (
  world,
  _seconds,
  { game, room, now },
) => {
  // Ground insects always walk the shared flow field, with or without defenses,
  // with local crowd avoidance around the preparation forecast.
  if (room.phase !== 'combat') return;
  const elapsed = (now - room.started) / 1000;
  if (room.groundWave !== room.wave) {
    clearGroundUnits(world);
    room.groundWave = room.wave;
    room.groundAt = room.groundEnabled ? 0 : elapsed;
    room.groundNavigation = null;
    room.groundNavRevision = -1;
  }
  room.groundEnabled = true;
  if (room.groundNavRevision !== room.groundDefense.navigationRevision) {
    room.groundNavigation = groundFlow(room.groundDefense);
    room.groundBaitFlows = new Map();
    room.groundNavRevision = room.groundDefense.navigationRevision;
  }
  const previous = Math.min(elapsed, room.groundAt);
  room.groundAt = elapsed;
  const baitFlow = (bait: any) => {
    if (!room.groundBaitFlows.has(bait.id)) {
      let path = null;
      try {
        path = groundFlow(room.groundDefense, feedingPoint(bait));
      } catch {
        // An obstructed sachet cannot be reached: creatures resume their bin goal.
      }
      room.groundBaitFlows.set(bait.id, path);
    }
    return room.groundBaitFlows.get(bait.id);
  };
  const crowd = {
    structures: floorStructures(room.groundDefense.structures),
    goalFlow: room.groundNavigation,
    baitFlow,
    damageWall: (id: any, amount: any) => damageBarricade(room.groundDefense, id, amount),
  };
  const units = groundUnits(world);
  // An insect enters the world when it starts walking.
  const unitOf = (enemy: Parameters<typeof groundUnit>[0], enteredAt: number) => {
    let unit = units.get(enemy.id);
    if (!unit) {
      unit = groundUnit(enemy, enteredAt);
      const entity = spawn(world);
      GroundWalker.set(entity, unit);
      tag(world, entity, GroundWalker);
      units.set(enemy.id, unit);
    }
    return unit;
  };
  advanceGroundCrowd(unitOf, game.plan(room).roster, room.kills, previous, elapsed, crowd);
};
