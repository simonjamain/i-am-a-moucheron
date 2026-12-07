// A player of a room, as the server keeps it and its snapshots send it.
import { OFFICE_LAYOUT } from '../../world/office/office-layout.rules.ts';

/** A player's motion and what its client last sent (merged as received: an open record). */
export const initialState = () => ({
  p: [OFFICE_LAYOUT.base.originX, OFFICE_LAYOUT.base.departureY, OFFICE_LAYOUT.base.originZ - 8],
  q: [0, 0, 0, 1],
  v: [0, 0, -12],
  hp: 100,
  wing: 1,
  engine: 1,
  fire: false,
});
export type PilotState = ReturnType<typeof initialState> & Record<string, any>;

/** A player of the room. */
export interface Pilot {
  id: string;
  /** The player's number in the room's motion batches. */
  motionIndex: number;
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
  /** Bumped at each change of post: a command for a former post is refused. */
  occupation: number;
  board_paper: number;
  vehicle_id: string | null;
  seat: string | null;
  state: PilotState;
}

/** A player of a snapshot (or of no snapshot yet), by id. */
export const pilotOf = (snapshot: { pilots: Pilot[] } | null, id: string | null | undefined) =>
  snapshot?.pilots.find((pilot) => pilot.id === id);

/** Where the player is: in the office, watching (dead, before the purgatory) or in it. */
export const realmOf = (pilot: Pilot) =>
  pilot.state.awaitingPurgatory ? 'observation' : pilot.life === 'alive' ? 'office' : 'purgatory';
