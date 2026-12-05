import { ACTOR_UNIT } from '../common/scale.ts';
import { add, addScaled, dot, normalize, rotate, scale, subtract } from '../engine/vector.ts';
import { PROJECTILES } from '../combat/projectiles.ts';
import { VEHICLE_ANCHORS } from './vehicle-anchors.ts';

/** Gunner aim: yaw (any angle, wrapped) and pitch (clamped to the turret range). */
export interface HeliAim {
  yaw: number;
  pitch: number;
}

export const HELI = Object.freeze({
  gunInterval: 1 / 15,
  gunDamage: PROJECTILES.mg.damage,
  maxTilt: Math.PI / 4,
  turretSpeed: Math.PI,
  descentSpeed: 30,
  minPitch: -1.45,
  maxPitch: 0,
  missileTurn: 1.2,
  // Keyboard turn rate (A/E) when no mouse direction steers (Castor volant vertical view).
  yawRate: 1.4,
});
export function clampHeliAim<A extends HeliAim>(aim: A): A {
  aim.yaw = Math.atan2(Math.sin(aim.yaw), Math.cos(aim.yaw));
  aim.pitch = Math.max(HELI.minPitch, Math.min(HELI.maxPitch, aim.pitch));
  return aim;
}
// Pending relative input is consumed once. Excess mouse motion is discarded,
// never carried as a target to chase after the pointer stops.
export function stepHeliAim(actual: HeliAim, pending: HeliAim, deltaSeconds: number): HeliAim {
  const yaw = pending.yaw - actual.yaw;
  const pitch = Math.max(HELI.minPitch, Math.min(HELI.maxPitch, pending.pitch)) - actual.pitch;
  const distance = Math.hypot(yaw, pitch);
  if (distance > 0) {
    const fraction = Math.min(1, (HELI.turretSpeed * Math.max(0, deltaSeconds)) / distance);
    actual.yaw += yaw * fraction;
    actual.pitch += pitch * fraction;
    clampHeliAim(actual);
  }
  Object.assign(pending, actual);
  return actual;
}
export function heliWeaponOrigin(
  vehicle: { state: { p: readonly number[]; q: readonly number[] } },
  weapon: string,
  side = 1,
): number[] {
  // Front of the H2's rocket pods and missile rails, mirrored for side -1.
  const [x, y, z] = VEHICLE_ANCHORS.helicopter[weapon === 'rocket' ? 'rocket' : 'missile'];
  const local = [side * x, y, z];
  return add(vehicle.state.p, rotate(vehicle.state.q, scale(local, ACTOR_UNIT)));
}
// Bounded turn towards the gunner's aim point; no target acquisition.
export function steerMissile(
  projectile: { p: readonly number[]; v: number[] },
  target: readonly number[],
  deltaSeconds: number,
): void {
  const speed = Math.hypot(...projectile.v),
    desired = subtract(target, projectile.p);
  if (Math.hypot(...desired) < 1e-10 || speed < 1e-10) return;
  const heading = scale(projectile.v, 1 / speed),
    wanted = normalize(desired);
  const cosine = Math.max(-1, Math.min(1, dot(heading, wanted))),
    angle = Math.acos(cosine),
    turn = Math.min(angle, HELI.missileTurn * deltaSeconds);
  if (angle < 1e-8) return;
  // The turn happens in the plane of the heading and the wanted direction.
  let sideways = addScaled(wanted, heading, -cosine);
  if (Math.hypot(...sideways) < 1e-9)
    sideways =
      Math.abs(heading[0]) < 0.9 ? [0, -heading[2], heading[1]] : [-heading[1], heading[0], 0];
  projectile.v = scale(
    addScaled(scale(heading, Math.cos(turn)), normalize(sideways), Math.sin(turn)),
    speed,
  );
}
