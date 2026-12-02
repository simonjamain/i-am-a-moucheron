import { ACTOR_UNIT } from '../common/scale.ts';
import { PROJECTILES } from '../combat/projectiles.ts';
import { VEHICLE_ANCHORS } from './vehicle-anchors.ts';
import type { Vec3 } from '../common/types.ts';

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
export function rotateLocal(q: readonly number[], [x, y, z]: readonly number[]): Vec3 {
  const [qx, qy, qz, qw] = q,
    tx = 2 * (qy * z - qz * y),
    ty = 2 * (qz * x - qx * z),
    tz = 2 * (qx * y - qy * x);
  return [
    x + qw * tx + qy * tz - qz * ty,
    y + qw * ty + qz * tx - qx * tz,
    z + qw * tz + qx * ty - qy * tx,
  ];
}
export function heliWeaponOrigin(
  vehicle: { state: { p: readonly number[]; q: readonly number[] } },
  weapon: string,
  side = 1,
): number[] {
  // Front of the H2's rocket pods and missile rails, mirrored for side -1.
  const [x, y, z] = VEHICLE_ANCHORS.helicopter[weapon === 'rocket' ? 'rocket' : 'missile'];
  const local = [side * x, y, z];
  const offset = rotateLocal(
    vehicle.state.q,
    local.map((v) => v * ACTOR_UNIT),
  );
  return vehicle.state.p.map((v, i) => v + offset[i]);
}
// Bounded turn towards the gunner's aim point; no target acquisition.
export function steerMissile(
  projectile: { p: readonly number[]; v: number[] },
  target: readonly number[],
  deltaSeconds: number,
): void {
  const speed = Math.hypot(...projectile.v),
    desired = target.map((v, i) => v - projectile.p[i]);
  const n = Math.hypot(...desired);
  if (n < 1e-10 || speed < 1e-10) return;
  const a = projectile.v.map((v) => v / speed),
    b = desired.map((v) => v / n);
  const dot = Math.max(
      -1,
      Math.min(
        1,
        a.reduce((s, v, i) => s + v * b[i], 0),
      ),
    ),
    angle = Math.acos(dot),
    step = Math.min(angle, HELI.missileTurn * deltaSeconds);
  if (angle < 1e-8) return;
  let ortho = b.map((v, i) => v - a[i] * dot),
    length = Math.hypot(...ortho);
  if (length < 1e-9) {
    ortho = Math.abs(a[0]) < 0.9 ? [0, -a[2], a[1]] : [-a[1], a[0], 0];
    length = Math.hypot(...ortho);
  }
  projectile.v = a.map(
    (v, i) => (v * Math.cos(step) + (ortho[i] / length) * Math.sin(step)) * speed,
  );
}
