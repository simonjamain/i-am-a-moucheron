import { MIDGE_DATA as D } from './midge.data.ts';
import {
  boneReach,
  centredPresentation,
  defineCreature,
  TAU,
} from '../../../../engine/render/rigged-creature.ts';
import type {
  CreatureHelpers,
  CreaturePose,
  CreatureRig,
} from '../../../../engine/render/rigged-creature.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../../common/types.ts';

// Midge enemy: user-supplied Meshy "Angry Little Fly" with its SmartRig skeleton
// plus two wing bones added at import. The GLB has no clip: the flight cycle
// below poses the bones procedurally (wing beat, body bob, dangling legs,
// abdomen and antennae). Swarms reach thousands of midges, so the cycle is
// skinned once on the CPU into a vertex animation texture that a single
// InstancedMesh samples per instance phase (src/creature-batch.js).

// One loop holds an integer number of wing beats so every secondary motion
// loops with it. FRAMES_PER_BEAT samples are interpolated linearly in the shader.
export const MIDGE_FLIGHT = Object.freeze({
  loop: 1, // seconds
  beats: 7, // wing beats per loop (7 Hz)
  framesPerBeat: 12,
  frames: 84,
  // Wing elevation (rad, above horizontal) at the top and bottom of the stroke.
  wingUp: 0.95,
  wingDown: -0.2,
  // Angle behind the lateral axis (rad): mean and half range over a stroke.
  wingSweep: 0.55,
  wingSweepRange: 0.3,
  wingTwist: 0.4,
});
// Presentation in the game's midge units: head towards -Z (client heading),
// thorax at the origin, body length about 1.9 units (old procedural midge: 1.55).
export const MIDGE_MODEL = Object.freeze({ scale: 0.8, centre: [0, 0.82, 0.05] });

export const MIDGE_BONES = Object.freeze({
  root: 'Bone_000',
  abdomen: ['Bone_007', 'Bone_006', 'Bone_005'],
  head: 'Bone_017',
  antennae: [
    ['Bone_033', 'Bone_032', 'Bone_031'],
    ['Bone_037', 'Bone_036', 'Bone_035'],
  ],
  // Upper leg bones, front to rear; second bone is the knee.
  legs: [
    ['Bone_026', 'Bone_025'],
    ['Bone_029', 'Bone_028'],
    ['Bone_020', 'Bone_019'],
    ['Bone_023', 'Bone_022'],
    ['Bone_012', 'Bone_011'],
    ['Bone_015', 'Bone_014'],
  ],
  wings: ['Wing_L', 'Wing_R'],
});

// Presentation matrix: model metres (feet at y = 0, head +Z) -> game midge units.
export function presentation(THREE: Three): THREE.Matrix4 {
  return centredPresentation(THREE, MIDGE_MODEL.centre, MIDGE_MODEL.scale);
}

// Bind-pose span of a wing (model space): hinge -> farthest vertex of its shell.
const spans = new WeakMap<Three, THREE.Vector3[]>();
function wingSpan(THREE: Three, side: number): THREE.Vector3 {
  let list = spans.get(THREE);
  if (!list) {
    const geometry = MIDGE_CREATURE.geometry(THREE);
    list = MIDGE_BONES.wings.map((name, wingIndex) =>
      boneReach(
        THREE,
        geometry,
        MIDGE_CREATURE.boneIndex(name),
        new THREE.Vector3().fromArray(D.source.addedWingBones[wingIndex].hinge),
      ),
    );
    spans.set(THREE, list);
  }
  return list[side];
}

// Model-space rotation deltas of the flight cycle at loop phase t in [0, 1).
// The fly faces +Z, Y is up, so +X is its left side.
export function flightPose(
  THREE: Three,
  phase: number,
  { euler }: Pick<CreatureHelpers, 'euler'> = MIDGE_CREATURE.helpers(THREE),
): CreaturePose {
  const flight = MIDGE_FLIGHT;
  const beat = TAU * flight.beats * phase; // wing stroke angle
  const slow = TAU * phase; // one secondary sway per loop
  const pose: CreaturePose = {};
  // Stroke: cos = 1 at the top. `sweep` is the angle behind the lateral axis:
  // the wing moves forward during the downstroke (sin > 0) and back on the
  // upstroke, pushing air backwards (forward flight), and pitches (twists
  // about its span) at the turns, so the tip draws a figure of eight.
  const stroke = Math.cos(beat);
  const elevation = flight.wingDown + ((flight.wingUp - flight.wingDown) * (1 + stroke)) / 2;
  const sweep = flight.wingSweep - flight.wingSweepRange * Math.sin(beat);
  const twist = -flight.wingTwist * Math.sin(beat);
  for (const [wingIndex, name] of MIDGE_BONES.wings.entries()) {
    const mirror = wingIndex ? -1 : 1;
    const direction = new THREE.Vector3(
      mirror * Math.cos(elevation) * Math.cos(sweep),
      Math.sin(elevation),
      -Math.cos(elevation) * Math.sin(sweep),
    );
    const turn = new THREE.Quaternion().setFromUnitVectors(wingSpan(THREE, wingIndex), direction);
    pose[name] = {
      rotation: new THREE.Quaternion().setFromAxisAngle(direction, mirror * twist).multiply(turn),
    };
  }
  // Body: rises on each downstroke, slow pitch and roll sway over the loop.
  pose[MIDGE_BONES.root] = {
    offset: [0.02 * Math.sin(slow * 2), 0.035 * Math.sin(beat - 0.6), 0],
    rotation: euler(0.06 * Math.sin(slow) - 0.04, 0, 0.07 * Math.sin(slow + 1)),
  };
  // Abdomen: a lagging wave down the three segments.
  MIDGE_BONES.abdomen.forEach((name, segmentIndex) => {
    pose[name] = { rotation: euler(0.08 + 0.07 * Math.sin(slow * 2 - segmentIndex * 0.7), 0, 0) };
  });
  pose[MIDGE_BONES.head] = {
    rotation: euler(0.05 * Math.sin(slow * 2 + 1), 0.08 * Math.sin(slow), 0),
  };
  MIDGE_BONES.antennae.forEach((chain, side) => {
    chain.forEach((name, segmentIndex) => {
      pose[name] = {
        rotation: euler(
          0.22 * Math.sin(slow * 3 + side * 1.3 - segmentIndex * 0.9),
          0,
          0.1 * Math.sin(slow * 4 + side),
        ),
      };
    });
  });
  // Legs: folded under the body and trailing back, swinging slightly.
  MIDGE_BONES.legs.forEach(([upper, knee], legIndex) => {
    const mirror = legIndex % 2 ? -1 : 1; // even = +X (left)
    const pair = Math.floor(legIndex / 2); // 0 front, 2 rear
    const swing = 0.12 * Math.sin(slow * 2 - pair * 0.8 + (mirror > 0 ? 0 : 0.5));
    pose[upper] = { rotation: euler(0.45 + pair * 0.2 + swing, 0, -mirror * 0.85, 'ZXY') };
    pose[knee] = { rotation: euler(0.3 + swing * 0.5, 0, mirror * 0.35, 'ZXY') };
  });
  return pose;
}

export const MIDGE_CREATURE = defineCreature(D, {
  name: 'moucheron',
  presentation,
  pose: flightPose,
  rest: 0.3 / MIDGE_FLIGHT.beats, // mid-stroke bounds for hit tests
  frames: MIDGE_FLIGHT.frames,
});

// One rigged midge (SkinnedMesh): corpses, previews and non-WebGL fallback.
// `pose(t)` applies the flight cycle at loop phase t.
export interface MidgeRig extends CreatureRig {
  animate(milliseconds: number, phase?: number): CreatureRig;
}
export function createMidgeRig(THREE: Three, material?: THREE.Material | null): MidgeRig {
  const rig = MIDGE_CREATURE.createRig(THREE, material) as MidgeRig;
  // Flight cycle at time `ms` for a midge whose roster phase is in radians.
  rig.animate = (milliseconds: number, phase = 0) =>
    rig.pose(milliseconds / 1000 / MIDGE_FLIGHT.loop + phase / TAU);
  return rig;
}

export const bakeFlight = (THREE: Three, frames?: number) => MIDGE_CREATURE.bake(THREE, frames);
export const midgeTexture = (THREE: Three) => MIDGE_CREATURE.texture(THREE);
export const midgeGeometry = (THREE: Three) => MIDGE_CREATURE.geometry(THREE);
export const midgeBoneIndex = (name: string) => MIDGE_CREATURE.boneIndex(name);
export const MIDGE_SOURCE = D.source;
