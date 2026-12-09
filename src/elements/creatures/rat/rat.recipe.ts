import type { SpeciesRecipe } from '../../../mechanics/swarm/species.components.ts';

export const RAT = Object.freeze({
  species: { name: 'Rat', hp: 10000, size: 4, speedMps: 0.08075, color: '#86705c', ground: true },
  walker: { body: 'large', attackDamage: 30, lanes: 2 },
  wave: { pack: { min: 1, max: 1 } },
  // Its symbol on the wave forecast.
  symbol: '🐀',
  // Office presentation and hit geometry factor (wave budget and HP stay independent).
  sizeFactor: 8,
} satisfies SpeciesRecipe);
