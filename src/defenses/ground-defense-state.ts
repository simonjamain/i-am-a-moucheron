import { WALL_SEGMENT, WALL_SEGMENT_PRICE, HALF_BRICK, wallLength } from './brick-rules.ts';
import { SENTRY, isTurret, turretSpec, upgradesOf, upgradeCost } from './ground-sentry.ts';
import type { TurretKind } from './ground-sentry.ts';
import { FORTIFICATIONS, isFortification } from './ground-fortifications.ts';
import { onFloor, levelOf, FLOOR_LEVEL } from '../economy/airdrop.ts';
import {
  splitBarricade,
  buildGroundFlow,
  distanceToSegment,
  STICKY_WIDTH,
  GROUND_BOUNDS,
  groundGoal,
  GROUND_CELL,
  groundStaticObstacles,
} from './ground-defense.ts';
import type { GroundPoint } from './ground-defense.ts';
export { GROUND_BOUNDS, groundGoal, GROUND_CELL };

/**
 * One ground construction as snapshots send it (wall piece, tape, sugar, turret,
 * fortification). Fields depend on the kind. On the server, it is a view of the structure's
 * entity (src/defenses/server/structures.ts).
 */
export interface GroundStructure {
  id: string;
  kind: string;
  /** Segment ends [x, z] (barricade, sticky). */
  a?: number[];
  b?: number[];
  /** Point items [x, z] (sugar, turrets, fortifications). */
  position?: number[];
  angle?: number;
  hp?: number;
  maxHp?: number;
  ammo?: number;
  width?: number;
  type?: string;
  radius?: number;
  /** Height above the floor (built on furniture); absent on the floor. */
  y?: number;
  /** An automatic turret's last target [x, y, z], for its articulated model. */
  aimTarget?: number[];
}
/** A Castor volant construction still falling (server-owned). */
export interface GroundDrop {
  id: string;
  kind: string;
  command: GroundCommand;
  price?: number;
  x: number;
  z: number;
  angle?: number;
  fromY: number;
  landingY: number;
  startedAt: number;
  at?: number;
}
/** The room's counters of its ground defense; the structures and drops are entities. */
export interface GroundDefenseState {
  /** Changes with any structure or drop: clients rebuild their models on it. */
  revision: number;
  /** Changes with the floor walls: ground insects recompute their paths on it. */
  navigationRevision: number;
  nextId: number;
  dropSeq: number;
}
/** A falling drop as snapshots send it. */
export type GroundDropView = Pick<
  GroundDrop,
  'id' | 'kind' | 'command' | 'x' | 'z' | 'angle' | 'fromY' | 'landingY' | 'startedAt'
>;
/** The ground defense as snapshots send it. */
export interface GroundDefenseSnapshot {
  revision: number;
  navigationRevision: number;
  structures: GroundStructure[];
  drops?: GroundDropView[];
}
/** What a command is judged against: the standing structures and the next id to give. */
export interface GroundLedger {
  readonly structures: readonly GroundStructure[];
  readonly nextId: number;
}
/** What an accepted command changes; the server applies it to the room's world. */
export type GroundChange =
  | { action: 'build'; items: GroundStructure[] }
  | { action: 'upgrade'; id: string; kind: TurretKind }
  | { action: 'repair'; id: string }
  | { action: 'remove'; id: string };
/** A defense order as received from a client: every field is checked here. */
export interface GroundCommand {
  action?: unknown;
  kind?: unknown;
  a?: unknown;
  b?: unknown;
  angle?: unknown;
  id?: unknown;
  variant?: unknown;
}
/** Who orders the build: from the Castor, and at which surface height. */
export interface GroundAccess {
  castor?: boolean;
  y?: number;
}
export interface GroundTransaction {
  price: number;
  ids: string[];
  change: GroundChange;
}

export const GROUND_LIMIT = 512;
export const GROUND_BAIT_TYPES = Object.freeze({
  sugar: { radius: 0.15, cost: 3, mealSeconds: 4 },
});
export const GROUND_WALL_HP = 100;
export const GROUND_WALL_COST_PER_SEGMENT = WALL_SEGMENT_PRICE;
export const GROUND_STICKY_COST_PER_20CM = 1;
// Walls: $0.25/48 mm after half-brick snapping. Tape: unchanged $1/20 cm.
// Both use the existing cent precision and never round up to a full section.
export function lengthPrice(kind: string, distance: number): number {
  if (kind === 'barricade') distance = wallLength(distance);
  const rate = kind === 'barricade' ? GROUND_WALL_COST_PER_SEGMENT : GROUND_STICKY_COST_PER_20CM;
  return Math.max(
    0.01,
    Math.round((distance / (kind === 'barricade' ? WALL_SEGMENT : 0.2)) * rate * 100) / 100,
  );
}

export function feedingPoint(bait: { angle?: number; position: GroundPoint }): number[] {
  const angle = bait.angle || 0;
  return [bait.position[0] + Math.sin(angle) * 0.024, bait.position[1] + Math.cos(angle) * 0.024];
}
export function newGroundDefense(): GroundDefenseState {
  return { revision: 0, navigationRevision: 0, nextId: 0, dropSeq: 0 };
}
function finitePoint(point: unknown): point is number[] {
  return (
    Array.isArray(point) &&
    point.length === 2 &&
    point.every(Number.isFinite) &&
    point[0] >= GROUND_BOUNDS[0] &&
    point[0] <= GROUND_BOUNDS[2] &&
    point[1] >= GROUND_BOUNDS[1] &&
    point[1] <= GROUND_BOUNDS[3]
  );
}
function length(from: GroundPoint, to: GroundPoint): number {
  return Math.hypot(to[0] - from[0], to[1] - from[1]);
}
function nearFoot(point: GroundPoint, foot: GroundPoint | null | undefined): boolean {
  return (
    Number.isFinite(foot?.[0]) &&
    Number.isFinite(foot?.[1]) &&
    Math.hypot(point[0] - foot![0], point[1] - foot![1]) <= 0.27
  );
}
function fail(message: string): never {
  throw new Error(message);
}
// Structures that block ground movement (and that ground insects may break).
export const BLOCKING_KINDS = Object.freeze(['barricade']);
export function navigationStructures(
  structures: readonly GroundStructure[] = [],
): GroundStructure[] {
  return structures.filter(
    (structure) =>
      BLOCKING_KINDS.includes(structure.kind) && structure.hp! > 0 && onFloor(structure),
  );
}
// What floor walkers meet (walls, tape, sugar): never constructions on furniture.
export const floorStructures = (structures: readonly GroundStructure[] = []): GroundStructure[] =>
  structures.filter(onFloor);
// Blocking pieces a local build draft would add, mirroring groundCommand.
export function previewStructures(
  command: { kind?: unknown; a?: GroundPoint; b?: GroundPoint } | null | undefined,
) {
  if (command?.kind === 'barricade' && command.a && command.b)
    return splitBarricade(command.a, command.b, 'preview').map((piece) => ({
      ...piece,
      kind: 'barricade',
      hp: GROUND_WALL_HP,
    }));
  return [];
}
export function groundFlow(
  state: { structures: readonly GroundStructure[] },
  goal: GroundPoint = groundGoal(),
) {
  return buildGroundFlow({
    bounds: GROUND_BOUNDS,
    cellSize: GROUND_CELL,
    goal,
    // Blocking structures are barricades: they always carry both ends.
    barricades: navigationStructures(state.structures) as { a: GroundPoint; b: GroundPoint }[],
    staticObstacles: groundStaticObstacles(),
  });
}
/**
 * Judges a command: its price and what it changes, or an error. Changes nothing: the server
 * applies the change (applyGroundChange), a client only previews it. Never accept costs, HP,
 * owners, revision numbers or placement identities from network clients.
 */
export function groundCommand(
  ledger: GroundLedger,
  command: GroundCommand,
  foot: GroundPoint | null | undefined,
  dollars: number,
  access: GroundAccess = {},
): GroundTransaction {
  if (!ledger || !command || typeof command !== 'object' || !Number.isFinite(dollars))
    fail('Commande de défense invalide.');
  const action = command.action;
  if (action === 'build') {
    const { kind, a: start } = command as { kind: string; a: number[] };
    let { b: end } = command as { b: number[] };
    const pointItem = kind === 'sugar' || isTurret(kind) || isFortification(kind);
    if (isFortification(kind)) {
      if (!access.castor) fail('Cette défense occupable se construit depuis le Castor.');
      if (
        ledger.structures.filter((structure) => structure.kind === kind).length >=
        FORTIFICATIONS[kind].maxPerRoom
      )
        fail('Nombre maximal de défenses occupables atteint.');
    }
    if (isTurret(kind)) {
      if (!access.castor) fail('Cette tourelle se construit depuis le Castor.');
      if (
        ledger.structures.filter((structure) => isTurret(structure.kind)).length >=
        SENTRY.maxPerRoom
      )
        fail('Nombre maximal de tourelles atteint.');
    }
    if (
      !['barricade', 'sticky', 'sugar', 'sentry', 'antitank'].includes(kind) ||
      !finitePoint(start) ||
      (!pointItem && !finitePoint(end))
    )
      fail('Emplacement de construction invalide.');
    if (!nearFoot(start, foot) && (pointItem || !nearFoot(end, foot)))
      fail('Construisez à proximité de votre personnage.');
    if (kind === 'barricade') {
      const requested = length(start, end),
        span = wallLength(requested);
      if (span < HALF_BRICK) fail('Tracez au moins une demi-brique (12 mm).');
      end = start.map(
        (coordinate, axis) => coordinate + ((end[axis] - coordinate) * span) / requested,
      );
    }
    const distance = pointItem ? 0 : length(start, end);
    if (!pointItem && distance < 0.002) fail('Tracez la construction depuis votre position.');
    const count = kind === 'barricade' ? Math.ceil((distance - 1e-9) / WALL_SEGMENT) : 1;
    if (ledger.structures.length + count > GROUND_LIMIT)
      fail('Trop de constructions dans la salle.');
    const price = isFortification(kind)
      ? FORTIFICATIONS[kind].cost
      : isTurret(kind)
        ? turretSpec(kind).cost
        : kind === 'sugar'
          ? GROUND_BAIT_TYPES.sugar.cost
          : lengthPrice(kind, distance);
    if (dollars + 1e-8 < price) fail('Caisse commune insuffisante.');
    // Castor volant drops land on furniture too: those keep their height.
    const level = Number.isFinite(access.y) && access.y! > FLOOR_LEVEL ? access.y! : 0;
    const id = String(ledger.nextId + 1);
    const items: GroundStructure[] =
      kind === 'barricade'
        ? splitBarricade(start, end, id).map((piece) => ({
            ...piece,
            kind,
            hp: GROUND_WALL_HP,
            maxHp: GROUND_WALL_HP,
          }))
        : kind === 'sticky'
          ? [{ id, kind, a: [...start], b: [...end], width: STICKY_WIDTH }]
          : [
              {
                id,
                kind,
                position: [...start],
                angle: Number.isFinite(command.angle)
                  ? (command.angle as number) % (2 * Math.PI)
                  : 0,
                ...(isTurret(kind)
                  ? {
                      hp: turretSpec(kind).hp,
                      maxHp: turretSpec(kind).hp,
                      ammo: turretSpec(kind).ammo,
                    }
                  : isFortification(kind)
                    ? {
                        hp: FORTIFICATIONS[kind].hp,
                        maxHp: FORTIFICATIONS[kind].hp,
                        ammo: FORTIFICATIONS[kind].ammo,
                      }
                    : { type: 'sugar', radius: GROUND_BAIT_TYPES.sugar.radius }),
              },
            ];
    if (level) for (const item of items) item.y = level;
    if (kind === 'sugar' && !finitePoint(feedingPoint(items[0] as { position: number[] })))
      fail('Les cristaux dépassent du bureau.');
    // Validate collisions with existing barricades, preserving adjacent segments
    // of the same stroke; bail out before spending anything.
    for (const item of items) {
      const sample = item.position
        ? item.position
        : [(item.a![0] + item.b![0]) / 2, (item.a![1] + item.b![1]) / 2];
      if (
        ledger.structures.some((existing) => {
          // Only constructions on the same surface (floor or furniture) collide.
          if (Math.abs(levelOf(existing) - level) > 0.02) return false;
          if ((isTurret(existing.kind) || existing.kind === 'antitank') && existing.hp! > 0)
            return (
              Math.hypot(sample[0] - existing.position![0], sample[1] - existing.position![1]) <
              (isTurret(existing.kind)
                ? turretSpec(existing.kind).footprint
                : FORTIFICATIONS.antitank.footprint)
            );
          if (existing.kind !== 'barricade' || existing.hp! <= 0) return false;
          if (!item.position) {
            const joins = [item.a!, item.b!].some((itemEnd) =>
              [existing.a!, existing.b!].some((existingEnd) => length(itemEnd, existingEnd) < 1e-7),
            );
            if (joins) {
              const shared = [item.a!, item.b!].find((itemEnd) =>
                [existing.a!, existing.b!].some(
                  (existingEnd) => length(itemEnd, existingEnd) < 1e-7,
                ),
              )!;
              const own = length(shared, item.a!) > 1e-7 ? item.a! : item.b!;
              const other = length(shared, existing.a!) > 1e-7 ? existing.a! : existing.b!;
              const dot =
                (own[0] - shared[0]) * (other[0] - shared[0]) +
                (own[1] - shared[1]) * (other[1] - shared[1]);
              if (dot <= 1e-10) return false;
            }
          }
          return distanceToSegment(sample, existing.a!, existing.b!) < 0.02;
        })
      )
        fail('Emplacement déjà occupé par une construction.');
    }
    return { price, ids: items.map((item) => item.id), change: { action: 'build', items } };
  }
  if (!['repair', 'remove', 'upgrade'].includes(action as string))
    fail('Action de défense inconnue.');
  if (typeof command.id !== 'string') fail('Identifiant de construction invalide.');
  const item = ledger.structures.find((structure) => structure.id === command.id);
  if (!item) fail('Construction introuvable.');
  const position = item.position || [(item.a![0] + item.b![0]) / 2, (item.a![1] + item.b![1]) / 2];
  if (!nearFoot(position, foot)) fail('Approchez-vous de la construction.');
  if (action === 'upgrade') {
    // Refit into a variant of the tree (src/defenses/ground-sentry.ts): fully repaired and
    // reloaded, for the price of the variant. Never a downgrade, never a sidestep.
    const variant = command.variant as TurretKind;
    if (!isTurret(item.kind) || item.hp! <= 0 || !upgradesOf(item.kind).includes(variant))
      fail('Cette tourelle ne peut pas être améliorée.');
    const price = upgradeCost(variant);
    if (dollars + 1e-8 < price) fail('Caisse commune insuffisante.');
    return { price, ids: [item.id], change: { action: 'upgrade', id: item.id, kind: variant } };
  }
  if (action === 'repair') {
    if (
      !['barricade', 'sentry', 'gatling', 'antitank'].includes(item.kind) ||
      item.hp! <= 0 ||
      item.hp! >= item.maxHp!
    )
      fail('Ce segment ne peut pas être réparé.');
    if (dollars < 1) fail('Caisse commune insuffisante.');
    return { price: 1, ids: [item.id], change: { action: 'repair', id: item.id } };
  }
  return { price: 0, ids: [item.id], change: { action: 'remove', id: item.id } };
}
