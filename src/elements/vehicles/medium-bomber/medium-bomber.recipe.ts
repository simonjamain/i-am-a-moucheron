import type { VehicleProfile } from '../../../mechanics/vehicle/vehicle-profile.components.ts';
import { gunner } from '../../../mechanics/magazine/magazine.components.ts';
import { ACTOR_UNIT } from '../../../common/scale.ts';

// The original four-seat medium bomber, kept as a purchase.
export const MEDIUM_BOMBER = {
  name: 'Bombardier moyen',
  guns: { turrets: [{ seat: 'dorsal' }, { seat: 'tail' }, { seat: 'ventral' }] },
  seats: ['pilot', 'dorsal', 'tail', 'ventral'],
  span: 21,
  length: 14,
  maxSpeed: 52.5,
  thrust: 8,
  drag: 0.0045,
  liftBase: 0.0048,
  turn: 0.62,
  gear: 1.45 * ACTOR_UNIT,
  padOffset: 11,
  hullHalfWidth: 1.5,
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
