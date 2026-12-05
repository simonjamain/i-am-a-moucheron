import { CHARACTER_DATA as COWBOY } from './character-data.ts';
import { DEFAULT_APPEARANCE, appearanceId } from '../character-appearances.ts';
import type * as THREE from 'three/webgpu';
import type { AppearanceId } from '../character-appearances.ts';
import { airPose, riseOf, isFreeFall, FREE_FALL_LEAN } from '../walker-air-pose.ts';
import type { RiggedMeshData, TypedArrayType } from '../../engine/render/rigged-creature.ts';
import type { Three } from '../../common/types.ts';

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
interface CharacterShared {
  data: CharacterData;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  boneInverses: THREE.Matrix4[];
  gaits: Partial<Record<CharacterGait, THREE.AnimationClip>>;
  restPose: boolean;
  scale: number;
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
// skeleton and mixer. Missing animations (sitting, falling, and the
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

// Literal specifiers so Vite can split them into chunks.
const LOADERS: Partial<Record<AppearanceId, () => Promise<{ CHARACTER_DATA: CharacterData }>>> = {
  frontier: () => import('./character-frontier-data.ts'),
  'sky-pilot': () => import('./character-sky-pilot-data.ts'),
  toby: () => import('./character-toby-data.ts'),
  sunny: () => import('./character-sunny-data.ts'),
  aviator: () => import('./character-aviator-data.ts'),
  signaler: () => import('./character-signaler-data.ts'),
  operator: () => import('./character-operator-data.ts'),
};
const DATA = new Map<AppearanceId, CharacterData>([[DEFAULT_APPEARANCE, COWBOY]]);
const pending = new Map<AppearanceId, Promise<AppearanceId>>();
// Resolves once the appearance can be created synchronously (createCharacter).
export function loadCharacter(id: unknown): Promise<AppearanceId> {
  id = appearanceId(id);
  if (DATA.has(id as AppearanceId)) return Promise.resolve(id as AppearanceId);
  if (!pending.has(id as AppearanceId))
    pending.set(
      id as AppearanceId,
      LOADERS[id as AppearanceId]!().then(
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

const bytes = (b64: string) => Uint8Array.from(atob(b64), (character) => character.charCodeAt(0));
const view = <A>(b64: string, Type: TypedArrayType<A>): A => {
  const raw = bytes(b64);
  return new Type(raw.buffer, raw.byteOffset, raw.byteLength / Type.BYTES_PER_ELEMENT);
};
// Same rule as three.js PropertyBinding.sanitizeNodeName (":" is reserved).
export const boneName = (name: string): string =>
  name.replace(/\s/g, '_').replace(/[\[\]\.:\/]/g, '');

const cache = new WeakMap<Three, Map<AppearanceId, CharacterShared>>();
function shared(THREE: Three, id: AppearanceId): CharacterShared {
  let byId = cache.get(THREE);
  if (!byId) cache.set(THREE, (byId = new Map()));
  let cached = byId.get(id);
  if (cached) return cached;
  const data = DATA.get(id)!;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(view(data.positions, Float32Array), 3),
  );
  geometry.setAttribute('uv', new THREE.BufferAttribute(view(data.uvs, Float32Array), 2));
  geometry.setAttribute(
    'skinIndex',
    new THREE.Uint16BufferAttribute(Array.from(bytes(data.joints)), 4),
  );
  geometry.setAttribute(
    'skinWeight',
    new THREE.Float32BufferAttribute(
      Array.from(bytes(data.weights), (weight) => weight / 255),
      4,
    ),
  );
  geometry.setIndex(new THREE.BufferAttribute(view(data.indices, Uint16Array), 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const texture =
    typeof document === 'undefined'
      ? new THREE.Texture()
      : new THREE.TextureLoader().load(data.texture);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  const inverses = view(data.inverseBindMatrices, Float32Array);
  const boneInverses = data.bones.map((bone, boneIndex) =>
    new THREE.Matrix4().fromArray(inverses, boneIndex * 16),
  );
  const clips: Record<string, THREE.AnimationClip> = {};
  for (const [name, clip] of Object.entries(data.clips)) {
    const tracks = clip.tracks.map((track) => {
      const times = view(track.times, Float32Array);
      const target = boneName(data.bones[track.bone].name);
      if (track.path === 'rotation') {
        const values = Float32Array.from(view(track.values, Int16Array), (value) => value / 32767);
        return new THREE.QuaternionKeyframeTrack(target + '.quaternion', times, values);
      }
      return new THREE.VectorKeyframeTrack(
        target + '.position',
        times,
        view(track.values, Float32Array),
      );
    });
    clips[name] = new THREE.AnimationClip(name, clip.duration, tracks);
  }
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
    gaits.idle = new THREE.AnimationClip(
      'rest',
      1,
      data.bones.map(
        (bone) =>
          new THREE.QuaternionKeyframeTrack(
            boneName(bone.name) + '.quaternion',
            [0],
            Array.from(bone.r),
          ),
      ),
    );
  // Bind-pose height (feet at y = 0): every appearance is drawn CHARACTER_HEIGHT tall.
  const pos = geometry.getAttribute('position');
  let top = 0;
  for (let vertexIndex = 0; vertexIndex < pos.count; vertexIndex++)
    top = Math.max(top, pos.getY(vertexIndex));
  cached = {
    data,
    geometry,
    material,
    boneInverses,
    gaits,
    restPose,
    scale: CHARACTER_HEIGHT / top,
  };
  byId.set(id, cached);
  return cached;
}

// Rotate `bone` (weighted) so that the segment bone → child points along `direction`
// (world space). Independent of the bone's local axes.
function pointBone(
  THREE: Three,
  bone: THREE.Bone | undefined,
  child: THREE.Bone | undefined,
  direction: THREE.Vector3,
  weight: number,
): void {
  if (!bone || !child || weight <= 0) return;
  bone.updateWorldMatrix(true, true);
  const from = child
    .getWorldPosition(new THREE.Vector3())
    .sub(bone.getWorldPosition(new THREE.Vector3()));
  if (from.lengthSq() < 1e-12) return;
  const turn = new THREE.Quaternion().setFromUnitVectors(
    from.normalize(),
    direction.clone().normalize(),
  );
  const world = bone.getWorldQuaternion(new THREE.Quaternion());
  const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
  const target = parent.multiply(turn.multiply(world));
  bone.quaternion.slerp(target, Math.min(1, weight));
  bone.updateWorldMatrix(false, true);
}

export function createCharacter(THREE: Three, appearance: unknown = DEFAULT_APPEARANCE) {
  const id = DATA.has(appearanceId(appearance)) ? appearanceId(appearance) : DEFAULT_APPEARANCE;
  const { data, geometry, material, boneInverses, gaits, restPose, scale } = shared(THREE, id);
  const bones = data.bones.map((boneData) => {
    const bone = new THREE.Bone();
    bone.name = boneName(boneData.name);
    bone.position.fromArray(boneData.t);
    bone.quaternion.fromArray(boneData.r);
    return bone;
  });
  const container = new THREE.Group(),
    root = new THREE.Group();
  container.name = 'personnage';
  container.add(root);
  root.scale.setScalar(scale);
  data.bones.forEach((bone, boneIndex) =>
    (bone.parent >= 0 ? bones[bone.parent] : root).add(bones[boneIndex]),
  );
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = 'personnage-meshy';
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  mesh.userData.meshyShared = true;
  root.add(mesh);
  const skeleton = new THREE.Skeleton(bones, boneInverses);
  container.updateMatrixWorld(true);
  mesh.bind(skeleton, new THREE.Matrix4());
  // Bind-pose bounds (hit tests, Box3): compute them before any parent scale,
  // with the bind inverse refreshed for the normalising root scale.
  container.updateMatrixWorld(true);
  skeleton.update();
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  const byName = Object.fromEntries(bones.map((bone) => [bone.name, bone]));
  const bone = (name: string): THREE.Bone => byName['mixamorig' + name];
  const mixer = new THREE.AnimationMixer(container);
  const actions = Object.fromEntries(
    Object.entries(gaits).map(([gait, clip]) => [gait, mixer.clipAction(clip)]),
  );
  for (const action of Object.values(actions)) action.play().setEffectiveWeight(0);
  actions.idle.setEffectiveWeight(1);
  let current = 'idle';
  let airborne = false,
    landing = 0,
    airBlend = 0,
    hang = 0,
    fallBlend = 0;
  const vector = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const character = {
    appearance: id,
    container,
    mesh,
    skeleton,
    mixer,
    bones: byName,
    gait: () => current,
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
        actions[next].reset().setEffectiveWeight(1).fadeIn(0.18);
        actions[current].fadeOut(0.18);
        current = next;
      }
      const authored = current === 'run' ? GAIT.runClip : GAIT.walkClip;
      actions[current].timeScale =
        current === 'idle' || current === 'fall'
          ? 1
          : Math.max(0.5, Math.min(1.5, speed / authored));
      mixer.update(Math.max(0, Math.min(0.1, deltaSeconds || 0)));
      // Free fall: the body tips toward horizontal, face down (the pose itself is in airPose).
      const lean = !actions.fall && freeFall ? FREE_FALL_LEAN : 0;
      root.rotation.x +=
        (lean - root.rotation.x) * (1 - Math.exp(-10 * Math.max(0, deltaSeconds || 0)));
      if (lean === 0 && Math.abs(root.rotation.x) < 0.001) root.rotation.x = 0;
      root.position.z = -0.85 * Math.sin(root.rotation.x);
      container.updateMatrixWorld(true);
      const quaternion = container.getWorldQuaternion(new THREE.Quaternion());
      const local = (x: number, y: number, z: number) =>
        vector(x, y, z).applyQuaternion(quaternion);
      if (state.seated) {
        // Thighs forward, shins down, hands forward on the controls.
        for (const side of ['Left', 'Right']) {
          pointBone(THREE, bone(side + 'UpLeg'), bone(side + 'Leg'), local(0, -0.25, 1), 1);
          pointBone(THREE, bone(side + 'Leg'), bone(side + 'Foot'), local(0, -1, 0.15), 1);
          pointBone(
            THREE,
            bone(side + 'Arm'),
            bone(side + 'ForeArm'),
            local(side === 'Left' ? 0.15 : -0.15, -0.55, 1),
            0.9,
          );
          pointBone(THREE, bone(side + 'ForeArm'), bone(side + 'Hand'), local(0, -0.1, 1), 0.9);
        }
      } else if (
        restPose &&
        airBlend < 0.01 &&
        !inAir &&
        landing <= 0 &&
        actions.idle.getEffectiveWeight() > 0
      ) {
        // Export without an idle clip: arms down along the body from the bind pose.
        const idleWeight = actions.idle.getEffectiveWeight();
        for (const side of ['Left', 'Right']) {
          const sideSign = side === 'Left' ? 1 : -1;
          pointBone(
            THREE,
            bone(side + 'Arm'),
            bone(side + 'ForeArm'),
            local(sideSign * 0.18, -1, 0),
            idleWeight,
          );
          pointBone(
            THREE,
            bone(side + 'ForeArm'),
            bone(side + 'Hand'),
            local(sideSign * 0.08, -1, 0.12),
            idleWeight,
          );
        }
      } else if (airBlend > 0.001 && (state.parachute || !actions.fall || !freeFall)) {
        // Jump, free fall and canopy: procedural poses (src/characters/walker-air-pose.ts).
        for (const side of ['Left', 'Right']) {
          const pose = airPose(side === 'Left' ? 1 : -1, riseOf(vy), fallBlend, hang);
          pointBone(
            THREE,
            bone(side + 'Arm'),
            bone(side + 'ForeArm'),
            local(...pose.arm),
            airBlend,
          );
          pointBone(
            THREE,
            bone(side + 'ForeArm'),
            bone(side + 'Hand'),
            local(...pose.fore),
            airBlend,
          );
          pointBone(
            THREE,
            bone(side + 'UpLeg'),
            bone(side + 'Leg'),
            local(...pose.upLeg),
            airBlend,
          );
          pointBone(THREE, bone(side + 'Leg'), bone(side + 'Foot'), local(...pose.leg), airBlend);
        }
      }
      if (landingWeight > 0 && !inAir && !state.seated) {
        // Short compression on touchdown, then release to locomotion.
        root.position.y = -0.2 * landingWeight;
        for (const side of ['Left', 'Right']) {
          pointBone(
            THREE,
            bone(side + 'UpLeg'),
            bone(side + 'Leg'),
            local(0, -1, 0.65),
            landingWeight,
          );
          pointBone(
            THREE,
            bone(side + 'Leg'),
            bone(side + 'Foot'),
            local(0, -1, -0.65),
            landingWeight,
          );
        }
      } else root.position.y = 0;
      root.position.y += 0.85 * (1 - Math.cos(root.rotation.x));
    },
  };
  return character;
}
