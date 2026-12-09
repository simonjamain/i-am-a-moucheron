// Where the D2's flak shell leaves: its gun pivot follows the trailer, which yaws at the hitch;
// the same points its model draws (src/mechanics/vehicle/vehicle-anchors.data.ts).
import { add, addScaled, rotate, scale } from '../../../engine/vector.ts';
import { ACTOR_UNIT } from '../../../common/scale.ts';
import { VEHICLE_ANCHORS } from '../../../mechanics/vehicle/vehicle-anchors.data.ts';
import type { Vec3 } from '../../../common/types.ts';

const D2 = VEHICLE_ANCHORS.flaktruck;
/** The gun pivot in the vehicle frame for a trailer angle. */
function trailerGunPivot(angle: number): Vec3 {
  const [x, y, z] = D2.gunOffset,
    cosine = Math.cos(angle),
    sine = Math.sin(angle);
  return [
    D2.hitch[0] + x * cosine + z * sine,
    D2.hitch[1] + y,
    D2.hitch[2] - x * sine + z * cosine,
  ];
}
/** The barrel's mouth along the aim. */
export function flakBarrelOrigin(
  vehicle: { state: { p: readonly number[]; q: readonly number[]; trailerAngle?: number } },
  direction: readonly number[],
): number[] {
  const angle = vehicle.state.trailerAngle || 0;
  const offset = rotate(vehicle.state.q, scale(trailerGunPivot(angle), ACTOR_UNIT));
  return addScaled(add(vehicle.state.p, offset), direction, D2.gunLength * ACTOR_UNIT);
}
/** The tractor and the trailer's hulls, for the rounds that meet them. */
export const D2_HULL = Object.freeze({
  hitch: D2.hitch,
  tractorBox: D2.tractorBox,
  trailerBox: D2.trailerBox,
});
