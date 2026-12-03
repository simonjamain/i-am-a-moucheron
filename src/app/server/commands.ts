import { isInteger, isSafeInteger, isFiniteNumber, type Received } from './received.ts';
// The commands a player sends to the room (Game.command): one handler per path. A handler
// that answers at once returns { reply }; otherwise the room's snapshot answers.
import { vehicleOf, type Pilot, type Room } from './room-state.ts';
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
import { RESUME_MS, clone, requireGame, signature } from './game.js';
export const COMMANDS = {
  leave(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    // Deliberate departure (tab closed): free the seat and leave at once.
    game.release(room, player);
    player.seen = game.now() - (RESUME_MS + 1);
  },
  'enter-purgatory'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    requireGame(body.incarnation === player.incarnation && player.life === 'dead', 'Décès périmé.');
    if (player.state.awaitingPurgatory) {
      player.state.awaitingPurgatory = false;
      addSoul(room, 'player', player.id, player.name, player.state.realm);
    }
  },
  lab(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.labCommand(room, body);
  },
  'ground-defense'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.groundDefenseCommand(room, player, body);
  },
  sync(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.sync(room, player, body);
  },
  'purchase-sign'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.purchaseSign(room, player, body);
  },
  'place-purchase'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.placePurchase(room, player, body);
  },
  'fixed-dca-fire'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    const result = game.fixedDcaFire(room, player, body);
    if (result) return { reply: result };
  },
  'antitank-fire'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.fixedShellFire(room, player, body, path === 'antitank-fire' ? 'antitank' : 'dcaHeavy');
  },
  'heavy-dca-fire'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.fixedShellFire(room, player, body, path === 'antitank-fire' ? 'antitank' : 'dcaHeavy');
  },
  start(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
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
  reset(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    if (body.epoch !== undefined && body.epoch !== room.base.epoch)
      return { reply: game.snapshot(room, options) };
    game.resetRoom(room);
  },
  'bank-sign'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    requireGame(
      body.epoch === undefined || body.epoch === room.base.epoch,
      'La partie a changé. Relisez le contrat.',
    );
    requireGame(
      isInteger(body.slot) && body.slot >= 0 && body.slot < 3 && isSafeInteger(body.serial),
      'Contrat bancaire invalide.',
      400,
    );
    requireGame(signature(body.signature), 'Signez le contrat bancaire.');
    try {
      const cents = Math.round(room.dollars * 100);
      room.dollars = (cents + signLoan(room.bank, body.slot, body.serial, cents, room.wave)) / 100;
    } catch (error: any) {
      requireGame(false, error.message);
    }
  },
  'bed-contract'(game: any, r: Room, p: Pilot, request: Received, options: any, path: any) {
    requireGame(
      p.life === 'alive' &&
        p.mode === 'foot' &&
        request.incarnation === p.incarnation &&
        request.epoch === r.base.epoch,
      'Corps ou partie périmés.',
    );
    const bed = r.equipment.find((e: any) => e.kind === 'bed' && e.slot === request.bed),
      body = game.base(r, p, request.ground);
    requireGame(
      bed && body && body.grounded && bedAccess(baseWorld(body), bed),
      'Approchez du lit avant de signer.',
    );
    requireGame(signature(request.signature), 'Signez le contrat personnel.');
    if (request.cancel) requireGame(p.bedId === bed.slot, 'Ce lit n’est pas votre point actif.');
    else requireGame(bedSpawn(bed), 'Lit impraticable.');
    p.bedId = request.cancel ? null : bed.slot;
    const token = r.identityTokens.get(p.id);
    if (token) r.bedContracts.set(token, p.bedId);
  },
  'fall-impact'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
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
  buy(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    requireGame(
      SHOP[body.item as keyof typeof SHOP]?.kind !== 'vehicle',
      'Signez le bon puis posez le véhicule.',
    );
    game.buy(room, player, body);
  },
  'vehicle-select'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.vehicle(room, player, path, body);
  },
  'vehicle-sign'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.vehicle(room, player, path, body);
  },
  'vehicle-exit'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.vehicle(room, player, path, body);
  },
  'equipment-select'(
    game: any,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: any,
  ) {
    game.equipment(room, player, path, body);
  },
  'equipment-sign'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.equipment(room, player, path, body);
  },
  turret(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.equipment(room, player, path, body);
  },
  'seat-request'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.seat(room, player, path, body);
  },
  'seat-sign'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.seat(room, player, path, body);
  },
  'seat-reject'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.seat(room, player, path, body);
  },
  'aircraft-fire'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    return { reply: clone(game.fire(room, player, body)) };
  },
  'fixed-dca-impacts'(
    game: any,
    room: Room,
    player: Pilot,
    body: Received,
    options: any,
    path: any,
  ) {
    return { reply: game.rapidDcaImpacts(room, player, body.impacts) };
  },
  'heavy-impact'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.heavyImpact(room, player, body);
  },
  'heavy-bounce'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.heavyBounce(room, player, body);
  },
  'heavy-fire'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.heavyFire(room, player, body);
  },
  hit(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.hit(room, player, body);
  },
  'friendly-hit'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.friendly(room, player, body);
  },
  'vip-pass'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.vipPass(room, player, body);
  },
  'purgatory-hit'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.purgatoryHit(room, player, body);
  },
  'soul-board'(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.soulBoard(room, player, body);
  },
  blast(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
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
  death(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    if (
      player.life === 'alive' &&
      player.seat === 'pilot' &&
      (body.incarnation === undefined || body.incarnation === player.incarnation)
    ) {
      const v = vehicleOf(room, player);
      if (v) {
        if (body.state && validMotion(body.state)) v.state = { ...v.state, ...body.state };
        v.state.hp = 0;
        v.ready = 0;
        for (const id of [...v.seats.values()]) {
          const mate = room.pilots.get(id);
          if (mate && mate !== player) game.kill(room, mate, mate.incarnation);
        }
      }
    }
    game.kill(room, player, body.incarnation);
  },
  sign(game: any, room: Room, player: Pilot, body: Received, options: any, path: any) {
    game.sign(room, player, body);
  },
};
