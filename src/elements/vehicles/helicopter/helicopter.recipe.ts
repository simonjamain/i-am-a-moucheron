import { ACTOR_UNIT } from '../../../common/scale.ts';
import { REFERENCE_AIRFRAME } from '../../../vehicles/reference-airframe.ts';
import type { VehicleProfile } from '../../../vehicles/fleet.ts';

export const HELICOPTER = {
  ...REFERENCE_AIRFRAME,
  name: 'Hélicoptère d’attaque au sol',
  seats: ['pilot', 'copilot'],
  span: 16,
  length: 14,
  maxSpeed: REFERENCE_AIRFRAME.maxSpeed * 0.6,
  gear: 1.1 * ACTOR_UNIT,
  helicopter: true,
  maxHP: 200,
  hullHalfWidth: 1.7,
} satisfies VehicleProfile;
