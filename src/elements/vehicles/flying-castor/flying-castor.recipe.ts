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
  seats: ['pilot', 'passenger1', 'passenger2', 'passenger3'],
  span: 4.2,
  length: 9.1,
  maxSpeed: REFERENCE_AIRFRAME.maxSpeed * 0.6,
  gear: 0.7 * ACTOR_UNIT,
  helicopter: true,
  support: true,
  builds: 'airdrop',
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
