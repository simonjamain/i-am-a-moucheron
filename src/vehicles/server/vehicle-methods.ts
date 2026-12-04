import type { Received } from '../../engine/net/received.ts';
import { crewOf, occupantOf, playerById } from '../../player/server/room-players.ts';
// Methods of Game for this domain; `this` is the Game (attached to its prototype), known by what
// these methods read of it (`VehicleRules`).
import { servicedStations } from '../../economy/server/stations.ts';
import type { Room } from '../../common/server/room.ts';
import type { Pilot } from '../../player/pilot.ts';
import { ACTOR_UNIT } from '../../common/scale.ts';
import { AIRDROP_KINDS } from '../../economy/airdrop.ts';
import { FUEL_SECONDS } from '../../economy/logistics.ts';
import { MAP } from '../../common/scale.ts';
import { OFFICE_LAYOUT } from '../../office/layout.ts';
import { VEHICLES } from '../fleet.ts';
import { advancePaidService } from '../../economy/paid-service.ts';
import { airdropCommand } from '../../economy/airdrop.ts';
import { airdropSurface } from '../../economy/airdrop.ts';
import { baseWorld } from '../../office/base.ts';
import { burnFuel } from '../../economy/logistics.ts';
import { exitSpot } from '../../player/exit-spot.ts';
import { fullAmmo } from '../../economy/logistics.ts';
import { groundCommand } from '../../defenses/ground-defense-state.ts';
import {
  dropConstruction,
  groundLedger,
  servicedStructures,
} from '../../defenses/server/structures.ts';
import { headingOf } from '../../economy/airdrop.ts';
import { inSky } from '../../office/sky-passage.ts';
import { hostVehicle, isHosted, isHostedVehicle } from './ecs-host.ts';
import { money } from '../../common/balance.ts';
import { validMotion } from '../../engine/net/network.ts';
import { vehicleAccess } from '../fleet.ts';
import { isSeatOf } from '../fleet.ts';
import { vehicleEntry } from '../fleet.ts';
import { vehiclePad } from '../fleet.ts';
import { decorFor, groundFor } from '../../office/server/office-physics.ts';
import { initialStation } from '../../economy/equipment.ts';
import { requireGame } from '../../engine/net/require-game.ts';
import { isSigned } from '../../engine/net/received.ts';
import { randomUUID } from 'node:crypto';
import {
  addVehicle,
  roomVehicles,
  updateState,
  vehicleById,
  vehicleOf,
  type RoomVehicle,
} from './room-vehicles.ts';
import { isOpenRequest } from './seat-requests.ts';
import type { Collider } from '../../engine/physics/oriented-collider.ts';
import type { WalkBody } from '../../office/walk-arena.ts';
import type { GroundTransaction } from '../../defenses/ground-defense-state.ts';
import { isKeyOf } from '../../engine/net/received.ts';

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
    for (const type of ['fighter', 'bomber', 'tank'])
      if (
        ![...roomVehicles(room.world)].some(
          (v: RoomVehicle) =>
            v.type === type && v.origin === 'starter' && v.ready && v.state.hp > 0,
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
        vehicle.type,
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
      (v: RoomVehicle) => v.type === type && v.state.hp > 0,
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
              (v: RoomVehicle) =>
                v.type === type &&
                v.state.hp > 0 &&
                Math.hypot(v.state.p[0] - state.p[0], v.state.p[2] - state.p[2]) < reach,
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
        ammo: fullAmmo(type, room.balance),
        sequence: ++room.sequence,
      },
    });
    if (isHosted(type)) {
      hostVehicle(room.world, id);
      vehicle.settleUntil = vehicle.created + SETTLE_MS;
    }
    return vehicle;
  },
  // Castor volant drop: paid now, validated on a copy, built when it lands on
  // the first surface below the helicopter (refunded if the spot got taken).
  airdrop(this: VehicleRules, room: Room, vehicle: RoomVehicle, kind: unknown) {
    requireGame(
      typeof kind === 'string' && AIRDROP_KINDS.includes(kind),
      'Le Castor volant ne largue pas de mur LEGO.',
    );
    const [x, y, z] = vehicle.state.p;
    const fromY = y - VEHICLES.flyingcastor.gear;
    const command = airdropCommand(kind, { x, z, yaw: headingOf(vehicle.state.q) });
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
  vehicle(this: VehicleRules, r: Room, p: Pilot, path: VehiclePath, request: Received) {
    if (path === 'vehicle-exit') {
      const v = vehicleOf(r, p);
      requireGame(v, 'Vous n’êtes pas à bord.');
      if (p.seat === 'pilot' && request.state && validMotion(request.state))
        updateState(v.state, {
          ...request.state,
          hp: Math.min(v.state.hp, request.state.hp),
        });
      // Leaving is always possible. Touching the ground and (nearly) still: at the door;
      // otherwise where the vehicle is, carrying its speed.
      const grounded = !!v.state.landed && Math.hypot(...v.state.v) <= MAP.metres(3);
      // The server parks the vehicle the driver leaves (src/vehicles/server/ecs-host.ts): brakes on, engine off.
      if (p.seat === 'pilot' && isHosted(v.type)) {
        hostVehicle(r.world, v.id);
        v.state.gas = 0;
      }
      // At the door, or the nearest free spot when a prop or a desk's edge is there (exit-spot.ts).
      const e = grounded
        ? exitSpot(v, p.seat ?? 'pilot', decorFor(r.layout))
        : vehicleEntry(v, p.seat ?? 'pilot');
      const occupants = [p];
      for (const mate of occupants) {
        const pos = grounded ? e : { x: v.state.p[0], y: v.state.p[1], z: v.state.p[2] };
        // Stepping out on Saint Pierre's cloud: one joins the purgatory's queue, like a
        // soul (docs/purgatory-sky.md); signing at his desk leads back down.
        if (grounded && inSky(pos.y)) {
          this.release(r, mate);
          this.toPurgatory(r, mate, pos);
          continue;
        }
        mate.state.walkSpawn = {
          x: (pos.x - OFFICE_LAYOUT.base.originX) / ACTOR_UNIT,
          z: (OFFICE_LAYOUT.base.originZ - pos.z) / ACTOR_UNIT,
          y: pos.y,
          parachute: false,
          airborne: !grounded,
          vx: v.state.v[0],
          vy: v.state.v[1],
          vz: v.state.v[2],
        };
        this.release(r, mate);
        mate.mode = 'foot';
        Object.assign(mate.state, { vehicle: null, seat: null, fire: false });
      }
      return;
    }
    const v =
        typeof request.vehicle === 'string' ? vehicleById(r.world, request.vehicle) : undefined,
      seat = request.seat || 'pilot';
    requireGame(
      p.life === 'alive' && p.mode === 'foot' && v,
      'Approchez d’un appareil disponible.',
    );
    const body = this.base(r, p, request.ground);
    requireGame(body && vehicleAccess(baseWorld(body), v), 'Approchez-vous de cet appareil.');
    requireGame(isSeatOf(v.type, seat), 'Poste invalide.');
    requireGame(!occupantOf(r.world, v.id, seat), 'Ce poste est occupé.');
    if (path === 'vehicle-select') {
      if (p.state.boarding?.vehicle === v.id && p.state.boarding.seat === seat) return;
      p.state.equipmentBoarding = null;
      p.state.boarding = { vehicle: v.id, seat, token: randomUUID() };
      p.board_paper = 0;
      return;
    }
    requireGame(isSigned(request.signature), 'Tracez votre signature dans le cadre.');
    requireGame(
      p.state.boarding?.vehicle === v.id && p.state.boarding.seat === seat,
      'Choisissez cet appareil avant de signer.',
    );
    requireGame(
      request.form === p.board_paper + 1 && request.form <= 2,
      'Signez les documents dans l’ordre.',
    );
    if (request.form === 2) this.assign(r, p, v, seat, p.state.boarding.token);
    else p.board_paper = 1;
  },
  seat(this: VehicleRules, room: Room, player: Pilot, path: SeatPath, body: Received) {
    if (path === 'seat-request') {
      const v = vehicleOf(room, player);
      requireGame(
        player.life === 'alive' &&
          v &&
          player.seat !== null &&
          body.seat !== player.seat &&
          isSeatOf(v.type, body.seat),
        'Choisissez un autre poste de votre appareil.',
      );
      requireGame(
        ![...room.requests.values()].some(
          (request) => request.requester === player.id && isOpenRequest(request),
        ),
        'Terminez ou annulez votre demande actuelle.',
      );
      const q = {
        id: randomUUID(),
        room: room.code,
        vehicle: v.id,
        requester: player.id,
        recipient: occupantOf(room.world, v.id, body.seat)?.id ?? null,
        from_seat: player.seat,
        to_seat: body.seat,
        created: this.now(),
        status: 'signing' as const,
      };
      room.requests.set(q.id, q);
      return;
    }
    const q = typeof body.request === 'string' ? room.requests.get(body.request) : undefined;
    requireGame(
      q && isOpenRequest(q) && [q.requester, q.recipient].includes(player.id),
      'Demande expirée.',
    );
    if (path === 'seat-reject') {
      q.status = 'cancelled';
      return;
    }
    requireGame(isSigned(body.signature), 'Signez le contrat de transfert.');
    requireGame(
      player.id === (q.status === 'signing' ? q.requester : q.recipient),
      'La signature de l’autre joueur est nécessaire.',
    );
    if (q.status === 'signing' && q.recipient) {
      q.status = 'offered';
      return;
    }
    const v = vehicleById(room.world, q.vehicle),
      a = playerById(room.world, q.requester),
      other = q.recipient === null ? undefined : playerById(room.world, q.recipient);
    requireGame(
      v &&
        a &&
        occupantOf(room.world, v.id, q.from_seat) === a &&
        occupantOf(room.world, v.id, q.to_seat)?.id === (q.recipient ?? undefined),
      'Postes modifiés : transfert annulé.',
    );
    this.assign(room, a, v, q.to_seat, q.id + ':' + a.id);
    if (other) this.assign(room, other, v, q.from_seat, q.id + ':' + other.id);
    q.status = 'completed';
  },
};
