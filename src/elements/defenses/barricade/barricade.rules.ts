import type { Vec2 } from '../../../common/types.ts';
// Office metres; shared by rendering, preview and authoritative billing.
export const BRICK_PITCH = 0.024;
export const HALF_BRICK = BRICK_PITCH / 2;
export const WALL_SEGMENT = BRICK_PITCH * 2;
export const WALL_ROWS = 2;
export const WALL_SEGMENT_PRICE = 0.25;
export function wallLength(distance: number): number {
  return Math.floor((Math.max(0, distance) + 1e-9) / HALF_BRICK) * HALF_BRICK;
}

// Logical damage/billing sections remain independent. Render aligned surviving
// neighbours as one run so a partial stop/resume cannot reset the brick lattice.
/** Minimal structure fields read here; other fields are copied through. */
export interface WallStructure {
  kind: string;
  hp: number;
  a: Vec2;
  b: Vec2;
}
export type WallRun<S extends WallStructure> = S & { wholeWall: true };

export function wallVisualRuns<S extends WallStructure>(structures: readonly S[]): WallRun<S>[] {
  const runs = structures
    .filter((structure) => structure.kind === 'barricade' && structure.hp > 0)
    .map((run): WallRun<S> => ({
      ...run,
      a: [...run.a] as Vec2,
      b: [...run.b] as Vec2,
      wholeWall: true,
    }));
  const near = (first: Vec2, second: Vec2): boolean =>
    Math.hypot(first[0] - second[0], first[1] - second[1]) < 1e-7;
  for (let runIndex = 0; runIndex < runs.length; runIndex++) {
    let changed = true;
    while (changed) {
      changed = false;
      for (let otherIndex = runIndex + 1; otherIndex < runs.length; otherIndex++) {
        const run = runs[runIndex],
          other = runs[otherIndex];
        const av: Vec2 = [run.b[0] - run.a[0], run.b[1] - run.a[1]],
          bv: Vec2 = [other.b[0] - other.a[0], other.b[1] - other.a[1]];
        if (Math.abs(av[0] * bv[1] - av[1] * bv[0]) > 1e-7 * Math.hypot(...av) * Math.hypot(...bv))
          continue;
        if (near(run.b, other.a)) run.b = other.b;
        else if (near(run.b, other.b)) run.b = other.a;
        else if (near(run.a, other.b)) run.a = other.a;
        else if (near(run.a, other.a)) run.a = other.b;
        else continue;
        runs.splice(otherIndex, 1);
        changed = true;
        break;
      }
    }
  }
  return runs;
}
