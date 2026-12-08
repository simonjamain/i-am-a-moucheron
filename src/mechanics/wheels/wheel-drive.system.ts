// The vehicles that roll (`Wheels`): their chassis apply the driver's engine, brakes and
// steering (src/mechanics/wheels/wheel-rest.system.ts puts the calm ones to sleep). The
// aircraft are flown by src/mechanics/vehicle/vehicle-physics.system.ts, on the same Rapier world.
import { slots, type GameWorld, type System } from '../../engine/ecs/ecs.ts';
import { Authority, Transform } from '../../engine/ecs/components.ts';
import { Drive, Rest, Rig, vehiclePhysics, type Side } from '../vehicle/vehicle-physics.system.ts';
import { Wheels, type WheeledRig } from './wheels.components.ts';

/** The rolling vehicles with a rig, as slots. */
export const rolling = (world: GameWorld): readonly number[] =>
  slots(world, [Wheels, Rig, Authority, Transform]);
/** The chassis of a vehicle with `Wheels` (src/mechanics/vehicle/vehicle-physics.system.ts `rigVehicle`). */
export const chassisOf = (vehicle: number): WheeledRig => Rig.get(vehicle)!.rig as WheeledRig;

/** Simulate: the rolling vehicles this side owns step with their `Drive`. */
export const driveWheels: System<Side> = (world, deltaSeconds, side) => {
  const physics = vehiclePhysics(world);
  if (!physics) return;
  for (const vehicle of rolling(world)) {
    if (Authority.owner.get(vehicle) !== side.me) continue;
    const entry = Rig.get(vehicle)!,
      chassis = chassisOf(vehicle);
    if (chassis.bodies[0].isKinematic()) {
      // Taken over: the chassis starts again from the pose it was given (setOwner).
      chassis.bodies[0].setBodyType(physics.RAPIER.RigidBodyType.Dynamic, true);
      chassis.pose = null;
    }
    if (Rest.frozen.get(vehicle)) {
      // Put to sleep: only something that wakes it (a collision) brings it back.
      if (chassis.asleep) continue;
      Rest.frozen.set(vehicle, 0);
    }
    Rest.moved.set(vehicle, 1);
    chassis.step(
      entry.state,
      { forward: Drive.forward.get(vehicle), turn: Drive.turn.get(vehicle) },
      physics.solids,
      deltaSeconds,
      entry.profile,
    );
  }
};
