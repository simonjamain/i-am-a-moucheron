import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { clamp } from '../../engine/clamp.ts';
import { lookRotation } from '../../engine/orientation.ts';
// Independent implementation of direction-based mouse aim and an aircraft instructor.
// Camera/aim separation inspired by https://github.com/brihernandez/MouseFlight .
// Aircraft forces and angular response remain in flight.ts.
/** Instructor gains (src/mechanics/flight/flight-tuning.rules.ts); every field defaults to 1 or its documented value. */
export interface MouseFlightTuning {
  bankStrength?: number;
  nearTargetBoost?: number;
  damping?: number;
  pitchResponse?: number;
  rollResponse?: number;
  yawResponse?: number;
}
export interface ControlCommand {
  pitch: number;
  roll: number;
  yaw: number;
}
export type FlightClickAction = 'fire' | 'capture' | null;

export function rotateMouseAim(
  direction: Vector3,
  cameraRotation: Quaternion,
  dx: number,
  dy: number,
  radiansPerCount: number,
): void {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
  const right = Vector3.Right().applyRotationQuaternionInPlace(cameraRotation);
  const up = Vector3.Up().applyRotationQuaternionInPlace(cameraRotation);
  direction
    .applyRotationQuaternionInPlace(
      Quaternion.RotationAxis(right, -clamp(dy, -200, 200) * radiansPerCount),
    )
    .applyRotationQuaternionInPlace(
      Quaternion.RotationAxis(up, -clamp(dx, -200, 200) * radiansPerCount),
    )
    .normalize();
}
export function mouseFlightControls(
  { q: orientation, omega, direction }: { q: Quaternion; omega: Vector3; direction: Vector3 },
  tuning: MouseFlightTuning = {},
): ControlCommand {
  const local = direction
    .normalizeToNew()
    .applyRotationQuaternionInPlace(Quaternion.Inverse(orientation));
  const yawError = Math.atan2(local.x, -local.z);
  const pitchError = Math.atan2(local.y, Math.max(0.05, -local.z));
  const right = Vector3.Right().applyRotationQuaternionInPlace(orientation);
  const up = Vector3.Up().applyRotationQuaternionInPlace(orientation);
  const bank = Math.atan2(-right.y, up.y);
  // Bank into horizontal turns; progressively prefer wings-level as the target aligns.
  // Do not change the quaternion here: these are ordinary control-surface commands.
  const desiredBank = clamp(yawError * 1.35 * (tuning.bankStrength ?? 1), -1.25, 1.25);
  const rollError = bank - desiredBank;
  // A bounded boost near zero compensates for the slow final phase of proportional control.
  const closeBoost = (error: number): number =>
    1 + ((tuning.nearTargetBoost ?? 1.4) - 1) * Math.exp(-Math.abs(error) / 0.22);
  const damping = tuning.damping ?? 1;
  return {
    pitch: clamp(
      pitchError * 2.8 * (tuning.pitchResponse ?? 1) * closeBoost(pitchError) -
        omega.x * 0.45 * damping,
      -1,
      1,
    ),
    roll: clamp(
      rollError * 1.8 * (tuning.rollResponse ?? 1) * closeBoost(rollError) -
        omega.z * 0.45 * damping,
      -1,
      1,
    ),
    yaw: clamp(
      yawError * 0.9 * (tuning.yawResponse ?? 1) * closeBoost(yawError) + omega.y * 0.35 * damping,
      -1,
      1,
    ),
  };
}
export function mouseCameraRotation(
  direction: Vector3,
  previous: Quaternion,
  deltaSeconds: number,
): Quaternion {
  // At the poles retain the rig's up direction instead of flipping the horizon.
  const up =
    Math.abs(direction.y) > 0.92
      ? Vector3.Up().applyRotationQuaternionInPlace(previous)
      : Vector3.Up();
  const target = lookRotation(direction, up);
  Quaternion.SlerpToRef(previous, target, 1 - Math.exp(-6 * Math.max(0, deltaSeconds)), previous);
  return previous.normalize();
}

// Keep pointer decisions independent from DOM state and pointer-lock side effects.
export function flightClickAction(
  event: Pick<PointerEvent, 'button' | 'pointerType'>,
  { active, locked }: { active: boolean; locked: boolean },
): FlightClickAction {
  if (!active || event.button !== 0 || event.pointerType !== 'mouse') return null;
  return locked ? 'fire' : 'capture';
}
