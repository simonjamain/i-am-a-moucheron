// Every insect species, by its type key (what rosters, snapshots and models use), assembled
// from the element recipes of src/elements/creatures/.
import { ANT } from '../elements/creatures/ant/ant.recipe.ts';
import { ROACH } from '../elements/creatures/roach/roach.recipe.ts';
import { MIDGE } from '../elements/creatures/midge/midge.recipe.ts';
import { BEE } from '../elements/creatures/bee/bee.recipe.ts';
import { MOSQUITO } from '../elements/creatures/mosquito/mosquito.recipe.ts';
import { RAT } from '../elements/creatures/rat/rat.recipe.ts';
import { SPIDER } from '../elements/creatures/spider/spider.recipe.ts';
import { SPIDERLING } from '../elements/creatures/spiderling/spiderling.recipe.ts';
import { BEETLE } from '../elements/creatures/beetle/beetle.recipe.ts';
import type { CrowdTraits, WalkerTraits } from '../mechanics/swarm/species.components.ts';

export const SPECIES_RECIPES = Object.freeze({
  ant: ANT,
  roach: ROACH,
  midge: MIDGE,
  guard: BEE,
  mosquito: MOSQUITO,
  rat: RAT,
  spider: SPIDER,
  spiderling: SPIDERLING,
  brute: BEETLE,
});
export type SpeciesType = keyof typeof SPECIES_RECIPES;

/** The walker traits of each walking species. */
export const WALKER_TRAITS: Readonly<Partial<Record<SpeciesType, WalkerTraits>>> = Object.freeze(
  Object.fromEntries(
    Object.entries(SPECIES_RECIPES).flatMap(([type, recipe]) =>
      'walker' in recipe ? [[type, recipe.walker]] : [],
    ),
  ),
);

const NO_CROWD_TRAITS: CrowdTraits = Object.freeze({});
/** A species' crowd traits (none for an unknown type or a lone insect). */
export const crowdOf = (type: string): CrowdTraits =>
  (Object.hasOwn(SPECIES_RECIPES, type) &&
    (SPECIES_RECIPES[type as SpeciesType] as { crowd?: CrowdTraits }).crowd) ||
  NO_CROWD_TRAITS;

/** Size of a species' model and hit volume in the office (its recipe's `sizeFactor`; 1 if unknown). */
export const enemySizeFactor = (type: string): number =>
  Object.hasOwn(SPECIES_RECIPES, type) ? SPECIES_RECIPES[type as SpeciesType].sizeFactor : 1;
/** Each species' symbol on the wave forecast. */
export const SPECIES_SYMBOLS: Readonly<Record<SpeciesType, string>> = Object.freeze(
  Object.fromEntries(
    Object.entries(SPECIES_RECIPES).map(([type, recipe]) => [type, recipe.symbol]),
  ) as Record<SpeciesType, string>,
);
