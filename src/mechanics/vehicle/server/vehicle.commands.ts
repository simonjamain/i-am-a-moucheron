// Methods of Game for this domain; `this` is the Game (attached to its prototype), known by what
// these methods read of it (`VehicleRules`).
import type { Received } from '../../../engine/net/received.ts';
import { crewOf, occupantOf, playerById } from '../../player/server/room-players.entities.ts';
import { servicedStations } from '../../station/server/stations.entities.ts';
import type { Room } from '../../../common/server/room.ts';
import type { Pilot } from '../../player/pilot.components.ts';
import { ACTOR_UNIT, MAP } from '../../../common/scale.ts';
import { groundBuild } from '../../../catalog/ground-builds.ts';
import { STARTER_TYPES, VEHICLE_PROFILES, isRotorcraft } from '../../../catalog/vehicles.ts';
import { notDropped } from '../../buildable/buildable.rules.ts';
import { airdropCommand, airdropSurface, headingOf } from '../../delivery/airdrop.rules.ts';
import { FUEL_SECONDS, burnFuel, fullAmmo } from '../../magazine/logistics.rules.ts';
import { OFFICE_LAYOUT } from '../../../world/office/office-layout.rules.ts';
import { VEHICLES, vehiclePad } from '../../../catalog/vehicles.ts';
import { vehicleAccess, vehicleEntry } from '../../seating/vehicle-doors.rules.ts';
import { hasSeat } from '../../seating/seat-posts.rules.ts';
import { Seating } from '../../seating/seating.components.ts';
import { advancePaidService } from '../../supply-point/paid-service.rules.ts';
import { baseWorld } from '../../base/base.rules.ts';
import { exitSpot } from '../../seating/exit-spot.rules.ts';
import { groundCommand } from '../../buildable/ground-defense.rules.ts';
import {
  dropConstruction,
  groundLedger,
  servicedStructures,
} from '../../buildable/server/structures.entities.ts';
import { inSky } from '../../base/sky-passage.rules.ts';
import { hostVehicle, isHostedVehicle } from './parked-vehicles.system.ts';
import { money } from '../../../common/balance.ts';
import { validMotion } from '../../../engine/net/network.ts';
import { decorFor, groundFor } from '../../../world/office/server/office.physics.ts';
import { initialStation } from '../../shop/shop.rules.ts';
import { requireGame } from '../../../engine/net/require-game.ts';
import { isSigned, isKeyOf } from '../../../engine/net/received.ts';
import { randomUUID } from 'node:crypto';
import {
  addVehicle,
  roomVehicles,
  updateState,
  vehicleById,
  vehicleOf,
  type RoomVehicle,
} from './room-vehicles.entities.ts';
import { isOpenRequest } from '../../seating/server/seat-requests.components.ts';
import type { Collider } from '../../../engine/physics/oriented-collider.ts';
import type { WalkBody } from '../../walking/walk-arena.components.ts';
import type { GroundTransaction } from '../../buildable/ground-defense.rules.ts';

/** Where a bought vehicle stands, as its buyer put it. */
type Placement = { x: number; y: number; z: number; angle?: number };
/** The commands that choose, sign for or leave a vehicle's seat. */
export type VehiclePath = 'vehicle-select' | 'vehicle-sign' | 'vehicle-exit';
/** The commands of a seat swap aboard. */
export type SeatPath = 'seat-request' | 'seat-sign' | 'seat-reject';
/** What these methods read of the Game. */
interface VehicleRules {
  now(): number;
  /** The layout's solids the vehicles stand on. */
  readonly solids: readonly Collider[];
  base(room: Room, player: Pilot, report: unknown): WalkBody | undefined;
  assign(room: Room, player: Pilot, vehicle: RoomVehicle, seat: string, token?: string): void;
  release(room: Room, player: Pilot): void;
  toPurgatory(room: Room, player: Pilot, world: { x: number; z: number }): void;
  createVehicle(room: Room, type: string, origin?: string, placement?: Placement): RoomVehicle;
}

// Parked-vehicle settling: grace after creation, and the minimum gap between two replacement
// starters of a type.
const SETTLE_MS = 5000;
const STARTER_GAP_MS = 10000;

export const vehicleMethods = {
  fleet(this: VehicleRules, room: Room) {
    // The parked ones are judged by hostParked (with its tolerance); the others, here.
    for (const vehicle of roomVehicles(room.world))
      if (!vehicle.state.landed && !isHostedVehicle(room.world, vehicle.id)) vehicle.ready = 0;
    // A replacement starter at most every STARTER_GAP_MS per type: whatever happens to the
    // vehicles, the pad never refills in a loop.
    room.starterAt ??= {};
    const used: Record<string, boolean> = {};
    for (const vehicle of roomVehicles(room.world))
      if (vehicle.origin === 'starter' && crewOf(room.world, vehicle.id).length)
        vehicle.flown = true;
    for (const vehicle of roomVehicles(room.world))
      if (vehicle.origin === 'starter') used[vehicle.type] = vehicle.flown;
    for (const type of STARTER_TYPES)
      if (
        ![...roomVehicles(room.world)].some(
          (vehicle: RoomVehicle) =>
            vehicle.type === type &&
            vehicle.origin === 'starter' &&
            vehicle.ready &&
            vehicle.state.hp > 0,
        ) &&
        // None left, or a pilot has used the previous one: replace at once. Otherwise (it died
        // or left the pad unflown) wait, so that nothing can refill the pad in a loop.
        (used[type as keyof typeof used] !== false ||
          this.now() - (room.starterAt[type] ?? -Infinity) >= STARTER_GAP_MS)
      ) {
        room.starterAt[type] = this.now();
        this.createVehicle(room, type, 'starter');
      }
    for (const vehicle of roomVehicles(room.world)) {
      const now = Math.max(this.now(), vehicle.updated);
      // Fuel burns here; refuelling and rearming are the paid service below.
      const supplies = vehicle.supplies;
      supplies.fuel = burnFuel(
        supplies.fuel,
        vehicle.state,
        isRotorcraft(vehicle.type),
        (now - vehicle.updated) / 1000,
        room.balance,
      );
      supplies.servicing = false;
      supplies.revision++;
      vehicle.updated = now;
    }
    const now = this.now();
    const elapsed = Math.max(0, now - (room.lastPaidServiceAt ?? room.created));
    if (elapsed >= 1000) {
      const result = advancePaidService(
        [...roomVehicles(room.world)],
        [...servicedStations(room.world), initialStation()],
        room.dollars,
        room.balance,
        Math.min(5, Math.floor(elapsed / 1000)),
        servicedStructures(room.world, room.groundDefense),
      );
      room.dollars = result.dollars;
      room.lastPaidServiceAt = now;
    }
  },
  createVehicle(
    this: VehicleRules,
    room: Room,
    type: string,
    origin = 'purchase',
    placement: Placement | null = null,
  ) {
    requireGame(isKeyOf(VEHICLES, type), 'Appareil inconnu.');
    const id = randomUUID(),
      state = vehiclePad(type);
    const near = [...roomVehicles(room.world)].filter(
      (candidate: RoomVehicle) => candidate.type === type && candidate.state.hp > 0,
    ).length;
    if (placement) {
      state.p = [placement.x, placement.y + VEHICLES[type].gear, placement.z];
      if (placement.angle !== undefined && Number.isFinite(placement.angle))
        state.q = [0, Math.sin(placement.angle / 2), 0, Math.cos(placement.angle / 2)];
    } else {
      // A starter only counts the vehicles still standing on its pad: a replacement must not
      // be born inside the one it replaces (the physics would blow both up).
      const reach = MAP.metres(VEHICLES[type].span + VEHICLES[type].length);
      const crowd =
        origin === 'starter'
          ? [...roomVehicles(room.world)].filter(
              (candidate: RoomVehicle) =>
                candidate.type === type &&
                candidate.state.hp > 0 &&
                Math.hypot(candidate.state.p[0] - state.p[0], candidate.state.p[2] - state.p[2]) <
                  reach,
            ).length
          : near;
      if (crowd) {
        state.p[0] += (crowd % 4) * MAP.metres(VEHICLES[type].span + 5);
        state.p[2] += Math.ceil(crowd / 4) * MAP.metres(VEHICLES[type].length + 5);
      }
    }
    // Born in the room's physics world like any parked vehicle: it settles on the pad, then
    // sleeps. `settleUntil`: while it settles it cannot count as having left the pad.
    const vehicle = addVehicle(room.world, {
      id,
      origin,
      room: room.code,
      type,
      state,
      created: this.now(),
      supplies: {
        fuel: FUEL_SECONDS * room.balance.fuel,
        ammo: fullAmmo(VEHICLE_PROFILES[type].magazines, room.balance),
        sequence: ++room.sequence,
      },
    });
    hostVehicle(room.world, id);
    vehicle.settleUntil = vehicle.created + SETTLE_MS;
    return vehicle;
  },
  // Castor volant drop: paid now, validated on a copy, built when it lands on
  // the first surface below the helicopter (refunded if the spot got taken).
  airdrop(this: VehicleRules, room: Room, vehicle: RoomVehicle, kind: unknown) {
    const build = groundBuild(kind);
    requireGame(typeof kind === 'string' && build, 'Construction inconnue.');
    requireGame(build.airdrop, notDropped(build));
    const [x, y, z] = vehicle.state.p;
    const fromY = y - VEHICLES[vehicle.type].gear;
    const command = airdropCommand(
      kind,
      { x, z, yaw: headingOf(vehicle.state.q) },
      build.airdrop.stripMetres,
    );
    const landingY = airdropSurface(groundFor(room.layout, this.solids), x, z, Math.max(0, fromY));
    let transaction: GroundTransaction | undefined;
    try {
      transaction = groundCommand(
        groundLedger(room.world, room.groundDefense),
        command,
        [x, z],
        room.dollars,
        {
          castor: true,
          y: landingY,
        },
      );
    } catch (error) {
      requireGame(false, (error as Error).message, 400);
    }
    const price = transaction.price;
    room.dollars = money(room.dollars - price);
    const now = this.now();
    dropConstruction(room.world, room.groundDefense, {
      kind,
      command,
      price,
      x,
      z,
      angle: command.angle ?? 0,
      fromY: Math.max(landingY, fromY),
      landingY,
      startedAt: now,
      at: now,
    });
  },
  vehicle(this: VehicleRules, room: Room, player: Pilot, path: VehiclePath, request: Received) {
    if (path === 'vehicle-exit') {
      const vehicle = vehicleOf(room, player);
      requireGame(vehicle, 'Vous n’êtes pas à bord.');
      if (player.seat === 'pilot' && request.state && validMotion(request.state))
        updateState(vehicle.state, {
          ...request.state,
          hp: Math.min(vehicle.state.hp, request.state.hp),
        });
      // Leaving is always possible. Touching the ground and (nearly) still: at the door;
      // otherwise where the vehicle is, carrying its speed.
      const grounded = !!vehicle.state.landed && Math.hypot(...vehicle.state.v) <= MAP.metres(3);
      // The server parks the vehicle the driver leaves (src/mechanics/vehicle/server/parked-vehicles.system.ts): brakes on, engine off.
      if (player.seat === 'pilot') {
        hostVehicle(room.world, vehicle.id);
        vehicle.state.gas = 0;
      }
      // At the door, or the nearest free spot when a prop or a desk's edge is there (exit-spot.rules.ts).
      const spot = grounded
        ? exitSpot(vehicle, player.seat ?? 'pilot', decorFor(room.layout))
        : vehicleEntry(vehicle, player.seat ?? 'pilot');
      const occupants = [player];
      for (const mate of occupants) {
        const position = grounded
          ? spot
          : { x: vehicle.state.p[0], y: vehicle.state.p[1], z: vehicle.state.p[2] };
        // Stepping out on Saint Pierre's cloud: one joins the purgatory's queue, like a
        // soul (docs/purgatory-sky.md); signing at his desk leads back down.
        if (grounded && inSky(position.y)) {
          this.release(room, mate);
          this.toPurgatory(room, mate, position);
          continue;
        }
        mate.state.walkSpawn = {
          x: (position.x - OFFICE_LAYOUT.base.originX) / ACTOR_UNIT,
          z: (OFFICE_LAYOUT.base.originZ - position.z) / ACTOR_UNIT,
          y: position.y,
          parachute: false,
          airborne: !grounded,
          vx: vehicle.state.v[0],
          vy: vehicle.state.v[1],
          vz: vehicle.state.v[2],
        };
        this.release(room, mate);
        mate.mode = 'foot';
        Object.assign(mate.state, { vehicle: null, seat: null, fire: false });
      }
      return;
    }
    const requested =
        typeof request.vehicle === 'string' ? vehicleById(room.world, request.vehicle) : undefined,
      seat = request.seat || 'pilot';
    requireGame(
      player.life === 'alive' && player.mode === 'foot' && requested,
      'Approchez d’un appareil disponible.',
    );
    const body = this.base(room, player, request.ground);
    requireGame(
      body && vehicleAccess(baseWorld(body), requested),
      'Approchez-vous de cet appareil.',
    );
    requireGame(hasSeat(Seating.get(requested.entity)!, seat), 'Poste invalide.');
    requireGame(!occupantOf(room.world, requested.id, seat), 'Ce poste est occupé.');
    if (path === 'vehicle-select') {
      if (player.state.boarding?.vehicle === requested.id && player.state.boarding.seat === seat)
        return;
      player.state.equipmentBoarding = null;
      player.state.boarding = { vehicle: requested.id, seat, token: randomUUID() };
      player.board_paper = 0;
      return;
    }
    requireGame(isSigned(request.signature), 'Tracez votre signature dans le cadre.');
    requireGame(
      player.state.boarding?.vehicle === requested.id && player.state.boarding.seat === seat,
      'Choisissez cet appareil avant de signer.',
    );
    requireGame(
      request.form === player.board_paper + 1 && request.form <= 2,
      'Signez les documents dans l’ordre.',
    );
    if (request.form === 2) this.assign(room, player, requested, seat, player.state.boarding.token);
    else player.board_paper = 1;
  },
  seat(this: VehicleRules, room: Room, player: Pilot, path: SeatPath, body: Received) {
    if (path === 'seat-request') {
      const vehicle = vehicleOf(room, player);
      requireGame(
        player.life === 'alive' &&
          vehicle &&
          player.seat !== null &&
          body.seat !== player.seat &&
          hasSeat(Seating.get(vehicle.entity)!, body.seat),
        'Choisissez un autre poste de votre appareil.',
      );
      requireGame(
        ![...room.requests.values()].some(
          (request) => request.requester === player.id && isOpenRequest(request),
        ),
        'Terminez ou annulez votre demande actuelle.',
      );
      const seatRequest = {
        id: randomUUID(),
        room: room.code,
        vehicle: vehicle.id,
        requester: player.id,
        recipient: occupantOf(room.world, vehicle.id, body.seat)?.id ?? null,
        from_seat: player.seat,
        to_seat: body.seat,
        created: this.now(),
        status: 'signing' as const,
      };
      room.requests.set(seatRequest.id, seatRequest);
      return;
    }
    const pending = typeof body.request === 'string' ? room.requests.get(body.request) : undefined;
    requireGame(
      pending &&
        isOpenRequest(pending) &&
        [pending.requester, pending.recipient].includes(player.id),
      'Demande expirée.',
    );
    if (path === 'seat-reject') {
      pending.status = 'cancelled';
      return;
    }
    requireGame(isSigned(body.signature), 'Signez le contrat de transfert.');
    requireGame(
      player.id === (pending.status === 'signing' ? pending.requester : pending.recipient),
      'La signature de l’autre joueur est nécessaire.',
    );
    if (pending.status === 'signing' && pending.recipient) {
      pending.status = 'offered';
      return;
    }
    const transferred = vehicleById(room.world, pending.vehicle),
      requester = playerById(room.world, pending.requester),
      other = pending.recipient === null ? undefined : playerById(room.world, pending.recipient);
    requireGame(
      transferred &&
        requester &&
        occupantOf(room.world, transferred.id, pending.from_seat) === requester &&
        occupantOf(room.world, transferred.id, pending.to_seat)?.id ===
          (pending.recipient ?? undefined),
      'Postes modifiés : transfert annulé.',
    );
    this.assign(room, requester, transferred, pending.to_seat, pending.id + ':' + requester.id);
    if (other)
      this.assign(room, other, transferred, pending.from_seat, pending.id + ':' + other.id);
    pending.status = 'completed';
  },
};
