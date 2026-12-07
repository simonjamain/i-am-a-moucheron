// The post a crew seat gives the player who takes it (src/mechanics/turret/crew-post.components.ts): which gun it
// aims, how far, through which sight, and what else it fires. Defaults by seat, then what the
// vehicle's recipe says of that seat (`crewPosts`), read instead of asking the vehicle its type.
import { isPassengerSeat } from '../../seating/seat-names.rules.ts';
import { VEHICLE_PROFILES } from '../../../catalog/vehicles.ts';
import type { CrewPost } from '../crew-post.components.ts';
export type { CrewPost } from '../crew-post.components.ts';

const GUNNER: CrewPost = {
  mount: 0,
  pitch: { min: -0.05, max: 1.2 },
  rest: { yaw: 0, pitch: 0.15 },
  sight: 'gunner',
};
const SEATS: Readonly<Record<string, Partial<CrewPost>>> = {
  ventral: {
    mount: 2,
    pitch: { min: -1.5, max: -0.05 },
    rest: { yaw: 0, pitch: -0.65 },
    sight: 'belly',
  },
  tail: { mount: 1, rest: { yaw: Math.PI, pitch: 0.15 } },
  top: { mount: 1 },
};

/** The post of `seat` aboard a vehicle of `type`. */
export const crewPost = (type: string, seat: string): CrewPost => ({
  ...GUNNER,
  ...SEATS[seat],
  ...(
    VEHICLE_PROFILES[type]?.crewPosts as Readonly<Record<string, Partial<CrewPost>>> | undefined
  )?.[seat],
});

/** The post the player holds aboard a vehicle, if any (not the pilot's, nor a passenger's). */
export const crewPostOf = (player: {
  vehicle?: { type: string } | null;
  seat?: string | null;
}): CrewPost | null =>
  player.vehicle && player.seat && player.seat !== 'pilot' && !isPassengerSeat(player.seat)
    ? crewPost(player.vehicle.type, player.seat)
    : null;
