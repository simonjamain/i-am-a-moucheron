import type { SpeciesRecipe } from '../../../mechanics/swarm/species.components.ts';

export const ANT = Object.freeze({
  species: { name: 'Fourmi', hp: 100, size: 0.8, speedMps: 0.085, color: '#6e4432', ground: true },
  walker: { body: 'small', lanes: 6 },
} satisfies SpeciesRecipe);
