// Uniform horizontal layer, kept at its original altitude when the flight limit
// rises. Integrating along each view ray makes it visible from below and inside.

export const OFFICE_DISTANCE_FOG = 0.018;
/** Haze colour; also the scene background, seen only above the closed room's walls. */
export const OFFICE_HAZE = '#ffffff';
/** Altitude where the haze begins: air routes stay below it (test-layouts). */
export const OFFICE_FOG_START = 2.2125;
/** Top of the cloud layer: the top of the office walls (office-layouts.rules.ts WALL_HEIGHT). */
export const OFFICE_CLOUD_TOP = 2.7;
export const FOG_START_RATIO = OFFICE_FOG_START / OFFICE_CLOUD_TOP;
export function officeFogOpacity(height: number, cloudTop: number = OFFICE_CLOUD_TOP): number {
  const fraction = Math.max(
    0,
    Math.min(1, (height / Math.max(cloudTop, 0.001) - FOG_START_RATIO) / (1 - FOG_START_RATIO)),
  );
  return 0.65 * fraction * fraction * (3 - 2 * fraction);
}
export function fogOpticalDepth(
  fromY: number,
  toY: number,
  distance: number,
  cloudTop: number = OFFICE_CLOUD_TOP,
): number {
  const start = cloudTop * FOG_START_RATIO,
    thickness = cloudTop - start;
  const primitive = (y: number) => Math.max(0, y - start) ** 2 / (2 * thickness);
  const average =
    Math.abs(toY - fromY) < 1e-6
      ? Math.max(0, fromY - start) / thickness
      : (primitive(toY) - primitive(fromY)) / (toY - fromY);
  return Math.max(0, distance) * average * 9;
}
