import { MOSQUITO_DATA as D } from './mosquito.data.ts';
import {
  boneReach,
  centredPresentation,
  defineCreature,
  TAU,
} from '../../../../engine/render/rigged-creature.ts';
import type { CreatureHelpers, CreaturePose } from '../../../../engine/render/rigged-creature.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../../common/types.ts';

// Mosquito: user-supplied Meshy "Low Poly Mosquito" with its 62-bone SmartRig
// (no clip). Weights are cleaned at import (scripts/import-mosquito.py): each
// wing follows its root bone rigidly, the body never leans on a wing or leg
// bone. The flight cycle below poses the bones procedurally: very fast, narrow
// wing beat, abdomen bobbing, the six long legs hanging and trailing, the
// front pair reaching forward. The model faces +Z, Y is up, so +X is its left.

// One loop holds an integer number of wing beats so every secondary motion
// loops with it; the shared clock drives it (src/creature-batch.js).
export const MOSQUITO_FLIGHT = Object.freeze({
  loop: 1, // seconds
  beats: 15, // wing beats per loop: a whine, faster than the bee
  framesPerBeat: 4,
  frames: 60,
  // Wing elevation (rad, above horizontal) at the top and bottom of the stroke.
  wingUp: 0.75,
  wingDown: -0.2,
  // Angle behind the lateral axis (rad): mean and half range over a stroke.
  wingSweep: 0.55,
  wingSweepRange: 0.35,
  wingTwist: 0.35,
});
// Presentation in game insect units: head towards -Z (client heading), body
// thorax at the origin, about 3.6 units long proboscis included, 3.4 wide: the
// species factor is small, this keeps the silhouette readable (6 x 2 px at 2 m).
export const MOSQUITO_MODEL = Object.freeze({ scale: 1, centre: [0, 0.98, 0] });
// Hit volume in insect units (ellipsoid centre and radii): body without the
// wings, legs or proboscis.
export const MOSQUITO_HIT = Object.freeze({ centre: [0, 0, 0.48], radii: [0.46, 0.4, 1.42] });

export const MOSQUITO_BONES = Object.freeze({
  root: 'Bone_000',
  thorax: 'Bone_001',
  head: 'Bone_003',
  // Abdomen from the waist to the tip.
  abdomen: ['Bone_007', 'Bone_006', 'Bone_005'],
  wings: ['Bone_034', 'Bone_037'], // +X first
  // Femur and tibia bones (the tarsus follows the tibia), front to rear, +X first.
  legs: [
    ['Bone_012', 'Bone_011'],
    ['Bone_018', 'Bone_017'],
    ['Bone_030', 'Bone_029'],
    ['Bone_024', 'Bone_023'],
    ['Bone_042', 'Bone_041'],
    ['Bone_048', 'Bone_047'],
  ],
});

// Presentation matrix: model metres (feet at y = 0, head +Z) -> game units.
export function presentation(THREE: Three): THREE.Matrix4 {
  return centredPresentation(THREE, MOSQUITO_MODEL.centre, MOSQUITO_MODEL.scale);
}

// Bind-pose span of a wing (model space): hinge -> farthest vertex.
const spans = new WeakMap<Three, THREE.Vector3[]>();
function wingSpan(THREE: Three, side: number): THREE.Vector3 {
  let list = spans.get(THREE);
  if (!list) {
    const geometry = MOSQUITO_CREATURE.geometry(THREE);
    const { bind } = MOSQUITO_CREATURE.helpers(THREE);
    list = MOSQUITO_BONES.wings.map((name) =>
      boneReach(THREE, geometry, MOSQUITO_CREATURE.boneIndex(name), bind(name)),
    );
    spans.set(THREE, list);
  }
  return list[side];
}

// Model-space rotation deltas of the flight cycle at loop phase t in [0, 1).
export function mosquitoFlightPose(
  THREE: Three,
  phase: number,
  { euler }: Pick<CreatureHelpers, 'euler'> = MOSQUITO_CREATURE.helpers(THREE),
): CreaturePose {
  const flight = MOSQUITO_FLIGHT;
  const beat = TAU * flight.beats * phase;
  const slow = TAU * phase;
  const pose: CreaturePose = {};
  const stroke = Math.cos(beat);
  const elevation = flight.wingDown + ((flight.wingUp - flight.wingDown) * (1 + stroke)) / 2;
  const sweep = flight.wingSweep - flight.wingSweepRange * Math.sin(beat);
  const twist = -flight.wingTwist * Math.sin(beat);
  for (const [wingIndex, name] of MOSQUITO_BONES.wings.entries()) {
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
  // Light body: a small bob on each downstroke, slow sway.
  pose[MOSQUITO_BONES.root] = {
    offset: [0, 0.015 * Math.sin(beat - 0.6), 0],
    rotation: euler(
      -0.05 + 0.03 * Math.sin(slow),
      0.03 * Math.sin(slow * 2),
      0.04 * Math.sin(slow + 1),
    ),
  };
  // Abdomen bobs up and down twice per loop.
  MOSQUITO_BONES.abdomen.forEach((name, segmentIndex) => {
    pose[name] = { rotation: euler(-0.06 * Math.sin(slow * 2 - segmentIndex * 0.6), 0, 0) };
  });
  pose[MOSQUITO_BONES.head] = {
    rotation: euler(0.04 * Math.sin(slow * 3), 0.05 * Math.sin(slow), 0),
  };
  // Long legs hang below the body: the femurs drop, the rear pairs trail back,
  // the front pair reaches forward; all sway slowly.
  MOSQUITO_BONES.legs.forEach(([femur, tibia], legIndex) => {
    const mirror = legIndex % 2 ? -1 : 1; // even = +X (left)
    const pair = Math.floor(legIndex / 2); // 0 front, 2 rear
    const swing = 0.08 * Math.sin(slow * 2 - pair * 0.9 + (mirror > 0 ? 0 : 0.6));
    const trail = [-0.35, 0.25, 0.55][pair];
    pose[femur] = { rotation: euler(trail + swing, 0, -mirror * 0.55, 'ZXY') };
    pose[tibia] = { rotation: euler(0.2 + swing * 0.5, 0, mirror * 0.15, 'ZXY') };
  });
  return pose;
}

export const MOSQUITO_CREATURE = defineCreature(D, {
  name: 'moustique',
  presentation,
  pose: mosquitoFlightPose,
  // Mid-stroke, wings level: widest silhouette for bounds and hit tests.
  rest: 0.35 / MOSQUITO_FLIGHT.beats,
  frames: MOSQUITO_FLIGHT.frames,
});
