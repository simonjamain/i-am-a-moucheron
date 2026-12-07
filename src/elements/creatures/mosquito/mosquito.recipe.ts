import type { SpeciesRecipe } from '../../../mechanics/swarm/species.components.ts';

export const MOSQUITO = Object.freeze({
  species: { name: 'Moustique', hp: 150, size: 0.58, speedMps: 0.115, color: '#6b807e' },
  crowd: { dodges: true },
} satisfies SpeciesRecipe);
