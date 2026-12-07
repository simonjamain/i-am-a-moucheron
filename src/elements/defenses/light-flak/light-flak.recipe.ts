import { FLAK } from '../../../common/scale.ts';
import { FIXED_DCA_AMMO } from '../../../mechanics/manned-gun/ground-ammo.rules.ts';

// The light anti-aircraft post: proximity shells at the flak rate.
export const LIGHT_FLAK = {
  ammo: FIXED_DCA_AMMO,
  interval: FLAK.interval,
  clearance: 2.6,
  height: 3.2,
  rounds: 'shells' as const,
  post: { startPitch: 0.2, fuse: 'time' as const },
  reach: { entryMetres: 3, accessMetres: 3.4 },
};
