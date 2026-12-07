import { AUTO_TURRET_RANGE } from '../../../mechanics/auto-turret/auto-turret.rules.ts';
import type { TurretKind, TurretSpec } from '../../../catalog/turrets.ts';
import type { BuildableRecipe } from '../../../mechanics/buildable/buildable.components.ts';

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
  // Ground footprint radius used for placement spacing (scaled T-01, #110).
  footprint: 0.02,
  // One round, then wait: its historic cadence.
  exactCadence: false,
  upgrades: Object.freeze(['gatling'] as TurretKind[]),
  // Sold at the Castor; at most 12 automatic turrets stand, T-01 and Gatling together.
  build: {
    castor: {
      max: 12,
      sharedWith: ['gatling'],
      away: 'Cette tourelle se construit depuis le Castor.',
      full: 'Nombre maximal de tourelles atteint.',
    },
    airdrop: {},
  },
}) satisfies TurretSpec & BuildableRecipe;
