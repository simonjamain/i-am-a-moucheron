import { enemySizeFactor } from '../../catalog/species.ts';
import { INSECT_SCALE } from '../../common/scale.ts';
import { Walk, WalkPose, advanceGroundWalker } from './ground-creatures.rules.ts';
import type { GroundEnemy, GroundWorld } from './ground-creatures.rules.ts';
import type { Vec2 } from '../../common/types.ts';

/** A walking roster entry, as the crowd reads it (a `WaveEnemy`). */
/** `dummy`: a debug-mode dummy (debug-enemies.rules.ts) stands still, it never walks. */
export type CrowdEnemy = GroundEnemy & { size?: number; ground?: boolean; dummy?: unknown };
interface CrowdEntry {
  /** The insect's slot in the room's world. */
  walker: number;
  enemy: CrowdEnemy;
  availableAt: number;
}
interface Neighbour {
  id: number;
  p: number[];
  radius: number;
}

// Soft personal space in room metres, distinct from projectile hit volumes.
export const groundRadius = (enemy: { size?: number; type: string }): number =>
  INSECT_SCALE * (enemy.size ?? 1) * enemySizeFactor(enemy.type) * 0.9;
const CELL = 0.1;
const key = (x: number, z: number): string => x + ':' + z;

// Freeze neighbours for each substep: results do not depend on update order.
export function crowdSeparation(
  entries: readonly Pick<CrowdEntry, 'walker' | 'enemy'>[],
): (walker: number, enemy: CrowdEnemy) => Vec2 {
  const grid = new Map<string, Neighbour[]>();
  let maxRadius = 0;
  for (const { walker, enemy } of entries) {
    if (Walk.arrived.get(walker)) continue;
    const radius = groundRadius(enemy);
    maxRadius = Math.max(maxRadius, radius);
    const position = [WalkPose.x.get(walker), WalkPose.z.get(walker)],
      cell = key(Math.floor(position[0] / CELL), Math.floor(position[1] / CELL));
    if (!grid.has(cell)) grid.set(cell, []);
    grid.get(cell)!.push({ id: Walk.rosterIndex.get(walker), p: position, radius });
  }
  return (walker: number, enemy: CrowdEnemy): Vec2 => {
    const radius = groundRadius(enemy),
      range = Math.ceil(((radius + maxRadius) * 1.5) / CELL);
    const walkerX = WalkPose.x.get(walker),
      walkerZ = WalkPose.z.get(walker),
      rosterIndex = Walk.rosterIndex.get(walker);
    const x = Math.floor(walkerX / CELL),
      z = Math.floor(walkerZ / CELL);
    let separationX = 0,
      separationZ = 0;
    for (let dx = -range; dx <= range; dx++)
      for (let dz = -range; dz <= range; dz++)
        for (const other of grid.get(key(x + dx, z + dz)) || []) {
          if (other.id === rosterIndex) continue;
          let vx = walkerX - other.p[0],
            vz = walkerZ - other.p[1];
          const distance = Math.hypot(vx, vz),
            space = (radius + other.radius) * 1.5;
          if (distance >= space) continue;
          if (distance < 1e-9) {
            // Antisymmetric tie-break for coincident spawns, without random state.
            const own = String(rosterIndex),
              theirs = String(other.id);
            const pair = own < theirs ? own + ':' + theirs : theirs + ':' + own;
            let hash = 2166136261;
            for (const ch of pair) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
            const angle = ((hash >>> 0) / 4294967296) * Math.PI * 2,
              sign = own < theirs ? 1 : -1;
            vx = Math.cos(angle) * sign;
            vz = Math.sin(angle) * sign;
          } else {
            vx /= distance;
            vz /= distance;
          }
          const strength = (1 - distance / space) ** 2;
          separationX += vx * strength;
          separationZ += vz * strength;
        }
    const length = Math.max(1, Math.hypot(separationX, separationZ));
    return [separationX / length, separationZ / length];
  };
}

/**
 * Walks the roster's living ground insects from `previous` to `elapsed` (seconds of the wave).
 * `walkerOf` gives an insect's slot in the room's world, where it enters when it starts walking.
 */
export function advanceGroundCrowd(
  walkerOf: (enemy: CrowdEnemy, enteredAt: number) => number,
  roster: readonly CrowdEnemy[],
  kills: { has(index: number): boolean },
  previous: number,
  elapsed: number,
  world: Omit<GroundWorld, 'separation'>,
): void {
  const ground = roster.flatMap((enemy, index) =>
    enemy.ground && !enemy.dummy && !kills.has(index)
      ? [{ enemy, availableAt: enemy.spawn + (enemy.entryHold || 0) }]
      : [],
  );
  // A room step is 1/30 s, but a room left waiting catches up a longer span at once:
  // bounded movement substeps let neighbours react before crossing.
  let time = previous;
  do {
    const end = Math.min(elapsed, time + 0.05),
      entries: CrowdEntry[] = [];
    for (const { enemy, availableAt } of ground) {
      if (end < availableAt) continue;
      const walker = walkerOf(enemy, Math.max(previous, availableAt));
      if (!Walk.arrived.get(walker)) entries.push({ walker, enemy, availableAt });
    }
    const stepWorld: GroundWorld = { ...world, separation: crowdSeparation(entries) };
    for (const { walker, enemy, availableAt } of entries)
      advanceGroundWalker(
        walker,
        enemy,
        end,
        Math.max(0, end - Math.max(time, availableAt)),
        stepWorld,
      );
    time = end;
  } while (time < elapsed - 1e-9);
}
