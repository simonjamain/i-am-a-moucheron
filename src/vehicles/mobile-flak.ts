import { rotateLocal } from './helicopter.ts';
import { VEHICLES } from './fleet.ts';
import { MAP, ACTOR_UNIT } from '../common/scale.ts';
import { VEHICLE_ANCHORS } from './vehicle-anchors.ts';
import type { VehicleType } from './fleet.ts';
import type { Vec3 } from '../common/types.ts';

/** Vehicle fields the flak geometry reads (a room vehicle or snapshot entry). */
export interface FlakVehicle {
  type: VehicleType;
  state: { p: readonly number[]; q: readonly number[]; trailerAngle?: number };
}

// D2 geometry shared with its model: trailer hitch, gun pivot and hulls.
const D2 = VEHICLE_ANCHORS.flaktruck;
// Gun pivot in the vehicle frame for a trailer angle (trailer yaws at the hitch).
export function trailerGunPivot(angle: number): Vec3 {
  const [x, y, z] = D2.gunOffset,
    c = Math.cos(angle),
    s = Math.sin(angle);
  return [D2.hitch[0] + x * c + z * s, D2.hitch[1] + y, D2.hitch[2] - x * s + z * c];
}
export {
  sweptBoxProximity,
  sweptSphereProximity,
  closestSphereProximity,
} from '../engine/physics/swept-geometry.ts';
import { sweptBoxProximity } from '../engine/physics/swept-geometry.ts';
export const MOBILE_FUSE = Object.freeze({
  min: 0.5,
  max: 20,
  step: 0.5,
  initial: 5,
  armedAt: 0.3,
});
/** A fuse distance (metres) within the allowed range; anything else gives the initial one. */
export const clampProximity = (value: unknown): number =>
  Math.max(
    MOBILE_FUSE.min,
    Math.min(MOBILE_FUSE.max, Number.isFinite(value) ? (value as number) : MOBILE_FUSE.initial),
  );
export function mobileBarrelOrigin(vehicle: FlakVehicle, direction: readonly number[]): number[] {
  const q = vehicle.state.q;
  const angle = vehicle.state.trailerAngle || 0;
  const local = trailerGunPivot(angle).map((v) => v * ACTOR_UNIT);
  // Quaternion rotation, shared by the model and authoritative projectile.
  const [x, y, z] = local,
    [qx, qy, qz, qw] = q;
  const tx = 2 * (qy * z - qz * y),
    ty = 2 * (qz * x - qx * z),
    tz = 2 * (qx * y - qy * x);
  const offset = [
    x + qw * tx + qy * tz - qz * ty,
    y + qw * ty + qz * tx - qx * tz,
    z + qw * tz + qx * ty - qy * tx,
  ];
  return vehicle.state.p.map((v, i) => v + offset[i] + direction[i] * D2.gunLength * ACTOR_UNIT);
}
export function fuseSegment(
  a: readonly number[],
  b: readonly number[],
  ageBefore: number,
  ageAfter: number,
): { a: number[]; t: number } | null {
  if (ageAfter < MOBILE_FUSE.armedAt - 1e-12) return null;
  const t = Math.max(
    0,
    Math.min(1, (MOBILE_FUSE.armedAt - ageBefore) / Math.max(1e-14, ageAfter - ageBefore)),
  );
  return { a: a.map((v, i) => v + (b[i] - v) * t), t };
}
export const proximityRadius = (value: number | undefined | null): number =>
  MAP.metres(clampProximity(value));

// Physical hull envelopes; decorative labels and projectiles are not colliders.
// Test in local coordinates so an articulated trailer follows its own axis.
export function sweptVehicle(
  a: readonly number[],
  b: readonly number[],
  vehicle: FlakVehicle,
  radius = 0,
  closest = false,
): number | null {
  const q = vehicle.state.q,
    inverse = [-q[0], -q[1], -q[2], q[3]];
  const local = (p: readonly number[]) =>
    rotateLocal(
      inverse,
      p.map((v, i) => v - vehicle.state.p[i]),
    );
  const A = local(a),
    B = local(b),
    profile = VEHICLES[vehicle.type];
  if (vehicle.type !== 'flaktruck')
    return sweptBoxProximity(
      A,
      B,
      {
        min: {
          x: -MAP.metres(profile.span / 2),
          y: -profile.gear,
          z: -MAP.metres(profile.length / 2),
        },
        max: {
          x: MAP.metres(profile.span / 2),
          y: MAP.metres(2),
          z: MAP.metres(profile.length / 2),
        },
      },
      radius,
      closest,
    );
  const scale = (lo: readonly number[], hi: readonly number[]) => ({
    min: { x: lo[0] * ACTOR_UNIT, y: lo[1] * ACTOR_UNIT, z: lo[2] * ACTOR_UNIT },
    max: { x: hi[0] * ACTOR_UNIT, y: hi[1] * ACTOR_UNIT, z: hi[2] * ACTOR_UNIT },
  });
  const tractor = sweptBoxProximity(
    A,
    B,
    scale(...(D2.tractorBox as [number[], number[]])),
    radius,
    closest,
  );
  const angle = -(vehicle.state.trailerAngle || 0),
    c = Math.cos(angle),
    sn = Math.sin(angle);
  // Trailer frame: origin at the hitch, rotated with the trailer.
  const trailer = (p: readonly number[]): Vec3 => {
    const x = p[0] - D2.hitch[0] * ACTOR_UNIT,
      z = p[2] - D2.hitch[2] * ACTOR_UNIT;
    return [c * x + sn * z, p[1] - D2.hitch[1] * ACTOR_UNIT, -sn * x + c * z];
  };
  const t = sweptBoxProximity(
    trailer(A),
    trailer(B),
    scale(...(D2.trailerBox as [number[], number[]])),
    radius,
    closest,
  );
  return tractor === null ? t : t === null ? tractor : Math.min(tractor, t);
}
