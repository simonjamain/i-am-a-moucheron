// The room's vehicles, as entities of its ECS world (docs/ecs.md): a vehicle is one entity for its
// whole life, found by its id, carrying its record (`Vehicle`: seats, supplies). Its pose and
// speeds are its `Transform` and `Motion`, its hit points its `Durability`: the only copy, which
// the record's `state` reads and writes (`VehicleState`). Hosted by the room's physics while
// nobody drives it, it also has a rig (src/vehicles/server/ecs-host.ts).
import { Refs, attach, despawn, tag, type Entity, type GameWorld } from '../../engine/ecs/ecs.ts';
import { Motion, Transform } from '../../engine/ecs/components.ts';
import { Durability } from '../../common/server/components.ts';
import { spawnVehicle, type Pose } from '../ecs-vehicles.ts';
import { vehicleMaxHP } from '../fleet.ts';
import type { RoomVehicle, VehicleMotionState } from '../room-vehicle.ts';

/**
 * A vehicle's state: its pose, speeds and hit points read and written in its columns, and as
 * plain properties what its driver or the room's physics reports besides (engine, steering,
 * trailer, landed…). The same object for the vehicle's whole life: change it, never replace it.
 */
export class VehicleState implements VehicleMotionState {
  [field: string]: any;
  readonly #entity: Entity;
  constructor(entity: Entity) {
    this.#entity = entity;
  }
  get p(): number[] {
    const entity = this.#entity;
    return [Transform.px.get(entity), Transform.py.get(entity), Transform.pz.get(entity)];
  }
  set p([x, y, z]: readonly number[]) {
    const entity = this.#entity;
    Transform.px.set(entity, x);
    Transform.py.set(entity, y);
    Transform.pz.set(entity, z);
  }
  get q(): number[] {
    const entity = this.#entity;
    return [
      Transform.qx.get(entity),
      Transform.qy.get(entity),
      Transform.qz.get(entity),
      Transform.qw.get(entity),
    ];
  }
  set q([x, y, z, w]: readonly number[]) {
    const entity = this.#entity;
    Transform.qx.set(entity, x);
    Transform.qy.set(entity, y);
    Transform.qz.set(entity, z);
    Transform.qw.set(entity, w);
  }
  get v(): number[] {
    const entity = this.#entity;
    return [Motion.vx.get(entity), Motion.vy.get(entity), Motion.vz.get(entity)];
  }
  set v([x, y, z]: readonly number[]) {
    const entity = this.#entity;
    Motion.vx.set(entity, x);
    Motion.vy.set(entity, y);
    Motion.vz.set(entity, z);
  }
  get omega(): number[] {
    const entity = this.#entity;
    return [Motion.wx.get(entity), Motion.wy.get(entity), Motion.wz.get(entity)];
  }
  set omega([x, y, z]: readonly number[]) {
    const entity = this.#entity;
    Motion.wx.set(entity, x);
    Motion.wy.set(entity, y);
    Motion.wz.set(entity, z);
  }
  get hp(): number {
    return Durability.hp.get(this.#entity);
  }
  set hp(value: number) {
    Durability.hp.set(this.#entity, value);
  }
}

/** The columns' fields of a state; the other fields are reported ones. */
const COLUMN_FIELDS = new Set(['p', 'q', 'v', 'omega', 'hp']);

/** Changes the fields given (columns or reported); the others stay. */
export function updateState(state: VehicleMotionState, fields: object): void {
  for (const [field, value] of Object.entries(fields) as [string, unknown][])
    if (value !== undefined || !COLUMN_FIELDS.has(field)) state[field] = value;
}

/** The state becomes `fields`: reported fields not given are dropped. */
export function replaceState(state: VehicleMotionState, fields: object): void {
  for (const field of Object.keys(state)) if (!(field in fields)) delete state[field];
  updateState(state, fields);
}

/** The state as snapshots send it. */
export const stateView = (state: VehicleMotionState): VehicleMotionState => ({
  ...state,
  p: state.p,
  q: state.q,
  v: state.v,
  omega: state.omega,
  hp: state.hp,
});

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

/**
 * A vehicle joins the room at the state given: its entity carries its record, whose `state` now
 * reads and writes the entity's columns.
 */
export function addVehicle(
  world: GameWorld,
  vehicle: Omit<RoomVehicle, 'state'> & { state: VehicleMotionState },
): RoomVehicle {
  const entity = vehicleEntity(world, vehicle.id, vehicle.state);
  const maxHp = vehicleMaxHP(vehicle.type);
  attach(world, entity, Durability, { hp: maxHp, maxHp });
  const state = new VehicleState(entity);
  updateState(state, vehicle.state);
  // The record keeps this state for good: assigning another one would leave the columns behind.
  Object.defineProperty(vehicle, 'state', { value: state, enumerable: true, writable: false });
  Vehicle.set(entity, vehicle as RoomVehicle);
  tag(world, entity, Vehicle);
  return vehicle as RoomVehicle;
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
