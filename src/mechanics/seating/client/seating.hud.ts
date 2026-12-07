// The seating mechanic's part of a vehicle's command help (src/mechanics/vehicle/client/vehicle.hud.ts):
// zoom, the other posts, and how to get out. Also what every mechanic's part reads.
import type { VehicleProfile } from '../../../catalog/vehicles.ts';
import type { CrewPost } from '../../turret/crew-post.components.ts';

/** One line of help; `false` and `null` lines are left out. */
export type HintItem = string | false | null;
/** What a mechanic's part of the help reads: the vehicle's recipe and the player's seat. */
export interface SeatHudContext {
  readonly profile: VehicleProfile;
  readonly seat: string;
  /** The seat's crew post, for a seat that is neither the pilot's nor a passenger's. */
  readonly post: CrewPost | null;
  /** The player may build from this seat. */
  readonly build: boolean;
}

export const AIR_EXIT = 'F : sauter / sortir · Espace en chute : parachute';
export const GROUND_EXIT = 'F : sortir';

export const seatingHints = ({ profile }: SeatHudContext): HintItem[] => [
  'Clic droit : zoom',
  profile.seats.length > 1 && `1–${profile.seats.length} : postes (contrats)`,
  profile.ground ? GROUND_EXIT : AIR_EXIT,
];
