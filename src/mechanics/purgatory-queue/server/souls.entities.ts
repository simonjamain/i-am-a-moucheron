// The souls of Saint Pierre's queue (docs/purgatory-queue.md), as entities of the room's ECS
// world (docs/ecs.md): one walker of the purgatory per soul (src/mechanics/walking/walk-arena.components.ts), with a
// tag for what it is (a player, an insect, the saint or the guard). A soul waits while its
// walker exists: freed, served or gone, it leaves the world.
import { defineTag, slots, tag, type GameWorld, type QueryTerm } from '../../../engine/ecs/ecs.ts';
import {
  InPurgatory,
  Walker,
  removeWalker,
  walkersOf,
  type PlanarPoint,
  type WalkBody,
  type WalkKind,
} from '../../walking/walk-arena.components.ts';
import { ENEMY_TYPES } from '../../waves/waves.rules.ts';
import { SOUL_ENTRANCE, STAFF_HP, isStaff, spawnSoul } from '../purgatory-queue.rules.ts';

export const PlayerSoul = defineTag('PlayerSoul');
export const InsectSoul = defineTag('InsectSoul');
/** Saint Pierre's or the guard's soul: freed, it goes back to its post. */
export const StaffSoul = defineTag('StaffSoul');

/**
 * A new soul joins the end of the queue. Players appear by the sofa on the VIP side, from where
 * both queues show, or `at` where they stepped out of an aircraft on the cloud; Saint Pierre's
 * soul comes in by the same entrance and heads for the VIP window (purgatory-queue.rules.ts).
 */
export function addSoul(
  room: { world: GameWorld; soulSeq: number },
  kind: WalkKind,
  entity: string,
  name: string,
  enemyType = 'midge',
  at: PlanarPoint | null = null,
): WalkBody {
  const bodies = walkersOf(room.world, InPurgatory);
  const enters = kind === 'player' || enemyType === 'saint';
  // Those who come in together stand side by side at the entrance.
  const entering = bodies.filter((body) => !body.fixed).length;
  const body = spawnSoul(
    room.world,
    { id: ++room.soulSeq, entity, kind, name, enemyType },
    bodies.length,
    0,
    at ?? (enters ? { x: SOUL_ENTRANCE.x, z: SOUL_ENTRANCE.z + (entering % 4) * 0.6 } : undefined),
  );
  if (enters) body.face = -Math.PI / 2;
  body.maxHealth = isStaff(enemyType)
    ? STAFF_HP
    : kind === 'enemy'
      ? ENEMY_TYPES[enemyType as keyof typeof ENEMY_TYPES].hp
      : 100;
  body.health = body.maxHealth;
  tag(
    room.world,
    body.walker,
    kind === 'player' ? PlayerSoul : isStaff(enemyType) ? StaffSoul : InsectSoul,
  );
  return body;
}

/** The room's souls with these tags, in order of arrival. */
export const souls = (world: GameWorld, ...terms: QueryTerm[]): WalkBody[] =>
  slots(world, [Walker, InPurgatory, ...terms])
    .map((slot) => Walker.get(slot)!)
    .sort((first, second) => first.id - second.id);

/** The player's soul, while it waits in the queue. */
export const soulOfPlayer = (world: GameWorld, playerId: string): WalkBody | undefined =>
  souls(world, PlayerSoul).find((soul) => soul.entity === playerId);

/** The player leaves the queue (lives again, dies anew, or leaves the room). */
export function leaveQueue(world: GameWorld, playerId: string): void {
  for (const soul of souls(world, PlayerSoul))
    if (soul.entity === playerId) removeWalker(world, InPurgatory, soul);
}
