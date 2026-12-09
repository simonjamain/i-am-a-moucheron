// A ray-cast vehicle (docs/physics-engine.md): a rigid chassis held up by one ray and one spring
// per wheel, pushed by the wheels' grip. It follows Bullet's btRaycastVehicle, as Rapier's
// DynamicRayCastVehicleController did, so the rigs keep their tuning: springs push along the
// ground normal, the tyres' forward and side impulses share a friction circle, and a brake is
// the largest rolling impulse a wheel may give in a step.
import type { RigidBody, RigidWorld } from './rigid-world.ts';
import { axisRotation, rotate } from './rotation.ts';
import type { XYZ } from '../../common/types.ts';

const add = (first: XYZ, second: XYZ): XYZ => ({
  x: first.x + second.x,
  y: first.y + second.y,
  z: first.z + second.z,
});
const subtract = (first: XYZ, second: XYZ): XYZ => ({
  x: first.x - second.x,
  y: first.y - second.y,
  z: first.z - second.z,
});
const scale = (value: XYZ, factor: number): XYZ => ({
  x: value.x * factor,
  y: value.y * factor,
  z: value.z * factor,
});
const dot = (first: XYZ, second: XYZ): number =>
  first.x * second.x + first.y * second.y + first.z * second.z;
const cross = (first: XYZ, second: XYZ): XYZ => ({
  x: first.y * second.z - first.z * second.y,
  y: first.z * second.x - first.x * second.z,
  z: first.x * second.y - first.y * second.x,
});
const normalise = (value: XYZ): XYZ =>
  scale(value, 1 / (Math.hypot(value.x, value.y, value.z) || 1));

/** How hard a tyre's side grip lifts the chassis' outer side in a turn (Bullet's default). */
const ROLL_INFLUENCE = 0.1;
/** Forward impulse's share in the friction circle (Bullet's fwdFactor). */
const FORWARD_FACTOR = 0.5;
/**
 * Share of a contact's sliding that one step's side grip removes (Bullet's contactDamping): each
 * wheel corrects on its own, so the full correction from every wheel would overshoot.
 */
const SIDE_DAMPING = 0.2;

/** A wheel's mount and tuning, in the chassis' frame (physics metres). */
export interface WheelMount {
  /** Where the spring is fixed to the chassis. */
  connection: XYZ;
  /** Spring direction, down. */
  direction: XYZ;
  /** Axle direction, across. */
  axle: XYZ;
  restLength: number;
  radius: number;
}

/** A wheel's spring, tyre and controls. */
export class VehicleWheel {
  readonly connection: XYZ;
  readonly direction: XYZ;
  readonly axle: XYZ;
  readonly restLength: number;
  readonly radius: number;
  stiffness = 5.88;
  compressionDamping = 0.83;
  relaxationDamping = 0.88;
  maxTravel = 5;
  maxForce = 6000;
  /** Grip before sliding: the friction circle is spring force × Δt × this. */
  frictionSlip = 10.5;
  sideFrictionStiffness = 1;
  engineForce = 0;
  brake = 0;
  /** Turn about the spring, radians (positive turns left). */
  steering = 0;

  /** The last step's ray: in contact, where, the ground's normal, the spring's length. */
  inContact = false;
  contactPoint: XYZ = { x: 0, y: 0, z: 0 };
  contactNormal: XYZ = { x: 0, y: 1, z: 0 };
  suspensionLength: number;
  /** Spring force of the last step (N). */
  suspensionForce = 0;
  hardPoint: XYZ = { x: 0, y: 0, z: 0 };
  worldDirection: XYZ = { x: 0, y: -1, z: 0 };
  worldAxle: XYZ = { x: 1, y: 0, z: 0 };
  relativeVelocity = 0;
  inverseContactDotSuspension = 1;
  forwardImpulse = 0;
  sideImpulse = 0;
  forward: XYZ = { x: 0, y: 0, z: -1 };

  constructor(mount: WheelMount) {
    this.connection = mount.connection;
    this.direction = mount.direction;
    this.axle = mount.axle;
    this.restLength = mount.restLength;
    this.radius = mount.radius;
    this.suspensionLength = mount.restLength;
  }
}

/** The impulse denominator of `body` at `point` along `direction`: 1 / effective mass. */
function impulseDenominator(body: RigidBody, point: XYZ, direction: XYZ): number {
  const arm = subtract(point, body.centreOfMass()),
    turn = cross(body.inverseInertiaTimes(cross(arm, direction)), arm);
  return body.inverseMass() + dot(direction, turn);
}

export class RaycastVehicle {
  readonly wheels: VehicleWheel[] = [];
  /** Signed chassis speed (m/s, negative backwards) at the last update. */
  speed = 0;

  readonly world: RigidWorld;
  readonly chassis: RigidBody;
  constructor(world: RigidWorld, chassis: RigidBody) {
    this.world = world;
    this.chassis = chassis;
  }

  addWheel(mount: WheelMount): VehicleWheel {
    const wheel = new VehicleWheel(mount);
    this.wheels.push(wheel);
    return wheel;
  }

  private placeWheel(wheel: VehicleWheel): void {
    const chassis = this.chassis,
      position = chassis.position(),
      rotation = chassis.rotation();
    wheel.hardPoint = add(position, rotate(rotation, wheel.connection));
    wheel.worldDirection = rotate(rotation, wheel.direction);
    const up = scale(wheel.worldDirection, -1);
    wheel.worldAxle = rotate(
      axisRotation(up.x, up.y, up.z, wheel.steering),
      rotate(rotation, wheel.axle),
    );
  }

  private castWheel(wheel: VehicleWheel): void {
    const reach = wheel.restLength + wheel.radius,
      hit = this.world.castRay(wheel.hardPoint, wheel.worldDirection, reach, {
        solid: true,
        excludeBody: this.chassis,
      });
    if (!hit) {
      wheel.inContact = false;
      wheel.suspensionLength = wheel.restLength;
      wheel.relativeVelocity = 0;
      wheel.contactNormal = scale(wheel.worldDirection, -1);
      wheel.contactPoint = add(wheel.hardPoint, scale(wheel.worldDirection, reach));
      wheel.inverseContactDotSuspension = 1;
      return;
    }
    wheel.inContact = true;
    wheel.contactNormal = hit.normal;
    wheel.suspensionLength = Math.max(
      wheel.restLength - wheel.maxTravel,
      Math.min(wheel.restLength + wheel.maxTravel, hit.distance - wheel.radius),
    );
    wheel.contactPoint = add(wheel.hardPoint, scale(wheel.worldDirection, hit.distance));
    const denominator = dot(hit.normal, wheel.worldDirection),
      projectedVelocity = dot(hit.normal, this.chassis.velocityAt(wheel.contactPoint));
    if (denominator >= -0.1) {
      wheel.relativeVelocity = 0;
      wheel.inverseContactDotSuspension = 1 / 0.1;
    } else {
      const inverse = -1 / denominator;
      wheel.relativeVelocity = projectedVelocity * inverse;
      wheel.inverseContactDotSuspension = inverse;
    }
  }

  private springForces(): void {
    const mass = this.chassis.mass();
    for (const wheel of this.wheels) {
      if (!wheel.inContact) {
        wheel.suspensionForce = 0;
        continue;
      }
      let force =
        wheel.stiffness *
        (wheel.restLength - wheel.suspensionLength) *
        wheel.inverseContactDotSuspension;
      force -=
        (wheel.relativeVelocity < 0 ? wheel.compressionDamping : wheel.relaxationDamping) *
        wheel.relativeVelocity;
      wheel.suspensionForce = Math.max(0, force * mass);
    }
  }

  /** The side impulse that stops the chassis' sliding at `point` across `axle` (fixed ground). */
  private sideImpulseAt(point: XYZ, axle: XYZ): number {
    const chassis = this.chassis,
      arm = subtract(point, chassis.centreOfMass()),
      angular = cross(arm, axle),
      denominator = chassis.inverseMass() + dot(angular, chassis.inverseInertiaTimes(angular));
    return denominator > 0
      ? (-SIDE_DAMPING * dot(chassis.velocityAt(point), axle)) / denominator
      : 0;
  }

  private friction(deltaSeconds: number): void {
    const chassis = this.chassis;
    for (const wheel of this.wheels) {
      wheel.sideImpulse = 0;
      wheel.forwardImpulse = 0;
      if (!wheel.inContact) continue;
      const normal = wheel.contactNormal;
      wheel.worldAxle = normalise(
        subtract(wheel.worldAxle, scale(normal, dot(wheel.worldAxle, normal))),
      );
      wheel.forward = normalise(cross(normal, wheel.worldAxle));
      wheel.sideImpulse =
        this.sideImpulseAt(wheel.contactPoint, wheel.worldAxle) * wheel.sideFrictionStiffness;
    }
    let sliding = false;
    const onGround = this.wheels.filter((wheel) => wheel.inContact).length;
    const skids = this.wheels.map((wheel) => {
      if (!wheel.inContact) return 1;
      // A driven wheel pushes with its engine; otherwise rolling friction brings the contact to
      // rest, shared between the wheels on the ground and capped by the brake.
      if (wheel.engineForce !== 0) wheel.forwardImpulse = wheel.engineForce * deltaSeconds;
      else {
        const denominator = impulseDenominator(chassis, wheel.contactPoint, wheel.forward),
          rest =
            denominator > 0
              ? -dot(chassis.velocityAt(wheel.contactPoint), wheel.forward) / denominator / onGround
              : 0;
        wheel.forwardImpulse = Math.max(-wheel.brake, Math.min(wheel.brake, rest));
      }
      const grip = wheel.suspensionForce * deltaSeconds * wheel.frictionSlip,
        forward = wheel.forwardImpulse * FORWARD_FACTOR,
        squared = forward * forward + wheel.sideImpulse * wheel.sideImpulse;
      if (squared > grip * grip) {
        sliding = true;
        return grip / Math.sqrt(squared);
      }
      return 1;
    });
    if (sliding)
      this.wheels.forEach((wheel, wheelIndex) => {
        const skid = skids[wheelIndex]!;
        if (wheel.sideImpulse !== 0 && skid < 1) {
          wheel.forwardImpulse *= skid;
          wheel.sideImpulse *= skid;
        }
      });
    const up = rotate(chassis.rotation(), { x: 0, y: 1, z: 0 });
    for (const wheel of this.wheels) {
      if (!wheel.inContact) continue;
      if (wheel.forwardImpulse !== 0)
        chassis.applyImpulse(scale(wheel.forward, wheel.forwardImpulse), wheel.contactPoint);
      if (wheel.sideImpulse !== 0) {
        // The side grip acts nearer the centre of mass' height: a turn rolls the chassis less.
        const centre = chassis.centreOfMass();
        let arm = subtract(wheel.contactPoint, centre);
        arm = subtract(arm, scale(up, dot(up, arm) * (1 - ROLL_INFLUENCE)));
        chassis.applyImpulse(scale(wheel.worldAxle, wheel.sideImpulse), add(centre, arm));
      }
    }
  }

  /** Casts the wheels and applies the springs' and tyres' impulses for a step of `deltaSeconds`. */
  update(deltaSeconds: number): void {
    const chassis = this.chassis;
    for (const wheel of this.wheels) this.placeWheel(wheel);
    const velocity = chassis.linearVelocity(),
      forward = rotate(chassis.rotation(), { x: 0, y: 0, z: -1 });
    this.speed =
      Math.hypot(velocity.x, velocity.y, velocity.z) * (dot(forward, velocity) < 0 ? -1 : 1);
    for (const wheel of this.wheels) this.castWheel(wheel);
    this.springForces();
    for (const wheel of this.wheels) {
      const force = Math.min(wheel.suspensionForce, wheel.maxForce);
      if (wheel.inContact)
        chassis.applyImpulse(scale(wheel.contactNormal, force * deltaSeconds), wheel.contactPoint);
    }
    this.friction(deltaSeconds);
  }
}
