import { MAP, ACTOR_UNIT } from '../common/scale.ts';
import { OFFICE_LAYOUT } from '../office/layout.ts';
import type { Vec3, Vec3Like, XYZ } from '../common/types.ts';
import { postReach } from './seat-posts.ts';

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
  /** Multiplier of PILOT_FIRE_INTERVAL for the pilot's gun. */
  gunIntervalFactor?: number;
}
// The original light fighter stays the reference the Stuka, the Spitfire and the
// H2 are derived from; the biplane fighter replaced it as the base fighter.
export const LIGHT_FIGHTER = {
  seats: ['pilot'] as SeatName[],
  span: 10.4,
  length: 6.2,
  maxSpeed: 70,
  thrust: 12,
  drag: 0.0036,
  liftBase: 0.0032,
  turn: 1,
  gear: 1.05 * ACTOR_UNIT,
};
/**
 * Size of a vehicle's model relative to the others': a model unit is ACTOR_UNIT × this scale
 * in the world. The medium tank is 20 % bigger than it was drawn (its physics, anchors and hull
 * follow: see tank-physics.ts).
 */
export const VEHICLE_SCALE: Readonly<Record<string, number>> = Object.freeze({ tank: 1.2 });
export const vehicleScale = (type: string): number => VEHICLE_SCALE[type] ?? 1;
/** World metres per model unit of a vehicle. */
export const vehicleUnit = (type: string): number => ACTOR_UNIT * vehicleScale(type);

export const VEHICLES = {
  // Biplane fighter: 25 % slower than the light fighter it replaced, but it keeps
  // control and lift at lower speed (later stall). One central machine gun that
  // fires like one gun of the light fighter: half its rate of fire.
  fighter: {
    ...LIGHT_FIGHTER,
    name: 'Chasseur biplan',
    length: 8.2,
    maxSpeed: LIGHT_FIGHTER.maxSpeed * 0.75,
    thrust: 7.4,
    liftBase: 0.0056,
    authoritySpeed: 8,
    stallAngle: 0.45,
    gunIntervalFactor: 2,
  },
  // Biplane bomber: pilot and one rear gunner, same flight characteristics as
  // the B3 it replaced; the bomb bay holds fewer bombs, dropped half as fast.
  bomber: {
    name: 'Bombardier biplan',
    seats: ['pilot', 'dorsal'],
    span: 21,
    length: 15.9,
    maxSpeed: 52.5,
    thrust: 8,
    drag: 0.0045,
    liftBase: 0.0048,
    turn: 0.62,
    gear: 1.45 * ACTOR_UNIT,
  },
  // The original aircraft stay in the game as purchases: the M1-style light
  // fighter and the four-seat medium bomber. Only the biplanes are free starters.
  lightfighter: { ...LIGHT_FIGHTER, name: 'Chasseur léger' },
  medbomber: {
    name: 'Bombardier moyen',
    seats: ['pilot', 'dorsal', 'tail', 'ventral'],
    span: 21,
    length: 14,
    maxSpeed: 52.5,
    thrust: 8,
    drag: 0.0045,
    liftBase: 0.0048,
    turn: 0.62,
    gear: 1.45 * ACTOR_UNIT,
  },
  interceptor: {
    ...LIGHT_FIGHTER,
    name: 'Stuka — attaque au sol',
    maxSpeed: 54,
    thrust: 9,
    drag: 0.0044,
    turn: 0.65,
    span: 14.2,
    length: 8.5,
  },
  tank: {
    name: 'Char moyen',
    seats: ['pilot', 'cannon', 'top'],
    span: 6 * VEHICLE_SCALE.tank,
    length: 8 * VEHICLE_SCALE.tank,
    // A real medium tank at the model's size (Froude similarity, see tank-physics.ts): 40 km/h
    // × √0.25 = 5.5 m/s of physics (32 reference m/s), a 0.6 rad/s pivot becomes 1.2 rad/s. The
    // former arcade values were 12 and 0.7; the model was 20 % smaller (0.208, 29 and 1.3).
    maxSpeed: 32,
    thrust: 4,
    drag: 0.1,
    liftBase: 0,
    turn: 1.2,
    gear: 0.8 * ACTOR_UNIT * VEHICLE_SCALE.tank,
    ground: true,
  },
  spitfire: {
    ...LIGHT_FIGHTER,
    name: 'Spitfire',
    maxSpeed: LIGHT_FIGHTER.maxSpeed * 1.75,
    thrust: 70,
    // Lifts and turns at a modest speed: stall at 20 % of the top speed (it was 32 %), a quicker stick.
    turn: LIGHT_FIGHTER.turn * 1.7,
    stallFraction: 0.2,
    authoritySpeed: 9,
    span: 11.2,
    length: 7,
  },
  helicopter: {
    ...LIGHT_FIGHTER,
    name: 'Hélicoptère d’attaque au sol',
    seats: ['pilot', 'copilot'],
    span: 16,
    length: 14,
    maxSpeed: LIGHT_FIGHTER.maxSpeed * 0.6,
    gear: 1.1 * ACTOR_UNIT,
    helicopter: true,
    maxHP: 200,
  },
  flaktruck: {
    name: 'Anti-air mobile',
    seats: ['pilot', 'cannon'],
    span: 5,
    length: 16,
    // A real truck towing a gun at the model's size (Froude similarity, see
    // truck-physics.ts) would reach 5.8 m/s of physics (33); doubled for the game: 11.4
    // m/s, 66 reference m/s. It was 10 before the physics engine.
    maxSpeed: 66,
    thrust: 3,
    drag: 0.1,
    liftBase: 0,
    turn: 0.45,
    gear: 0.8 * ACTOR_UNIT,
    ground: true,
    articulated: true,
  },
  // Fast single-seat construction and resupply truck; Meshy art follows later.
  castor: {
    name: 'Castor',
    seats: ['pilot'],
    span: 6,
    length: 9,
    // Top speed (reference m/s); acceleration, steering and braking come from the
    // physics, see castor-physics.ts (progressive start, issue #171).
    maxSpeed: 52,
    thrust: 6,
    drag: 0.1,
    liftBase: 0,
    turn: 1.1,
    gear: 0.8 * ACTOR_UNIT,
    ground: true,
    support: true,
    builds: 'rear',
  },
  // Castor volant: tandem-rotor logistics helicopter. One pilot and three
  // passengers; any of them can drop every Castor construction except the LEGO
  // wall, straight below the helicopter (key V: vertical view). No weapon; same
  // mobile support sphere as the Castor (healing, resupply, barricade repair).
  flyingcastor: {
    ...LIGHT_FIGHTER,
    name: 'Castor volant',
    seats: ['pilot', 'passenger1', 'passenger2', 'passenger3'],
    span: 4.2,
    length: 9.1,
    maxSpeed: LIGHT_FIGHTER.maxSpeed * 0.6,
    gear: 0.7 * ACTOR_UNIT,
    helicopter: true,
    support: true,
    builds: 'airdrop',
    maxHP: 200,
  },
} satisfies Record<string, VehicleProfile>;

/**
 * What the game accepts of the anti-air trailer's hitch, in the tractor's frame: the
 * server clamps to it, the physics stops a little inside it (truck-physics.ts).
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

// Bombers: the pilot flies and drops bombs but has no machine gun.
export const isBomber = (type: string): boolean => type === 'bomber' || type === 'medbomber';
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

// Seconds between two pilot machine-gun rounds (0.06 s on the light fighters).
export const PILOT_FIRE_INTERVAL = 0.06;
export const pilotFireInterval = (type: string): number =>
  PILOT_FIRE_INTERVAL * (PROFILES[type]?.gunIntervalFactor ?? 1);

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
// Parking spot of each vehicle along the deck, in actor units east of the base
// origin. Vehicles not listed share the default spot.
export const PAD_OFFSET: Readonly<Partial<Record<VehicleType, number>>> = {
  spitfire: 34,
  tank: -21,
  interceptor: 18,
  bomber: 5,
  medbomber: 11,
  lightfighter: -14,
};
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
      base.originX + (PAD_OFFSET[type] ?? DEFAULT_PAD_OFFSET) * ACTOR_UNIT,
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

/**
 * Half-width of the fuselage (centreline to hull side, reference metres) of the aircraft whose
 * `span` is the wing or rotor span: the door stands beside the hull, not at the wingtip, so
 * that a vehicle parked at the edge of the void can still be left. Ground vehicles and the
 * Castor volant use half their `span`, which is their body width.
 */
export const HULL_HALF_WIDTH: Readonly<Partial<Record<VehicleType, number>>> = {
  fighter: 0.9,
  lightfighter: 0.9,
  spitfire: 0.9,
  interceptor: 1.3,
  bomber: 1.4,
  medbomber: 1.5,
  helicopter: 1.7,
};
/** Gap between the hull side and the player leaving (reference metres). */
const DOOR_MARGIN = 1;
/** Distance of the door from the vehicle's centreline (reference metres). */
export function doorOffset(type: VehicleType): number {
  const hull = HULL_HALF_WIDTH[type];
  return (hull ?? VEHICLES[type].span / 2) + DOOR_MARGIN;
}

/**
 * The player appears this high above the surface under the vehicle (office metres) and
 * drops onto the real support at the door: a tilted hull or a raised edge there must
 * never leave the feet under the surface, where the walker would fall through it.
 */
export const EXIT_LIFT = 0.3 * ACTOR_UNIT;

export function vehicleEntry(vehicle: VehicleRef, seat: string = 'pilot'): XYZ {
  const profile: VehicleProfile = VEHICLES[vehicle.type];
  const position = vehicle.state.p,
    orientation = vehicle.state.q,
    sideways =
      doorOffset(vehicle.type) *
      (vehicle.type === 'fighter' ||
      vehicle.type === 'lightfighter' ||
      seat === 'tail' ||
      seat === 'top' ||
      seat === 'ventral' ||
      seat === 'passenger3'
        ? -1
        : 1),
    along =
      profile.seats.length < 2
        ? 0
        : seat === 'ventral'
          ? -6
          : seat === 'pilot'
            ? -4
            : seat === 'passenger2'
              ? 4
              : seat === 'dorsal' || seat === 'cannon'
                ? 4
                : 0;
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
  // Posts aimed at directly (src/vehicles/seat-posts.ts): any side of the vehicle, within reach.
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
