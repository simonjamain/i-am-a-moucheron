import { MAP } from '../common/scale.ts';
import { SENTRY } from '../elements/defenses/sentry/sentry.recipe.ts';
import { GATLING } from '../elements/defenses/gatling/gatling.recipe.ts';
import type { TurretSpec } from '../mechanics/auto-turret/auto-turret.rules.ts';
import { POST_REACH } from '../mechanics/seating/seat-posts.rules.ts';

export type TurretKind = 'sentry' | 'gatling';
export const TURRET_KINDS: readonly TurretKind[] = Object.freeze(['sentry', 'gatling']);
export const isTurret = (kind: unknown): kind is TurretKind =>
  typeof kind === 'string' && Object.hasOwn(TURRET_SPECS, kind);
export const TURRET_SPECS: Readonly<Record<TurretKind, TurretSpec>> = {
  sentry: SENTRY,
  gatling: GATLING,
};
export const turretSpec = (kind: TurretKind): TurretSpec => TURRET_SPECS[kind];
/** Variants a turret of this kind can become (empty: nothing left to upgrade). */
export const upgradesOf = (kind: unknown): readonly TurretKind[] =>
  isTurret(kind) ? TURRET_SPECS[kind].upgrades.filter(isTurret) : [];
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
