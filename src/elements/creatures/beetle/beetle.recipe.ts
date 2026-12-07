import type { SpeciesRecipe } from '../../../mechanics/swarm/species.components.ts';

export const BEETLE = Object.freeze({
  species: { name: 'Scarabée', hp: 1500, size: 1.9, speedMps: 0.07, color: '#d0a14b' },
  material: 'carapace',
} satisfies SpeciesRecipe);
