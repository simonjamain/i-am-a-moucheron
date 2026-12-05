import { ACTOR_UNIT } from '../../../common/scale.ts';
import type { VehicleProfile } from '../../../vehicles/fleet.ts';

// Drawn 20 % smaller than it is in the game: its physics, anchors and hull follow this
// scale (see tank-physics.ts).
const SCALE = 1.2;

export const TANK = {
  name: 'Char moyen',
  seats: ['pilot', 'cannon', 'top'],
  scale: SCALE,
  span: 6 * SCALE,
  length: 8 * SCALE,
  // A real medium tank at the model's size (Froude similarity, see tank-physics.ts): 40 km/h
  // × √0.25 = 5.5 m/s of physics (32 reference m/s), a 0.6 rad/s pivot becomes 1.2 rad/s. The
  // former arcade values were 12 and 0.7; the model was 20 % smaller (0.208, 29 and 1.3).
  maxSpeed: 32,
  thrust: 4,
  drag: 0.1,
  liftBase: 0,
  turn: 1.2,
  gear: 0.8 * ACTOR_UNIT * SCALE,
  ground: true,
  padOffset: -21,
} satisfies VehicleProfile;
