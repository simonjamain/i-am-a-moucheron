import { Matrix } from '@babylonjs/core/Maths/math.vector.js';
import { eulerQuaternion } from '../../../../engine/orientation.ts';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { castShadow } from '../../../../engine/render/shadows.ts';
// Saint Pierre at the purgatory's counter: user-supplied Meshy "The Keeper of
// Wisdom" (long white beard, robe, key at the belt) with its 39-bone SmartRig and
// no clip (scripts/import-creature.py saint-pierre). Poses are procedural, in
// model space (src/engine/render/rigged-creature.ts): a slow breath, the head turned toward the
// soul he serves, a short walk when he moves to the other window, and the right
// arm stamping while he serves an insect. The model faces +Z (the souls), +X is
// his left side; feet at y = 0 (model metres).
import { SAINT_PIERRE_DATA as D } from './saint-pierre.data.ts';
import { defineCreature, TAU } from '../../../../engine/render/rigged-creature.ts';
import type { CreaturePose, CreatureRig } from '../../../../engine/render/rigged-creature.ts';
import { HUMANOID_UNITS, PERSON_HEIGHT } from '../../../../common/scale.ts';

export const SAINT_PIERRE_MODEL = Object.freeze({
  /** Drawn height in metres. */
  height: 1.85,
  /** Model height (metres, bind pose). */
  modelHeight: 1.7,
  /** Breath period (s). */
  breath: 4,
  /** Model metres per walking cycle (two steps). */
  stride: 1.1,
  /** Stamps per second while serving. */
  stamps: 1.4,
});
export const SAINT_PIERRE_BONES = Object.freeze({
  hips: 'Bone_000',
  spine: 'Bone_003',
  chest: 'Bone_002',
  neck: 'Bone_020',
  head: 'Bone_019',
  // Shoulder, upper arm, forearm: left (+X), right (-X).
  arms: [
    ['Bone_025', 'Bone_024', 'Bone_023'],
    ['Bone_030', 'Bone_029', 'Bone_028'],
  ],
  hands: ['Bone_021', 'Bone_026'],
  // Hip, knee: left (+X), right (-X).
  legs: [
    ['Bone_013', 'Bone_012'],
    ['Bone_018', 'Bone_017'],
  ],
});

/** What Saint Pierre is doing (set before each pose). */
export interface SaintMotion {
  /** Seconds, for the breath. */
  time: number;
  /** 0 standing, 1 walking; `step` is the walking phase in cycles. */
  walk: number;
  step: number;
  /** Head turn (radians, positive toward his left, +X). */
  look: number;
  /** 0 idle, 1 stamping; `stamp` is the stamping phase in cycles. */
  stamping: number;
  stamp: number;
}
// The single Saint Pierre's motion: defineCreature's pose only takes a phase,
// so the rest of his state is read here (there is one Saint Pierre per scene).
const motion: SaintMotion = { time: 0, walk: 0, step: 0, look: 0, stamping: 0, stamp: 0 };

export function saintPose(_t: number): CreaturePose {
  const bones = SAINT_PIERRE_BONES;
  const rotation = (x: number, y: number, z: number) => eulerQuaternion(x, y, z);
  const breath = Math.sin((TAU * motion.time) / SAINT_PIERRE_MODEL.breath);
  const swing = Math.sin(TAU * motion.step) * motion.walk;
  const lift = Math.max(0, Math.sin(TAU * motion.step)) * motion.walk,
    liftOther = Math.max(0, -Math.sin(TAU * motion.step)) * motion.walk;
  // Stamp: raise the arm forward (0 to 0.6 of the cycle), then bring it down fast.
  const stampPhase = motion.stamp % 1;
  const raise =
    (stampPhase < 0.6
      ? Math.sin((stampPhase / 0.6) * (Math.PI / 2))
      : 1 - (stampPhase - 0.6) / 0.4) * motion.stamping;
  const pose: CreaturePose = {
    [bones.hips]: { offset: [0, -0.015 * Math.abs(swing), 0] },
    [bones.spine]: { rotation: rotation(-0.01 * breath, 0, 0.03 * swing) },
    [bones.chest]: {
      rotation: rotation(-0.018 * breath + 0.06 * motion.stamping, 0.2 * motion.look, 0),
    },
    [bones.neck]: { rotation: rotation(0.008 * breath, 0.3 * motion.look, 0) },
    [bones.head]: { rotation: rotation(0.15 * motion.stamping, 0.5 * motion.look, 0) },
  };
  // Legs: forward is a negative rotation about X (feet point down, model faces +Z).
  bones.legs.forEach(([hip, knee], side) => {
    const legSwing = side ? -swing : swing,
      up = side ? liftOther : lift;
    pose[hip] = { rotation: rotation(-0.38 * legSwing - 0.25 * up, 0, 0) };
    pose[knee] = { rotation: rotation(0.55 * up, 0, 0) };
  });
  // Arms swing against the legs; the right arm stamps.
  bones.arms.forEach(([shoulder, upper, fore], side) => {
    const armSwing = side ? swing : -swing;
    if (side === 1 && motion.stamping > 0) {
      pose[upper] = { rotation: rotation(-1.25 * raise, 0, -0.15 * raise) };
      pose[fore] = { rotation: rotation(-0.5 * raise, 0, 0) };
    } else pose[upper] = { rotation: rotation(-0.25 * armSwing, 0, 0) };
    pose[shoulder] = { rotation: rotation(0, 0, (side ? 0.012 : -0.012) * breath) };
  });
  return pose;
}

export const SAINT_PIERRE = defineCreature(D, {
  name: 'saint-pierre',
  // Model metres to the purgatory decor's local units (src/world/purgatory/client/purgatory-scene.view.ts), at his drawn height.
  presentation: () =>
    Matrix.Scaling(
      ...(Array(3).fill(
        (SAINT_PIERRE_MODEL.height / SAINT_PIERRE_MODEL.modelHeight) *
          (HUMANOID_UNITS / PERSON_HEIGHT),
      ) as [number, number, number]),
    ),
  pose: saintPose,
  rest: 0,
  frames: 1,
});

/** Scene units per model metre, at his drawn height. */
const SCALE =
  (SAINT_PIERRE_MODEL.height / SAINT_PIERRE_MODEL.modelHeight) * (HUMANOID_UNITS / PERSON_HEIGHT);

export interface SaintState {
  /** Horizontal speed (scene units/s). */
  speed: number;
  /** Head turn toward the soul served (radians), 0 straight ahead. */
  look: number;
  stamping: boolean;
}
/** The posed Saint Pierre of a scene. */
export class SaintPierre {
  readonly rig: CreatureRig;
  readonly container: TransformNode;
  private readonly motion = { walk: 0, step: 0, look: 0, stamping: 0, stamp: 0 };
  constructor(scene: Scene) {
    this.rig = SAINT_PIERRE.createRig(scene);
    this.container = this.rig.container;
    castShadow(this.rig.mesh, true, false);
  }
  /** Advance his motion by `deltaSeconds` and pose him. */
  update(deltaSeconds: number, time: number, state: SaintState): void {
    const current = this.motion,
      easing = 1 - Math.exp(-8 * Math.max(0, deltaSeconds));
    const walking = state.speed > 0.15 ? 1 : 0;
    current.walk += (walking - current.walk) * easing;
    // Steps follow the distance covered (no foot sliding).
    current.step +=
      (state.speed * deltaSeconds) / (SAINT_PIERRE_MODEL.stride * SCALE * this.container.scaling.x);
    current.look += (Math.max(-0.9, Math.min(0.9, state.look)) - current.look) * easing;
    current.stamping += ((state.stamping && !walking ? 1 : 0) - current.stamping) * easing;
    if (current.stamping > 0.01) current.stamp += deltaSeconds * SAINT_PIERRE_MODEL.stamps;
    Object.assign(motion, current, { time });
    this.rig.pose(0);
  }
}
