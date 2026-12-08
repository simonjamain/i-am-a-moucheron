import type { VehicleProfile } from '../vehicle/vehicle-profile.components.ts';
import { scale } from '../../engine/vector.ts';
import { clamp } from '../../engine/clamp.ts';
import type { RigidBody } from '@dimforge/rapier3d-compat';
import { ACTOR_UNIT, MAP } from '../../common/scale.ts';
import { VEHICLES } from '../../catalog/vehicles.ts';
import { AIRCRAFT_GEOMETRY } from './aircraft-geometry.data.ts';
import { LAYOUT_ROOM } from '../../world/office/office-layouts.rules.ts';
import { OFFICE_CEILING as SKY_FLOOR } from '../walking/arena-frame.rules.ts';
import {
  DEBUG_COLORS,
  arrow,
  cross,
  drawColliders,
  type DebugRig,
  type DebugSink,
} from '../../engine/physics/physics-debug.ts';
import {
  GRAVITY,
  PhysicsWorld,
  rotate,
  toPhysics,
  toWorld,
  type Rapier,
  type Solid,
} from '../../engine/physics/physics-world.ts';

// An aircraft as a Rapier rigid body, flown with forces: lift and drag from the angle
// of attack (with a real stall), thrust, weathercock stability, and a landing gear on
// ray-cast springs (the same technique as the tank's suspension). Pilot commands are
// the pitch / roll / yaw of src/mechanics/flight/mouse-flight.rules.ts (the mouse "instructor") or the keys.
//
// Method after the arcade flight models used in games (vazgriz/FlightSim: lift and
// induced drag from an angle-of-attack curve, steering as a target angular rate;
// brihernandez/MouseFlight: direction-based mouse aim). Details: docs/plane-physics.md.
//
// Scale. The dynamics are written in "reference metres" (what the old stepFlight used:
// a biplane stalls at 17 m/s and tops at 52 m/s, whatever the miniature ratio) and
// converted to the physics world, where a reference metre is REFERENCE_METRE physics metres. Lengths,
// speeds and accelerations all scale by REFERENCE_METRE; time and gravity-in-reference-metres do not,
// so the manoeuvres keep their timing.
export const REFERENCE_METRE = toPhysics(MAP.metres(1));

/** Speed change (reference m/s) of a single contact from which the aircraft is destroyed. */
export const PLANE_CRASH_IMPACT = 16;

export interface PlaneParams {
  /** Speed (m/s) at which full lift balances weight at the stall angle. */
  stallSpeed: number;
  /** Stall angle of attack (rad) and the lift slope below it (per rad). */
  stallAngle: number;
  liftSlope: number;
  /** Zero-lift angle of attack, negative: the wing is set at an incidence, so a level
   * aircraft at cruise speed needs no stick (rad, added to the angle of attack). */
  zeroLift: number;
  /** Drag coefficient at zero lift and the induced-drag factor (CD = CD0 + k CL²). */
  dragZero: number;
  inducedDrag: number;
  /** Static thrust acceleration (m/s²) at full throttle; it fades towards `thrustLimit`. */
  thrust: number;
  thrustLimit: number;
  /** Mass in physics kilograms (only matters for contacts: forces are scaled by it). */
  mass: number;
}
export const PLANE_PARAMS: Readonly<PlaneParams> = Object.freeze({
  stallSpeed: 17,
  stallAngle: 0.3,
  liftSlope: 4.5,
  zeroLift: 0.055,
  dragZero: 0.02,
  inducedDrag: 0.07,
  thrust: 3.2,
  thrustLimit: 70,
  mass: 50,
});

/** The state this rig reads and writes (world units, like the other rigs). */
export interface PlaneState {
  p: number[];
  q: number[];
  v: number[];
  /** Angular velocity (rad/s, world frame). */
  omega?: number[];
  hp: number;
  gas?: number;
  landed?: boolean;
  /** Set by the rig: the strongest impact of the step, in reference m/s of speed change. */
  impact?: number;
  fuelAvailable?: boolean;
}
export interface PlaneControls {
  pitch: number;
  roll: number;
  yaw: number;
}

// Lift coefficient against angle of attack: linear up to the stall, then a drop to a
// plate-like curve (the wing keeps some lift, far less than before).
export function liftCoefficient(alpha: number, params: PlaneParams = PLANE_PARAMS): number {
  const effective = alpha + params.zeroLift,
    magnitude = Math.abs(effective),
    sign = Math.sign(effective) || 1,
    max = params.liftSlope * params.stallAngle;
  if (magnitude <= params.stallAngle) return params.liftSlope * effective;
  const post = 0.55 * max * Math.abs(Math.sin(2 * Math.min(magnitude, Math.PI / 2))) * 1.25;
  const blend = Math.min(1, (magnitude - params.stallAngle) / 0.12);
  return sign * (max + (Math.min(post, max) - max) * blend);
}
export function dragCoefficient(alpha: number, params: PlaneParams = PLANE_PARAMS): number {
  const cl = liftCoefficient(alpha, params),
    sine = Math.sin(alpha + params.zeroLift);
  const stalled = Math.min(
    1,
    Math.max(0, (Math.abs(alpha + params.zeroLift) - params.stallAngle) / 0.2),
  );
  return params.dragZero + params.inducedDrag * cl * cl + 0.9 * sine * sine * stalled;
}

// Control authority per axis, from the air over the surfaces (quadratic: a surface at
// half speed has a quarter of the force). With no airspeed there is none: on the ground
// with the engine off the stick does nothing. The propeller blows air over the tail, so
// elevator and rudder keep a little authority with power on; the ailerons only feel the
// wings' airspeed. Very high speed stiffens the controls a little (as the old step did).
export interface ControlAuthority {
  pitch: number;
  roll: number;
  yaw: number;
}
export const PROPWASH = 14; // m/s of air at full throttle, standing still
export function controlAuthority(
  speed: number,
  gas: number,
  engine: boolean,
  profile?: Partial<VehicleProfile> | null,
  params: PlaneParams = PLANE_PARAMS,
): ControlAuthority {
  const reference = profile?.authoritySpeed ?? 13;
  const wash = engine
    ? PROPWASH * clamp(gas, 0, 1) * Math.max(0, 1 - (speed / params.thrustLimit) ** 2)
    : 0;
  const tail = Math.hypot(speed, wash);
  const stiff = clamp(38 / Math.max(speed, 38), 0.55, 1);
  const surface = (flow: number, full: number): number => clamp(flow / full, 0, 1) ** 2 * stiff;
  return {
    pitch: surface(tail, reference * 1.5),
    yaw: surface(tail, reference * 1.5),
    roll: surface(speed, reference * 2),
  };
}

interface Gear {
  /** Mount point of the spring in the body frame (reference metres). */
  x: number;
  y: number;
  z: number;
  /** Length of the ray (the spring fully extended) and the static compression, in
   * reference metres: the travel is `rest`, the aircraft sits `sag` lower at rest. */
  rest: number;
  sag: number;
  /** Share of the weight it carries at rest, and its sideways grip. */
  share: number;
  grip: number;
}
/** Reference metres per model unit: one model unit is ACTOR_UNIT world metres. */
export const MODEL_TO_REFERENCE = ACTOR_UNIT / MAP.metres(1);

// The aircraft, from their models (src/mechanics/flight/aircraft-geometry.data.ts, measured on the meshes by
// scripts/measure-aircraft.mjs; model units, x to the right, y up, the nose towards -z).
// The main wheels stand on the model's wheel hubs, the tail rests where the model's tail
// does, the centre of mass is behind the wheels (a fifth of the weight on the tail).
export interface PlaneSpec {
  type: string;
  params: PlaneParams;
  gears: readonly Gear[];
  /** Colliders of the airframe: centre and half extents in reference metres. */
  parts: readonly { name: string; half: number[]; at: number[] }[];
  /** Centre of mass, reference metres. */
  com: readonly number[];
  /** Span, length and height of the airframe (reference metres): inertia. */
  size: { span: number; length: number; height: number };
  /** Static compression of the main springs (reference metres): a parked aircraft's
   * wheels ride this much higher than when the springs are extended. */
  sag: number;
  /** Main wheel radius (model units), to spin them. */
  wheelRadius: number;
}
// The fighter's gear, as flown and approved with PLANE_PARAMS (`approvedFlight`).
const APPROVED_GEAR = { rest: 1.2, sag: 0.14 };
/** The aircraft flown by the physics engine: neither rolling nor rotorcraft (those keep their own step). */
export const PLANE_TYPES: ReadonlySet<string> = new Set(
  Object.entries(VEHICLES as Readonly<Record<string, VehicleProfile>>)
    .filter(([, profile]) => !profile.wheels && !profile.helicopter)
    .map(([type]) => type),
);
const specs = new Map<string, PlaneSpec>();
export function planeSpec(type: string): PlaneSpec {
  let spec = specs.get(type);
  if (spec) return spec;
  const geometry = AIRCRAFT_GEOMETRY[type],
    profile = (VEHICLES as unknown as Record<string, VehicleProfile | undefined>)[type];
  if (!geometry || !profile) throw Error('No plane physics for ' + type);
  const ground = geometry.ground,
    fixed = !!profile.approvedFlight;
  const rest = fixed ? APPROVED_GEAR.rest : 0.615 * -ground * MODEL_TO_REFERENCE,
    sag = fixed ? APPROVED_GEAR.sag : 0.0718 * -ground * MODEL_TO_REFERENCE;
  const [left, right] = geometry.wheels;
  const x = (Math.abs(left.x) + Math.abs(right.x)) / 2,
    z = (left.z + right.z) / 2;
  const gears: Gear[] = [
    {
      x: -x * MODEL_TO_REFERENCE,
      y: ground * MODEL_TO_REFERENCE + rest,
      z: z * MODEL_TO_REFERENCE,
      rest,
      sag,
      share: 0.4,
      grip: 1,
    },
    {
      x: x * MODEL_TO_REFERENCE,
      y: ground * MODEL_TO_REFERENCE + rest,
      z: z * MODEL_TO_REFERENCE,
      rest,
      sag,
      share: 0.4,
      grip: 1,
    },
    // The tail wheel has half the travel of the mains.
    {
      x: 0,
      y: geometry.tail.y * MODEL_TO_REFERENCE + rest / 2,
      z: geometry.tail.z * MODEL_TO_REFERENCE,
      rest: rest / 2,
      sag: sag / 2,
      share: 0.2,
      grip: 0.15,
    },
  ];
  const maxSpeed = profile.maxSpeed ?? 52.5;
  const params: PlaneParams = fixed
    ? PLANE_PARAMS
    : {
        ...PLANE_PARAMS,
        stallSpeed: +((profile.stallFraction ?? 0.32) * maxSpeed).toFixed(1),
        thrustLimit: +(1.33 * maxSpeed).toFixed(1),
        // A stronger engine accelerates harder (the Spitfire's is nine times the biplane's).
        thrust: +(
          PLANE_PARAMS.thrust * Math.min(1.8, Math.max(1, Math.sqrt(profile.thrust / 7.4)))
        ).toFixed(2),
        mass: Math.round(50 * (profile.span / 10.4) ** 2),
      };
  spec = {
    type,
    params,
    gears,
    parts: geometry.boxes.map((box) => ({
      name: box.name,
      half: scale(box.half, MODEL_TO_REFERENCE),
      at: scale(box.at, MODEL_TO_REFERENCE),
    })),
    com: scale(geometry.com, MODEL_TO_REFERENCE),
    size: { span: profile.span, length: profile.length, height: 2.4 * (profile.span / 10.4) },
    sag,
    wheelRadius: (left.radius + right.radius) / 2,
  };
  specs.set(type, spec);
  return spec;
}

export class PlaneRig implements DebugRig {
  physics: PhysicsWorld;
  body: RigidBody;
  params: PlaneParams;
  spec: PlaneSpec;
  /** Angle of attack, sideslip and speed (reference units) at the last step. */
  alpha = 0;
  beta = 0;
  speed = 0;
  stall = 1;
  /** Compression of each gear spring at the last step (0 when in the air). */
  compression: number[];
  pose: { p: number[]; q: number[] } | null = null;
  /** What the debug view draws: forces in newtons (world frame) and the gear springs. */
  debug = {
    lift: [0, 0, 0],
    drag: [0, 0, 0],
    thrust: [0, 0, 0],
    gear: [] as { origin: number[]; end: number[]; hit: number[] | null; load: number[] }[],
  };
  private colliders: import('@dimforge/rapier3d-compat').Collider[] = [];

  /**
   * `physics`: a shared world (the server keeps all the parked aircraft of a room in one,
   * with the decor copied once); by default the rig has its own. `canSleep`: parked
   * aircraft let the engine put them to sleep; a flown one is pushed every step.
   */
  constructor(RAPIER: Rapier, type = 'fighter', physics?: PhysicsWorld, canSleep = false) {
    const spec = planeSpec(type),
      params = spec.params;
    this.spec = spec;
    this.params = params;
    this.compression = spec.gears.map(() => 0);
    this.physics = physics ?? new PhysicsWorld(RAPIER, { gravity: GRAVITY * REFERENCE_METRE });
    this.physics.addRoomWalls(LAYOUT_ROOM.x, LAYOUT_ROOM.z, SKY_FLOOR);
    const mass = params.mass,
      span = spec.size.span * REFERENCE_METRE,
      length = spec.size.length * REFERENCE_METRE,
      height = spec.size.height * REFERENCE_METRE;
    this.body = this.physics.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, 3 * REFERENCE_METRE, 0)
        .setCanSleep(canSleep)
        // In a shared world (gravity of the ground vehicles) the aircraft's own gravity is
        // GRAVITY in reference metres, that is GRAVITY·REFERENCE_METRE here.
        .setGravityScale((GRAVITY * REFERENCE_METRE) / this.physics.gravity)
        .setCcdEnabled(true)
        .setAdditionalMassProperties(
          mass,
          {
            x: spec.com[0] * REFERENCE_METRE,
            y: spec.com[1] * REFERENCE_METRE,
            z: spec.com[2] * REFERENCE_METRE,
          },
          {
            x: (mass * (height * height + length * length)) / 12,
            y: (mass * (span * span + length * length)) / 12,
            z: (mass * (span * span + height * height)) / 12,
          },
          { x: 0, y: 0, z: 0, w: 1 },
        ),
    );
    for (const part of spec.parts)
      this.colliders.push(
        this.physics.world.createCollider(
          RAPIER.ColliderDesc.cuboid(
            ...(scale(part.half, REFERENCE_METRE) as [number, number, number]),
          )
            .setTranslation(
              part.at[0] * REFERENCE_METRE,
              part.at[1] * REFERENCE_METRE,
              part.at[2] * REFERENCE_METRE,
            )
            .setDensity(0)
            .setFriction(0.5)
            .setRestitution(0.05),
          this.body,
        ),
      );
  }

  /** Puts the body where the game has the aircraft (a new flight, a teleport). */
  adopt(state: PlaneState): void {
    const position = state.p.map(toPhysics),
      last = this.pose;
    const orientation = state.q;
    if (
      last &&
      Math.hypot(position[0] - last.p[0], position[1] - last.p[1], position[2] - last.p[2]) <
        1e-3 &&
      Math.abs(
        orientation[0] * last.q[0] +
          orientation[1] * last.q[1] +
          orientation[2] * last.q[2] +
          orientation[3] * last.q[3],
      ) > 0.9999
    )
      return;
    this.body.setTranslation({ x: position[0], y: position[1], z: position[2] }, true);
    this.body.setRotation(
      { x: orientation[0], y: orientation[1], z: orientation[2], w: orientation[3] },
      true,
    );
    const velocity = state.v.map((x) => toPhysics(x));
    this.body.setLinvel({ x: velocity[0], y: velocity[1], z: velocity[2] }, true);
    const spin = state.omega ?? [0, 0, 0];
    this.body.setAngvel({ x: spin[0], y: spin[1], z: spin[2] }, true);
  }

  step(
    state: PlaneState,
    controls: PlaneControls,
    colliders: readonly Solid[],
    deltaSeconds: number,
    profile?: Partial<VehicleProfile> | null,
  ): void {
    this.adopt(state);
    this.physics.sync(colliders);
    const steps = Math.max(1, Math.ceil(deltaSeconds * 120)),
      stepSeconds = deltaSeconds / steps;
    let impact = 0,
      grounded = false;
    for (let stepIndex = 0; stepIndex < steps; stepIndex++) {
      grounded = this.forces(state, controls, stepSeconds, profile).grounded;
      this.physics.step(stepSeconds);
      impact = Math.max(impact, this.impact());
    }
    const position = this.body.translation(),
      rotation = this.body.rotation(),
      velocity = this.body.linvel(),
      spin = this.body.angvel();
    state.p = [toWorld(position.x), toWorld(position.y), toWorld(position.z)];
    state.q = [rotation.x, rotation.y, rotation.z, rotation.w];
    state.v = [toWorld(velocity.x), toWorld(velocity.y), toWorld(velocity.z)];
    state.omega = [spin.x, spin.y, spin.z];
    state.landed = grounded;
    state.impact = impact;
    this.pose = {
      p: [position.x, position.y, position.z],
      q: [rotation.x, rotation.y, rotation.z, rotation.w],
    };
  }

  /** Debug view (physics-debug.ts): colliders, gear springs and the main forces. */
  debugDraw(sink: DebugSink): void {
    const weight = this.params.mass * GRAVITY * REFERENCE_METRE,
      position = this.body.translation(),
      at = [position.x, position.y, position.z],
      arrowScale = 1 / weight;
    drawColliders(this.physics.world, [this.body], sink);
    for (const gear of this.debug.gear) {
      sink(gear.origin, gear.end, DEBUG_COLORS.rest);
      if (gear.hit) {
        sink(gear.origin, gear.hit, DEBUG_COLORS.compressed);
        cross(sink, gear.hit, 0.05, DEBUG_COLORS.contact);
        arrow(sink, gear.hit, gear.load, arrowScale, DEBUG_COLORS.load);
      }
    }
    arrow(sink, at, this.debug.lift, arrowScale, DEBUG_COLORS.lift);
    arrow(sink, at, this.debug.drag, arrowScale, DEBUG_COLORS.drag);
    arrow(sink, at, this.debug.thrust, arrowScale, DEBUG_COLORS.thrust);
    arrow(sink, at, [0, -weight, 0], arrowScale, DEBUG_COLORS.gravity);
    const velocity = this.body.linvel();
    arrow(sink, at, [velocity.x, velocity.y, velocity.z], 0.1, DEBUG_COLORS.velocity);
    cross(sink, at, 0.06, DEBUG_COLORS.centre);
  }

  /** Its single body. */
  get bodies(): RigidBody[] {
    return [this.body];
  }

  /** Lets the engine's own sleep (no push, no wake-up) take the parked aircraft. */
  get asleep(): boolean {
    return this.body.isSleeping();
  }

  /**
   * Applies this step's forces (aerodynamics, thrust, gear) and the pilot's rates; the
   * caller then steps the world. `parked`: nobody is aboard: no pilot, no engine, wheel
   * brakes on, and the engine may put the body to sleep (nothing is applied to a sleeper).
   */
  forces(
    state: PlaneState,
    controls: PlaneControls,
    deltaSeconds: number,
    profile?: Partial<VehicleProfile> | null,
    parked = false,
  ): { grounded: boolean } {
    const body = this.body,
      params = this.params,
      mass = params.mass;
    if (parked && body.isSleeping()) return { grounded: true };
    const rotation = body.rotation(),
      position = body.translation(),
      vp = body.linvel(),
      wp = body.angvel();
    const inverse = { x: -rotation.x, y: -rotation.y, z: -rotation.z, w: rotation.w };
    // Velocity in reference metres per second, in the body frame (x right, y up, -z ahead).
    const vRef = {
      x: vp.x / REFERENCE_METRE,
      y: vp.y / REFERENCE_METRE,
      z: vp.z / REFERENCE_METRE,
    };
    const local = rotate(inverse, vRef);
    const speed = Math.hypot(local.x, local.y, local.z);
    const gas = state.gas ?? 0,
      engine = state.fuelAvailable !== false && state.hp > 0;
    const wake = !parked; // a parked aircraft must be allowed to fall asleep
    body.resetForces(wake);
    body.resetTorques(wake);

    // Aerodynamics.
    this.speed = speed;
    let alpha = 0,
      beta = 0;
    const accel = { x: 0, y: 0, z: 0 }; // body frame, reference m/s² (gravity is the engine's)
    const liftA = { x: 0, y: 0, z: 0 },
      dragA = { x: 0, y: 0, z: 0 };
    if (speed > 0.5) {
      alpha = Math.atan2(-local.y, -local.z);
      beta = Math.atan2(local.x, -local.z);
      const dynamic =
        (GRAVITY * (speed / params.stallSpeed) ** 2) / (params.liftSlope * params.stallAngle);
      const cl = liftCoefficient(alpha, params),
        cd = dragCoefficient(alpha, params);
      // Lift is perpendicular to the flow in the symmetry plane; drag opposes the flow.
      const flat = Math.hypot(local.y, local.z) || 1,
        dy = local.y / flat,
        dz = local.z / flat;
      liftA.y = dynamic * cl * -dz;
      liftA.z = dynamic * cl * dy;
      dragA.x =
        ((-dynamic * local.x) / speed) * cd -
        dynamic * 0.9 * Math.sin(beta) * Math.abs(Math.cos(beta));
      dragA.y = ((-dynamic * local.y) / speed) * cd;
      dragA.z = ((-dynamic * local.z) / speed) * cd;
    }
    this.alpha = alpha;
    this.beta = beta;
    this.stall =
      1 -
      0.8 * Math.min(1, Math.max(0, (Math.abs(alpha + params.zeroLift) - params.stallAngle) / 0.2));
    // Thrust along the nose, fading with speed (a propeller).
    const thrust = engine
      ? params.thrust * gas * Math.max(0, 1 - (speed / params.thrustLimit) ** 2)
      : 0;
    accel.x = liftA.x + dragA.x;
    accel.y = liftA.y + dragA.y;
    accel.z = liftA.z + dragA.z - thrust;
    const worldAccel = rotate(rotation, accel);
    const asForce = (acceleration: { x: number; y: number; z: number }): number[] => {
      const turned = rotate(rotation, acceleration);
      return [
        turned.x * REFERENCE_METRE * mass,
        turned.y * REFERENCE_METRE * mass,
        turned.z * REFERENCE_METRE * mass,
      ];
    };
    this.debug.lift = asForce(liftA);
    this.debug.drag = asForce(dragA);
    this.debug.thrust = asForce({ x: 0, y: 0, z: -thrust });
    body.addForce(
      {
        x: worldAccel.x * REFERENCE_METRE * mass,
        y: worldAccel.y * REFERENCE_METRE * mass,
        z: worldAccel.z * REFERENCE_METRE * mass,
      },
      wake,
    );

    // Rotation: the pilot sets target rates, the air makes the aircraft point along its
    // flight path and drops the nose in a stall.
    const auth = controlAuthority(speed, gas, engine, profile, params),
      turn = profile?.turn ?? 1,
      response = 1 - Math.exp(-9 * deltaSeconds);
    const wl = rotate(inverse, wp);
    const q2 = Math.min(3, (speed / params.stallSpeed) ** 2);
    // On its wheels, the pitch and roll commands are set rates that would override the
    // gear springs: they only count once there is real speed to lift the tail or a wing.
    const onWheels = this.compression.some((compression) => compression > 0),
      lift = onWheels
        ? Math.min(1, Math.max(0, (speed - 0.5 * params.stallSpeed) / (0.4 * params.stallSpeed)))
        : 1;
    const target = {
      x: controls.pitch * 1.12 * auth.pitch * lift * turn,
      y: -controls.yaw * 0.8 * auth.yaw * turn,
      z: controls.roll * 2.25 * auth.roll * lift * turn,
    };
    // Angle-of-attack protection: with enough speed, pulling on the stick asks for the best
    // turn the wings can give, not for a nose rate the lift cannot follow (the nose would run
    // ahead of the flight path and stall at high speed). The pitch command fades out as the
    // angle nears the stall; it only stalls for want of speed, which lifts the protection.
    const incidence = alpha + params.zeroLift;
    if (target.x * incidence > 0) {
      const protection = Math.min(1, Math.max(0, (speed / params.stallSpeed - 1.2) / 0.6)),
        room = Math.min(
          1,
          Math.max(0, (0.9 * params.stallAngle - Math.abs(incidence)) / (0.3 * params.stallAngle)),
        );
      target.x *= 1 - protection * (1 - room);
    }
    // Standing on its wheels at low speed, pitch and roll are the gear's and gravity's
    // business (the aircraft settles onto its tail wheel): no rate is imposed on them.
    const settling = onWheels && lift === 0;
    let rx = settling ? wl.x : wl.x + (target.x - wl.x) * response,
      ry = wl.y + (target.y - wl.y) * response,
      rz = settling ? wl.z : wl.z + (target.z - wl.z) * response;
    rx += -2.2 * q2 * alpha * deltaSeconds;
    ry += -2.0 * q2 * beta * deltaSeconds;
    const effective = alpha + params.zeroLift;
    const over = Math.min(1, Math.max(0, (Math.abs(effective) - params.stallAngle) / 0.2));
    rx += -Math.sign(effective) * 2.5 * over * deltaSeconds;

    // Landing gear: a ray and a spring per wheel (static load = its share of the weight).
    const up = rotate(rotation, { x: 0, y: 1, z: 0 });
    const down = { x: -up.x, y: -up.y, z: -up.z };
    let grounded = false,
      mainsDown = 0;
    this.compression = this.compression.map(() => 0);
    this.debug.gear = [];
    this.spec.gears.forEach((gear, gearIndex) => {
      const mount = rotate(rotation, {
        x: gear.x * REFERENCE_METRE,
        y: gear.y * REFERENCE_METRE,
        z: gear.z * REFERENCE_METRE,
      });
      const origin = { x: position.x + mount.x, y: position.y + mount.y, z: position.z + mount.z };
      const hit = this.physics.world.castRayAndGetNormal(
        new this.physics.RAPIER.Ray(origin, down),
        gear.rest * REFERENCE_METRE,
        true,
        undefined,
        undefined,
        undefined,
        body,
      );
      const rayEnd = [
        origin.x + down.x * gear.rest * REFERENCE_METRE,
        origin.y + down.y * gear.rest * REFERENCE_METRE,
        origin.z + down.z * gear.rest * REFERENCE_METRE,
      ];
      const record = {
        origin: [origin.x, origin.y, origin.z],
        end: rayEnd,
        hit: null as number[] | null,
        load: [0, 0, 0],
      };
      this.debug.gear.push(record);
      if (!hit) return;
      const compression = (gear.rest * REFERENCE_METRE - hit.timeOfImpact) / REFERENCE_METRE; // reference metres
      if (compression <= 0) return;
      this.compression[gearIndex] = compression;
      const contact = {
        x: origin.x + down.x * hit.timeOfImpact,
        y: origin.y + down.y * hit.timeOfImpact,
        z: origin.z + down.z * hit.timeOfImpact,
      };
      const arm = {
        x: contact.x - position.x,
        y: contact.y - position.y,
        z: contact.z - position.z,
      };
      const point = {
        x: vp.x + wp.y * arm.z - wp.z * arm.y,
        y: vp.y + wp.z * arm.x - wp.x * arm.z,
        z: vp.z + wp.x * arm.y - wp.y * arm.x,
      };
      const nrm = hit.normal,
        rise = point.x * nrm.x + point.y * nrm.y + point.z * nrm.z; // m/s (physics)
      const stiffness =
        (gear.share * (mass * GRAVITY * REFERENCE_METRE)) / (gear.sag * REFERENCE_METRE); // N per physics metre
      const damping = 2 * 0.6 * Math.sqrt(stiffness * mass * gear.share);
      const load = Math.max(0, stiffness * compression * REFERENCE_METRE - damping * rise);
      // Wheel frame on the ground: along the nose, across.
      const fwd = rotate(rotation, { x: 0, y: 0, z: -1 });
      const dn = fwd.x * nrm.x + fwd.y * nrm.y + fwd.z * nrm.z;
      let fx = fwd.x - nrm.x * dn,
        fy = fwd.y - nrm.y * dn,
        fz = fwd.z - nrm.z * dn;
      const fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl;
      fy /= fl;
      fz /= fl;
      const ax = fy * nrm.z - fz * nrm.y,
        ay = fz * nrm.x - fx * nrm.z,
        az = fx * nrm.y - fy * nrm.x;
      const along = (point.x * fx + point.y * fy + point.z * fz) / REFERENCE_METRE,
        across = (point.x * ax + point.y * ay + point.z * az) / REFERENCE_METRE;
      // Parked: full brakes and a stiff friction curve, so that a slope does not make
      // the aircraft creep (it comes to rest, then the engine puts it to sleep).
      const braking = parked ? 1 : gas < 0.12 ? 0.55 : 0.02,
        soft = parked ? 0.05 : 1;
      const long = -load * braking * Math.tanh(along / (1.5 * soft)),
        side = -load * gear.grip * 0.9 * Math.tanh(across / (0.8 * soft));
      const push = {
        x: nrm.x * load + fx * long + ax * side,
        y: nrm.y * load + fy * long + ay * side,
        z: nrm.z * load + fz * long + az * side,
      };
      body.addForceAtPoint(push, contact, wake);
      record.hit = [contact.x, contact.y, contact.z];
      record.load = [push.x, push.y, push.z];
      grounded = true;
      if (gearIndex < 2) mainsDown++;
    });
    // A parked aircraft on its wheels is left to the engine; in the air its rates still
    // follow the aerodynamics (nose into the wind), without the pilot's targets.
    if (!parked || !grounded) body.setAngvel(rotate(rotation, { x: rx, y: ry, z: rz }), true);
    return { grounded: grounded && mainsDown > 0 };
  }

  /** Strongest contact impulse of the airframe (the gear is rays, not colliders). */
  impact(): number {
    let impulse = 0;
    for (const collider of this.colliders)
      this.physics.world.contactPairsWith(collider, (other) => {
        this.physics.world.contactPair(collider, other, (manifold) => {
          for (let contactIndex = 0; contactIndex < manifold.numContacts(); contactIndex++)
            impulse = Math.max(impulse, manifold.contactImpulse(contactIndex));
        });
      });
    return impulse / (this.params.mass * REFERENCE_METRE);
  }
}
