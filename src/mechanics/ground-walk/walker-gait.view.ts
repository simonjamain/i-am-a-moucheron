// Shared walking cycle for rigged ground creatures (ant, spider): planted
// feet slide backwards at the body's speed, lift in an arc during the swing,
// and a two-bone leg solve (src/engine/render/rigged-creature.ts) turns hip and knee so the
// foot reaches its target. The cycle phase is one stride (0..1); the client
// advances it with the distance travelled, so feet never slide on the floor.
import { Matrix, type Quaternion, type Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { GROUND_FOOT_DEPTH, GROUND_FOOT_CLEARANCE } from '../../common/scale.ts';

/** One leg of a rig: bone names, swing group (0 or 1) and forward foot offset. */
export interface LegSpec {
  hip: string;
  knee: string;
  tip: string;
  group: number;
  centre?: number;
}
export interface GaitSpecies {
  legs: readonly LegSpec[];
  stride: number;
  lift: number;
}
export interface FootTarget {
  forward: number;
  up: number;
  swing: boolean;
}
export interface LegSolution {
  hipDelta: Quaternion;
  kneeDelta: Quaternion;
}
/** Subset of the rigged-creature helpers (src/engine/render/rigged-creature.ts) used here. */
export interface GaitHelpers {
  bind(name: string): Vector3;
  lowest(name: string): Vector3;
  solveLeg(
    hip: Vector3,
    knee: Vector3,
    foot: Vector3,
    target: Vector3,
    bindHip?: Vector3,
  ): LegSolution;
}
export interface BodyMotion {
  pivot: Vector3;
  rotation?: Quaternion;
  offset?: Vector3;
}
/** Model-space bone deltas keyed by bone name. */
export type Pose = Record<string, { rotation?: Quaternion; offset?: number[] }>;

// Fraction of the cycle a leg spends in the air. Legs in group 0 swing at
// phase 0..SWING, group 1 at 0.5..0.5+SWING, so every foot is planted around
// REST_PHASES (the poses a stopped creature settles into).
export const SWING = 0.4;
export const REST_PHASES = Object.freeze([0.45, 0.95]);
export const nearestRest = (phase: number): number => {
  const wrapped = ((phase % 1) + 1) % 1;
  let best = wrapped,
    distance = Infinity;
  for (const rest of REST_PHASES)
    for (const turn of [-1, 0, 1]) {
      const gap = Math.abs(rest + turn - wrapped);
      if (gap < distance) ((distance = gap), (best = rest + turn));
    }
  return best;
};

// Foot target offsets (forward along +Z, up along +Y) for a leg whose swing
// starts at `offset`, with the body moving towards +Z.
export function footCycle(phase: number, offset: number, stride: number, lift: number): FootTarget {
  const cycle = (((phase - offset) % 1) + 1) % 1;
  if (cycle < SWING) {
    const swingProgress = cycle / SWING;
    return {
      forward: (-Math.cos(Math.PI * swingProgress) * stride) / 2,
      up: Math.sin(Math.PI * swingProgress) * lift,
      swing: true,
    };
  }
  const stanceProgress = (cycle - SWING) / (1 - SWING);
  return { forward: (stride * (1 - 2 * stanceProgress)) / 2, up: 0, swing: false };
}

// Pose the legs of `species` ({ legs: [{hip, knee, tip, group, centre}],
// stride, lift }) at `phase`, with the body rotated by `body.rotation` around
// `body.pivot` and shifted by `body.offset` (model space). Writes into `pose`.
export function walkLegs(
  pose: Pose,
  helpers: GaitHelpers,
  species: GaitSpecies,
  phase: number,
  body: BodyMotion | null = null,
): Pose {
  const inverseBody = body?.rotation ? body.rotation.clone().invertInPlace() : null;
  for (const leg of species.legs) {
    const hip = helpers.bind(leg.hip),
      knee = helpers.bind(leg.knee),
      tip = helpers.lowest(leg.tip);
    const foot = footCycle(phase, leg.group * 0.5, species.stride, species.lift);
    const target = tip.clone();
    target.z += (leg.centre || 0) + foot.forward;
    target.y += foot.up;
    let hipNow = hip.clone();
    if (body) {
      if (body.rotation)
        hipNow
          .subtractInPlace(body.pivot)
          .applyRotationQuaternionInPlace(body.rotation)
          .addInPlace(body.pivot);
      if (body.offset) hipNow.addInPlace(body.offset);
    }
    const solved = helpers.solveLeg(hipNow, knee, tip, target, hip);
    pose[leg.hip] = {
      rotation: inverseBody ? inverseBody.multiply(solved.hipDelta) : solved.hipDelta,
    };
    pose[leg.knee] = { rotation: solved.kneeDelta };
  }
  return pose;
}

// Presentation for a ground walker: model metres (feet at y = 0, head +Z) ->
// game insect units, head towards -Z, feet just above the shared ground lift.
export function groundPresentation(scale: number): Matrix {
  const feetY = -GROUND_FOOT_DEPTH + GROUND_FOOT_CLEARANCE;
  return Matrix.Translation(0, feetY / scale, 0)
    .multiply(Matrix.Scaling(scale, scale, scale))
    .multiply(Matrix.RotationY(Math.PI));
}
