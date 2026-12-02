// The commands a player sends to the room (Game.command): one handler per path. A handler
// that answers at once returns { reply }; otherwise the room's snapshot answers.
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
  leave(game: any, r: any, p: any, b: any, options: any, path: any) {
    // Deliberate departure (tab closed): free the seat and leave at once.
    game.release(r, p);
    p.seen = game.now() - (RESUME_MS + 1);
  },
  'enter-purgatory'(game: any, r: any, p: any, b: any, options: any, path: any) {
    requireGame(b.incarnation === p.incarnation && p.life === 'dead', 'Décès périmé.');
    if (p.state.awaitingPurgatory) {
      p.state.awaitingPurgatory = false;
      game.soul(r, 'player', p.id, p.name, p.state.realm);
    }
  },
  lab(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.labCommand(r, b);
  },
  'ground-defense'(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.groundDefenseCommand(r, p, b);
  },
  sync(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.sync(r, p, b);
  },
  'purchase-sign'(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.purchaseSign(r, p, b);
  },
  'place-purchase'(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.placePurchase(r, p, b);
  },
  'fixed-dca-fire'(game: any, r: any, p: any, b: any, options: any, path: any) {
    const result = game.fixedDcaFire(r, p, b);
    if (result) return { reply: result };
  },
  'antitank-fire'(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.fixedShellFire(r, p, b, path === 'antitank-fire' ? 'antitank' : 'dcaHeavy');
  },
  'heavy-dca-fire'(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.fixedShellFire(r, p, b, path === 'antitank-fire' ? 'antitank' : 'dcaHeavy');
  },
  start(game: any, r: any, p: any, b: any, options: any, path: any) {
    if (!r.mission_started && !b.preparation) {
      r.mission_started = 1;
      r.next_wave_at = game.now() + r.balance.initialDelay * 1000;
      game.prepareWave(r);
    } else if (r.phase === 'prep' && r.preparation && b.preparation === r.preparation.id)
      // Any player may launch the announced wave before the countdown ends.
      game.startWave(r);
  },
  reset(game: any, r: any, p: any, b: any, options: any, path: any) {
    if (b.epoch !== undefined && b.epoch !== r.base.epoch)
      return { reply: game.snapshot(r, options) };
    game.resetRoom(r);
  },
  'bank-sign'(game: any, r: any, p: any, b: any, options: any, path: any) {
    requireGame(
      b.epoch === undefined || b.epoch === r.base.epoch,
      'La partie a changé. Relisez le contrat.',
    );
    requireGame(
      Number.isInteger(b.slot) && b.slot >= 0 && b.slot < 3 && Number.isSafeInteger(b.serial),
      'Contrat bancaire invalide.',
      400,
    );
    requireGame(signature(b.signature), 'Signez le contrat bancaire.');
    try {
      const cents = Math.round(r.dollars * 100);
      r.dollars = (cents + signLoan(r.bank, b.slot, b.serial, cents, r.wave)) / 100;
    } catch (e: any) {
      requireGame(false, e.message);
    }
  },
  'bed-contract'(game: any, r: any, p: any, b: any, options: any, path: any) {
    requireGame(
      p.life === 'alive' &&
        p.mode === 'foot' &&
        b.incarnation === p.incarnation &&
        b.epoch === r.base.epoch,
      'Corps ou partie périmés.',
    );
    const bed = r.equipment.find((e: any) => e.kind === 'bed' && e.slot === b.bed),
      body = game.base(r, p, b.ground);
    requireGame(
      bed && body && body.grounded && bedAccess(baseWorld(body), bed),
      'Approchez du lit avant de signer.',
    );
    requireGame(signature(b.signature), 'Signez le contrat personnel.');
    if (b.cancel) requireGame(p.bedId === bed.slot, 'Ce lit n’est pas votre point actif.');
    else requireGame(bedSpawn(bed), 'Lit impraticable.');
    p.bedId = b.cancel ? null : bed.slot;
    r.bedContracts.set(r.identityTokens.get(p.id), p.bedId);
  },
  'fall-impact'(game: any, r: any, p: any, b: any, options: any, path: any) {
    requireGame(
      p.life === 'alive' && p.mode === 'foot' && b.incarnation === p.incarnation,
      'Corps périmé.',
    );
    requireGame(
      typeof b.shot === 'string' &&
        b.shot.length < 160 &&
        Number.isFinite(b.speed) &&
        b.speed >= 0 &&
        b.speed <= 100,
      'Impact invalide.',
      400,
    );
    const impactKey = JSON.stringify(['fall', p.id, p.incarnation, b.shot]);
    if (!r.hits.has(impactKey)) {
      requireGame(r.hits.size < 128000, 'Registre d’impacts saturé.');
      r.hits.add(impactKey);
      // Debug mode: falls never hurt (issue #100).
      if (!r.lab.enabled) p.health = Math.max(0, p.health - impactDamage(b.speed));
      if (!p.health) game.kill(r, p, p.incarnation);
    }
  },
  buy(game: any, r: any, p: any, b: any, options: any, path: any) {
    requireGame(
      SHOP[b.item as keyof typeof SHOP]?.kind !== 'vehicle',
      'Signez le bon puis posez le véhicule.',
    );
    game.buy(r, p, b);
  },
  'vehicle-select'(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.vehicle(r, p, path, b);
  },
  'vehicle-sign'(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.vehicle(r, p, path, b);
  },
  'vehicle-exit'(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.vehicle(r, p, path, b);
  },
  'equipment-select'(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.equipment(r, p, path, b);
  },
  'equipment-sign'(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.equipment(r, p, path, b);
  },
  turret(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.equipment(r, p, path, b);
  },
  'seat-request'(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.seat(r, p, path, b);
  },
  'seat-sign'(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.seat(r, p, path, b);
  },
  'seat-reject'(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.seat(r, p, path, b);
  },
  'aircraft-fire'(game: any, r: any, p: any, b: any, options: any, path: any) {
    return { reply: clone(game.fire(r, p, b)) };
  },
  'fixed-dca-impacts'(game: any, r: any, p: any, b: any, options: any, path: any) {
    return { reply: game.rapidDcaImpacts(r, p, b.impacts) };
  },
  'heavy-impact'(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.heavyImpact(r, p, b);
  },
  'heavy-bounce'(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.heavyBounce(r, p, b);
  },
  'heavy-fire'(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.heavyFire(r, p, b);
  },
  hit(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.hit(r, p, b);
  },
  'friendly-hit'(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.friendly(r, p, b);
  },
  'vip-pass'(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.vipPass(r, p, b);
  },
  'purgatory-hit'(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.purgatoryHit(r, p, b);
  },
  'soul-board'(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.soulBoard(r, p, b);
  },
  blast(game: any, r: any, p: any, b: any, options: any, path: any) {
    requireGame(
      p.life === 'alive' &&
        p.mode === 'turret' &&
        typeof b.shot === 'string' &&
        b.shot.length <= 120 &&
        Array.isArray(b.p) &&
        b.p.length === 3 &&
        b.p.every(Number.isFinite),
      'Explosion invalide.',
      400,
    );
    if (!r.effects.some((e: any) => e.shot === b.shot))
      r.effects.push({
        id: ++r.effectSeq,
        kind: 'blast',
        p: b.p,
        shot: b.shot,
        radius:
          Math.min(MAP.metres(FLAK.lightRadius), Math.max(0, Number(b.radius) || 0)) || undefined,
        at: game.now(),
      });
  },
  death(game: any, r: any, p: any, b: any, options: any, path: any) {
    if (
      p.life === 'alive' &&
      p.seat === 'pilot' &&
      (b.incarnation === undefined || b.incarnation === p.incarnation)
    ) {
      const v = r.vehicles.get(p.vehicle_id);
      if (v) {
        if (b.state && validMotion(b.state)) v.state = { ...v.state, ...b.state };
        v.state.hp = 0;
        v.ready = 0;
        for (const id of [...v.seats.values()]) {
          const mate = r.pilots.get(id);
          if (mate && mate !== p) game.kill(r, mate, mate.incarnation);
        }
      }
    }
    game.kill(r, p, b.incarnation);
  },
  sign(game: any, r: any, p: any, b: any, options: any, path: any) {
    game.sign(r, p, b);
  },
};
