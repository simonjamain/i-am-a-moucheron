// Rigid bodies, colliders and queries over Havok (docs/physics-engine.md): what the game asks of
// a physics engine, in its own words. Positions are physics metres (physics-world.ts converts),
// vectors `{ x, y, z }`, rotations unit quaternions `{ x, y, z, w }` (rotation.ts).
//
// A body holds its colliders as the children of one container shape, or as its own shape when
// it has a single collider at its origin; a collider made without a body gets a fixed body of
// its own. Havok has no forces, only impulses: a force added to a body lasts until it is reset
// and is applied as `force · Δt` before each step. Gravity is one of them: Havok's own gravity
// moves a body as if it were a little stronger than the velocity it reports, so a body held up
// by impulses (a vehicle on its springs) would report a constant fall while standing still.
//
// Havok sees the world `SCALE` times larger than the game's metres: its tolerances are made for
// things a metre or more across (it slows any body under about 0.15 m/s by 0.3 m/s²), and the
// game's vehicles are toys of a few decimetres. Only this file converts, at each Havok call.
import type { Havok } from './havok.ts';
import type {
  HP_BodyId,
  HP_ConstraintId,
  HP_ShapeId,
  HP_WorldId,
  MassProperties,
  Quaternion,
  Vector3,
} from '@babylonjs/havok';
import { IDENTITY, composeRotations, inverseRotation, rotate, type Rotation } from './rotation.ts';
import type { XYZ } from '../../common/types.ts';

/** A shape built by `buildShape`, to share between colliders. */
export type ShapeId = HP_ShapeId;

/** A collider's form, in physics metres about its own centre. */
export type ShapeSpec =
  | { kind: 'box'; half: readonly [number, number, number] }
  | { kind: 'sphere'; radius: number }
  /** Upright (along y): `halfHeight` is the half length of its straight part. */
  | { kind: 'capsule'; halfHeight: number; radius: number }
  | { kind: 'cylinder'; halfHeight: number; radius: number }
  | { kind: 'hull'; points: Float32Array }
  /** Triangles: `indices` index `vertices` (x, y, z each), three per triangle. */
  | { kind: 'mesh'; vertices: Float32Array; indices: Uint32Array }
  /** A shape built once (`buildShape`) and shared by colliders of any world; its owner frees it. */
  | { kind: 'built'; id: HP_ShapeId };

export interface Material {
  friction?: number;
  restitution?: number;
  /** kg per cubic metre: what the body's mass is made of when it is not given. */
  density?: number;
}

export interface ColliderOptions extends Material {
  shape: ShapeSpec;
  /** Centre and turn in the body's frame (in the world, without a body). */
  position?: XYZ;
  rotation?: Rotation;
}

/** Mass of a body: total mass (kg), centre of mass in the body's frame, principal inertia. */
export interface MassOptions {
  mass: number;
  centre: XYZ;
  inertia: XYZ;
}

export type MotionKind = 'static' | 'kinematic' | 'dynamic';

export interface BodyOptions {
  motion?: MotionKind;
  position?: XYZ;
  rotation?: Rotation;
  linearDamping?: number;
  angularDamping?: number;
  gravityFactor?: number;
  /** False: never put to sleep by the engine. */
  canSleep?: boolean;
  /** Mass given outright; otherwise the colliders' densities make it. */
  mass?: MassOptions;
  /** Keeps the strongest contact impulse of each step (`impact`). */
  reportsImpacts?: boolean;
}

/** Which colliders a query sees. */
export interface QueryFilter {
  /** A ray starting inside a solid hits it at distance 0. */
  solid?: boolean;
  excludeBody?: RigidBody;
  excludeCollider?: Collider;
  /** Only this collider. */
  only?: Collider;
  /** Colliders it may see; the others are passed through. */
  accepts?: (collider: Collider) => boolean;
}

export interface RayHit {
  distance: number;
  point: XYZ;
  /** Surface normal at the hit, unit. */
  normal: XYZ;
  collider: Collider;
}
export interface PointProjection {
  /** 0 inside a solid. */
  distance: number;
  point: XYZ;
  inside: boolean;
  collider: Collider;
}
export interface ShapeHit {
  /** Share of the cast travelled before the contact, 0 to 1. */
  fraction: number;
  point: XYZ;
  /** Normal of the surface met, facing the cast shape. */
  normal: XYZ;
  collider: Collider;
}

const ORIGIN: XYZ = Object.freeze({ x: 0, y: 0, z: 0 });
/** Havok lengths per game metre (see the top of this file). */
const SCALE = 10;
/** A direction or an angular quantity: the same for Havok. */
const vector = (value: XYZ): Vector3 => [value.x, value.y, value.z];
/** A length, a point, a linear velocity or an impulse, for Havok. */
const toHavok = (value: XYZ, factor = SCALE): Vector3 => [
  value.x * factor,
  value.y * factor,
  value.z * factor,
];
const quaternion = (value: Rotation): Quaternion => [value.x, value.y, value.z, value.w];
const fromVector = (value: readonly number[]): XYZ => ({
  x: value[0]!,
  y: value[1]!,
  z: value[2]!,
});
/** A length, a point or a linear velocity from Havok. */
const fromHavok = (value: readonly number[]): XYZ => ({
  x: value[0]! / SCALE,
  y: value[1]! / SCALE,
  z: value[2]! / SCALE,
});
const NO_BODY: HP_BodyId = [BigInt(0)];
const EVERYTHING: [number, number] = [~0, ~0];
/** Hits a query collects at most before the nearest one passing the filter is chosen. */
const QUERY_HITS = 64;
/** Rapier's default density, kept so that bodies weigh what they weighed. */
const DEFAULT_DENSITY = 1;

function copyToHeap(havok: Havok, values: Float32Array | Uint32Array): number {
  const pointer = havok._malloc(values.length * 4);
  if (values instanceof Float32Array)
    havok.HEAPF32.set(
      values.map((value) => value * SCALE),
      pointer / 4,
    );
  else havok.HEAP32.set(values, pointer / 4);
  return pointer;
}

/** A Havok shape of `spec` with its material; the caller releases it (`releaseShape`). */
export function buildShape(havok: Havok, spec: ShapeSpec, material: Material = {}): HP_ShapeId {
  let shape: HP_ShapeId;
  switch (spec.kind) {
    case 'built':
      return spec.id;
    case 'box':
      // Havok takes the full extents.
      [, shape] = havok.HP_Shape_CreateBox(
        [0, 0, 0],
        [0, 0, 0, 1],
        [2 * SCALE * spec.half[0], 2 * SCALE * spec.half[1], 2 * SCALE * spec.half[2]],
      );
      break;
    case 'sphere':
      [, shape] = havok.HP_Shape_CreateSphere([0, 0, 0], spec.radius * SCALE);
      break;
    case 'capsule':
      [, shape] = havok.HP_Shape_CreateCapsule(
        [0, -spec.halfHeight * SCALE, 0],
        [0, spec.halfHeight * SCALE, 0],
        spec.radius * SCALE,
      );
      break;
    case 'cylinder':
      [, shape] = havok.HP_Shape_CreateCylinder(
        [0, -spec.halfHeight * SCALE, 0],
        [0, spec.halfHeight * SCALE, 0],
        spec.radius * SCALE,
      );
      break;
    case 'hull': {
      const points = copyToHeap(havok, spec.points);
      [, shape] = havok.HP_Shape_CreateConvexHull(points, spec.points.length / 3);
      havok._free(points);
      break;
    }
    case 'mesh': {
      const vertices = copyToHeap(havok, spec.vertices),
        triangles = copyToHeap(havok, spec.indices);
      [, shape] = havok.HP_Shape_CreateMesh(
        vertices,
        spec.vertices.length / 3,
        triangles,
        spec.indices.length / 3,
      );
      havok._free(vertices);
      havok._free(triangles);
      break;
    }
  }
  const friction = material.friction ?? 0.5;
  havok.HP_Shape_SetMaterial(shape, [
    friction,
    friction,
    material.restitution ?? 0,
    // Both averaged, as Rapier did: the rigs' tuning assumes it.
    havok.MaterialCombine.ARITHMETIC_MEAN,
    havok.MaterialCombine.ARITHMETIC_MEAN,
  ]);
  // Per Havok cubic length, so that a body weighs the same in the larger world.
  havok.HP_Shape_SetDensity(shape, (material.density ?? DEFAULT_DENSITY) / SCALE ** 3);
  return shape;
}

export function releaseShape(havok: Havok, shape: HP_ShapeId): void {
  havok.HP_Shape_Release(shape);
}

/** A collider: a form on a body, or alone as a fixed solid. */
export class Collider {
  /** A number of its own, for sets and maps. */
  readonly handle: number;
  shape: ShapeSpec;
  /** Centre and turn in its body's frame. */
  readonly position: XYZ;
  readonly rotation: Rotation;
  readonly material: Material;
  /** Havok's shape of this collider. */
  shapeId: HP_ShapeId;
  enabled = true;
  readonly body: RigidBody;
  constructor(body: RigidBody, options: ColliderOptions, handle: number) {
    this.body = body;
    this.shape = options.shape;
    this.position = options.position ?? ORIGIN;
    this.rotation = options.rotation ?? IDENTITY;
    this.material = options;
    this.shapeId = buildShape(body.world.havok, options.shape, options);
    this.handle = handle;
  }
  /** Its centre in the world. */
  worldPosition(): XYZ {
    const body = this.body.position(),
      offset = rotate(this.body.rotation(), this.position);
    return { x: body.x + offset.x, y: body.y + offset.y, z: body.z + offset.z };
  }
  /** Its turn in the world. */
  worldRotation(): Rotation {
    return composeRotations(this.body.rotation(), this.rotation);
  }
  /** Gives it another form (a resized hit volume). */
  setShape(shape: ShapeSpec): void {
    this.release();
    this.shape = shape;
    this.shapeId = buildShape(this.body.world.havok, shape, this.material);
    this.body.rebuildShape();
  }
  /** Takes part in contacts and queries, or not. */
  setEnabled(enabled: boolean): void {
    if (enabled === this.enabled) return;
    this.enabled = enabled;
    this.body.rebuildShape();
  }
  release(): void {
    if (this.shape.kind !== 'built') releaseShape(this.body.world.havok, this.shapeId);
  }
}

/** A rigid body: fixed, moved by the game (kinematic) or by the engine (dynamic). */
export class RigidBody {
  readonly id: HP_BodyId;
  readonly colliders: Collider[] = [];
  motion: MotionKind;
  private givenMass: MassOptions | null;
  private canSleep: boolean;
  /** Put to sleep by the game although it never sleeps on its own. */
  private dozing = false;
  /** Where `moveTo` sends it at the next step. */
  private target: [[number, number, number], [number, number, number, number]] | null = null;
  private massProperties: MassProperties | null = null;
  private force = { x: 0, y: 0, z: 0 };
  private torque = { x: 0, y: 0, z: 0 };
  private container: HP_ShapeId | null = null;
  /** In the world's simulation (it leaves it while it has no enabled collider). */
  private present = false;
  /** Strongest contact impulse of the last step, when it reports impacts. */
  impact = 0;
  /** Share of the world's gravity it feels. */
  gravityFactor: number;
  readonly world: RigidWorld;
  constructor(world: RigidWorld, options: BodyOptions) {
    this.world = world;
    const havok = world.havok;
    [, this.id] = havok.HP_Body_Create();
    this.motion = options.motion ?? 'dynamic';
    this.givenMass = options.mass ?? null;
    havok.HP_Body_SetMotionType(this.id, world.motionType(this.motion));
    havok.HP_Body_SetQTransform(this.id, [
      toHavok(options.position ?? ORIGIN),
      quaternion(options.rotation ?? IDENTITY),
    ]);
    this.gravityFactor = options.gravityFactor ?? 1;
    // Rapier's defaults, which the rigs' tuning assumes (Havok damps turns by 0.1).
    havok.HP_Body_SetLinearDamping(this.id, options.linearDamping ?? 0);
    havok.HP_Body_SetAngularDamping(this.id, options.angularDamping ?? 0);
    this.canSleep = options.canSleep !== false;
    if (!this.canSleep)
      havok.HP_Body_SetActivationControl(this.id, havok.ActivationControl.ALWAYS_ACTIVE);
    // Collisions started and continued (Havok's event bits).
    if (options.reportsImpacts) havok.HP_Body_SetEventMask(this.id, 1 | 2);
  }

  private get havok(): Havok {
    return this.world.havok;
  }

  /** Puts its enabled colliders' shapes together again, after one was added, changed or removed. */
  rebuildShape(): void {
    const havok = this.havok,
      enabled = this.colliders.filter((collider) => collider.enabled);
    const previous = this.container;
    this.container = null;
    const [only] = enabled;
    if (!only) {
      this.setPresent(false);
    } else if (
      enabled.length === 1 &&
      only.position === ORIGIN &&
      only.rotation === IDENTITY &&
      !this.givenMass
    ) {
      havok.HP_Body_SetShape(this.id, only.shapeId);
    } else {
      const [, container] = havok.HP_Shape_CreateContainer();
      for (const collider of enabled)
        havok.HP_Shape_AddChild(container, collider.shapeId, [
          toHavok(collider.position),
          quaternion(collider.rotation),
          [1, 1, 1],
        ]);
      havok.HP_Body_SetShape(this.id, container);
      this.container = container;
    }
    if (previous) releaseShape(havok, previous);
    if (only) {
      this.applyMass();
      if (this.present) this.refreshQueries();
      else this.setPresent(true);
    }
  }

  /** Moves a static body (a moving one is moved by `setPosition` or `moveTo`). */
  place(position: XYZ, rotation: Rotation): void {
    this.havok.HP_Body_SetQTransform(this.id, [toHavok(position), quaternion(rotation)]);
    if (this.present) this.refreshQueries();
  }
  /**
   * Havok refreshes a static body's place in its queries only when it joins the world: after a
   * move or a new shape, it leaves and joins again.
   */
  private refreshQueries(): void {
    if (this.motion !== 'static') return;
    this.havok.HP_World_RemoveBody(this.world.id, this.id);
    this.havok.HP_World_AddBody(this.world.id, this.id, false);
  }

  private setPresent(present: boolean): void {
    if (present === this.present) return;
    this.present = present;
    if (present) this.havok.HP_World_AddBody(this.world.id, this.id, false);
    else this.havok.HP_World_RemoveBody(this.world.id, this.id);
  }

  private applyMass(): void {
    if (this.motion === 'static') return;
    const given = this.givenMass,
      havok = this.havok;
    if (given)
      this.massProperties = [
        toHavok(given.centre),
        given.mass,
        // Havok's inertia is for a mass of 1, in Havok lengths.
        toHavok(given.inertia, SCALE ** 2 / given.mass),
        [0, 0, 0, 1],
      ];
    else {
      const [, shape] = havok.HP_Body_GetShape(this.id);
      [, this.massProperties] = havok.HP_Shape_BuildMassProperties(shape);
    }
    havok.HP_Body_SetMassProperties(this.id, this.massProperties);
  }

  /** Releases its Havok objects (the world calls it). */
  release(): void {
    this.setPresent(false);
    for (const collider of this.colliders) collider.release();
    this.colliders.length = 0;
    if (this.container) releaseShape(this.havok, this.container);
    this.havok.HP_Body_Release(this.id);
  }

  position(): XYZ {
    return fromHavok(this.havok.HP_Body_GetPosition(this.id)[1]);
  }
  rotation(): Rotation {
    const [x, y, z, w] = this.havok.HP_Body_GetOrientation(this.id)[1];
    return { x, y, z, w };
  }
  linearVelocity(): XYZ {
    return fromHavok(this.havok.HP_Body_GetLinearVelocity(this.id)[1]);
  }
  angularVelocity(): XYZ {
    return fromVector(this.havok.HP_Body_GetAngularVelocity(this.id)[1]);
  }
  setPosition(position: XYZ): void {
    this.havok.HP_Body_SetPosition(this.id, toHavok(position));
    this.wakeUp();
  }
  setRotation(rotation: Rotation): void {
    this.havok.HP_Body_SetOrientation(this.id, quaternion(rotation));
    this.wakeUp();
  }
  setLinearVelocity(velocity: XYZ): void {
    this.havok.HP_Body_SetLinearVelocity(this.id, toHavok(velocity));
    this.wakeUp();
  }
  setAngularVelocity(velocity: XYZ): void {
    this.havok.HP_Body_SetAngularVelocity(this.id, vector(velocity));
    this.wakeUp();
  }
  setLinearDamping(damping: number): void {
    this.havok.HP_Body_SetLinearDamping(this.id, damping);
  }
  setAngularDamping(damping: number): void {
    this.havok.HP_Body_SetAngularDamping(this.id, damping);
  }

  mass(): number {
    return this.massProperties?.[1] ?? 0;
  }
  inverseMass(): number {
    const mass = this.mass();
    return this.motion === 'dynamic' && mass > 0 ? 1 / mass : 0;
  }
  /** Its centre of mass in the world. */
  centreOfMass(): XYZ {
    const position = this.position(),
      offset = rotate(this.rotation(), fromHavok(this.massProperties?.[0] ?? [0, 0, 0]));
    return { x: position.x + offset.x, y: position.y + offset.y, z: position.z + offset.z };
  }
  /** The world velocity of its point at `point` (world). */
  velocityAt(point: XYZ): XYZ {
    const linear = this.linearVelocity(),
      angular = this.angularVelocity(),
      centre = this.centreOfMass(),
      armX = point.x - centre.x,
      armY = point.y - centre.y,
      armZ = point.z - centre.z;
    return {
      x: linear.x + angular.y * armZ - angular.z * armY,
      y: linear.y + angular.z * armX - angular.x * armZ,
      z: linear.z + angular.x * armY - angular.y * armX,
    };
  }
  /** Its inverse inertia tensor in the world applied to `value` (zero unless dynamic). */
  inverseInertiaTimes(value: XYZ): XYZ {
    const properties = this.massProperties;
    if (!properties || this.motion !== 'dynamic') return { x: 0, y: 0, z: 0 };
    const [, mass, inertia, [x, y, z, w]] = properties,
      frame = composeRotations(this.rotation(), { x, y, z, w }),
      local = rotate(inverseRotation(frame), value),
      inverse = (perUnitMass: number): number =>
        perUnitMass > 0 ? SCALE ** 2 / (perUnitMass * mass) : 0;
    return rotate(frame, {
      x: local.x * inverse(inertia[0]),
      y: local.y * inverse(inertia[1]),
      z: local.z * inverse(inertia[2]),
    });
  }

  /** An impulse (N·s) at `point` (world; its centre of mass by default), applied at once. */
  applyImpulse(impulse: XYZ, point: XYZ = this.centreOfMass()): void {
    if (this.motion !== 'dynamic') return;
    this.havok.HP_Body_ApplyImpulse(this.id, toHavok(point), toHavok(impulse));
  }
  applyAngularImpulse(impulse: XYZ): void {
    if (this.motion !== 'dynamic') return;
    this.havok.HP_Body_ApplyAngularImpulse(this.id, toHavok(impulse, SCALE ** 2));
  }
  // Forces and torques: `wake` false leaves a sleeping body asleep (a parked aircraft may doze
  // off while its gear still pushes), and a sleeping body's forces wait for it to wake.
  /** A force (N) at its centre of mass, until `resetForces`. */
  addForce(force: XYZ, wake = true): void {
    this.force.x += force.x;
    this.force.y += force.y;
    this.force.z += force.z;
    if (wake) this.wakeUp();
  }
  /** A force (N) at `point` (world), until `resetForces` and `resetTorques`. */
  addForceAtPoint(force: XYZ, point: XYZ, wake = true): void {
    const centre = this.centreOfMass(),
      armX = point.x - centre.x,
      armY = point.y - centre.y,
      armZ = point.z - centre.z;
    this.addForce(force, wake);
    this.addTorque(
      {
        x: armY * force.z - armZ * force.y,
        y: armZ * force.x - armX * force.z,
        z: armX * force.y - armY * force.x,
      },
      wake,
    );
  }
  /** A torque (N·m), until `resetTorques`. */
  addTorque(torque: XYZ, wake = true): void {
    this.torque.x += torque.x;
    this.torque.y += torque.y;
    this.torque.z += torque.z;
    if (wake) this.wakeUp();
  }
  resetForces(wake = true): void {
    this.force = { x: 0, y: 0, z: 0 };
    if (wake) this.wakeUp();
  }
  resetTorques(wake = true): void {
    this.torque = { x: 0, y: 0, z: 0 };
    if (wake) this.wakeUp();
  }
  /** Applies its forces and its weight over `deltaSeconds` (the world calls it before a step). */
  applyForces(deltaSeconds: number, gravity: XYZ): void {
    if (this.isSleeping()) return;
    const { force, torque } = this,
      weight = this.mass() * this.gravityFactor,
      x = force.x + gravity.x * weight,
      y = force.y + gravity.y * weight,
      z = force.z + gravity.z * weight;
    if (x || y || z)
      this.applyImpulse({ x: x * deltaSeconds, y: y * deltaSeconds, z: z * deltaSeconds });
    if (torque.x || torque.y || torque.z)
      this.applyAngularImpulse({
        x: torque.x * deltaSeconds,
        y: torque.y * deltaSeconds,
        z: torque.z * deltaSeconds,
      });
  }

  /** Moved by the game from now on (`moveTo`), or by the engine again. */
  setMotion(motion: MotionKind): void {
    if (motion === this.motion) return;
    this.motion = motion;
    this.havok.HP_Body_SetMotionType(this.id, this.world.motionType(motion));
    this.applyMass();
    this.wakeUp();
  }
  isKinematic(): boolean {
    return this.motion === 'kinematic';
  }
  /** A kinematic body reaches this pose at the end of the next step. */
  moveTo(position: XYZ, rotation: Rotation): void {
    this.target = [toHavok(position), quaternion(rotation)];
  }
  /**
   * Havok turns a target into the speed that reaches it in one ideal step and keeps that speed
   * afterwards: the world gives it the target once the step's length is known, and stops the
   * body when it is there (a kinematic body handed back to the engine would fly off with it).
   */
  reachTarget(): boolean {
    if (!this.target || this.motion !== 'kinematic') return ((this.target = null), false);
    this.havok.HP_Body_SetTargetQTransform(this.id, this.target);
    this.target = null;
    return true;
  }

  // A body that never sleeps on its own can still be put to sleep by the game: Havok ignores
  // that while it is always active, so it is handed to the engine until something wakes it.
  isSleeping(): boolean {
    const havok = this.havok;
    if (this.motion === 'static') return true;
    if (havok.HP_Body_GetActivationState(this.id)[1] === havok.ActivationState.INACTIVE)
      return true;
    this.stayAwake();
    return false;
  }
  /** A body the engine has just put to sleep is at rest: it keeps no speed for its waking. */
  settle(): void {
    const havok = this.havok;
    if (havok.HP_Body_GetActivationState(this.id)[1] !== havok.ActivationState.INACTIVE) return;
    const [, linear] = havok.HP_Body_GetLinearVelocity(this.id),
      [, angular] = havok.HP_Body_GetAngularVelocity(this.id);
    if (!linear.some(Boolean) && !angular.some(Boolean)) return;
    havok.HP_Body_SetLinearVelocity(this.id, [0, 0, 0]);
    havok.HP_Body_SetAngularVelocity(this.id, [0, 0, 0]);
    havok.HP_Body_SetActivationState(this.id, havok.ActivationState.INACTIVE);
  }
  sleep(): void {
    const havok = this.havok;
    if (this.motion === 'static') return;
    if (!this.canSleep) {
      havok.HP_Body_SetActivationControl(this.id, havok.ActivationControl.SIMULATION_CONTROLLED);
      this.dozing = true;
    }
    havok.HP_Body_SetActivationState(this.id, havok.ActivationState.INACTIVE);
  }
  wakeUp(): void {
    const havok = this.havok;
    if (this.motion === 'static') return;
    havok.HP_Body_SetActivationState(this.id, havok.ActivationState.ACTIVE);
    this.stayAwake();
  }
  private stayAwake(): void {
    if (!this.dozing) return;
    this.dozing = false;
    this.havok.HP_Body_SetActivationControl(this.id, this.havok.ActivationControl.ALWAYS_ACTIVE);
  }

  /** The edges of its colliders in the world, for the debug view. */
  edges(sink: (from: XYZ, to: XYZ) => void): void {
    if (!this.present) return;
    const havok = this.havok,
      [, shape] = havok.HP_Body_GetShape(this.id),
      [, geometry] = havok.HP_Shape_CreateDebugDisplayGeometry(shape),
      [, [verticesAddress, , trianglesAddress, triangleCount]] =
        havok.HP_DebugGeometry_GetInfo(geometry);
    const position = this.position(),
      rotation = this.rotation(),
      vertices = havok.HEAPF32,
      triangles = havok.HEAP32;
    const corner = (index: number): XYZ => {
      const first = verticesAddress / 4 + index * 3,
        local = rotate(
          rotation,
          fromHavok([vertices[first]!, vertices[first + 1]!, vertices[first + 2]!]),
        );
      return { x: position.x + local.x, y: position.y + local.y, z: position.z + local.z };
    };
    for (let triangleIndex = 0; triangleIndex < triangleCount; triangleIndex++) {
      const first = trianglesAddress / 4 + triangleIndex * 3,
        corners = [0, 1, 2].map((cornerIndex) => corner(triangles[first + cornerIndex]!));
      for (let edgeIndex = 0; edgeIndex < 3; edgeIndex++)
        sink(corners[edgeIndex]!, corners[(edgeIndex + 1) % 3]!);
    }
    havok.HP_DebugGeometry_Release(geometry);
  }
}

/** A world of bodies the engine steps, and the queries on its colliders. */
export class RigidWorld {
  readonly havok: Havok;
  readonly id: HP_WorldId;
  readonly bodies = new Map<bigint, RigidBody>();
  private joints: HP_ConstraintId[] = [];
  private collector: [bigint];
  private nextHandle = 1;
  private idealStep = 0;
  /** Applied by this world to its bodies, not by Havok (see the top of this file). */
  readonly gravity: XYZ;

  constructor(havok: Havok, gravity: XYZ) {
    this.havok = havok;
    this.gravity = gravity;
    [, this.id] = havok.HP_World_Create();
    havok.HP_World_SetGravity(this.id, [0, 0, 0]);
    [, this.collector] = havok.HP_QueryCollector_Create(QUERY_HITS);
  }

  motionType(motion: MotionKind) {
    const types = this.havok.MotionType;
    return motion === 'static'
      ? types.STATIC
      : motion === 'kinematic'
        ? types.KINEMATIC
        : types.DYNAMIC;
  }

  /** A body; it enters the simulation with its first collider. */
  createBody(options: BodyOptions = {}): RigidBody {
    const body = new RigidBody(this, options);
    this.bodies.set(body.id[0], body);
    return body;
  }

  removeBody(body: RigidBody): void {
    if (!this.bodies.delete(body.id[0])) return;
    body.release();
  }

  /** A collider on `body`, or alone as a fixed solid at `options.position`. */
  createCollider(options: ColliderOptions, body?: RigidBody): Collider {
    const owner =
      body ??
      this.createBody({ motion: 'static', position: options.position, rotation: options.rotation });
    const collider = new Collider(
      owner,
      body ? options : { ...options, position: ORIGIN, rotation: IDENTITY },
      this.nextHandle++,
    );
    owner.colliders.push(collider);
    owner.rebuildShape();
    return collider;
  }

  /** Removes a collider; a lone fixed solid goes with its body. */
  removeCollider(collider: Collider): void {
    const body = collider.body;
    if (body.colliders.length === 1 && body.motion === 'static') return this.removeBody(body);
    const index = body.colliders.indexOf(collider);
    if (index < 0) return;
    body.colliders.splice(index, 1);
    collider.release();
    body.rebuildShape();
  }

  /** Moves a lone collider (its fixed body) to a new pose. */
  placeCollider(collider: Collider, position: XYZ, rotation: Rotation = IDENTITY): void {
    collider.body.place(position, rotation);
  }

  /** Joins `child` to `parent` at a point given in each body's frame, without contacts between them. */
  createBallJoint(
    parent: RigidBody,
    child: RigidBody,
    pivotInParent: XYZ,
    pivotInChild: XYZ,
  ): void {
    const havok = this.havok,
      [, joint] = havok.HP_Constraint_Create();
    havok.HP_Constraint_SetParentBody(joint, parent.id);
    havok.HP_Constraint_SetChildBody(joint, child.id);
    havok.HP_Constraint_SetAnchorInParent(joint, toHavok(pivotInParent), [1, 0, 0], [0, 1, 0]);
    havok.HP_Constraint_SetAnchorInChild(joint, toHavok(pivotInChild), [1, 0, 0], [0, 1, 0]);
    for (const axis of [
      havok.ConstraintAxis.LINEAR_X,
      havok.ConstraintAxis.LINEAR_Y,
      havok.ConstraintAxis.LINEAR_Z,
    ])
      havok.HP_Constraint_SetAxisMode(joint, axis, havok.ConstraintAxisLimitMode.LOCKED);
    havok.HP_Constraint_SetCollisionsEnabled(joint, 0);
    havok.HP_Constraint_SetEnabled(joint, 1);
    this.joints.push(joint);
  }

  /** Advances the world by `deltaSeconds`: forces first, then the engine's step. */
  step(deltaSeconds: number): void {
    const havok = this.havok;
    if (deltaSeconds <= 0) return;
    // Havok integrates a step of another length than its ideal one poorly: keep them equal.
    if (deltaSeconds !== this.idealStep) {
      havok.HP_World_SetIdealStepTime(this.id, deltaSeconds);
      this.idealStep = deltaSeconds;
    }
    const moved: RigidBody[] = [];
    for (const body of this.bodies.values()) {
      if (body.motion === 'dynamic') body.applyForces(deltaSeconds, this.gravity);
      else if (body.reachTarget()) moved.push(body);
      body.impact = 0;
    }
    havok.HP_World_Step(this.id, deltaSeconds);
    for (const body of this.bodies.values()) if (body.motion === 'dynamic') body.settle();
    for (const body of moved) {
      havok.HP_Body_SetLinearVelocity(body.id, [0, 0, 0]);
      havok.HP_Body_SetAngularVelocity(body.id, [0, 0, 0]);
    }
    let [, event] = havok.HP_World_GetCollisionEvents(this.id);
    while (event) {
      const [, collision] = havok.HP_Event_AsCollision(event);
      const impulse = collision[3] / SCALE;
      for (const contact of [collision[1], collision[2]]) {
        const body = this.bodies.get(contact[0][0]);
        if (body && impulse > body.impact) body.impact = impulse;
      }
      // Its declaration says a number; it takes the world's id like every other call.
      event = havok.HP_World_GetNextCollisionEvent(this.id as unknown as number, event);
    }
  }

  /** The collider a query hit: its body's only collider, or the child shape Havok names. */
  private colliderOf(bodyId: bigint, shapeId: bigint): Collider | undefined {
    const body = this.bodies.get(bodyId);
    if (!body) return undefined;
    const enabled = body.colliders.filter((collider) => collider.enabled);
    return enabled.length === 1
      ? enabled[0]
      : enabled.find((collider) => collider.shapeId[0] === shapeId);
  }

  private passes(collider: Collider | undefined, filter: QueryFilter): collider is Collider {
    if (!collider || !collider.enabled) return false;
    if (filter.only && collider !== filter.only) return false;
    if (filter.excludeCollider === collider) return false;
    if (filter.excludeBody === collider.body) return false;
    return !filter.accepts || filter.accepts(collider);
  }

  private hitCount(): number {
    return this.havok.HP_QueryCollector_GetNumHits(this.collector)[1];
  }

  /** The nearest hit of a ray (unit `direction`) within `maxDistance`, or null. */
  castRay(
    origin: XYZ,
    direction: XYZ,
    maxDistance: number,
    filter: QueryFilter = {},
  ): RayHit | null {
    const havok = this.havok;
    // Havok's ray does not see the shape it starts in: `solid` hits it at 0, otherwise the ray
    // leaves it where a ray cast back from the far end meets it.
    const inside = this.projectPoint(origin, 0, filter);
    let exit: RayHit | null = null;
    if (inside?.inside) {
      if (filter.solid)
        return {
          distance: 0,
          point: origin,
          normal: { x: -direction.x, y: -direction.y, z: -direction.z },
          collider: inside.collider,
        };
      const far = {
          x: origin.x + direction.x * maxDistance,
          y: origin.y + direction.y * maxDistance,
          z: origin.z + direction.z * maxDistance,
        },
        back =
          !this.projectPoint(far, 0, { only: inside.collider })?.inside &&
          this.castRay(far, { x: -direction.x, y: -direction.y, z: -direction.z }, maxDistance, {
            only: inside.collider,
          });
      if (back) exit = { ...back, distance: maxDistance - back.distance };
    }
    havok.HP_World_CastRayWithCollector(this.id, this.collector, [
      toHavok(origin),
      toHavok({
        x: origin.x + direction.x * maxDistance,
        y: origin.y + direction.y * maxDistance,
        z: origin.z + direction.z * maxDistance,
      }),
      EVERYTHING,
      false,
      filter.excludeBody?.id ?? NO_BODY,
    ]);
    let best: RayHit | null = exit;
    for (let hitIndex = 0, count = this.hitCount(); hitIndex < count; hitIndex++) {
      const [, [fraction, contact]] = havok.HP_QueryCollector_GetCastRayResult(
        this.collector,
        hitIndex,
      );
      const distance = fraction * maxDistance;
      if (best && distance >= best.distance) continue;
      const collider = this.colliderOf(contact[0][0], contact[1][0]);
      if (!this.passes(collider, filter)) continue;
      best = { distance, point: fromHavok(contact[3]), normal: fromVector(contact[4]), collider };
    }
    return best;
  }

  /** The nearest collider surface within `maxDistance` of `point` (0 inside a solid), or null. */
  projectPoint(point: XYZ, maxDistance: number, filter: QueryFilter = {}): PointProjection | null {
    const havok = this.havok;
    havok.HP_World_PointProximityWithCollector(this.id, this.collector, [
      toHavok(point),
      maxDistance * SCALE,
      EVERYTHING,
      false,
      filter.excludeBody?.id ?? NO_BODY,
    ]);
    let best: PointProjection | null = null;
    for (let hitIndex = 0, count = this.hitCount(); hitIndex < count; hitIndex++) {
      const [, [distance, contact]] = havok.HP_QueryCollector_GetPointProximityResult(
        this.collector,
        hitIndex,
      );
      const clamped = Math.max(0, distance / SCALE);
      if (best && clamped >= best.distance) continue;
      const collider = this.colliderOf(contact[0][0], contact[1][0]);
      if (!this.passes(collider, filter)) continue;
      best = { distance: clamped, point: fromHavok(contact[3]), inside: distance < 0, collider };
    }
    return best;
  }

  /** The colliders that a shape at `position`, turned by `rotation`, overlaps (touching counts). */
  overlaps(
    shape: ShapeSpec,
    position: XYZ,
    rotation: Rotation = IDENTITY,
    filter: QueryFilter = {},
  ): Collider[] {
    const havok = this.havok,
      shapeId = buildShape(havok, shape);
    havok.HP_World_ShapeProximityWithCollector(this.id, this.collector, [
      shapeId,
      toHavok(position),
      quaternion(rotation),
      0,
      false,
      filter.excludeBody?.id ?? NO_BODY,
    ]);
    if (shape.kind !== 'built') releaseShape(havok, shapeId);
    const found: Collider[] = [];
    for (let hitIndex = 0, count = this.hitCount(); hitIndex < count; hitIndex++) {
      const [, [distance, , contact]] = havok.HP_QueryCollector_GetShapeProximityResult(
        this.collector,
        hitIndex,
      );
      if (distance > 0) continue;
      const collider = this.colliderOf(contact[0][0], contact[1][0]);
      if (this.passes(collider, filter) && !found.includes(collider)) found.push(collider);
    }
    return found;
  }

  /**
   * The first contact of `shape` (turned by `rotation`) swept from `from` to `to`, or null. A
   * shape that starts touching or inside a collider passes through it.
   */
  castShape(
    shape: ShapeSpec,
    rotation: Rotation,
    from: XYZ,
    to: XYZ,
    filter: QueryFilter = {},
  ): ShapeHit | null {
    const havok = this.havok,
      shapeId = buildShape(havok, shape);
    havok.HP_World_ShapeCastWithCollector(this.id, this.collector, [
      shapeId,
      quaternion(rotation),
      toHavok(from),
      toHavok(to),
      false,
      filter.excludeBody?.id ?? NO_BODY,
    ]);
    if (shape.kind !== 'built') releaseShape(havok, shapeId);
    let best: ShapeHit | null = null;
    for (let hitIndex = 0, count = this.hitCount(); hitIndex < count; hitIndex++) {
      const [, [fraction, , contact]] = havok.HP_QueryCollector_GetShapeCastResult(
        this.collector,
        hitIndex,
      );
      if (best && fraction >= best.fraction) continue;
      const collider = this.colliderOf(contact[0][0], contact[1][0]);
      if (!this.passes(collider, filter)) continue;
      best = { fraction, point: fromHavok(contact[3]), normal: fromVector(contact[4]), collider };
    }
    return best;
  }

  /** Frees every body, joint, and the world itself. */
  free(): void {
    for (const joint of this.joints) this.havok.HP_Constraint_Release(joint);
    this.joints = [];
    for (const body of [...this.bodies.values()]) this.removeBody(body);
    this.havok.HP_QueryCollector_Release(this.collector);
    this.havok.HP_World_Release(this.id);
  }
}
