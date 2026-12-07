// Methods of Game for this domain; `this` is the Game (attached to its prototype), known by what
// these methods read of it (`GroundRules`).
import { isInteger, isRequestToken, type Received } from '../../engine/net/received.ts';
import { roomPlayers } from '../../mechanics/player/server/room-players.entities.ts';
import type { Room } from '../../common/server/room.ts';
import type { Pilot } from '../../mechanics/player/pilot.components.ts';
import { FIXED_DCA } from '../../catalog/fixed-flak.ts';
import { heavyDcaMuzzle } from '../../elements/defenses/heavy-flak/heavy-flak.rules.ts';
import { HEAVY } from '../../mechanics/magazine/armament.rules.ts';
import { VEHICLES, buildsFrom } from '../../catalog/vehicles.ts';
import { baseWorld } from '../../mechanics/base/base.rules.ts';
import { clampProximity } from '../../mechanics/turret/mobile-flak.rules.ts';
import { groundCommand } from '../ground-defense-state.ts';
import {
  applyGroundChange,
  groundLedger,
  postOfStructure,
  registerFortification,
} from '../../mechanics/buildable/server/structures.entities.ts';
import {
  RAPID_CREDIT,
  RapidFire,
  retireStation,
  stationAt,
  stationOf,
} from '../../mechanics/station/server/stations.entities.ts';
import { Magazine } from '../../common/server/components.ts';
import type { Entity } from '../../engine/ecs/ecs.ts';
import { howitzerMuzzle } from '../../elements/defenses/antitank/howitzer.rules.ts';
import { inSky } from '../../mechanics/base/sky-passage.rules.ts';
import { isFortification } from '../../catalog/fortifications.ts';
import { money } from '../../common/balance.ts';
import {
  inFlight,
  launch,
  MAX_ORDNANCE,
} from '../../mechanics/heavy-gun/server/ordnance.entities.ts';
import { requireGame } from '../../engine/net/require-game.ts';
import {
  vehicleOf,
  type RoomVehicle,
} from '../../mechanics/vehicle/server/room-vehicles.entities.ts';
import type { WalkBody } from '../../mechanics/walking/walk-arena.components.ts';
import type { GroundTransaction } from '../ground-defense-state.ts';

/** What these methods read of the Game. */
interface GroundRules {
  now(): number;
  base(room: Room, player: Pilot, report: unknown): WalkBody | undefined;
  playerPosition(room: Room, player: Pilot): number[] | null;
  rememberGroundOrder(room: Room, key: string | null | undefined): void;
  equipment(room: Room, player: Pilot, path: 'turret', request: Received): void;
  airdrop(room: Room, vehicle: RoomVehicle, kind: unknown): void;
}

export const groundMethods = {
  groundDefenseCommand(this: GroundRules, room: Room, player: Pilot, request: Received) {
    // The pilot may place a defense while driving, but the server uses only
    // its accepted vehicle position (never coordinates supplied by the client).
    const vehicle = vehicleOf(room, player);
    const castor =
      player.life === 'alive' &&
      player.mode === 'flight' &&
      player.seat === 'pilot' &&
      !!vehicle &&
      buildsFrom(vehicle.type) === 'rear' &&
      vehicle.state.hp > 0;
    // Castor volant: its pilot and its three passengers drop constructions.
    const airborne =
      player.life === 'alive' &&
      !!vehicle &&
      buildsFrom(vehicle.type) === 'airdrop' &&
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
        vehicle.state.landed && Math.abs(vehicle.state.p[1] - VEHICLES.castor.gear) < 0.025,
        'Le Castor doit rouler sur le sol du bureau.',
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
  rapidDcaFire(this: GroundRules, room: Room, player: Pilot, gun: Entity, shots: unknown) {
    requireGame(
      Array.isArray(shots) &&
        shots.length > 0 &&
        shots.length <= 8 &&
        new Set(shots).size === shots.length &&
        shots.every(
          (shot) =>
            typeof shot === 'string' &&
            shot.startsWith(player.id + ':rapid:') &&
            shot.length <= 120,
        ),
      'Rapport de tirs invalide.',
      400,
    );
    const now = this.now();
    // Retain launch IDs beyond round flight and reliable retries. This ledger
    // cannot exhaust the permanent budget of the slower emplacements.
    for (const [key, launchedAt] of room.rapidDcaShots) {
      if (now - launchedAt < 60000) break;
      room.rapidDcaShots.delete(key);
    }
    const interval = (FIXED_DCA.dcaRapid.interval * 1000) / (room.balance.fireRate || 1);
    // Accumulate a short burst of credit so packet timing does not set the rate.
    let credit = Math.min(
      RAPID_CREDIT,
      RapidFire.credit.get(gun) + (now - RapidFire.lastShotAt.get(gun)) / interval,
    );
    const accepted = [];
    for (const shot of shots) {
      const key = player.id + ':' + player.incarnation + ':' + shot;
      if (room.rapidDcaShots.has(key)) accepted.push(shot);
      else if (credit >= 1 && Magazine.ammo.get(gun) >= 1 && room.rapidDcaShots.size < 128000) {
        credit--;
        Magazine.ammo.set(gun, Magazine.ammo.get(gun) - 1);
        room.rapidDcaShots.set(key, now);
        accepted.push(shot);
      }
    }
    RapidFire.credit.set(gun, credit);
    RapidFire.lastShotAt.set(gun, now);
    return { accepted, ammo: Magazine.ammo.get(gun), at: now };
  },
  // Issue #113: the anti-materiel howitzer fires a server-simulated shell, like
  // the tank cannon, from its real muzzle along the barrel direction.
  fixedShellFire(
    this: GroundRules,
    room: Room,
    player: Pilot,
    body: Received,
    weapon: 'antitank' | 'dcaHeavy',
  ) {
    const gun = stationOf(room.world, body.station);
    requireGame(
      player.life === 'alive' &&
        player.mode === 'turret' &&
        isInteger(body.station) &&
        player.state.turret === body.station &&
        gun !== undefined &&
        gun.kind === weapon &&
        (weapon !== 'antitank' || (gun.hp ?? 0) > 0) &&
        player.incarnation === body.incarnation,
      'Occupez ce canon lourd pour tirer.',
    );
    requireGame(
      typeof body.shot === 'string' && body.shot.length > 0 && body.shot.length <= 120,
      'Identifiant de tir invalide.',
      400,
    );
    const key = player.id + ':' + player.incarnation + ':' + body.shot;
    if (room.ordnanceShots.has(key)) return;
    const direction = body.direction;
    requireGame(
      Array.isArray(direction) &&
        direction.length === 3 &&
        direction.every(Number.isFinite) &&
        Math.hypot(...direction) > 0.5,
      'Visée invalide.',
      400,
    );
    const ammo = gun.ammo ?? 0;
    requireGame(ammo >= 1, 'Ce canon est à court d’obus.');
    const profile = HEAVY[weapon];
    requireGame(
      inFlight(room.world).length < MAX_ORDNANCE && room.ordnanceShots.size < 128000,
      'Trop de projectiles actifs.',
      429,
    );
    const length = Math.hypot(...direction),
      unitDirection = direction.map((component: number) => component / length);
    Magazine.ammo.set(stationAt(room.world, body.station)!, ammo - 1);
    room.ordnanceShots.add(key);
    launch(room.world, {
      shot: body.shot,
      weapon,
      vehicle: null,
      station: body.station,
      shooter: player.id,
      p:
        weapon === 'antitank'
          ? howitzerMuzzle(gun, unitDirection)
          : heavyDcaMuzzle(gun, unitDirection),
      ...(weapon === 'dcaHeavy' ? { proximity: clampProximity(body.proximity) } : {}),
      v: unitDirection.map((component: number) => component * profile.speed),
      age: 0,
      at: this.now(),
      updated: this.now(),
      wave: room.wave,
      radiusFactor: 1,
      bonus: room.balance.damage,
    });
  },
  rememberGroundOrder(this: GroundRules, room: Room, key: string | null | undefined) {
    if (!key) return;
    room.groundDefenseOrders.set(key, true);
    if (room.groundDefenseOrders.size > 2048)
      room.groundDefenseOrders.delete(room.groundDefenseOrders.keys().next().value!);
  },
};
