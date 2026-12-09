// Methods of Game for this domain; `this` is the Game (attached to its prototype), known by what
// these methods read of it (`GroundRules`).
import { isRequestToken, type Received } from '../../../engine/net/received.ts';
import { roomPlayers } from '../../player/server/room-players.entities.ts';
import type { Room } from '../../../common/server/room.ts';
import type { Pilot } from '../../player/pilot.components.ts';
import { VEHICLES } from '../../../catalog/vehicles.ts';
import { Builder } from '../../builder/builder.components.ts';
import { baseWorld } from '../../base/base.rules.ts';
import { groundCommand } from '../ground-defense.rules.ts';
import {
  applyGroundChange,
  groundLedger,
  postOfStructure,
  registerFortification,
} from './structures.entities.ts';
import { retireStation } from '../../station/server/stations.entities.ts';
import { inSky } from '../../base/sky-passage.rules.ts';
import { isFortification } from '../../../catalog/fortifications.ts';
import { money } from '../../../common/balance.ts';
import { requireGame } from '../../../engine/net/require-game.ts';
import { vehicleOf, type RoomVehicle } from '../../vehicle/server/room-vehicles.entities.ts';
import type { WalkBody } from '../../walking/walk-arena.components.ts';
import type { GroundTransaction } from '../ground-defense.rules.ts';

/** What these methods read of the Game. */
interface GroundRules {
  now(): number;
  base(room: Room, player: Pilot, report: unknown): WalkBody | undefined;
  playerPosition(room: Room, player: Pilot): number[] | null;
  rememberGroundOrder(room: Room, key: string | null | undefined): void;
  equipment(room: Room, player: Pilot, path: 'turret', request: Received): void;
  airdrop(room: Room, vehicle: RoomVehicle, kind: unknown): void;
}

export const buildableMethods = {
  groundDefenseCommand(this: GroundRules, room: Room, player: Pilot, request: Received) {
    // The pilot may place a defense while driving, but the server uses only
    // its accepted vehicle position (never coordinates supplied by the client).
    const vehicle = vehicleOf(room, player);
    const builder = vehicle && Builder.get(vehicle.entity);
    const castor =
      player.life === 'alive' &&
      player.mode === 'flight' &&
      player.seat === 'pilot' &&
      !!vehicle &&
      builder?.from === 'rear' &&
      vehicle.state.hp > 0;
    // Castor volant: its pilot and its three passengers drop constructions.
    const airborne =
      player.life === 'alive' &&
      !!vehicle &&
      builder?.from === 'airdrop' &&
      player.seat !== null &&
      vehicle.state.hp > 0;
    requireGame(
      (player.life === 'alive' && player.mode === 'foot') || castor || airborne,
      'Construction réservée aux joueurs à pied et aux équipages des Castor.',
    );
    requireGame(request?.epoch === room.base.epoch, 'La partie a changé ; recommencez la pose.');
    // Nothing is built on Saint Pierre's cloud, nor dropped from his sky (docs/purgatory-sky.md).
    requireGame(
      !inSky(
        airborne ? (vehicle.state.p?.[1] ?? 0) : (this.playerPosition(room, player)?.[1] ?? 0),
      ),
      'On ne construit rien dans le ciel de Saint Pierre.',
    );
    const token = request.request;
    if (token !== undefined)
      requireGame(isRequestToken(token), 'Identifiant de construction invalide.');
    const key = token && player.id + ':' + token;
    if (key && room.groundDefenseOrders.has(key)) return;
    let position;
    if (airborne) {
      requireGame(
        vehicle.state.p?.length === 3 &&
          vehicle.state.p.every(Number.isFinite) &&
          vehicle.state.q?.length === 4 &&
          vehicle.state.q.every(Number.isFinite),
        'Position du Castor volant inconnue.',
      );
      position = { x: vehicle.state.p[0], z: vehicle.state.p[2] };
      if (request.action === 'build') {
        this.airdrop(room, vehicle, request.kind);
        this.rememberGroundOrder(room, key);
        return;
      }
    } else if (castor) {
      requireGame(
        vehicle.state.landed && Math.abs(vehicle.state.p[1] - VEHICLES[vehicle.type].gear) < 0.025,
        VEHICLES[vehicle.type].name + ' doit rouler sur le sol du bureau.',
      );
      position = { x: vehicle.state.p[0], z: vehicle.state.p[2] };
      if (request.action === 'build' && Array.isArray(request.b) && request.b.length === 2)
        requireGame(
          request.b.every(Number.isFinite) &&
            Math.hypot(request.b[0] - position.x, request.b[1] - position.z) <= 0.27,
          'Le Castor doit rester près de la construction.',
        );
    } else {
      const body = this.base(room, player, request.ground);
      requireGame(
        body && body.grounded && !body.parachute && body.y < 0.025,
        'Rejoignez le sol du bureau pour construire.',
      );
      position = baseWorld(body);
    }
    let transaction: GroundTransaction | undefined;
    try {
      transaction = groundCommand(
        groundLedger(room.world, room.groundDefense),
        { ...request, id: request.target },
        [position.x, position.z],
        room.dollars,
        { castor: castor || airborne },
      );
    } catch (error) {
      requireGame(false, (error as Error).message, 400);
    }
    // A removed fortification first gives back its post: its crew steps out, its slot retires.
    const post =
      request.action === 'remove' ? postOfStructure(room.world, request.target) : undefined;
    if (post !== undefined) {
      for (const occupant of roomPlayers(room.world))
        if (
          occupant.life === 'alive' &&
          occupant.mode === 'turret' &&
          occupant.state.turret === post
        )
          this.equipment(room, occupant, 'turret', {});
      retireStation(room.world, post);
    }
    applyGroundChange(room.world, room.groundDefense, transaction.change);
    room.dollars = money(room.dollars - transaction.price);
    if (request.action === 'build' && isFortification(request.kind))
      registerFortification(room.world, transaction.ids[0]);
    this.rememberGroundOrder(room, key);
  },
  rememberGroundOrder(this: GroundRules, room: Room, key: string | null | undefined) {
    if (!key) return;
    room.groundDefenseOrders.set(key, true);
    if (room.groundDefenseOrders.size > 2048)
      room.groundDefenseOrders.delete(room.groundDefenseOrders.keys().next().value!);
  },
};
