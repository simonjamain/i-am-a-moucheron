// What builds the constructions from a vehicle: the recipe's `builder` part, and the component
// its entity carries from its arrival in the room (src/mechanics/vehicle/server/room-vehicles.entities.ts).
import { Refs } from '../../engine/ecs/ecs.ts';

/** A recipe's `builder` part: where its crew builds the constructions. */
export interface BuilderSpec {
  /**
   * `rear`: behind the vehicle, from the pilot's seat (V: tactical top view); `airdrop`:
   * dropped straight below, from every seat (V: vertical view).
   */
  readonly from: 'rear' | 'airdrop';
}

/** The vehicle builds, as its recipe's `builder` part says. */
export const Builder = new Refs<BuilderSpec>();
