// What rolls on the office floor: the recipe's `wheels` part, and the component that its
// vehicle carries once it has a rig (src/mechanics/vehicle/vehicle-physics.system.ts `rigVehicle`).
import type { RigidBody } from '../../engine/physics/rigid-world.ts';
import { Refs } from '../../engine/ecs/ecs.ts';
import type { PhysicsWorld, Solid } from '../../engine/physics/physics-world.ts';
import type { Havok } from '../../engine/physics/havok.ts';
import type { DebugRig } from '../../engine/physics/physics-debug.ts';
import type { VehicleProfile } from '../vehicle/vehicle-profile.components.ts';

/** The vehicle's state a chassis reads and writes, in world units. */
export interface WheeledState {
  p: number[];
  q: number[];
  v: number[];
  hp: number;
  omega?: number[];
  landed?: boolean;
  fuelAvailable?: boolean;
}
/** The driver's controls, from -1 to 1. */
export interface DriveControls {
  forward?: number;
  turn?: number;
}

/** A vehicle's chassis in a physics world: its bodies, wheels or tracks, engine and brakes. */
export interface WheeledRig extends DebugRig {
  readonly bodies: RigidBody[];
  /** Every body sleeps. */
  readonly asleep: boolean;
  /** Last state written back, to detect a teleport; cleared when it is taken over. */
  pose: { p: number[]; q: number[] } | null;
  /** Puts the bodies at the state's pose and speeds. */
  adopt(state: WheeledState): void;
  /** Applies engine, brakes and steering for this step and writes the state back. */
  step(
    state: WheeledState,
    controls: DriveControls,
    solids: readonly Solid[],
    deltaSeconds: number,
    profile: VehicleProfile,
  ): void;
  /** The recoil of a gun mounted on it. */
  kick?(aim: readonly number[]): void;
  dispose(): void;
}

/** A recipe's `wheels` part: the chassis it rolls on. */
export interface WheelsSpec {
  readonly rig: (havok: Havok, world: PhysicsWorld) => WheeledRig;
  /** How fast it turns at full lock, rad/s: a tank's pivot, the wheels' animation. */
  readonly turnRate: number;
}

/** The vehicle rolls on its chassis: its rig is a `WheeledRig`, driven by `Drive`. */
export const Wheels = new Refs<WheelsSpec>();
