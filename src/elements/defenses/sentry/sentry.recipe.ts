import { AUTO_TURRET_RANGE } from '../../../mechanics/auto-turret/auto-turret.rules.ts';
import type { TurretKind, TurretSpec } from '../../../catalog/turrets.ts';

// The T-01 automatic turret, server-owned: each accepted round costs one cartridge. Sold at the
// Castor, it can be refitted into a Gatling.
export const SENTRY = Object.freeze({
  name: 'Tourelle auto',
  cost: 5,
  hp: 150,
  ammo: 180,
  range: AUTO_TURRET_RANGE,
  intervalMs: 500,
  damage: 60,
  // Shared by every automatic turret kind (T-01 and Gatling together).
  maxPerRoom: 12,
  // Ground footprint radius used for placement spacing (scaled T-01, #110).
  footprint: 0.02,
  // One round, then wait: its historic cadence.
  exactCadence: false,
  upgrades: Object.freeze(['gatling'] as TurretKind[]),
  buyable: true,
}) satisfies TurretSpec;
