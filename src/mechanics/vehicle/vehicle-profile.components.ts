// What every vehicle recipe declares: its seats, weapons, measures and flight tuning.
import type { ShopOffer } from '../shop/shop.components.ts';
import type { Magazine } from '../magazine/magazine.components.ts';
import type { VehicleGunsSpec } from '../machine-gun/vehicle-guns.components.ts';
import type { MaterialId } from '../projectile/materials.rules.ts';
import type { CrewPaperwork } from '../paperwork/paperwork.components.ts';
import type { Livery } from './livery.components.ts';
import type { HeliGeometry } from '../rotor/rotorcraft.components.ts';
import type { SeatPost } from '../seating/seat-posts.rules.ts';
import type { CrewPost } from '../turret/crew-post.components.ts';
import type { WheelsSpec } from '../wheels/wheels.components.ts';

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
  /**
   * Flies on the plane physics' own parameters and gear, as the pilot flew and approved them
   * (the biplane fighter); the other planes derive theirs from their top speed and model.
   */
  approvedFlight?: true;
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
  /** How its crew posts' forms name them, when they have their own. */
  paperwork?: CrewPaperwork;
  /** Its paint and name plates, when not the defaults. */
  livery?: Livery;
  /** What a round hits on it (`hull` when absent). */
  material?: MaterialId;
  /** The posts aimed at to board it (src/mechanics/seating/seat-posts.rules.ts). */
  posts?: readonly SeatPost[];
  /** How its guns are mounted beyond its magazines: crewed turrets, the pilot's aim, salvos. */
  guns?: VehicleGunsSpec;
  /** Sounds its siren as it dives, when crewed (the Stuka). */
  diveSiren?: true;
  /** Free: the room keeps one ready on its pad, replaced when used or lost. */
  starter?: true;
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
  /** Rolls on the floor instead of flying, on this chassis (src/mechanics/wheels/). */
  wheels?: WheelsSpec;
  /** Tractor + trailer (trailerAngle in motion). */
  articulated?: boolean;
  /** Rotorcraft flight model (collective, rotorPower), on this airframe. */
  helicopter?: HeliGeometry;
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
