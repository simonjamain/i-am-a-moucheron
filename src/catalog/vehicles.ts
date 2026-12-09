import type { VehicleProfile } from '../mechanics/vehicle/vehicle-profile.components.ts';
import type { MagazinesSpec } from '../mechanics/magazine/magazine.components.ts';
import { BOMBER } from '../elements/vehicles/bomber/bomber.recipe.ts';
import { CASTOR } from '../elements/vehicles/castor/castor.recipe.ts';
import { FIGHTER } from '../elements/vehicles/fighter/fighter.recipe.ts';
import { FLAK_TRUCK } from '../elements/vehicles/flak-truck/flak-truck.recipe.ts';
import { FLYING_CASTOR } from '../elements/vehicles/flying-castor/flying-castor.recipe.ts';
import { HELICOPTER } from '../elements/vehicles/helicopter/helicopter.recipe.ts';
import { INTERCEPTOR } from '../elements/vehicles/interceptor/interceptor.recipe.ts';
import { LIGHT_FIGHTER } from '../elements/vehicles/light-fighter/light-fighter.recipe.ts';
import { MEDIUM_BOMBER } from '../elements/vehicles/medium-bomber/medium-bomber.recipe.ts';
import { SPITFIRE } from '../elements/vehicles/spitfire/spitfire.recipe.ts';
import { TANK } from '../elements/vehicles/tank/tank.recipe.ts';
import { MAP, ACTOR_UNIT } from '../common/scale.ts';
import { OFFICE_LAYOUT } from '../world/office/office-layout.rules.ts';
import type { Vec3, Vec3Like } from '../common/types.ts';

/** Size of a vehicle's model relative to the others' (its recipe's `scale`). */
export const vehicleScale = (type: string): number => PROFILES[type]?.scale ?? 1;
/** World metres per model unit of a vehicle. */
export const vehicleUnit = (type: string): number => ACTOR_UNIT * vehicleScale(type);

// Every vehicle, each described by its recipe in src/elements/vehicles/.
export const VEHICLES = {
  fighter: FIGHTER,
  bomber: BOMBER,
  lightfighter: LIGHT_FIGHTER,
  medbomber: MEDIUM_BOMBER,
  interceptor: INTERCEPTOR,
  tank: TANK,
  spitfire: SPITFIRE,
  helicopter: HELICOPTER,
  flaktruck: FLAK_TRUCK,
  castor: CASTOR,
  flyingcastor: FLYING_CASTOR,
} satisfies Record<string, VehicleProfile>;

/** Every vehicle key; adding an entry to VEHICLES extends it (and every Record<VehicleType, …>). */
export type VehicleType = keyof typeof VEHICLES;
// Typed view for lookups by a runtime string (snapshots, commands).
const PROFILES: Readonly<Record<string, VehicleProfile | undefined>> = VEHICLES;
/** The fleet as a plain table of profiles: optional fields (`wheels`, `maxHP`…) readable on any. */
export const VEHICLE_PROFILES: Readonly<Record<string, VehicleProfile>> = VEHICLES;
/** The free vehicles the room keeps ready on their pads (`starter` in their recipe). */
export const STARTER_TYPES = (Object.keys(VEHICLES) as VehicleType[]).filter(
  (type) => PROFILES[type]?.starter,
);

// Rotorcraft flight (H2 and Castor volant) and mobile support (both Castor).
export const isRotorcraft = (type: string | undefined): boolean =>
  type !== undefined && !!PROFILES[type]?.rotor;
/**
 * A vehicle type's magazines (none for an unknown type). The client reads them by type until
 * its HUD becomes a system; the server reads the `Magazines` component.
 */
export const vehicleMagazines = (type: string | undefined): MagazinesSpec =>
  (type === undefined ? undefined : PROFILES[type]?.magazines) ?? {};
/** A vehicle's hull points; a player on foot (no type) has 100. */
export const vehicleMaxHP = (type: string | undefined): number =>
  (type === undefined ? undefined : PROFILES[type]?.maxHP) || 100;

// Vehicles without their own parking spot (`padOffset`) share this one.
const DEFAULT_PAD_OFFSET = -7;

/** Initial motion state of a parked vehicle (same shape as relayed motion). */
export interface VehicleMotionState {
  p: Vec3;
  q: [number, number, number, number];
  v: Vec3;
  hp: number;
  type: VehicleType;
  wing: number;
  engine: number;
  fire: boolean;
  landed: boolean;
}
export function vehiclePad(type: VehicleType): VehicleMotionState {
  const base = OFFICE_LAYOUT.base;
  const profile: VehicleProfile = VEHICLES[type];
  return {
    p: [
      base.originX + (VEHICLE_PROFILES[type].padOffset ?? DEFAULT_PAD_OFFSET) * ACTOR_UNIT,
      base.deckY + profile.gear,
      base.originZ - 5 * ACTOR_UNIT,
    ],
    q: [0, 1, 0, 0],
    v: [0, 0, 0],
    hp: profile.maxHP || 100,
    type,
    wing: 1,
    engine: 1,
    fire: false,
    landed: true,
  };
}
/** The vehicle fields read by the boarding helpers (a room vehicle or snapshot entry). */
export interface VehicleRef {
  type: VehicleType;
  state: { p: Vec3Like; q: Vec3Like; hp: number };
}
export function leftVehiclePad(vehicle: VehicleRef): boolean {
  const pad = vehiclePad(vehicle.type).p;
  return (
    Math.hypot(vehicle.state.p[0] - pad[0], vehicle.state.p[2] - pad[2]) >
      MAP.metres(VEHICLES[vehicle.type].length + 3) ||
    Math.abs(vehicle.state.p[1] - pad[1]) > MAP.metres(3)
  );
}
