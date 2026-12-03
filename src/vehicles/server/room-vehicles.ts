// The room's vehicles, as entities of its ECS world (docs/ecs.md): a vehicle is one entity for its
// whole life, found by its id, carrying its record (`Vehicle`: seats, supplies, the state its
// snapshots send). Hosted by the room's physics while nobody drives it, it also has a rig
// (src/vehicles/server/ecs-host.ts).
import { Refs, despawn, tag, type Entity, type GameWorld } from '../../engine/ecs/ecs.ts';
import { spawnVehicle, type Pose } from '../ecs-vehicles.ts';
import type { RoomVehicle } from '../room-vehicle.ts';

/** The id of the vehicle an entity stands for. */
export const VehicleId = new Refs<string>();
/** The room's record of the vehicle. */
export const Vehicle = new Refs<RoomVehicle>();

/** Each world's vehicle entities by id, in order of arrival (the snapshots keep that order). */
const indexes = new WeakMap<GameWorld, Map<string, Entity>>();
const indexOf = (world: GameWorld): Map<string, Entity> => {
  let index = indexes.get(world);
  if (!index) indexes.set(world, (index = new Map()));
  return index;
};

/** The entity of vehicle `id`, born bodiless at `pose` the first time it is asked. */
export function vehicleEntity(world: GameWorld, id: string, pose: Pose): Entity {
  const index = indexOf(world);
  let entity = index.get(id);
  if (entity === undefined) {
    index.set(id, (entity = spawnVehicle(world, { ...pose, bodiless: true })));
    VehicleId.set(entity, id);
  }
  return entity;
}

/** The entity of vehicle `id`, if the world has it. */
export const entityOfVehicle = (world: GameWorld, id: string): Entity | undefined =>
  indexOf(world).get(id);

/** A vehicle joins the room: its entity carries its record. */
export function addVehicle(world: GameWorld, vehicle: RoomVehicle): Entity {
  const entity = vehicleEntity(world, vehicle.id, vehicle.state);
  Vehicle.set(entity, vehicle);
  tag(world, entity, Vehicle);
  return entity;
}

/** The room's record of vehicle `id`, if it is in the room. */
export function vehicleById(world: GameWorld, id: string): RoomVehicle | undefined {
  const entity = indexOf(world).get(id);
  return entity === undefined ? undefined : Vehicle.get(entity);
}

/** The room's vehicles, in order of arrival. */
export function* roomVehicles(world: GameWorld): Generator<RoomVehicle> {
  for (const entity of indexOf(world).values()) {
    const vehicle = Vehicle.get(entity);
    if (vehicle) yield vehicle;
  }
}

/** The vehicle left the room (its host has already released it). */
export function removeVehicle(world: GameWorld, id: string): void {
  const index = indexOf(world);
  const entity = index.get(id);
  if (entity === undefined) return;
  index.delete(id);
  VehicleId.set(entity, undefined);
  Vehicle.set(entity, undefined);
  despawn(world, entity);
}

/** The vehicle the player is aboard, if any. */
export const vehicleOf = (
  room: { world: GameWorld },
  pilot: { vehicle_id: string | null },
): RoomVehicle | undefined =>
  pilot.vehicle_id === null ? undefined : vehicleById(room.world, pilot.vehicle_id);
