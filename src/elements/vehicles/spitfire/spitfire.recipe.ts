import { seatPost } from '../../../mechanics/seating/seat-posts.rules.ts';
import type { VehicleProfile } from '../../../mechanics/vehicle/vehicle-profile.components.ts';
import { noseGun } from '../../../mechanics/magazine/magazine.components.ts';
import {
  REFERENCE_AIRFRAME,
  REFERENCE_FLIGHT,
} from '../../../mechanics/flight/reference-airframe.rules.ts';

export const SPITFIRE = {
  ...REFERENCE_AIRFRAME,
  name: 'Spitfire',
  seating: {
    posts: [seatPost('pilot', [0, 0.5, -0.5], 0.6, ['meshy-spitfire-body'], 0.7)],
    hullHalfWidth: 0.9,
  },
  guns: { salvo: true },
  maxSpeed: REFERENCE_AIRFRAME.maxSpeed * 1.75,
  flight: {
    ...REFERENCE_FLIGHT,
    thrust: 70,
    // Lifts and turns at a modest speed: stall at 20 % of the top speed (it was 32 %), a quicker stick.
    turn: REFERENCE_FLIGHT.turn * 1.7,
    stallFraction: 0.2,
    authoritySpeed: 9,
  },
  span: 11.2,
  length: 7,
  padOffset: 34,
  magazines: { pilot: { ...noseGun(), rounds: 1000 } },
  shop: {
    cost: 75,
    description:
      'Six mitrailleuses, 1 000 balles au total ; vitesse +75 %, rotation +45 %. Sans bombes.',
  },
} satisfies VehicleProfile;
