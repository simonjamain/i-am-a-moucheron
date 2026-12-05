// Render interpolation of the vehicle the player drives. The physics runs at a fixed step
// (1/120 s) inside the frame loop, but the screen shows frames at its own pace (60, 75, 144 Hz,
// with jitter): shown as it is, the last stepped pose advances by 0, 1 or 2 steps from one frame to
// the next, an irregular motion that reads as stutter. Instead the frame shows the pose between
// the last two steps, at the share of a step still left in the accumulator. The physics, the
// shots and the HUD keep reading the stepped pose: `restore` puts it back before the next step.
// Method: "Fix Your Timestep" (Gaffer On Games). Details: docs/performance.md.

/** A pose as a position and a quaternion: [x, y, z, qx, qy, qz, qw]. */
export type Pose = readonly number[];
/** What the rig owns: a position and a rotation that can be read and written as arrays. */
export interface PoseTarget {
  read(): number[];
  write(pose: Pose): void;
}
/** Beyond this distance between two steps the vehicle was teleported: no blending. */
const SNAP = 1e3;

const same = (first: Pose, second: Pose): boolean =>
  first.every((component, componentIndex) => Math.abs(component - second[componentIndex]) < 1e-9);

/** The blend of two poses: linear position, shortest-path normalised rotation. */
export function blend(from: Pose, to: Pose, fraction: number): number[] {
  const out = [0, 0, 0, 0, 0, 0, 1];
  for (let axis = 0; axis < 3; axis++) out[axis] = from[axis] + (to[axis] - from[axis]) * fraction;
  let dot = from[3] * to[3] + from[4] * to[4] + from[5] * to[5] + from[6] * to[6];
  const sign = dot < 0 ? -1 : 1;
  dot *= sign;
  let length = 0;
  for (let component = 3; component < 7; component++) {
    out[component] = from[component] * (1 - fraction) + sign * to[component] * fraction;
    length += out[component] * out[component];
  }
  length = Math.sqrt(length) || 1;
  for (let component = 3; component < 7; component++) out[component] /= length;
  return out;
}

export class RenderInterpolation {
  private previous: Pose | null = null;
  private current: Pose | null = null;
  private shown: Pose | null = null;

  /** Start of the frame: gives the stepped pose back, unless something moved the vehicle. */
  restore(target: PoseTarget): void {
    const now = target.read();
    if (this.shown && this.current && same(now, this.shown)) target.write(this.current);
    else this.reset();
    this.shown = null;
  }

  /** Around one physics step. */
  step(target: PoseTarget, run: () => void): void {
    const before = target.read();
    run();
    const after = target.read();
    // Teleports (a new vehicle, a respawn, a crash) are not blended.
    const far = Math.hypot(after[0] - before[0], after[1] - before[1], after[2] - before[2]) > SNAP;
    this.previous = far || !this.current ? after : this.current;
    this.current = after;
  }

  /** End of the physics for this frame: shows the pose `alpha` (0..1) of a step past the last
   * but one. */
  show(target: PoseTarget, alpha: number): void {
    if (!this.previous || !this.current) return;
    const pose = blend(this.previous, this.current, Math.min(1, Math.max(0, alpha)));
    target.write(pose);
    this.shown = target.read();
  }

  reset(): void {
    this.previous = this.current = this.shown = null;
  }
}
