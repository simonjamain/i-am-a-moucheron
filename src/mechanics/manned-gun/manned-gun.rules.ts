// The fixed guns a player mans: the anti-aircraft posts (FIXED_DCA) and the fortifications
// (FORTIFICATIONS), read alike through `mannedGun`.
import { FIXED_DCA, isFixedDca } from '../../catalog/fixed-flak.ts';
import { FORTIFICATIONS, isFortification } from '../../catalog/fortifications.ts';

/** The post a player takes at a manned gun. */
export interface GunPost {
  /** Aim pitch when the player takes the post (radians). */
  readonly startPitch: number;
  /** A time fuse (wheel, [ ], Shift/Ctrl) or a proximity fuse (wheel) the player sets. */
  readonly fuse?: 'time' | 'proximity';
}
/** What every manned gun's recipe gives. */
export interface MannedGun {
  /** Seconds between two shots, before the room's fire rate. */
  readonly interval: number;
  /** Rounds in a full magazine. */
  readonly ammo: number;
  /** What it fires: shells, or machine-gun bullets in bursts. */
  readonly rounds: 'shells' | 'bullets';
  readonly post: GunPost;
}

/** The manned gun of that station kind, or undefined for any other station. */
export function mannedGun(kind: string | undefined): MannedGun | undefined {
  if (isFixedDca(kind)) return FIXED_DCA[kind];
  if (isFortification(kind)) return FORTIFICATIONS[kind];
  return undefined;
}
/** The fuse the player sets at that station kind, if any. */
export const fuseOf = (kind: string | undefined): GunPost['fuse'] => mannedGun(kind)?.post.fuse;
