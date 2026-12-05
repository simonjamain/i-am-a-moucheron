// Issue #105: show the real physical size of the office (distances in mm/cm/m,
// speeds in cm/s or m/s). Simulation values are already office metres; reference
// metres (vehicle models) are converted with MAP.metres before formatting. These
// helpers only format: physics and balance are untouched.
const decimal = (value: number, digits: number): string => value.toFixed(digits).replace('.', ',');

export function formatDistance(metres: unknown): string {
  const distance = Math.max(0, Number(metres) || 0);
  if (distance < 0.01) return decimal(distance * 1000, 1) + ' mm';
  if (distance < 1) return decimal(distance * 100, distance < 0.1 ? 1 : 0) + ' cm';
  return decimal(distance, 2) + ' m';
}

export function formatSpeed(metresPerSecond: unknown): string {
  const speed = Math.max(0, Number(metresPerSecond) || 0);
  if (speed < 1) return decimal(speed * 100, speed < 0.1 ? 1 : 0) + ' cm/s';
  return decimal(speed, 1) + ' m/s';
}

/** A stock as shown to the player: whole rounds, never negative. */
export const wholeCount = (value: number | undefined | null): number =>
  Math.max(0, Math.floor(value || 0));
