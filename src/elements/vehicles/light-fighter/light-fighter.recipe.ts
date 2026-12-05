import { noseGun } from '../../../combat/magazines.ts';
import { REFERENCE_AIRFRAME } from '../../../vehicles/reference-airframe.ts';
import type { VehicleProfile } from '../../../vehicles/fleet.ts';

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
