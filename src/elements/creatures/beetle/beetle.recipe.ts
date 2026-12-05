import type { SpeciesRecipe } from '../../../creatures/species.ts';

export const BEETLE = Object.freeze({
  species: { name: 'Scarabée', hp: 1500, size: 1.9, speedMps: 0.07, color: '#d0a14b' },
} satisfies SpeciesRecipe);
