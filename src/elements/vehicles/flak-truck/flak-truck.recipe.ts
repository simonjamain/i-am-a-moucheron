import { seatPost } from '../../../mechanics/seating/seat-posts.rules.ts';
import type { VehicleProfile } from '../../../mechanics/vehicle/vehicle-profile.components.ts';
import { ACTOR_UNIT } from '../../../common/scale.ts';
import { TRUCK_PHYSICS, TruckRig } from './flak-truck.physics.ts';

export const FLAK_TRUCK = {
  name: 'Anti-air mobile',
  // How its crew posts' forms name them.
  paperwork: {
    roles: { pilot: 'conducteur de DCA mobile', cannon: 'tireur de DCA mobile' },
  },
  // D2 anti-air truck: the cab, and the gun on its trailer.
  posts: [
    seatPost('pilot', [0, 0.9, -3], 0.8, ['meshy-flaktruck-body'], 0.9),
    seatPost('cannon', [0, 1.1, 3], 0.9, ['meshy-flaktruck-cannon', 'meshy-flaktruck-cannonGun']),
  ],
  guns: { turrets: [{ seat: 'cannon' }] },
  seats: ['pilot', 'cannon'],
  span: 5,
  length: 16,
  // A real truck towing a gun at the model's size (Froude similarity, see
  // flak-truck.physics.ts) would reach 5.8 m/s of physics (33); doubled for the game: 11.4
  // m/s, 66 reference m/s. It was 10 before the physics engine.
  maxSpeed: 66,
  thrust: 3,
  drag: 0.1,
  liftBase: 0,
  turn: 0.45,
  gear: 0.8 * ACTOR_UNIT,
  wheels: { rig: (RAPIER, world) => new TruckRig(RAPIER, TRUCK_PHYSICS, world) },
  articulated: true,
  magazines: { proximity: { seat: 'cannon', rounds: 100, trigger: true } },
  crewPosts: {
    cannon: { sight: 'scope', heavyGun: true, sightOnBarrel: true, antiAir: true },
  },
  shop: {
    cost: 15,
    description: 'Conducteur et canon de proximité, 100 obus ; fusée 0,5–20 m, armée à 0,3 s.',
  },
} satisfies VehicleProfile;
