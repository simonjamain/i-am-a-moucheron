import { BEETLE_DATA as D } from './beetle.data.ts';
import {
  boneReach,
  centredPresentation,
  defineCreature,
  TAU,
} from '../../../../engine/render/rigged-creature.ts';
import type { CreatureHelpers, CreaturePose } from '../../../../engine/render/rigged-creature.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../../common/types.ts';

// Armoured beetle (`brute`): user-supplied Meshy "Low Poly Cockroach" (a blue
// and orange beetle) with its 48-bone SmartRig plus two hind-wing bones added at
// import (scripts/import-beetle.py). The GLB has no clip: the flight cycle below
// poses the bones procedurally. Like a flower chafer, it flies with its elytra
// closed (they belong to the body shell) and beats the hind wings that stick
// out from under them; the six legs hang below the body. The model faces +Z,
// Y is up, so +X is its left side.

// One loop holds an integer number of wing beats so every secondary motion
// loops with it; the shared clock drives it (src/creature-batch.js).
export const BEETLE_FLIGHT = Object.freeze({
  loop: 1, // seconds
  beats: 6, // wing beats per loop (6 Hz: slower and heavier than the midge)
  framesPerBeat: 10,
  frames: 60,
  // Wing elevation (rad, above horizontal) at the top and bottom of the stroke.
  wingUp: 0.8,
  wingDown: -0.25,
  // Angle behind the lateral axis (rad): mean and half range over a stroke.
  wingSweep: 0.12,
  wingSweepRange: 0.28,
  wingTwist: 0.35,
});
// Presentation in game insect units: head towards -Z (client heading), body
// centre at the origin, about 2.2 units long and 2.9 wide wings included.
export const BEETLE_MODEL = Object.freeze({ scale: 0.75, centre: [0, 0.9, 0] });
// Hit volume in insect units: a perfect sphere on the body centre (equal radii
// make the hit tests use the cheap ray/sphere path), as large as the old
// carapace ellipsoid (same volume) without the wings or the legs.
export const BEETLE_HIT = Object.freeze({ centre: [0, 0, 0], radii: [0.86, 0.86, 0.86] });

export const BEETLE_BONES = Object.freeze({
  root: 'Bone_000',
  wings: ['Wing_L', 'Wing_R'],
  // Hip and knee bones (the tarsus follows the knee), front to rear, +X first.
  legs: [
    ['Bone_042', 'Bone_041'],
    ['Bone_038', 'Bone_037'],
    ['Bone_032', 'Bone_031'],
    ['Bone_028', 'Bone_027'],
    ['Bone_010', 'Bone_009'],
    ['Bone_006', 'Bone_005'],
  ],
});

// Presentation matrix: model metres (feet at y = 0, head +Z) -> game units.
export function presentation(THREE: Three): THREE.Matrix4 {
  return centredPresentation(THREE, BEETLE_MODEL.centre, BEETLE_MODEL.scale);
}

// Bind-pose span of a hind wing (model space): hinge -> farthest vertex.
const spans = new WeakMap<Three, THREE.Vector3[]>();
function wingSpan(THREE: Three, side: number): THREE.Vector3 {
  let list = spans.get(THREE);
  if (!list) {
    const geometry = BEETLE_CREATURE.geometry(THREE);
    list = BEETLE_BONES.wings.map((name, wingIndex) =>
      boneReach(
        THREE,
        geometry,
        BEETLE_CREATURE.boneIndex(name),
        new THREE.Vector3().fromArray(D.source.addedWingBones[wingIndex].hinge),
      ),
    );
    spans.set(THREE, list);
  }
  return list[side];
}

// Model-space rotation deltas of the flight cycle at loop phase t in [0, 1).
export function beetleFlightPose(
  THREE: Three,
  phase: number,
  { euler }: Pick<CreatureHelpers, 'euler'> = BEETLE_CREATURE.helpers(THREE),
): CreaturePose {
  const flight = BEETLE_FLIGHT;
  const beat = TAU * flight.beats * phase; // wing stroke angle
  const slow = TAU * phase; // one secondary sway per loop
  const pose: CreaturePose = {};
  // Stroke: cos = 1 at the top. The wing moves forward on the downstroke
  // (sin > 0) and back on the upstroke, and twists about its span at the turns.
  const stroke = Math.cos(beat);
  const elevation = flight.wingDown + ((flight.wingUp - flight.wingDown) * (1 + stroke)) / 2;
  const sweep = flight.wingSweep - flight.wingSweepRange * Math.sin(beat);
  const twist = -flight.wingTwist * Math.sin(beat);
  for (const [wingIndex, name] of BEETLE_BONES.wings.entries()) {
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
  // Heavy body: nose slightly up, a small lift on each downstroke, slow roll.
  pose[BEETLE_BONES.root] = {
    offset: [0, 0.025 * Math.sin(beat - 0.6), 0],
    rotation: euler(-0.12 + 0.03 * Math.sin(slow), 0, 0.05 * Math.sin(slow + 1)),
  };
  // Legs hang under the body, trailing back, and paddle slowly.
  BEETLE_BONES.legs.forEach(([hip, knee], legIndex) => {
    const mirror = legIndex % 2 ? -1 : 1; // even = +X (left)
    const pair = Math.floor(legIndex / 2); // 0 front, 2 rear
    const swing = 0.1 * Math.sin(slow * 2 - pair * 0.9 + (mirror > 0 ? 0 : 0.6));
    pose[hip] = { rotation: euler(0.75 + pair * 0.1 + swing, 0, -mirror * 0.5, 'ZXY') };
    pose[knee] = { rotation: euler(0.55 + swing * 0.5, 0, mirror * 0.3, 'ZXY') };
  });
  return pose;
}

export const BEETLE_CREATURE = defineCreature(D, {
  name: 'scarabee',
  presentation,
  pose: beetleFlightPose,
  rest: 0.3 / BEETLE_FLIGHT.beats, // mid-stroke bounds for hit tests
  frames: BEETLE_FLIGHT.frames,
});
export const BEETLE_SOURCE = D.source;
