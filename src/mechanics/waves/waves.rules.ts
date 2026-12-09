import { MAP, INSECT_SCALE, GROUND_FOOT_DEPTH } from '../../common/scale.ts';
import type { Balance } from '../../common/balance.ts';
import { powerTable } from '../swarm/enemy-power.rules.ts';
import { SPECIES_RECIPES, WALKER_TRAITS, crowdOf, enemySizeFactor } from '../../catalog/species.ts';
import type { SpeciesType } from '../../catalog/species.ts';
import type { WaveSpec } from './wave-draw.components.ts';
import { enemyRoutePosition, routeDuration } from './routes.rules.ts';
import type { RouteEnemy } from './routes.rules.ts';
import type { SpeciesStats } from '../swarm/species.components.ts';
import type { Vec3 } from '../../common/types.ts';
import { subtract } from '../../engine/vector.ts';

/** One ENEMY_TYPES entry: the typed-in statistics plus the computed power. */
export type EnemyProfile = Readonly<SpeciesStats & { power: number }>;
/** Live director tuning shared by the roster builders (subset of `Balance`). */
/** The room settings a roster reads (`Balance` lives in `balance.ts`). */
export type RosterBalance = Pick<Balance, 'enemyHP' | 'enemySpeed'>;
/**
 * One roster entry: a species profile copied onto a scheduled, routed enemy.
 * Server, clients and tests share this shape (snapshots carry it as is).
 */
/** A test-room insect: a still dummy, or a live one that flies its route. */
export type DebugEnemyKind = 'dummy' | 'live';
export interface WaveEnemy extends RouteEnemy {
  id: number;
  type: EnemyType;
  name: string;
  hp: number;
  size: number;
  speedMps: number;
  color: string;
  power: number;
  ground?: boolean;
  offspringOnly?: boolean;
  onDeath?: { spawn: string; count: number };
  phase: number;
  /** Departure, in seconds into the wave. */
  spawn: number;
  entryHold: number;
  duration: number;
  travelSpeed: number;
  approach: string;
  routeSeed: number;
  branch: number;
  portalIndex?: number;
  sourceId?: number;
  offspringOf?: number;
  swarmSize?: number;
  /** An insect placed by hand in the test room (src/mechanics/waves/debug-enemies.rules.ts). */
  debug?: DebugEnemyKind;
  debugFlock?: boolean;
  /** Debug-mode dummy (debug-enemies.rules.ts): fixed pose once placed. */
  dummy?: { p: Vec3; dir: Vec3 };
}
/** Sampled authoritative ground pose ([x, z] plane), from ground-creatures. */
export interface GroundPose {
  p: readonly number[];
  dir: readonly number[];
  arrived?: boolean;
}
export interface SwarmPose {
  p: number[];
  dir: number[];
}
interface SwarmSample extends SwarmPose {
  envelope: number;
  authoritative?: boolean;
}

// The statistics of each species, from its recipe (src/catalog/species.ts).
const SPECIES = Object.fromEntries(
  Object.entries(SPECIES_RECIPES).map(([type, recipe]) => [type, recipe.species]),
) as Record<SpeciesType, SpeciesStats>;
/** Species keys, derived from the recipes: adding a species widens every `Record<EnemyType, …>`. */
export type EnemyType = SpeciesType;
// `power` is computed from the statistics (src/mechanics/swarm/enemy-power.rules.ts), never typed in.
// It is the only measure of an enemy: wave budget, soul reward, bin damage.
export const ENEMY_POWER = powerTable(SPECIES);
export const ENEMY_TYPES: Readonly<Record<EnemyType, EnemyProfile>> = Object.freeze(
  Object.fromEntries(
    Object.entries(SPECIES).map(([type, stats]) => [
      type,
      Object.freeze({ ...stats, power: ENEMY_POWER[type] }),
    ]),
  ) as Record<EnemyType, EnemyProfile>,
);
export const isEnemyType = (type: unknown): type is EnemyType =>
  typeof type === 'string' && Object.hasOwn(ENEMY_TYPES, type);
export const enemyPower = (type: string): number => ENEMY_POWER[type];
/** How the director draws each species, from its recipe's `wave` part, in the recipes' order. */
export const WAVE_DRAWS: Readonly<Partial<Record<EnemyType, WaveSpec>>> = Object.freeze(
  Object.fromEntries(
    Object.entries(SPECIES_RECIPES).flatMap(([type, recipe]) =>
      'wave' in recipe && recipe.wave ? [[type, recipe.wave]] : [],
    ),
  ),
);
// Technical bounds prevent anonymous UDP commands from exhausting memory or
// generating an untransportable reliable snapshot. Counts are exact, without
// the regular director's population multiplier.
// Coordinates in the office are metres. Speed is metres travelled across the
// room per second, NOT scaled by insect model dimensions or by route length.
export function enemyTravelSpeed(enemy: { speedMps: number }, roomMultiplier = 1): number {
  const speed = enemy.speedMps * roomMultiplier;
  if (!Number.isFinite(speed) || speed <= 0) throw Error('Vitesse ennemie invalide.');
  return speed;
}
// Append a fresh, deterministic swarm to the active room-local roster.
// Existing enemy indices never change, including their damage and kills.
// No in-game command uses it any more: the tests build exact rosters with it
// (load, routes, heavy impacts). One call represents one flock. Aerial and
// ground species cannot share a physical route, so a mixed call has at most
// one of each.
export function debugSwarmRoster(
  counts: Partial<Record<EnemyType, number>>,
  {
    room,
    wave,
    started,
    now,
    balance,
    firstId,
    revision,
  }: {
    room: string;
    wave: number;
    started: number;
    now: number;
    balance: RosterBalance;
    firstId: number;
    revision: number;
  },
): WaveEnemy[] {
  const roster: WaveEnemy[] = [];
  const elapsed = (now - started) / 1000;
  const seed = hash(room + ':debug:' + wave + ':' + revision);
  const airSeed = hash(seed + ':air');
  const groundSeed = hash(seed + ':ground');
  for (const [type, count] of Object.entries(counts) as [EnemyType, number][]) {
    const profile = ENEMY_TYPES[type];
    const routeSeed = profile.ground ? groundSeed : airSeed;
    const portalIndex = routeSeed % (profile.ground ? 3 : 4);
    const departureWindow = Math.min(2.5, Math.max(0.15, Math.sqrt(count) * 0.08));
    for (let enemyIndex = 0; enemyIndex < count; enemyIndex++) {
      const enemy = {
        id: firstId + roster.length,
        type,
        ...profile,
        hp: profile.hp * balance.enemyHP,
        phase: (enemyIndex * Math.PI * 2) / count,
        spawn: elapsed + (enemyIndex / Math.max(1, count - 1)) * departureWindow,
        entryHold: profile.ground ? 0.4 : 2,
        approach: 'full',
        routeSeed,
        portalIndex,
        branch: routeSeed % 2,
        debugFlock: true,
      } as WaveEnemy;
      enemy.travelSpeed = enemyTravelSpeed(enemy, balance.enemySpeed);
      enemy.entryHold /= balance.enemySpeed;
      enemy.duration = enemy.entryHold + routeDuration(enemy);
      roster.push(enemy);
    }
  }
  return assignFlockSizes(roster);
}
// The wave's population ceiling: 180 of the largest swarm.
const LARGEST_SWARM = Math.max(
  1,
  ...Object.keys(SPECIES_RECIPES).map((type) => crowdOf(type).swarm ?? 1),
);
export const MAX_WAVE_POPULATION = 180 * LARGEST_SWARM;
export const MAX_OFFSPRING_ROSTER = 20000;

// Stable flock size is metadata on the roster, not the live neighbour count.
// The debug group may mix flying species, whereas director swarms group one flocking species.
export function assignFlockSizes<E extends WaveEnemy>(roster: E[]): E[] {
  const sizes = new Map<string, number>();
  const eligible = (enemy: E) => !!crowdOf(enemy.type).flock || enemy.debugFlock;
  const key = (enemy: E) =>
    [
      enemy.routeSeed || 1,
      enemy.branch || 0,
      enemy.portalIndex ?? -1,
      !!enemy.ground,
      !!enemy.debugFlock,
    ].join(':');
  for (const enemy of roster)
    if (eligible(enemy)) {
      const group = key(enemy);
      sizes.set(group, (sizes.get(group) || 0) + 1);
    }
  for (const enemy of roster) if (eligible(enemy)) enemy.swarmSize = sizes.get(key(enemy));
  return roster;
}
/** A stable 32-bit hash of a text (FNV-1a): seeds drawn from a room code and a wave. */
function hash(text: unknown): number {
  let hashValue = 2166136261;
  for (const character of String(text))
    hashValue = Math.imul(hashValue ^ character.charCodeAt(0), 16777619);
  return hashValue >>> 0;
}
/** A wave's power and its insects. */
export interface WavePlan {
  budget: number;
  roster: WaveEnemy[];
}
// Server-only secondary spawn. Immutable IDs, point of death and departure times.
export function spawnOffspring(
  parent: WaveEnemy,
  position: readonly number[],
  time: number,
  balance: RosterBalance,
  firstId: number,
  wave?: number,
  limit = 100,
): WaveEnemy[] {
  const ability = parent.onDeath;
  if (!ability || !isEnemyType(ability.spawn) || limit <= 0) return [];
  const spawn = ability.spawn;
  const profile = ENEMY_TYPES[spawn];
  const count = Math.min(ability.count, limit);
  const origin = [position[0], 0.0007, position[2]];
  const routeSeed = hash(parent.routeSeed + ':brood:' + parent.id);
  const children = Array.from({ length: count }, (_, childIndex) => {
    const draft = {
      ...profile,
      type: spawn,
      id: firstId + childIndex,
      sourceId: parent.id,
      offspringOf: parent.id,
      hp: profile.hp * balance.enemyHP,
      spawnPoint: origin,
      routeSeed,
      branch: parent.branch,
      portalIndex: -1,
      approach: 'brood',
      phase: (childIndex * Math.PI * 2) / count,
      spawn: time + childIndex * 0.02,
      entryHold: 0.15 / balance.enemySpeed,
    };
    // Same key order as a literal followed by two assignments.
    const child: WaveEnemy = Object.assign(draft, {
      travelSpeed: enemyTravelSpeed(draft, balance.enemySpeed),
      duration: 0,
    });
    child.duration = child.entryHold + routeDuration(child);
    return child;
  });
  return assignFlockSizes(children);
}
export type EntryStatus = 'pending' | 'arrived' | 'entry' | 'in-flight';
export function entryStatus(
  enemy: { spawn: number; duration: number; entryHold?: number },
  time: number,
): EntryStatus {
  const age = time - enemy.spawn;
  return age < 0
    ? 'pending'
    : age >= enemy.duration
      ? 'arrived'
      : age <= (enemy.entryHold || 0)
        ? 'entry'
        : 'in-flight';
}
// Procedural midge offsets are independent of flock membership and frame history.
function unitHash(id: number, seed: number): number {
  let hashValue = Math.imul((id + 1) ^ (seed >>> 0), 0x9e3779b1) >>> 0;
  hashValue ^= hashValue >>> 16;
  hashValue = Math.imul(hashValue, 0x7feb352d) >>> 0;
  hashValue ^= hashValue >>> 15;
  hashValue = Math.imul(hashValue, 0x846ca68b) >>> 0;
  return ((hashValue ^ (hashValue >>> 16)) >>> 0) / 4294967296;
}
// Extent depends on population; individual local motion does NOT.
// At most 20x the base radius for aerial groups, 8x for ground movement.
export function swarmSpread(enemy: { ground?: boolean; swarmSize?: number }): number {
  return Math.min(enemy.ground ? 8 : 20, Math.max(0.45, Math.sqrt((enemy.swarmSize || 1) / 5)));
}
// Legacy route-only fallback (before an authoritative ground pose):
// Ground creatures of one pack walk side by side in a few lanes across their
// path, so that members leaving the same portal never stand on one another.
// Display and hit position only: the simulated path is unchanged. Ribbons stay
// narrower than the 2.5 cm route clearance around furniture.
/** Fields read by the lane helpers (a roster entry or a debug placement). */
export interface LaneEnemy extends RouteEnemy {
  type: string;
  id?: number;
  size?: number;
  branch?: number;
}
function groundLaneGeometry(enemy: LaneEnemy): { lanes: number; spacing: number; offset: number } {
  const lanes = WALKER_TRAITS[enemy.type as EnemyType]?.lanes || 1,
    id = enemy.id ?? 0,
    radius = INSECT_SCALE * (enemy.size ?? 1) * enemySizeFactor(enemy.type) * 0.9,
    spacing = radius * 1.2,
    lane = ((id % lanes) + lanes) % lanes;
  // A little jitter keeps the columns from looking ruled.
  return {
    lanes,
    spacing,
    offset: (lane - (lanes - 1) / 2 + (unitHash(id, 5) - 0.5) * 0.3) * spacing,
  };
}
export function groundLaneOffset(enemy: LaneEnemy): number {
  const geometry = groundLaneGeometry(enemy);
  return geometry.lanes < 2 ? 0 : geometry.offset;
}
// Sideways displacement of a lane across the path: perpendicular to `direction`,
// oriented once per route so that, at the portal, the ribbon lies on the outer
// side of the wall (creatures appear from inside it) and then recentres over
// the first metres, so nobody is drawn inside the room before leaving it.
const portalSides = new Map<string, number>();
export function groundLaneDisplacement(
  enemy: LaneEnemy,
  direction: readonly number[],
  progress: number,
): [number, number] {
  const { lanes, spacing, offset } = groundLaneGeometry(enemy);
  if (lanes < 2) return [0, 0];
  const key = [enemy.routeSeed, enemy.portalIndex, enemy.branch, enemy.approach].join(':');
  let sign = portalSides.get(key);
  if (sign === undefined) {
    const start = enemyRoutePosition(enemy, 0),
      ahead = enemyRoutePosition(enemy, 0.002),
      onZWall = 3.45 - Math.abs(start[2]) < 4 - Math.abs(start[0]),
      outward = onZWall ? [0, Math.sign(start[2]) || 1] : [Math.sign(start[0]) || 1, 0],
      // Perpendicular of the first path segment, turned to face outward.
      perpendicular = [ahead[2] - start[2], -(ahead[0] - start[0])],
      alignment = perpendicular[0] * outward[0] + perpendicular[1] * outward[1];
    sign = alignment < 0 ? -1 : 1;
    if (portalSides.size > 512) portalSides.clear();
    portalSides.set(key, sign);
  }
  const spread = Math.max(0, Math.min(1, progress * 120)),
    along = offset + ((lanes - 1) / 2) * spacing * (1 - spread);
  return [direction[1] * sign * along, -direction[0] * sign * along];
}
export function flockDisplacement(
  enemy: { id?: number; routeSeed?: number; ground?: boolean; swarmSize?: number },
  time: number,
  envelope = 1,
): Vec3 {
  const id = enemy.id ?? 0;
  const seed = enemy.routeSeed || 1;
  const angle = unitHash(id, seed) * Math.PI * 2;
  const spread = swarmSpread(enemy);
  const radius = MAP.metres(4) * spread * Math.sqrt(unitHash(id + 7, seed)) * envelope;
  const vertical = (unitHash(id + 17, seed) - 0.5) * MAP.metres(5) * spread * envelope;
  // Only this small oscillation changes position over time. Its amplitude and
  // frequency are independent of the number of insects in the flock.
  const frequency = 0.14 + unitHash(id + 41, seed) * 0.16;
  const flutter = MAP.metres(1.5) * envelope;
  return [
    Math.cos(angle) * radius + Math.cos(angle + time * frequency) * flutter,
    vertical + Math.sin(time * 0.9 + id * 0.37) * MAP.metres(0.75) * envelope,
    Math.sin(angle) * radius + Math.sin(angle + time * frequency) * flutter,
  ];
}

// Bounded, deterministic flock flow inspired by Reynolds' separation/cohesion/
// alignment rules. No frame-history dependency: late joiners see the same flock.
// The route guides each cluster; local steering offsets cannot skip the bin.
// A sampled ground pose can be provided instead of a static snapshot map.
export type GroundAgents =
  | ((id: number) => GroundPose | null | undefined)
  | ReadonlyMap<number, GroundPose>
  | Readonly<Record<number, GroundPose | null | undefined>>
  | null;
export function swarmFrame(
  roster: readonly WaveEnemy[],
  time: number,
  groundAgents: GroundAgents = null,
): (SwarmPose | null)[] {
  const groundAt = (id: number) => {
    if (typeof groundAgents === 'function') return groundAgents(id);
    if (groundAgents instanceof Map) return groundAgents.get(id);
    return (groundAgents as Readonly<Record<number, GroundPose | null | undefined>> | null)?.[id];
  };
  const samples = roster.map((enemy): SwarmSample | null => {
    // Debug-mode dummy (debug-enemies.rules.ts): fixed pose from its placement on.
    if (enemy.dummy)
      return time < enemy.spawn
        ? null
        : { p: [...enemy.dummy.p], dir: [...enemy.dummy.dir], envelope: 1, authoritative: true };
    const ground = enemy.ground && groundAt(enemy.id);
    if (ground) {
      if (ground.arrived) return null;
      const lift = INSECT_SCALE * enemy.size * enemySizeFactor(enemy.type) * GROUND_FOOT_DEPTH;
      return {
        p: [ground.p[0], 0.0007 + lift, ground.p[1]],
        dir: [ground.dir[0], 0, ground.dir[1]],
        envelope: 1,
        authoritative: true,
      };
    }
    const age = time - enemy.spawn;
    if (age < 0 || age >= enemy.duration) return null;
    const hold = enemy.entryHold || 0;
    const progress = Math.max(0, age - hold) / Math.max(0.001, enemy.duration - hold);
    if (progress < 0 || progress >= 1) return null;
    const position = enemyRoutePosition(enemy, progress),
      next = enemyRoutePosition(enemy, Math.min(1, progress + 0.0001));
    // Ground meshes extend below their origin: lift both path samples equally
    // so their feet clear the support without corrupting the movement tangent.
    if (enemy.ground) {
      const lift = INSECT_SCALE * enemy.size * enemySizeFactor(enemy.type) * GROUND_FOOT_DEPTH;
      position[1] += lift;
      next[1] += lift;
    }
    const tangent = subtract(next, position),
      length = Math.hypot(...tangent) || 1,
      envelope = Math.min(1, progress * 30, (1 - progress) * 30),
      // A size-scaled fade duration limits expansion/retreat velocity, even
      // at the start and end of a very large flock's journey.
      fadeSeconds = Math.max(0.6, swarmSpread(enemy) * 0.6),
      flockEnvelope = Math.max(
        0,
        Math.min(1, (age - hold) / fadeSeconds, (enemy.duration - age) / fadeSeconds),
      ),
      phase = enemy.phase,
      amplitude = MAP.metres(enemy.ground ? 1.5 : 4) * envelope;
    if (enemy.ground) {
      const [dx, dz] = groundLaneDisplacement(
        enemy,
        [tangent[0] / length, tangent[2] / length],
        progress,
      );
      position[0] += dx;
      position[2] += dz;
    }
    for (let axis = 0; axis < 3; axis++)
      if (!enemy.ground || axis !== 1)
        position[axis] +=
          amplitude *
          (Math.sin(time * (0.75 + axis * 0.17) + phase + axis * 2) * 0.65 +
            Math.sin(time * 0.23 + phase * 2 + axis) * 0.35);
    const crowd = crowdOf(enemy.type);
    if (crowd.flock || enemy.debugFlock) {
      const offset = flockDisplacement(enemy, time, flockEnvelope);
      for (let axis = 0; axis < 3; axis++)
        if (!enemy.ground || axis !== 1) position[axis] += offset[axis];
    }
    if (crowd.dodges) {
      // Local dodges remain erratic without dominating the travel speed.
      position[0] += MAP.metres(5) * envelope * Math.sin(time * 2.4 + phase * 3);
      position[1] += MAP.metres(3) * envelope * Math.sin(time * 1.9 + phase * 2);
      position[2] += MAP.metres(4) * envelope * Math.cos(time * 2.7 + phase * 5);
    }
    return { p: position, dir: tangent.map((component) => component / length), envelope };
  });
  // A spatial grid keeps fivefold populations from multiplying global pair scans.
  const radius = MAP.metres(24),
    buckets = new Map<string, number[]>();
  const cell = (point: readonly number[]) =>
    point.map((coordinate) => Math.floor(coordinate / radius));
  for (let sampleIndex = 0; sampleIndex < samples.length; sampleIndex++) {
    if (
      !samples[sampleIndex] ||
      crowdOf(roster[sampleIndex].type).flock ||
      crowdOf(roster[sampleIndex].type).dodges ||
      roster[sampleIndex].debugFlock
    )
      continue;
    const key = cell(samples[sampleIndex]!.p).join(':');
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(sampleIndex);
  }
  return samples.map((sample, sampleIndex) => {
    if (!sample) return null;
    if (
      sample.authoritative ||
      crowdOf(roster[sampleIndex].type).swarm ||
      roster[sampleIndex].debugFlock
    )
      return { p: sample.p, dir: sample.dir };
    const correction = [0, 0, 0];
    let neighbours = 0;
    const [cx, cy, cz] = cell(sample.p),
      candidates: number[] = [];
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++)
          candidates.push(...(buckets.get([cx + dx, cy + dy, cz + dz].join(':')) || []));
    // Preserve summation order across clients and relative to the former scan.
    candidates.sort((first, second) => first - second);
    for (const candidate of candidates) {
      const other = samples[candidate];
      if (!other || candidate === sampleIndex) continue;
      const delta = subtract(sample.p, other.p),
        distance = Math.hypot(...delta);
      if (distance > MAP.metres(24) || distance < 1e-9) continue;
      neighbours++;
      for (let axis = 0; axis < 3; axis++) {
        correction[axis] +=
          -delta[axis] * 0.035 + (other.dir[axis] - sample.dir[axis]) * MAP.metres(0.15);
        if (distance < MAP.metres(2.8))
          correction[axis] += (delta[axis] / distance) * (MAP.metres(2.8) - distance) * 0.7;
      }
    }
    const norm = Math.hypot(...correction),
      limit = MAP.metres(2) * sample.envelope,
      factor = norm > limit ? limit / norm : 1;
    return {
      p: sample.p.map(
        (coordinate, axis) =>
          coordinate +
          (roster[sampleIndex].ground && axis === 1 ? 0 : correction[axis] * factor) /
            Math.max(1, Math.sqrt(neighbours)),
      ),
      dir: sample.dir,
    };
  });
}
