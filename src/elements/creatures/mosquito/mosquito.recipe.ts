import type { SpeciesRecipe } from '../../../catalog/species.ts';

export const MOSQUITO = Object.freeze({
  species: { name: 'Moustique', hp: 150, size: 0.58, speedMps: 0.115, color: '#6b807e' },
} satisfies SpeciesRecipe);
