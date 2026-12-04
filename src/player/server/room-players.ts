// The room's players, as entities of its ECS world (docs/ecs.md): a player is one entity from
// joining to leaving, found by its id, carrying its record (`Player`). Where a player sits is on
// the player alone (`vehicle_id`, `seat`): a vehicle's crew is read from its players.
import { Refs, despawn, spawn, tag, type Entity, type GameWorld } from '../../engine/ecs/ecs.ts';
import type { Pilot } from '../pilot.ts';

/** The room's record of the player. */
export const Player = new Refs<Pilot>();

/** Each world's player entities by id, in order of arrival (the snapshots keep that order). */
const indexes = new WeakMap<GameWorld, Map<string, Entity>>();
const indexOf = (world: GameWorld): Map<string, Entity> => {
  let index = indexes.get(world);
  if (!index) indexes.set(world, (index = new Map()));
  return index;
};

/** A player joins the room (or comes back into a room started anew). */
export function addPlayer(world: GameWorld, player: Pilot): void {
  const entity = spawn(world);
  Player.set(entity, player);
  tag(world, entity, Player);
  indexOf(world).set(player.id, entity);
}

/** The player leaves the room. */
export function removePlayer(world: GameWorld, id: string): void {
  const index = indexOf(world);
  const entity = index.get(id);
  if (entity === undefined) return;
  index.delete(id);
  Player.set(entity, undefined);
  despawn(world, entity);
}

/** The room's player `id`, if it is in the room. */
export function playerById(world: GameWorld, id: string): Pilot | undefined {
  const entity = indexOf(world).get(id);
  return entity === undefined ? undefined : Player.get(entity);
}

/** The room's players, in order of arrival. */
export const roomPlayers = (world: GameWorld): Pilot[] =>
  [...indexOf(world).values()].map((entity) => Player.get(entity)!);

/** The players aboard the vehicle, whatever their seat. */
export const crewOf = (world: GameWorld, vehicleId: string): Pilot[] =>
  roomPlayers(world).filter((player) => player.vehicle_id === vehicleId && player.seat !== null);

/** The player in this seat of the vehicle, if any. */
export const occupantOf = (world: GameWorld, vehicleId: string, seat: string): Pilot | undefined =>
  crewOf(world, vehicleId).find((player) => player.seat === seat);
