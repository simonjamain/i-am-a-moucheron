import { heavyDcaMuzzle } from '../elements/defenses/heavy-flak/heavy-flak.rules.ts';
import { howitzerMuzzle } from '../elements/defenses/antitank/howitzer.rules.ts';
import { heliWeaponOrigin } from '../mechanics/rotor/helicopter.rules.ts';
import { mobileBarrelOrigin } from '../mechanics/turret/mobile-flak.rules.ts';
import { tankBarrelOrigin } from '../mechanics/turret/tank-barrel.rules.ts';
import type { OrdnanceVehicle } from '../mechanics/heavy-gun/ordnance.components.ts';

type Muzzle = (
  station: { x: number; y: number; z: number },
  direction: readonly number[],
) => number[];
/**
 * Where a fixed heavy gun's shell leaves its barrel, by the gun's kind and aim: the fixed guns
 * whose shells the server simulates.
 */
export const GUN_MUZZLES: Readonly<Record<ShellGun, Muzzle>> = Object.freeze({
  antitank: howitzerMuzzle,
  dcaHeavy: heavyDcaMuzzle,
});
export type ShellGun = 'antitank' | 'dcaHeavy';
export const firesServerShells = (kind: unknown): kind is ShellGun =>
  typeof kind === 'string' && Object.hasOwn(GUN_MUZZLES, kind);

type VehicleMuzzle = (
  vehicle: OrdnanceVehicle,
  weapon: string,
  direction: readonly number[],
) => number[];
/** Where a vehicle's heavy round leaves it (rocket pod, trailer barrel, turret barrel), by its type. */
const VEHICLE_MUZZLES: Readonly<Record<string, VehicleMuzzle>> = Object.freeze({
  helicopter: (vehicle, weapon) => heliWeaponOrigin(vehicle, weapon, vehicle.rocketSide || 1),
  flaktruck: (vehicle, weapon, direction) => mobileBarrelOrigin(vehicle, direction),
  tank: (vehicle, weapon, direction) => tankBarrelOrigin(vehicle, direction),
} satisfies Record<string, VehicleMuzzle>);
/** The muzzle of a vehicle type's heavy weapons (the tank's barrel for one without its own). */
export const vehicleMuzzle = (type: string): VehicleMuzzle =>
  Object.hasOwn(VEHICLE_MUZZLES, type) ? VEHICLE_MUZZLES[type] : VEHICLE_MUZZLES.tank;
