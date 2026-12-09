// The hull a heavy round meets on a vehicle: one box for a rigid vehicle, from its measures; two
// for a tractor and its trailer, from the hull its recipe gives (`articulated`). Decorative
// labels and projectiles are not colliders.
import { MAP, ACTOR_UNIT } from '../../common/scale.ts';
import { conjugate, rotate, subtract } from '../../engine/vector.ts';
import { sweptBoxProximity } from '../../engine/physics/swept-geometry.ts';
import type { Vec3 } from '../../common/types.ts';

/** A tractor and its trailer: the hitch and each one's box (low and high corners), in actor units. */
export interface ArticulatedHull {
  readonly hitch: readonly number[];
  readonly tractorBox: readonly (readonly number[])[];
  readonly trailerBox: readonly (readonly number[])[];
}
/** A vehicle's measures (span and length in reference metres, gear in office metres). */
export interface VehicleHull {
  readonly span: number;
  readonly length: number;
  readonly gear: number;
  readonly articulated?: ArticulatedHull;
}
/** A vehicle as a round meets it: its hull, where it is, and its trailer's angle. */
export interface HullVehicle {
  hull: VehicleHull;
  state: { p: readonly number[]; q: readonly number[]; trailerAngle?: number };
}

// Tested in local coordinates, so that a trailer follows its own axis.
export function sweptVehicle(
  stepStart: readonly number[],
  stepEnd: readonly number[],
  vehicle: HullVehicle,
  radius = 0,
  closest = false,
): number | null {
  const inverse = conjugate(vehicle.state.q);
  const local = (point: readonly number[]) => rotate(inverse, subtract(point, vehicle.state.p));
  const localStart = local(stepStart),
    localEnd = local(stepEnd),
    { hull } = vehicle,
    articulated = hull.articulated;
  if (!articulated)
    return sweptBoxProximity(
      localStart,
      localEnd,
      {
        min: { x: -MAP.metres(hull.span / 2), y: -hull.gear, z: -MAP.metres(hull.length / 2) },
        max: { x: MAP.metres(hull.span / 2), y: MAP.metres(2), z: MAP.metres(hull.length / 2) },
      },
      radius,
      closest,
    );
  const boxOf = ([low, high]: readonly (readonly number[])[]) => ({
    min: { x: low[0] * ACTOR_UNIT, y: low[1] * ACTOR_UNIT, z: low[2] * ACTOR_UNIT },
    max: { x: high[0] * ACTOR_UNIT, y: high[1] * ACTOR_UNIT, z: high[2] * ACTOR_UNIT },
  });
  const tractor = sweptBoxProximity(
    localStart,
    localEnd,
    boxOf(articulated.tractorBox),
    radius,
    closest,
  );
  const angle = -(vehicle.state.trailerAngle || 0),
    cosine = Math.cos(angle),
    sine = Math.sin(angle),
    hitch = articulated.hitch;
  // Trailer frame: origin at the hitch, rotated with the trailer.
  const trailer = (point: readonly number[]): Vec3 => {
    const x = point[0] - hitch[0] * ACTOR_UNIT,
      z = point[2] - hitch[2] * ACTOR_UNIT;
    return [cosine * x + sine * z, point[1] - hitch[1] * ACTOR_UNIT, -sine * x + cosine * z];
  };
  const trailerContact = sweptBoxProximity(
    trailer(localStart),
    trailer(localEnd),
    boxOf(articulated.trailerBox),
    radius,
    closest,
  );
  return tractor === null
    ? trailerContact
    : trailerContact === null
      ? tractor
      : Math.min(tractor, trailerContact);
}
