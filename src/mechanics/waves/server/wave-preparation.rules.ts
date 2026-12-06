import { randomInt } from 'node:crypto';
import { ENEMY_TYPES, ENEMY_UNLOCK_WAVE, MAX_WAVE_POPULATION } from '../waves.rules.ts';
import { routeDuration } from '../routes.rules.ts';
import { scaleRoster, DEFAULT_BALANCE } from '../../../common/balance.ts';
import type { Balance } from '../../../common/balance.ts';
import type { EnemyProfile, EnemyType, WaveEnemy } from '../waves.rules.ts';
import type { PreparedGroup } from '../preparation.components.ts';

/** Integer draw in [0, max): `crypto.randomInt` by default, seeded in tests. */
export type Draw = (max: number) => number;
interface PackSize {
  min: number;
  max: number;
  /** Most packs of that species in one wave (swarms only). */
  groups?: number;
}
interface PackRoute {
  portalIndex: number;
  routeSeed: number;
  branch: number;
}
interface Pack extends PackRoute {
  type: EnemyType;
  count: number;
  spawn: number;
  boost?: number;
}
/** A roster member with the index of its pack (members of a pack are contiguous). */
export type PreparedEnemy = WaveEnemy & { group: number };
/** The roster fields an announced group is made of. */
type ForecastEnemy = Pick<
  WaveEnemy,
  'type' | 'portalIndex' | 'routeSeed' | 'approach' | 'ground' | 'spawn'
> & {
  branch?: unknown;
  group?: number;
};

const unlock = ENEMY_UNLOCK_WAVE;

// Wave budget in power: W(n) = W(1) × g^(n − 1), times N^exponent for N players.
// No ceiling: defeat is meant to be unavoidable. It never depends on money earned.
export function directorBudget(
  wave: number,
  players = 1,
  balance: Pick<Balance, 'firstWavePower' | 'waveGrowth' | 'playerExponent'> = DEFAULT_BALANCE,
): number {
  const playerCount = Math.max(1, Math.floor(players) || 1);
  return (
    balance.firstWavePower *
    balance.waveGrowth ** (Math.max(1, wave) - 1) *
    playerCount ** balance.playerExponent
  );
}

// Pack sizes: cheap insects come in big swarms (never nearly alone), and the
// bigger and stronger a species is, the more it walks alone. Sizes grow with
// the wave budget, from `min` on the first wave to `max` at a reference power of 2 400.
export const PACKS: Readonly<Partial<Record<EnemyType, PackSize>>> = Object.freeze({
  midge: { min: 20, max: 400, groups: 3 },
  ant: { min: 8, max: 200, groups: 2 },
  mosquito: { min: 6, max: 60, groups: 2 },
  roach: { min: 2, max: 8 },
  guard: { min: 1, max: 4 },
  brute: { min: 1, max: 2 },
  spider: { min: 1, max: 1 },
  rat: { min: 1, max: 1 },
});
// Flyers wait two seconds at their entrance. Ground creatures only wait briefly
// there, since a pack queuing at a portal would all stand on the same spot; they
// appear just before leaving, one after the other, at the same overall pace.
const PORTAL_HOLD = 2,
  GROUND_HOLD = 0.4;
const holdFor = (profile: EnemyProfile): number => (profile.ground ? GROUND_HOLD : PORTAL_HOLD);
const SWARM_TYPES: ReadonlySet<string> = new Set(['ant', 'midge', 'mosquito']);
// Only crowds share an entrance and a path; strong species each walk their own.
const SHARED_ROUTE: ReadonlySet<string> = new Set(['ant', 'midge', 'mosquito']);

export function packSize(type: EnemyType, budget: number, draw: Draw = randomInt): number {
  const { min, max } = PACKS[type]!;
  const progress = Math.min(
    1,
    Math.max(0, Math.log(Math.max(1, budget / 32)) / Math.log(2400 / 32)),
  );
  const target = (min + (max - min) * progress) * (0.75 + draw(501) / 1000);
  return Math.max(min, Math.min(max, Math.round(target)));
}

// Seconds between two members leaving a portal; local soft avoidance spreads
// ground creatures after emergence. Big swarms leave faster.
export function memberGap(type: EnemyType, count: number): number {
  const gaps: Partial<Record<EnemyType, [number, number]>> = {
    ant: [0.04, 0.09],
    midge: [0.003, 0.01],
    mosquito: [0.01, 0.02],
  };
  const [lowest, highest] = gaps[type] || [0.1, 0.1 * Math.max(1, ENEMY_TYPES[type].power / 4)];
  return Math.max(lowest, Math.min(highest, 8 / Math.max(1, count)));
}

export function prepareRoster(
  wave: number,
  balance: Balance,
  draw: Draw = randomInt,
  players = 1,
): { budget: number; roster: PreparedEnemy[] } {
  const difficulty = 1 + Math.round((wave - 1) * balance.progression);
  const budget = directorBudget(difficulty, players, balance);
  // No unlock wave: a species is drawn whenever its power fits what is left of the budget.
  const types = Object.keys(unlock) as EnemyType[];
  const maxPower = Math.max(...types.map((type) => ENEMY_TYPES[type].power));
  // Phase 1: plan packs. Few, large packs on shared routes keep a wave compact.
  const packs: Pack[] = [],
    routes = new Map<EnemyType, PackRoute>();
  let remaining = budget,
    planned = 0,
    spawn = 0;
  function pack(type: EnemyType, count: number, at: number): void {
    const profile = ENEMY_TYPES[type];
    let route = routes.get(type);
    // Packs of one species mostly follow the same entrance and path.
    if (!route || !SHARED_ROUTE.has(type) || draw(4) === 0) {
      route = {
        portalIndex: draw(profile.ground ? 3 : 4),
        routeSeed: 1 + draw(0x7fffffff),
        branch: draw(2),
      };
      routes.set(type, route);
    }
    packs.push({ type, count, spawn: at, ...route });
    remaining -= profile.power * count;
    planned += count;
  }
  const grow = (type: EnemyType, count: number): void => {
    // Small remainders of a swarm species join an existing pack of that species.
    const target = packs.findLast((pack) => pack.type === type)!;
    target.count += count;
    remaining -= ENEMY_TYPES[type].power * count;
    planned += count;
  };
  // Opening packs take a share of the budget each, never less than a real swarm.
  const opening = (type: EnemyType, share: number): number =>
    Math.max(
      1,
      Math.min(
        packSize(type, budget, draw),
        Math.max(PACKS[type]!.min, Math.floor((budget * share) / ENEMY_TYPES[type].power)),
        Math.floor(remaining / ENEMY_TYPES[type].power),
      ),
    );
  const full = new Set<EnemyType>();
  pack('ant', opening('ant', 0.25), 0);
  pack('midge', opening('midge', 0.35), 1 + draw(2));
  while (remaining > 0) {
    const slots = MAX_WAVE_POPULATION - planned;
    // Population ceiling (technical bound): no ceiling on power, so the rest
    // becomes one colossus, a pack of the strongest species with boosted HP.
    if (slots <= 0) break;
    // Reserve room for the most expensive species and a remainder of single-point insects.
    // Whole slots only: powers are fractional but a count never is.
    const spare = slots - Math.floor(remaining / maxPower) - Math.ceil(maxPower);
    const eligible = types.filter(
      (type) => ENEMY_TYPES[type].power <= remaining && !full.has(type),
    );
    // Powers are fractional: stop once the remainder cannot buy the weakest species.
    if (!eligible.length) break;
    const open = eligible.filter(
      (type) =>
        !PACKS[type]!.groups ||
        packs.filter((pack) => pack.type === type).length < PACKS[type]!.groups!,
    );
    const choices = open.length ? open : eligible;
    let type: EnemyType;
    if (spare > 0) {
      // Stronger species are drawn more often as the budget grows.
      const weights = choices.map((choice) => ENEMY_TYPES[choice].power ** 0.5);
      let roll = (draw(1000) / 1000) * weights.reduce((total, weight) => total + weight, 0);
      type =
        choices.find((choice, choiceIndex) => (roll -= weights[choiceIndex]) < 0) ||
        choices.at(-1)!;
    } else
      type = eligible.reduce((strongest, candidate) =>
        ENEMY_TYPES[strongest].power >= ENEMY_TYPES[candidate].power ? strongest : candidate,
      );
    const cost = ENEMY_TYPES[type].power;
    const count = Math.min(
      Math.floor(remaining / cost),
      Math.max(1, spare > 0 ? spare : slots),
      packSize(type, budget, draw),
    );
    if (
      SWARM_TYPES.has(type) &&
      count < PACKS[type]!.min &&
      packs.some((pack) => pack.type === type)
    ) {
      // A swarm never outgrows its maximum: that species is done for this wave.
      if (packs.findLast((pack) => pack.type === type)!.count + count > PACKS[type]!.max)
        full.add(type);
      else grow(type, count);
      continue;
    }
    // Single strong enemies arrive in bunches, packs one after the other.
    spawn += count === 1 ? (draw(3) === 0 ? 1 : 0) : draw(2) === 0 ? 0 : 1 + draw(3);
    pack(type, count, spawn);
  }
  const top = types.reduce((strongest, candidate) =>
    ENEMY_TYPES[strongest].power >= ENEMY_TYPES[candidate].power ? strongest : candidate,
  );
  // Whatever is left but could not be bought (population ceiling, or a swarm at its
  // maximum) boosts the colossus: a pack of the strongest species present.
  const weakest = Math.min(...types.map((type) => ENEMY_TYPES[type].power));
  if (remaining >= ENEMY_TYPES[top].power) {
    if (!packs.some((pack) => pack.type === top)) pack(top, 1, spawn);
  }
  if (remaining > 0 && (remaining >= weakest || MAX_WAVE_POPULATION - planned <= 0)) {
    const strongest = packs.reduce((best, candidate) =>
      ENEMY_TYPES[best.type].power >= ENEMY_TYPES[candidate.type].power ? best : candidate,
    );
    const colossus = packs.findLast((pack) => pack.type === strongest.type)!;
    colossus.boost = 1 + remaining / (colossus.count * ENEMY_TYPES[colossus.type].power);
    remaining = 0;
  }
  // Phase 2: members of a pack are contiguous, so ids follow pack order.
  const roster: PreparedEnemy[] = [];
  packs.forEach((pack, group) => {
    const profile = ENEMY_TYPES[pack.type];
    const draft = {
      type: pack.type,
      ...profile,
      hp: profile.hp * (pack.boost || 1),
      power: profile.power * (pack.boost || 1),
      group,
      portalIndex: pack.portalIndex,
      routeSeed: pack.routeSeed,
      branch: pack.branch,
      approach: 'full',
      spawn: pack.spawn,
      entryHold: holdFor(profile),
      travelSpeed: profile.speedMps,
    };
    const base = Object.assign(draft, { duration: draft.entryHold + routeDuration(draft) });
    for (let member = 0; member < pack.count; member++) {
      const id = roster.length;
      roster.push({
        ...base,
        id,
        sourceId: id,
        phase: ((member + draw(1000) / 1000) * Math.PI * 2) / pack.count,
      });
    }
  });
  const scaled = scaleRoster({ budget, roster }, balance);
  // Copies added by room population join their announced pack; members leave
  // the portal one after the other so that none starts on top of another.
  const sizes = new Map<number, number>(),
    started = new Map<number, number>();
  for (const enemy of scaled.roster) sizes.set(enemy.group, (sizes.get(enemy.group) || 0) + 1);
  for (const enemy of scaled.roster) {
    const index = started.get(enemy.group) || 0;
    started.set(enemy.group, index + 1);
    enemy.spawn =
      packs[enemy.group].spawn +
      (enemy.ground ? PORTAL_HOLD - GROUND_HOLD : 0) +
      index * memberGap(enemy.type, sizes.get(enemy.group)!);
  }
  scaled.budget = scaled.roster.reduce((sum, enemy) => sum + enemy.power, 0);
  return scaled;
}

export function forecast(roster: readonly ForecastEnemy[]): PreparedGroup[] {
  const groups = new Map<unknown, PreparedGroup>();
  for (const enemy of roster) {
    // A prepared insect always has its portal; a hand-made roster (tests) may omit it.
    const { type, portalIndex = 0, routeSeed, branch, approach, ground = false, spawn } = enemy;
    const key = enemy.group ?? [type, portalIndex, routeSeed, branch, spawn].join(':');
    if (!groups.has(key))
      groups.set(key, { type, portalIndex, routeSeed, branch, approach, ground, spawn, count: 0 });
    const group = groups.get(key)!;
    group.count++;
    group.spawn = Math.min(group.spawn, spawn);
  }
  return [...groups.values()].sort((first, second) => first.spawn - second.spawn);
}
