import type { VehicleProfile } from '../../../mechanics/vehicle/vehicle-profile.components.ts';
import { gunner } from '../../../mechanics/magazine/magazine.components.ts';
import { ACTOR_UNIT } from '../../../common/scale.ts';

// Biplane bomber: pilot and one rear gunner, same flight characteristics as
// the B3 it replaced; the bomb bay holds fewer bombs, dropped half as fast.
export const BOMBER = {
  name: 'Bombardier biplan',
  guns: { turrets: [{ seat: 'dorsal' }] },
  // Its rear gunner starts looking backward, like a tail gunner.
  crewPosts: { dorsal: { rest: { yaw: Math.PI, pitch: 0.15 } } },
  seats: ['pilot', 'dorsal'],
  span: 21,
  length: 15.9,
  maxSpeed: 52.5,
  thrust: 8,
  drag: 0.0045,
  liftBase: 0.0048,
  turn: 0.62,
  gear: 1.45 * ACTOR_UNIT,
  padOffset: 5,
  hullHalfWidth: 1.4,
  magazines: {
    dorsal: gunner('dorsal'),
    bomb: { seat: 'pilot', rounds: 30, blastFactor: 2, intervalFactor: 2 },
  },
  shop: {
    name: 'Bombardier biplan supplémentaire',
    cost: 5,
    description: 'Pilote et mitrailleur, 30 bombes ; achat à poser.',
  },
} satisfies VehicleProfile;
