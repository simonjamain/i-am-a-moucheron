import { MAP, REFERENCE } from '../common/scale.ts';
import { WALKER_FREEFALL_SPEED } from '../engine/physics/field-physics.ts';
import type { Vector3 } from 'three';

/** Vertical fall state integrated by stepFall (office metres, m/s). */
export interface FallingBody {
  y: number;
  vy: number;
  parachute?: boolean;
  grounded?: boolean;
}
// dv/dt = gravity - k |v| v. k = rho Cd A / (2m), in reference metres.
export const BALLISTICS = Object.freeze({ bullet: 0.0007, shell: 0.00015 });
export const HUMAN_AERO = Object.freeze({
  mass: 80,
  density: 1.225,
  gravity: 9.81,
  terminal: 54,
  canopyTerminal: 5.5,
});
export function stepBallisticVelocity(
  velocity: Vector3,
  deltaSeconds: number,
  shell = false,
  ratio: number = MAP.ratio,
): void {
  const drag = (shell ? BALLISTICS.shell : BALLISTICS.bullet) / ratio;
  velocity.y -= REFERENCE.gravity * ratio * deltaSeconds * 0.5;
  velocity.multiplyScalar(1 / (1 + drag * velocity.length() * deltaSeconds));
  velocity.y -= REFERENCE.gravity * ratio * deltaSeconds * 0.5;
}
export function stepFall(body: FallingBody, deltaSeconds: number, ratio: number = MAP.ratio): void {
  const steps = Math.max(1, Math.ceil(deltaSeconds * 240)),
    stepSeconds = deltaSeconds / steps,
    gravity = HUMAN_AERO.gravity * ratio,
    vt = (body.parachute ? HUMAN_AERO.canopyTerminal : HUMAN_AERO.terminal) * ratio,
    drag = gravity / (vt * vt);
  for (let stepIndex = 0; stepIndex < steps; stepIndex++) {
    const previous = body.vy;
    let velocity = previous - (gravity * stepSeconds) / 2;
    velocity /= 1 + drag * Math.abs(velocity) * stepSeconds;
    velocity -= (gravity * stepSeconds) / 2;
    body.y += ((previous + velocity) * stepSeconds) / 2;
    body.vy = velocity;
  }
}
export function toggleParachute(body: FallingBody | null | undefined): boolean {
  if (!body || body.grounded !== false) return false;
  // Opening needs a real fall: the descent of an ordinary jump never reaches this speed.
  if (!body.parachute && body.vy > -WALKER_FREEFALL_SPEED * MAP.ratio) return false;
  body.parachute = !body.parachute;
  return true;
}
