// Castor 6×6 wheel kinematics (model units; the vehicle model is scaled by
// ACTOR_UNIT). Rolling without slipping: each wheel spins at its own ground
// speed, forward speed plus the yaw contribution of its lateral offset, so a
// pivot on the spot turns the left and right wheels in opposite directions.
export const CASTOR_WHEEL_RADIUS = 0.57;
export const CASTOR_MAX_STEER = 0.5;

/** A wheel's position on its vehicle. */
export interface Wheel {
  x: number;
  y: number;
  z: number;
}

const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

// Signed forward speed and yaw rate of a displayed model between two frames.
/** Per-model memory kept in the model's `wheelMemory` between frames. */
export interface WheelMemory {
  yaw?: number;
  yawRate?: number;
}
export interface GroundMotion {
  forwardSpeed: number;
  yawRate: number;
}
export interface WheelOptions {
  scale: number;
  turnRate: number;
}
export interface WheelPose {
  spin: number;
  steer: number;
}

export function trackGroundMotion(
  memory: WheelMemory,
  yaw: number,
  forwardSpeed: number,
  deltaSeconds: number,
): GroundMotion {
  const previous = memory.yaw;
  memory.yaw = yaw;
  if (previous === undefined || !(deltaSeconds > 0)) {
    memory.yawRate = 0;
    return { forwardSpeed, yawRate: 0 };
  }
  const measured = wrap(yaw - previous) / deltaSeconds;
  // Smooth network interpolation noise without delaying a stop for long.
  memory.yawRate =
    (memory.yawRate || 0) + (measured - (memory.yawRate || 0)) * Math.min(1, deltaSeconds * 15);
  if (Math.abs(memory.yawRate) < 1e-4) memory.yawRate = 0;
  return { forwardSpeed, yawRate: memory.yawRate };
}

// wheel: { x, z } in model units (forward is -z). Returns the spin increment
// around the axle (negative = rolling forward) and the steering angle.
export function wheelPose(
  wheel: { x: number; z: number },
  { forwardSpeed, yawRate }: GroundMotion,
  { scale, turnRate, frontZ }: WheelOptions & { frontZ: number },
  deltaSeconds: number,
): WheelPose {
  const groundSpeed = forwardSpeed + yawRate * wheel.x * scale;
  const spin = (-groundSpeed / (CASTOR_WHEEL_RADIUS * scale)) * deltaSeconds;
  const turn = turnRate > 0 ? Math.max(-1, Math.min(1, yawRate / turnRate)) : 0;
  const steeringDirection = forwardSpeed < -0.0001 ? -1 : 1;
  const steer = wheel.z <= frontZ ? turn * CASTOR_MAX_STEER * steeringDirection : 0;
  return { spin, steer };
}

// Ackermann geometry: the angle of a wheel (positive to the left) when the front axle is
// turned by `delta` on the centre line, so that every wheel rolls about one centre on the
// line of the axle at `pivotZ`. Any consistent unit; forward is -z.
export function ackermannAngle(
  delta: number,
  wheel: { x: number; z: number },
  pivotZ: number,
  wheelbase: number,
): number {
  if (Math.abs(delta) < 1e-6) return 0;
  const radius = wheelbase / Math.tan(delta); // signed: positive centre on the left
  return Math.atan((pivotZ - wheel.z) / (radius + wheel.x));
}

// The wheels of a vehicle whose driver turns the front axle (the anti-air truck): the front
// wheels take the angle the driver asked for, which exists even at a standstill and travels
// with the vehicle's state, so that other players see it too; the other axles are fixed.
// Every wheel spins with its ground speed (running-gear.view.ts).
export interface DrivenWheelMotion {
  /** Angle of the front wheels asked for (rad, positive to the left). */
  steer: number;
  forwardSpeed: number;
  yawRate: number;
}
