import { seatPost } from '../../../mechanics/seating/seat-posts.rules.ts';
import type { VehicleProfile } from '../../../mechanics/vehicle/vehicle-profile.components.ts';
import { noseGun } from '../../../mechanics/magazine/magazine.components.ts';
import {
  REFERENCE_AIRFRAME,
  REFERENCE_FLIGHT,
} from '../../../mechanics/flight/reference-airframe.rules.ts';

// The M1-style light fighter, kept as a purchase; the biplane fighter replaced it as the
// free starter.
export const LIGHT_FIGHTER = {
  ...REFERENCE_AIRFRAME,
  name: 'Chasseur léger',
  livery: {
    nameplate: { width: 0.8, side: 0.405, height: -0.12, along: {}, alongOthers: 0.2 },
  },
  // M1 light fighter: glazed cabin under the high wing.
  seating: {
    posts: [seatPost('pilot', [0, 0.35, -1.1], 0.65, ['meshy-m1-body'], 0.75)],
    leftDoor: true,
    hullHalfWidth: 0.9,
  },
  flight: REFERENCE_FLIGHT,
  padOffset: -14,
  magazines: { pilot: noseGun() },
  shop: {
    cost: 15,
    description: 'Monoplace rapide, deux mitrailleuses de nez ; achat à poser.',
  },
} satisfies VehicleProfile;
