// A room's ECS world on the server and the order of its step (Game.advance): one place to read
// it. Each system is `(world, deltaSeconds, { game, room, now })`; the domain methods and systems
// it calls live in src/<domain>/server/. See docs/ecs.md.
import { stationOf } from '../../mechanics/station/server/stations.entities.ts';
import { leaveQueue } from '../../mechanics/purgatory-queue/server/souls.entities.ts';
import { escapedEnemies } from '../../mechanics/ground-walk/server/ground-walk.entities.ts';
import { isFortification } from '../../catalog/fortifications.ts';
import { money } from '../../common/balance.ts';
import { settleLoans } from '../../mechanics/bank/bank.rules.ts';
import { PRESENCE_MS, RESUME_MS } from './game.ts';
import type { Game } from './game.ts';
import type { RoomTick } from '../../common/server/room.ts';
import { Schedule, type System } from '../../engine/ecs/ecs.ts';
import { isOpenRequest } from '../../mechanics/seating/server/seat-requests.components.ts';
import {
  fireTurrets,
  landGroundDrops,
} from '../../mechanics/buildable/server/structures.entities.ts';
import { walkGroundCreatures } from '../../mechanics/ground-walk/server/ground-walk.entities.ts';
import { expireOrdnance } from '../../mechanics/heavy-gun/server/ordnance.entities.ts';
import { hostParked, vehicleContacts } from '../../mechanics/vehicle/server/vehicle.system.ts';
import { landDeliveries } from '../../mechanics/delivery/server/deliveries.entities.ts';
import {
  removeVehicle,
  roomVehicles,
} from '../../mechanics/vehicle/server/room-vehicles.entities.ts';
import {
  crewOf,
  playerById,
  removePlayer,
  roomPlayers,
} from '../../mechanics/player/server/room-players.entities.ts';

/** What the room's own systems read: the whole game. */
type RoomSystem = System<RoomTick<Game>>;

/** A destroyed hull or fortification takes its crew with it, even if their client left. */
const crewOfWrecks: RoomSystem = (_world, _seconds, { game, room, now }) => {
  // A destroyed hull can arrive through motion before the client's death
  // command. Resolve its crew here even if that client disconnects.
  for (const pilot of roomPlayers(room.world)) {
    if (pilot.mode !== 'turret' || pilot.life !== 'alive') continue;
    const station = stationOf(room.world, pilot.state.turret);
    if (isFortification(station?.kind) && station.hp !== undefined && station.hp <= 0)
      game.kill(room, pilot, pilot.incarnation);
  }
  for (const vehicle of roomVehicles(room.world))
    if (vehicle.state.hp <= 0) {
      for (const mate of crewOf(room.world, vehicle.id)) game.kill(room, mate, mate.incarnation);
    }
};

/** Players silent for too long leave the room; their unplaced orders are refunded. */
const absentPlayers: RoomSystem = (_world, _seconds, { game, room, now }) => {
  for (const pilot of roomPlayers(room.world))
    if (pilot.seen <= now - (game.resumable ? RESUME_MS : PRESENCE_MS)) {
      const id = pilot.id;
      game.release(room, pilot);
      leaveQueue(room.world, id);
      removePlayer(room.world, id);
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
    if (isOpenRequest(request)) {
      const requester = playerById(room.world, request.requester),
        recipient =
          request.recipient === null ? undefined : playerById(room.world, request.recipient);
      if (
        now - request.created > 120000 ||
        !requester ||
        requester.life !== 'alive' ||
        requester.vehicle_id !== request.vehicle ||
        requester.seat !== request.from_seat ||
        (request.recipient &&
          (!recipient ||
            recipient.life !== 'alive' ||
            recipient.vehicle_id !== request.vehicle ||
            recipient.seat !== request.to_seat))
      )
        request.status = 'cancelled';
    }
};

/** Wave start, then the end of a wave once every enemy is killed or escaped. */
const waves: RoomSystem = (world, _seconds, { game, room, now }) => {
  if (
    room.phase === 'prep' &&
    room.mission_started &&
    room.next_wave_at &&
    now >= room.next_wave_at
  )
    game.startWave(room);
  const plan = game.plan(room);
  const escaped = escapedEnemies(world, room, plan.roster, now);
  if (room.phase === 'combat' && room.kills.size + escaped.length >= plan.roster.length) {
    const leaked = escaped.reduce((sum, enemy) => sum + enemy.power, 0);
    room.infestation = money(room.infestation + leaked);
    // Debug mode: bin damage keeps counting, but the room cannot be lost.
    room.phase = room.infestation >= 20 && !room.lab.enabled ? 'lost' : 'prep';
    room.next_wave_at = now + room.balance.pause * 1000;
    if (room.phase === 'prep') {
      game.prepareWave(room);
    }
    room.dollars = Math.round(room.dollars * 100 - settleLoans(room.bank, room.wave)) / 100;
  }
};

/** Effects and damage events older than 15 s. */
const pruneEvents: RoomSystem = (_world, _seconds, { game, room, now }) => {
  room.effects = room.effects.filter((effect) => effect.at > now - 15000);
  room.damageEvents = room.damageEvents
    .filter((damageEvent) => damageEvent.at > now - 15000)
    .slice(-256);
};

/** An empty wreck emits its crash once and leaves after 15 s. */
const retireWrecks: RoomSystem = (_world, _seconds, { game, room, now }) => {
  for (const vehicle of [...roomVehicles(room.world)]) {
    if (vehicle.state.hp <= 0 && !crewOf(room.world, vehicle.id).length) {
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
      if (now - vehicle.retiredAt! > 15000) {
        removeVehicle(room.world, vehicle.id);
      }
    }
  }
};

/** Completed administrative records need no permanent archive on the server. */
const closedRecords: RoomSystem = (_world, _seconds, { game, room, now }) => {
  // Completed administrative records need no permanent archive on the server.
  for (const [id, request] of room.requests) if (!isOpenRequest(request)) room.requests.delete(id);
};

export const ROOM_SCHEDULE = new Schedule<RoomTick<Game>>()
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
  .add('replicate', (_world, _seconds, { game, room }) => game.purgatory(room))
  // What was sent long enough ago is forgotten.
  .add('replicate', pruneEvents)
  .add('replicate', retireWrecks)
  .add('replicate', closedRecords);
