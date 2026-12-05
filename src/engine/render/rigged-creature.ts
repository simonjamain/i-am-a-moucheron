// Shared machinery for rigged Meshy creatures without clips (midge, ant,
// spider): decode the imported data, build a SkinnedMesh rig posed by a
// procedural cycle, and skin that cycle into frames for a vertex animation
// texture (src/creature-batch.js). Poses are rotation/offset deltas expressed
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
  pose(THREE: Three, t: number, helpers: CreatureHelpers): CreaturePose;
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
  pose(t: number): CreatureRig;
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
  const a = new THREE.Vector3().subVectors(knee, bindHip),
    b = new THREE.Vector3().subVectors(foot, knee);
  const la = a.length(),
    lb = b.length();
  const axis = new THREE.Vector3().crossVectors(a, b).normalize();
  const reach = new THREE.Vector3().subVectors(target, hip);
  const d = Math.min(la + lb - 1e-3, Math.max(Math.abs(la - lb) + 1e-3, reach.length()));
  const bend = Math.acos(Math.max(-1, Math.min(1, (d * d - la * la - lb * lb) / (2 * la * lb))));
  const bind = Math.acos(Math.max(-1, Math.min(1, a.dot(b) / (la * lb))));
  const kneeDelta = new THREE.Quaternion().setFromAxisAngle(axis, bend - bind);
  const straight = a.clone().add(b.clone().applyQuaternion(kneeDelta));
  const hipDelta = new THREE.Quaternion().setFromUnitVectors(
    straight.clone().normalize(),
    reach.clone().normalize(),
  );
  const landed = hip.clone().add(straight.applyQuaternion(hipDelta));
  return { hipDelta, kneeDelta, landed, clamped: Math.abs(d - reach.length()) > 1e-6 };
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

// `D` is the imported data module; `config`:
//   name: scene object names; presentation(T): Matrix4 model metres -> game units;
//   pose(T, t, helpers): model-space deltas {bone: {rotation?, offset?}} at cycle
//   phase t in [0, 1); rest: phase of the bind-like resting pose; frames: VAT
//   frames per cycle.
export function defineCreature<Data extends CreatureData>(D: Data, config: CreatureConfig) {
  const index = Object.fromEntries(D.bones.map((bone, i) => [bone.name, i]));
  const cache = new WeakMap<Three, CreatureShared>();
  function shared(THREE: Three): CreatureShared {
    let s = cache.get(THREE);
    if (s) return s;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(decodeArray(D.positions, Float32Array), 3),
    );
    geometry.setAttribute('uv', new THREE.BufferAttribute(decodeArray(D.uvs, Float32Array), 2));
    geometry.setAttribute(
      'skinIndex',
      new THREE.Uint16BufferAttribute(Array.from(decodeBytes(D.joints)), 4),
    );
    geometry.setAttribute(
      'skinWeight',
      new THREE.Float32BufferAttribute(
        Array.from(decodeBytes(D.weights), (w) => w / 255),
        4,
      ),
    );
    geometry.setIndex(new THREE.BufferAttribute(decodeArray(D.indices, Uint16Array), 1));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const texture =
      typeof document === 'undefined'
        ? new THREE.Texture()
        : new THREE.TextureLoader().load(D.texture);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false;
    const inverses = decodeArray(D.inverseBindMatrices, Float32Array);
    const boneInverses = D.bones.map((bone, i) => new THREE.Matrix4().fromArray(inverses, i * 16));
    const bindMatrices = boneInverses.map((boneInverse) => boneInverse.clone().invert());
    // Bind-pose world rotations and positions (model space).
    const bindWorld = bindMatrices.map((bindMatrix) =>
      new THREE.Quaternion().setFromRotationMatrix(bindMatrix),
    );
    const bindPosition = bindMatrices.map((bindMatrix) =>
      new THREE.Vector3().setFromMatrixPosition(bindMatrix),
    );
    s = { geometry, texture, boneInverses, bindWorld, bindPosition };
    cache.set(THREE, s);
    return s;
  }
  // Bind-pose vertex of `bone` (dominant weight) with the lowest y: the point
  // that touches the ground for a foot bone.
  const lowest = new Map<string, THREE.Vector3 | null>();
  function lowestVertex(THREE: Three, name: string): THREE.Vector3 | null {
    if (!lowest.has(name)) {
      const { geometry } = shared(THREE);
      const p = geometry.attributes.position.array,
        j = geometry.attributes.skinIndex.array;
      let best: THREE.Vector3 | null = null;
      for (let v = 0; v < p.length / 3; v++)
        if (j[v * 4] === index[name] && (!best || p[v * 3 + 1] < best.y))
          best = new THREE.Vector3().fromArray(p, v * 3);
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
  const pose = (THREE: Three, t: number): CreaturePose =>
    config.pose(THREE, ((t % 1) + 1) % 1, helpers(THREE));

  // One rigged instance (SkinnedMesh): corpses, previews, non-WebGL fallback.
  function createRig(THREE: Three, material?: THREE.Material | null): CreatureRig {
    const { geometry, texture, boneInverses, bindWorld } = shared(THREE);
    const bones = D.bones.map((b) => {
      const bone = new THREE.Bone();
      bone.name = b.name;
      bone.position.fromArray(b.t);
      bone.quaternion.fromArray(b.r);
      return bone;
    });
    const rest = bones.map((bone) => ({ p: bone.position.clone(), q: bone.quaternion.clone() }));
    const rig = new THREE.Group();
    rig.name = config.name + '-squelette';
    D.bones.forEach((bone, i) => (bone.parent >= 0 ? bones[bone.parent] : rig).add(bones[i]));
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
      pose(t) {
        instance.phase = ((t % 1) + 1) % 1;
        const deltas = pose(THREE, instance.phase);
        bones.forEach((bone, i) => {
          bone.position.copy(rest[i].p);
          bone.quaternion.copy(rest[i].q);
          const p = deltas[bone.name];
          if (!p) return;
          // local = inverse(parent bind world) * delta(model space) * bind world.
          const parent = D.bones[i].parent;
          if (parent >= 0) inverseParent.copy(bindWorld[parent]).invert();
          else inverseParent.identity();
          if (p.rotation)
            bone.quaternion.copy(inverseParent).multiply(p.rotation).multiply(bindWorld[i]);
          if (p.offset)
            bone.position.add(offset.fromArray(p.offset).applyQuaternion(inverseParent));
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
    const P = config.presentation(THREE);
    const skin = bones.map(() => new THREE.Matrix4());
    const rigInverse = new THREE.Matrix4();
    const m = new THREE.Matrix4(),
      n = new THREE.Matrix3();
    const v = new THREE.Vector3(),
      w = new THREE.Vector3(),
      acc = new THREE.Vector3(),
      nacc = new THREE.Vector3();
    for (let f = 0; f < frames; f++) {
      instance.pose(f / frames);
      rigInverse.copy(instance.rig.matrixWorld).invert();
      // Bone matrices relative to the rig root (model metres), then presentation.
      bones.forEach((bone, i) =>
        skin[i]
          .multiplyMatrices(rigInverse, bone.matrixWorld)
          .multiply(boneInverses[i])
          .premultiply(P),
      );
      for (let k = 0; k < count; k++) {
        acc.set(0, 0, 0);
        nacc.set(0, 0, 0);
        for (let j = 0; j < 4; j++) {
          const weight = weights[k * 4 + j];
          if (!weight) continue;
          m.copy(skin[joints[k * 4 + j]]);
          acc.addScaledVector(v.fromArray(base, k * 3).applyMatrix4(m), weight);
          nacc.addScaledVector(
            w.fromArray(normal, k * 3).applyMatrix3(n.setFromMatrix4(m)),
            weight,
          );
        }
        nacc.normalize();
        const o = (f * count + k) * 3;
        positions[o] = acc.x;
        positions[o + 1] = acc.y;
        positions[o + 2] = acc.z;
        normals[o] = nacc.x;
        normals[o + 1] = nacc.y;
        normals[o + 2] = nacc.z;
        // Bound startup work even for a detailed mesh; synchronous callers
        // drain these same steps without changing any animation samples.
        if ((k + 1) % 256 === 0) yield;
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
    data: D,
    source: D.source,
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
