import type { SpeciesRecipe } from '../../../mechanics/swarm/species.components.ts';

export const BEE = Object.freeze({
  species: { name: 'Abeille', hp: 600, size: 1.4, speedMps: 0.0875, color: '#729d8b' },
  wave: { pack: { min: 1, max: 4 } },
  // Its symbol on the wave forecast.
  symbol: '🐝',
  // Office presentation and hit geometry factor (wave budget and HP stay independent).
  // Set from its in-game height (Meshy model at rest, wings included): 15 mm in the office.
  sizeFactor: 5.265,
} satisfies SpeciesRecipe);
