import { seatPost } from '../../../mechanics/seating/seat-posts.rules.ts';
import type { VehicleProfile } from '../../../mechanics/vehicle/vehicle-profile.components.ts';
import { noseGun } from '../../../mechanics/magazine/magazine.components.ts';
import {
  REFERENCE_AIRFRAME,
  REFERENCE_FLIGHT,
} from '../../../mechanics/flight/reference-airframe.rules.ts';

export const INTERCEPTOR = {
  ...REFERENCE_AIRFRAME,
  name: 'Stuka — attaque au sol',
  livery: { colour: '#8eb7c6' },
  // Stuka: long greenhouse canopy.
  seating: {
    posts: [seatPost('pilot', [0, 1.2, -0.75], 0.95, ['meshy-stuka-body'], 1)],
    hullHalfWidth: 1.3,
  },
  diveSiren: true,
  maxSpeed: 54,
  flight: {
    ...REFERENCE_FLIGHT,
    thrust: 9,
    turn: 0.65,
  },
  span: 14.2,
  length: 8.5,
  padOffset: 18,
  magazines: { pilot: noseGun(), bomb: { seat: 'pilot', rounds: 6 } },
  shop: {
    name: 'Stuka d’attaque au sol',
    cost: 25,
    description: 'Un exemplaire avec 6 bombes ; remplacement payant après destruction.',
  },
} satisfies VehicleProfile;
