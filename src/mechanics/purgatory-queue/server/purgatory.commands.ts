// Methods of Game for this domain; `this` is the Game (attached to its prototype), known by what
// these methods read of it (`PurgatoryRules`).
import type { Received } from '../../../engine/net/received.ts';
import { playerById, occupantOf } from '../../player/server/room-players.entities.ts';
import type { RoomVehicle } from '../../vehicle/server/room-vehicles.entities.ts';
import type { Room } from '../../../common/server/room.ts';
import type { Pilot } from '../../player/pilot.components.ts';
import {
  STAFF_ROLES,
  VIP_LANE,
  advancePurgatory,
  deskOccupant,
  isStaff,
  STAFF_HP,
  vipPrice,
} from '../purgatory-queue.rules.ts';
import {
  InPurgatory,
  relayBodyReport,
  walkerById,
  walkersOf,
  type BodyReport,
  type WalkBody,
  removeWalker,
} from '../../walking/walk-arena.components.ts';
import { requireGame } from '../../../engine/net/require-game.ts';
import { addSoul, leaveQueue, soulOfPlayer } from './souls.entities.ts';
import { ENEMY_TYPES } from '../../waves/waves.rules.ts';
import { leaveDeck } from '../../base/base.rules.ts';
import { freshPost, initialState, realmOf } from '../../player/pilot.components.ts';
import { worldArena, PURGATORY_FRAME } from '../../walking/arena-frame.rules.ts';
import { vehicleById } from '../../vehicle/server/room-vehicles.entities.ts';
import { inSky } from '../../base/sky-passage.rules.ts';
import { seatsOf } from '../../seating/seat-posts.rules.ts';
import { Seating } from '../../seating/seating.components.ts';
import { isSigned } from '../../../engine/net/received.ts';
import { money } from '../../../common/balance.ts';

/** What these methods read of the Game. */
interface PurgatoryRules {
  now(): number;
  once(room: Room, key: string, action: () => void): void;
  releaseSoul(room: Room, soul: WalkBody): void;
  reward(room: Room, amount: number): void;
  assign(room: Room, player: Pilot, vehicle: RoomVehicle, seat: string): void;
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
  // The soul leaves the queue, once. A freed staff soul goes back to its post, unhurt; an
  // insect's pays the team.
  releaseSoul(this: PurgatoryRules, room: Room, soul: WalkBody) {
    if (walkerById(room.world, InPurgatory, soul.id) !== soul) return;
    removeWalker(room.world, InPurgatory, soul);
    if (isStaff(soul.enemyType)) room.staff[soul.enemyType] = { hp: STAFF_HP, down: false };
    else if (soul.kind === 'enemy')
      this.reward(room, ENEMY_TYPES[soul.enemyType as keyof typeof ENEMY_TYPES].power);
  },
  // A player on foot on Saint Pierre's cloud is in the purgatory (docs/purgatory-sky.md):
  // a soul of the queue, whatever brought him there, standing where he stepped out.
  toPurgatory(this: PurgatoryRules, room: Room, player: Pilot, world: { x: number; z: number }) {
    leaveDeck(room.world, player.id);
    leaveQueue(room.world, player.id);
    player.life = 'dead';
    player.incarnation++;
    player.mode = 'foot';
    player.board_paper = 0;
    player.awaitingPurgatory = false;
    player.state = initialState();
    player.post = freshPost();
    const at = worldArena(PURGATORY_FRAME, world.x, world.z);
    addSoul(room, 'player', player.id, player.name, undefined, {
      x: Math.max(-9.5, Math.min(9.5, at.x)),
      z: Math.max(0.5, Math.min(78, at.z)),
    });
  },
  // A soul climbs into an aircraft standing in Saint Pierre's sky (on the cloud): it
  // leaves the queue and lives again, in that seat (docs/purgatory-sky.md).
  soulBoard(this: PurgatoryRules, room: Room, player: Pilot, request: Received) {
    requireGame(
      player.life === 'dead' && realmOf(player) === 'purgatory',
      'Seule une âme peut embarquer ici.',
    );
    const vehicle =
      typeof request.vehicle === 'string' ? vehicleById(room.world, request.vehicle) : undefined;
    requireGame(
      vehicle && vehicle.state.hp > 0 && inSky(vehicle.state.p?.[1] ?? 0),
      'Appareil hors du ciel.',
    );
    const seat = seatsOf(Seating.get(vehicle.entity)!).find(
      (seat) => !occupantOf(room.world, vehicle.id, seat),
    );
    requireGame(seat, 'Aucune place libre.');
    leaveQueue(room.world, player.id);
    player.life = 'alive';
    player.health = 100;
    player.incarnation++;
    player.board_paper = 0;
    player.state = initialState();
    player.post = freshPost();
    this.assign(room, player, vehicle, seat);
  },
  vipPass(this: PurgatoryRules, room: Room, player: Pilot, body: Received) {
    requireGame(
      player.life === 'dead' && realmOf(player) === 'purgatory' && isSigned(body.signature),
      'Signez le coupe-file au purgatoire.',
    );
    requireGame(!room.staff.vipGuard.down, 'Le vigile est mort : l’accès VIP est fermé.');
    requireGame(
      body.epoch === room.base.epoch && body.incarnation === player.incarnation,
      'Partie ou décès périmés.',
    );
    const soul = soulOfPlayer(room.world, player.id);
    requireGame(soul, 'Âme absente de la file.');
    if (soul.vip) return;
    const price = vipPrice(room.wave);
    requireGame(
      Math.round(room.dollars * 100) >= price * 100,
      `Caisse commune insuffisante : le coupe-file coûte ${price} $.`,
    );
    room.dollars = money(room.dollars - price);
    soul.vip = true;
  },
};
