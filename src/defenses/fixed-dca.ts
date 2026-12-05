import { NOSE_GUN_INTERVAL_SECONDS } from '../combat/armament.ts';
import { FIXED_DCA_AMMO } from './ground-ammo.ts';
import { FLAK, MAP } from '../common/scale.ts';
import { PROJECTILES } from '../combat/projectiles.ts';
import type { Vec3, XYZ } from '../common/types.ts';

// The Spitfire fires one round per gun every 60 ms.
export const RAPID_DCA_GUN_INTERVAL = NOSE_GUN_INTERVAL_SECONDS;
// Damage of one round of the high-rate DCA (the Spitfire's guns do 75).
export const RAPID_DCA_DAMAGE = PROJECTILES.rapidDca.damage;
// `rounds`: what it fires, machine-gun bullets in bursts (RapidFire on the server, refilled at
// the machine-gun rate) or shells.
export const FIXED_DCA = Object.freeze({
  dca: {
    ammo: FIXED_DCA_AMMO,
    interval: FLAK.interval,
    clearance: 2.6,
    height: 3.2,
    rounds: 'shells' as const,
    reach: { entryMetres: 3, accessMetres: 3.4 },
  },
  dcaRapid: {
    ammo: 1000,
    interval: RAPID_DCA_GUN_INTERVAL / 4,
    clearance: 2.6,
    height: 3.4,
    rounds: 'bullets' as const,
    reach: { entryMetres: 3, accessMetres: 3.4 },
  },
  dcaHeavy: {
    ammo: FIXED_DCA_AMMO,
    interval: 1,
    clearance: 4,
    height: 4.5,
    rounds: 'shells' as const,
    // The heavy gun's crew circle stands outside its swept barrel (office/sortie.ts).
    reach: { entryMetres: 4.5, accessMetres: 5.2 },
  },
});
export type FixedDcaKind = keyof typeof FIXED_DCA;
export const isFixedDca = (kind: unknown): kind is FixedDcaKind =>
  Object.hasOwn(FIXED_DCA, kind as PropertyKey);
/** A fixed DCA firing machine-gun bullets in bursts (the high-rate one), not shells. */
export const firesBullets = (kind: unknown): boolean =>
  isFixedDca(kind) && FIXED_DCA[kind].rounds === 'bullets';

// These offsets are in reference metres, from the reviewed GLB import.
// Pitch pivot relative to the yaw axis, then the mouth relative to that pivot.
const heavyPivot = [0, 2.115981, 0.7705];
const heavyMouth = [-0.0134, -0.136915, -4.021537];

export function heavyDcaMuzzle(station: XYZ, direction: readonly number[]): Vec3 {
  const [dx, dy, dz] = direction;
  const pitch = Math.asin(Math.max(-1, Math.min(1, dy)));
  const yaw = Math.atan2(-dx, -dz);
  const [x, y, z] = heavyMouth;
  const height = heavyPivot[1] + y * Math.cos(pitch) - z * Math.sin(pitch);
  const depth = heavyPivot[2] + y * Math.sin(pitch) + z * Math.cos(pitch);
  return [
    station.x + MAP.metres(x * Math.cos(yaw) + depth * Math.sin(yaw)),
    station.y + MAP.metres(height),
    station.z + MAP.metres(depth * Math.cos(yaw) - x * Math.sin(yaw)),
  ];
}
