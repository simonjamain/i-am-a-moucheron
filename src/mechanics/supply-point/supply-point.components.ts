// A vehicle that serves the players near it (healing, fuel, rounds, repairs, all paid from the
// room's till): the recipe's `supplyPoint` part, and the component its entity carries from its
// arrival in the room (src/mechanics/vehicle/server/room-vehicles.entities.ts).
import { Refs } from '../../engine/ecs/ecs.ts';

/** Reach of a refuel station's service sphere, and of the vehicles' that serve (office metres). */
export const SERVICE_RADIUS = 0.5;

/** A recipe's `supplyPoint` part. */
export interface SupplyPointSpec {
  /** Reach of its service sphere, centred on the vehicle (office metres). */
  readonly radius: number;
}

/** The vehicle is a supply point, as its recipe's `supplyPoint` part says. */
export const SupplyPoint = new Refs<SupplyPointSpec>();
