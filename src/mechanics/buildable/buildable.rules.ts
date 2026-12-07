import { lerp } from '../../engine/vector.ts';
import type { GroundStructure } from './ground-defense.rules.ts';
import type {
  AirdropOffer,
  Bait,
  BuildableRecipe,
  CastorLimit,
  TracedOffer,
} from './buildable.components.ts';

/**
 * How one kind a player may build is set down, priced and made, from its recipe. The ground
 * rules (src/mechanics/buildable/ground-defense.rules.ts) and the build tool read it.
 */
export interface GroundBuild {
  readonly name: string;
  readonly traced?: TracedOffer;
  readonly castor?: CastorLimit;
  readonly blocksWalkers: boolean;
  readonly airdrop?: AirdropOffer;
  readonly bait?: Bait;
  readonly sticky: boolean;
  /** Price of a point construction. */
  readonly cost?: number;
  /** The structures it makes, before their height is set. */
  readonly make: (start: number[], end: number[], id: string, angle: number) => GroundStructure[];
}

/** The length really built for a drawn one (walls snap down to half bricks). */
export function tracedLength(traced: TracedOffer, length: number): number {
  const step = traced.snapStep;
  return step ? Math.floor((Math.max(0, length) + 1e-9) / step) * step : length;
}
/** Price of a traced construction over `length`, snapped as it would be built. */
export function tracedPrice(traced: TracedOffer, length: number): number {
  return Math.max(
    0.01,
    Math.round((tracedLength(traced, length) / traced.section) * traced.sectionPrice * 100) / 100,
  );
}
/** The pieces a stroke from `start` to `end` is built as: one, or one per `pieceLength`. */
export function tracePieces(
  traced: TracedOffer,
  start: readonly number[],
  end: readonly number[],
  id: string | number,
): { id: string; a: number[]; b: number[] }[] {
  if (![...start, ...end].every(Number.isFinite)) throw Error('Invalid stroke ends');
  const distance = Math.hypot(end[0] - start[0], end[1] - start[1]);
  if (!traced.pieceLength) return [{ id: String(id), a: [...start], b: [...end] }];
  if (distance <= 0) throw Error('Empty stroke');
  const span = tracedLength(traced, distance),
    piece = traced.pieceLength;
  const count = Math.ceil((span - 1e-9) / piece);
  return Array.from({ length: count }, (_, pieceIndex) => {
    const from = pieceIndex * piece;
    const to = Math.min(span, from + piece);
    return {
      id: id + ':' + pieceIndex,
      a: lerp(start, end, from / distance),
      b: lerp(start, end, to / distance),
    };
  });
}
/** A recipe's build offer as the rules use it; each piece carries the recipe's components. */
export function groundBuildOf(kind: string, recipe: BuildableRecipe): GroundBuild {
  const { traced, castor, blocksWalkers = false, airdrop } = recipe.build;
  const components: Partial<GroundStructure> = {
    ...(recipe.hp !== undefined ? { hp: recipe.hp, maxHp: recipe.hp } : {}),
    ...(recipe.ammo !== undefined ? { ammo: recipe.ammo } : {}),
    ...(recipe.width !== undefined ? { width: recipe.width } : {}),
    ...(recipe.bait ? { type: kind, radius: recipe.bait.radius } : {}),
  };
  return {
    name: recipe.name,
    traced,
    castor,
    blocksWalkers,
    airdrop,
    bait: recipe.bait,
    sticky: !!recipe.sticky,
    cost: recipe.cost,
    make: (start, end, id, angle) =>
      traced
        ? tracePieces(traced, start, end, id).map((piece) => ({ ...piece, kind, ...components }))
        : [{ id, kind, position: [...start], angle, ...components }],
  };
}
/** The refusal for a construction the Castor volant does not drop. */
export const notDropped = (build: GroundBuild): string =>
  'Le Castor volant ne largue pas de ' +
  (build.traced?.trailName ?? build.name.toLowerCase()) +
  '.';
