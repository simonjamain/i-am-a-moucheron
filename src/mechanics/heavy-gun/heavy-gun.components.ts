// Where a vehicle's heavy rounds leave it, as its recipe declares it (`heavyGun`); a vehicle's
// entity, on the server and on a client, carries it in its `HeavyGun` component.
import { Refs } from '../../engine/ecs/ecs.ts';

/** What a muzzle reads of the firing vehicle: its pose, and which rocket pod fires next. */
export interface MuzzleVehicle {
  state: { p: readonly number[]; q: readonly number[]; trailerAngle?: number };
  rocketSide?: number;
}
/** Where a heavy round leaves the vehicle, from its pose, the weapon and the aim. */
export type VehicleMuzzle = (
  vehicle: MuzzleVehicle,
  weapon: string,
  direction: readonly number[],
) => number[];
/** A vehicle firing heavy rounds (rocket pod, trailer barrel, turret barrel); bombs drop below. */
export interface HeavyGunSpec {
  readonly muzzle: VehicleMuzzle;
}
/** The `heavyGun` part of a vehicle's recipe, given to its entity as it appears. */
export const HeavyGun = new Refs<HeavyGunSpec>();
