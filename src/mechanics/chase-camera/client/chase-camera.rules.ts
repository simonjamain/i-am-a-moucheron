import { VEHICLE_PROFILES } from '../../../catalog/vehicles.ts';

/** Where the chase camera sits behind a vehicle, in actor units. */
export interface ChaseCamera {
  readonly height: number;
  readonly distance: number;
}
const DEFAULT_CHASE: ChaseCamera = { height: 3.5, distance: 11 };

/** The chase camera of a vehicle type, from its recipe (the default for a player on foot). */
export const chaseCameraOf = (type: string | undefined): ChaseCamera =>
  (type !== undefined && VEHICLE_PROFILES[type]?.chaseCamera) || DEFAULT_CHASE;
