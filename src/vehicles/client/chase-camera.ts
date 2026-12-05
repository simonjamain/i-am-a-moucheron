import type { VehicleType } from '../fleet.ts';

/** Where the chase camera sits behind a vehicle, in actor units. */
export interface ChaseCamera {
  readonly height: number;
  readonly distance: number;
}
const DEFAULT_CHASE: ChaseCamera = { height: 3.5, distance: 11 };
/** The vehicles whose chase camera sits higher or farther back than the default. */
const CHASE_CAMERAS: Readonly<Partial<Record<VehicleType, ChaseCamera>>> = {
  castor: { height: 6, distance: 11 },
  flyingcastor: { height: 7, distance: 21 },
};
const CHASE_BY_TYPE: Readonly<Record<string, ChaseCamera | undefined>> = CHASE_CAMERAS;

/** The chase camera of a vehicle type (the default for a player on foot). */
export const chaseCameraOf = (type: string | undefined): ChaseCamera =>
  (type !== undefined && Object.hasOwn(CHASE_BY_TYPE, type) && CHASE_BY_TYPE[type]) ||
  DEFAULT_CHASE;
