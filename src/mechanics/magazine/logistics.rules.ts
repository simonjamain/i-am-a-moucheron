import { isRotorcraft } from '../../catalog/vehicles.ts';
import { magazine, magazinesOf } from './armament.rules.ts';
import type { Vec3Like } from '../../common/types.ts';

/** Room balance multipliers read by the supply rules. */
export interface SupplyBalance {
  ammo: number;
  fuel: number;
}
/** Rounds left per seat / weapon key. */
export type AmmoLoad = Record<string, number>;
/** A vehicle's supplies: fuel seconds and rounds per seat. */
export interface Supplies {
  fuel: number;
  ammo: AmmoLoad;
}
/** A placed installation (radar, refuel station, DCA, bed…). */
export interface Installation {
  kind: string;
  x: number;
  y: number;
  z: number;
  free?: boolean;
}
/** The motion-state fields read by refuelling and fuel burn. */
export interface SupplyState {
  p: Vec3Like;
  v: readonly number[];
  hp: number;
  landed?: boolean;
  engine?: number | boolean;
  gas?: number;
}
export const FUEL_SECONDS = 300;
export const SERVICE_SECONDS = 10;
// The Castor (and the Castor volant) is a mobile refuel station: a 50 cm
// sphere around the vehicle. Fixed refuel stations use the same reach.
export const CASTOR_SERVICE_RADIUS = 0.5;
export const SERVICE_RADIUS = CASTOR_SERVICE_RADIUS;
/** Rounds of the magazine `key` of a vehicle type when full (src/mechanics/magazine/armament.rules.ts). */
export function ammoCapacity(
  type: string,
  key: string,
  balance: SupplyBalance | null = null,
): number {
  const rounds = magazine(type, key)?.rounds ?? 0;
  return balance ? Math.round(rounds * balance.ammo) : rounds;
}
/** A full load of every magazine of a vehicle type. */
export function fullAmmo(type: string, balance: SupplyBalance | null = null): AmmoLoad {
  return Object.fromEntries(
    Object.keys(magazinesOf(type)).map((key) => [key, ammoCapacity(type, key, balance)]),
  );
}
export function inRadarCoverage(
  position: { x: number; z: number },
  installations: readonly Installation[],
): boolean {
  return installations.some(
    (installation) =>
      installation.kind === 'radar' &&
      Math.hypot(position.x - installation.x, position.z - installation.z) <= 2,
  );
}
/**
 * Fuel left after `deltaSeconds` of flight or driving. Refuelling is the paid service
 * (`advancePaidService`, src/mechanics/supply-point/paid-service.rules.ts); this only burns: rotorcraft burn 1/s while
 * airborne whatever the thrust, the others in proportion to their throttle.
 */
export function burnFuel(
  fuel: number,
  state: SupplyState,
  type: string,
  deltaSeconds: number,
  balance: SupplyBalance | null = null,
): number {
  const capacity = FUEL_SECONDS * (balance?.fuel ?? 1);
  const rate = state.engine
    ? isRotorcraft(type)
      ? state.landed
        ? 0
        : -1
      : -Math.max(0, Math.min(1, state.gas ?? (state.landed ? 0 : 0.65)))
    : 0;
  return Math.max(0, Math.min(capacity, fuel + rate * deltaSeconds));
}
export function vehicleHue(sequence: number): number {
  return (((sequence * 137.50776405003785) % 360) + 360) % 360;
}
export function installationCount(installations: readonly Installation[], kind: string): number {
  return installations.filter((installation) => installation.kind === kind && !installation.free)
    .length;
}
