import type * as THREE from 'three/webgpu';
import type { Three } from '../../common/types.ts';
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
  THREE: Three,
  direction: THREE.Vector3,
  cameraQ: THREE.Quaternion,
  dx: number,
  dy: number,
  sensitivity = 0.0026,
): void {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cameraQ);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cameraQ);
  direction
    .applyAxisAngle(right, -THREE.MathUtils.clamp(dy, -200, 200) * sensitivity)
    .applyAxisAngle(up, -THREE.MathUtils.clamp(dx, -200, 200) * sensitivity)
    .normalize();
}
export function mouseFlightControls(
  THREE: Three,
  {
    q: orientation,
    omega,
    direction,
  }: { q: THREE.Quaternion; omega: THREE.Vector3; direction: THREE.Vector3 },
  tuning: MouseFlightTuning = {},
): ControlCommand {
  const local = direction.clone().normalize().applyQuaternion(orientation.clone().invert());
  const yawError = Math.atan2(local.x, -local.z);
  const pitchError = Math.atan2(local.y, Math.max(0.05, -local.z));
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(orientation);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(orientation);
  const bank = Math.atan2(-right.y, up.y);
  // Bank into horizontal turns; progressively prefer wings-level as the target aligns.
  // Do not change the quaternion here: these are ordinary control-surface commands.
  const desiredBank = THREE.MathUtils.clamp(
    yawError * 1.35 * (tuning.bankStrength ?? 1),
    -1.25,
    1.25,
  );
  const rollError = bank - desiredBank;
  // A bounded boost near zero compensates for the slow final phase of proportional control.
  const closeBoost = (error: number): number =>
    1 + ((tuning.nearTargetBoost ?? 1.4) - 1) * Math.exp(-Math.abs(error) / 0.22);
  const damping = tuning.damping ?? 1;
  return {
    pitch: THREE.MathUtils.clamp(
      pitchError * 2.8 * (tuning.pitchResponse ?? 1) * closeBoost(pitchError) -
        omega.x * 0.45 * damping,
      -1,
      1,
    ),
    roll: THREE.MathUtils.clamp(
      rollError * 1.8 * (tuning.rollResponse ?? 1) * closeBoost(rollError) -
        omega.z * 0.45 * damping,
      -1,
      1,
    ),
    yaw: THREE.MathUtils.clamp(
      yawError * 0.9 * (tuning.yawResponse ?? 1) * closeBoost(yawError) + omega.y * 0.35 * damping,
      -1,
      1,
    ),
  };
}
export function mouseCameraRotation(
  THREE: Three,
  direction: THREE.Vector3,
  previous: THREE.Quaternion,
  deltaSeconds: number,
): THREE.Quaternion {
  // At the poles retain the rig's up direction instead of flipping the horizon.
  const up =
    Math.abs(direction.y) > 0.92
      ? new THREE.Vector3(0, 1, 0).applyQuaternion(previous)
      : new THREE.Vector3(0, 1, 0);
  const matrix = new THREE.Matrix4().lookAt(new THREE.Vector3(), direction, up);
  const target = new THREE.Quaternion().setFromRotationMatrix(matrix);
  return previous.slerp(target, 1 - Math.exp(-6 * Math.max(0, deltaSeconds))).normalize();
}

// Keep pointer decisions independent from DOM state and pointer-lock side effects.
export function flightClickAction(
  event: Pick<PointerEvent, 'button' | 'pointerType'>,
  { active, locked }: { active: boolean; locked: boolean },
): FlightClickAction {
  if (!active || event.button !== 0 || event.pointerType !== 'mouse') return null;
  return locked ? 'fire' : 'capture';
}
