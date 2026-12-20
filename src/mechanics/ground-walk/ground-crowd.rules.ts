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
// Soft personal space in room metres, distinct from projectile hit volumes.
export const groundRadius = (enemy: { size?: number; type: string }): number =>
  INSECT_SCALE * (enemy.size ?? 1) * enemySizeFactor(enemy.type) * 0.9;
const CELL = 0.1;
/** Past this many cells the crowd is spread too wide for one table: it gets a single cell. */
const MAX_CELLS = 1 << 20;

// Freeze neighbours for each substep: results do not depend on update order.
export function crowdSeparation(
  entries: readonly Pick<CrowdEntry, 'walker' | 'enemy'>[],
): (walker: number, enemy: CrowdEnemy) => Vec2 {
  // The neighbours, one column per field, in entry order.
  const ids: number[] = [],
    positionsX: number[] = [],
    positionsZ: number[] = [],
    radii: number[] = [],
    cellsX: number[] = [],
    cellsZ: number[] = [];
  let maxRadius = 0,
    firstX = Infinity,
    firstZ = Infinity,
    lastX = -Infinity,
    lastZ = -Infinity;
  for (const { walker, enemy } of entries) {
    if (Walk.arrived.get(walker)) continue;
    const radius = groundRadius(enemy);
    maxRadius = Math.max(maxRadius, radius);
    const positionX = WalkPose.x.get(walker),
      positionZ = WalkPose.z.get(walker),
      cellX = Math.floor(positionX / CELL),
      cellZ = Math.floor(positionZ / CELL);
    firstX = Math.min(firstX, cellX);
    lastX = Math.max(lastX, cellX);
    firstZ = Math.min(firstZ, cellZ);
    lastZ = Math.max(lastZ, cellZ);
    ids.push(Walk.rosterIndex.get(walker));
    positionsX.push(positionX);
    positionsZ.push(positionZ);
    radii.push(radius);
    cellsX.push(cellX);
    cellsZ.push(cellZ);
  }
  // A table over the cells the crowd covers: cell (x, z) lists `members` from `starts[cell]` up
  // to `starts[cell + 1]`, in entry order. Reading a cell is two array reads, where a map would
  // hash its key for each of the dozens of cells around every insect.
  const spanZ = ids.length ? lastZ - firstZ + 1 : 0,
    spanX = ids.length ? lastX - firstX + 1 : 0,
    tabled = spanX * spanZ <= MAX_CELLS;
  const cellOf = (index: number): number =>
    tabled ? (cellsX[index] - firstX) * spanZ + (cellsZ[index] - firstZ) : 0;
  const starts = new Int32Array((tabled ? spanX * spanZ : 1) + 1),
    members = new Int32Array(ids.length);
  for (let index = 0; index < ids.length; index++) starts[cellOf(index) + 1]++;
  for (let cell = 1; cell < starts.length; cell++) starts[cell] += starts[cell - 1];
  const filled = starts.slice(0, -1);
  for (let index = 0; index < ids.length; index++) members[filled[cellOf(index)]++] = index;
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
    // The cells within range that the table holds, in the order of increasing x then z.
    const fromX = tabled ? Math.max(x - range, firstX) : 0,
      toX = tabled ? Math.min(x + range, lastX) : 0,
      fromZ = tabled ? Math.max(z - range, firstZ) : 0,
      toZ = tabled ? Math.min(z + range, lastZ) : 0;
    for (let cellX = fromX; cellX <= toX; cellX++)
      for (let cellZ = fromZ; cellZ <= toZ; cellZ++) {
        const cell = tabled ? (cellX - firstX) * spanZ + (cellZ - firstZ) : 0;
        for (let listIndex = starts[cell], end = starts[cell + 1]; listIndex < end; listIndex++) {
          const other = members[listIndex],
            otherId = ids[other];
          if (otherId === rosterIndex) continue;
          let vx = walkerX - positionsX[other],
            vz = walkerZ - positionsZ[other];
          const space = (radius + radii[other]) * 1.5;
          // Most neighbours of the cells around are clearly out of reach: they are told apart
          // without the exact (and slow) distance, which decides only the close calls.
          if (vx * vx + vz * vz > space * space * 1.001) continue;
          const distance = Math.hypot(vx, vz);
          if (distance >= space) continue;
          if (distance < 1e-9) {
            // Antisymmetric tie-break for coincident spawns, without random state.
            const own = String(rosterIndex),
              theirs = String(otherId);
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
