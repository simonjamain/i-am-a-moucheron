// What every insect species' recipe declares.
import type { MaterialId } from '../projectile/materials.rules.ts';
import type { PowerStats } from './enemy-power.rules.ts';
import type { WaveSpec } from '../waves/wave-draw.components.ts';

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
/** How an insect behaves in a crowd, when it differs from a lone insect. */
export interface CrowdTraits {
  /**
   * Moves in a tight flock: grouped by route, displaced by its flock, never pushing its
   * neighbours aside; a shell hits it as a sphere of this radius (in its body sizes).
   */
  flock?: { readonly hitRadius: number };
  /**
   * It comes in swarms of about this many: never spread apart by its neighbours, too many for
   * each kill to be announced; the wave's population ceiling is 180 of the largest swarm.
   */
  swarm?: number;
  /** Dodges erratically along its route, never pushing its neighbours aside. */
  dodges?: true;
  /** How much larger it looks to a proximity fuse (1 when absent). */
  fuseReach?: number;
}
/**
 * An insect species: the statistics copied onto each enemy, its walker traits if it walks,
 * and its crowd traits.
 */
export interface SpeciesRecipe {
  species: SpeciesStats;
  walker?: WalkerTraits;
  crowd?: CrowdTraits;
  /** How the wave director draws it (none: only born from another species). */
  wave?: WaveSpec;
  /** Its symbol on the wave forecast. */
  symbol: string;
  /** Size of its model and hit volume in the office, relative to the others' statistics. */
  sizeFactor: number;
  /** What a round hits on it (`flesh` when absent). */
  material?: MaterialId;
}
