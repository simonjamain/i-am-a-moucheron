import {
  WALL_SEGMENT,
  WALL_SEGMENT_PRICE,
  HALF_BRICK,
  wallLength,
} from '../elements/defenses/barricade/barricade.rules.ts';
import { SENTRY } from '../elements/defenses/sentry/sentry.recipe.ts';
import {
  BUYABLE_TURRETS,
  isTurret,
  turretSpec,
  upgradesOf,
  upgradeCost,
} from '../catalog/turrets.ts';
import type { TurretKind } from '../catalog/turrets.ts';
import { FORTIFICATIONS, isFortification } from '../catalog/fortifications.ts';
import type { FortificationKind } from '../catalog/fortifications.ts';
import { onFloor, levelOf, FLOOR_LEVEL } from '../mechanics/delivery/airdrop.rules.ts';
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
 * entity (src/mechanics/buildable/server/structures.entities.ts).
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
/** A construction drawn from one end to the other, priced by the length it covers. */
export interface TracedBuild {
  /** Length of one priced section (a wall segment, 20 cm of tape). */
  readonly section: number;
  readonly sectionPrice: number;
  /** The length really built for a drawn one (walls snap to half bricks). */
  readonly snap: (length: number) => number;
  /** Shortest length, and the refusal below it. */
  readonly minimum?: { readonly length: number; readonly refusal: string };
}
/** Built from the Castor only; at most `max` of the kinds `counted` stand in a room. */
export interface CastorBuild {
  readonly max: number;
  readonly counted: (kind: string) => boolean;
  readonly away: string;
  readonly full: string;
}
/**
 * How one kind a player may build is set down, priced and made. The rules below and the
 * build tool (src/defenses/client/ground-defense-ui.ts) read it.
 */
export interface GroundBuild {
  /** Drawn from one end to the other (wall, tape); else set down at one point. */
  readonly traced?: TracedBuild;
  readonly castor?: CastorBuild;
  /** Price of a point construction. */
  readonly cost?: number;
  /** The structures it makes, before their height is set; throws a refusal. */
  readonly make: (start: number[], end: number[], id: string, angle: number) => GroundStructure[];
}
const pointBuild = (
  kind: string,
  cost: number,
  fields: Partial<GroundStructure>,
  castor?: CastorBuild,
): GroundBuild => ({
  cost,
  castor,
  make: (start, _end, id, angle) => [{ id, kind, position: [...start], angle, ...fields }],
});
const turretBuild = (kind: TurretKind): GroundBuild => {
  const spec = turretSpec(kind);
  return pointBuild(
    kind,
    spec.cost,
    { hp: spec.hp, maxHp: spec.hp, ammo: spec.ammo },
    {
      max: SENTRY.maxPerRoom,
      counted: isTurret,
      away: 'Cette tourelle se construit depuis le Castor.',
      full: 'Nombre maximal de tourelles atteint.',
    },
  );
};
const fortificationBuild = (kind: FortificationKind): GroundBuild => {
  const spec = FORTIFICATIONS[kind];
  return pointBuild(
    kind,
    spec.cost,
    { hp: spec.hp, maxHp: spec.hp, ammo: spec.ammo },
    {
      max: spec.maxPerRoom,
      counted: (other) => other === kind,
      away: 'Cette défense occupable se construit depuis le Castor.',
      full: 'Nombre maximal de défenses occupables atteint.',
    },
  );
};
const sugar = pointBuild('sugar', GROUND_BAIT_TYPES.sugar.cost, {
  type: 'sugar',
  radius: GROUND_BAIT_TYPES.sugar.radius,
});
// Walls: $0.25/48 mm after half-brick snapping. Tape: $1/20 cm. Both keep cent precision and
// never round up to a full section.
export const GROUND_BUILDS: Readonly<Record<string, GroundBuild>> = Object.freeze({
  barricade: {
    traced: {
      section: WALL_SEGMENT,
      sectionPrice: GROUND_WALL_COST_PER_SEGMENT,
      snap: wallLength,
      minimum: { length: HALF_BRICK, refusal: 'Tracez au moins une demi-brique (12 mm).' },
    },
    make: (start, end, id) =>
      splitBarricade(start, end, id).map((piece) => ({
        ...piece,
        kind: 'barricade',
        hp: GROUND_WALL_HP,
        maxHp: GROUND_WALL_HP,
      })),
  },
  sticky: {
    traced: {
      section: 0.2,
      sectionPrice: GROUND_STICKY_COST_PER_20CM,
      snap: (length: number) => length,
    },
    make: (start, end, id) => [
      { id, kind: 'sticky', a: [...start], b: [...end], width: STICKY_WIDTH },
    ],
  },
  sugar: {
    ...sugar,
    make: (start, end, id, angle) => {
      const items = sugar.make(start, end, id, angle);
      if (!finitePoint(feedingPoint(items[0] as { position: number[] })))
        fail('Les cristaux dépassent du bureau.');
      return items;
    },
  },
  ...Object.fromEntries(BUYABLE_TURRETS.map((kind) => [kind, turretBuild(kind)])),
  ...Object.fromEntries(
    (Object.keys(FORTIFICATIONS) as FortificationKind[]).map((kind) => [
      kind,
      fortificationBuild(kind),
    ]),
  ),
});
export const groundBuild = (kind: unknown): GroundBuild | undefined =>
  typeof kind === 'string' && Object.hasOwn(GROUND_BUILDS, kind) ? GROUND_BUILDS[kind] : undefined;
/** Price of a traced construction over `length`, snapped as it would be built. */
export function tracedPrice(traced: TracedBuild, length: number): number {
  return Math.max(
    0.01,
    Math.round((traced.snap(length) / traced.section) * traced.sectionPrice * 100) / 100,
  );
}
/** Ground radius a standing construction keeps clear around it; none for walls and tape. */
function footprintOf(kind: string): number | undefined {
  if (isTurret(kind)) return turretSpec(kind).footprint;
  if (isFortification(kind)) return FORTIFICATIONS[kind].footprint;
  return undefined;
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
    const build = groundBuild(command.kind);
    if (!build) fail('Emplacement de construction invalide.');
    const { a: start } = command as { a: number[] };
    let { b: end } = command as { b: number[] };
    const { traced, castor } = build;
    if (castor) {
      if (!access.castor) fail(castor.away);
      if (
        ledger.structures.filter((structure) => castor.counted(structure.kind)).length >= castor.max
      )
        fail(castor.full);
    }
    if (!finitePoint(start) || (traced && !finitePoint(end)))
      fail('Emplacement de construction invalide.');
    if (!nearFoot(start, foot) && (!traced || !nearFoot(end, foot)))
      fail('Construisez à proximité de votre personnage.');
    if (traced) {
      const requested = length(start, end),
        span = traced.snap(requested);
      if (traced.minimum && span < traced.minimum.length) fail(traced.minimum.refusal);
      if (span !== requested)
        end = start.map(
          (coordinate, axis) => coordinate + ((end[axis] - coordinate) * span) / requested,
        );
    }
    const distance = traced ? length(start, end) : 0;
    if (traced && distance < 0.002) fail('Tracez la construction depuis votre position.');
    const price = traced ? tracedPrice(traced, distance) : build.cost!;
    // Castor volant drops land on furniture too: those keep their height.
    const level = Number.isFinite(access.y) && access.y! > FLOOR_LEVEL ? access.y! : 0;
    const angle = Number.isFinite(command.angle) ? (command.angle as number) % (2 * Math.PI) : 0;
    const items = build.make(start, end, String(ledger.nextId + 1), angle);
    if (ledger.structures.length + items.length > GROUND_LIMIT)
      fail('Trop de constructions dans la salle.');
    if (dollars + 1e-8 < price) fail('Caisse commune insuffisante.');
    if (level) for (const item of items) item.y = level;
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
          const footprint = footprintOf(existing.kind);
          if (footprint !== undefined && existing.hp! > 0)
            return (
              Math.hypot(sample[0] - existing.position![0], sample[1] - existing.position![1]) <
              footprint
            );
          // Walls block new constructions along their length.
          if (!BLOCKING_KINDS.includes(existing.kind) || existing.hp! <= 0) return false;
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
    // Refit into a variant of the tree (src/catalog/turrets.ts): fully repaired and
    // reloaded, for the price of the variant. Never a downgrade, never a sidestep.
    const variant = command.variant as TurretKind;
    if (!isTurret(item.kind) || item.hp! <= 0 || !upgradesOf(item.kind).includes(variant))
      fail('Cette tourelle ne peut pas être améliorée.');
    const price = upgradeCost(variant);
    if (dollars + 1e-8 < price) fail('Caisse commune insuffisante.');
    return { price, ids: [item.id], change: { action: 'upgrade', id: item.id, kind: variant } };
  }
  if (action === 'repair') {
    // What has hit points can be repaired: walls, turrets, fortifications.
    if ((item.maxHp ?? 0) <= 0 || item.hp! <= 0 || item.hp! >= item.maxHp!)
      fail('Ce segment ne peut pas être réparé.');
    if (dollars < 1) fail('Caisse commune insuffisante.');
    return { price: 1, ids: [item.id], change: { action: 'repair', id: item.id } };
  }
  return { price: 0, ids: [item.id], change: { action: 'remove', id: item.id } };
}
