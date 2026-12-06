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
import type { SpeciesStats } from '../mechanics/waves/waves.rules.ts';

/** A ground walker's traits: body template, damage against what blocks it, display lanes. */
export interface WalkerTraits {
  body: 'small' | 'medium' | 'large';
  /** Damage per bite on a wall that blocks its route; none when absent. */
  attackDamage?: number;
  /** Lanes a pack walks side by side in (display and hits only). */
  lanes: number;
}
/** An insect species: the statistics copied onto each enemy, and its walker traits if it walks. */
export interface SpeciesRecipe {
  species: SpeciesStats;
  walker?: WalkerTraits;
}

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
