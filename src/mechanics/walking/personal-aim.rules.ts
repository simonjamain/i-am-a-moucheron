import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { XYZ } from '../../common/types.ts';
export interface ShoulderView {
  target: Vector3;
  offset: Vector3;
  eye: Vector3;
}

export function shoulderView(
  position: XYZ,
  yaw: number,
  pitch: number,
  distance: number,
  scale: number,
): ShoulderView {
  const right = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const target = new Vector3(position.x, position.y + 1.55 * scale, position.z).addInPlace(
    right.scaleInPlace(0.7 * scale),
  );
  const offset = new Vector3(
    Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    Math.cos(yaw) * Math.cos(pitch),
  ).scaleInPlace(distance * scale);
  return { target, offset, eye: target.add(offset) };
}
/** Third-person pivot height (scale units; the person is 1.8 tall) and floor margin. */
export const SHOULDER_HEIGHT = 1.85;
export const FLOOR_CLEARANCE = 0.3;
export const GROUND_VIEW_DISTANCE = { initial: 3.2, min: 3.2, max: 9 } as const;
export const GROUND_VIEW_PITCH = 0.14;
export interface ShoulderCamera extends ShoulderView {
  /** Unit vector the camera looks along (from the full, unclamped pitch). */
  forward: Vector3;
  /** True when the player looks above what the orbit can reach (camera at floor level). */
  tilted: boolean;
}
/**
 * Third-person camera that can look at the sky. The mouse pitch drives the view
 * direction; the camera orbits the shoulder pivot only down to the floor margin.
 * Below that the camera stays low and simply tilts up, instead of sinking into
 * the floor and being pushed against the character.
 */
export function shoulderCamera(
  position: XYZ,
  yaw: number,
  pitch: number,
  distance: number,
  scale: number,
): ShoulderCamera {
  const right = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const target = new Vector3(
    position.x,
    position.y + SHOULDER_HEIGHT * scale,
    position.z,
  ).addInPlace(right.scaleInPlace(0.7 * scale));
  const lowest = Math.asin(
    Math.max(-1, Math.min(1, (FLOOR_CLEARANCE - SHOULDER_HEIGHT) / Math.max(distance, 1e-6))),
  );
  const orbit = Math.max(pitch, lowest);
  const direction = (angle: number) =>
    new Vector3(Math.sin(yaw) * Math.cos(angle), Math.sin(angle), Math.cos(yaw) * Math.cos(angle));
  const offset = direction(orbit).scaleInPlace(distance * scale);
  return {
    target,
    offset,
    eye: target.add(offset),
    forward: direction(pitch).negateInPlace(),
    tilted: pitch < lowest,
  };
}
