import { noseGun } from '../../../mechanics/magazine/magazine.components.ts';
import { REFERENCE_AIRFRAME } from '../../../mechanics/flight/reference-airframe.rules.ts';
import type { VehicleProfile } from '../../../catalog/vehicles.ts';

// The M1-style light fighter, kept as a purchase; the biplane fighter replaced it as the
// free starter.
export const LIGHT_FIGHTER = {
  ...REFERENCE_AIRFRAME,
  name: 'Chasseur léger',
  leftDoor: true,
  padOffset: -14,
  hullHalfWidth: 0.9,
  magazines: { pilot: noseGun() },
} satisfies VehicleProfile;
