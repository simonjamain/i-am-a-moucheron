import type { VehicleProfile } from '../vehicle/vehicle-profile.components.ts';
import { VEHICLES } from '../../catalog/vehicles.ts';
import { add, addScaled, conjugate, lerp, rotate, scale, subtract } from '../../engine/vector.ts';
import { MAP, ACTOR_UNIT } from '../../common/scale.ts';
import { VEHICLE_ANCHORS } from '../vehicle/vehicle-anchors.data.ts';
import type { VehicleType } from '../../catalog/vehicles.ts';
import type { Vec3 } from '../../common/types.ts';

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
    cosine = Math.cos(angle),
    sine = Math.sin(angle);
  return [
    D2.hitch[0] + x * cosine + z * sine,
    D2.hitch[1] + y,
    D2.hitch[2] - x * sine + z * cosine,
  ];
}
export {
  sweptBoxProximity,
  sweptSphereProximity,
  closestSphereProximity,
} from '../../engine/physics/swept-geometry.ts';
import { sweptBoxProximity } from '../../engine/physics/swept-geometry.ts';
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
export function mobileBarrelOrigin(
  vehicle: Pick<FlakVehicle, 'state'>,
  direction: readonly number[],
): number[] {
  const angle = vehicle.state.trailerAngle || 0;
  const offset = rotate(vehicle.state.q, scale(trailerGunPivot(angle), ACTOR_UNIT));
  return addScaled(add(vehicle.state.p, offset), direction, D2.gunLength * ACTOR_UNIT);
}
/** The part of the step start→end flown once the fuse is armed: where and at which fraction it begins. */
export function fuseSegment(
  start: readonly number[],
  end: readonly number[],
  ageBefore: number,
  ageAfter: number,
): { start: number[]; fraction: number } | null {
  if (ageAfter < MOBILE_FUSE.armedAt - 1e-12) return null;
  const fraction = Math.max(
    0,
    Math.min(1, (MOBILE_FUSE.armedAt - ageBefore) / Math.max(1e-14, ageAfter - ageBefore)),
  );
  return { start: lerp(start, end, fraction), fraction };
}
export const proximityRadius = (value: number | undefined | null): number =>
  MAP.metres(clampProximity(value));

// Physical hull envelopes; decorative labels and projectiles are not colliders.
// Test in local coordinates so an articulated trailer follows its own axis.
export function sweptVehicle(
  stepStart: readonly number[],
  stepEnd: readonly number[],
  vehicle: FlakVehicle,
  radius = 0,
  closest = false,
): number | null {
  const inverse = conjugate(vehicle.state.q);
  const local = (point: readonly number[]) => rotate(inverse, subtract(point, vehicle.state.p));
  const localStart = local(stepStart),
    localEnd = local(stepEnd),
    profile: VehicleProfile = VEHICLES[vehicle.type];
  // A rigid hull is one box; a tractor and its trailer are two (the D2's hitch).
  if (!profile.articulated)
    return sweptBoxProximity(
      localStart,
      localEnd,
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
  const boxOf = (low: readonly number[], high: readonly number[]) => ({
    min: { x: low[0] * ACTOR_UNIT, y: low[1] * ACTOR_UNIT, z: low[2] * ACTOR_UNIT },
    max: { x: high[0] * ACTOR_UNIT, y: high[1] * ACTOR_UNIT, z: high[2] * ACTOR_UNIT },
  });
  const tractor = sweptBoxProximity(
    localStart,
    localEnd,
    boxOf(...(D2.tractorBox as [number[], number[]])),
    radius,
    closest,
  );
  const angle = -(vehicle.state.trailerAngle || 0),
    cosine = Math.cos(angle),
    sine = Math.sin(angle);
  // Trailer frame: origin at the hitch, rotated with the trailer.
  const trailer = (point: readonly number[]): Vec3 => {
    const x = point[0] - D2.hitch[0] * ACTOR_UNIT,
      z = point[2] - D2.hitch[2] * ACTOR_UNIT;
    return [cosine * x + sine * z, point[1] - D2.hitch[1] * ACTOR_UNIT, -sine * x + cosine * z];
  };
  const trailerContact = sweptBoxProximity(
    trailer(localStart),
    trailer(localEnd),
    boxOf(...(D2.trailerBox as [number[], number[]])),
    radius,
    closest,
  );
  return tractor === null
    ? trailerContact
    : trailerContact === null
      ? tractor
      : Math.min(tractor, trailerContact);
}
