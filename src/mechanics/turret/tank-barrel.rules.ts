import { add, addScaled, conjugate, rotate, scale, subtract } from '../../engine/vector.ts';
import { vehicleUnit } from '../../catalog/vehicles.ts';
import { VEHICLE_ANCHORS } from '../vehicle/vehicle-anchors.data.ts';

// Shell origin: the gun's elevation pivot plus the barrel along the aim, the same points the T3
// model draws. The pivot is at the turret's front, so it swings with the turret's yaw (the turret
// turns about its own centre): the yaw is read from the aim, like `aimGun` does.
export function tankBarrelOrigin(
  vehicle: { state: { p: readonly number[]; q: readonly number[] } },
  direction: readonly number[],
): number[] {
  const { gunPivot, gunLength, turretPivot } = VEHICLE_ANCHORS.tank;
  const unit = vehicleUnit('tank');
  const orientation = vehicle.state.q;
  const local = rotate(conjugate(orientation), direction);
  const yaw = Math.atan2(-local[0], -local[2]),
    sin = Math.sin(yaw),
    cos = Math.cos(yaw);
  const [x, y, z] = subtract(gunPivot, turretPivot);
  const swung = [x * cos + z * sin, y, -x * sin + z * cos];
  const offset = rotate(orientation, scale(add(swung, turretPivot), unit));
  return addScaled(add(vehicle.state.p, offset), direction, gunLength * unit);
}
