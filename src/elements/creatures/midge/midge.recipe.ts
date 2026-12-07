import type { SpeciesRecipe } from '../../../catalog/species.ts';

export const MIDGE = Object.freeze({
  species: { name: 'Moucheron', hp: 100, size: 1, speedMps: 0.11, color: '#bfb36c' },
} satisfies SpeciesRecipe);
