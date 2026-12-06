import type { SolidProbe } from '../../../engine/physics/solid-query.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../common/types.ts';
import { AXLE_Z, GROUND_Y } from './tank-gear.view.ts';
import { tessellate } from '../../../engine/render/tessellate.ts';

// Cosmetic suspension of the tank's running gear, computed from the pose and the solid
// colliders alone, so a remote tank (whose rig runs on another machine) is drawn the same way
// as the local one. The physics keeps its own springs (`TankRig.wheelCompression`); both read
// the same terrain, so they agree to within the visual smoothing.

/** Largest wheel travel, in model units, up and down. */
export const WHEEL_TRAVEL = 0.18;
/** Height of the terrain below (x, z), searched from `fromY` down: the highest top that is under. */
export function terrainHeight(
  ground: SolidProbe | null,
  x: number,
  z: number,
  fromY: number,
): number {
  return ground ? Math.max(0, ground.surfaceBelow(x, fromY, z, fromY + 1, 0)) : 0;
}

/**
 * Vertical offset of each axle's wheels (model units, positive = the wheel is pushed up into the
 * hull) for a hull at `position` with the yaw `yaw` and the given pitch/roll ignored: the offset
 * is how much higher the terrain under the wheel is than the flat ground the hull rests on.
 * `unit` is world units per model unit; `groundOffset` is the model height of the hull origin
 * above the ground at rest.
 */
export function axleOffsets(
  ground: SolidProbe | null,
  position: readonly number[],
  yaw: number,
  side: -1 | 1,
  trackX: number,
  unit: number,
  groundOffset: number,
  out: number[] = [],
): number[] {
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw);
  const baseY = position[1] - groundOffset * unit;
  AXLE_Z.forEach((z, axleIndex) => {
    const x = side * trackX * unit,
      zz = z * unit;
    // Model +z is the back; yaw turns the model about y (three.js convention).
    const wx = position[0] + x * cos + zz * sin,
      wz = position[2] - x * sin + zz * cos;
    const rise = terrainHeight(ground, wx, wz, baseY + WHEEL_TRAVEL * unit + 1e-6) - baseY;
    out[axleIndex] = Math.max(-WHEEL_TRAVEL, Math.min(WHEEL_TRAVEL, rise / unit));
  });
  return out;
}

/**
 * Displacement of a belt vertex at (y, z) in the model frame: the bottom run follows the axle
 * offsets (piecewise linear in z), the top run stays; between them the weight fades with height.
 */
export function beltDisplacement(offsets: readonly number[], y: number, z: number): number {
  const weight = Math.max(0, Math.min(1, (-0.2 - y) / 0.42));
  if (!weight) return 0;
  let axle = 0;
  while (axle < AXLE_Z.length - 2 && z > AXLE_Z[axle + 1]) axle++;
  const fraction = Math.max(0, Math.min(1, (z - AXLE_Z[axle]) / (AXLE_Z[axle + 1] - AXLE_Z[axle])));
  return weight * (offsets[axle] * (1 - fraction) + offsets[axle + 1] * fraction);
}

// ---- Rendering ----------------------------------------------------------------------------

/** Longest edge of a belt triangle after tessellation, in model units (axles are ≥ 0.5 apart). */
const BELT_EDGE = 0.3;

export interface BeltState {
  rest: Float32Array;
  /** Belt node pivot in the hull frame (y, z). */
  pivotY: number;
  pivotZ: number;
}

/** Give each belt a geometry of its own, finely cut so that it can bend. */
export function prepareBelts(THREE: Three, tracks: readonly THREE.Object3D[]): void {
  for (const node of tracks) {
    const mesh = node.children.find((child) => (child as THREE.Mesh).isMesh) as THREE.Mesh;
    const source = mesh.geometry;
    const position = source.getAttribute('position'),
      uv = source.getAttribute('uv'),
      normal = source.getAttribute('normal');
    const cut = tessellate(
      {
        positions: Float32Array.from(position.array),
        uv: Float32Array.from(uv.array),
        ...(normal ? { normals: Float32Array.from(normal.array) } : {}),
        indices: Uint32Array.from(source.getIndex()?.array ?? []),
      },
      BELT_EDGE,
      [0, 1, 1], // a belt is thin across (x): cut along its length and height only
    );
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(cut.positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(cut.uv, 2));
    if (cut.normals) geometry.setAttribute('normal', new THREE.BufferAttribute(cut.normals, 3));
    geometry.setIndex(new THREE.BufferAttribute(cut.indices, 1));
    mesh.geometry = geometry;
    mesh.frustumCulled = false; // the bounds of the rest pose are not the deformed ones
    node.userData.belt = {
      rest: Float32Array.from(cut.positions),
      pivotY: node.position.y,
      pivotZ: node.position.z,
    } satisfies BeltState;
  }
}

/** Bend a belt to the axle offsets (model units). */
export function bendBelt(node: THREE.Object3D, offsets: readonly number[]): void {
  const belt = node.userData.belt as BeltState | undefined;
  const mesh = node.children.find((child) => (child as THREE.Mesh).isMesh) as
    THREE.Mesh | undefined;
  if (!belt || !mesh) return;
  const attribute = mesh.geometry.getAttribute('position');
  const array = attribute.array as Float32Array;
  for (let index = 0; index < array.length; index += 3) {
    array[index + 1] =
      belt.rest[index + 1] +
      beltDisplacement(
        offsets,
        belt.pivotY + belt.rest[index + 1],
        belt.pivotZ + belt.rest[index + 2],
      );
  }
  attribute.needsUpdate = true;
}

export interface Suspension {
  /** Smoothed offsets per side (0 = left), per axle. */
  sides: [number[], number[]];
  /** The two wheels of each axle (left, right) and their rest height. */
  axles: THREE.Object3D[][];
  rest: number[][];
}

/** Collect the wheels per axle (rig node names) for `updateSuspension`. */
export function prepareSuspension(
  nodes: Record<string, THREE.Object3D>,
  axleParts: readonly (readonly [string, string])[],
): Suspension {
  const axles = axleParts.map((pair) => pair.map((name) => nodes[name]));
  return {
    sides: [
      new Array<number>(axleParts.length).fill(0),
      new Array<number>(axleParts.length).fill(0),
    ],
    axles,
    rest: axles.map((pair) => pair.map((wheel) => wheel.position.y)),
  };
}

const RESPONSE = 14; // 1/s: how fast the wheels follow the terrain

/** Ride the wheels and bend the belts of the tank model `g` on the terrain below it. */
export function updateSuspension(
  model: THREE.Object3D,
  suspension: Suspension,
  tracks: readonly THREE.Object3D[],
  ground: SolidProbe | null,
  trackX: number,
  deltaSeconds: number,
): void {
  const unit = model.scale.x,
    yaw = Math.atan2(
      2 * (model.quaternion.w * model.quaternion.y + model.quaternion.x * model.quaternion.z),
      1 - 2 * (model.quaternion.y * model.quaternion.y + model.quaternion.x * model.quaternion.x),
    );
  const position = [model.position.x, model.position.y, model.position.z];
  const follow = Math.min(1, deltaSeconds * RESPONSE);
  const raw: number[] = [];
  ([-1, 1] as const).forEach((side, sideIndex) => {
    axleOffsets(ground, position, yaw, side, trackX, unit, -GROUND_Y, raw);
    const smooth = suspension.sides[sideIndex];
    for (let axleIndex = 0; axleIndex < raw.length; axleIndex++)
      smooth[axleIndex] += (raw[axleIndex] - smooth[axleIndex]) * follow;
    suspension.axles.forEach((pair, axleIndex) => {
      pair[sideIndex].position.y = suspension.rest[axleIndex][sideIndex] + smooth[axleIndex];
    });
    bendBelt(tracks[sideIndex], smooth);
  });
}
