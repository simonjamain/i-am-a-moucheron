// The seating mechanic's part of a vehicle's HUD (src/mechanics/vehicle/client/vehicle.hud.ts):
// zoom, the other posts and how to get out in the command help, the passenger's and the
// gunner's rail. Also what every mechanic's part reads.
import type { VehicleProfile } from '../../vehicle/vehicle-profile.components.ts';
import { isPassengerSeat } from '../seat-names.rules.ts';
import { seatsOf } from '../seat-posts.rules.ts';
import { formatSpeed } from '../../../common/units.ts';
import type { CrewPost } from '../../turret/crew-post.components.ts';
import type { Shell } from '../../magazine/armament.rules.ts';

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
  seatsOf(profile.seating).length > 1 && `1–${seatsOf(profile.seating).length} : postes (contrats)`,
  profile.wheels ? GROUND_EXIT : AIR_EXIT,
];

/** What the player's seat reads this frame, for the equipment rails. */
export interface SeatReadings {
  speed: number;
  altitude: number;
  /** Throttle, 0 to 1. */
  gas: number;
  fuelSeconds: number;
  stall: boolean;
  health: string;
  servicing: boolean;
  shell: Shell;
  /** The mobile flak's proximity fuse, in reference metres. */
  proximityReferenceMetres: number;
  /** Rounds left in a magazine, shots not yet reported by this client deducted. */
  rounds(magazine: string): number;
  /** The heavy weapon can fire again. */
  ready(weapon: string): boolean;
}
/** One HUD rail: its label, its summary, then the rows shown while it is expanded. */
export type Rail = string[];
/** One weapon (or tool) of the seat, for the right rail. */
export interface WeaponReadout {
  name: string;
  /** What is left: rounds, or the loaded shell. */
  left: string;
  details?: string[];
  /** Fired by the click: listed before the weapons on other keys. */
  onClick: boolean;
  /** A change of this value opens the rail's details (the loaded shell). */
  focus?: string;
}

export const fuelLine = ({ fuelSeconds }: SeatReadings): string =>
  `Carburant ${Math.ceil(fuelSeconds)} s`;
/** The vehicle's state: being serviced, or its hull points. */
export const conditionLine = ({ servicing, health }: SeatReadings): string =>
  servicing ? 'Ravitaillement en cours' : health;

/** The rail of a seat that does not drive: a passenger's or a gunner's. */
export function seatRail({ seat }: SeatHudContext, readings: SeatReadings): Rail | null {
  if (seat === 'pilot') return null;
  return isPassengerSeat(seat)
    ? [
        'PASSAGER',
        formatSpeed(readings.speed),
        `${fuelLine(readings)} · ${conditionLine(readings)}`,
      ]
    : ['VISÉE', conditionLine(readings)];
}
