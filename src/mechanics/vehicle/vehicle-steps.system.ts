// The order of a vehicle step, on either side: the vehicles of the others follow their
// received pose, this side's roll or fly, the physics world steps once, then the calm ones rest.
import { Schedule } from '../../engine/ecs/ecs.ts';
import { driveWheels } from '../wheels/wheel-drive.system.ts';
import { restWheels } from '../wheels/wheel-rest.system.ts';
import {
  flyAircraft,
  followReceivedPoses,
  restAircraft,
  stepWorld,
  syncPoses,
  type Side,
} from './vehicle-physics.system.ts';

/** Driving only (a driver's vehicle is never put to sleep under them: the client's). */
export const vehicleDriving = (): Schedule<Side> =>
  new Schedule<Side>()
    .add('simulate', followReceivedPoses)
    .add('simulate', driveWheels)
    .add('simulate', flyAircraft)
    .add('physics', stepWorld);

/** The fixed steps without the copy to the arrays (the server copies once per call). */
export const vehicleSteps = (): Schedule<Side> =>
  vehicleDriving().add('sync', restWheels).add('sync', restAircraft);

/** Steps and copy (the tests). */
export const vehicleSchedule = (): Schedule<Side> => vehicleSteps().add('sync', syncPoses);
