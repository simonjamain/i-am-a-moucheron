// The room's players, as entities of its ECS world (docs/ecs.md): a player is one entity from
// joining to leaving, found by its id, carrying its record (`Player`, a `RoomPlayer`). Its
// numbers live in its columns, the only copy, which the record reads and writes: its life
// (`PlayerLife`), its post (`PlayerPost`), its presence (`PlayerPresence`), its place in the
// room (`PlayerBerth`). Where a player sits is on the player alone (`Seating`): a vehicle's crew
// is read from its players.
import {
  Refs,
  attach,
  defineComponent,
  despawn,
  spawn,
  tag,
  type Entity,
  type GameWorld,
} from '../../../engine/ecs/ecs.ts';
import type { Pilot, PilotPost, PilotState } from '../pilot.components.ts';

const LIVES = ['alive', 'dead'] as const;
const MODES = ['foot', 'flight', 'crew', 'turret'] as const;
type Life = (typeof LIVES)[number];
type Mode = (typeof MODES)[number];

/** Alive or dead (index in `LIVES`), hit points, and the life's number (bumped at each death). */
export const PlayerLife = defineComponent('PlayerLife', {
  life: Uint8Array,
  health: Float64Array,
  incarnation: Float64Array,
  /** Dead, watching the office before entering the purgatory. */
  awaitingPurgatory: Uint8Array,
});
/** On foot, flying, crewing or at a defence (index in `MODES`), the post's number, forms signed to board. */
export const PlayerPost = defineComponent('PlayerPost', {
  mode: Uint8Array,
  occupation: Float64Array,
  boardPaper: Float64Array,
});
/** Last message from its client (server ms). */
export const PlayerPresence = defineComponent('PlayerPresence', {
  seen: Float64Array,
});
/** Its bay on the deck, its colour's rank, its bed (NaN: none). */
export const PlayerBerth = defineComponent('PlayerBerth', {
  bay: Float64Array,
  colorSequence: Float64Array,
  bedId: Float64Array,
});

/** The vehicle and seat the player sits in: replaced at each change, never changed in place. */
export const Seating = new Refs<Readonly<{ vehicle: string | null; seat: string | null }>>();

/** What a player is made of: its identity, its numbers, its seat and its reported state. */
export type PlayerFields = Pilot;

const codeOf = <Name extends string>(names: readonly Name[], name: string, what: string) => {
  const code = names.indexOf(name as Name);
  if (code < 0) throw Error(`Unknown ${what}: ${name}`);
  return code;
};

/**
 * The room's record of a player: what it is, and its columns read and written as properties.
 * The same object while the player is in the room, even when the room starts anew.
 */
export class RoomPlayer implements Pilot {
  #entity: Entity;
  readonly id: string;
  readonly room: string;
  readonly name: string;
  readonly appearance: string;
  /** What its client last reported (merged as received: an open record). */
  state: PilotState;
  /** Its paperwork and post, replaced when it dies or lives again. */
  post: PilotPost;
  constructor(entity: Entity, fields: PlayerFields) {
    this.#entity = entity;
    this.id = fields.id;
    this.room = fields.room;
    this.name = fields.name;
    this.appearance = fields.appearance;
    this.state = fields.state;
    this.post = fields.post;
  }
  get entity(): Entity {
    return this.#entity;
  }
  /** The record now stands for `entity` (the room started anew in another world). */
  rebind(entity: Entity): void {
    this.#entity = entity;
  }
  get life(): Life {
    return LIVES[PlayerLife.life.get(this.#entity)]!;
  }
  set life(life: string) {
    PlayerLife.life.set(this.#entity, codeOf(LIVES, life, 'life'));
  }
  get health(): number {
    return PlayerLife.health.get(this.#entity);
  }
  set health(health: number) {
    PlayerLife.health.set(this.#entity, health);
  }
  /** Bumped at each death: a command of a former life is refused. */
  get incarnation(): number {
    return PlayerLife.incarnation.get(this.#entity);
  }
  set incarnation(incarnation: number) {
    PlayerLife.incarnation.set(this.#entity, incarnation);
  }
  /** Dead, watching the office before entering the purgatory. */
  get awaitingPurgatory(): boolean {
    return PlayerLife.awaitingPurgatory.get(this.#entity) === 1;
  }
  set awaitingPurgatory(awaiting: boolean) {
    PlayerLife.awaitingPurgatory.set(this.#entity, awaiting ? 1 : 0);
  }
  get mode(): Mode {
    return MODES[PlayerPost.mode.get(this.#entity)]!;
  }
  set mode(mode: string) {
    PlayerPost.mode.set(this.#entity, codeOf(MODES, mode, 'mode'));
  }
  /** Bumped at each change of post: a command for a former post is refused. */
  get occupation(): number {
    return PlayerPost.occupation.get(this.#entity);
  }
  set occupation(occupation: number) {
    PlayerPost.occupation.set(this.#entity, occupation);
  }
  get board_paper(): number {
    return PlayerPost.boardPaper.get(this.#entity);
  }
  set board_paper(forms: number) {
    PlayerPost.boardPaper.set(this.#entity, forms);
  }
  /** Server clock (ms) of the last message from its client. */
  get seen(): number {
    return PlayerPresence.seen.get(this.#entity);
  }
  set seen(at: number) {
    PlayerPresence.seen.set(this.#entity, at);
  }
  get bay(): number {
    return PlayerBerth.bay.get(this.#entity);
  }
  set bay(bay: number) {
    PlayerBerth.bay.set(this.#entity, bay);
  }
  get colorSequence(): number {
    return PlayerBerth.colorSequence.get(this.#entity);
  }
  set colorSequence(rank: number) {
    PlayerBerth.colorSequence.set(this.#entity, rank);
  }
  get bedId(): number | null {
    const bed = PlayerBerth.bedId.get(this.#entity);
    return Number.isNaN(bed) ? null : bed;
  }
  set bedId(bed: number | null | undefined) {
    PlayerBerth.bedId.set(this.#entity, bed ?? NaN);
  }
  get vehicle_id(): string | null {
    return Seating.get(this.#entity)?.vehicle ?? null;
  }
  set vehicle_id(vehicle: string | null) {
    this.#seat(vehicle, this.seat);
  }
  get seat(): string | null {
    return Seating.get(this.#entity)?.seat ?? null;
  }
  set seat(seat: string | null) {
    this.#seat(this.vehicle_id, seat);
  }
  #seat(vehicle: string | null, seat: string | null): void {
    Seating.set(this.#entity, vehicle === null && seat === null ? undefined : { vehicle, seat });
  }
}

/** The player as snapshots and replies send it. */
export const playerView = (player: RoomPlayer): Pilot => ({
  id: player.id,
  bedId: player.bedId,
  room: player.room,
  name: player.name,
  appearance: player.appearance,
  bay: player.bay,
  colorSequence: player.colorSequence,
  seen: player.seen,
  life: player.life,
  mode: player.mode,
  health: player.health,
  incarnation: player.incarnation,
  awaitingPurgatory: player.awaitingPurgatory,
  occupation: player.occupation,
  board_paper: player.board_paper,
  vehicle_id: player.vehicle_id,
  seat: player.seat,
  state: player.state,
  post: player.post,
});

/** The room's record of the player. */
export const Player = new Refs<RoomPlayer>();

/** Each world's player entities by id, in order of arrival (the snapshots keep that order). */
const indexes = new WeakMap<GameWorld, Map<string, Entity>>();
const indexOf = (world: GameWorld): Map<string, Entity> => {
  let index = indexes.get(world);
  if (!index) indexes.set(world, (index = new Map()));
  return index;
};

/** A new entity of `world` for the player, its columns attached. */
function spawnPlayer(world: GameWorld, id: string): Entity {
  const entity = spawn(world);
  attach(world, entity, PlayerLife);
  attach(world, entity, PlayerPost);
  attach(world, entity, PlayerPresence);
  attach(world, entity, PlayerBerth);
  tag(world, entity, Player);
  indexOf(world).set(id, entity);
  return entity;
}

/** A player joins the room with these fields. */
export function addPlayer(world: GameWorld, fields: PlayerFields): RoomPlayer {
  const entity = spawnPlayer(world, fields.id);
  const player = new RoomPlayer(entity, fields);
  Player.set(entity, player);
  Object.assign(player, playerNumbers(fields));
  return player;
}

/** The fields kept in the columns and seating. */
const playerNumbers = (fields: PlayerFields) => ({
  life: fields.life,
  health: fields.health,
  incarnation: fields.incarnation,
  awaitingPurgatory: !!fields.awaitingPurgatory,
  mode: fields.mode,
  occupation: fields.occupation,
  board_paper: fields.board_paper,
  seen: fields.seen,
  bay: fields.bay,
  colorSequence: fields.colorSequence,
  bedId: fields.bedId,
  vehicle_id: fields.vehicle_id,
  seat: fields.seat,
});

/**
 * The room starts anew in another world: its players go with it, the same records (whoever
 * holds one keeps using it). `start` clears the old world and returns the new one.
 */
export function carryPlayers(from: GameWorld, start: () => GameWorld): RoomPlayer[] {
  const carried = roomPlayers(from).map((player) => ({ player, numbers: playerNumbers(player) }));
  const to = start();
  for (const { player, numbers } of carried) {
    const entity = spawnPlayer(to, player.id);
    player.rebind(entity);
    Player.set(entity, player);
    Object.assign(player, numbers);
  }
  return carried.map(({ player }) => player);
}

/** The player leaves the room. */
export function removePlayer(world: GameWorld, id: string): void {
  const index = indexOf(world);
  const entity = index.get(id);
  if (entity === undefined) return;
  index.delete(id);
  Player.set(entity, undefined);
  Seating.set(entity, undefined);
  despawn(world, entity);
}

/** The room's player `id`, if it is in the room. */
export function playerById(world: GameWorld, id: string): RoomPlayer | undefined {
  const entity = indexOf(world).get(id);
  return entity === undefined ? undefined : Player.get(entity);
}

/** The room's players, in order of arrival. */
export const roomPlayers = (world: GameWorld): RoomPlayer[] =>
  [...indexOf(world).values()].map((entity) => Player.get(entity)!);

/** The players aboard the vehicle, whatever their seat. */
export const crewOf = (world: GameWorld, vehicleId: string): RoomPlayer[] =>
  roomPlayers(world).filter((player) => player.vehicle_id === vehicleId && player.seat !== null);

/** The player in this seat of the vehicle, if any. */
export const occupantOf = (
  world: GameWorld,
  vehicleId: string,
  seat: string,
): RoomPlayer | undefined => crewOf(world, vehicleId).find((player) => player.seat === seat);
