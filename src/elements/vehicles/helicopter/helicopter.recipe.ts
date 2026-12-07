import { seatPost } from '../../../mechanics/seating/seat-posts.rules.ts';
import type { VehicleProfile } from '../../../mechanics/vehicle/vehicle-profile.components.ts';
import { HELI } from '../../../mechanics/rotor/helicopter.rules.ts';
import { machineGun } from '../../../mechanics/magazine/magazine.components.ts';
import { ACTOR_UNIT } from '../../../common/scale.ts';
import { REFERENCE_AIRFRAME } from '../../../mechanics/flight/reference-airframe.rules.ts';

export const HELICOPTER = {
  ...REFERENCE_AIRFRAME,
  name: 'Hélicoptère d’attaque au sol',
  // H2 helicopter: tandem cockpit, gunner (copilot) in front and below the pilot.
  posts: [
    seatPost('pilot', [0, 0.5, -1.3], 0.75, ['meshy-h2-body'], 0.65),
    seatPost('copilot', [0, 0.15, -2.4], 0.75, ['meshy-h2-body'], 0.65),
  ],
  guns: { turrets: [{ seat: 'copilot' }] },
  seats: ['pilot', 'copilot'],
  span: 16,
  length: 14,
  maxSpeed: REFERENCE_AIRFRAME.maxSpeed * 0.6,
  gear: 1.1 * ACTOR_UNIT,
  helicopter: true,
  maxHP: 200,
  hullHalfWidth: 1.7,
  magazines: {
    rocket: { seat: 'pilot', rounds: 30, trigger: true },
    missile: { seat: 'copilot', rounds: 10 },
    copilot: { ...machineGun('copilot', HELI.gunInterval), rounds: 1000 },
  },
  crewPosts: {
    copilot: {
      pitch: { min: HELI.minPitch, max: HELI.maxPitch },
      rest: { yaw: 0, pitch: -0.1 },
      sight: 'chin',
      missile: true,
    },
  },
  shop: {
    cost: 50,
    description: 'Deux postes, 200 PV, stationnaire assisté, 30 roquettes et 10 missiles guidés.',
  },
} satisfies VehicleProfile;
