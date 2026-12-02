// @ts-nocheck -- typed loosely (parameters `any`); remaining tsc errors to fix, see docs/tasks/refactoring.md.
// Methods of Game for this domain; `this` is the Game (attached to its prototype).
import { ACTOR_UNIT } from '../../common/scale.ts';
import { OFFICE_LAYOUT } from '../../office/layout.ts';
import { SHOP } from '../equipment.ts';
import { baseBody } from '../../office/base.ts';
import { baseWorld } from '../../office/base.ts';
import { bedSpawn } from '../beds.ts';
import { deliveryStart } from '../delivery.ts';
import { deskOccupant } from '../../purgatory/purgatory-queue.ts';
import { inVipDesk } from '../../purgatory/purgatory-queue.ts';
import { isFixedDca } from '../../defenses/fixed-dca.ts';
import { isFortification } from '../../defenses/ground-fortifications.ts';
import { money } from '../../common/balance.ts';
import { purchaseCount } from '../equipment.ts';
import { shopPrice } from '../equipment.ts';
import { stationAccess } from '../../office/sortie.ts';
import { stationExit } from '../../office/sortie.ts';
import {
  groundFor,
  initialState,
  requireGame,
  signature,
  uid,
  values,
  world,
} from '../../app/server/game.js';

export const economyMethods = {
  purchaseSign(this: any, r: any, p: any, b: any) {
    requireGame(
      p.life === 'alive' &&
        (p.mode === 'foot' || !!r.vehicles.get(p.vehicle_id)) &&
        b.epoch === r.base.epoch &&
        b.incarnation === p.incarnation,
      'Approchez à pied avec votre corps actuel.',
    );
    requireGame(
      ['placement', 'vehicle'].includes(SHOP[b.item]?.kind) && signature(b.signature),
      'Signez le bon de commande.',
    );
    requireGame(
      typeof b.request === 'string' && /^[a-zA-Z0-9:_-]{8,120}$/.test(b.request),
      'Référence invalide.',
    );
    const existing = r.purchases.get(b.request);
    if (existing) {
      requireGame(existing.owner === p.id && existing.item === b.item, 'Commande déjà utilisée.');
      return;
    }
    const pending = values(r.purchases).filter((o: any) => !o.placed);
    if (p.mode === 'foot')
      requireGame(r.equipment.length + pending.length < 24, 'Limite de 24 équipements atteinte.');
    const carrier = r.vehicles.get(p.vehicle_id);
    const drop =
      carrier &&
      deliveryStart(carrier, b.item, r.deliveries.length, groundFor(r.layout, this.solids), [
        ...r.equipment,
        ...r.deliveries,
        ...values(r.vehicles).map((v: any) => ({
          x: v.state.p[0],
          y: v.state.p[1],
          z: v.state.p[2],
        })),
      ]);
    requireGame(!carrier || drop, 'Aucune colonne de livraison libre près de cet appareil.');
    const price = shopPrice(b.item, purchaseCount(this.purchaseSnapshot(r), b.item), r.balance);
    requireGame(price === b.expectedPrice, 'Le tarif a changé. Relisez le bon.');
    requireGame(r.dollars >= price, 'La caisse commune ne contient pas assez de dollars.');
    r.dollars = money(r.dollars - price);
    if (!r.lab.enabled) this.stats.purchase(r, b.item, price);
    r.purchases.set(b.request, {
      token: b.request,
      owner: p.id,
      item: b.item,
      price,
      placed: !!drop,
    });
    if (drop)
      r.deliveries.push({
        ...drop,
        fromY: drop.y,
        startedAt: this.now(),
        token: b.request,
        at: this.now(),
      });
  },
  buy(this: any, r: any, p: any, b: any, prepaid: any = null) {
    const item = SHOP[b.item],
      request = b.request;
    requireGame(
      item &&
        typeof request === 'string' &&
        /^[a-zA-Z0-9:_-]{8,120}$/.test(request) &&
        p.life === 'alive',
      'Achat invalide.',
    );
    if (r.orders.has(request)) {
      requireGame(r.orders.get(request) === b.item, 'Référence d’achat déjà utilisée.');
      return;
    }
    const price = shopPrice(b.item, purchaseCount(this.purchaseSnapshot(r), b.item), r.balance);
    requireGame(
      prepaid || b.expectedPrice === undefined || b.expectedPrice === price,
      'Le tarif a changé.',
    );
    requireGame(
      prepaid || r.dollars >= price,
      'La caisse commune ne contient pas assez de dollars.',
    );
    if (item.kind === 'placement' || (item.kind === 'vehicle' && prepaid)) {
      requireGame(
        p.mode === 'foot' &&
          b.position &&
          ['x', 'y', 'z'].every((k: any) => Number.isFinite(b.position[k])) &&
          (b.position.angle === undefined || Number.isFinite(b.position.angle)),
        'Posez cet équipement à pied.',
      );
      // The player puts it where they want: where it stands is the client's business (trust).
      requireGame(
        r.equipment.length +
          values(r.purchases).filter((o: any) => !o.placed && o !== prepaid).length <
          24,
        'Limite de 24 équipements atteinte.',
      );
      const placement = {
        x: b.position.x,
        y: b.position.y,
        z: b.position.z,
        ...(b.position.angle === undefined ? {} : { angle: b.position.angle }),
      };
      if (item.kind === 'vehicle') this.createVehicle(r, b.item, 'purchase', placement);
      else this.installEquipment(r, b.item, placement);
    } else if (item.kind === 'vehicle') this.createVehicle(r, b.item);
    if (!prepaid) {
      r.dollars = money(r.dollars - price);
      if (!r.lab.enabled) this.stats.purchase(r, b.item, price);
    }
    r.orders.set(request, b.item);
  },
  equipment(this: any, r: any, p: any, path: any, b: any) {
    requireGame(p.life === 'alive', 'Revenez à la vie avant de servir une défense.');
    if (p.mode === 'turret') {
      const s = r.equipment[p.state.turret];
      requireGame(s, 'Poste invalide.');
      const exit = stationExit(s);
      p.state.walkSpawn = {
        x: (exit.x - OFFICE_LAYOUT.base.originX) / ACTOR_UNIT,
        z: (OFFICE_LAYOUT.base.originZ - exit.z) / ACTOR_UNIT,
        y: exit.y,
        parachute: false,
      };
      this.release(r, p);
      p.mode = 'foot';
      p.state.turret = null;
      p.state.fire = false;
      return;
    }
    const s = r.equipment[b.station],
      body = this.base(r, p, b.ground);
    requireGame(
      p.mode === 'foot' &&
        Number.isInteger(b.station) &&
        (isFixedDca(s?.kind) || (isFortification(s?.kind) && s.hp > 0)) &&
        body &&
        !body.parachute &&
        stationAccess(baseWorld(body), s),
      'Approchez de la défense à pied.',
    );
    if (path === 'equipment-select') {
      if (p.state.equipmentBoarding?.station === b.station) return;
      p.state.boarding = null;
      p.state.equipmentBoarding = { station: b.station, paper: 0, token: uid() };
      return;
    }
    const current = p.state.equipmentBoarding;
    requireGame(
      path === 'equipment-sign' &&
        signature(b.signature) &&
        current?.station === b.station &&
        b.form === current.paper + 1 &&
        b.form <= 2,
      'Signez le dossier dans l’ordre.',
    );
    if (b.form === 1) {
      current.paper = 1;
      return;
    }
    requireGame(
      !this.live(r).some((x: any) => x.mode === 'turret' && x.state.turret === b.station),
      'Cette défense est déjà occupée.',
    );
    p.mode = 'turret';
    Object.assign(p.state, {
      equipmentBoarding: null,
      turret: b.station,
      turretDirection: [0, 0.3, -1],
      fire: false,
    });
  },
  sign(this: any, r: any, p: any, b: any) {
    requireGame(p.life === 'dead' && signature(b.signature), 'Signez au purgatoire.');
    const realm = world(p),
      body = this.arena(r, realm, p, b.ground),
      a = r[realm],
      s = body && r.souls.get(body.id),
      forms = 3;
    requireGame(!r.staff.saint.down, 'Saint Pierre est mort : plus personne ne ressuscite.');
    requireGame(
      body &&
        (deskOccupant(a)?.id === body.id || (s?.vip && !r.staff.vipGuard.down && inVipDesk(body))),
      'Placez votre corps dans la zone du guichet.',
    );
    requireGame(
      Number.isInteger(b.form) && b.form === s.paper + 1 && b.form <= forms,
      'Signez les documents dans l’ordre.',
    );
    s.paper = b.form;
    body.paper = b.form;
    a.events.push({
      id: ++a.eventSeq,
      at: this.now(),
      kind: 'stamp',
      origin: p.id,
      target: s.id,
      x: 0,
      z: -1,
    });
    if (b.form === forms) {
      s.status = 'gone';
      body.gone = true;
      p.health = 100;
      p.incarnation++;
      p.mode = 'foot';
      p.board_paper = 0;
      p.life = 'alive';
      p.state = initialState();
      const bed = r.equipment.find((e: any) => e.kind === 'bed' && e.slot === p.bedId),
        destination = bedSpawn(bed);
      const start = baseBody({ id: p.id, name: p.name, bay: p.bay }, this.now());
      const spawn = destination || {
        x: start.x,
        z: start.z,
        y: start.y,
        airborne: false,
        vy: 0,
        vx: 0,
        vz: 0,
        parachute: false,
      };
      p.state.walkSpawn = spawn;
      const w = baseWorld(spawn);
      p.state.p = [w.x, w.y, w.z];
      p.state.v = [0, 0, 0];
      if (p.bedId !== null && p.bedId !== undefined && !destination)
        p.state.spawnMessage = 'Lit absent ou impraticable : retour à la zone de départ.';
      r.base.bodies = (r.base.bodies || []).filter((body: any) => body.entity !== p.id);
    }
  },
};
