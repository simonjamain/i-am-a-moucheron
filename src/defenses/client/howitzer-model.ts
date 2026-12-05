import { HOWITZER_DATA as D } from './howitzer-data.ts';
import { HOWITZER_LIMITS } from '../howitzer-geometry.ts';
import type * as THREE from 'three/webgpu';
import type { Three, Vec3Like } from '../../common/types.ts';

// Issue #113: the anti-materiel gun is the user-supplied Meshy howitzer, split
// offline into carriage, two wheels, cradle (with the shield) and tube.
// Units are reference metres in the gun's yaw space: origin at the middle of
// the axle on the ground, barrel towards -Z, Y up (the fortification root
// applies MAP.ratio). Traverse pivots the whole gun around the axle middle and
// counter-rotates the wheels; elevation turns the cradle on its trunnion; the
// tube recoils inside the cradle.

const DEG = Math.PI / 180;
export const HOWITZER = Object.freeze({
  wheelDiameter: 1.1, // reference metres, so the gun is ~6.4 m long next to a 1.8 m player
  minPitch: HOWITZER_LIMITS.minPitch,
  maxPitch: HOWITZER_LIMITS.maxPitch,
  traverseRate: 45 * DEG, // rad/s, whole gun
  elevationRate: 30 * DEG, // rad/s, cradle
  recoil: 0.3, // fraction of the tube length
  recoilBack: 0.06, // s to full recoil
  recoilReturn: 0.6, // s back to battery
  jolt: 0.06, // reference metres, carriage pushed back on each shot
  joltTime: 0.3,
});
export const HOWITZER_SCALE = HOWITZER.wheelDiameter / (2 * D.pivots.wheelRadius);

/** A typed-array constructor (Float32Array, Uint16Array, ...). */
interface TypedArrayType<A> {
  new (buffer: ArrayBufferLike, byteOffset: number, length: number): A;
  readonly BYTES_PER_ELEMENT: number;
}
interface HowitzerShared {
  material: THREE.MeshStandardMaterial;
  geometries: Record<string, THREE.BufferGeometry>;
}

const bytes = (b64: string) => Uint8Array.from(atob(b64), (character) => character.charCodeAt(0));
const view = <A>(b64: string, Type: TypedArrayType<A>): A => {
  const raw = bytes(b64);
  return new Type(raw.buffer, raw.byteOffset, raw.byteLength / Type.BYTES_PER_ELEMENT);
};
const cache = new WeakMap<Three, HowitzerShared>();
function shared(THREE: Three): HowitzerShared {
  let cached = cache.get(THREE);
  if (cached) return cached;
  const texture =
    typeof document === 'undefined'
      ? new THREE.Texture()
      : new THREE.TextureLoader().load(D.texture);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8 });
  const geometries: Record<string, THREE.BufferGeometry> = {};
  for (const [name, part] of Object.entries(D.parts)) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(view(part.positions, Float32Array), 3),
    );
    geometry.setAttribute('normal', new THREE.BufferAttribute(view(part.normals, Float32Array), 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(view(part.uvs, Float32Array), 2));
    geometry.setIndex(new THREE.BufferAttribute(view(part.indices, Uint16Array), 1));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    geometries[name] = geometry;
  }
  cached = { material, geometries };
  cache.set(THREE, cached);
  return cached;
}

// Model coordinates (barrel -X, axle Z) to yaw space (barrel -Z, axle X).
const { axle, ground } = D.pivots;
export function howitzerPoint(THREE: Three, point: Vec3Like): THREE.Vector3 {
  return new THREE.Vector3(-point[2], point[1] - ground, point[0] - axle[0]).multiplyScalar(
    HOWITZER_SCALE,
  );
}
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const toward = (from: number, to: number, step: number) =>
  from + Math.max(-step, Math.min(step, to - from));

export type Howitzer = ReturnType<typeof createHowitzer>;

export function createHowitzer(THREE: Three) {
  const { material, geometries } = shared(THREE);
  // A pivot group at `pivot` (model coords) whose content keeps model placement.
  function pivotGroup(
    parent: THREE.Object3D,
    pivot: Vec3Like,
    parentPivot: Vec3Like | null = null,
  ): THREE.Group {
    const group = new THREE.Group();
    group.position.copy(howitzerPoint(THREE, pivot));
    if (parentPivot) group.position.sub(howitzerPoint(THREE, parentPivot));
    parent.add(group);
    return group;
  }
  function part(parent: THREE.Object3D, name: string, pivot?: Vec3Like): THREE.Mesh {
    const frame = new THREE.Group();
    frame.rotation.y = -Math.PI / 2;
    frame.scale.setScalar(HOWITZER_SCALE);
    frame.position.copy(howitzerPoint(THREE, [0, 0, 0]));
    if (pivot) frame.position.sub(howitzerPoint(THREE, pivot));
    const mesh = new THREE.Mesh(geometries[name], material);
    mesh.name = 'howitzer-' + name;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.meshyShared = true;
    frame.add(mesh);
    parent.add(frame);
    return mesh;
  }
  const yaw = new THREE.Group();
  yaw.name = 'howitzer';
  const body = new THREE.Group(); // recoil jolt of the whole carriage
  yaw.add(body);
  part(body, 'carriage');
  const wheels = (['wheelLeft', 'wheelRight'] as const).map((name) => {
    const group = pivotGroup(body, D.pivots[name]);
    part(group, name, D.pivots[name]);
    // Yaw-space +X wheel rolls forward (-Z) when the gun turns left (+yaw).
    return { group, side: Math.sign(group.position.x) };
  });
  const pitch = pivotGroup(body, D.pivots.trunnion);
  part(pitch, 'cradle', D.pivots.trunnion);
  const slide = new THREE.Group();
  pitch.add(slide);
  part(slide, 'tube', D.pivots.trunnion);
  const muzzle = new THREE.Object3D();
  muzzle.position
    .copy(howitzerPoint(THREE, D.pivots.muzzle))
    .sub(howitzerPoint(THREE, D.pivots.trunnion));
  slide.add(muzzle);

  const halfTrack = Math.abs(wheels[0].group.position.x),
    radius = HOWITZER.wheelDiameter / 2,
    recoilLength = HOWITZER.recoil * D.pivots.tubeLength * HOWITZER_SCALE;
  let firedAt = -Infinity,
    clock = 0;
  const state = { yaw: 0, pitch: 0 };
  const local = new THREE.Vector3(),
    inverse = new THREE.Quaternion();
  const howitzer = {
    yaw,
    pitch,
    muzzle,
    wheels,
    slide,
    body,
    state,
    // Set the angles directly (placement preview, tests); wheels follow.
    pose(yawAngle: number, pitchAngle: number): void {
      const turn = wrap(yawAngle - state.yaw);
      for (const wheel of wheels)
        wheel.group.rotation.x -= (wheel.side * turn * halfTrack) / radius;
      state.yaw = wrap(yawAngle);
      state.pitch = Math.max(HOWITZER.minPitch, Math.min(HOWITZER.maxPitch, pitchAngle));
      yaw.rotation.set(0, state.yaw, 0);
      pitch.rotation.set(state.pitch, 0, 0);
    },
    // Slew toward a world direction at the traverse/elevation rates and return
    // the direction the barrel really points to (world space).
    aim(
      deltaSeconds: number,
      worldDirection: THREE.Vector3,
      parentQuaternion: THREE.Quaternion | null = null,
    ): THREE.Vector3 {
      local.copy(worldDirection).normalize();
      if (parentQuaternion) local.applyQuaternion(inverse.copy(parentQuaternion).invert());
      const targetYaw = Math.atan2(-local.x, -local.z),
        targetPitch = Math.asin(Math.max(-1, Math.min(1, local.y))),
        step = Math.max(0, deltaSeconds || 0);
      howitzer.pose(
        state.yaw + toward(0, wrap(targetYaw - state.yaw), HOWITZER.traverseRate * step),
        toward(
          state.pitch,
          Math.max(HOWITZER.minPitch, Math.min(HOWITZER.maxPitch, targetPitch)),
          HOWITZER.elevationRate * step,
        ),
      );
      return howitzer.direction(parentQuaternion);
    },
    direction(parentQuaternion: THREE.Quaternion | null = null): THREE.Vector3 {
      const boreDirection = new THREE.Vector3(
        -Math.sin(state.yaw) * Math.cos(state.pitch),
        Math.sin(state.pitch),
        -Math.cos(state.yaw) * Math.cos(state.pitch),
      );
      return parentQuaternion ? boreDirection.applyQuaternion(parentQuaternion) : boreDirection;
    },
    fire(): void {
      firedAt = clock;
    },
    // Recoil: tube back along the bore, then return to battery; carriage jolt.
    tick(deltaSeconds: number): number {
      clock += Math.max(0, deltaSeconds || 0);
      const sinceFired = clock - firedAt;
      let back = 0;
      if (sinceFired >= 0 && sinceFired < HOWITZER.recoilBack)
        back = sinceFired / HOWITZER.recoilBack;
      else if (sinceFired >= HOWITZER.recoilBack) {
        const returned = Math.min(1, (sinceFired - HOWITZER.recoilBack) / HOWITZER.recoilReturn);
        back = 1 - (1 - (1 - returned) ** 3);
      }
      slide.position.z = back * recoilLength;
      // `body` turns with the gun: its +Z is the carriage's backward direction.
      const jolt =
        sinceFired >= 0 && sinceFired < HOWITZER.joltTime ? 1 - sinceFired / HOWITZER.joltTime : 0;
      body.position.z = HOWITZER.jolt * jolt;
      return back;
    },
  };
  return howitzer;
}
