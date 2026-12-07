// What every insect species' recipe declares.
import type { PowerStats } from './enemy-power.rules.ts';

/** Statistics typed in per species; `power` is derived (see ENEMY_TYPES). */
export interface SpeciesStats extends PowerStats {
  name: string;
  color: string;
  /** Only born from another species' `onDeath`, never drawn by a director. */
  offspringOnly?: boolean;
}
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
