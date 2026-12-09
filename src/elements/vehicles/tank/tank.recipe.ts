import { seatPost } from '../../../mechanics/seating/seat-posts.rules.ts';
import type { VehicleProfile } from '../../../mechanics/vehicle/vehicle-profile.components.ts';
import { tankGun } from '../../../mechanics/magazine/magazine.components.ts';
import { tankBarrelOrigin } from './tank-barrel.rules.ts';
import { ACTOR_UNIT } from '../../../common/scale.ts';
import { TANK_PHYSICS, TANK_SCALE, TankRig } from './tank.physics.ts';

export const TANK = {
  name: 'Char moyen',
  // How its crew posts' forms name them.
  paperwork: {
    roles: {
      pilot: 'pilote du tank',
      cannon: 'tireur principal du tank',
      top: 'mitrailleur supérieur du tank',
    },
    note: 'Le char ne reconnaît pas les priorités à droite. Le signataire reconnaît en revanche la réserve limitée de chaque arme et le droit des deux autres postes à fonctionner sans son autorisation.',
  },
  material: 'armor',
  // T3 tank: driver's hatch on the glacis, the turret, the machine gun on its roof.
  seating: {
    posts: [
      seatPost('pilot', [0, 0.45, -1.25], 0.8, ['meshy-tank-body'], 0.6),
      seatPost('cannon', [0, 0.85, 0.35], 0.75, [
        'meshy-tank-cannon',
        'meshy-tank-cannonGun',
        'meshy-tank-cannonBarrel',
      ]),
      seatPost('top', [-0.28, 1.35, 0.15], 0.35, ['meshy-tank-top', 'meshy-tank-topGun']),
    ],
  },
  heavyGun: {
    muzzle: (vehicle, weapon, direction) =>
      tankBarrelOrigin(vehicle, direction, ACTOR_UNIT * TANK_SCALE),
  },
  guns: {
    turrets: [{ seat: 'cannon', coaxial: true }, { seat: 'top' }],
    pilotAim: 'hullTurret',
    recoil: true,
  },
  starter: true,
  scale: TANK_SCALE,
  span: 6 * TANK_SCALE,
  length: 8 * TANK_SCALE,
  // A real medium tank at the model's size (Froude similarity, see tank.physics.ts): 40 km/h
  // × √0.25 = 5.5 m/s of physics (32 reference m/s), a 0.6 rad/s pivot becomes 1.2 rad/s. The
  // former arcade values were 12 and 0.7; the model was 20 % smaller (0.208, 29 and 1.3).
  maxSpeed: 32,
  gear: 0.8 * ACTOR_UNIT * TANK_SCALE,
  wheels: { rig: (havok, world) => new TankRig(havok, TANK_PHYSICS, world), turnRate: 1.2 },
  padOffset: -21,
  magazines: {
    pilot: tankGun('pilot', 0.09, 'mgLight'),
    top: tankGun('top', 0.06, 'mg'),
    coax: tankGun('cannon', 0.06, 'coax'),
    he: { seat: 'cannon', rounds: 30 },
    ap: { seat: 'cannon', rounds: 30 },
  },
  crewPosts: {
    cannon: {
      // The main gun rises to 30° in the hull's frame.
      pitch: { min: -0.65, max: (30 * Math.PI) / 180 },
      sight: 'scope',
      heavyGun: true,
      observe: true,
      recoil: true,
      shells: true,
    },
    top: { pitch: { min: -0.65, max: 1.2 } },
  },
  shop: {
    cost: 5,
    description: 'Un exemplaire, trois postes indépendants ; toutes munitions limitées.',
  },
} satisfies VehicleProfile;
