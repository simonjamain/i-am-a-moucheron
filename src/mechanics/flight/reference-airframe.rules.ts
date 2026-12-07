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
  thrust: 12,
  drag: 0.0036,
  liftBase: 0.0032,
  turn: 1,
  gear: 1.05 * ACTOR_UNIT,
};
