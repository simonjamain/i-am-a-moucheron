// A player of a room, as the server keeps it and its snapshots send it.
import { OFFICE_LAYOUT } from '../../world/office/office-layout.rules.ts';
import type { WalkSpawn } from '../base/base.rules.ts';
import type { GroundReport } from '../../engine/net/network.ts';

/**
 * A player's own motion, as its client reports it (src/mechanics/player/pilot-motion.rules.ts)
 * and the server keeps it. The vehicle it pilots has its own motion, sent alongside.
 */
export interface PilotState {
  /** The vehicle and seat it reports from: a motion from a former post is refused. */
  vehicle: string | null;
  seat: string | null;
  fire: boolean;
  /** Machine-gun rounds fired so far (src/mechanics/machine-gun/remote-rounds.rules.ts). */
  rounds: number;
  /** Ricochets off moving surfaces reported lately. */
  skids: number[][];
  /** Where its gun points (a unit direction, world axes). */
  turretDirection: number[];
  /** Its body on the deck or in the purgatory, while it walks. */
  ground: GroundReport | null;
}

/** The motion of a player who just arrived, died or came back to life. */
export const initialState = (): PilotState => ({
  vehicle: null,
  seat: null,
  fire: false,
  rounds: 0,
  skids: [],
  turretDirection: [0, 0.3, -1],
  ground: null,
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
  /** Where its view starts when it lives again, and its speed then. */
  spawn: { p: number[]; v: number[] };
}
/** The post of a player who just arrived, died or came back to life. */
export const freshPost = (): PilotPost => ({
  turret: null,
  boarding: null,
  equipmentBoarding: null,
  walkSpawn: null,
  spawnMessage: null,
  spawn: {
    p: [OFFICE_LAYOUT.base.originX, OFFICE_LAYOUT.base.departureY, OFFICE_LAYOUT.base.originZ - 8],
    v: [0, 0, -12],
  },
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
