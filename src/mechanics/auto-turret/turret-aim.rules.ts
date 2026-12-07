/** How far a turret's barrel tilts, in radians above the horizon. */
export interface ElevationLimits {
  readonly min: number;
  readonly max: number;
}

/** Yaw and pitch that point a barrel at local -Z from `origin` at `target`. */
export function turretAimAngles(
  origin: readonly number[],
  target: readonly number[],
  limits: ElevationLimits,
): { yaw: number; pitch: number } {
  if (
    !Array.isArray(origin) ||
    !Array.isArray(target) ||
    origin.length !== 3 ||
    target.length !== 3 ||
    !origin.every(Number.isFinite) ||
    !target.every(Number.isFinite)
  )
    throw new Error('Turret aim requires finite 3D positions');
  const dx = target[0] - origin[0];
  const dy = target[1] - origin[1];
  const dz = target[2] - origin[2];
  // The assembled barrel points along local -Z at zero elevation.
  const yaw = Math.atan2(-dx, -dz);
  const pitch = Math.max(limits.min, Math.min(limits.max, Math.atan2(dy, Math.hypot(dx, dz))));
  return { yaw, pitch };
}

/** The shortest signed turn from one angle to another. */
export function angleDelta(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}
