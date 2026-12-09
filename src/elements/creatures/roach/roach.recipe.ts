import type { SpeciesRecipe } from '../../../mechanics/swarm/species.components.ts';

export const ROACH = Object.freeze({
  species: { name: 'Cafard', hp: 400, size: 1.2, speedMps: 0.0625, color: '#a36f42', ground: true },
  walker: { body: 'medium', attackDamage: 6, lanes: 3 },
  wave: { pack: { min: 2, max: 8 } },
  // Its symbol on the wave forecast.
  symbol: '🪳',
  // Office presentation and hit geometry factor (wave budget and HP stay independent).
  sizeFactor: 8,
} satisfies SpeciesRecipe);
