import { seatPost } from '../../../mechanics/seating/seat-posts.rules.ts';
import type { VehicleProfile } from '../../../mechanics/vehicle/vehicle-profile.components.ts';
import { HELI } from '../../../mechanics/rotor/helicopter.rules.ts';
import { heliWeaponOrigin } from './helicopter-weapons.rules.ts';
import { machineGun } from '../../../mechanics/magazine/magazine.components.ts';
import { ACTOR_UNIT } from '../../../common/scale.ts';
import { REFERENCE_AIRFRAME } from '../../../mechanics/flight/reference-airframe.rules.ts';

export const HELICOPTER = {
  ...REFERENCE_AIRFRAME,
  name: 'Hélicoptère d’attaque au sol',
  // How its crew posts' forms name them.
  paperwork: { roles: { pilot: 'pilote d’hélicoptère', copilot: 'copilote armement' } },
  // H2 helicopter: tandem cockpit, gunner (copilot) in front and below the pilot.
  seating: {
    posts: [
      seatPost('pilot', [0, 0.5, -1.3], 0.75, ['meshy-h2-body'], 0.65),
      seatPost('copilot', [0, 0.15, -2.4], 0.75, ['meshy-h2-body'], 0.65),
    ],
    hullHalfWidth: 1.7,
  },
  guns: { turrets: [{ seat: 'copilot' }] },
  // Rockets leave the pods by turns, left then right.
  heavyGun: {
    muzzle: (vehicle, weapon) => heliWeaponOrigin(vehicle, weapon, vehicle.rocketSide || 1),
  },
  span: 16,
  length: 14,
  maxSpeed: REFERENCE_AIRFRAME.maxSpeed * 0.6,
  gear: 1.1 * ACTOR_UNIT,
  // Its airframe, measured on the model's mesh islands: tricycle wheels (two mains under the cabin, one at the nose).
  rotor: {
    ground: -1.1,
    gears: [
      { x: -0.8, z: -0.31, share: 0.4, grip: 1 },
      { x: 0.8, z: -0.31, share: 0.4, grip: 1 },
      { x: 0.03, z: -2.33, share: 0.2, grip: 0.15 },
    ],
    com: [0, 0, -0.714],
    boxes: [
      { name: 'cabin', half: [0.53, 0.8, 1.95], at: [0, 0.1, -1.33] },
      { name: 'boom', half: [0.15, 0.38, 1.35], at: [0, 0.37, 1.95] },
      { name: 'wingL', half: [0.75, 0.19, 0.29], at: [-1.14, 0.01, -0.21] },
      { name: 'wingR', half: [0.75, 0.19, 0.29], at: [1.14, 0.01, -0.21] },
    ],
    discs: [{ at: [0.008, 0.99, -0.656], radius: 2.5 }],
    size: { span: 5.1, length: 6.6, height: 2.5 },
  },
  maxHP: 200,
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
