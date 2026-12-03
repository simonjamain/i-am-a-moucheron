// A room's ECS world on the server and the order of its step (Game.advance): one place to read
// it. Each system is `(world, deltaSeconds, { game, room, now })`; the domain methods and systems
// it calls live in src/<domain>/server/. See docs/ecs.md.
import { isFortification } from '../../defenses/ground-fortifications.ts';
import { money } from '../../common/balance.ts';
import { settleLoans } from '../../economy/bank.ts';
import { PRESENCE_MS, RESUME_MS } from './game.js';
import type { Game } from './game-type.ts';
import type { Room } from './room-state.ts';
import { VEHICLES, type VehicleType } from '../../vehicles/fleet.ts';
import { forgetVehicle } from '../../vehicles/server/ecs-host.ts';
import {
  Schedule,
  clear,
  createGameWorld,
  type GameWorld,
  type System,
} from '../../engine/ecs/ecs.ts';
import { fireTurrets, landGroundDrops, trackStructures } from '../../defenses/server/structures.ts';
import { walkGroundCreatures } from '../../creatures/server/ground-walk.ts';
import { expireOrdnance } from '../../combat/server/ordnance.ts';
import { hostParked, vehicleContacts } from '../../vehicles/server/vehicle-systems.ts';
import { landDeliveries } from '../../economy/server/deliveries.ts';

/** What a room's systems read: the game, the room's record and the server clock (ms). */
export interface RoomTick {
  game: Game;
  room: Room;
  now: number;
}
export type RoomSystem = System<RoomTick>;

/** Entities a room may hold at once (vehicles, structures). */
const ROOM_CAPACITY = 2048;
export const openRoomWorld = (): GameWorld => createGameWorld(ROOM_CAPACITY);
/** A room closes or restarts: its hosted vehicles and entities leave the process. */
export function closeRoomWorld(room: { world: GameWorld; ecsHost?: { dispose(): void } | null }) {
  room.ecsHost?.dispose();
  room.ecsHost = null;
  clear(room.world);
}

/** A destroyed hull or fortification takes its crew with it, even if their client left. */
const crewOfWrecks: RoomSystem = (_world, _seconds, { game, room, now }) => {
  // A destroyed hull can arrive through motion before the client's death
  // command. Resolve its crew here even if that client disconnects.
  for (const pilot of room.pilots.values()) {
    if (pilot.mode !== 'turret' || pilot.life !== 'alive') continue;
    const station = room.equipment[pilot.state.turret];
    if (isFortification(station?.kind) && station.hp <= 0)
      game.kill(room, pilot, pilot.incarnation);
  }
  for (const vehicle of room.vehicles.values())
    if (vehicle.state.hp <= 0) {
      if (!vehicle.statLost && !room.lab.enabled) {
        vehicle.statLost = true;
        game.stats.loss(room, vehicle.type);
      }
      for (const id of [...vehicle.seats.values()]) {
        const mate = room.pilots.get(id);
        if (mate) game.kill(room, mate, mate.incarnation);
        else
          for (const [seat, occupant] of vehicle.seats)
            if (occupant === id) vehicle.seats.delete(seat);
      }
    }
};

/** Players silent for too long leave the room; their unplaced orders are refunded. */
const absentPlayers: RoomSystem = (_world, _seconds, { game, room, now }) => {
  for (const [id, pilot] of room.pilots)
    if (pilot.seen <= now - (game.resumable ? RESUME_MS : PRESENCE_MS)) {
      game.release(room, pilot);
      for (const soul of room.souls.values())
        if (soul.kind === 'player' && soul.entity === id) soul.status = 'gone';
      room.pilots.delete(id);
      room.identityTokens.delete(id);
      for (const [token, order] of room.purchases)
        if (order.owner === id && !order.placed) {
          room.dollars += order.price;
          room.purchases.delete(token);
        }
    }
};

/** A transfer request whose people moved or that waited two minutes is cancelled. */
const staleRequests: RoomSystem = (_world, _seconds, { game, room, now }) => {
  for (const request of room.requests.values())
    if (['signing', 'offered'].includes(request.status)) {
      const a = room.pilots.get(request.requester),
        b = room.pilots.get(request.recipient);
      if (
        now - request.created > 120000 ||
        !a ||
        a.life !== 'alive' ||
        a.vehicle_id !== request.vehicle ||
        a.seat !== request.from_seat ||
        (request.recipient &&
          (!b ||
            b.life !== 'alive' ||
            b.vehicle_id !== request.vehicle ||
            b.seat !== request.to_seat))
      )
        request.status = 'cancelled';
    }
};

/** Wave start, then the end of a wave once every enemy is killed or escaped. */
const waves: RoomSystem = (_world, _seconds, { game, room, now }) => {
  if (
    room.phase === 'prep' &&
    room.mission_started &&
    room.next_wave_at &&
    now >= room.next_wave_at
  )
    game.startWave(room);
  const plan = game.plan(room);
  const escaped = plan.roster.filter(
    (e: any, i: any) =>
      !room.kills.has(i) &&
      (e.ground && room.groundEnabled
        ? room.groundAgents[e.id]?.arrived === true
        : (now - room.started) / 1000 >= e.spawn + e.duration),
  );
  if (room.phase === 'combat' && room.kills.size + escaped.length >= plan.roster.length) {
    const leaked = escaped.reduce((n: any, e: any) => n + e.power, 0);
    room.infestation = money(room.infestation + leaked);
    if (!room.lab.enabled)
      game.stats.flush(room, {
        wave: room.wave,
        n: room.pilots.size,
        power: plan.roster.reduce((n: any, e: any) => n + e.power, 0),
        killed: plan.roster.reduce(
          (n: any, e: any, i: any) => n + (room.kills.has(i) ? e.power : 0),
          0,
        ),
        leaked,
        lost: room.infestation >= 20,
      });
    // Debug mode: bin damage keeps counting, but the room cannot be lost.
    room.phase = room.infestation >= 20 && !room.lab.enabled ? 'lost' : 'prep';
    room.next_wave_at = now + room.balance.pause * 1000;
    if (room.phase === 'prep') {
      game.prepareWave(room);
    }
    room.dollars = Math.round(room.dollars * 100 - settleLoans(room.bank, room.wave)) / 100;
  }
};

/** Effects and damage events older than 15 s, souls gone. */
const pruneEvents: RoomSystem = (_world, _seconds, { game, room, now }) => {
  room.effects = room.effects.filter((effect: any) => effect.at > now - 15000);
  room.damageEvents = room.damageEvents
    .filter((damageEvent: any) => damageEvent.at > now - 15000)
    .slice(-256);
  for (const [id, soul] of room.souls) if (soul.status === 'gone') room.souls.delete(id);
};

/** An empty wreck emits its crash once and leaves after 15 s. */
const retireWrecks: RoomSystem = (_world, _seconds, { game, room, now }) => {
  for (const [id, vehicle] of room.vehicles) {
    if (vehicle.state.hp <= 0 && !vehicle.seats.size) {
      if (!vehicle.crashEmitted) {
        vehicle.crashEmitted = true;
        room.effects.push({
          id: ++room.effectSeq,
          kind: 'crash',
          vehicle: vehicle.id,
          type: vehicle.type,
          p: vehicle.state.p,
          q: vehicle.state.q,
          v: vehicle.state.v,
          at: now,
        });
      }
      vehicle.retiredAt ??= now;
      if (now - vehicle.retiredAt > 15000) {
        room.vehicles.delete(id);
        forgetVehicle(room.world, id);
      }
    }
  }
};

/** Completed administrative records need no permanent archive on the server. */
const closedRecords: RoomSystem = (_world, _seconds, { game, room, now }) => {
  // Completed administrative records need no permanent archive on the server.
  for (const [id, request] of room.requests)
    if (!['signing', 'offered'].includes(request.status)) room.requests.delete(id);
};

// Seat-seconds of the crews in combat; the clock only runs during a wave.
export const sampleStats: RoomSystem = (_world, _seconds, { game, room, now }) => {
  const dt = game.stats.step(room, now, room.phase === 'combat' && !room.lab.enabled);
  if (!dt) return;
  for (const pilot of room.pilots.values()) {
    const seat = game.statSeat(room, pilot);
    if (seat) game.stats.occupy(room, seat.item, seat.seat, dt);
  }
  for (const vehicle of room.vehicles.values())
    if (vehicle.seats.size && vehicle.state.hp > 0)
      game.stats.vehicleTime(
        room,
        vehicle.type,
        VEHICLES[vehicle.type as VehicleType].seats.length,
        dt,
      );
};

export const ROOM_SCHEDULE = new Schedule<RoomTick>()
  .add('input', sampleStats)
  .add('input', trackStructures)
  .add('simulate', walkGroundCreatures)
  .add('simulate', fireTurrets)
  .add('simulate', expireOrdnance)
  .add('physics', hostParked)
  .add('physics', vehicleContacts)
  .add('rules', crewOfWrecks)
  .add('rules', absentPlayers)
  .add('rules', staleRequests)
  .add('rules', waves)
  .add('rules', landDeliveries)
  .add('rules', landGroundDrops)
  .add('replicate', (_world, _seconds, { game, room }) => game.fleet(room))
  .add('replicate', (_world, _seconds, { game, room }) => game.base(room))
  .add('replicate', (_world, _seconds, { game, room }) => game.arena(room, 'purgatory'))
  // What was sent long enough ago is forgotten.
  .add('replicate', pruneEvents)
  .add('replicate', retireWrecks)
  .add('replicate', closedRecords);
