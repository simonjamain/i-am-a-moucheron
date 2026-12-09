import { ACTOR_UNIT } from '../../../common/scale.ts';
import { add, rotate, scale } from '../../../engine/vector.ts';
import { VEHICLE_ANCHORS } from '../../../mechanics/vehicle/vehicle-anchors.data.ts';

/** Where the H2's rocket or missile leaves it: the front of a pod or rail, mirrored for side -1. */
export function heliWeaponOrigin(
  vehicle: { state: { p: readonly number[]; q: readonly number[] } },
  weapon: string,
  side = 1,
): number[] {
  const [x, y, z] = VEHICLE_ANCHORS.helicopter[weapon === 'rocket' ? 'rocket' : 'missile'];
  const local = [side * x, y, z];
  return add(vehicle.state.p, rotate(vehicle.state.q, scale(local, ACTOR_UNIT)));
}
