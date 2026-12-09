import type * as THREE from 'three/webgpu';
import type { RigidBody } from './rigid-world.ts';
import type { RaycastVehicle } from './raycast-vehicle.ts';
import { toWorld } from './physics-world.ts';
import type { Three } from '../../common/types.ts';

// Display of the physics engine (debug view, independent of the room's debug mode): the
// rigid bodies' colliders, the wheel springs with their rest length and their maximum
// travel, the contact points, and the main forces. Rigs describe themselves in physics
// metres through `debugDraw(sink)`; this module turns them into world-space lines.
// Colours are listed in docs/physics-debug.md.
export type Point = readonly number[];
export type DebugSink = (from: Point, to: Point, color: number) => void;
export interface DebugRig {
  debugDraw(sink: DebugSink): void;
}

export const DEBUG_COLORS = Object.freeze({
  collider: 0x40e0ff, // outline of a rigid body's colliders
  rest: 0x40ff60, // spring at rest length
  travel: 0xffc040, // extra travel before it bottoms out
  compressed: 0xff5040, // spring as it is now (up to the contact)
  contact: 0xffffff, // contact point
  load: 0xff40ff, // force pushed by a spring
  lift: 0x4080ff,
  drag: 0xff8040,
  thrust: 0xffee40,
  gravity: 0x909090,
  velocity: 0xe0e0e0,
  centre: 0xffffff, // centre of mass
});

/** Edges of a cross at `p`, `size` physics metres wide. */
export function cross(sink: DebugSink, centre: Point, size: number, color: number): void {
  for (let axis = 0; axis < 3; axis++) {
    const start = [centre[0], centre[1], centre[2]],
      end = [centre[0], centre[1], centre[2]];
    start[axis] -= size / 2;
    end[axis] += size / 2;
    sink(start, end, color);
  }
}

/** The edges of the given bodies' colliders, from the engine's own debug geometry. */
export function drawColliders(bodies: readonly RigidBody[], sink: DebugSink): void {
  for (const body of bodies)
    body.edges((from, to) =>
      sink([from.x, from.y, from.z], [to.x, to.y, to.z], DEBUG_COLORS.collider),
    );
}

/** An arrow from `from` along `force`, `scale` metres per newton. */
export function arrow(
  sink: DebugSink,
  from: Point,
  force: Point,
  scale: number,
  color: number,
): void {
  const to = [from[0] + force[0] * scale, from[1] + force[1] * scale, from[2] + force[2] * scale];
  sink(from, to, color);
  const length = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  if (length < 1e-6) return;
  // Small head: two barbs back along the arrow, perpendicular to a helper axis.
  const direction = [
    (to[0] - from[0]) / length,
    (to[1] - from[1]) / length,
    (to[2] - from[2]) / length,
  ];
  const helper = Math.abs(direction[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const side = [
    direction[1] * helper[2] - direction[2] * helper[1],
    direction[2] * helper[0] - direction[0] * helper[2],
    direction[0] * helper[1] - direction[1] * helper[0],
  ];
  const sideLength = Math.hypot(...side) || 1,
    head = Math.min(0.12 * length, 0.06);
  for (const barb of [-1, 1])
    sink(
      to,
      [
        to[0] - direction[0] * head + (side[0] / sideLength) * head * 0.5 * barb,
        to[1] - direction[1] * head + (side[1] / sideLength) * head * 0.5 * barb,
        to[2] - direction[2] * head + (side[2] / sideLength) * head * 0.5 * barb,
      ],
      color,
    );
}

/**
 * Wheels of a ray-cast vehicle controller: for each wheel, the spring at rest length
 * (green), the travel beyond it (amber), the length it has now (red, ending at the
 * contact point) and the spring force.
 */
export function drawWheels(vehicle: RaycastVehicle, sink: DebugSink, weight: number): void {
  const body = vehicle.chassis;
  for (const wheel of vehicle.wheels) {
    const origin = [wheel.hardPoint.x, wheel.hardPoint.y, wheel.hardPoint.z],
      direction = wheel.worldDirection;
    const at = (length: number): number[] => [
      origin[0]! + direction.x * length,
      origin[1]! + direction.y * length,
      origin[2]! + direction.z * length,
    ];
    sink(origin, at(wheel.restLength), DEBUG_COLORS.rest);
    sink(at(wheel.restLength), at(wheel.restLength + wheel.maxTravel), DEBUG_COLORS.travel);
    cross(sink, origin, 0.04, DEBUG_COLORS.contact);
    if (wheel.inContact) {
      const now = at(wheel.suspensionLength),
        force = wheel.suspensionForce;
      sink(origin, now, DEBUG_COLORS.compressed);
      cross(sink, now, 0.05, DEBUG_COLORS.contact);
      arrow(
        sink,
        now,
        [-direction.x * force, -direction.y * force, -direction.z * force],
        1 / weight,
        DEBUG_COLORS.load,
      );
    }
  }
  const centre = body.centreOfMass();
  cross(sink, [centre.x, centre.y, centre.z], 0.06, DEBUG_COLORS.centre);
}

/** The lines of the rigs, drawn in the scene in world units. */
export class PhysicsOverlay {
  readonly lines: THREE.LineSegments;
  private positions: Float32Array<ArrayBuffer> = new Float32Array(3 * 2 * 2048);
  private colors: Float32Array<ArrayBuffer> = new Float32Array(3 * 2 * 2048);
  private count = 0;
  private THREE: Three;
  private geometry: THREE.BufferGeometry;

  constructor(THREE: Three, scene: THREE.Object3D) {
    this.THREE = THREE;
    this.geometry = new THREE.BufferGeometry();
    this.lines = new THREE.LineSegments(
      this.geometry,
      new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true }),
    );
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 999;
    this.lines.visible = false;
    scene.add(this.lines);
  }

  private push: DebugSink = (from, to, color) => {
    if (this.count * 6 + 6 > this.positions.length) {
      const grow = (old: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> => {
        const next = new Float32Array(old.length * 2);
        next.set(old);
        return next;
      };
      this.positions = grow(this.positions);
      this.colors = grow(this.colors);
    }
    const offset = this.count * 6,
      red = ((color >> 16) & 255) / 255,
      green = ((color >> 8) & 255) / 255,
      blue = (color & 255) / 255;
    for (let axis = 0; axis < 3; axis++) {
      this.positions[offset + axis] = toWorld(from[axis]);
      this.positions[offset + 3 + axis] = toWorld(to[axis]);
    }
    this.colors.set([red, green, blue, red, green, blue], offset);
    this.count++;
  };

  /** Rebuilds the lines of this frame (or hides them when disabled). */
  update(rigs: Iterable<DebugRig>, enabled: boolean): void {
    this.lines.visible = enabled;
    if (!enabled) {
      this.count = 0;
      return;
    }
    this.count = 0;
    for (const rig of rigs) rig.debugDraw(this.push);
    const used = this.count * 6;
    this.geometry.setAttribute(
      'position',
      new this.THREE.BufferAttribute(this.positions.subarray(0, used), 3),
    );
    this.geometry.setAttribute(
      'color',
      new this.THREE.BufferAttribute(this.colors.subarray(0, used), 3),
    );
    this.geometry.computeBoundingSphere();
  }
}
