import type { VehicleProfile } from '../../../mechanics/vehicle/vehicle-profile.components.ts';
import {
  NOSE_GUN_INTERVAL_SECONDS,
  noseGun,
} from '../../../mechanics/magazine/magazine.components.ts';
import { REFERENCE_AIRFRAME } from '../../../mechanics/flight/reference-airframe.rules.ts';

// Biplane fighter: 25 % slower than the light fighter it replaced, but it keeps
// control and lift at lower speed (later stall). One central machine gun that
// fires like one gun of the light fighter: half its rate of fire.
export const FIGHTER = {
  ...REFERENCE_AIRFRAME,
  name: 'Chasseur biplan',
  approvedFlight: true,
  leftDoor: true,
  length: 8.2,
  maxSpeed: REFERENCE_AIRFRAME.maxSpeed * 0.75,
  thrust: 7.4,
  liftBase: 0.0056,
  authoritySpeed: 8,
  stallAngle: 0.45,
  hullHalfWidth: 0.9,
  // The biplane fighter fires half as fast.
  magazines: { pilot: noseGun(2 * NOSE_GUN_INTERVAL_SECONDS) },
  shop: {
    name: 'Chasseur biplan supplémentaire',
    cost: 5,
    description: 'Achat à poser, en plus de la réserve gratuite.',
  },
} satisfies VehicleProfile;
