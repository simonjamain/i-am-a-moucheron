// What every vehicle recipe declares: its seats, weapons, measures, and the part of each
// mechanic it rolls or flies with.
import type { ShopOffer } from '../shop/shop.components.ts';
import type { Magazine } from '../magazine/magazine.components.ts';
import type { VehicleGunsSpec } from '../machine-gun/vehicle-guns.components.ts';
import type { HeavyGunSpec } from '../heavy-gun/heavy-gun.components.ts';
import type { ArticulatedHull } from '../heavy-gun/vehicle-hull.rules.ts';
import type { MaterialId } from '../projectile/materials.rules.ts';
import type { CrewPaperwork } from '../paperwork/paperwork.components.ts';
import type { Livery } from './livery.components.ts';
import type { HeliGeometry } from '../rotor/rotorcraft.components.ts';
import type { SeatingSpec } from '../seating/seating.components.ts';
import type { SeatName } from '../seating/seat-names.rules.ts';
import type { CrewPost } from '../turret/crew-post.components.ts';
import type { WheelsSpec } from '../wheels/wheels.components.ts';
import type { FlightSpec } from '../flight/flight.components.ts';
import type { BuilderSpec } from '../builder/builder.components.ts';
import type { SupplyPointSpec } from '../supply-point/supply-point.components.ts';

/**
 * Static vehicle profile. Linear sizes in reference metres (span, length), gear height in
 * office metres (ACTOR_UNIT); what it rolls or flies on, in the part of each mechanic
 * (`wheels`, `flight`, `rotor`).
 */
export interface VehicleProfile {
  name: string;
  /** Its crew seats: the posts aimed at to board it, and their doors. */
  seating: SeatingSpec;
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
  /** How its guns are mounted beyond its magazines: crewed turrets, the pilot's aim, salvos. */
  guns?: VehicleGunsSpec;
  /** Where its heavy rounds leave it, when it fires some (src/mechanics/heavy-gun/heavy-gun.components.ts). */
  heavyGun?: HeavyGunSpec;
  /** Sounds its siren as it dives, when crewed (the Stuka). */
  diveSiren?: true;
  /** Free: the room keeps one ready on its pad, replaced when used or lost. */
  starter?: true;
  /** Where the chase camera sits behind it, in actor units, when not the default. */
  chaseCamera?: Readonly<{ height: number; distance: number }>;
  span: number;
  length: number;
  /** Top speed, reference m/s. */
  maxSpeed: number;
  gear: number;
  /** Rolls on the floor instead of flying, on this chassis (src/mechanics/wheels/). */
  wheels?: WheelsSpec;
  /** Tractor + trailer (trailerAngle in motion): the hitch and their hulls. */
  articulated?: ArticulatedHull;
  /** Flies on wings, with these settings (src/mechanics/flight/). */
  flight?: FlightSpec;
  /** Flies on a rotor (collective, rotorPower), on this airframe (src/mechanics/rotor/). */
  rotor?: HeliGeometry;
  /** It serves the players near it: healing, resupply, repair (src/mechanics/supply-point/). */
  supplyPoint?: SupplyPointSpec;
  /** Its crew builds the constructions (src/mechanics/builder/builder.components.ts). */
  builder?: BuilderSpec;
  maxHP?: number;
  /** How the shop sells it. */
  shop?: ShopOffer;
  /** Size of its model relative to the others' (1 by default; see `vehicleUnit`). */
  scale?: number;
  /** Its parking spot along the deck, in actor units east of the base origin. */
  padOffset?: number;
}
