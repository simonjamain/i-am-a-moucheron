// How a vehicle's guns are mounted, as its recipe declares them (`guns`); a vehicle's entity on
// a client carries them in its `Guns` component.
import { Refs } from '../../engine/ecs/ecs.ts';
import type { SeatName } from '../seating/seat-names.rules.ts';

/** A turret crewed from a seat; its index is the model's turret of the same rank. */
export interface CrewTurret {
  seat: SeatName;
  /** Fires from the coaxial muzzle of its mount (the tank's cannon seat). */
  coaxial?: boolean;
}
/** How the pilot's gun points: the pilot's turret, the tank's hull gun, or the nose. */
export type PilotAim = 'turret' | 'hullTurret' | 'nose';
/**
 * What a vehicle's model carries beyond its magazines: the turrets its crew aims, how the
 * pilot's gun points, and how they fire. The guns themselves (supply key, rate) are the seats'
 * machine guns in its magazines.
 */
export interface VehicleGunsSpec {
  turrets?: readonly CrewTurret[];
  /** How the pilot's gun points (`nose` by default). */
  pilotAim?: PilotAim;
  /** The pilot's guns fire six-gun salvos on a cadence of their own (the Spitfire). */
  salvo?: boolean;
  /** The pilot aims the first turret (the Castor). */
  pilotTurret?: boolean;
  /** The first turret's barrel recoils on its shots (the tank). */
  recoil?: boolean;
}
/** The `guns` part of a vehicle's recipe, given to its entity as it appears on a client. */
export const Guns = new Refs<VehicleGunsSpec>();
