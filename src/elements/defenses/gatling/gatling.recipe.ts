import { AUTO_TURRET_RANGE } from '../../../mechanics/auto-turret/auto-turret.rules.ts';
import type { TurretKind, TurretSpec } from '../../../catalog/turrets.ts';

// The Gatling automatic turret: same behaviour and range as the T-01, 12 rounds/s from a
// 1000-round belt. Only reached by refitting a T-01.
export const GATLING = Object.freeze({
  name: 'Tourelle auto Gatling',
  cost: 25,
  hp: 150,
  ammo: 1000,
  range: AUTO_TURRET_RANGE,
  intervalMs: 1000 / 12,
  damage: 30,
  footprint: 0.02,
  // An exact schedule, so that its 12 rounds/s survive the coarse server tick (a tick may owe
  // several rounds, sent as one burst effect that the client spreads over time).
  exactCadence: true,
  upgrades: Object.freeze([] as TurretKind[]),
}) satisfies TurretSpec;
