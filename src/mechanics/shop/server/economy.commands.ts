// Methods of Game for this domain; `this` is the Game (attached to its prototype), known by what
// these methods read of it (`EconomyRules`).
import {
  isInteger,
  isKeyOf,
  isPlacement,
  isRequestToken,
  type Received,
  isSigned,
} from '../../../engine/net/received.ts';
import {
  bedAt,
  installStation,
  stationCount,
  stationList,
  stationOf,
} from '../../station/server/stations.entities.ts';
import { ACTOR_UNIT } from '../../../common/scale.ts';
import { OFFICE_LAYOUT } from '../../../world/office/office-layout.rules.ts';
import { purchaseCount, shopPrice } from '../shop.rules.ts';
import { SHOP } from '../../../catalog/shop.ts';
import { baseStart, leaveDeck, baseWorld } from '../../base/base.rules.ts';
import { bedSpawn } from '../../bed/bed.rules.ts';
import { deliveryStart } from '../../delivery/delivery.components.ts';
import { deskOccupant, inVipDesk } from '../../purgatory-queue/purgatory-queue.rules.ts';
import { isFixedDca } from '../../../catalog/fixed-flak.ts';
import { isFortification } from '../../../catalog/fortifications.ts';
import { money } from '../../../common/balance.ts';
import { stationAccess, stationExit } from '../../base/sortie.rules.ts';
import { type Room } from '../../../common/server/room.ts';
import { freshPost, initialState, type Pilot, realmOf } from '../../player/pilot.components.ts';
import { leaveQueue } from '../../purgatory-queue/server/souls.entities.ts';
import { dropParcel, parcels } from '../../delivery/server/deliveries.entities.ts';
import { groundFor } from '../../../world/office/server/office.physics.ts';
import { requireGame } from '../../../engine/net/require-game.ts';
import { randomUUID } from 'node:crypto';
import {
  roomVehicles,
  vehicleOf,
  type RoomVehicle,
} from '../../vehicle/server/room-vehicles.entities.ts';
import type { Collider } from '../../../engine/physics/oriented-collider.ts';
import type { WalkBody } from '../../walking/walk-arena.components.ts';
import type { PurchaseSnapshot } from '../shop.rules.ts';
import { inSky } from '../../base/sky-passage.rules.ts';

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
    requireGame(isKeyOf(SHOP, body.item) && isSigned(body.signature), 'Signez le bon de commande.');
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
  equipment(this: EconomyRules, room: Room, player: Pilot, path: EquipmentPath, request: Received) {
    requireGame(player.life === 'alive', 'Revenez à la vie avant de servir une défense.');
    if (player.mode === 'turret') {
      const station = stationOf(room.world, player.post.turret);
      requireGame(station, 'Poste invalide.');
      const exit = stationExit(station);
      player.post.walkSpawn = {
        x: (exit.x - OFFICE_LAYOUT.base.originX) / ACTOR_UNIT,
        z: (OFFICE_LAYOUT.base.originZ - exit.z) / ACTOR_UNIT,
        y: exit.y,
        parachute: false,
      };
      this.release(room, player);
      player.mode = 'foot';
      player.post.turret = null;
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
      if (player.post.equipmentBoarding?.station === request.station) return;
      player.post.boarding = null;
      player.post.equipmentBoarding = { station: request.station, paper: 0, token: randomUUID() };
      return;
    }
    const current = player.post.equipmentBoarding;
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
        (other) => other.mode === 'turret' && other.post.turret === request.station,
      ),
      'Cette défense est déjà occupée.',
    );
    player.mode = 'turret';
    player.post = { ...player.post, equipmentBoarding: null, turret: request.station };
    Object.assign(player.state, { turretDirection: [0, 0.3, -1], fire: false });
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
      player.post = freshPost();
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
      player.post.walkSpawn = spawn;
      const worldPosition = baseWorld(spawn);
      player.post.spawn = {
        p: [worldPosition.x, worldPosition.y, worldPosition.z],
        v: [0, 0, 0],
      };
      if (player.bedId !== null && player.bedId !== undefined && !destination)
        player.post.spawnMessage = 'Lit absent ou impraticable : retour à la zone de départ.';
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
    requireGame(player.life === 'alive', 'Achat invalide.');
    const position = body.position;
    requireGame(player.mode === 'foot' && isPlacement(position), 'Posez cet équipement à pied.');
    // The player puts it where they want: where it stands is the client's business (trust).
    requireGame(
      stationCount(room.world) +
        [...room.purchases.values()].filter((other) => !other.placed && other !== order).length <
        24,
      'Limite de 24 équipements atteinte.',
    );
    const placement = {
      x: position.x,
      y: position.y,
      z: position.z,
      ...(position.angle === undefined ? {} : { angle: position.angle }),
    };
    if (SHOP[order.item].kind === 'vehicle')
      this.createVehicle(room, order.item, 'purchase', placement);
    else installStation(room.world, order.item, placement);
    order.placed = true;
  },
};
