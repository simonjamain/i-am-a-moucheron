// A player of a room, as the server keeps it and its snapshots send it.
import { OFFICE_LAYOUT } from '../../world/office/office-layout.rules.ts';
import type { WalkSpawn } from '../base/base.rules.ts';
import type { MotionState } from '../../engine/net/network.ts';
import type { ReportedVehicleFields } from '../vehicle/room-vehicle.components.ts';

/**
 * A player's motion as its client last reported it, each field checked (src/mechanics/player/server/player.commands.ts,
 * `sync`). Aboard a vehicle, it also holds the vehicle's pose and controls.
 */
export interface PilotState extends ReportedVehicleFields {
  p: number[];
  q: number[];
  v: number[];
  hp: number;
  wing: number;
  engine: number;
  fire: boolean;
  omega?: number[];
  /** Machine-gun rounds fired so far (src/mechanics/machine-gun/remote-rounds.rules.ts). */
  rounds?: number;
  /** Ricochets off moving surfaces reported lately. */
  skids?: number[][];
  /** Its body on the deck or in the purgatory, while it walks. */
  ground?: MotionState['ground'];
  /** Where a chin gunner aims. */
  aimPoint?: number[];
  turretDirection?: number[];
  vehicle?: string | null;
  seat?: string | null;
}

/** The motion of a player who just arrived, died or came back to life. */
export const initialState = (): PilotState => ({
  p: [OFFICE_LAYOUT.base.originX, OFFICE_LAYOUT.base.departureY, OFFICE_LAYOUT.base.originZ - 8],
  q: [0, 0, 0, 1],
  v: [0, 0, -12],
  hp: 100,
  wing: 1,
  engine: 1,
  fire: false,
});

/** A player's paperwork and post, kept by the server (its client never reports them). */
export interface PilotPost {
  /** The defence it serves (index of the station), or null. */
  turret: number | null;
  /** The seat it is signing for. */
  boarding: { vehicle: string; seat: string; token: string } | null;
  /** The defence it is signing for, and the forms signed. */
  equipmentBoarding: { station: number; paper: number; token: string } | null;
  /** Where its body steps on the deck next. */
  walkSpawn: WalkSpawn | null;
  /** Shown once it is back on the deck (its bed was gone). */
  spawnMessage: string | null;
}
/** The post of a player who just arrived, died or came back to life. */
export const freshPost = (): PilotPost => ({
  turret: null,
  boarding: null,
  equipmentBoarding: null,
  walkSpawn: null,
  spawnMessage: null,
});

/** A player of the room. */
export interface Pilot {
  id: string;
  bedId: number | null | undefined;
  room: string;
  name: string;
  appearance: string;
  bay: number;
  colorSequence: number;
  /** Server clock (ms) of the last message from its client. */
  seen: number;
  life: 'alive' | 'dead' | string;
  mode: 'foot' | 'flight' | 'crew' | 'turret' | string;
  health: number;
  /** Bumped at each death: a command of a former life is refused. */
  incarnation: number;
  /** Dead, watching the office before entering the purgatory. */
  awaitingPurgatory: boolean;
  /** Bumped at each change of post: a command for a former post is refused. */
  occupation: number;
  board_paper: number;
  vehicle_id: string | null;
  seat: string | null;
  state: PilotState;
  post: PilotPost;
}

/** A player of a snapshot (or of no snapshot yet), by id. */
export const pilotOf = (snapshot: { pilots: Pilot[] } | null, id: string | null | undefined) =>
  snapshot?.pilots.find((pilot) => pilot.id === id);

/** Where the player is: in the office, watching (dead, before the purgatory) or in it. */
export const realmOf = (pilot: Pilot) =>
  pilot.awaitingPurgatory ? 'observation' : pilot.life === 'alive' ? 'office' : 'purgatory';
