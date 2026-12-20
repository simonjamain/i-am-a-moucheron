import type { SolidProbe } from '../../../engine/physics/solid-query.ts';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { meshFromArrays } from '../../../engine/render/geometry.ts';
import { nodeData, orientationOf } from '../../../engine/render/scene-nodes.ts';
import { castShadow } from '../../../engine/render/shadows.ts';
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
    // Model +z is the back; yaw turns the model about y (right-handed).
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
/** Axle offsets closer than this (model units, a tenth of a millimetre of belt) are the same bend. */
const BEND_TOLERANCE = 1e-4;

export interface BeltState {
  rest: Float32Array;
  /** The bent positions, written to the belt's own mesh. */
  positions: Float32Array;
  mesh: Mesh;
  /** Belt node pivot in the hull frame (y, z). */
  pivotY: number;
  pivotZ: number;
  /** The axle offsets the mesh is bent to (none before the first bend). */
  bent: number[];
}

/** Give each belt a mesh of its own, finely cut so that it can bend. */
export function prepareBelts(scene: Scene, tracks: readonly TransformNode[]): void {
  for (const node of tracks) {
    const shared = node.getChildMeshes(true)[0] as Mesh;
    const normals = shared.getVerticesData(VertexBuffer.NormalKind);
    const cut = tessellate(
      {
        positions: Float32Array.from(shared.getVerticesData(VertexBuffer.PositionKind)!),
        uv: Float32Array.from(shared.getVerticesData(VertexBuffer.UVKind)!),
        ...(normals ? { normals: Float32Array.from(normals) } : {}),
        indices: Uint32Array.from(shared.getIndices() ?? []),
      },
      BELT_EDGE,
      [0, 1, 1], // a belt is thin across (x): cut along its length and height only
    );
    const mesh = meshFromArrays(
      shared.name,
      scene,
      { positions: cut.positions, uvs: cut.uv, normals: cut.normals, indices: cut.indices },
      { updatable: true },
    );
    mesh.material = shared.material;
    mesh.parent = node;
    mesh.alwaysSelectAsActiveMesh = true; // the bounds of the rest pose are not the deformed ones
    castShadow(mesh);
    shared.dispose();
    nodeData(node).belt = {
      rest: Float32Array.from(cut.positions),
      positions: Float32Array.from(cut.positions),
      mesh,
      pivotY: node.position.y,
      pivotZ: node.position.z,
      bent: [],
    } satisfies BeltState;
  }
}

/** Bend a belt to the axle offsets (model units). */
export function bendBelt(node: TransformNode, offsets: readonly number[]): void {
  const belt = node.metadata?.belt as BeltState | undefined;
  if (!belt) return;
  // A belt already bent to these offsets keeps its mesh: nothing is sent to the graphics card.
  if (
    belt.bent.length === offsets.length &&
    offsets.every((offset, axle) => Math.abs(offset - belt.bent[axle]) < BEND_TOLERANCE)
  )
    return;
  belt.bent = [...offsets];
  const array = belt.positions;
  for (let index = 0; index < array.length; index += 3) {
    array[index + 1] =
      belt.rest[index + 1] +
      beltDisplacement(
        offsets,
        belt.pivotY + belt.rest[index + 1],
        belt.pivotZ + belt.rest[index + 2],
      );
  }
  // Written straight into the vertex buffer: `mesh.updateVerticesData` also throws away the
  // mesh's vertex array objects, rebuilt at the next draw, and its bounds, which are not used
  // (the belt is always drawn).
  belt.mesh.getVertexBuffer(VertexBuffer.PositionKind)!.update(array);
}

export interface Suspension {
  /** Smoothed offsets per side (0 = left), per axle. */
  sides: [number[], number[]];
  /** The two wheels of each axle (left, right) and their rest height. */
  axles: TransformNode[][];
  rest: number[][];
  /** Where the tank stood when its wheels last rode the terrain, once they had settled on it. */
  settled: { x: number; y: number; z: number; yaw: number; unit: number; seconds: number } | null;
}

/** Collect the wheels per axle (rig node names) for `updateSuspension`. */
export function prepareSuspension(
  nodes: Record<string, TransformNode>,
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
    settled: null,
  };
}

const RESPONSE = 14; // 1/s: how fast the wheels follow the terrain
/** A tank standing still looks at the terrain again this often (s): something may be built under it. */
const SETTLED_PROBE_SECONDS = 0.5;

/** Ride the wheels and bend the belts of the tank model `g` on the terrain below it. */
export function updateSuspension(
  model: TransformNode,
  suspension: Suspension,
  tracks: readonly TransformNode[],
  ground: SolidProbe | null,
  trackX: number,
  deltaSeconds: number,
): void {
  const rotation = orientationOf(model);
  const unit = model.scaling.x,
    yaw = Math.atan2(
      2 * (rotation.w * rotation.y + rotation.x * rotation.z),
      1 - 2 * (rotation.y * rotation.y + rotation.x * rotation.x),
    );
  const position = [model.position.x, model.position.y, model.position.z];
  // A tank that has not moved since its wheels settled keeps them: no terrain probe, no bend.
  const settled = suspension.settled;
  if (
    settled &&
    Math.abs(settled.x - position[0]) < 1e-7 &&
    Math.abs(settled.y - position[1]) < 1e-7 &&
    Math.abs(settled.z - position[2]) < 1e-7 &&
    Math.abs(settled.yaw - yaw) < 1e-6 &&
    settled.unit === unit &&
    (settled.seconds += deltaSeconds) < SETTLED_PROBE_SECONDS
  )
    return;
  const follow = Math.min(1, deltaSeconds * RESPONSE);
  const raw: number[] = [];
  let gap = 0;
  ([-1, 1] as const).forEach((side, sideIndex) => {
    axleOffsets(ground, position, yaw, side, trackX, unit, -GROUND_Y, raw);
    const smooth = suspension.sides[sideIndex];
    for (let axleIndex = 0; axleIndex < raw.length; axleIndex++) {
      smooth[axleIndex] += (raw[axleIndex] - smooth[axleIndex]) * follow;
      gap = Math.max(gap, Math.abs(raw[axleIndex] - smooth[axleIndex]));
    }
    suspension.axles.forEach((pair, axleIndex) => {
      pair[sideIndex].position.y = suspension.rest[axleIndex][sideIndex] + smooth[axleIndex];
    });
    bendBelt(tracks[sideIndex], smooth);
  });
  suspension.settled =
    gap < BEND_TOLERANCE
      ? { x: position[0], y: position[1], z: position[2], yaw, unit, seconds: 0 }
      : null;
}
