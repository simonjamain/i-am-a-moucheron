// Shared machinery for rigged Meshy creatures without clips (midge, ant,
// spider): decode the imported data, build a SkinnedMesh rig posed by a
// procedural cycle, and skin that cycle into frames for a vertex animation
// texture (src/mechanics/swarm/creature-batch.view.ts). Poses are rotation/offset deltas expressed
// in model space around each bone's own pivot, so species code never depends
// on the SmartRig bones' local axes.

import type * as THREE from 'three/webgpu';
import type { Three } from '../../common/types.ts';
import { decodeArray, decodeBytes } from './encoded-arrays.ts';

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
  rotation?: THREE.Quaternion;
  offset?: readonly number[];
}
export type CreaturePose = Record<string, BoneDelta | undefined>;
export interface LegSolve {
  hipDelta: THREE.Quaternion;
  kneeDelta: THREE.Quaternion;
  landed: THREE.Vector3;
  clamped: boolean;
}
type LegArgs = [
  hip: THREE.Vector3,
  knee: THREE.Vector3,
  foot: THREE.Vector3,
  target: THREE.Vector3,
  bindHip?: THREE.Vector3,
];
export interface CreatureHelpers {
  bind(name: string): THREE.Vector3;
  lowest(name: string): THREE.Vector3 | null;
  euler(x: number, y: number, z: number, order?: THREE.EulerOrder): THREE.Quaternion;
  solveLeg(...args: LegArgs): LegSolve;
}
export interface CreatureConfig {
  name: string;
  presentation(THREE: Three): THREE.Matrix4;
  pose(THREE: Three, phase: number, helpers: CreatureHelpers): CreaturePose;
  rest: number;
  frames: number;
}
interface CreatureShared {
  geometry: THREE.BufferGeometry;
  texture: THREE.Texture;
  boneInverses: THREE.Matrix4[];
  bindWorld: THREE.Quaternion[];
  bindPosition: THREE.Vector3[];
}
/** One rigged instance (SkinnedMesh) posed by the procedural cycle. */
export interface CreatureRig {
  container: THREE.Group;
  rig: THREE.Group;
  mesh: THREE.SkinnedMesh<THREE.BufferGeometry, THREE.Material>;
  skeleton: THREE.Skeleton;
  bones: Record<string, THREE.Bone>;
  phase: number;
  pose(phase: number): CreatureRig;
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
// bind-pose model-space Vector3 (hip may carry a body offset); lengths come
// from the bind pose. Targets beyond reach are clamped along the hip line.
export function solveLeg(
  THREE: Three,
  hip: THREE.Vector3,
  knee: THREE.Vector3,
  foot: THREE.Vector3,
  target: THREE.Vector3,
  bindHip: THREE.Vector3 = hip,
): LegSolve {
  const thigh = new THREE.Vector3().subVectors(knee, bindHip),
    shin = new THREE.Vector3().subVectors(foot, knee);
  const thighLength = thigh.length(),
    shinLength = shin.length();
  const axis = new THREE.Vector3().crossVectors(thigh, shin).normalize();
  const reach = new THREE.Vector3().subVectors(target, hip);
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
  const bind = Math.acos(Math.max(-1, Math.min(1, thigh.dot(shin) / (thighLength * shinLength))));
  const kneeDelta = new THREE.Quaternion().setFromAxisAngle(axis, bend - bind);
  const straight = thigh.clone().add(shin.clone().applyQuaternion(kneeDelta));
  const hipDelta = new THREE.Quaternion().setFromUnitVectors(
    straight.clone().normalize(),
    reach.clone().normalize(),
  );
  const landed = hip.clone().add(straight.applyQuaternion(hipDelta));
  return { hipDelta, kneeDelta, landed, clamped: Math.abs(span - reach.length()) > 1e-6 };
}

/** Model metres (feet at y = 0, head +Z) to game units: centred on `centre`, scaled, head to -Z. */
export function centredPresentation(
  THREE: Three,
  centre: readonly number[],
  scale: number,
): THREE.Matrix4 {
  const [x, y, z] = centre;
  return new THREE.Matrix4()
    .makeRotationY(Math.PI)
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale))
    .multiply(new THREE.Matrix4().makeTranslation(-x, -y, -z));
}
/** Bind-pose direction (model space) from `hinge` to the farthest vertex skinned first to `bone`. */
export function boneReach(
  THREE: Three,
  geometry: THREE.BufferGeometry,
  bone: number,
  hinge: THREE.Vector3,
): THREE.Vector3 {
  const positions = geometry.attributes.position.array,
    skinIndices = geometry.attributes.skinIndex.array;
  const tip = hinge.clone(),
    vertex = new THREE.Vector3();
  let farthest = 0;
  for (let vertexIndex = 0; vertexIndex < positions.length / 3; vertexIndex++) {
    if (skinIndices[vertexIndex * 4] !== bone) continue;
    const distanceSquared = vertex.fromArray(positions, vertexIndex * 3).distanceToSquared(hinge);
    if (distanceSquared > farthest) {
      farthest = distanceSquared;
      tip.copy(vertex);
    }
  }
  return tip.sub(hinge).normalize();
}

// `data` is the imported data module; `config`:
//   name: scene object names; presentation(THREE): Matrix4 model metres -> game units;
//   pose(THREE, phase, helpers): model-space deltas {bone: {rotation?, offset?}} at cycle
//   phase in [0, 1); rest: phase of the bind-like resting pose; frames: VAT
//   frames per cycle.
export function defineCreature<Data extends CreatureData>(data: Data, config: CreatureConfig) {
  const index = Object.fromEntries(data.bones.map((bone, boneIndex) => [bone.name, boneIndex]));
  const cache = new WeakMap<Three, CreatureShared>();
  function shared(THREE: Three): CreatureShared {
    let cached = cache.get(THREE);
    if (cached) return cached;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(decodeArray(data.positions, Float32Array), 3),
    );
    geometry.setAttribute('uv', new THREE.BufferAttribute(decodeArray(data.uvs, Float32Array), 2));
    geometry.setAttribute(
      'skinIndex',
      new THREE.Uint16BufferAttribute(Array.from(decodeBytes(data.joints)), 4),
    );
    geometry.setAttribute(
      'skinWeight',
      new THREE.Float32BufferAttribute(
        Array.from(decodeBytes(data.weights), (weight) => weight / 255),
        4,
      ),
    );
    geometry.setIndex(new THREE.BufferAttribute(decodeArray(data.indices, Uint16Array), 1));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const texture =
      typeof document === 'undefined'
        ? new THREE.Texture()
        : new THREE.TextureLoader().load(data.texture);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false;
    const inverses = decodeArray(data.inverseBindMatrices, Float32Array);
    const boneInverses = data.bones.map((bone, boneIndex) =>
      new THREE.Matrix4().fromArray(inverses, boneIndex * 16),
    );
    const bindMatrices = boneInverses.map((boneInverse) => boneInverse.clone().invert());
    // Bind-pose world rotations and positions (model space).
    const bindWorld = bindMatrices.map((bindMatrix) =>
      new THREE.Quaternion().setFromRotationMatrix(bindMatrix),
    );
    const bindPosition = bindMatrices.map((bindMatrix) =>
      new THREE.Vector3().setFromMatrixPosition(bindMatrix),
    );
    cached = { geometry, texture, boneInverses, bindWorld, bindPosition };
    cache.set(THREE, cached);
    return cached;
  }
  // Bind-pose vertex of `bone` (dominant weight) with the lowest y: the point
  // that touches the ground for a foot bone.
  const lowest = new Map<string, THREE.Vector3 | null>();
  function lowestVertex(THREE: Three, name: string): THREE.Vector3 | null {
    if (!lowest.has(name)) {
      const { geometry } = shared(THREE);
      const positions = geometry.attributes.position.array,
        joints = geometry.attributes.skinIndex.array;
      let best: THREE.Vector3 | null = null;
      for (let vertex = 0; vertex < positions.length / 3; vertex++)
        if (joints[vertex * 4] === index[name] && (!best || positions[vertex * 3 + 1] < best.y))
          best = new THREE.Vector3().fromArray(positions, vertex * 3);
      lowest.set(name, best);
    }
    return lowest.get(name)?.clone() ?? null;
  }
  const helpers = (THREE: Three): CreatureHelpers => ({
    bind: (name) => shared(THREE).bindPosition[index[name]].clone(),
    lowest: (name) => lowestVertex(THREE, name),
    euler: (x, y, z, order = 'XYZ') =>
      new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, order)),
    solveLeg: (...args) => solveLeg(THREE, ...args),
  });
  const pose = (THREE: Three, phase: number): CreaturePose =>
    config.pose(THREE, ((phase % 1) + 1) % 1, helpers(THREE));

  // One rigged instance (SkinnedMesh): corpses, previews, non-WebGL fallback.
  function createRig(THREE: Three, material?: THREE.Material | null): CreatureRig {
    const { geometry, texture, boneInverses, bindWorld } = shared(THREE);
    const bones = data.bones.map((source) => {
      const bone = new THREE.Bone();
      bone.name = source.name;
      bone.position.fromArray(source.t);
      bone.quaternion.fromArray(source.r);
      return bone;
    });
    const rest = bones.map((bone) => ({
      position: bone.position.clone(),
      rotation: bone.quaternion.clone(),
    }));
    const rig = new THREE.Group();
    rig.name = config.name + '-squelette';
    data.bones.forEach((bone, boneIndex) =>
      (bone.parent >= 0 ? bones[bone.parent] : rig).add(bones[boneIndex]),
    );
    const mesh = new THREE.SkinnedMesh(
      geometry,
      material ||
        new THREE.MeshStandardMaterial({ map: texture, roughness: 0.75, side: THREE.DoubleSide }),
    );
    mesh.name = config.name + '-meshy';
    mesh.frustumCulled = false;
    mesh.userData.meshyShared = true;
    rig.add(mesh);
    const skeleton = new THREE.Skeleton(bones, boneInverses);
    rig.updateMatrixWorld(true);
    mesh.bind(skeleton, new THREE.Matrix4());
    const container = new THREE.Group();
    container.name = config.name;
    config.presentation(THREE).decompose(rig.position, rig.quaternion, rig.scale);
    container.add(rig);
    const inverseParent = new THREE.Quaternion();
    const offset = new THREE.Vector3();
    const instance: CreatureRig = {
      container,
      rig,
      mesh,
      skeleton,
      bones: Object.fromEntries(bones.map((bone) => [bone.name, bone])),
      phase: config.rest,
      pose(phase) {
        instance.phase = ((phase % 1) + 1) % 1;
        const deltas = pose(THREE, instance.phase);
        bones.forEach((bone, boneIndex) => {
          bone.position.copy(rest[boneIndex].position);
          bone.quaternion.copy(rest[boneIndex].rotation);
          const delta = deltas[bone.name];
          if (!delta) return;
          // local = inverse(parent bind world) * delta(model space) * bind world.
          const parent = data.bones[boneIndex].parent;
          if (parent >= 0) inverseParent.copy(bindWorld[parent]).invert();
          else inverseParent.identity();
          if (delta.rotation)
            bone.quaternion
              .copy(inverseParent)
              .multiply(delta.rotation)
              .multiply(bindWorld[boneIndex]);
          if (delta.offset)
            bone.position.add(offset.fromArray(delta.offset).applyQuaternion(inverseParent));
        });
        rig.updateMatrixWorld(true);
        skeleton.update();
        return instance;
      },
    };
    // Bounds (hit tests, Box3) of the resting pose, before any parent scale.
    instance.pose(config.rest);
    container.updateMatrixWorld(true);
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    return instance;
  }

  // Skin the cycle into frames (positions and normals in presentation space).
  function* bakeSteps(
    THREE: Three,
    frames: number = config.frames,
  ): Generator<undefined, CreatureBakeResult, unknown> {
    const { geometry, boneInverses } = shared(THREE);
    const instance = createRig(THREE, new THREE.MeshBasicMaterial());
    const bones = instance.skeleton.bones;
    const base = geometry.attributes.position.array,
      normal = geometry.attributes.normal.array,
      joints = geometry.attributes.skinIndex.array,
      weights = geometry.attributes.skinWeight.array;
    const count = base.length / 3;
    const positions = new Float32Array(frames * count * 3),
      normals = new Float32Array(frames * count * 3);
    const presentation = config.presentation(THREE);
    const skin = bones.map(() => new THREE.Matrix4());
    const rigInverse = new THREE.Matrix4();
    const boneMatrix = new THREE.Matrix4(),
      normalMatrix = new THREE.Matrix3();
    const vertex = new THREE.Vector3(),
      vertexNormal = new THREE.Vector3(),
      skinned = new THREE.Vector3(),
      skinnedNormal = new THREE.Vector3();
    for (let frame = 0; frame < frames; frame++) {
      instance.pose(frame / frames);
      rigInverse.copy(instance.rig.matrixWorld).invert();
      // Bone matrices relative to the rig root (model metres), then presentation.
      bones.forEach((bone, boneIndex) =>
        skin[boneIndex]
          .multiplyMatrices(rigInverse, bone.matrixWorld)
          .multiply(boneInverses[boneIndex])
          .premultiply(presentation),
      );
      for (let vertexIndex = 0; vertexIndex < count; vertexIndex++) {
        skinned.set(0, 0, 0);
        skinnedNormal.set(0, 0, 0);
        for (let influence = 0; influence < 4; influence++) {
          const weight = weights[vertexIndex * 4 + influence];
          if (!weight) continue;
          boneMatrix.copy(skin[joints[vertexIndex * 4 + influence]]);
          skinned.addScaledVector(
            vertex.fromArray(base, vertexIndex * 3).applyMatrix4(boneMatrix),
            weight,
          );
          skinnedNormal.addScaledVector(
            vertexNormal
              .fromArray(normal, vertexIndex * 3)
              .applyMatrix3(normalMatrix.setFromMatrix4(boneMatrix)),
            weight,
          );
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
    instance.skeleton.dispose();
    instance.mesh.material.dispose();
    return { frames, count, positions, normals };
  }
  function bake(THREE: Three, frames: number = config.frames): CreatureBakeResult {
    const steps = bakeSteps(THREE, frames);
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
    presentation: (THREE: Three) => config.presentation(THREE),
    pose,
    geometry: (THREE: Three) => shared(THREE).geometry,
    texture: (THREE: Three) => shared(THREE).texture,
    createRig,
    bake,
    bakeSteps,
  };
}
