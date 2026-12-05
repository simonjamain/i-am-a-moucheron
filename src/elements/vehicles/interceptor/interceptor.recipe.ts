import { noseGun } from '../../../combat/magazines.ts';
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
  magazines: { pilot: noseGun(), bomb: { seat: 'pilot', rounds: 6 } },
} satisfies VehicleProfile;
