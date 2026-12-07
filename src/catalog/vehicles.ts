import type { ShopOffer } from '../mechanics/shop/shop.components.ts';
import { BOMBER } from '../elements/vehicles/bomber/bomber.recipe.ts';
import { CASTOR } from '../elements/vehicles/castor/castor.recipe.ts';
import { FIGHTER } from '../elements/vehicles/fighter/fighter.recipe.ts';
import { FLAK_TRUCK } from '../elements/vehicles/flak-truck/flak-truck.recipe.ts';
import { FLYING_CASTOR } from '../elements/vehicles/flying-castor/flying-castor.recipe.ts';
import { HELICOPTER } from '../elements/vehicles/helicopter/helicopter.recipe.ts';
import { INTERCEPTOR } from '../elements/vehicles/interceptor/interceptor.recipe.ts';
import { LIGHT_FIGHTER } from '../elements/vehicles/light-fighter/light-fighter.recipe.ts';
import { MEDIUM_BOMBER } from '../elements/vehicles/medium-bomber/medium-bomber.recipe.ts';
import { SPITFIRE } from '../elements/vehicles/spitfire/spitfire.recipe.ts';
import { TANK } from '../elements/vehicles/tank/tank.recipe.ts';
import { MAP, ACTOR_UNIT } from '../common/scale.ts';
import { OFFICE_LAYOUT } from '../world/office/office-layout.rules.ts';
import type { Vec3, Vec3Like, XYZ } from '../common/types.ts';
import type { Magazine } from '../mechanics/magazine/magazine.components.ts';
import type { CrewPost } from '../mechanics/turret/crew-post.components.ts';
import { postReach } from '../mechanics/seating/seat-posts.rules.ts';

/** Crew seats; display names in SEAT_NAMES. */
export type SeatName =
  | 'pilot'
  | 'copilot'
  | 'dorsal'
  | 'tail'
  | 'ventral'
  | 'cannon'
  | 'top'
  | 'passenger1'
  | 'passenger2'
  | 'passenger3';
/** Aerodynamic overrides from a VEHICLES entry; omitted fields use the fighter defaults. */
export interface FlightProfile {
  authoritySpeed?: number;
  /** Plane physics: stall speed as a fraction of the top speed (0.32 by default; lower lifts at a lower speed). */
  stallFraction?: number;
  turn?: number;
  stallAngle?: number;
  liftBase?: number;
  drag?: number;
  thrust?: number;
  maxSpeed?: number;
}
/**
 * Static vehicle profile. Linear sizes in reference metres (span, length), gear
 * height in office metres (ACTOR_UNIT), flight fields as read by the plane physics.
 */
export interface VehicleProfile extends FlightProfile {
  name: string;
  seats: readonly SeatName[];
  /** What each seat fires and what a full load holds, by supply key (src/mechanics/magazine/magazine.components.ts). */
  magazines: Readonly<Record<string, Magazine>>;
  /** What its crew seats change from the defaults of their seat (src/mechanics/turret/crew-post.components.ts). */
  crewPosts?: Readonly<Partial<Record<SeatName, Partial<CrewPost>>>>;
  /** Where the chase camera sits behind it, in actor units, when not the default. */
  chaseCamera?: Readonly<{ height: number; distance: number }>;
  span: number;
  length: number;
  maxSpeed: number;
  thrust: number;
  drag: number;
  liftBase: number;
  turn: number;
  gear: number;
  /** Rolls on the floor instead of flying. */
  ground?: boolean;
  /** Tractor + trailer (trailerAngle in motion). */
  articulated?: boolean;
  /** Rotorcraft flight model (collective, rotorPower). */
  helicopter?: boolean;
  /** Mobile support sphere: healing, resupply, repair. */
  support?: boolean;
  /**
   * Builds the Castor constructions: behind it, from the pilot's seat (`rear`, V: tactical top
   * view), or dropped straight below, from every seat (`airdrop`, V: vertical view).
   */
  builds?: 'rear' | 'airdrop';
  maxHP?: number;
  /** The pilot gets in and out on the left (`SEAT_DOORS` puts it on the right). */
  leftDoor?: true;
  /** How the shop sells it. */
  shop?: ShopOffer;
  /** Size of its model relative to the others' (1 by default; see `vehicleUnit`). */
  scale?: number;
  /** Its parking spot along the deck, in actor units east of the base origin. */
  padOffset?: number;
  /**
   * Half-width of the fuselage (centreline to hull side, reference metres) of an aircraft whose
   * `span` is the wing or rotor span: the door stands beside the hull, not at the wingtip, so
   * that a vehicle parked at the edge of the void can still be left. Without it, half the
   * `span` (the body width of a ground vehicle or of the Castor volant).
   */
  hullHalfWidth?: number;
}
/** Size of a vehicle's model relative to the others' (its recipe's `scale`). */
export const vehicleScale = (type: string): number => PROFILES[type]?.scale ?? 1;
/** World metres per model unit of a vehicle. */
export const vehicleUnit = (type: string): number => ACTOR_UNIT * vehicleScale(type);

// Every vehicle, each described by its recipe in src/elements/vehicles/.
export const VEHICLES = {
  fighter: FIGHTER,
  bomber: BOMBER,
  lightfighter: LIGHT_FIGHTER,
  medbomber: MEDIUM_BOMBER,
  interceptor: INTERCEPTOR,
  tank: TANK,
  spitfire: SPITFIRE,
  helicopter: HELICOPTER,
  flaktruck: FLAK_TRUCK,
  castor: CASTOR,
  flyingcastor: FLYING_CASTOR,
} satisfies Record<string, VehicleProfile>;

/**
 * What the game accepts of the anti-air trailer's hitch, in the tractor's frame: the
 * server clamps to it, the physics stops a little inside it (flak-truck.physics.ts).
 */
export const TRAILER_LIMITS = Object.freeze({ yaw: 1.8, pitch: 0.5 });

/** Every vehicle key; adding an entry to VEHICLES extends it (and every Record<VehicleType, …>). */
export type VehicleType = keyof typeof VEHICLES;
// Typed view for lookups by a runtime string (snapshots, commands).
const PROFILES: Readonly<Record<string, VehicleProfile | undefined>> = VEHICLES;
/** A post of this vehicle type (a name received from a client, say). */
export const isSeatOf = (type: string, seat: unknown): seat is SeatName =>
  typeof seat === 'string' &&
  (PROFILES[type]?.seats as readonly string[] | undefined)?.includes(seat) === true;
/** The fleet as a plain table of profiles: optional fields (`ground`, `maxHP`…) readable on any. */
export const VEHICLE_PROFILES: Readonly<Record<string, VehicleProfile>> = VEHICLES;

// Rotorcraft flight (H2 and Castor volant) and mobile support (both Castor).
export const isRotorcraft = (type: string | undefined): boolean =>
  type !== undefined && !!PROFILES[type]?.helicopter;
export const isSupportVehicle = (type: string): boolean => !!PROFILES[type]?.support;
/** How a vehicle type builds (`VehicleProfile.builds`), if it does. */
export const buildsFrom = (type: string | undefined): VehicleProfile['builds'] =>
  type === undefined ? undefined : PROFILES[type]?.builds;
export const isPassengerSeat = (seat: string | null | undefined): boolean =>
  /^passenger[1-3]$/.test(seat || '');
/** A vehicle's hull points; a player on foot (no type) has 100. */
export const vehicleMaxHP = (type: string | undefined): number =>
  (type === undefined ? undefined : PROFILES[type]?.maxHP) || 100;

const SEAT_NAMES: Readonly<Record<SeatName, string>> = {
  pilot: 'Pilote',
  copilot: 'Copilote armement',
  dorsal: 'Mitrailleur dorsal',
  tail: 'Mitrailleur de queue',
  ventral: 'Mitrailleur ventral',
  cannon: 'Tireur principal',
  top: 'Mitrailleur supérieur',
  passenger1: 'Passager',
  passenger2: 'Passager',
  passenger3: 'Passager',
};
/** A seat's name shown to the player; an unknown seat is shown as it is called. */
export const seatName = (seat: string | null | undefined): string =>
  seat && Object.hasOwn(SEAT_NAMES, seat) ? SEAT_NAMES[seat as SeatName] : (seat ?? '');
// Vehicles without their own parking spot (`padOffset`) share this one.
const DEFAULT_PAD_OFFSET = -7;

/** Initial motion state of a parked vehicle (same shape as relayed motion). */
export interface VehicleMotionState {
  p: Vec3;
  q: [number, number, number, number];
  v: Vec3;
  hp: number;
  type: VehicleType;
  wing: number;
  engine: number;
  fire: boolean;
  landed: boolean;
}
export function vehiclePad(type: VehicleType): VehicleMotionState {
  const base = OFFICE_LAYOUT.base;
  const profile: VehicleProfile = VEHICLES[type];
  return {
    p: [
      base.originX + (VEHICLE_PROFILES[type].padOffset ?? DEFAULT_PAD_OFFSET) * ACTOR_UNIT,
      base.deckY + profile.gear,
      base.originZ - 5 * ACTOR_UNIT,
    ],
    q: [0, 1, 0, 0],
    v: [0, 0, 0],
    hp: profile.maxHP || 100,
    type,
    wing: 1,
    engine: 1,
    fire: false,
    landed: true,
  };
}
/** The vehicle fields read by the boarding helpers (a room vehicle or snapshot entry). */
export interface VehicleRef {
  type: VehicleType;
  state: { p: Vec3Like; q: Vec3Like; hp: number };
}
interface BoardingBody {
  x: number;
  y: number;
  z: number;
  parachute?: boolean;
}

/** Gap between the hull side and the player leaving (reference metres). */
const DOOR_MARGIN = 1;
/** Distance of the door from the vehicle's centreline (reference metres). */
export function doorOffset(type: VehicleType): number {
  const profile = VEHICLE_PROFILES[type];
  return (profile.hullHalfWidth ?? profile.span / 2) + DOOR_MARGIN;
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
    sideways = doorOffset(vehicle.type) * (profile.leftDoor ? -1 : door.side),
    along = profile.seats.length < 2 ? 0 : door.along;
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
export function vehicleAccess(
  body: BoardingBody | null | undefined,
  vehicle: VehicleRef | null | undefined,
): boolean {
  if (!body || !vehicle || body.parachute || vehicle.state.hp <= 0) return false;
  // Posts aimed at directly (src/mechanics/seating/seat-posts.rules.ts): any side of the vehicle, within reach.
  const position = vehicle.state.p;
  return (
    Math.abs(body.y - (position[1] - VEHICLES[vehicle.type].gear)) < MAP.metres(2) &&
    Math.hypot(body.x - position[0], body.z - position[2]) <
      MAP.metres(postReach(VEHICLES[vehicle.type]))
  );
}
export function leftVehiclePad(vehicle: VehicleRef): boolean {
  const pad = vehiclePad(vehicle.type).p;
  return (
    Math.hypot(vehicle.state.p[0] - pad[0], vehicle.state.p[2] - pad[2]) >
      MAP.metres(VEHICLES[vehicle.type].length + 3) ||
    Math.abs(vehicle.state.p[1] - pad[1]) > MAP.metres(3)
  );
}
