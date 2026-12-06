// The fixed guns a player mans: the anti-aircraft posts (FIXED_DCA) and the fortifications
// (FORTIFICATIONS), read alike through `mannedGun`.
import { FIXED_DCA, isFixedDca } from '../../catalog/fixed-flak.ts';
import { FORTIFICATIONS, isFortification } from '../../catalog/fortifications.ts';

/** What every manned gun's table gives. */
export interface MannedGun {
  /** Seconds between two shots, before the room's fire rate. */
  readonly interval: number;
  /** Rounds in a full magazine. */
  readonly ammo: number;
}

/** The manned gun of that station kind, or undefined for any other station. */
export function mannedGun(kind: string | undefined): MannedGun | undefined {
  if (isFixedDca(kind)) return FIXED_DCA[kind];
  if (isFortification(kind)) return FORTIFICATIONS[kind];
  return undefined;
}
