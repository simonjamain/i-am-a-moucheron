import type { VehicleProfile } from '../../../mechanics/vehicle/vehicle-profile.components.ts';
import { noseGun } from '../../../mechanics/magazine/magazine.components.ts';
import { REFERENCE_AIRFRAME } from '../../../mechanics/flight/reference-airframe.rules.ts';

// The M1-style light fighter, kept as a purchase; the biplane fighter replaced it as the
// free starter.
export const LIGHT_FIGHTER = {
  ...REFERENCE_AIRFRAME,
  name: 'Chasseur léger',
  leftDoor: true,
  padOffset: -14,
  hullHalfWidth: 0.9,
  magazines: { pilot: noseGun() },
  shop: {
    cost: 15,
    description: 'Monoplace rapide, deux mitrailleuses de nez ; achat à poser.',
  },
} satisfies VehicleProfile;
