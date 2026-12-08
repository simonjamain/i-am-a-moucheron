import type { SeatName } from '../vehicle/vehicle-profile.components.ts';
import { ACTOR_UNIT } from '../../common/scale.ts';

// The original light fighter's airframe stays the reference the light fighter, the Stuka, the
// Spitfire and both helicopters are derived from; the biplane fighter replaced it as the base
// fighter.
export const REFERENCE_AIRFRAME = {
  seats: ['pilot'] as SeatName[],
  span: 10.4,
  length: 6.2,
  maxSpeed: 70,
  gear: 1.05 * ACTOR_UNIT,
};
/** The reference airframe's flight: what a plane's `flight` starts from. */
export const REFERENCE_FLIGHT = { thrust: 12, turn: 1 };
