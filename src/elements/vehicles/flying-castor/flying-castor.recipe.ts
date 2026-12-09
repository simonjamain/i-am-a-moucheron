import { SERVICE_RADIUS } from '../../../mechanics/supply-point/supply-point.components.ts';
import { seatPost } from '../../../mechanics/seating/seat-posts.rules.ts';
import type { VehicleProfile } from '../../../mechanics/vehicle/vehicle-profile.components.ts';
import { ACTOR_UNIT } from '../../../common/scale.ts';
import { REFERENCE_AIRFRAME } from '../../../mechanics/flight/reference-airframe.rules.ts';

// Castor volant: tandem-rotor logistics helicopter. One pilot and three
// passengers; any of them can drop every Castor construction except the LEGO
// wall, straight below the helicopter (key V: vertical view). No weapon; same
// mobile support sphere as the Castor (healing, resupply, barricade repair).
export const FLYING_CASTOR = {
  ...REFERENCE_AIRFRAME,
  name: 'Castor volant',
  // How its crew posts' forms name them.
  paperwork: {
    roles: { pilot: 'pilote du Castor volant', passenger: 'passager du Castor volant' },
  },
  // Flying Castor: the cockpit in the nose; one cabin for the three passengers.
  seating: {
    posts: [
      seatPost('pilot', [0, 1, -2.2], 1.1, ['meshy-flying-castor-body'], 0.9),
      seatPost(
        ['passenger1', 'passenger2', 'passenger3'],
        [0, 0.9, 0.4],
        1.1,
        ['meshy-flying-castor-body'],
        1.3,
      ),
    ],
  },
  span: 4.2,
  length: 9.1,
  maxSpeed: REFERENCE_AIRFRAME.maxSpeed * 0.6,
  gear: 0.7 * ACTOR_UNIT,
  // Its airframe, measured on the model's mesh islands: tandem rotors, two long skids.
  rotor: {
    scale: 0.7, // FLYING_CASTOR_SCALE: the numbers below are in the mesh's own units
    ground: -1,
    gears: [
      { x: -1.385, z: -3, share: 0.25, grip: 1 },
      { x: 1.385, z: -3, share: 0.25, grip: 1 },
      { x: -1.385, z: 0.8, share: 0.25, grip: 1 },
      { x: 1.385, z: 0.8, share: 0.25, grip: 1 },
    ],
    com: [0, 0.5, -1.1],
    boxes: [
      { name: 'hull', half: [1.25, 1.1, 4], at: [0, 0.65, -0.35] },
      { name: 'frontPylon', half: [0.4, 0.6, 0.4], at: [-0.05, 2.3, -2.35] },
      { name: 'rearPylon', half: [0.45, 0.6, 0.5], at: [-0.05, 2.3, 2.5] },
    ],
    discs: [
      { at: [-0.05, 3.1, -2.36], radius: 1.5 },
      { at: [-0.03, 3.4, 2.58], radius: 1.5 },
    ],
    size: { span: 3.6, length: 9, height: 3.6 },
  },
  supplyPoint: { radius: SERVICE_RADIUS },
  builder: { from: 'airdrop' },
  maxHP: 200,
  // An unarmed transport.
  magazines: {},
  chaseCamera: { height: 7, distance: 21 },
  shop: {
    cost: 35,
    description:
      'Hélicoptère de soutien : un pilote et trois passagers, largue les constructions du Castor sauf les murs ; ravitaillement mobile 50 cm.',
  },
} satisfies VehicleProfile;
