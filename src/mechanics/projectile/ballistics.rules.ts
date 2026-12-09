import { MAP, REFERENCE } from '../../common/scale.ts';
import { WALKER_FREEFALL_SPEED } from '../walking/walker-fall.rules.ts';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector.js';

/** A walker's vertical fall state (office metres, m/s). */
export interface FallingBody {
  y: number;
  vy: number;
  parachute?: boolean;
  grounded?: boolean;
}
// dv/dt = gravity - k |v| v. k = rho Cd A / (2m), in reference metres.
export const BALLISTICS = Object.freeze({ bullet: 0.0007, shell: 0.00015 });
export function stepBallisticVelocity(
  velocity: Vector3,
  deltaSeconds: number,
  shell = false,
  ratio: number = MAP.ratio,
): void {
  const drag = (shell ? BALLISTICS.shell : BALLISTICS.bullet) / ratio;
  velocity.y -= REFERENCE.gravity * ratio * deltaSeconds * 0.5;
  velocity.scaleInPlace(1 / (1 + drag * velocity.length() * deltaSeconds));
  velocity.y -= REFERENCE.gravity * ratio * deltaSeconds * 0.5;
}
export function toggleParachute(body: FallingBody | null | undefined): boolean {
  if (!body || body.grounded !== false) return false;
  // Opening needs a real fall: the descent of an ordinary jump never reaches this speed.
  if (!body.parachute && body.vy > -WALKER_FREEFALL_SPEED * MAP.ratio) return false;
  body.parachute = !body.parachute;
  return true;
}
