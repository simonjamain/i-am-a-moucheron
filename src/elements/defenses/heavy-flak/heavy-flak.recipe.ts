import { FIXED_DCA_AMMO } from '../../../mechanics/manned-gun/ground-ammo.rules.ts';

// The heavy anti-aircraft gun: big shells, one a second.
export const HEAVY_FLAK = {
  ammo: FIXED_DCA_AMMO,
  interval: 1,
  clearance: 4,
  height: 4.5,
  rounds: 'shells' as const,
  post: { startPitch: 0.2, fuse: 'proximity' as const },
  // The heavy gun's crew circle stands outside its swept barrel (office/sortie.ts).
  reach: { entryMetres: 4.5, accessMetres: 5.2 },
};
