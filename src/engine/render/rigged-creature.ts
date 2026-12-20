// Shared machinery for rigged Meshy creatures without clips (midge, ant,
// spider): decode the imported data, build a skinned rig posed by a
// procedural cycle, and skin that cycle into frames for a vertex animation
// texture (src/mechanics/swarm/creature-batch.view.ts). Poses are rotation/offset deltas expressed
// in model space around each bone's own pivot, so species code never depends
// on the SmartRig bones' local axes.
//
// A rig is a tree of nodes (one per bone) that Babylon's skeleton follows: the code poses the
// nodes like any other, the GPU skins the mesh.
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Skeleton } from '@babylonjs/core/Bones/skeleton.js';
import { Bone } from '@babylonjs/core/Bones/bone.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Material } from '@babylonjs/core/Materials/material.js';
import type { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { decodeArray, decodeBytes } from './encoded-arrays.ts';
import { meshFromArrays, vertexNormals } from './geometry.ts';
import { litMaterial } from './materials.ts';
import { meshyTexture } from './meshy-texture.ts';
import { nodeData } from './scene-nodes.ts';
import { eulerQuaternion, type EulerOrder } from '../orientation.ts';

/** A skeleton bone of an imported rig: parent index (-1 for roots), rest t and r. */
export interface RiggedBoneData {
  name: string;
  parent: number;
  t: readonly number[];
  r: readonly number[];
}
/** Base64 buffers of an imported skinned mesh (scripts/import-creature.py). */
export interface RiggedMeshData {
  positions: string;
  uvs: string;
  joints: string;
  weights: string;
  indices: string;
  texture: string;
  inverseBindMatrices: string;
  bones: readonly RiggedBoneData[];
}
export interface CreatureData extends RiggedMeshData {
  source?: unknown;
}
/** Model-space delta of one bone around its own pivot. */
export interface BoneDelta {
  rotation?: Quaternion;
  offset?: readonly number[];
}
export type CreaturePose = Record<string, BoneDelta | undefined>;
export interface LegSolve {
  hipDelta: Quaternion;
  kneeDelta: Quaternion;
  landed: Vector3;
  clamped: boolean;
}
type LegArgs = [hip: Vector3, knee: Vector3, foot: Vector3, target: Vector3, bindHip?: Vector3];
export interface CreatureHelpers {
  bind(name: string): Vector3;
  lowest(name: string): Vector3 | null;
  euler(x: number, y: number, z: number, order?: EulerOrder): Quaternion;
  solveLeg(...args: LegArgs): LegSolve;
}
export interface CreatureConfig {
  name: string;
  /** Model metres to game units (see centredPresentation). */
  presentation(): Matrix;
  pose(phase: number, helpers: CreatureHelpers): CreaturePose;
  rest: number;
  frames: number;
}
/** The imported mesh's arrays, in model metres and bind pose. */
export interface CreatureArrays {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  /** Four bone indices per vertex. */
  joints: Uint8Array;
  /** Four weights (0 to 1) per vertex. */
  weights: Float32Array;
  indices: Uint16Array;
}
interface CreatureBind {
  arrays: CreatureArrays;
  boneInverses: Matrix[];
  bindWorld: Quaternion[];
  bindPosition: Vector3[];
}
/** One rigged instance posed by the procedural cycle. */
export interface CreatureRig {
  container: TransformNode;
  rig: TransformNode;
  mesh: Mesh;
  skeleton: Skeleton;
  bones: Record<string, TransformNode>;
  phase: number;
  pose(phase: number): CreatureRig;
  /**
   * The pose stays as it is (a corpse, a soul far down the queue): the skeleton stops reading
   * its nodes and computing its matrices at every frame, until the next `pose`.
   */
  still(): CreatureRig;
}
/** A copy that never moves (`createStill`): no bones to pose. */
export interface StillCreature {
  container: TransformNode;
  rig: TransformNode;
  mesh: Mesh;
}
export interface CreatureBakeResult {
  frames: number;
  count: number;
  positions: Float32Array;
  normals: Float32Array;
}

export const TAU = Math.PI * 2;

// Rotation (model space) and the new foot position of a two-bone leg so that
// `foot` lands on `target`: the knee bends about the leg plane's normal, then
// the hip turns the straightened chain towards the target. Positions are
// bind-pose model-space vectors (hip may carry a body offset); lengths come
// from the bind pose. Targets beyond reach are clamped along the hip line.
export function solveLeg(
  hip: Vector3,
  knee: Vector3,
  foot: Vector3,
  target: Vector3,
  bindHip: Vector3 = hip,
): LegSolve {
  const thigh = knee.subtract(bindHip),
    shin = foot.subtract(knee);
  const thighLength = thigh.length(),
    shinLength = shin.length();
  const axis = Vector3.Cross(thigh, shin).normalize();
  const reach = target.subtract(hip);
  const span = Math.min(
    thighLength + shinLength - 1e-3,
    Math.max(Math.abs(thighLength - shinLength) + 1e-3, reach.length()),
  );
  const bend = Math.acos(
    Math.max(
      -1,
      Math.min(
        1,
        (span * span - thighLength * thighLength - shinLength * shinLength) /
          (2 * thighLength * shinLength),
      ),
    ),
  );
  const bind = Math.acos(
    Math.max(-1, Math.min(1, Vector3.Dot(thigh, shin) / (thighLength * shinLength))),
  );
  const kneeDelta = Quaternion.RotationAxis(axis, bend - bind);
  const straight = thigh.add(shin.applyRotationQuaternion(kneeDelta));
  const hipDelta = new Quaternion();
  Quaternion.FromUnitVectorsToRef(straight.normalizeToNew(), reach.normalizeToNew(), hipDelta);
  const landed = hip.add(straight.applyRotationQuaternion(hipDelta));
  return { hipDelta, kneeDelta, landed, clamped: Math.abs(span - reach.length()) > 1e-6 };
}

/** Model metres (feet at y = 0, head +Z) to game units: centred on `centre`, scaled, head to -Z. */
export function centredPresentation(centre: readonly number[], scale: number): Matrix {
  const [x, y, z] = centre;
  return Matrix.Translation(-x, -y, -z)
    .multiply(Matrix.Scaling(scale, scale, scale))
    .multiply(Matrix.RotationY(Math.PI));
}
/** Bind-pose direction (model space) from `hinge` to the farthest vertex skinned first to `bone`. */
export function boneReach(arrays: CreatureArrays, bone: number, hinge: Vector3): Vector3 {
  const { positions, joints } = arrays;
  const tip = hinge.clone(),
    vertex = new Vector3();
  let farthest = 0;
  for (let vertexIndex = 0; vertexIndex < positions.length / 3; vertexIndex++) {
    if (joints[vertexIndex * 4] !== bone) continue;
    Vector3.FromArrayToRef(positions, vertexIndex * 3, vertex);
    const distanceSquared = Vector3.DistanceSquared(vertex, hinge);
    if (distanceSquared > farthest) {
      farthest = distanceSquared;
      tip.copyFrom(vertex);
    }
  }
  return tip.subtractInPlace(hinge).normalize();
}

/** The imported mesh's arrays and inverse bind matrices. */
export function decodeRiggedMesh(data: RiggedMeshData): {
  arrays: CreatureArrays;
  boneInverses: Matrix[];
} {
  const positions = decodeArray(data.positions, Float32Array).slice(),
    indices = decodeArray(data.indices, Uint16Array).slice();
  const arrays: CreatureArrays = {
    positions,
    normals: vertexNormals(positions, indices),
    uvs: decodeArray(data.uvs, Float32Array).slice(),
    joints: decodeBytes(data.joints),
    weights: Float32Array.from(decodeBytes(data.weights), (weight) => weight / 255),
    indices,
  };
  const inverses = decodeArray(data.inverseBindMatrices, Float32Array);
  const boneInverses = data.bones.map((_bone, boneIndex) =>
    Matrix.FromArray(inverses, boneIndex * 16),
  );
  return { arrays, boneInverses };
}

/** A hidden skinned mesh of `scene` whose geometry every rig made by skinnedRig shares. */
export function skinnedTemplate(name: string, scene: Scene, arrays: CreatureArrays): Mesh {
  const mesh = meshFromArrays(name, scene, {
    positions: arrays.positions,
    normals: arrays.normals,
    uvs: arrays.uvs,
    indices: arrays.indices,
  });
  mesh.setVerticesData('matricesIndices', Float32Array.from(arrays.joints), false, 4);
  mesh.setVerticesData('matricesWeights', arrays.weights, false, 4);
  mesh.setEnabled(false);
  return mesh;
}

/** One posable copy of a skinned template: a node per bone (rest pose) under `root`. */
export interface SkinnedRig {
  nodes: TransformNode[];
  skeleton: Skeleton;
  mesh: Mesh;
}
export function skinnedRig(
  name: string,
  scene: Scene,
  sourceBones: readonly RiggedBoneData[],
  boneInverses: readonly Matrix[],
  template: Mesh,
  root: TransformNode,
): SkinnedRig {
  const nodes = sourceBones.map((source) => {
    const node = new TransformNode(source.name, scene);
    node.position.fromArray(source.t as number[]);
    node.rotationQuaternion = Quaternion.FromArray(source.r as number[]);
    return node;
  });
  sourceBones.forEach((bone, boneIndex) => {
    nodes[boneIndex].parent = bone.parent >= 0 ? nodes[bone.parent] : root;
  });
  const skeleton = new Skeleton(name, name, scene);
  // Babylon's bones hold their bind pose as local matrices (from the inverse bind matrices).
  const bindAbsolute = boneInverses.map((boneInverse) => boneInverse.clone().invert());
  const bones: Bone[] = [];
  sourceBones.forEach((source, boneIndex) => {
    const local =
      source.parent >= 0
        ? bindAbsolute[boneIndex].multiply(bindAbsolute[source.parent].clone().invert())
        : bindAbsolute[boneIndex].clone();
    const bone = new Bone(
      source.name,
      skeleton,
      source.parent >= 0 ? bones[source.parent] : null,
      local,
      local,
      local,
    );
    bone.linkTransformNode(nodes[boneIndex]);
    bones.push(bone);
  });
  const mesh = template.clone(name + '-meshy', root, true, false);
  mesh.skeleton = skeleton;
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.setEnabled(true);
  return { nodes, skeleton, mesh };
}

// `data` is the imported data module; `config`:
//   name: scene node names; presentation(): Matrix model metres -> game units;
//   pose(phase, helpers): model-space deltas {bone: {rotation?, offset?}} at cycle
//   phase in [0, 1); rest: phase of the bind-like resting pose; frames: VAT
//   frames per cycle.
export function defineCreature<Data extends CreatureData>(data: Data, config: CreatureConfig) {
  const index = Object.fromEntries(data.bones.map((bone, boneIndex) => [bone.name, boneIndex]));
  let bound: CreatureBind | null = null;
  function bindData(): CreatureBind {
    if (bound) return bound;
    const { arrays, boneInverses } = decodeRiggedMesh(data);
    // Bind-pose world rotations and positions (model space).
    const bindWorld: Quaternion[] = [],
      bindPosition: Vector3[] = [];
    for (const boneInverse of boneInverses) {
      const rotation = new Quaternion(),
        position = new Vector3();
      boneInverse.clone().invert().decompose(undefined, rotation, position);
      bindWorld.push(rotation);
      bindPosition.push(position);
    }
    bound = { arrays, boneInverses, bindWorld, bindPosition };
    return bound;
  }
  // Bind-pose vertex of `bone` (dominant weight) with the lowest y: the point
  // that touches the ground for a foot bone.
  const lowest = new Map<string, Vector3 | null>();
  function lowestVertex(name: string): Vector3 | null {
    if (!lowest.has(name)) {
      const { positions, joints } = bindData().arrays;
      let best: Vector3 | null = null;
      for (let vertex = 0; vertex < positions.length / 3; vertex++)
        if (joints[vertex * 4] === index[name] && (!best || positions[vertex * 3 + 1] < best.y))
          best = Vector3.FromArray(positions, vertex * 3);
      lowest.set(name, best);
    }
    return lowest.get(name)?.clone() ?? null;
  }
  const helpers: CreatureHelpers = {
    bind: (name) => bindData().bindPosition[index[name]].clone(),
    lowest: (name) => lowestVertex(name),
    euler: (x, y, z, order = 'XYZ') => eulerQuaternion(x, y, z, order),
    solveLeg: (...args) => solveLeg(...args),
  };
  const pose = (phase: number): CreaturePose => config.pose(((phase % 1) + 1) % 1, helpers);

  // The mesh every rig of a scene copies (shared geometry), and its default material.
  const templates = new WeakMap<Scene, { mesh: Mesh; texture: Texture; material: Material }>();
  /** The mesh's bounds in the resting pose, in its own frame: the same for every rig. */
  let restBounds: { minimum: Vector3; maximum: Vector3 } | null = null;
  function template(scene: Scene) {
    let found = templates.get(scene);
    if (found) return found;
    const mesh = skinnedTemplate(config.name + '-meshy', scene, bindData().arrays);
    const texture = meshyTexture(scene, data.texture);
    const material = litMaterial(scene, config.name, {
      map: texture,
      roughness: 0.75,
      doubleSided: true,
    });
    found = { mesh, texture, material };
    templates.set(scene, found);
    return found;
  }

  /** `rig` under a new container, turned and sized from model metres to game units. */
  function present(rig: TransformNode, scene: Scene): TransformNode {
    const container = new TransformNode(config.name, scene);
    const scale = new Vector3(),
      turn = new Quaternion(),
      at = new Vector3();
    config.presentation().decompose(scale, turn, at);
    rig.position.copyFrom(at);
    rig.rotationQuaternion = turn;
    rig.scaling.copyFrom(scale);
    rig.parent = container;
    return container;
  }

  // The skeleton of each scene's copies that never move, in the resting pose.
  const restSkeletons = new WeakMap<Scene, Skeleton>();
  /**
   * A copy in the resting pose that never moves (a soul far down the purgatory's queue): the
   * mesh alone, on one skeleton shared by all such copies of the scene. A rig costs about a
   * millisecond and several hundred kilobytes (a node and a bone per joint); this costs neither.
   */
  function createStill(scene: Scene, material?: Material | null): StillCreature {
    let skeleton = restSkeletons.get(scene);
    if (!skeleton) {
      const source = createRig(scene).still();
      source.container.setEnabled(false);
      skeleton = source.skeleton;
      restSkeletons.set(scene, skeleton);
    }
    const shared = template(scene);
    const rig = new TransformNode(config.name + '-squelette', scene);
    const mesh = shared.mesh.clone(config.name + '-meshy', rig, true, false);
    mesh.skeleton = skeleton;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.setEnabled(true);
    mesh.material = material || shared.material;
    mesh.buildBoundingInfo(restBounds!.minimum, restBounds!.maximum);
    nodeData(mesh).sharedSkeleton = true;
    return { container: present(rig, scene), rig, mesh };
  }

  // One rigged instance: corpses, previews, Saint Pierre's sky.
  function createRig(scene: Scene, material?: Material | null): CreatureRig {
    const { boneInverses, bindWorld } = bindData();
    const shared = template(scene);
    const rig = new TransformNode(config.name + '-squelette', scene);
    const { nodes, skeleton, mesh } = skinnedRig(
      config.name,
      scene,
      data.bones,
      boneInverses,
      shared.mesh,
      rig,
    );
    const rest = nodes.map((node) => ({
      position: node.position.clone(),
      rotation: node.rotationQuaternion!.clone(),
    }));
    mesh.material = material || shared.material;
    const container = present(rig, scene);
    const inverseParent = new Quaternion();
    const offset = new Vector3();
    // A skeleton whose bones follow nodes is computed anew at every frame: a still rig unlinks them.
    let following = true;
    const follow = (on: boolean): void => {
      if (following === on) return;
      following = on;
      skeleton.bones.forEach((bone, boneIndex) =>
        bone.linkTransformNode(on ? nodes[boneIndex] : null),
      );
    };
    const instance: CreatureRig = {
      container,
      rig,
      mesh,
      skeleton,
      bones: Object.fromEntries(nodes.map((node) => [node.name, node])),
      phase: config.rest,
      still() {
        if (!following) return instance;
        skeleton.prepare(true);
        follow(false);
        return instance;
      },
      pose(phase) {
        follow(true);
        instance.phase = ((phase % 1) + 1) % 1;
        const deltas = pose(instance.phase);
        nodes.forEach((node, boneIndex) => {
          node.position.copyFrom(rest[boneIndex].position);
          node.rotationQuaternion!.copyFrom(rest[boneIndex].rotation);
          const delta = deltas[node.name];
          if (!delta) return;
          // local = inverse(parent bind world) * delta(model space) * bind world.
          const parent = data.bones[boneIndex].parent;
          if (parent >= 0) bindWorld[parent].conjugateToRef(inverseParent);
          else inverseParent.set(0, 0, 0, 1);
          if (delta.rotation)
            inverseParent
              .multiply(delta.rotation)
              .multiplyToRef(bindWorld[boneIndex], node.rotationQuaternion!);
          if (delta.offset)
            node.position.addInPlace(
              Vector3.FromArray(delta.offset).applyRotationQuaternionToRef(inverseParent, offset),
            );
        });
        return instance;
      },
    };
    // Bounds (hit tests) of the resting pose, before any parent scale.
    instance.pose(config.rest);
    container.computeWorldMatrix(true);
    skeleton.prepare(true);
    // Skinning the mesh on the CPU for its bounds costs a millisecond and half a megabyte a
    // rig (Babylon keeps the skinned positions): the species' first rig does it for all.
    if (restBounds) mesh.buildBoundingInfo(restBounds.minimum, restBounds.maximum);
    else {
      mesh.refreshBoundingInfo(true);
      const { minimum, maximum } = mesh.getBoundingInfo();
      restBounds = { minimum: minimum.clone(), maximum: maximum.clone() };
    }
    return instance;
  }

  // Skin the cycle into frames (positions and normals in presentation space).
  function* bakeSteps(
    scene: Scene,
    frames: number = config.frames,
  ): Generator<undefined, CreatureBakeResult, unknown> {
    const { arrays, boneInverses } = bindData();
    const instance = createRig(scene);
    instance.mesh.setEnabled(false);
    const nodes = data.bones.map((bone) => instance.bones[bone.name]);
    const base = arrays.positions,
      normal = arrays.normals,
      joints = arrays.joints,
      weights = arrays.weights;
    const count = base.length / 3;
    const positions = new Float32Array(frames * count * 3),
      normals = new Float32Array(frames * count * 3);
    const presentation = config.presentation();
    const skin = nodes.map(() => new Matrix());
    const rigInverse = new Matrix();
    const vertex = new Vector3(),
      vertexNormal = new Vector3(),
      skinned = new Vector3(),
      skinnedNormal = new Vector3(),
      part = new Vector3();
    for (let frame = 0; frame < frames; frame++) {
      instance.pose(frame / frames);
      instance.container.computeWorldMatrix(true);
      instance.rig.computeWorldMatrix(true).invertToRef(rigInverse);
      // Bone matrices relative to the rig root (model metres), then presentation.
      nodes.forEach((node, boneIndex) => {
        boneInverses[boneIndex]
          .multiply(node.computeWorldMatrix(true).multiply(rigInverse))
          .multiplyToRef(presentation, skin[boneIndex]);
      });
      for (let vertexIndex = 0; vertexIndex < count; vertexIndex++) {
        skinned.setAll(0);
        skinnedNormal.setAll(0);
        Vector3.FromArrayToRef(base, vertexIndex * 3, vertex);
        Vector3.FromArrayToRef(normal, vertexIndex * 3, vertexNormal);
        for (let influence = 0; influence < 4; influence++) {
          const weight = weights[vertexIndex * 4 + influence];
          if (!weight) continue;
          const boneMatrix = skin[joints[vertexIndex * 4 + influence]];
          Vector3.TransformCoordinatesToRef(vertex, boneMatrix, part);
          skinned.addInPlace(part.scaleInPlace(weight));
          Vector3.TransformNormalToRef(vertexNormal, boneMatrix, part);
          skinnedNormal.addInPlace(part.scaleInPlace(weight));
        }
        skinnedNormal.normalize();
        const offset = (frame * count + vertexIndex) * 3;
        positions[offset] = skinned.x;
        positions[offset + 1] = skinned.y;
        positions[offset + 2] = skinned.z;
        normals[offset] = skinnedNormal.x;
        normals[offset + 1] = skinnedNormal.y;
        normals[offset + 2] = skinnedNormal.z;
        // Bound startup work even for a detailed mesh; synchronous callers
        // drain these same steps without changing any animation samples.
        if ((vertexIndex + 1) % 256 === 0) yield;
      }
      yield;
    }
    instance.container.dispose();
    instance.skeleton.dispose();
    return { frames, count, positions, normals };
  }
  function bake(scene: Scene, frames: number = config.frames): CreatureBakeResult {
    const steps = bakeSteps(scene, frames);
    let result: IteratorResult<undefined, CreatureBakeResult>;
    do {
      result = steps.next();
    } while (!result.done);
    return result.value;
  }

  return {
    name: config.name,
    data,
    source: data.source,
    frames: config.frames,
    rest: config.rest,
    boneIndex: (name: string) => index[name],
    helpers,
    presentation: () => config.presentation(),
    pose,
    /** The mesh's arrays (model metres, bind pose). */
    arrays: () => bindData().arrays,
    texture: (scene: Scene) => template(scene).texture,
    createRig,
    createStill,
    bake,
    bakeSteps,
  };
}
