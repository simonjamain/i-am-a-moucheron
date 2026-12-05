import { REFERENCE_AIRFRAME } from '../../../vehicles/reference-airframe.ts';
import type { VehicleProfile } from '../../../vehicles/fleet.ts';

export const INTERCEPTOR = {
  ...REFERENCE_AIRFRAME,
  name: 'Stuka — attaque au sol',
  maxSpeed: 54,
  thrust: 9,
  drag: 0.0044,
  turn: 0.65,
  span: 14.2,
  length: 8.5,
  padOffset: 18,
  hullHalfWidth: 1.3,
} satisfies VehicleProfile;
