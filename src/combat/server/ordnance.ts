// The room's heavy weapons in flight, as entities of its ECS world (docs/ecs.md).
//
// Heavy weapons are simulated by their shooter (src/combat/heavy-sim.ts): the room keeps each
// launch (origin, velocity, time) for the other players' display and forgets it on its impact
// report or after its lifetime plus a delay.
import { Refs, despawn, idOf, slots, spawn, tag, type GameWorld } from '../../engine/ecs/ecs.ts';
import { HEAVY } from '../armament.ts';
import type { Launch } from '../ordnance.ts';
import { IMPACT_GRACE_MS } from '../../app/server/game.ts';
import type { RoomSystem } from '../../app/server/room-schedule.ts';

/** The launch an entity stands for. */
export const Launched = new Refs<Launch>();

export function launch(world: GameWorld, record: Launch): void {
  const entity = spawn(world);
  Launched.set(entity, record);
  tag(world, entity, Launched);
}

/** The launches in flight. */
export const inFlight = (world: GameWorld): Launch[] =>
  slots(world, [Launched]).map((slot) => Launched.get(slot)!);

/** The shooter's launch with this id, if it is still in flight. */
export const launchOf = (world: GameWorld, shooter: string, shot: string): Launch | undefined =>
  inFlight(world).find((record) => record.shot === shot && record.shooter === shooter);

/** The launch leaves the room's world. */
export function land(world: GameWorld, record: Launch): void {
  for (const slot of slots(world, [Launched]))
    if (Launched.get(slot) === record) {
      Launched.set(slot, undefined);
      despawn(world, idOf(slot));
      return;
    }
}

/** A launch nobody reported is forgotten after its lifetime plus a delay. */
export const expireOrdnance: RoomSystem = (world, _seconds, { game, room, now }) => {
  for (const record of inFlight(world))
    if (now > record.at + HEAVY[record.weapon].lifetime * 1000 + IMPACT_GRACE_MS) {
      land(world, record);
      game.endOrdnance(room, record, now);
    }
};
