// The physics rig of each vehicle type the ECS simulates (src/mechanics/vehicle/vehicle-physics.system.ts): the only
// place a type chooses its physics.
import type { RigidBody } from '@dimforge/rapier3d-compat';
import {
  CASTOR_PHYSICS,
  CastorRig,
  type CastorState,
} from '../elements/vehicles/castor/castor.physics.ts';
import { TANK_PHYSICS, TankRig } from '../elements/vehicles/tank/tank.physics.ts';
import { TRUCK_PHYSICS, TruckRig } from '../elements/vehicles/flak-truck/flak-truck.physics.ts';
import { PLANE_TYPES, PlaneRig } from '../mechanics/flight/plane.physics.ts';
import { HELI_TYPES, HeliRig } from '../mechanics/rotor/helicopter.physics.ts';
import type { PhysicsWorld, Rapier } from '../engine/physics/physics-world.ts';

/** The rigs of the ground vehicles. */
type GroundRig = CastorRig | TankRig | TruckRig;
/** Aircraft: their rigs only apply forces, and the engine puts them to sleep itself. */
type AirRig = PlaneRig | HeliRig;
/** The physics rig of a vehicle the ECS simulates: ground or air. */
export type VehicleRig = GroundRig | AirRig;
/** The rig's state: pose and speeds, plus what a type adds (the truck's trailer angles). */
export type RigState = CastorState & Record<string, unknown>;
/** A vehicle's pose and speeds, in the rigs' state form. */
export type VehiclePose = Omit<CastorState, 'hp'>;
const GROUND_RIGS = {
  castor: (RAPIER: Rapier, world: PhysicsWorld): GroundRig =>
    new CastorRig(RAPIER, CASTOR_PHYSICS, world),
  tank: (RAPIER: Rapier, world: PhysicsWorld): GroundRig =>
    new TankRig(RAPIER, TANK_PHYSICS, world),
  flaktruck: (RAPIER: Rapier, world: PhysicsWorld): GroundRig =>
    new TruckRig(RAPIER, TRUCK_PHYSICS, world),
} as const;
export type GroundType = keyof typeof GROUND_RIGS;
export const GROUND_TYPES = Object.freeze(Object.keys(GROUND_RIGS) as GroundType[]);
export const isGroundType = (type: unknown): type is GroundType =>
  typeof type === 'string' && Object.hasOwn(GROUND_RIGS, type);
export const AIR_TYPES: ReadonlySet<string> = new Set([...PLANE_TYPES, ...HELI_TYPES]);
/** Every type the ECS simulates. */
export const isVehicleType = (type: unknown): type is string =>
  isGroundType(type) || AIR_TYPES.has(type as string);
export const makeRig = (type: string, RAPIER: Rapier, world: PhysicsWorld): VehicleRig =>
  isGroundType(type)
    ? GROUND_RIGS[type](RAPIER, world)
    : HELI_TYPES.has(type)
      ? new HeliRig(RAPIER, type, world, true)
      : new PlaneRig(RAPIER, type, world, true);
export const isAir = (rig: VehicleRig): rig is AirRig =>
  rig instanceof PlaneRig || rig instanceof HeliRig;
export const bodiesOf = (rig: VehicleRig): RigidBody[] => (isAir(rig) ? [rig.body] : rig.bodies);
