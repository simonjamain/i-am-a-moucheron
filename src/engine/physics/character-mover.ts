// Moves an upright capsule through a rigid world (docs/physics-engine.md): it slides along what
// it meets, climbs steps and gentle slopes, and keeps its feet on the ground while walking. It
// never pushes anything: the game's rules give it its motion (gravity, jumps), this only says
// where it ends up. Physics metres throughout.
import type { RigidWorld, ShapeSpec } from './rigid-world.ts';
import { IDENTITY } from './rotation.ts';
import type { XYZ } from '../../common/types.ts';

export interface MoverOptions {
  /** The capsule, upright. */
  shape: Extract<ShapeSpec, { kind: 'capsule' }>;
  /** Gap kept between the capsule and every surface. */
  skin: number;
  /** Highest step climbed without jumping (0: none). */
  stepHeight: number;
  /** Depth of a step's top needed to stand on it. */
  stepMinWidth: number;
  /** Steepest slope walked up, radians. */
  maxClimbAngle: number;
  /** Walking: follows the ground down to this drop (0: falls instead). */
  snapDistance: number;
}

export interface MoverResult {
  /** Where the capsule's centre ends. */
  position: XYZ;
  /** Ends standing on walkable ground. */
  grounded: boolean;
}

/** Slides and steps of one move at most. */
const ITERATIONS = 4;
const EPSILON = 1e-6;

const add = (first: XYZ, second: XYZ): XYZ => ({
  x: first.x + second.x,
  y: first.y + second.y,
  z: first.z + second.z,
});
const scale = (value: XYZ, factor: number): XYZ => ({
  x: value.x * factor,
  y: value.y * factor,
  z: value.z * factor,
});
const length = (value: XYZ): number => Math.hypot(value.x, value.y, value.z);

export class CharacterMover {
  private readonly world: RigidWorld;
  constructor(world: RigidWorld) {
    this.world = world;
  }

  /**
   * How far the capsule at `from` goes along `delta` (unit `direction` and its `distance`):
   * the travel before a contact, less the skin, and the normal met.
   */
  private sweep(
    options: MoverOptions,
    from: XYZ,
    delta: XYZ,
  ): { travel: number; normal: XYZ | null } {
    const distance = length(delta);
    if (distance < EPSILON) return { travel: 0, normal: null };
    const hit = this.world.castShape(options.shape, IDENTITY, from, add(from, delta));
    if (!hit) return { travel: distance, normal: null };
    return { travel: Math.max(0, hit.fraction * distance - options.skin), normal: hit.normal };
  }

  private walkable(options: MoverOptions, normal: XYZ | null): boolean {
    return !!normal && normal.y >= Math.cos(options.maxClimbAngle) - EPSILON;
  }

  /** The ground under the capsule within `reach` below: the drop to keep the skin, or null. */
  private ground(options: MoverOptions, at: XYZ, reach: number): number | null {
    const down = this.sweep(options, at, { x: 0, y: -(reach + options.skin), z: 0 });
    return this.walkable(options, down.normal) ? down.travel : null;
  }

  /** Climbs a step in the way of the horizontal `delta`: where it stands on top, or null. */
  private climb(options: MoverOptions, from: XYZ, delta: XYZ): XYZ | null {
    const up = this.sweep(options, from, { x: 0, y: options.stepHeight, z: 0 });
    if (up.travel < EPSILON) return null;
    const raised = add(from, { x: 0, y: up.travel, z: 0 }),
      horizontal = length(delta),
      across = scale(delta, Math.max(horizontal, options.stepMinWidth) / horizontal),
      ahead = this.sweep(options, raised, across);
    if (ahead.travel < Math.min(horizontal, options.stepMinWidth)) return null;
    const advanced = add(raised, scale(delta, Math.min(horizontal, ahead.travel) / horizontal)),
      drop = this.ground(options, advanced, up.travel);
    if (drop === null) return null;
    const landed = add(advanced, { x: 0, y: -drop, z: 0 });
    return landed.y > from.y + EPSILON ? landed : null;
  }

  move(from: XYZ, delta: XYZ, options: MoverOptions): MoverResult {
    const walking = options.snapDistance > 0 && delta.y <= EPSILON,
      startGrounded = this.ground(options, from, options.skin) !== null;
    let position = from,
      remaining = delta;
    for (let iteration = 0; iteration < ITERATIONS && length(remaining) > EPSILON; iteration++) {
      const distance = length(remaining),
        direction = scale(remaining, 1 / distance),
        hit = this.world.castShape(options.shape, IDENTITY, position, add(position, remaining));
      if (!hit) {
        position = add(position, remaining);
        break;
      }
      const reach = hit.fraction * distance,
        normal = hit.normal;
      // Stops at the contact, then steps back out along the surface's normal by the skin.
      const touched = add(position, scale(direction, reach)),
        stopped = add(touched, scale(normal, options.skin));
      let leftover = scale(remaining, 1 - hit.fraction);
      const steep = !this.walkable(options, normal);
      if (steep && startGrounded && options.stepHeight > 0) {
        const horizontal = { x: leftover.x, y: 0, z: leftover.z };
        if (length(horizontal) > EPSILON) {
          const stepped = this.climb(options, position, {
            x: remaining.x,
            y: 0,
            z: remaining.z,
          });
          if (stepped) {
            position = stepped;
            remaining = { x: 0, y: Math.min(0, remaining.y), z: 0 };
            continue;
          }
        }
      }
      position = stopped;
      // Slides along the surface: what pushes into it is lost.
      const into = leftover.x * normal.x + leftover.y * normal.y + leftover.z * normal.z;
      if (into < 0) leftover = add(leftover, scale(normal, -into));
      // A slope too steep to walk does not lift the walker.
      if (steep && leftover.y > 0 && delta.y <= 0) leftover = { ...leftover, y: 0 };
      remaining = leftover;
    }
    // Walking keeps the feet on the ground down a step or a slope.
    const reach = walking ? options.snapDistance : options.skin,
      drop = this.ground(options, position, reach);
    if (drop !== null && (walking || drop <= options.skin))
      position = add(position, { x: 0, y: -drop, z: 0 });
    return { position, grounded: drop !== null && delta.y <= EPSILON };
  }
}
