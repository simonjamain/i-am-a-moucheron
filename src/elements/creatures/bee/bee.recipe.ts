import type { SpeciesRecipe } from '../../../mechanics/swarm/species.components.ts';

export const BEE = Object.freeze({
  species: { name: 'Abeille', hp: 600, size: 1.4, speedMps: 0.0875, color: '#729d8b' },
} satisfies SpeciesRecipe);
