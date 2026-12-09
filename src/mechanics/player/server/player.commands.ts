// Methods of Game for this domain; `this` is the Game (attached to its prototype), known by what
// these methods read of it (`PlayerRules`).
import type { Received } from '../../../engine/net/received.ts';
import type { Room } from '../../../common/server/room.ts';
import type { Pilot } from '../pilot.components.ts';
import type { WalkBody } from '../../walking/walk-arena.components.ts';
import type { RoomVehicle } from '../../vehicle/server/room-vehicles.entities.ts';
import { moveByPilot, stateView, vehicleOf } from '../../vehicle/server/room-vehicles.entities.ts';
import { freshPost, initialState } from '../pilot.components.ts';
import { leaveDeck, deckWalker, baseWorld } from '../../base/base.rules.ts';
import { leaveQueue } from '../../purgatory-queue/server/souls.entities.ts';
import type { VehicleMotion } from '../../vehicle/room-vehicle.components.ts';
import type { PilotState } from '../pilot.components.ts';
import { stationOf } from '../../station/server/stations.entities.ts';
import { MAP } from '../../../common/scale.ts';

/** A player's report of its motion and of the vehicle it pilots, both checked beforehand. */
export interface MotionReport {
  mode: string;
  incarnation?: number;
  occupation?: number;
  pilotMotion: PilotState;
  vehicleMotion: VehicleMotion | null;
}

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
    };
    player.post = { ...player.post, boarding: null };
  },
  kill(this: PlayerRules, room: Room, player: Pilot, incarnation: unknown) {
    if (player.awaitingPurgatory) return;
    if (incarnation !== undefined && incarnation !== null && incarnation !== player.incarnation)
      return;
    if (incarnation == null && player.life === 'dead') return;
    // A death in the purgatory sends the soul back to the end of the queue
    // (papers to sign again), after the same observation as an office death.
    this.release(room, player);
    leaveDeck(room.world, player.id);
    leaveQueue(room.world, player.id);
    player.life = 'dead';
    player.health = 100;
    player.incarnation++;
    player.mode = 'foot';
    player.board_paper = 0;
    player.awaitingPurgatory = true;
    player.state = initialState();
    player.post = freshPost();
  },
  /**
   * A player's report, checked beforehand: its own motion is kept, and the motion of the
   * vehicle it pilots is applied to the vehicle. True when the vehicle's was applied (the room
   * then relays it as the vehicle's own motion).
   */
  sync(this: PlayerRules, room: Room, player: Pilot, report: MotionReport): boolean {
    if (player.awaitingPurgatory) return false;
    if (
      (report.incarnation !== undefined && report.incarnation !== player.incarnation) ||
      (report.occupation !== undefined && report.occupation !== player.occupation)
    )
      return false;
    const flying = player.life === 'alive' && player.mode === 'flight' && report.mode === 'flight';
    const { pilotMotion } = report;
    player.state = {
      vehicle: player.vehicle_id,
      seat: player.seat,
      fire: (flying || ['crew', 'turret'].includes(player.mode)) && pilotMotion.fire,
      // Rounds fired so far and the ricochets off moving surfaces reported lately: the other
      // players replay them (src/mechanics/machine-gun/remote-rounds.rules.ts).
      rounds: pilotMotion.rounds,
      skids: pilotMotion.skids,
      turretDirection: pilotMotion.turretDirection,
      ground: pilotMotion.ground,
    };
    const vehicle = vehicleOf(room, player),
      vehicleMotion = report.vehicleMotion;
    const piloted =
      !!vehicle && player.seat === 'pilot' && flying && vehicleMotion?.id === vehicle.id;
    if (piloted) moveByPilot(vehicle, vehicleMotion);
    this.groundReport(room, player, pilotMotion.ground);
    return piloted;
  },
  /** A walking or dead player's report of its body (and, as the scene's host, of its NPCs). */
  groundReport(this: PlayerRules, room: Room, player: Pilot, report: unknown) {
    if (player.awaitingPurgatory) return;
    if (player.life === 'alive' && player.mode === 'foot')
      this.base(room, player, report as Received | null);
    if (player.life === 'dead') this.purgatory(room, player, report);
  },
  playerPosition(this: PlayerRules, room: Room, player: Pilot): number[] | null {
    if (player.mode === 'turret') {
      const station = stationOf(room.world, player.post.turret);
      return station ? [station.x, station.y + MAP.metres(1), station.z] : null;
    }
    const body = deckWalker(room.world, player.id),
      position = body && baseWorld(body);
    return position ? [position.x, position.y + MAP.metres(0.9), position.z] : null;
  },
};
