import type { Game } from './game.ts';
import { bedAt } from '../../economy/server/stations.ts';
import {
  isInteger,
  isSafeInteger,
  isFiniteNumber,
  type Received,
} from '../../engine/net/received.ts';
import { crewOf } from '../../player/server/room-players.ts';
// The commands a player sends to the room (Game.command): one handler per path. A handler
// that answers at once returns { reply }; otherwise the room's state follows the reply.
import type { Room } from '../../common/server/room.ts';
import type { Pilot } from '../../player/pilot.ts';
import { addSoul } from '../../purgatory/server/souls.ts';
import { FLAK } from '../../common/scale.ts';
import { MAP } from '../../common/scale.ts';
import { SHOP } from '../../economy/equipment.ts';
import { baseWorld } from '../../office/base.ts';
import { bedAccess } from '../../economy/beds.ts';
import { bedSpawn } from '../../economy/beds.ts';
import { impactDamage } from '../../engine/physics/field-physics.ts';
import { signLoan } from '../../economy/bank.ts';
import { validMotion } from '../../engine/net/network.ts';
import { RESUME_MS, clone, type SnapshotOptions } from './game.ts';
import { requireGame } from '../../engine/net/require-game.ts';
import { isSigned } from '../../engine/net/received.ts';
import { updateState, vehicleOf } from '../../vehicles/server/room-vehicles.ts';
/** A command's handler: `{ reply }` answers at once; nothing: the room's state follows the reply. */
export type CommandHandler = (
  game: Game,
  room: Room,
  player: Pilot,
  body: Received,
  options: SnapshotOptions,
) => { reply: unknown } | void;

export const COMMANDS = {
  leave(game, room, player) {
    // Deliberate departure (tab closed): free the seat at once; the next step removes the player.
    game.release(room, player);
    player.seen = game.now() - (RESUME_MS + 1);
  },
  'enter-purgatory'(game, room, player, body) {
    requireGame(body.incarnation === player.incarnation && player.life === 'dead', 'Décès périmé.');
    if (player.state.awaitingPurgatory) {
      player.state.awaitingPurgatory = false;
      addSoul(room, 'player', player.id, player.name);
    }
  },
  lab(game, room, player, body) {
    game.labCommand(room, body);
  },
  'ground-defense'(game, room, player, body) {
    game.groundDefenseCommand(room, player, body);
  },
  'ground-report'(game, room, player, body) {
    game.groundReport(room, player, body.ground);
    return { reply: {} };
  },
  'purchase-sign'(game, room, player, body) {
    game.purchaseSign(room, player, body);
  },
  'place-purchase'(game, room, player, body) {
    game.placePurchase(room, player, body);
  },
  'fixed-dca-fire'(game, room, player, body) {
    const result = game.fixedDcaFire(room, player, body);
    if (result) return { reply: result };
  },
  'antitank-fire'(game, room, player, body) {
    game.fixedShellFire(room, player, body, 'antitank');
  },
  'heavy-dca-fire'(game, room, player, body) {
    game.fixedShellFire(room, player, body, 'dcaHeavy');
  },
  start(game, room, player, body) {
    if (!room.mission_started && !body.preparation) {
      room.mission_started = 1;
      room.next_wave_at = game.now() + room.balance.initialDelay * 1000;
      game.prepareWave(room);
    } else if (
      room.phase === 'prep' &&
      room.preparation &&
      body.preparation === room.preparation.id
    )
      // Any player may launch the announced wave before the countdown ends.
      game.startWave(room);
  },
  reset(game, room, player, body, options) {
    if (body.epoch !== undefined && body.epoch !== room.base.epoch)
      return { reply: game.snapshot(room, options) };
    game.resetRoom(room);
  },
  'bank-sign'(game, room, player, body) {
    requireGame(
      body.epoch === undefined || body.epoch === room.base.epoch,
      'La partie a changé. Relisez le contrat.',
    );
    requireGame(
      isInteger(body.slot) && body.slot >= 0 && body.slot < 3 && isSafeInteger(body.serial),
      'Contrat bancaire invalide.',
      400,
    );
    requireGame(isSigned(body.signature), 'Signez le contrat bancaire.');
    try {
      const cents = Math.round(room.dollars * 100);
      room.dollars = (cents + signLoan(room.bank, body.slot, body.serial, cents, room.wave)) / 100;
    } catch (error) {
      requireGame(false, (error as Error).message);
    }
  },
  'bed-contract'(game, room, player, body) {
    requireGame(
      player.life === 'alive' &&
        player.mode === 'foot' &&
        body.incarnation === player.incarnation &&
        body.epoch === room.base.epoch,
      'Corps ou partie périmés.',
    );
    const bed = bedAt(room.world, body.bed),
      walker = game.base(room, player, body.ground);
    requireGame(
      bed && walker && walker.grounded && bedAccess(baseWorld(walker), bed),
      'Approchez du lit avant de signer.',
    );
    requireGame(isSigned(body.signature), 'Signez le contrat personnel.');
    if (body.cancel) requireGame(player.bedId === bed.slot, 'Ce lit n’est pas votre point actif.');
    else requireGame(bedSpawn(bed), 'Lit impraticable.');
    player.bedId = body.cancel ? null : bed.slot;
    const token = room.identityTokens.get(player.id);
    if (token) room.bedContracts.set(token, player.bedId);
  },
  'fall-impact'(game, room, player, body) {
    requireGame(
      player.life === 'alive' && player.mode === 'foot' && body.incarnation === player.incarnation,
      'Corps périmé.',
    );
    requireGame(
      typeof body.shot === 'string' &&
        body.shot.length < 160 &&
        isFiniteNumber(body.speed) &&
        body.speed >= 0 &&
        body.speed <= 100,
      'Impact invalide.',
      400,
    );
    const impactKey = JSON.stringify(['fall', player.id, player.incarnation, body.shot]);
    if (!room.hits.has(impactKey)) {
      requireGame(room.hits.size < 128000, 'Registre d’impacts saturé.');
      room.hits.add(impactKey);
      // Debug mode: falls never hurt (issue #100).
      if (!room.lab.enabled) player.health = Math.max(0, player.health - impactDamage(body.speed));
      if (!player.health) game.kill(room, player, player.incarnation);
    }
  },
  buy(game, room, player, body) {
    requireGame(
      SHOP[body.item as keyof typeof SHOP]?.kind !== 'vehicle',
      'Signez le bon puis posez le véhicule.',
    );
    game.buy(room, player, body);
  },
  'vehicle-select'(game, room, player, body) {
    game.vehicle(room, player, 'vehicle-select', body);
  },
  'vehicle-sign'(game, room, player, body) {
    game.vehicle(room, player, 'vehicle-sign', body);
  },
  'vehicle-exit'(game, room, player, body) {
    game.vehicle(room, player, 'vehicle-exit', body);
  },
  'equipment-select'(game, room, player, body) {
    game.equipment(room, player, 'equipment-select', body);
  },
  'equipment-sign'(game, room, player, body) {
    game.equipment(room, player, 'equipment-sign', body);
  },
  turret(game, room, player, body) {
    game.equipment(room, player, 'turret', body);
  },
  'seat-request'(game, room, player, body) {
    game.seat(room, player, 'seat-request', body);
  },
  'seat-sign'(game, room, player, body) {
    game.seat(room, player, 'seat-sign', body);
  },
  'seat-reject'(game, room, player, body) {
    game.seat(room, player, 'seat-reject', body);
  },
  'aircraft-fire'(game, room, player, body) {
    return { reply: clone(game.fire(room, player, body)) };
  },
  'fixed-dca-impacts'(game, room, player, body) {
    return { reply: game.rapidDcaImpacts(room, player, body.impacts) };
  },
  'heavy-impact'(game, room, player, body) {
    game.heavyImpact(room, player, body);
  },
  'heavy-bounce'(game, room, player, body) {
    game.heavyBounce(room, player, body);
  },
  'heavy-fire'(game, room, player, body) {
    game.heavyFire(room, player, body);
  },
  hit(game, room, player, body) {
    game.hit(room, player, body);
  },
  'friendly-hit'(game, room, player, body) {
    game.friendly(room, player, body);
  },
  'vip-pass'(game, room, player, body) {
    game.vipPass(room, player, body);
  },
  'purgatory-hit'(game, room, player, body) {
    game.purgatoryHit(room, player, body);
  },
  'soul-board'(game, room, player, body) {
    game.soulBoard(room, player, body);
  },
  blast(game, room, player, body) {
    requireGame(
      player.life === 'alive' &&
        player.mode === 'turret' &&
        typeof body.shot === 'string' &&
        body.shot.length <= 120 &&
        Array.isArray(body.p) &&
        body.p.length === 3 &&
        body.p.every(Number.isFinite),
      'Explosion invalide.',
      400,
    );
    if (!room.effects.some((effect) => effect.shot === body.shot))
      room.effects.push({
        id: ++room.effectSeq,
        kind: 'blast',
        p: body.p,
        shot: body.shot,
        radius:
          Math.min(MAP.metres(FLAK.lightRadius), Math.max(0, Number(body.radius) || 0)) ||
          undefined,
        at: game.now(),
      });
  },
  death(game, room, player, body) {
    if (
      player.life === 'alive' &&
      player.seat === 'pilot' &&
      (body.incarnation === undefined || body.incarnation === player.incarnation)
    ) {
      const vehicle = vehicleOf(room, player);
      if (vehicle) {
        if (body.state && validMotion(body.state)) updateState(vehicle.state, body.state);
        vehicle.state.hp = 0;
        vehicle.ready = 0;
        for (const mate of crewOf(room.world, vehicle.id))
          if (mate !== player) game.kill(room, mate, mate.incarnation);
      }
    }
    game.kill(room, player, body.incarnation);
  },
  sign(game, room, player, body) {
    game.sign(room, player, body);
  },
} satisfies Record<string, CommandHandler>;
