// The room's heavy weapons in flight, as entities of its ECS world (docs/ecs.md).
//
// Heavy weapons are simulated by their shooter (src/mechanics/heavy-gun/heavy-sim.system.ts): the room keeps each
// launch (origin, velocity, time) for the other players' display and forgets it on its impact
// report or after its lifetime plus a delay. A launch is never changed in place: a ricochet
// restarts its flight with a new record.
import { Refs, despawn, idOf, slots, spawn, tag, type GameWorld } from '../../../engine/ecs/ecs.ts';
import { HEAVY } from '../../magazine/armament.rules.ts';
import type { Launch } from '../ordnance.components.ts';
import type { RoomSystem } from '../../../common/server/room.ts';
import type { Room } from '../../../common/server/room.ts';

// A launch whose impact has not been reported is forgotten this long after the end of its
// lifetime.
export const IMPACT_GRACE_MS = 3000;
// Active launches kept per room: only protects the room, the shooters simulate them.
export const MAX_ORDNANCE = 10_000;
/** The launch an entity stands for: its flight since its last restart. */
export const Launched = new Refs<Readonly<Launch>>();

export function launch(world: GameWorld, record: Launch): void {
  const entity = spawn(world);
  Launched.set(entity, record);
  tag(world, entity, Launched);
}

/** The launches in flight. */
export const inFlight = (world: GameWorld): Readonly<Launch>[] =>
  slots(world, [Launched]).map((slot) => Launched.get(slot)!);

/** The shooter's launch with this id, if it is still in flight. */
export const launchOf = (
  world: GameWorld,
  shooter: string,
  shot: string,
): Readonly<Launch> | undefined =>
  inFlight(world).find((record) => record.shot === shot && record.shooter === shooter);

/** A ricochet reported by the shooter: the flight restarts from there. */
export function rebound(
  world: GameWorld,
  record: Readonly<Launch>,
  restart: Pick<Launch, 'p' | 'v' | 'age' | 'updated' | 'bounces'>,
): void {
  for (const slot of slots(world, [Launched]))
    if (Launched.get(slot) === record) {
      Launched.set(slot, { ...record, ...restart });
      return;
    }
}

/** The launch leaves the room's world. */
export function land(world: GameWorld, record: Readonly<Launch>): void {
  for (const slot of slots(world, [Launched]))
    if (Launched.get(slot) === record) {
      Launched.set(slot, undefined);
      despawn(world, idOf(slot));
      return;
    }
}

/** What the ordnance's systems ask of the room's rules (src/app/server/game.ts). */
interface OrdnanceRules {
  endOrdnance(room: Room, shot: Launch, now: number): void;
}
/** A launch nobody reported is forgotten after its lifetime plus a delay. */
export const expireOrdnance: RoomSystem<OrdnanceRules> = (world, _seconds, { game, room, now }) => {
  for (const record of inFlight(world))
    if (now > record.at + HEAVY[record.weapon].lifetime * 1000 + IMPACT_GRACE_MS) {
      land(world, record);
      game.endOrdnance(room, record, now);
    }
};
