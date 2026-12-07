// Methods of Game for this domain; `this` is the Game (attached to its prototype), known by what
// these methods read of it (`PlayerRules`).
import { TRAILER_LIMITS } from '../../vehicle/trailer.rules.ts';
import type { Received } from '../../../engine/net/received.ts';
import type { Room } from '../../../common/server/room.ts';
import type { Pilot } from '../pilot.components.ts';
import type { WalkBody } from '../../walking/walk-arena.components.ts';
import type { RoomVehicle } from '../../vehicle/server/room-vehicles.entities.ts';
import { stateView, vehicleOf, replaceState } from '../../vehicle/server/room-vehicles.entities.ts';
import { realmOf, initialState } from '../pilot.components.ts';
import { leaveDeck, deckWalker, baseWorld } from '../../base/base.rules.ts';
import { leaveQueue } from '../../purgatory-queue/server/souls.entities.ts';
import { requireGame } from '../../../engine/net/require-game.ts';
import { validMotion } from '../../../engine/net/network.ts';
import type { MotionState } from '../../../engine/net/network.ts';
import { vehicleMaxHP } from '../../../catalog/vehicles.ts';
import { isFiniteNumber, isInteger, isVector } from '../../../engine/net/received.ts';
import { stationOf } from '../../station/server/stations.entities.ts';
import { MAP } from '../../../common/scale.ts';

/** What these methods read of the Game. */
interface PlayerRules {
  base(room: Room, player: Pilot, report: Received | null): WalkBody | undefined;
  purgatory(room: Room, player: Pilot, report: unknown): WalkBody | undefined;
  release(room: Room, player: Pilot): void;
  playerPosition(room: Room, player: Pilot): number[] | null;
  groundReport(room: Room, player: Pilot, report: unknown): void;
}

export const playerMethods = {
  release(this: PlayerRules, room: Room, player: Pilot) {
    player.occupation++;
    player.vehicle_id = null;
    player.seat = null;
  },
  assign(
    this: PlayerRules,
    room: Room,
    player: Pilot,
    vehicle: RoomVehicle,
    seat: string,
    token?: string,
  ) {
    this.release(room, player);
    player.occupation++;
    player.vehicle_id = vehicle.id;
    player.seat = seat;
    player.mode = seat === 'pilot' ? 'flight' : 'crew';
    player.board_paper = 2;
    player.state = {
      ...player.state,
      ...stateView(vehicle.state),
      vehicle: vehicle.id,
      seat,
      fire: false,
      boarding: null,
      permits: [...new Set([...(player.state.permits || []), vehicle.id])],
    };
  },
  kill(this: PlayerRules, room: Room, player: Pilot, incarnation: unknown) {
    if (player.state.awaitingPurgatory) return;
    if (incarnation !== undefined && incarnation !== null && incarnation !== player.incarnation)
      return;
    if (incarnation == null && player.life === 'dead') return;
    // A death in the purgatory sends the soul back to the end of the queue
    // (papers to sign again), after the same observation as an office death.
    const before = realmOf(player);
    const deathPosition = this.playerPosition(room, player) || player.state.p;
    this.release(room, player);
    leaveDeck(room.world, player.id);
    leaveQueue(room.world, player.id);
    player.life = 'dead';
    player.health = 100;
    player.incarnation++;
    player.mode = 'foot';
    player.board_paper = 0;
    player.state = {
      ...initialState(),
      realm: 'purgatory',
      awaitingPurgatory: true,
      observationRealm: before,
      deathPosition,
    };
  },
  sync(this: PlayerRules, room: Room, player: Pilot, body: Received) {
    if (player.state.awaitingPurgatory) return;
    if (
      (body.incarnation !== undefined && body.incarnation !== player.incarnation) ||
      (body.occupation !== undefined && body.occupation !== player.occupation)
    )
      return;
    requireGame(validMotion(body.state), 'État invalide.', 400);
    const reported = body.state as MotionState & Received,
      old = player.state,
      flying = player.life === 'alive' && player.mode === 'flight' && body.mode === 'flight';
    const safe = {
      ...old,
      p: flying ? reported.p : old.p,
      q: flying ? reported.q : old.q,
      v: flying ? reported.v : old.v,
      hp: Math.max(0, Math.min(vehicleMaxHP(vehicleOf(room, player)?.type ?? ''), reported.hp)),
      type: vehicleOf(room, player)?.type,
      rotorPower: isFiniteNumber(reported.rotorPower)
        ? Math.max(0, Math.min(1, reported.rotorPower))
        : 1,
      collective: isFiniteNumber(reported.collective)
        ? Math.max(-1, Math.min(1, reported.collective))
        : 0,
      wing: reported.wing,
      engine: reported.engine,
      fire: (flying || ['crew', 'turret'].includes(player.mode)) && reported.fire,
      // Rounds fired so far and the ricochets off moving surfaces reported lately: the other
      // players replay them (src/mechanics/machine-gun/remote-rounds.rules.ts). Only their shape is checked.
      rounds:
        isInteger(reported.rounds) && reported.rounds >= 0
          ? Math.min(reported.rounds, 2 ** 31 - 1)
          : 0,
      skids: Array.isArray(reported.skids)
        ? reported.skids.filter((skid: unknown) => isVector(skid, 8)).slice(0, 8)
        : undefined,
      ground: reported.ground || null,
      gas: isFiniteNumber(reported.gas)
        ? Math.max(0, Math.min(1, reported.gas))
        : (old.gas ?? 0.65),
      omega: isVector(reported.omega) ? reported.omega : old.omega || [0, 0, 0],
      trailerAngle: isFiniteNumber(reported.trailerAngle)
        ? Math.max(-TRAILER_LIMITS.yaw, Math.min(TRAILER_LIMITS.yaw, reported.trailerAngle))
        : 0,
      trailerPitch: isFiniteNumber(reported.trailerPitch)
        ? Math.max(-TRAILER_LIMITS.pitch, Math.min(TRAILER_LIMITS.pitch, reported.trailerPitch))
        : 0,
      steer: isFiniteNumber(reported.steer) ? Math.max(-1, Math.min(1, reported.steer)) : 0,
      landed: flying ? !!reported.landed : !!old.landed,
      aimPoint:
        isVector(reported.aimPoint) &&
        reported.aimPoint.every((component) => Math.abs(component) < 10000)
          ? [...reported.aimPoint]
          : undefined,
      turretDirection: isVector(reported.turretDirection) ? reported.turretDirection : [0, 0.3, -1],
    };
    player.state = safe;
    const vehicle = vehicleOf(room, player);
    if (vehicle && player.seat === 'pilot' && flying) {
      replaceState(vehicle.state, {
        ...safe,
        hp: safe.hp === vehicle.reportedHP ? vehicle.state.hp : Math.min(vehicle.state.hp, safe.hp),
        type: vehicle.type,
      });
      vehicle.reportedHP = safe.hp;
      if (!vehicle.state.landed || vehicle.state.hp <= 0) vehicle.ready = 0;
    }
    this.groundReport(room, player, body.ground);
  },
  /** A walking or dead player's report of its body (and, as the scene's host, of its NPCs). */
  groundReport(this: PlayerRules, room: Room, player: Pilot, report: unknown) {
    if (player.state.awaitingPurgatory) return;
    if (player.life === 'alive' && player.mode === 'foot')
      this.base(room, player, report as Received | null);
    if (player.life === 'dead') this.purgatory(room, player, report);
  },
  playerPosition(this: PlayerRules, room: Room, player: Pilot): number[] | null {
    if (player.mode === 'turret') {
      const station = stationOf(room.world, player.state.turret);
      return station ? [station.x, station.y + MAP.metres(1), station.z] : null;
    }
    const body = deckWalker(room.world, player.id),
      position = body && baseWorld(body);
    return position ? [position.x, position.y + MAP.metres(0.9), position.z] : null;
  },
};
