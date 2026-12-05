import { BEE_DATA as D } from './bee.data.ts';
import {
  boneReach,
  centredPresentation,
  defineCreature,
  TAU,
} from '../../../../engine/render/rigged-creature.ts';
import type { CreatureHelpers, CreaturePose } from '../../../../engine/render/rigged-creature.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../../common/types.ts';

// Bee (`guard`): user-supplied Meshy "Angry Low Poly Bee" with its 45-bone
// SmartRig (no clip). Weights are cleaned at import (scripts/import-bee.py):
// each fore and hind wing pair follows its wing root bone rigidly, as a real
// bee hooks its two wings together. The flight cycle below poses the bones
// procedurally: fast wing beat, abdomen tilted down and pumping, legs hanging,
// antennae twitching. The model faces +Z, Y is up, so +X is its left side.

// One loop holds an integer number of wing beats so every secondary motion
// loops with it; the shared clock drives it (src/creature-batch.js).
export const BEE_FLIGHT = Object.freeze({
  loop: 1, // seconds
  beats: 12, // wing beats per loop: a quick buzz, faster than the beetle
  framesPerBeat: 6,
  frames: 72,
  // Wing elevation (rad, above horizontal) at the top and bottom of the stroke.
  wingUp: 0.9,
  wingDown: -0.35,
  // Angle behind the lateral axis (rad): mean and half range over a stroke.
  wingSweep: 0.35,
  wingSweepRange: 0.45,
  wingTwist: 0.4,
});
// Presentation in game insect units: head towards -Z (client heading), body
// centre at the origin, about 1.6 units long sting included.
export const BEE_MODEL = Object.freeze({ scale: 0.75, centre: [0, 0.75, 0] });
// Hit volume in insect units (ellipsoid centre and radii): body without the
// wings, legs or antennae.
export const BEE_HIT = Object.freeze({ centre: [0, -0.1, 0], radii: [0.45, 0.54, 0.9] });

export const BEE_BONES = Object.freeze({
  root: 'Bone_000',
  thorax: 'Bone_002',
  head: 'Bone_023',
  // Abdomen from the waist to the sting.
  abdomen: ['Bone_006', 'Bone_005', 'Bone_004'],
  wings: ['Bone_026', 'Bone_028'], // +X first
  antennae: [
    ['Bone_036', 'Bone_035', 'Bone_034'],
    ['Bone_032', 'Bone_031', 'Bone_030'],
  ],
  // Hip and knee bones (the tarsus follows the knee), front to rear, +X first.
  legs: [
    ['Bone_040', 'Bone_039'],
    ['Bone_044', 'Bone_043'],
    ['Bone_018', 'Bone_017'],
    ['Bone_022', 'Bone_021'],
    ['Bone_014', 'Bone_013'],
    ['Bone_010', 'Bone_009'],
  ],
});

// Presentation matrix: model metres (feet at y = 0, head +Z) -> game units.
export function presentation(THREE: Three): THREE.Matrix4 {
  return centredPresentation(THREE, BEE_MODEL.centre, BEE_MODEL.scale);
}

// Bind-pose span of a wing pair (model space): hinge -> farthest vertex, and
// the hinge itself.
const spans = new WeakMap<Three, THREE.Vector3[]>();
function wingSpan(THREE: Three, side: number): THREE.Vector3 {
  let list = spans.get(THREE);
  if (!list) {
    const geometry = BEE_CREATURE.geometry(THREE);
    const { bind } = BEE_CREATURE.helpers(THREE);
    list = BEE_BONES.wings.map((name) =>
      boneReach(THREE, geometry, BEE_CREATURE.boneIndex(name), bind(name)),
    );
    spans.set(THREE, list);
  }
  return list[side];
}

// Model-space rotation deltas of the flight cycle at loop phase t in [0, 1).
export function beeFlightPose(
  THREE: Three,
  phase: number,
  { euler }: Pick<CreatureHelpers, 'euler'> = BEE_CREATURE.helpers(THREE),
): CreaturePose {
  const flight = BEE_FLIGHT;
  const beat = TAU * flight.beats * phase;
  const slow = TAU * phase;
  const pose: CreaturePose = {};
  const stroke = Math.cos(beat);
  const elevation = flight.wingDown + ((flight.wingUp - flight.wingDown) * (1 + stroke)) / 2;
  const sweep = flight.wingSweep - flight.wingSweepRange * Math.sin(beat);
  const twist = -flight.wingTwist * Math.sin(beat);
  for (const [wingIndex, name] of BEE_BONES.wings.entries()) {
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
  // Body: a little bob on each downstroke and a slow wobble.
  pose[BEE_BONES.root] = {
    offset: [0, 0.02 * Math.sin(beat - 0.6), 0],
    rotation: euler(
      -0.08 + 0.03 * Math.sin(slow),
      0.03 * Math.sin(slow * 2),
      0.04 * Math.sin(slow + 1),
    ),
  };
  // Abdomen hangs under the thorax and pumps twice per loop, the sting curls.
  BEE_BONES.abdomen.forEach((name, segmentIndex) => {
    pose[name] = {
      rotation: euler(
        -(0.22 + 0.05 * Math.sin(slow * 2 - segmentIndex * 0.7)) * (segmentIndex ? 0.5 : 1),
        0,
        0,
      ),
    };
  });
  pose[BEE_BONES.head] = { rotation: euler(0.05 * Math.sin(slow * 3), 0.06 * Math.sin(slow), 0) };
  BEE_BONES.antennae.forEach((chain, side) => {
    chain.forEach((name, segmentIndex) => {
      pose[name] = {
        rotation: euler(
          0.08 * Math.sin(slow * 4 + side * 1.3 - segmentIndex * 0.6),
          0.1 * Math.sin(slow * 2 + side * Math.PI - segmentIndex * 0.5),
          0,
        ),
      };
    });
  });
  // Legs hang under the body, trailing back, and paddle slowly.
  BEE_BONES.legs.forEach(([hip, knee], legIndex) => {
    const mirror = legIndex % 2 ? -1 : 1;
    const pair = Math.floor(legIndex / 2);
    const swing = 0.08 * Math.sin(slow * 2 - pair * 0.9 + (mirror > 0 ? 0 : 0.6));
    pose[hip] = { rotation: euler(-0.5 - pair * 0.1 + swing, 0, -mirror * 0.2, 'ZXY') };
    pose[knee] = { rotation: euler(-0.4 + swing * 0.5, 0, mirror * 0.2, 'ZXY') };
  });
  return pose;
}

export const BEE_CREATURE = defineCreature(D, {
  name: 'abeille',
  presentation,
  pose: beeFlightPose,
  rest: 0.3 / BEE_FLIGHT.beats,
  frames: BEE_FLIGHT.frames,
});
export const BEE_SOURCE = D.source;
