import { MAP } from '../common/scale.ts';
import { SENTRY } from '../elements/defenses/sentry/sentry.recipe.ts';
import { GATLING } from '../elements/defenses/gatling/gatling.recipe.ts';
import { POST_REACH } from '../mechanics/seating/seat-posts.rules.ts';

export type TurretKind = 'sentry' | 'gatling';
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
  readonly upgrades: readonly TurretKind[];
  /** Sold at the Castor (the others are only reached by refitting). */
  readonly buyable?: boolean;
}
export const TURRET_KINDS: readonly TurretKind[] = Object.freeze(['sentry', 'gatling']);
export const isTurret = (kind: unknown): kind is TurretKind =>
  typeof kind === 'string' && Object.hasOwn(TURRET_SPECS, kind);
export const TURRET_SPECS: Readonly<Record<TurretKind, TurretSpec>> = {
  sentry: SENTRY,
  gatling: GATLING,
};
export const turretSpec = (kind: TurretKind): TurretSpec => TURRET_SPECS[kind];

/** Turret kinds sold at the Castor (the others are only reached by refitting). */
export const BUYABLE_TURRETS: readonly TurretKind[] = Object.freeze(
  TURRET_KINDS.filter((kind) => TURRET_SPECS[kind].buyable),
);
export const isBuyableTurret = (kind: unknown): boolean =>
  BUYABLE_TURRETS.includes(kind as TurretKind);
/** Variants a turret of this kind can become (empty: nothing left to upgrade). */
export const upgradesOf = (kind: unknown): readonly TurretKind[] =>
  isTurret(kind) ? TURRET_SPECS[kind].upgrades : [];
/**
 * A turret that a player at `p` can refit: standing (not ruined), with a variant left,
 * within the reach of every post (vehicles included, src/mechanics/seating/seat-posts.rules.ts) of its edge.
 */
export function upgradeInReach(
  turret: { kind: string; hp?: number; y?: number; position?: readonly number[] },
  point: { x: number; y: number; z: number } | null | undefined,
): boolean {
  return (
    !!point &&
    !!turret.position &&
    isTurret(turret.kind) &&
    (turret.hp ?? 0) > 0 &&
    upgradesOf(turret.kind).length > 0 &&
    Math.abs(point.y - (turret.y || 0)) < MAP.metres(2) &&
    Math.hypot(point.x - turret.position[0], point.z - turret.position[1]) <
      turretSpec(turret.kind).footprint + MAP.metres(POST_REACH)
  );
}
/** Price of upgrading into `to`: the price of that variant when bought outright. */
export const upgradeCost = (to: TurretKind): number => turretSpec(to).cost;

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
