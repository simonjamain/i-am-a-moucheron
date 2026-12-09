// The room's vehicles, as entities of its ECS world (docs/ecs.md): a vehicle is one entity for its
// whole life, found by its id, carrying its record (`Vehicle`, a `RoomVehicle`). What changes
// lives in the entity's columns, the only copy, which the record reads and writes: its pose and
// speeds (`Transform`, `Motion`, through its `state`), its hit points (`Durability`), its
// departure from the pad (`Departure`), its supplies (`Supply`, `Ammo`), its wreck (`Wreckage`).
// Its crew seats, its magazines, its heavy gun's muzzle, what it builds and what it serves come
// from its recipe once, as it joins (`Seating`, `Magazines`, `HeavyGun`, `Builder`, `SupplyPoint`).
// What changes seldom is a small record replaced at each change (`Armament`, `ContactLatch`).
// Hosted by the room's physics while nobody drives it, it also has a rig
// (src/mechanics/vehicle/server/parked-vehicles.system.ts).
import {
  Refs,
  attach,
  defineComponent,
  despawn,
  tag,
  type Entity,
  type GameWorld,
} from '../../../engine/ecs/ecs.ts';
import { Motion, Transform } from '../../../engine/ecs/components.ts';
import { checkedVehicleMotion } from '../vehicle-motion.rules.ts';
import { Durability } from '../../../common/server/components.ts';
import { spawnVehicle, type Pose } from '../vehicle-physics.system.ts';
import {
  VEHICLES,
  VEHICLE_PROFILES,
  vehicleMaxHP,
  type VehicleType,
} from '../../../catalog/vehicles.ts';
import type { AmmoLoad } from '../../magazine/logistics.rules.ts';
import { Seating } from '../../seating/seating.components.ts';
import { Builder } from '../../builder/builder.components.ts';
import { SupplyPoint, type SupplyPointSpec } from '../../supply-point/supply-point.components.ts';
import { Magazines, type MagazinesSpec } from '../../magazine/magazine.components.ts';
import { HeavyGun, type HeavyGunSpec } from '../../heavy-gun/heavy-gun.components.ts';
import type {
  ReportedVehicleFields,
  VehicleArmament,
  VehicleMotion,
  VehicleMotionState,
  VehicleRecord,
} from '../room-vehicle.components.ts';

/**
 * A vehicle's state: its pose, speeds and hit points read and written in its columns, and as
 * plain properties what its driver or the room's physics reports besides (engine, steering,
 * trailer, landed…). The same object for the vehicle's whole life: change it, never replace it.
 */
// The reported fields are plain properties of the class (declaration merging).
export interface VehicleState extends ReportedVehicleFields {}
export class VehicleState implements VehicleMotionState {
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
  const record = state as unknown as Record<string, unknown>;
  for (const [field, value] of Object.entries(fields) as [string, unknown][])
    if (value !== undefined || !COLUMN_FIELDS.has(field)) record[field] = value;
}

/** The state becomes `fields`: reported fields not given are dropped. */
export function replaceState(state: VehicleMotionState, fields: object): void {
  const record = state as unknown as Record<string, unknown>;
  for (const field of Object.keys(state)) if (!(field in fields)) delete record[field];
  updateState(state, fields);
}

/** The state as snapshots send it. */
/**
 * The motion its pilot reports, applied to the vehicle (checked beforehand,
 * src/mechanics/vehicle/vehicle-motion.rules.ts). Its hit points only fall: a report keeping the
 * same figure leaves those the room took away since.
 */
export function moveByPilot(vehicle: RoomVehicle, motion: VehicleMotion): void {
  const { id: _id, ...state } = motion;
  const hp = Math.min(vehicleMaxHP(vehicle.type), state.hp);
  replaceState(vehicle.state, {
    ...state,
    hp: hp === vehicle.reportedHP ? vehicle.state.hp : Math.min(vehicle.state.hp, hp),
  });
  vehicle.reportedHP = hp;
  if (!vehicle.state.landed || vehicle.state.hp <= 0) vehicle.ready = 0;
}

/**
 * The last motion of a pilot who leaves or dies (a command's `vehicleMotion`, unchecked): the
 * vehicle stays where its pilot last saw it. Its hit points only fall.
 */
export function lastPilotMotion(vehicle: RoomVehicle, reported: unknown): void {
  const motion = checkedVehicleMotion(reported);
  if (motion?.id !== vehicle.id) return;
  const { id: _id, ...state } = motion;
  updateState(vehicle.state, { ...state, hp: Math.min(vehicle.state.hp, state.hp) });
}

export const stateView = (state: VehicleMotionState): VehicleMotionState => ({
  ...state,
  p: state.p,
  q: state.q,
  v: state.v,
  omega: state.omega,
  hp: state.hp,
});

/** Leaving the pad: ready to take off, settling until (ms), in the air since (ms, NaN: on the ground), flown once. */
export const Departure = defineComponent('Departure', {
  ready: Uint8Array,
  flown: Uint8Array,
  settleUntil: Float64Array,
  airSince: Float64Array,
});
/** Fuel (seconds), in a station's reach, revision the clients compare, last burn (ms). */
export const Supply = defineComponent('Supply', {
  fuel: Float64Array,
  servicing: Uint8Array,
  revision: Float64Array,
  burntAt: Float64Array,
});
/** Every kind of ammunition a vehicle carries (the keys of its recipe's `magazines`). */
const AMMO_KINDS = [
  ...new Set(Object.values(VEHICLE_PROFILES).flatMap(({ magazines }) => Object.keys(magazines))),
];
/** Rounds left, by kind of ammunition; a vehicle uses the columns of its type's kinds. */
export const Ammo = defineComponent(
  'Ammo',
  Object.fromEntries(AMMO_KINDS.map((kind) => [kind, Float64Array])),
);
/** The crash effect was emitted; retired since (ms, NaN: not a wreck yet). */
export const Wreckage = defineComponent('Wreckage', {
  crashEmitted: Uint8Array,
  retiredAt: Float64Array,
});
/** The hit points its pilot last reported. */
export const PilotReport = defineComponent('PilotReport', { hp: Float64Array });

export const Armaments = new Refs<Readonly<VehicleArmament>>();

/** The insects the vehicle touched at its last step (roster indices), the wave and where then. */
export interface ContactLatch {
  rosters: readonly number[];
  wave: number;
  position: readonly number[];
}
export const ContactLatches = new Refs<Readonly<ContactLatch>>();

/** A vehicle's rounds by kind, read and written in its `Ammo` columns: one property per kind it carries. */
function ammoOf(entity: Entity, kinds: readonly string[]): AmmoLoad {
  const ammo: AmmoLoad = {};
  for (const kind of kinds)
    Object.defineProperty(ammo, kind, {
      enumerable: true,
      get: () => Ammo[kind]!.get(entity),
      set: (rounds: number) => Ammo[kind]!.set(entity, rounds),
    });
  return Object.seal(ammo);
}

/** A vehicle's supplies, read and written in its `Supply` and `Ammo` columns. */
export class VehicleSupplies {
  readonly #entity: Entity;
  /** Order of creation in the room: the clients tell apart two vehicles' supplies by it. */
  readonly sequence: number;
  readonly ammo: AmmoLoad;
  constructor(entity: Entity, sequence: number, kinds: readonly string[]) {
    this.#entity = entity;
    this.sequence = sequence;
    this.ammo = ammoOf(entity, kinds);
  }
  get fuel(): number {
    return Supply.fuel.get(this.#entity);
  }
  set fuel(seconds: number) {
    Supply.fuel.set(this.#entity, seconds);
  }
  get servicing(): boolean {
    return Supply.servicing.get(this.#entity) === 1;
  }
  set servicing(inReach: boolean) {
    Supply.servicing.set(this.#entity, inReach ? 1 : 0);
  }
  get revision(): number {
    return Supply.revision.get(this.#entity);
  }
  set revision(revision: number) {
    Supply.revision.set(this.#entity, revision);
  }
}

/** What a new vehicle starts with. */
export interface NewVehicle {
  id: string;
  origin: string;
  room: string;
  type: VehicleType;
  created: number;
  state: VehicleMotionState;
  supplies: { fuel: number; ammo: AmmoLoad; sequence: number };
}

/**
 * The room's record of a vehicle: what it is, and its columns read and written as properties.
 * The same object for the vehicle's whole life.
 */
export class RoomVehicle {
  readonly entity: Entity;
  readonly id: string;
  readonly origin: string;
  readonly room: string;
  readonly type: VehicleType;
  readonly created: number;
  readonly state: VehicleState;
  readonly supplies: VehicleSupplies;
  /** The machine-gun shots already counted (a repeated report counts once). */
  readonly shots = new Set<string>();
  constructor(entity: Entity, vehicle: NewVehicle) {
    this.entity = entity;
    this.id = vehicle.id;
    this.origin = vehicle.origin;
    this.room = vehicle.room;
    this.type = vehicle.type;
    this.created = vehicle.created;
    this.state = new VehicleState(entity);
    this.supplies = new VehicleSupplies(
      entity,
      vehicle.supplies.sequence,
      Object.keys(vehicle.supplies.ammo),
    );
  }
  /** Its magazines, by supply key. */
  get magazines(): MagazinesSpec {
    return Magazines.get(this.entity) ?? {};
  }
  /** Where its heavy rounds leave it, when it fires some. */
  get heavyGun(): HeavyGunSpec | undefined {
    return HeavyGun.get(this.entity);
  }
  /** Its service sphere, when it serves the players near it. */
  get supplyPoint(): SupplyPointSpec | undefined {
    return SupplyPoint.get(this.entity);
  }
  /** Ready to take off from its pad (0: it left it). */
  get ready(): number {
    return Departure.ready.get(this.entity);
  }
  set ready(ready: number) {
    Departure.ready.set(this.entity, ready);
  }
  /** A starter a pilot has taken once. */
  get flown(): boolean {
    return Departure.flown.get(this.entity) === 1;
  }
  set flown(flown: boolean) {
    Departure.flown.set(this.entity, flown ? 1 : 0);
  }
  /** While it settles on the pad, it cannot count as having left it. */
  get settleUntil(): number {
    return Departure.settleUntil.get(this.entity);
  }
  set settleUntil(at: number) {
    Departure.settleUntil.set(this.entity, at);
  }
  /** In the air since (ms), or null on the ground. */
  get airSince(): number | null {
    const since = Departure.airSince.get(this.entity);
    return Number.isNaN(since) ? null : since;
  }
  set airSince(since: number | null) {
    Departure.airSince.set(this.entity, since ?? NaN);
  }
  /** When the fuel last burnt (ms). */
  get updated(): number {
    return Supply.burntAt.get(this.entity);
  }
  set updated(at: number) {
    Supply.burntAt.set(this.entity, at);
  }
  get crashEmitted(): boolean {
    return Wreckage.crashEmitted.get(this.entity) === 1;
  }
  set crashEmitted(announced: boolean) {
    Wreckage.crashEmitted.set(this.entity, announced ? 1 : 0);
  }
  /** Retired from the room since (ms), or null. */
  get retiredAt(): number | null {
    const since = Wreckage.retiredAt.get(this.entity);
    return Number.isNaN(since) ? null : since;
  }
  set retiredAt(since: number | null) {
    Wreckage.retiredAt.set(this.entity, since ?? NaN);
  }
  /** The hit points its pilot last reported (NaN: none yet). */
  get reportedHP(): number {
    return PilotReport.hp.get(this.entity);
  }
  set reportedHP(hp: number) {
    PilotReport.hp.set(this.entity, hp);
  }
  get armament(): Readonly<VehicleArmament> {
    return Armaments.get(this.entity)!;
  }
  /** The armament changes: a new record with these fields. */
  arm(changes: Partial<VehicleArmament>): void {
    Armaments.set(this.entity, { ...this.armament, ...changes });
  }
  get contacts(): Readonly<ContactLatch> | undefined {
    return ContactLatches.get(this.entity);
  }
  set contacts(latch: Readonly<ContactLatch> | undefined) {
    ContactLatches.set(this.entity, latch);
  }
}

/** The vehicle as snapshots send it: its seats as a list, without the server's bookkeeping. */
export const vehicleView = (
  vehicle: RoomVehicle,
  crew: readonly { id: string; seat: string | null }[],
): VehicleRecord => ({
  id: vehicle.id,
  origin: vehicle.origin,
  room: vehicle.room,
  type: vehicle.type,
  created: vehicle.created,
  ready: vehicle.ready,
  state: stateView(vehicle.state),
  supplies: suppliesView(vehicle.supplies),
  seats: crew.map((player) => ({ vehicle: vehicle.id, seat: player.seat!, pilot: player.id })),
  ...vehicle.armament,
});

/** The supplies as snapshots and replies send them. */
export const suppliesView = (supplies: VehicleSupplies): VehicleRecord['supplies'] => ({
  fuel: supplies.fuel,
  ammo: { ...supplies.ammo },
  sequence: supplies.sequence,
  revision: supplies.revision,
  servicing: supplies.servicing,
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

/** A vehicle joins the room: its entity gets its columns, and carries its record. */
export function addVehicle(world: GameWorld, vehicle: NewVehicle): RoomVehicle {
  const entity = vehicleEntity(world, vehicle.id, vehicle.state);
  const maxHp = vehicleMaxHP(vehicle.type);
  attach(world, entity, Durability, { hp: maxHp, maxHp });
  attach(world, entity, Departure, { ready: 1, settleUntil: 0, airSince: NaN });
  attach(world, entity, Supply, { fuel: vehicle.supplies.fuel, burntAt: vehicle.created });
  attach(world, entity, Ammo, vehicle.supplies.ammo);
  attach(world, entity, Wreckage, { retiredAt: NaN });
  attach(world, entity, PilotReport, { hp: NaN });
  Armaments.set(entity, { lastHeavy: {} });
  Seating.set(entity, VEHICLES[vehicle.type].seating);
  Magazines.set(entity, VEHICLE_PROFILES[vehicle.type].magazines);
  HeavyGun.set(entity, VEHICLE_PROFILES[vehicle.type].heavyGun);
  Builder.set(entity, VEHICLE_PROFILES[vehicle.type].builder);
  SupplyPoint.set(entity, VEHICLE_PROFILES[vehicle.type].supplyPoint);
  const record = new RoomVehicle(entity, vehicle);
  updateState(record.state, vehicle.state);
  Vehicle.set(entity, record);
  tag(world, entity, Vehicle);
  return record;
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
  Armaments.set(entity, undefined);
  ContactLatches.set(entity, undefined);
  Seating.set(entity, undefined);
  Magazines.set(entity, undefined);
  HeavyGun.set(entity, undefined);
  Builder.set(entity, undefined);
  SupplyPoint.set(entity, undefined);
  despawn(world, entity);
}

/** The vehicle the player is aboard, if any. */
export const vehicleOf = (
  room: { world: GameWorld },
  pilot: { vehicle_id: string | null },
): RoomVehicle | undefined =>
  pilot.vehicle_id === null ? undefined : vehicleById(room.world, pilot.vehicle_id);
