// What flies on wings: the recipe's `flight` part, and the component its vehicle carries once
// it has a rig (src/mechanics/vehicle/vehicle-physics.system.ts `rigVehicle`).
import { Refs } from '../../engine/ecs/ecs.ts';

/** A recipe's `flight` part; omitted fields use the plane physics' defaults. */
export interface FlightSpec {
  /** Engine power, relative to the biplane fighter's 7.4. */
  thrust: number;
  /** How quickly the stick turns it (1: the reference airframe). */
  turn: number;
  /** Speed (reference m/s) at which the control surfaces bite fully (13 by default). */
  authoritySpeed?: number;
  /** Stall speed as a fraction of the top speed (0.32 by default; lower lifts at a lower speed). */
  stallFraction?: number;
  /**
   * Flies on the plane physics' own parameters and gear, as the pilot flew and approved them
   * (the biplane fighter); the other planes derive theirs from their top speed and model.
   */
  approvedFlight?: true;
}

/** The vehicle flies on wings: its rig is a `PlaneRig`. */
export const Wings = new Refs<FlightSpec>();
