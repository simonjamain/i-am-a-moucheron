// What every automatic turret shares (T-01 and Gatling).

/** Reach of an automatic turret's sight (map units). */
export const AUTO_TURRET_RANGE = 0.42;

/** What an automatic turret's recipe declares. */
export interface TurretSpec {
  /** Its name shown to the player. */
  readonly name: string;
  readonly cost: number;
  readonly hp: number;
  readonly ammo: number;
  readonly range: number;
  readonly intervalMs: number;
  readonly damage: number;
  readonly footprint: number;
  /** Fires on an exact schedule (several rounds a tick, one burst effect) rather than one round then wait. */
  readonly exactCadence: boolean;
  /** The kinds it can be refitted into (a paper form, docs/gatling-turret.md); empty for a leaf. */
  readonly upgrades: readonly string[];
}

export interface SentryTarget {
  p: readonly number[];
  dead?: boolean;
}

// The server advances rooms every 250 ms and on commands: a turret idle longer
// than this restarts with a single round instead of catching up a burst.
const IDLE_RESTART_MS = 500;

/** The closest living target within `range` of a turret's sight, 2.5 cm above its support. */
export function pickTarget<E extends SentryTarget>(
  x: number,
  supportY: number,
  z: number,
  range: number,
  targets: readonly (E | null | undefined)[],
): E | null {
  let selected: E | null = null;
  for (const target of targets) {
    if (!target || target.dead) continue;
    const distance = Math.hypot(target.p[0] - x, target.p[1] - supportY - 0.025, target.p[2] - z);
    if (distance < range) {
      selected = target;
      range = distance;
    }
  }
  return selected;
}

/**
 * Rounds a turret owes at `now`, its last round fired at `lastShotAt` (-Infinity: never). The
 * T-01 keeps its historic "one round, then wait" cadence; the Gatling keeps an exact schedule so
 * its 12 rounds/s survive the coarse server tick (a tick may owe several rounds).
 */
export function dueShots(lastShotAt: number, spec: TurretSpec, now: number): number {
  const elapsed = now - lastShotAt;
  if (elapsed < spec.intervalMs) return 0;
  if (!spec.exactCadence || elapsed > IDLE_RESTART_MS) return 1;
  // The epsilon absorbs 333.33 / 166.67 = 1.9999… so no round is lost to float error.
  return Math.floor(elapsed / spec.intervalMs + 1e-6);
}

/** The turret's clock after `shots` rounds at `now`: an exact cadence advances on its schedule. */
export const shotClock = (
  lastShotAt: number,
  spec: TurretSpec,
  now: number,
  shots: number,
): number =>
  spec.exactCadence && now - lastShotAt <= IDLE_RESTART_MS
    ? lastShotAt + shots * spec.intervalMs
    : now;
