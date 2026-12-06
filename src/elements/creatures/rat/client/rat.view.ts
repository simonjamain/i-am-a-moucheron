import { RAT_DATA as D } from './rat.data.ts';
import { defineCreature } from '../../../../engine/render/rigged-creature.ts';
import type { CreaturePose } from '../../../../engine/render/rigged-creature.ts';
import {
  groundPresentation,
  REST_PHASES,
} from '../../../../mechanics/ground-walk/walker-gait.view.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../../common/types.ts';
import { decodeArray, decodeBytes } from '../../../../engine/render/encoded-arrays.ts';

/** A bone's model-space rotation and position (one clip key, or the bind pose). */
export interface RatBoneTransform {
  rotation: THREE.Quaternion;
  position: THREE.Vector3;
}
/** A hind toe: bone index and its dominant-weight vertices around the toe pivot. */
interface RatToe {
  index: number;
  points: THREE.Vector3[];
}
interface RatClip {
  frames: RatBoneTransform[][];
  bind: RatBoneTransform[];
  rest: THREE.Vector3[];
  toes: RatToe[];
  signs?: number[];
}

// Rat enemy: user-supplied Meshy "Low Poly Mouse" with its 27-bone skeleton
// and its own walking clip (scripts/import-rat.py). Unlike the insects, whose
// gaits are procedural, the cycle replays that clip: the import stores each
// bone's model-space rotation and position for its 30 keys, and the pose below
// turns them into the deltas defineCreature expects, interpolating between
// keys. The clip walks in place; the walker batch advances its phase with the
// distance covered, one stride per loop. One fix on top of the clip: at
// lift-off the hind toes point down, well under the planted soles; each is
// turned about the lateral axis just enough to stay above the sole plane
// (RAT_MODEL.sole), so the planted paws can touch the ground.
// The model faces +Z, +X is its left.
export const RAT_MODEL = Object.freeze({
  scale: 3.5, // 1.25 m nose to tail tip -> about 4.4 insect units, like the old rat
  stride: 0.35, // model metres per loop: speed of the planted paws in the clip
  frames: 30, // one baked frame per clip key
  maxRate: 4, // apparent gait rate cap (loops/s)
  raise: -0.02, // insect units: puts the sole plane on the shared foot height
  sink: 0.065, // insect units: lowers the rat 3.5 mm (1 unit = 5.4 cm), it walked in the air; more sinks its paws into the floor
  sole: 0.006, // model metres: lowest point of the planted soles in the clip
  toeDip: 0.2, // insect units: how far the front toes may dip under the lift
  // Insect units backwards: the body (nose to hips) is centred on the proxy,
  // the tail trails behind.
  back: 1.32,
});
// Hit volume in insect units (ellipsoid centre and radii): body and head,
// without the tail or the paws. Lowered by `sink` with the model, and shifted
// a little backwards (-Z).
export const RAT_HIT = Object.freeze({ centre: [0, 0.435, -0.15], radii: [0.72, 0.7, 1.36] });

export const RAT_BONES = Object.freeze({
  root: 'Hips',
  head: 'head',
  tail: ['tail', 'tailstart', 'tail1', 'tail2', 'tail3'],
  // Paw bones (hip to toe), front pair then hind pair, +X first.
  paws: [
    ['frontleg', 'frontleg0', 'frontleg1', 'frontleg2'],
    ['R_frontleg', 'R_frontleg0', 'R_frontleg1', 'R_frontleg2'],
    ['backleg', 'backleg0', 'backleg1', 'backleg2'],
    ['R_backleg', 'R_backleg0', 'R_backleg1', 'R_backleg2'],
  ],
});

const clipCache = new WeakMap<Three, RatClip>();
// Decoded clip and bind transforms, per three.js instance.
function clip(THREE: Three): RatClip {
  let cached = clipCache.get(THREE);
  if (cached) return cached;
  const values = decodeArray(D.clip.transforms, Float32Array);
  const boneCount = D.bones.length;
  const frames = Array.from({ length: D.clip.frames }, (_, frameIndex) =>
    D.bones.map((bone, boneIndex) => {
      const offset = (frameIndex * boneCount + boneIndex) * 7;
      return {
        rotation: new THREE.Quaternion(
          values[offset],
          values[offset + 1],
          values[offset + 2],
          values[offset + 3],
        ),
        position: new THREE.Vector3(values[offset + 4], values[offset + 5], values[offset + 6]),
      };
    }),
  );
  const inverse = decodeArray(D.inverseBindMatrices, Float32Array);
  const bind = D.bones.map((bone, boneIndex) => {
    const matrix = new THREE.Matrix4().fromArray(inverse, boneIndex * 16).invert();
    return {
      rotation: new THREE.Quaternion().setFromRotationMatrix(matrix),
      position: new THREE.Vector3().setFromMatrixPosition(matrix),
    };
  });
  const rest = D.bones.map((bone) => new THREE.Vector3().fromArray(bone.t));
  // Toe vertices (dominant weight, bind positions) relative to the toe pivot.
  const positions = decodeArray(D.positions, Float32Array);
  const joints = decodeBytes(D.joints);
  const toes = RAT_BONES.paws.slice(2).map((chain) => {
    const toeBone = D.bones.findIndex((bone) => bone.name === chain[3]);
    const points: THREE.Vector3[] = [];
    for (let vertexIndex = 0; vertexIndex < joints.length / 4; vertexIndex++)
      if (joints[vertexIndex * 4] === toeBone)
        points.push(
          new THREE.Vector3().fromArray(positions, vertexIndex * 3).sub(bind[toeBone].position),
        );
    return { index: toeBone, points };
  });
  cached = { frames, bind, rest, toes };
  clipCache.set(THREE, cached);
  return cached;
}

// Model-space world transforms of every bone at loop phase t, as in the clip
// (key interpolation).
export function ratClipWorld(THREE: Three, phase: number): RatBoneTransform[] {
  const { frames } = clip(THREE);
  const framePosition = (((phase % 1) + 1) % 1) * frames.length;
  const frameBefore = Math.floor(framePosition) % frames.length,
    frameAfter = (frameBefore + 1) % frames.length,
    fraction = framePosition - Math.floor(framePosition);
  return frames[frameBefore].map((transform, boneIndex) => ({
    rotation: transform.rotation.clone().slerp(frames[frameAfter][boneIndex].rotation, fraction),
    position: transform.position.clone().lerp(frames[frameAfter][boneIndex].position, fraction),
  }));
}

// Lowest toe point (model y) for a toe world rotation q and pivot p.
function toeLow(
  THREE: Three,
  toe: RatToe,
  bindRotation: THREE.Quaternion,
  rotation: THREE.Quaternion,
  pivot: THREE.Vector3,
): number {
  const turn = rotation.clone().multiply(bindRotation.clone().invert());
  const turned = new THREE.Vector3();
  let low = Infinity;
  for (const point of toe.points)
    low = Math.min(low, turned.copy(point).applyQuaternion(turn).y + pivot.y);
  return low;
}
// Smallest turn about the model X axis, in direction `sign`, that lifts a toe
// above the sole plane (angle Infinity when none does).
function liftToe(
  THREE: Three,
  toe: RatToe,
  bindRotation: THREE.Quaternion,
  transform: RatBoneTransform,
  sign: number,
): { angle: number; rotation: THREE.Quaternion } {
  if (toeLow(THREE, toe, bindRotation, transform.rotation, transform.position) >= RAT_MODEL.sole)
    return { angle: 0, rotation: transform.rotation };
  const axis = new THREE.Vector3(sign, 0, 0);
  let best = { angle: Infinity, rotation: transform.rotation },
    bestLow = -Infinity;
  for (let angle = 0.025; angle <= 2; angle += 0.025) {
    const candidate = new THREE.Quaternion()
      .setFromAxisAngle(axis, angle)
      .multiply(transform.rotation);
    const low = toeLow(THREE, toe, bindRotation, candidate, transform.position);
    if (low >= RAT_MODEL.sole) return { angle, rotation: candidate };
    if (low > bestLow) ((bestLow = low), (best = { angle: Infinity, rotation: candidate }));
  }
  return best;
}
// Clip transforms with the toe fix (hind paws): a toe that dips under the sole
// plane turns about the model X axis by the smallest angle that lifts it back,
// always the same way for a given paw (the one needing the least over the
// clip). The front toes whirl too fast during their swing for a smooth fix;
// they keep the clip and dip a little into the ground at lift-off.
export function ratWorld(THREE: Three, phase: number): RatBoneTransform[] {
  const decoded = clip(THREE);
  const { bind, toes } = decoded;
  if (!decoded.signs)
    decoded.signs = toes.map((toe) => {
      const worst = (sign: number) =>
        Math.max(
          ...decoded.frames.map(
            (frame) => liftToe(THREE, toe, bind[toe.index].rotation, frame[toe.index], sign).angle,
          ),
        );
      return worst(1) <= worst(-1) ? 1 : -1;
    });
  const world = ratClipWorld(THREE, phase);
  toes.forEach((toe, toeIndex) => {
    const transform = world[toe.index];
    transform.rotation = liftToe(
      THREE,
      toe,
      bind[toe.index].rotation,
      transform,
      decoded.signs![toeIndex],
    ).rotation;
  });
  return world;
}
// Deltas for rigged-creature: the rig sets each bone's local rotation to
// inverse(parent bind) * delta * bind, so the world rotation of a bone is the
// product of its ancestors' deltas times its bind rotation; positions are
// offsets of the local translation expressed in the parent's bind axes.
export function ratWalkPose(THREE: Three, phase: number): CreaturePose {
  const { bind, rest } = clip(THREE);
  const world = ratWorld(THREE, phase);
  const total = world.map((transform, boneIndex) =>
    transform.rotation.clone().multiply(bind[boneIndex].rotation.clone().invert()),
  );
  const pose: CreaturePose = {};
  D.bones.forEach((bone, boneIndex) => {
    const parent = bone.parent;
    const rotation =
      parent >= 0
        ? total[parent].clone().invert().multiply(total[boneIndex])
        : total[boneIndex].clone();
    const local =
      parent >= 0
        ? world[boneIndex].position
            .clone()
            .sub(world[parent].position)
            .applyQuaternion(world[parent].rotation.clone().invert())
        : world[boneIndex].position.clone();
    const offset = local.sub(rest[boneIndex]);
    if (parent >= 0) offset.applyQuaternion(bind[parent].rotation);
    pose[bone.name] = { rotation, offset: offset.toArray() };
  });
  return pose;
}

export const RAT_CREATURE = defineCreature(D, {
  name: 'rat',
  presentation: (THREE) =>
    new THREE.Matrix4()
      .makeTranslation(0, RAT_MODEL.raise - RAT_MODEL.sink, RAT_MODEL.back)
      .multiply(groundPresentation(THREE, RAT_MODEL.scale)),
  pose: ratWalkPose,
  rest: REST_PHASES[0],
  frames: RAT_MODEL.frames,
});
