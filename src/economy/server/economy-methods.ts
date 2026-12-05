// Methods of Game for this domain; `this` is the Game (attached to its prototype), known by what
// these methods read of it (`EconomyRules`).
import {
  isInteger,
  isKeyOf,
  isPlacement,
  isRequestToken,
  type Received,
  isSigned,
} from '../../engine/net/received.ts';
import { bedAt, installStation, stationCount, stationList, stationOf } from './stations.ts';
import { ACTOR_UNIT } from '../../common/scale.ts';
import { OFFICE_LAYOUT } from '../../office/layout.ts';
import { SHOP, purchaseCount, shopPrice } from '../equipment.ts';
import { baseStart, leaveDeck, baseWorld } from '../../office/base.ts';
import { bedSpawn } from '../beds.ts';
import { deliveryStart } from '../delivery.ts';
import { deskOccupant, inVipDesk } from '../../purgatory/purgatory-queue.ts';
import { isFixedDca } from '../../defenses/fixed-dca.ts';
import { isFortification } from '../../defenses/ground-fortifications.ts';
import { money } from '../../common/balance.ts';
import { stationAccess, stationExit } from '../../office/sortie.ts';
import { type Room } from '../../common/server/room.ts';
import { initialState, type Pilot, realmOf } from '../../player/pilot.ts';
import { leaveQueue } from '../../purgatory/server/souls.ts';
import { dropParcel, parcels } from './deliveries.ts';
import { groundFor } from '../../office/server/office-physics.ts';
import { requireGame } from '../../engine/net/require-game.ts';
import { randomUUID } from 'node:crypto';
import { roomVehicles, vehicleOf, type RoomVehicle } from '../../vehicles/server/room-vehicles.ts';
import type { Collider } from '../../engine/physics/oriented-collider.ts';
import type { WalkBody } from '../../office/walk-arena.ts';
import type { Purchase, PurchaseSnapshot } from '../equipment.ts';
import { inSky } from '../../office/sky-passage.ts';

/** The commands that take or leave a defence's post. */
export type EquipmentPath = 'equipment-select' | 'equipment-sign' | 'turret';
/** Where a bought item stands, as its buyer put it. */
type Placement = { x: number; y: number; z: number; angle?: number };
/** What these methods read of the Game. */
interface EconomyRules {
  now(): number;
  /** The layout's solids the parcels land on. */
  readonly solids: readonly Collider[];
  live(room: Room): Pilot[];
  base(room: Room, player: Pilot, report: unknown): WalkBody | undefined;
  purgatory(room: Room, player: Pilot, report: unknown): WalkBody | undefined;
  release(room: Room, player: Pilot): void;
  purchaseSnapshot(room: Room): PurchaseSnapshot;
  playerPosition(room: Room, player: Pilot): number[] | null;
  buy(room: Room, player: Pilot, body: Received, prepaid?: Purchase | null): unknown;
  createVehicle(room: Room, type: string, origin?: string, placement?: Placement): RoomVehicle;
}

export const economyMethods = {
  purchaseSign(this: EconomyRules, room: Room, player: Pilot, body: Received) {
    requireGame(
      player.life === 'alive' &&
        (player.mode === 'foot' || !!vehicleOf(room, player)) &&
        body.epoch === room.base.epoch &&
        body.incarnation === player.incarnation,
      'Approchez à pied avec votre corps actuel.',
    );
    requireGame(
      isKeyOf(SHOP, body.item) &&
        ['placement', 'vehicle'].includes(SHOP[body.item].kind) &&
        isSigned(body.signature),
      'Signez le bon de commande.',
    );
    requireGame(isRequestToken(body.request), 'Référence invalide.');
    const existing = room.purchases.get(body.request);
    if (existing) {
      requireGame(
        existing.owner === player.id && existing.item === body.item,
        'Commande déjà utilisée.',
      );
      return;
    }
    const pending = [...room.purchases.values()].filter((order) => !order.placed);
    if (player.mode === 'foot')
      requireGame(
        stationCount(room.world) + pending.length < 24,
        'Limite de 24 équipements atteinte.',
      );
    const carrier = vehicleOf(room, player);
    const drop =
      carrier &&
      deliveryStart(
        carrier,
        body.item,
        parcels(room.world).length,
        groundFor(room.layout, this.solids),
        [
          ...stationList(room.world),
          ...parcels(room.world),
          ...[...roomVehicles(room.world)].map((vehicle: RoomVehicle) => ({
            x: vehicle.state.p[0],
            y: vehicle.state.p[1],
            z: vehicle.state.p[2],
          })),
        ],
      );
    requireGame(!carrier || drop, 'Aucune colonne de livraison libre près de cet appareil.');
    const price = shopPrice(
      body.item,
      purchaseCount(this.purchaseSnapshot(room), body.item),
      room.balance,
    );
    requireGame(price === body.expectedPrice, 'Le tarif a changé. Relisez le bon.');
    requireGame(room.dollars >= price, 'La caisse commune ne contient pas assez de dollars.');
    room.dollars = money(room.dollars - price);
    room.purchases.set(body.request, {
      token: body.request,
      owner: player.id,
      item: body.item,
      price,
      placed: !!drop,
    });
    if (drop)
      dropParcel(room.world, {
        ...drop,
        fromY: drop.y,
        startedAt: this.now(),
        token: body.request,
        at: this.now(),
      });
  },
  buy(
    this: EconomyRules,
    room: Room,
    player: Pilot,
    body: Received,
    prepaid: Purchase | null = null,
  ) {
    const request = body.request;
    requireGame(
      isKeyOf(SHOP, body.item) && isRequestToken(request) && player.life === 'alive',
      'Achat invalide.',
    );
    const item = SHOP[body.item];
    if (room.orders.has(request)) {
      requireGame(room.orders.get(request) === body.item, 'Référence d’achat déjà utilisée.');
      return;
    }
    const price = shopPrice(
      body.item,
      purchaseCount(this.purchaseSnapshot(room), body.item),
      room.balance,
    );
    requireGame(
      prepaid || body.expectedPrice === undefined || body.expectedPrice === price,
      'Le tarif a changé.',
    );
    requireGame(
      prepaid || room.dollars >= price,
      'La caisse commune ne contient pas assez de dollars.',
    );
    if (item.kind === 'placement' || (item.kind === 'vehicle' && prepaid)) {
      requireGame(
        player.mode === 'foot' && isPlacement(body.position),
        'Posez cet équipement à pied.',
      );
      // The player puts it where they want: where it stands is the client's business (trust).
      requireGame(
        stationCount(room.world) +
          [...room.purchases.values()].filter((order) => !order.placed && order !== prepaid)
            .length <
          24,
        'Limite de 24 équipements atteinte.',
      );
      const placement = {
        x: body.position.x,
        y: body.position.y,
        z: body.position.z,
        ...(body.position.angle === undefined ? {} : { angle: body.position.angle }),
      };
      if (item.kind === 'vehicle') this.createVehicle(room, body.item, 'purchase', placement);
      else installStation(room.world, body.item, placement);
    } else if (item.kind === 'vehicle') this.createVehicle(room, body.item);
    if (!prepaid) {
      room.dollars = money(room.dollars - price);
    }
    room.orders.set(request, body.item);
  },
  equipment(this: EconomyRules, room: Room, player: Pilot, path: EquipmentPath, request: Received) {
    requireGame(player.life === 'alive', 'Revenez à la vie avant de servir une défense.');
    if (player.mode === 'turret') {
      const station = stationOf(room.world, player.state.turret);
      requireGame(station, 'Poste invalide.');
      const exit = stationExit(station);
      player.state.walkSpawn = {
        x: (exit.x - OFFICE_LAYOUT.base.originX) / ACTOR_UNIT,
        z: (OFFICE_LAYOUT.base.originZ - exit.z) / ACTOR_UNIT,
        y: exit.y,
        parachute: false,
      };
      this.release(room, player);
      player.mode = 'foot';
      player.state.turret = null;
      player.state.fire = false;
      return;
    }
    const requestedStation = stationOf(room.world, request.station),
      body = this.base(room, player, request.ground);
    requireGame(
      player.mode === 'foot' &&
        isInteger(request.station) &&
        (isFixedDca(requestedStation?.kind) ||
          (isFortification(requestedStation?.kind) && (requestedStation.hp ?? 0) > 0)) &&
        body &&
        !body.parachute &&
        stationAccess(baseWorld(body), requestedStation),
      'Approchez de la défense à pied.',
    );
    if (path === 'equipment-select') {
      if (player.state.equipmentBoarding?.station === request.station) return;
      player.state.boarding = null;
      player.state.equipmentBoarding = { station: request.station, paper: 0, token: randomUUID() };
      return;
    }
    const current = player.state.equipmentBoarding;
    requireGame(
      path === 'equipment-sign' &&
        isSigned(request.signature) &&
        current?.station === request.station &&
        isInteger(request.form) &&
        request.form === current.paper + 1 &&
        request.form <= 2,
      'Signez le dossier dans l’ordre.',
    );
    if (request.form === 1) {
      current.paper = 1;
      return;
    }
    requireGame(
      !this.live(room).some(
        (other) => other.mode === 'turret' && other.state.turret === request.station,
      ),
      'Cette défense est déjà occupée.',
    );
    player.mode = 'turret';
    Object.assign(player.state, {
      equipmentBoarding: null,
      turret: request.station,
      turretDirection: [0, 0.3, -1],
      fire: false,
    });
  },
  sign(this: EconomyRules, room: Room, player: Pilot, request: Received) {
    requireGame(player.life === 'dead' && isSigned(request.signature), 'Signez au purgatoire.');
    const realm = realmOf(player);
    // Still watching their death from above: the purgatory has no soul for them yet.
    requireGame(realm === 'purgatory', 'Patientez : votre âme arrive au purgatoire.');
    // The player's soul in the queue: its body.
    const soul = this.purgatory(room, player, request.ground),
      arena = room.purgatory,
      forms = 3;
    requireGame(!room.staff.saint.down, 'Saint Pierre est mort : plus personne ne ressuscite.');
    requireGame(
      soul &&
        (deskOccupant(room.world, arena)?.id === soul.id ||
          (soul.vip && !room.staff.vipGuard.down && inVipDesk(soul))),
      'Placez votre corps dans la zone du guichet.',
    );
    requireGame(
      isInteger(request.form) && request.form === soul.paper + 1 && request.form <= forms,
      'Signez les documents dans l’ordre.',
    );
    soul.paper = request.form;
    arena.events.push({
      id: ++arena.eventSeq,
      at: this.now(),
      kind: 'stamp',
      origin: player.id,
      target: soul.id,
      x: 0,
      z: -1,
    });
    if (request.form === forms) {
      leaveQueue(room.world, player.id);
      player.health = 100;
      player.incarnation++;
      player.mode = 'foot';
      player.board_paper = 0;
      player.life = 'alive';
      player.state = initialState();
      const bed = bedAt(room.world, player.bedId),
        destination = bedSpawn(bed);
      const start = baseStart({ id: player.id, name: player.name, bay: player.bay });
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
      player.state.walkSpawn = spawn;
      const worldPosition = baseWorld(spawn);
      player.state.p = [worldPosition.x, worldPosition.y, worldPosition.z];
      player.state.v = [0, 0, 0];
      if (player.bedId !== null && player.bedId !== undefined && !destination)
        player.state.spawnMessage = 'Lit absent ou impraticable : retour à la zone de départ.';
      leaveDeck(room.world, player.id);
    }
  },
  reward(this: EconomyRules, room: Room, amount: number) {
    const credit = money(amount, room.balance.rewards);
    room.dollars = money(room.dollars + credit);
    const accumulated = money((room.rewardFraction || 0) + credit);
    room.rewardCount += Math.floor(accumulated);
    room.rewardFraction = money(accumulated % 1);
  },
  purchaseSnapshot(this: EconomyRules, room: Room) {
    return {
      equipment: stationList(room.world),
      deliveries: parcels(room.world),
      pendingInstallations: Object.fromEntries(
        Object.keys(SHOP).map((item) => [
          item,
          [...room.purchases.values()].filter((order) => order.item === item && !order.placed)
            .length,
        ]),
      ),
    };
  },
  placePurchase(this: EconomyRules, room: Room, player: Pilot, body: Received) {
    const order = typeof body.token === 'string' ? room.purchases.get(body.token) : undefined;
    requireGame(order && order.owner === player.id, 'Cet achat ne vous appartient pas.');
    if (order.placed) return;
    requireGame(
      body.epoch === room.base.epoch && body.incarnation === player.incarnation,
      'Corps ou partie périmés.',
    );
    requireGame(
      !inSky(this.playerPosition(room, player)?.[1] ?? 0),
      'On ne pose rien dans le ciel de Saint Pierre.',
    );
    // Use exactly the same placement rules as ordinary purchases, with a private
    // prepaid flag rather than crediting the wallet or temporarily removing an order.
    this.buy(room, player, { ...body, item: order.item, request: 'place:' + body.token }, order);
    order.placed = true;
  },
};
