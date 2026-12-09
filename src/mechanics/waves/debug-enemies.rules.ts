// Debug mode (« Debug : ON ») enemies placed from the shop (P): one per order,
// appended to the running wave's roster like a spider's brood, so every weapon,
// turret and hit test treats them as ordinary enemies.
//  - « dummy » (mannequin): stands still at the aimed point, animated in place,
//    never dies (huge HP), keeps the wave open until the dummies are removed;
//  - « live » (ennemi réel): normal HP, speed and route to the bin. Walkers
//    path-find from the floor below the aimed point; flyers fly straight to the
//    nearest point of a vent's usual corridor, then follow it (routes.js).
import { enemySizeFactor } from '../../catalog/species.ts';
import { ENEMY_TYPES, assignFlockSizes, enemyTravelSpeed } from './waves.rules.ts';
import { routeDuration } from './routes.rules.ts';
import type { DebugEnemyKind, WaveEnemy } from './waves.rules.ts';
import { GROUND_BOUNDS } from '../ground-walk/ground-navigation.rules.ts';
import { GROUND_FOOT_DEPTH, INSECT_SCALE } from '../../common/scale.ts';
import type { EnemyType, Vec3 } from '../../common/types.ts';
import { clamp } from '../../engine/clamp.ts';

export const DEBUG_ENEMY_KINDS: readonly DebugEnemyKind[] = Object.freeze(['dummy', 'live']);
/** Shop order of the debug columns: every species, ground then air, in the recipes' order. */
export const DEBUG_ENEMY_TYPES: readonly EnemyType[] = Object.freeze(
  (Object.keys(ENEMY_TYPES) as EnemyType[]).sort(
    (first, second) => Number(!ENEMY_TYPES[first].ground) - Number(!ENEMY_TYPES[second].ground),
  ),
);
/** Finite (JSON-safe) values: no hit reaches it, no route outlasts it. */
export const DUMMY_HP = 1e9;
export const DUMMY_DURATION = 1e9;
/** Highest point accepted for a placement (office ceiling with margin). */
export const DEBUG_CEILING = 3;
/** Rounding slack around the room: a floor hit can land a hair below y = 0, a
 *  wall-side hit just outside the walkable bounds; such points are clamped in. */
export const DEBUG_SLACK = 0.1;

export interface DebugPlacement {
  kind: DebugEnemyKind;
  type: EnemyType;
  /** Aimed point: on a surface for walkers, in the air for flyers. */
  p: Vec3;
  /** Horizontal facing [x, z] of a dummy. */
  dir: [number, number];
}
interface Balance {
  enemyHP: number;
  enemySpeed: number;
}
/** A roster entry (waves.rules.ts) tagged with how the debug tool placed it. */

const fail = (message: string): never => {
  throw new Error(message);
};
const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

// Network input → placement, or a French error for the player.
export function debugPlacement(body: unknown): DebugPlacement {
  const fields = (body || {}) as Record<string, unknown>;
  if (!DEBUG_ENEMY_KINDS.includes(fields.kind as DebugEnemyKind)) fail('Type de pose invalide.');
  if (!DEBUG_ENEMY_TYPES.includes(fields.type as EnemyType)) fail('Espèce invalide.');
  const position = fields.p as unknown[],
    direction = (fields.dir ?? [0, 1]) as unknown[];
  if (!Array.isArray(position) || position.length !== 3 || !position.every(finite))
    fail('Position invalide.');
  if (!Array.isArray(direction) || direction.length !== 2 || !direction.every(finite))
    fail('Direction invalide.');
  const [x, y, z] = position as Vec3;
  const [minX, minZ, maxX, maxZ] = GROUND_BOUNDS;
  const slack = DEBUG_SLACK;
  if (
    x < minX - slack ||
    x > maxX + slack ||
    z < minZ - slack ||
    z > maxZ + slack ||
    y < -slack ||
    y > DEBUG_CEILING
  )
    fail('Visez un point dans la pièce.');
  const [dx, dz] = direction as [number, number];
  const length = Math.hypot(dx, dz);
  return {
    kind: fields.kind as DebugEnemyKind,
    type: fields.type as EnemyType,
    p: [clamp(x, minX, maxX), Math.max(0, y), clamp(z, minZ, maxZ)],
    dir: length > 1e-6 ? [dx / length, dz / length] : [0, 1],
  };
}

// Height of a walker's origin standing on a support at `y` (as swarmFrame lifts it).
export function standingHeight(type: EnemyType, size: number, y: number): number {
  return y + 0.0007 + INSECT_SCALE * size * enemySizeFactor(type) * GROUND_FOOT_DEPTH;
}

// Roster entry for one placement, departing at `time` (seconds into the wave).
export function debugEnemy(
  placement: DebugPlacement,
  { id, time, balance, seq }: { id: number; time: number; balance: Balance; seq: number },
): WaveEnemy {
  const { kind, type, p: position, dir } = placement;
  const profile = ENEMY_TYPES[type];
  // Own route seed: a placed midge is its own swarm of one.
  const routeSeed = (Math.imul(seq + 1, 0x9e3779b1) ^ 0x5bd1e995) >>> 0 || 1;
  const enemy = {
    ...profile,
    type,
    id,
    debug: kind,
    routeSeed,
    branch: 0,
    portalIndex: -1,
    approach: 'debug',
    phase: ((seq * 2.399963) % (Math.PI * 2)) as number,
    spawn: time,
  } as WaveEnemy;
  if (kind === 'dummy') {
    const y = profile.ground ? standingHeight(type, profile.size, position[1]) : position[1];
    Object.assign(enemy, {
      hp: DUMMY_HP,
      dummy: { p: [position[0], y, position[2]], dir: [dir[0], 0, dir[1]] },
      entryHold: 0,
      duration: DUMMY_DURATION,
      travelSpeed: profile.speedMps,
    });
    return enemy;
  }
  Object.assign(enemy, {
    hp: profile.hp * balance.enemyHP,
    entryHold: (profile.ground ? 0.15 : 0.3) / balance.enemySpeed,
    ...(profile.ground
      ? { spawnPoint: [position[0], 0.0007, position[2]] }
      : { airStart: [...position] }),
  });
  enemy.travelSpeed = enemyTravelSpeed(enemy, balance.enemySpeed);
  enemy.duration = enemy.entryHold + routeDuration(enemy);
  return enemy;
}

// Append one placed enemy to a running roster; returns its index.
export function appendDebugEnemy(
  roster: WaveEnemy[],
  placement: DebugPlacement,
  context: { time: number; balance: Balance; seq: number },
): number {
  const id = roster.length;
  roster.push(debugEnemy(placement, { ...context, id }));
  assignFlockSizes(roster);
  return id;
}

// Indices of the dummies still standing.
export function standingDummies(
  roster: readonly WaveEnemy[],
  kills: ReadonlySet<number>,
): number[] {
  const out: number[] = [];
  roster.forEach((enemy, enemyIndex) => {
    if (enemy.dummy && !kills.has(enemyIndex)) out.push(enemyIndex);
  });
  return out;
}
