import { lerp } from '../../engine/vector.ts';
import { MAP } from '../../common/scale.ts';

export {
  sweptSphereProximity,
  closestSphereProximity,
} from '../../engine/physics/swept-geometry.ts';
export const MOBILE_FUSE = Object.freeze({
  min: 0.5,
  max: 20,
  step: 0.5,
  initial: 5,
  armedAt: 0.3,
});
/** A fuse distance (metres) within the allowed range; anything else gives the initial one. */
export const clampProximity = (value: unknown): number =>
  Math.max(
    MOBILE_FUSE.min,
    Math.min(MOBILE_FUSE.max, Number.isFinite(value) ? (value as number) : MOBILE_FUSE.initial),
  );
/** The part of the step start→end flown once the fuse is armed: where and at which fraction it begins. */
export function fuseSegment(
  start: readonly number[],
  end: readonly number[],
  ageBefore: number,
  ageAfter: number,
): { start: number[]; fraction: number } | null {
  if (ageAfter < MOBILE_FUSE.armedAt - 1e-12) return null;
  const fraction = Math.max(
    0,
    Math.min(1, (MOBILE_FUSE.armedAt - ageBefore) / Math.max(1e-14, ageAfter - ageBefore)),
  );
  return { start: lerp(start, end, fraction), fraction };
}
export const proximityRadius = (value: number | undefined | null): number =>
  MAP.metres(clampProximity(value));
