/**
 * What a projectile hits. A material carries the largest grazing angle (degrees, from the
 * surface: 0° is tangent) at which a projectile may still ricochet off it; src/mechanics/projectile/ricochet.rules.ts
 * takes the minimum of this and the projectile type's own limit. 0° never ricochets.
 * The list is closed and small on purpose: new materials (paper, wood, metal, glass...) are
 * added here and assigned to props without touching the ballistics. See docs/projectiles.md.
 */
import { VEHICLE_PROFILES } from '../../catalog/vehicles.ts';
import { SPECIES_RECIPES } from '../../catalog/species.ts';
import type { SpeciesRecipe } from '../swarm/species.components.ts';

export interface Material {
  readonly ricochetMaxAngle: number;
}
const material = (frozen: Material): Material => Object.freeze(frozen);

export const MATERIALS = Object.freeze({
  /** Every office prop, furniture, wall and floor until they get finer materials. */
  decor: material({ ricochetMaxAngle: 10 }),
  /** The tank's plating: any projectile may bounce, only the projectile's own limit counts. */
  armor: material({ ricochetMaxAngle: 90 }),
  /** The other vehicles. */
  hull: material({ ricochetMaxAngle: 0 }),
  /** The beetle's shell. */
  carapace: material({ ricochetMaxAngle: 12 }),
  /** Other insects and the players. */
  flesh: material({ ricochetMaxAngle: 0 }),
} satisfies Record<string, Material>);

export type MaterialId = keyof typeof MATERIALS;

/** A vehicle's material, from its recipe: `hull` unless it says otherwise (the tank's armour). */
export const vehicleMaterial = (type: string | undefined): MaterialId =>
  (type !== undefined && VEHICLE_PROFILES[type]?.material) || 'hull';

/** An insect's material, from its recipe: `flesh` unless it says otherwise (the beetle's carapace). */
export const insectMaterial = (type: string | undefined): MaterialId =>
  (type !== undefined &&
    Object.hasOwn(SPECIES_RECIPES, type) &&
    (SPECIES_RECIPES[type as keyof typeof SPECIES_RECIPES] as SpeciesRecipe).material) ||
  'flesh';
