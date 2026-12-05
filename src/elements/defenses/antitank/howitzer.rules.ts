import { MAP } from '../../../common/scale.ts';
import type { XYZ } from '../../../common/types.ts';

// Issue #113: dependency-free geometry of the player-scale howitzer, shared by
// the server (shell origin, aim limits) and the client model. Reference metres,
// measured on howitzer-model.js (scripts/test-howitzer.mjs keeps them in sync).
const DEG = Math.PI / 180;
export const HOWITZER_LIMITS = Object.freeze({ minPitch: -5 * DEG, maxPitch: 40 * DEG });
export const HOWITZER_BORE = Object.freeze({
  trunnionUp: 1.2915, // trunnion above the ground, at the station point
  trunnionBack: 0.8292, // trunnion behind the axle middle (gun pivot)
  length: 4.2498, // trunnion to muzzle face, along the bore
  offset: 0.0207, // bore axis above the trunnion axis
});

// World muzzle for a gun standing at `station` and pointing along `direction`.
export function howitzerMuzzle(station: XYZ, direction: readonly number[]): number[] {
  const length = Math.hypot(...direction) || 1,
    bore = direction.map((component) => component / length),
    flat = Math.hypot(bore[0], bore[2]) || 1,
    heading = [bore[0] / flat, 0, bore[2] / flat],
    // Unit vector perpendicular to the bore, in its vertical plane, upwards.
    up = [-heading[0] * bore[1], flat, -heading[2] * bore[1]],
    dimensions = HOWITZER_BORE;
  return [station.x, station.y, station.z].map(
    (coordinate, axis) =>
      coordinate +
      MAP.metres(
        (axis === 1 ? dimensions.trunnionUp : 0) -
          heading[axis] * dimensions.trunnionBack +
          bore[axis] * dimensions.length +
          up[axis] * dimensions.offset,
      ),
  );
}
export function howitzerPitchAllowed(direction: readonly number[], tolerance = 1 * DEG): boolean {
  const length = Math.hypot(...direction) || 1,
    pitch = Math.asin(Math.max(-1, Math.min(1, direction[1] / length)));
  return (
    pitch >= HOWITZER_LIMITS.minPitch - tolerance && pitch <= HOWITZER_LIMITS.maxPitch + tolerance
  );
}
