// The running gear of a vehicle model, from how it moves (the fleet view passes the driven
// vehicle's own speed or the received one): steered wheels and a trailer's, tracks riding the
// terrain, skid-steered wheels. Each model hands over its parts and their measures in its
// metadata. Rendering only. Wheel nodes are in model units, forward is -z; their angles turn
// yaw then spin ('YXZ').
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { SolidProbe } from '../../../engine/physics/solid-query.ts';
import { ACTOR_UNIT } from '../../../common/scale.ts';
import { VEHICLE_PROFILES, vehicleUnit } from '../../../catalog/vehicles.ts';
import { eulerRotation, nodeData, orientationOf } from '../../../engine/render/scene-nodes.ts';
import {
  ackermannAngle,
  trackGroundMotion,
  wheelPose,
  type DrivenWheelMotion,
  type GroundMotion,
  type WheelOptions,
} from '../wheel-kinematics.rules.ts';

/** Steered wheels (the truck's), with a towed trailer's: model units, as its model sets them. */
export interface SteeredWheels {
  wheels: TransformNode[];
  /** Model z of the steering pivot, wheelbase and wheel radius. */
  pivotZ: number;
  wheelbase: number;
  radius: number;
  trailer?: { wheels: TransformNode[]; radius: number };
}
export interface GearMotion {
  velocity: Vector3;
  /** Front wheel lock of a steered vehicle (the truck). */
  steer: number;
  trailerAngle: number;
  trailerPitch: number;
}

const TURN = 2 * Math.PI;
const frontOf = (wheels: readonly TransformNode[]): number =>
  Math.min(...wheels.map((wheel) => wheel.position.z));

// Castor 6×6: rolling without slipping, the front axle steers with the yaw rate.
function animateCastorWheels(
  wheels: readonly TransformNode[],
  motion: GroundMotion,
  options: WheelOptions,
  deltaSeconds: number,
): void {
  const frontZ = frontOf(wheels);
  for (const axle of wheels) {
    const { spin, steer } = wheelPose(
      { x: axle.position.x, z: axle.position.z },
      motion,
      { ...options, frontZ },
      deltaSeconds,
    );
    const rotation = eulerRotation(axle);
    rotation.x = (rotation.x + spin) % TURN;
    rotation.y = steer;
  }
}

// The front wheels take the driver's lock (Ackermann), eased towards the 20 Hz network value.
function animateDrivenWheels(
  wheels: readonly TransformNode[],
  { steer, forwardSpeed, yawRate }: DrivenWheelMotion,
  {
    scale,
    pivotZ,
    wheelbase,
    radius,
  }: { scale: number; pivotZ: number; wheelbase: number; radius: number },
  deltaSeconds: number,
): void {
  const frontZ = frontOf(wheels);
  for (const axle of wheels) {
    const front = Math.abs(axle.position.z - frontZ) < 1e-6;
    const target = front
      ? ackermannAngle(steer, { x: axle.position.x, z: axle.position.z }, pivotZ, wheelbase)
      : 0;
    const rotation = eulerRotation(axle);
    const rotationY = Math.abs(rotation.y - target) < 1e-4 ? target : rotation.y;
    rotation.y = rotationY + (target - rotationY) * Math.min(1, deltaSeconds * 30);
    const ground = forwardSpeed + yawRate * axle.position.x * scale;
    rotation.x = (rotation.x + (-ground / (radius * scale)) * deltaSeconds) % TURN;
  }
}

// Wheels that only roll (a trailer's): spin from the speed along their own heading.
function animateRollingWheels(
  wheels: readonly TransformNode[],
  forwardSpeed: number,
  { scale, radius }: { scale: number; radius: number },
  deltaSeconds: number,
): void {
  const spin = (-forwardSpeed / (radius * scale)) * deltaSeconds;
  for (const axle of wheels) {
    const rotation = eulerRotation(axle);
    rotation.x = (rotation.x + spin) % TURN;
  }
}

// A tracked vehicle: every road wheel, idler and sprocket turns with the speed of its own
// track, forward speed plus the yaw rate times its lateral offset (the outer track runs faster
// in a turn, the two run in opposite directions in a pivot). Each node carries its radius in
// model units in its metadata.
function animateTrackedWheels(
  wheels: readonly TransformNode[],
  { forwardSpeed, yawRate }: GroundMotion,
  scale: number,
  deltaSeconds: number,
): void {
  for (const wheel of wheels) {
    const ground = forwardSpeed + yawRate * wheel.position.x * scale;
    const radius = (wheel.metadata?.radius as number | undefined) ?? 0.28;
    const rotation = eulerRotation(wheel);
    rotation.x = (rotation.x + (-ground / (radius * scale)) * deltaSeconds) % TURN;
  }
}

export function animateRunningGear(
  // The model's parts are found in its metadata, set by each vehicle's model builder.
  model: TransformNode,
  type: string,
  motion: GearMotion,
  solids: SolidProbe | null,
  deltaSeconds: number,
): void {
  const parts = nodeData(model);
  if (parts.trailer) eulerRotation(parts.trailer).set(motion.trailerPitch, motion.trailerAngle, 0);
  const forward = new Vector3(0, 0, -1).applyRotationQuaternionInPlace(orientationOf(model));
  const ground = (): GroundMotion =>
    trackGroundMotion(
      (parts.wheelMemory ??= {}),
      Math.atan2(-forward.x, -forward.z),
      Vector3.Dot(motion.velocity, forward),
      deltaSeconds,
    );
  const steered: SteeredWheels | undefined = parts.steeredWheels;
  if (steered) {
    const motionOnGround = ground();
    animateDrivenWheels(
      steered.wheels,
      { steer: motion.steer, ...motionOnGround },
      {
        scale: ACTOR_UNIT,
        pivotZ: steered.pivotZ,
        wheelbase: steered.wheelbase,
        radius: steered.radius,
      },
      deltaSeconds,
    );
    if (steered.trailer)
      animateRollingWheels(
        steered.trailer.wheels,
        motionOnGround.forwardSpeed * Math.cos(motion.trailerAngle),
        { scale: ACTOR_UNIT, radius: steered.trailer.radius },
        deltaSeconds,
      );
  }
  parts.rideTerrain?.(solids, deltaSeconds);
  if (parts.runningGear)
    animateTrackedWheels(parts.runningGear, ground(), vehicleUnit(type), deltaSeconds);
  if (parts.wheels && !parts.fixedWheels)
    animateCastorWheels(
      parts.wheels,
      ground(),
      { scale: ACTOR_UNIT, turnRate: VEHICLE_PROFILES[type]?.wheels?.turnRate ?? 1 },
      deltaSeconds,
    );
}
