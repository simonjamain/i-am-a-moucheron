// The souls of Saint Pierre's queue (docs/purgatory-queue.md), as entities of the room's ECS
// world (docs/ecs.md): one entity per soul, `Queued` to its record, and a tag for what it is
// (a player, an insect, the saint or the guard). The arena's bodies (Game.arena) walk them.
import {
  Refs,
  defineTag,
  despawn,
  idOf,
  slots,
  spawn,
  tag,
  type GameWorld,
  type QueryTerm,
} from '../../engine/ecs/ecs.ts';
import { isStaff } from '../purgatory-queue.ts';

/** A soul's record, as the room keeps it and its snapshots send it. */
export interface Soul {
  id: number;
  room: string;
  kind: 'player' | 'enemy';
  /** The player's id, or the insect's (`wave:index`) or staff member's (`staff:role`). */
  entity: string;
  name: string;
  realm: string;
  /** Enemy type (src/waves/waves.ts), or the staff role. */
  enemy_type: string;
  place: number;
  /** Forms signed at the desk. */
  paper: number;
  status: 'waiting' | 'gone';
  /** Damage taken in the queue (staff souls only). */
  damage: number;
  /** Holds the VIP lane pass. */
  vip?: boolean;
  /** Where a player who stepped out on the cloud appears in the arena. */
  spawn?: { x: number; z: number };
}

export const Queued = new Refs<Soul>();
export const PlayerSoul = defineTag('PlayerSoul');
export const InsectSoul = defineTag('InsectSoul');
/** Saint Pierre's or the guard's soul: freed, it goes back to its post. */
export const StaffSoul = defineTag('StaffSoul');

/** A new soul joins the end of the queue. */
export function addSoul(
  room: { code: string; world: GameWorld; soulSeq: number },
  kind: Soul['kind'],
  entity: string,
  name: string,
  realm = 'purgatory',
  enemyType = 'midge',
): Soul {
  const soul: Soul = {
    id: ++room.soulSeq,
    room: room.code,
    kind,
    entity,
    name,
    realm,
    enemy_type: enemyType,
    place: room.soulSeq,
    paper: 0,
    status: 'waiting',
    damage: 0,
  };
  const id = spawn(room.world);
  Queued.set(id, soul);
  tag(room.world, id, Queued);
  tag(room.world, id, kind === 'player' ? PlayerSoul : isStaff(enemyType) ? StaffSoul : InsectSoul);
  return soul;
}

/** The room's souls with these tags, in order of arrival. */
export const souls = (world: GameWorld, ...terms: QueryTerm[]): Soul[] =>
  slots(world, [Queued, ...terms])
    .map((slot) => Queued.get(slot)!)
    .sort((first, second) => first.id - second.id);

export const soulOf = (world: GameWorld, id: number): Soul | undefined =>
  souls(world).find((soul) => soul.id === id);

/** The player's own souls (one at most is waiting). */
export const soulsOfPlayer = (world: GameWorld, playerId: string): Soul[] =>
  souls(world, PlayerSoul).filter((soul) => soul.entity === playerId);

/** The player leaves the queue (lives again, dies anew, or leaves the room). */
export function leaveQueue(world: GameWorld, playerId: string): void {
  for (const soul of soulsOfPlayer(world, playerId)) soul.status = 'gone';
}

/** Gone souls leave the room's world. */
export function pruneSouls(world: GameWorld): void {
  for (const slot of [...slots(world, [Queued])])
    if (Queued.get(slot)!.status === 'gone') {
      Queued.set(slot, undefined);
      despawn(world, idOf(slot));
    }
}
