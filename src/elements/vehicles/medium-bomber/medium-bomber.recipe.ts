import { seatPost } from '../../../mechanics/seating/seat-posts.rules.ts';
import type { VehicleProfile } from '../../../mechanics/vehicle/vehicle-profile.components.ts';
import { gunner } from '../../../mechanics/magazine/magazine.components.ts';
import { ACTOR_UNIT } from '../../../common/scale.ts';

// The original four-seat medium bomber, kept as a purchase.
export const MEDIUM_BOMBER = {
  name: 'Bombardier moyen',
  livery: {
    colour: '#c5ba92',
    nameplate: {
      width: 1.35,
      side: 0.665,
      height: -0.12,
      along: { pilot: -1.7, tail: 2.2, ventral: 1 },
      alongOthers: 0,
    },
  },
  // B3 model (src/elements/vehicles/medium-bomber/client/medium-bomber.view.ts): pivots from medium-bomber.data.ts. The cockpit and the
  // tail and ventral glazings are part of the hull: their outline is the hull
  // clipped around the post, plus the post's own gun.
  seating: {
    posts: [
      seatPost('pilot', [0, 0.75, -3.4], 1.15, ['meshy-b3-body'], 1.4),
      seatPost('dorsal', [0.0029, 1.25, -0.5471], 0.9, ['meshy-b3-dorsal', 'meshy-b3-dorsalGun']),
      seatPost('tail', [0.0485, 0.7328, 4.3], 0.9, ['meshy-b3-body', 'meshy-b3-tailGun'], 0.8),
      seatPost(
        'ventral',
        [0.0177, -0.95, 0.95],
        0.9,
        ['meshy-b3-body', 'meshy-b3-ventralGun'],
        0.72,
      ),
    ],
    hullHalfWidth: 1.5,
  },
  guns: { turrets: [{ seat: 'dorsal' }, { seat: 'tail' }, { seat: 'ventral' }] },
  span: 21,
  length: 14,
  maxSpeed: 52.5,
  flight: {
    thrust: 8,
    turn: 0.62,
  },
  gear: 1.45 * ACTOR_UNIT,
  padOffset: 11,
  magazines: {
    dorsal: gunner('dorsal'),
    tail: gunner('tail'),
    ventral: gunner('ventral'),
    bomb: { seat: 'pilot', rounds: 50, blastFactor: 2 },
  },
  shop: {
    cost: 15,
    description: 'Pilote et trois mitrailleurs, 50 bombes ; achat à poser.',
  },
} satisfies VehicleProfile;
