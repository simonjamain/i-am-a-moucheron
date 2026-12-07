import { NOSE_GUN_INTERVAL_SECONDS } from '../../../mechanics/magazine/magazine.components.ts';

// The high-rate anti-aircraft post: machine-gun bullets in bursts (RapidFire on the server,
// refilled at the machine-gun rate), four times as fast as one of the Spitfire's guns (one round
// every 60 ms).
export const RAPID_FLAK = {
  ammo: 1000,
  interval: NOSE_GUN_INTERVAL_SECONDS / 4,
  clearance: 2.6,
  height: 3.4,
  rounds: 'bullets' as const,
  post: { startPitch: 0.2 },
  reach: { entryMetres: 3, accessMetres: 3.4 },
};
