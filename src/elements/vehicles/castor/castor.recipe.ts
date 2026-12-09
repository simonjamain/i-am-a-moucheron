import { SERVICE_RADIUS } from '../../../mechanics/supply-point/supply-point.components.ts';
import { seatPost } from '../../../mechanics/seating/seat-posts.rules.ts';
import type { VehicleProfile } from '../../../mechanics/vehicle/vehicle-profile.components.ts';
import { machineGun } from '../../../mechanics/magazine/magazine.components.ts';
import { ACTOR_UNIT } from '../../../common/scale.ts';
import { CASTOR_PHYSICS, CastorRig } from './castor.physics.ts';

// Fast single-seat construction and resupply truck; Meshy art follows later.
export const CASTOR = {
  name: 'Castor',
  // Castor: a single seat in a cab as wide as the truck; the whole truck is its post.
  seating: {
    posts: [
      seatPost('pilot', [0, 1.1, 0], 3.2, [
        'meshy-castor-body',
        'meshy-castor-turret',
        'meshy-castor-gun',
        ...[0, 1, 2, 3, 4, 5].map((wheelIndex) => 'meshy-castor-wheel' + wheelIndex),
      ]),
    ],
  },
  guns: { pilotAim: 'turret', pilotTurret: true },
  span: 6,
  length: 9,
  // Top speed (reference m/s); acceleration, steering and braking come from the
  // physics, see castor.physics.ts (progressive start, issue #171).
  maxSpeed: 52,
  gear: 0.8 * ACTOR_UNIT,
  wheels: { rig: (havok, world) => new CastorRig(havok, CASTOR_PHYSICS, world), turnRate: 1.1 },
  supplyPoint: { radius: SERVICE_RADIUS },
  builder: { from: 'rear' },
  magazines: { pilot: { ...machineGun('pilot', 0.16, { projectile: 'castorGun' }), rounds: 500 } },
  chaseCamera: { height: 6, distance: 11 },
  shop: {
    cost: 15,
    description:
      'Camion monoplace rapide avec mitrailleuse et ravitaillement mobile dans un rayon de 50 cm.',
  },
} satisfies VehicleProfile;
