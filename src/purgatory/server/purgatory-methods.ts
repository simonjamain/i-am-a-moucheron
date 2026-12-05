import type { Received } from '../../engine/net/received.ts';
import { playerById } from '../../player/server/room-players.ts';
// Methods of Game for this domain; `this` is the Game (attached to its prototype), known by what
// these methods read of it (`PurgatoryRules`).
import type { Room } from '../../common/server/room.ts';
import type { Pilot } from '../../player/pilot.ts';
import {
  STAFF_ROLES,
  VIP_LANE,
  advancePurgatory,
  deskOccupant,
  isStaff,
} from '../purgatory-queue.ts';
import {
  InPurgatory,
  relayBodyReport,
  walkerById,
  walkersOf,
  type BodyReport,
  type WalkBody,
} from '../../office/walk-arena.ts';
import { requireGame } from '../../engine/net/require-game.ts';
import { addSoul } from './souls.ts';

/** What these methods read of the Game. */
interface PurgatoryRules {
  now(): number;
  once(room: Room, key: string, action: () => void): void;
  releaseSoul(room: Room, soul: WalkBody): void;
}

export const purgatoryMethods = {
  // `report` is the player's motion report, as received: relayBodyReport checks its shape.
  purgatory(this: PurgatoryRules, room: Room, player: Pilot | null = null, report: unknown = null) {
    const arena = room.purgatory,
      now = this.now(),
      bodies = walkersOf(room.world, InPurgatory);
    // A player's soul shows the player's life.
    for (const body of bodies)
      if (body.kind === 'player') body.health = playerById(room.world, body.entity!)?.health ?? 100;
    arena.obstacles = VIP_LANE;
    arena.saintDown = !!room.staff?.saint.down;
    arena.vipClosed = !!room.staff?.vipGuard.down;
    arena.host =
      bodies
        .filter((body) => body.kind === 'player')
        .map((body) => body.entity!)
        .sort()[0] || null;
    if (!arena.host) advancePurgatory(room.world, arena, now);
    else arena.time = now;
    const body = player
      ? bodies.find((body) => body.entity === player.id && body.kind === 'player')
      : undefined;
    if (body)
      relayBodyReport(room.world, InPurgatory, arena, body, report as BodyReport | null, now);
    // Souls served, freed or gone by their simulating client leave the queue.
    for (const gone of bodies.filter((body) => body.gone)) this.releaseSoul(room, gone);
    arena.desk = deskOccupant(room.world, arena)?.id ?? null;
    arena.events = arena.events.slice(-128);
    arena.revision = (arena.revision || 0) + 1;
    return body;
  },
  // VIP lane pass (docs/purgatory-queue.md): a signed slip, paid once from the
  // common fund at the wave's price; refused when the fund cannot pay it.
  // Shots in Saint Pierre's sky (docs/purgatory-sky.md), reported by their shooter
  // (trusted, cooperative game) and applied once per shot and target:
  // - an insect's soul in the queue is freed at once, paying the team as if served;
  // - Saint Pierre or the guard loses life (STAFF_HP); killed, his soul joins the queue;
  // - a staff soul loses life too; freed at STAFF_HP, he goes back to his post.
  // Players' souls are never hurt (no friendly fire on players).
  purgatoryHit(this: PurgatoryRules, room: Room, player: Pilot, request: Received) {
    requireGame(player.life === 'alive', 'Les âmes ne tirent pas.');
    requireGame(
      typeof request.shot === 'string' && request.shot.length <= 160,
      'Impact invalide.',
      400,
    );
    const targets = Array.isArray(request.targets) ? request.targets.slice(0, 64) : [];
    for (const target of targets) {
      if (!Array.isArray(target)) continue;
      const [kind, key, value] = target,
        amount = Number.isFinite(value) ? Math.max(0, value) : 0;
      if (kind === 'staff' && STAFF_ROLES.includes(key))
        this.once(room, JSON.stringify(['staff', key, request.shot]), () => {
          const staff = room.staff[key];
          if (staff.down) return;
          staff.hp = Math.max(0, staff.hp - amount);
          if (staff.hp > 0) return;
          staff.down = true;
          addSoul(room, 'enemy', 'staff:' + key, key === 'saint' ? 'Saint Pierre' : 'Vigile', key);
        });
      else if (kind === 'soul' && Number.isInteger(key))
        this.once(room, JSON.stringify(['soul', key, request.shot]), () => {
          const soul: WalkBody | undefined = walkerById(room.world, InPurgatory, key);
          if (!soul || soul.kind !== 'enemy') return;
          if (isStaff(soul.enemyType)) {
            soul.health = Math.max(0, soul.health - amount);
            if (soul.health > 0) return;
          }
          this.releaseSoul(room, soul);
        });
    }
  },
};
