import type { Game } from './game.ts';
import { bedAt } from '../../economy/server/stations.ts';
import {
  isInteger,
  isSafeInteger,
  isFiniteNumber,
  type Received,
} from '../../engine/net/received.ts';
import { crewOf, playerById } from '../../player/server/room-players.ts';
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
import { RESUME_MS, clone } from './game.ts';
import { requireGame } from '../../engine/net/require-game.ts';
import { isSigned } from '../../engine/net/received.ts';
import { updateState, vehicleOf } from '../../vehicles/server/room-vehicles.ts';
/** A command's handler: `{ reply }` answers at once; nothing: the room's state follows the reply. */
export type CommandHandler = (
  game: Game,
  room: Room,
  player: Pilot,
  body: Received,
  options: any,
  path: string,
) => { reply: unknown } | void;

export const COMMANDS = {
  leave(game: Game, room: Room, player: Pilot, body: Received, options: any, path: string) {
    // Deliberate departure (tab closed): free the seat at once; the next step removes the player.
    game.release(room, player);
    player.seen = game.now() - (RESUME_MS + 1);
  },
  'enter-purgatory'(
    game: Game,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: string,
  ) {
    requireGame(body.incarnation === player.incarnation && player.life === 'dead', 'Décès périmé.');
    if (player.state.awaitingPurgatory) {
      player.state.awaitingPurgatory = false;
      addSoul(room, 'player', player.id, player.name);
    }
  },
  lab(game: Game, room: Room, player: Pilot, body: Received, options: any, path: string) {
    game.labCommand(room, body);
  },
  'ground-defense'(
    game: Game,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: string,
  ) {
    game.groundDefenseCommand(room, player, body);
  },
  'ground-report'(
    game: Game,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: string,
  ) {
    game.groundReport(room, player, body.ground);
    return { reply: {} };
  },
  'purchase-sign'(
    game: Game,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: string,
  ) {
    game.purchaseSign(room, player, body);
  },
  'place-purchase'(
    game: Game,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: string,
  ) {
    game.placePurchase(room, player, body);
  },
  'fixed-dca-fire'(
    game: Game,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: string,
  ) {
    const result = game.fixedDcaFire(room, player, body);
    if (result) return { reply: result };
  },
  'antitank-fire'(
    game: Game,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: string,
  ) {
    game.fixedShellFire(room, player, body, path === 'antitank-fire' ? 'antitank' : 'dcaHeavy');
  },
  'heavy-dca-fire'(
    game: Game,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: string,
  ) {
    game.fixedShellFire(room, player, body, path === 'antitank-fire' ? 'antitank' : 'dcaHeavy');
  },
  start(game: Game, room: Room, player: Pilot, body: Received, options: any, path: string) {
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
  reset(game: Game, room: Room, player: Pilot, body: Received, options: any, path: string) {
    if (body.epoch !== undefined && body.epoch !== room.base.epoch)
      return { reply: game.snapshot(room, options) };
    game.resetRoom(room);
  },
  'bank-sign'(game: Game, room: Room, player: Pilot, body: Received, options: any, path: string) {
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
    } catch (error: any) {
      requireGame(false, error.message);
    }
  },
  'bed-contract'(game: Game, r: Room, p: Pilot, request: Received, options: any, path: string) {
    requireGame(
      p.life === 'alive' &&
        p.mode === 'foot' &&
        request.incarnation === p.incarnation &&
        request.epoch === r.base.epoch,
      'Corps ou partie périmés.',
    );
    const bed = bedAt(r.world, request.bed),
      body = game.base(r, p, request.ground);
    requireGame(
      bed && body && body.grounded && bedAccess(baseWorld(body), bed),
      'Approchez du lit avant de signer.',
    );
    requireGame(isSigned(request.signature), 'Signez le contrat personnel.');
    if (request.cancel) requireGame(p.bedId === bed.slot, 'Ce lit n’est pas votre point actif.');
    else requireGame(bedSpawn(bed), 'Lit impraticable.');
    p.bedId = request.cancel ? null : bed.slot;
    const token = r.identityTokens.get(p.id);
    if (token) r.bedContracts.set(token, p.bedId);
  },
  'fall-impact'(game: Game, room: Room, player: Pilot, body: Received, options: any, path: string) {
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
  buy(game: Game, room: Room, player: Pilot, body: Received, options: any, path: string) {
    requireGame(
      SHOP[body.item as keyof typeof SHOP]?.kind !== 'vehicle',
      'Signez le bon puis posez le véhicule.',
    );
    game.buy(room, player, body);
  },
  'vehicle-select'(
    game: Game,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: string,
  ) {
    game.vehicle(room, player, path, body);
  },
  'vehicle-sign'(
    game: Game,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: string,
  ) {
    game.vehicle(room, player, path, body);
  },
  'vehicle-exit'(
    game: Game,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: string,
  ) {
    game.vehicle(room, player, path, body);
  },
  'equipment-select'(
    game: Game,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: any,
  ) {
    game.equipment(room, player, path, body);
  },
  'equipment-sign'(
    game: Game,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: string,
  ) {
    game.equipment(room, player, path, body);
  },
  turret(game: Game, room: Room, player: Pilot, body: Received, options: any, path: string) {
    game.equipment(room, player, path, body);
  },
  'seat-request'(
    game: Game,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: string,
  ) {
    game.seat(room, player, path, body);
  },
  'seat-sign'(game: Game, room: Room, player: Pilot, body: Received, options: any, path: string) {
    game.seat(room, player, path, body);
  },
  'seat-reject'(game: Game, room: Room, player: Pilot, body: Received, options: any, path: string) {
    game.seat(room, player, path, body);
  },
  'aircraft-fire'(
    game: Game,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: string,
  ) {
    return { reply: clone(game.fire(room, player, body)) };
  },
  'fixed-dca-impacts'(
    game: Game,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: any,
  ) {
    return { reply: game.rapidDcaImpacts(room, player, body.impacts) };
  },
  'heavy-impact'(
    game: Game,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: string,
  ) {
    game.heavyImpact(room, player, body);
  },
  'heavy-bounce'(
    game: Game,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: string,
  ) {
    game.heavyBounce(room, player, body);
  },
  'heavy-fire'(game: Game, room: Room, player: Pilot, body: Received, options: any, path: string) {
    game.heavyFire(room, player, body);
  },
  hit(game: Game, room: Room, player: Pilot, body: Received, options: any, path: string) {
    game.hit(room, player, body);
  },
  'friendly-hit'(
    game: Game,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: string,
  ) {
    game.friendly(room, player, body);
  },
  'vip-pass'(game: Game, room: Room, player: Pilot, body: Received, options: any, path: string) {
    game.vipPass(room, player, body);
  },
  'purgatory-hit'(
    game: Game,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: string,
  ) {
    game.purgatoryHit(room, player, body);
  },
  'soul-board'(game: Game, room: Room, player: Pilot, body: Received, options: any, path: string) {
    game.soulBoard(room, player, body);
  },
  blast(game: Game, room: Room, player: Pilot, body: Received, options: any, path: string) {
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
    if (!room.effects.some((effect: any) => effect.shot === body.shot))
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
  death(game: Game, room: Room, player: Pilot, body: Received, options: any, path: string) {
    if (
      player.life === 'alive' &&
      player.seat === 'pilot' &&
      (body.incarnation === undefined || body.incarnation === player.incarnation)
    ) {
      const v = vehicleOf(room, player);
      if (v) {
        if (body.state && validMotion(body.state)) updateState(v.state, body.state);
        v.state.hp = 0;
        v.ready = 0;
        for (const mate of crewOf(room.world, v.id))
          if (mate !== player) game.kill(room, mate, mate.incarnation);
      }
    }
    game.kill(room, player, body.incarnation);
  },
  sign(game: Game, room: Room, player: Pilot, body: Received, options: any, path: string) {
    game.sign(room, player, body);
  },
} satisfies Record<string, CommandHandler>;
