import {
  CHARACTER_LOADERS,
  DEFAULT_CHARACTER as COWBOY,
} from '../../../catalog/client/characters.ts';
import { DEFAULT_APPEARANCE, appearanceId } from '../appearance.rules.ts';
import type { AppearanceId } from '../appearance.rules.ts';
import {
  airPose,
  riseOf,
  isFreeFall,
  FREE_FALL_LEAN,
} from '../../walking/walker-air-pose.rules.ts';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Matrix } from '@babylonjs/core/Maths/math.vector.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Material } from '@babylonjs/core/Materials/material.js';
import type { Scene } from '@babylonjs/core/scene.js';
import {
  decodeRiggedMesh,
  skinnedRig,
  skinnedTemplate,
  type RiggedMeshData,
} from '../../../engine/render/rigged-creature.ts';
import { decodeArray } from '../../../engine/render/encoded-arrays.ts';
import { litMaterial } from '../../../engine/render/materials.ts';
import { meshyTexture } from '../../../engine/render/meshy-texture.ts';
import {
  disposeModel,
  worldOrientation,
  worldPosition,
} from '../../../engine/render/scene-nodes.ts';
import { castShadow } from '../../../engine/render/shadows.ts';

/** One animation track of an imported clip: base64 times and values. */
export interface CharacterTrackData {
  bone: number;
  path: string;
  times: string;
  values: string;
}
export interface CharacterClipData {
  duration: number;
  tracks: readonly CharacterTrackData[];
}
/** An imported appearance (character-*-data.ts). */
export interface CharacterData extends RiggedMeshData {
  clips: Record<string, CharacterClipData>;
}
export type CharacterGait = 'idle' | 'walk' | 'run' | 'fall';
/** One sampled property of a bone: key times and values (4 per key for a rotation, else 3). */
interface ClipTrack {
  bone: number;
  rotation: boolean;
  times: Float32Array;
  values: Float32Array;
}
interface Clip {
  duration: number;
  tracks: ClipTrack[];
}
interface CharacterShared {
  data: CharacterData;
  template: Mesh;
  material: Material;
  boneInverses: Matrix[];
  gaits: Partial<Record<CharacterGait, Clip>>;
  /** The bones some gait animates: the others keep whatever pose they are given. */
  animated: { rotation: boolean[]; position: boolean[] };
  restPose: boolean;
  scale: number;
}
/** A gait being played: its clock and its weight, fading toward `fadeTarget`. */
interface GaitAction {
  clip: Clip;
  time: number;
  timeScale: number;
  weight: number;
  fadeTarget: number;
  fadeSeconds: number;
}
/** Per-frame input of Character.update. */
export interface CharacterState {
  /** Ground speed (m/s). */
  speed?: number;
  seated?: boolean;
  /** Off the ground: jumping, falling or under the canopy. */
  falling?: boolean;
  parachute?: boolean;
  /** Vertical speed (reference m/s, up positive): tells a jump from a free fall. */
  vy?: number;
}

// Issue #111: the playable character (user-approved Meshy + Mixamo GLB). One
// shared geometry/material/clip set per appearance; each player owns its bones,
// skeleton and gait clocks. Missing animations (sitting, falling, and the
// idle of an export without one) are simple procedural poses that orient bones
// in world space, so they do not depend on the Mixamo bones' local axes.
// The default appearance is bundled; the others load on demand (loadCharacter).

export const CHARACTER_HEIGHT = 1.7; // model metres (feet at y = 0), every appearance
export const LEGACY_HEIGHT = 2.46; // procedural humanoid units used by the game
// Clip names of the default (cowboy) export; the other imports name clips by gait.
export const CHARACTER_CLIPS = Object.freeze({ idle: 'Idle_12', walk: 'Walking', run: 'Running' });
// Ground speeds (m/s) where the gait switches, and the speed each in-place clip
// was authored for (its playback rate follows the real speed to limit sliding).
export const LANDING_DURATION = 0.38;
export const GAIT = Object.freeze({ walk: 0.35, run: 3, walkClip: 1.4, runClip: 5 });

const DATA = new Map<AppearanceId, CharacterData>([[DEFAULT_APPEARANCE, COWBOY]]);
const pending = new Map<AppearanceId, Promise<AppearanceId>>();
// Resolves once the appearance can be created synchronously (createCharacter).
export function loadCharacter(id: unknown): Promise<AppearanceId> {
  id = appearanceId(id);
  if (DATA.has(id as AppearanceId)) return Promise.resolve(id as AppearanceId);
  if (!pending.has(id as AppearanceId))
    pending.set(
      id as AppearanceId,
      CHARACTER_LOADERS[id as AppearanceId]!().then(
        (module) => (DATA.set(id as AppearanceId, module.CHARACTER_DATA), id as AppearanceId),
        (error) => {
          pending.delete(id as AppearanceId);
          throw error;
        },
      ),
    );
  return pending.get(id as AppearanceId)!;
}
export const characterLoaded = (id: unknown): boolean => DATA.has(appearanceId(id));
// The appearance actually drawn now: the requested one once loaded (loading is
// started here), the default meanwhile.
export function availableAppearance(id: unknown): AppearanceId {
  id = appearanceId(id);
  if (DATA.has(id as AppearanceId)) return id as AppearanceId;
  loadCharacter(id).catch(() => {});
  return DEFAULT_APPEARANCE;
}

// Visual heading: the walker's facing (`face`) snaps to the input direction,
// the model turns toward it with an exponential approach along the shortest arc
// (time constant 1 / TURN_RATE s, about 0.25 s for a half turn).
export const TURN_RATE = 12;
export function turnToward(
  current: number,
  target: number,
  deltaSeconds: number | null | undefined,
  rate: number = TURN_RATE,
): number {
  const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + delta * (1 - Math.exp(-rate * Math.max(0, deltaSeconds || 0)));
}

// Bone node names: the imported names without spaces nor separators ('mixamorig:Hips' becomes
// 'mixamorigHips').
const boneName = (name: string): string => name.replace(/\s/g, '_').replace(/[\[\]\.:\/]/g, '');

// Clip values at `time` (key search, then linear or spherical interpolation), into `target`.
function sampleTrack(track: ClipTrack, time: number, target: Float32Array): void {
  const { times, values } = track,
    stride = track.rotation ? 4 : 3,
    last = times.length - 1;
  let next = 0;
  while (next <= last && times[next] <= time) next++;
  if (next === 0 || next > last) {
    const key = next === 0 ? 0 : last;
    for (let component = 0; component < stride; component++)
      target[component] = values[key * stride + component];
    return;
  }
  const previous = next - 1,
    span = times[next] - times[previous],
    fraction = span > 0 ? (time - times[previous]) / span : 0;
  if (!track.rotation) {
    for (let component = 0; component < 3; component++)
      target[component] =
        values[previous * 3 + component] * (1 - fraction) + values[next * 3 + component] * fraction;
    return;
  }
  const from = Quaternion.FromArray(values, previous * 4),
    to = Quaternion.FromArray(values, next * 4);
  Quaternion.SlerpToRef(from, to, fraction, from);
  from.toArray(target);
}

function decodeClip(data: CharacterData, clip: CharacterClipData): Clip {
  return {
    duration: clip.duration,
    tracks: clip.tracks.map((track) => {
      const rotation = track.path === 'rotation';
      return {
        bone: track.bone,
        rotation,
        times: decodeArray(track.times, Float32Array),
        values: rotation
          ? Float32Array.from(decodeArray(track.values, Int16Array), (value) => value / 32767)
          : decodeArray(track.values, Float32Array),
      };
    }),
  };
}

const cache = new WeakMap<Scene, Map<AppearanceId, CharacterShared>>();
function shared(scene: Scene, id: AppearanceId): CharacterShared {
  let byId = cache.get(scene);
  if (!byId) cache.set(scene, (byId = new Map()));
  let cached = byId.get(id);
  if (cached) return cached;
  const data = DATA.get(id)!;
  const { arrays, boneInverses } = decodeRiggedMesh(data);
  const template = skinnedTemplate('personnage-meshy', scene, arrays);
  const material = litMaterial(scene, 'personnage', {
    map: meshyTexture(scene, data.texture),
    roughness: 0.8,
    doubleSided: true,
  });
  const clips: Record<string, Clip> = {};
  for (const [name, clip] of Object.entries(data.clips)) clips[name] = decodeClip(data, clip);
  // Gait → clip: the default export keeps its Mixamo names, the others are
  // imported under their gait. Without an idle clip, a one-key bind pose stands
  // in (arms are then lowered procedurally, see update()).
  const gaits: CharacterShared['gaits'] = {};
  for (const gait of ['idle', 'walk', 'run'] as const)
    gaits[gait] = clips[id === DEFAULT_APPEARANCE ? CHARACTER_CLIPS[gait] : gait];
  const fallName = Object.keys(clips).find((name) => /fall|free.?fall/i.test(name));
  if (fallName) gaits.fall = clips[fallName];
  const restPose = !gaits.idle;
  if (restPose)
    gaits.idle = {
      duration: 1,
      tracks: data.bones.map((bone, boneIndex) => ({
        bone: boneIndex,
        rotation: true,
        times: Float32Array.of(0),
        values: Float32Array.from(bone.r),
      })),
    };
  const animated = {
    rotation: data.bones.map(() => false),
    position: data.bones.map(() => false),
  };
  for (const clip of Object.values(gaits))
    for (const track of clip.tracks)
      animated[track.rotation ? 'rotation' : 'position'][track.bone] = true;
  // Bind-pose height (feet at y = 0): every appearance is drawn CHARACTER_HEIGHT tall.
  let top = 0;
  for (let vertexIndex = 1; vertexIndex < arrays.positions.length; vertexIndex += 3)
    top = Math.max(top, arrays.positions[vertexIndex]);
  cached = {
    data,
    template,
    material,
    boneInverses,
    gaits,
    animated,
    restPose,
    scale: CHARACTER_HEIGHT / top,
  };
  byId.set(id, cached);
  return cached;
}

// Rotate `bone` (weighted) so that the segment bone → child points along `direction`
// (world space). Independent of the bone's local axes.
function pointBone(
  bone: TransformNode | undefined,
  child: TransformNode | undefined,
  direction: Vector3,
  weight: number,
): void {
  if (!bone || !child || weight <= 0) return;
  const from = worldPosition(child).subtractInPlace(worldPosition(bone));
  if (from.lengthSquared() < 1e-12) return;
  const turn = new Quaternion();
  Quaternion.FromUnitVectorsToRef(from.normalize(), direction.normalizeToNew(), turn);
  const world = worldOrientation(bone);
  const parent = worldOrientation(bone.parent as TransformNode).conjugateInPlace();
  const target = parent.multiply(turn.multiply(world));
  Quaternion.SlerpToRef(
    bone.rotationQuaternion!,
    target,
    Math.min(1, weight),
    bone.rotationQuaternion!,
  );
}

/** Blends the gaits' clips into the bones, three.js AnimationMixer style: what the weights
 * leave over goes to the bind pose. */
function applyGaits(
  nodes: readonly TransformNode[],
  shared: CharacterShared,
  actions: readonly GaitAction[],
): void {
  const { data, animated } = shared;
  const rotationWeight = new Float32Array(nodes.length),
    positionWeight = new Float32Array(nodes.length);
  const sample = new Float32Array(4),
    rotation = new Quaternion(),
    sampled = new Quaternion();
  const rotations = nodes.map(() => new Quaternion()),
    positions = nodes.map(() => new Vector3());
  for (const action of actions) {
    if (action.weight <= 0) continue;
    for (const track of action.clip.tracks) {
      sampleTrack(track, action.time, sample);
      if (track.rotation) {
        const total = rotationWeight[track.bone] + action.weight;
        Quaternion.FromArrayToRef(sample, 0, sampled);
        if (rotationWeight[track.bone] === 0) rotations[track.bone].copyFrom(sampled);
        else
          Quaternion.SlerpToRef(
            rotations[track.bone],
            sampled,
            action.weight / total,
            rotations[track.bone],
          );
        rotationWeight[track.bone] = total;
      } else {
        positions[track.bone].addInPlaceFromFloats(
          sample[0] * action.weight,
          sample[1] * action.weight,
          sample[2] * action.weight,
        );
        positionWeight[track.bone] += action.weight;
      }
    }
  }
  nodes.forEach((node, boneIndex) => {
    const bone = data.bones[boneIndex];
    if (animated.rotation[boneIndex]) {
      const weight = rotationWeight[boneIndex];
      Quaternion.FromArrayToRef(bone.r as number[], 0, rotation);
      if (weight > 0 && weight < 1)
        Quaternion.SlerpToRef(rotation, rotations[boneIndex], weight, rotation);
      else if (weight >= 1) rotation.copyFrom(rotations[boneIndex]);
      node.rotationQuaternion!.copyFrom(rotation);
    }
    if (animated.position[boneIndex]) {
      const weight = positionWeight[boneIndex];
      node.position
        .fromArray(bone.t as number[])
        .scaleInPlace(Math.max(0, 1 - weight))
        .addInPlace(positions[boneIndex]);
    }
  });
}

export function createCharacter(scene: Scene, appearance: unknown = DEFAULT_APPEARANCE) {
  const id = DATA.has(appearanceId(appearance)) ? appearanceId(appearance) : DEFAULT_APPEARANCE;
  const sharedData = shared(scene, id);
  const { data, template, material, boneInverses, gaits, restPose, scale } = sharedData;
  const container = new TransformNode('personnage', scene),
    root = new TransformNode('personnage-echelle', scene);
  root.parent = container;
  root.scaling.setAll(scale);
  const { nodes, skeleton, mesh } = skinnedRig(
    'personnage',
    scene,
    data.bones,
    boneInverses,
    template,
    root,
  );
  mesh.material = material;
  castShadow(mesh, true, false);
  for (const [boneIndex, node] of nodes.entries()) node.name = boneName(data.bones[boneIndex].name);
  // Bind-pose bounds (hit tests): computed before any parent scale.
  container.computeWorldMatrix(true);
  skeleton.prepare(true);
  mesh.refreshBoundingInfo(true);
  const byName = Object.fromEntries(nodes.map((node) => [node.name, node]));
  const bone = (name: string): TransformNode => byName['mixamorig' + name];
  const actions = Object.fromEntries(
    Object.entries(gaits).map(([gait, clip]) => [
      gait,
      { clip, time: 0, timeScale: 1, weight: 0, fadeTarget: 0, fadeSeconds: 0 },
    ]),
  ) as Record<string, GaitAction>;
  actions.idle.weight = actions.idle.fadeTarget = 1;
  const fade = (action: GaitAction, target: number, seconds: number) => {
    action.fadeTarget = target;
    action.fadeSeconds = seconds;
  };
  function advance(deltaSeconds: number) {
    for (const action of Object.values(actions)) {
      action.time += deltaSeconds * action.timeScale;
      if (action.clip.duration > 0) action.time %= action.clip.duration;
      const step = action.fadeSeconds > 0 ? deltaSeconds / action.fadeSeconds : 1;
      action.weight +=
        Math.sign(action.fadeTarget - action.weight) *
        Math.min(Math.abs(action.fadeTarget - action.weight), step);
    }
    applyGaits(nodes, sharedData, Object.values(actions));
  }
  let current = 'idle';
  let airborne = false,
    landing = 0,
    airBlend = 0,
    hang = 0,
    fallBlend = 0;
  const character = {
    appearance: id,
    container,
    mesh,
    skeleton,
    bones: byName,
    gait: () => current,
    /** Removes this character; the appearance's geometry and material stay shared. */
    dispose(): void {
      disposeModel(container);
    },
    // state: { speed (m/s), seated, falling, parachute, vy }
    update(deltaSeconds: number | null | undefined, state: CharacterState = {}): void {
      const speed = state.speed || 0;
      const inAir = !!(state.falling || state.parachute);
      if (airborne && !inAir && !state.seated) landing = LANDING_DURATION;
      airborne = inAir;
      if (inAir || state.seated) landing = 0;
      const poseStep = 1 - Math.exp(-12 * Math.max(0, deltaSeconds || 0));
      const vy = state.vy ?? -99;
      const freeFall = inAir && !state.parachute && isFreeFall(vy);
      airBlend +=
        ((inAir ? 1 : 0) - airBlend) * (1 - Math.exp(-18 * Math.max(0, deltaSeconds || 0)));
      hang += ((state.parachute ? 1 : 0) - hang) * poseStep;
      fallBlend +=
        ((freeFall ? 1 : 0) - fallBlend) * (1 - Math.exp(-8 * Math.max(0, deltaSeconds || 0)));
      const landingWeight = Math.sin(Math.PI * Math.min(1, landing / LANDING_DURATION));
      landing = Math.max(0, landing - Math.max(0, deltaSeconds || 0));
      const next =
        freeFall && actions.fall
          ? 'fall'
          : state.seated || inAir || landing > 0
            ? 'idle'
            : speed >= GAIT.run
              ? 'run'
              : speed >= GAIT.walk
                ? 'walk'
                : 'idle';
      if (next !== current) {
        actions[next].time = 0;
        actions[next].weight = 0;
        fade(actions[next], 1, 0.18);
        fade(actions[current], 0, 0.18);
        current = next;
      }
      const authored = current === 'run' ? GAIT.runClip : GAIT.walkClip;
      actions[current].timeScale =
        current === 'idle' || current === 'fall'
          ? 1
          : Math.max(0.5, Math.min(1.5, speed / authored));
      advance(Math.max(0, Math.min(0.1, deltaSeconds || 0)));
      // Free fall: the body tips toward horizontal, face down (the pose itself is in airPose).
      const lean = !actions.fall && freeFall ? FREE_FALL_LEAN : 0;
      root.rotation.x +=
        (lean - root.rotation.x) * (1 - Math.exp(-10 * Math.max(0, deltaSeconds || 0)));
      if (lean === 0 && Math.abs(root.rotation.x) < 0.001) root.rotation.x = 0;
      root.position.z = -0.85 * Math.sin(root.rotation.x);
      const quaternion = worldOrientation(container);
      const local = (x: number, y: number, z: number) =>
        new Vector3(x, y, z).applyRotationQuaternionInPlace(quaternion);
      if (state.seated) {
        // Thighs forward, shins down, hands forward on the controls.
        for (const side of ['Left', 'Right']) {
          pointBone(bone(side + 'UpLeg'), bone(side + 'Leg'), local(0, -0.25, 1), 1);
          pointBone(bone(side + 'Leg'), bone(side + 'Foot'), local(0, -1, 0.15), 1);
          pointBone(
            bone(side + 'Arm'),
            bone(side + 'ForeArm'),
            local(side === 'Left' ? 0.15 : -0.15, -0.55, 1),
            0.9,
          );
          pointBone(bone(side + 'ForeArm'), bone(side + 'Hand'), local(0, -0.1, 1), 0.9);
        }
      } else if (restPose && airBlend < 0.01 && !inAir && landing <= 0 && actions.idle.weight > 0) {
        // Export without an idle clip: arms down along the body from the bind pose.
        const idleWeight = actions.idle.weight;
        for (const side of ['Left', 'Right']) {
          const sideSign = side === 'Left' ? 1 : -1;
          pointBone(
            bone(side + 'Arm'),
            bone(side + 'ForeArm'),
            local(sideSign * 0.18, -1, 0),
            idleWeight,
          );
          pointBone(
            bone(side + 'ForeArm'),
            bone(side + 'Hand'),
            local(sideSign * 0.08, -1, 0.12),
            idleWeight,
          );
        }
      } else if (airBlend > 0.001 && (state.parachute || !actions.fall || !freeFall)) {
        // Jump, free fall and canopy: procedural poses (src/mechanics/walking/walker-air-pose.rules.ts).
        for (const side of ['Left', 'Right']) {
          const pose = airPose(side === 'Left' ? 1 : -1, riseOf(vy), fallBlend, hang);
          pointBone(bone(side + 'Arm'), bone(side + 'ForeArm'), local(...pose.arm), airBlend);
          pointBone(bone(side + 'ForeArm'), bone(side + 'Hand'), local(...pose.fore), airBlend);
          pointBone(bone(side + 'UpLeg'), bone(side + 'Leg'), local(...pose.upLeg), airBlend);
          pointBone(bone(side + 'Leg'), bone(side + 'Foot'), local(...pose.leg), airBlend);
        }
      }
      if (landingWeight > 0 && !inAir && !state.seated) {
        // Short compression on touchdown, then release to locomotion.
        root.position.y = -0.2 * landingWeight;
        for (const side of ['Left', 'Right']) {
          pointBone(bone(side + 'UpLeg'), bone(side + 'Leg'), local(0, -1, 0.65), landingWeight);
          pointBone(bone(side + 'Leg'), bone(side + 'Foot'), local(0, -1, -0.65), landingWeight);
        }
      } else root.position.y = 0;
      root.position.y += 0.85 * (1 - Math.cos(root.rotation.x));
    },
  };
  return character;
}
