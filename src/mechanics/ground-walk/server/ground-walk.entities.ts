// The wave's ground insects as entities of the room's ECS world (docs/ecs.md): one entity per
// insect that started walking, with its pose (`WalkPose`), its walk (`Walk`) and what it
// remembers (`WalkMemory`, src/mechanics/ground-walk/ground-creatures.rules.ts), and the system of the room's
// step (src/app/server/room-schedule.ts) that walks them.
import { despawn, idOf, slotOf, slots, type GameWorld } from '../../../engine/ecs/ecs.ts';
import { advanceGroundCrowd } from '../ground-crowd.rules.ts';
import { Walk, WalkMemory, WalkPose, spawnGroundWalker } from '../ground-creatures.rules.ts';
import {
  feedingPoint,
  floorStructures,
  groundFlow,
  type GroundStructure,
} from '../../../defenses/ground-defense-state.ts';
import { damageBarricade, structureList } from '../../buildable/server/structures.entities.ts';
import type { RoomSystem } from '../../../common/server/room.ts';
import type { GroundPose, WavePlan } from '../../waves/waves.rules.ts';
import type { Room } from '../../../common/server/room.ts';

/** The walking insects' slots, by roster index. */
export function walkersByRosterIndex(world: GameWorld): Map<number, number> {
  const walkers = new Map<number, number>();
  for (const slot of slots(world, [Walk])) walkers.set(Walk.rosterIndex.array[slot], slot);
  return walkers;
}

/** Where each walking insect stands and heads, by roster index (what `swarmFrame` reads). */
export function groundPoses(world: GameWorld): Map<number, GroundPose> {
  const poses = new Map<number, GroundPose>();
  for (const slot of slots(world, [Walk, WalkPose]))
    poses.set(Walk.rosterIndex.array[slot], {
      p: [WalkPose.x.array[slot], WalkPose.z.array[slot]],
      dir: [WalkPose.headingX.array[slot], WalkPose.headingZ.array[slot]],
      arrived: Walk.arrived.array[slot] === 1,
    });
  return poses;
}

/** The insects of a former wave leave the world. */
export function clearGroundUnits(world: GameWorld): void {
  for (const slot of [...slots(world, [Walk])]) {
    WalkMemory.set(slot, undefined);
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
  for (const [id, pose] of groundPoses(world))
    view[id] = {
      p: [position(pose.p[0]), position(pose.p[1])],
      dir: [heading(pose.dir[0]), heading(pose.dir[1])],
      ...(pose.arrived ? { arrived: true as const } : {}),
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
  const walkers = walkersByRosterIndex(world),
    elapsed = (now - room.started) / 1000;
  return roster.filter(
    (enemy, index) =>
      !room.kills.has(index) &&
      (enemy.ground && room.groundEnabled
        ? walkers.has(enemy.id) && Walk.arrived.array[walkers.get(enemy.id)!] === 1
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
  // The structures as the walk reads them; a wall it damages is written to the world too.
  const structures = structureList(world);
  const structureById = new Map(structures.map((structure) => [structure.id, structure]));
  if (room.groundNavRevision !== room.groundDefense.navigationRevision) {
    room.groundNavigation = groundFlow({ structures });
    room.groundBaitFlows = new Map();
    room.groundNavRevision = room.groundDefense.navigationRevision;
  }
  const previous = Math.min(elapsed, room.groundAt);
  room.groundAt = elapsed;
  const baitFlow = (bait: GroundStructure) => {
    if (!room.groundBaitFlows.has(bait.id)) {
      let path = null;
      try {
        // A bait is a point item: it always has a position.
        if (bait.position)
          path = groundFlow({ structures }, feedingPoint({ ...bait, position: bait.position }));
      } catch {
        // An obstructed sachet cannot be reached: creatures resume their bin goal.
      }
      room.groundBaitFlows.set(bait.id, path);
    }
    return room.groundBaitFlows.get(bait.id);
  };
  const crowd = {
    structures: floorStructures(structures),
    goalFlow: room.groundNavigation,
    baitFlow,
    damageWall: (id: string, amount: number) => {
      const hp = damageBarricade(world, room.groundDefense, id, amount);
      if (hp !== null) structureById.get(id)!.hp = hp;
    },
  };
  const walkers = walkersByRosterIndex(world);
  // An insect enters the world when it starts walking.
  const walkerOf = (enemy: Parameters<typeof spawnGroundWalker>[1], enteredAt: number) => {
    let walker = walkers.get(enemy.id);
    if (walker === undefined) {
      walker = slotOf(spawnGroundWalker(world, enemy, enteredAt));
      walkers.set(enemy.id, walker);
    }
    return walker;
  };
  advanceGroundCrowd(walkerOf, game.plan(room).roster, room.kills, previous, elapsed, crowd);
};
