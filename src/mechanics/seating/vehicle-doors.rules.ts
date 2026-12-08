// The doors of a vehicle's crew seats: where a player gets out of a seat, and from where a
// walker can aim at its posts to board it. Each seat has its side and place along the hull;
// a recipe's `seating` sets the hull's width and whether every door opens on the left.
import {
  VEHICLES,
  VEHICLE_PROFILES,
  type VehicleRef,
  type VehicleType,
} from '../../catalog/vehicles.ts';
import { MAP, ACTOR_UNIT } from '../../common/scale.ts';
import type { XYZ } from '../../common/types.ts';
import type { VehicleProfile } from '../vehicle/vehicle-profile.components.ts';
import type { SeatName } from './seat-names.rules.ts';
import { postReach, seatsOf } from './seat-posts.rules.ts';

interface BoardingBody {
  x: number;
  y: number;
  z: number;
  parachute?: boolean;
}

/** Gap between the hull side and the player leaving (reference metres). */
const DOOR_MARGIN = 1;
/** Distance of the door from the vehicle's centreline (reference metres). */
function doorOffset(type: VehicleType): number {
  const profile = VEHICLE_PROFILES[type];
  return (profile.seating.hullHalfWidth ?? profile.span / 2) + DOOR_MARGIN;
}

/**
 * The player appears this high above the surface under the vehicle (office metres) and
 * drops onto the real support at the door: a tilted hull or a raised edge there must
 * never leave the feet under the surface, where the walker would fall through it.
 */
export const EXIT_LIFT = 0.3 * ACTOR_UNIT;

/** A seat's door: its side of the hull (1 right, -1 left) and how far along it (reference metres). */
interface Door {
  side: 1 | -1;
  along: number;
}
const SEAT_DOORS: Readonly<Record<SeatName, Door>> = {
  pilot: { side: 1, along: -4 },
  copilot: { side: 1, along: 0 },
  dorsal: { side: 1, along: 4 },
  tail: { side: -1, along: 0 },
  ventral: { side: -1, along: -6 },
  cannon: { side: 1, along: 4 },
  top: { side: -1, along: 0 },
  passenger1: { side: 1, along: 0 },
  passenger2: { side: 1, along: 4 },
  passenger3: { side: -1, along: 0 },
};
const MIDSHIP_DOOR: Door = { side: 1, along: 0 };

/** Where a player gets out of `seat`: by its door, mid-hull on a single-seat vehicle. */
export function vehicleEntry(vehicle: VehicleRef, seat: string = 'pilot'): XYZ {
  const profile: VehicleProfile = VEHICLES[vehicle.type];
  const door = Object.hasOwn(SEAT_DOORS, seat) ? SEAT_DOORS[seat as SeatName] : MIDSHIP_DOOR;
  const position = vehicle.state.p,
    orientation = vehicle.state.q,
    sideways = doorOffset(vehicle.type) * (profile.seating.leftDoor ? -1 : door.side),
    along = seatsOf(profile.seating).length < 2 ? 0 : door.along;
  const x = 1 - 2 * (orientation[1] * orientation[1] + orientation[2] * orientation[2]),
    z = 2 * (orientation[0] * orientation[2] - orientation[3] * orientation[1]);
  return {
    x:
      position[0] +
      (x * sideways +
        2 * (orientation[0] * orientation[2] + orientation[3] * orientation[1]) * along) *
        MAP.ratio,
    y: position[1] - profile.gear + EXIT_LIFT,
    z:
      position[2] +
      (z * sideways +
        (1 - 2 * (orientation[0] * orientation[0] + orientation[1] * orientation[1])) * along) *
        MAP.ratio,
  };
}
/** A walker can aim at this vehicle's posts: alive, beside it, within reach of a post. */
export function vehicleAccess(
  body: BoardingBody | null | undefined,
  vehicle: VehicleRef | null | undefined,
): boolean {
  if (!body || !vehicle || body.parachute || vehicle.state.hp <= 0) return false;
  // Posts aimed at directly (seat-posts.rules.ts): any side of the vehicle, within reach.
  const position = vehicle.state.p;
  return (
    Math.abs(body.y - (position[1] - VEHICLES[vehicle.type].gear)) < MAP.metres(2) &&
    Math.hypot(body.x - position[0], body.z - position[2]) <
      MAP.metres(postReach(VEHICLES[vehicle.type]))
  );
}
