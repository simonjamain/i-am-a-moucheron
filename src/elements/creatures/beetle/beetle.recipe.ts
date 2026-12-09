import type { SpeciesRecipe } from '../../../mechanics/swarm/species.components.ts';

export const BEETLE = Object.freeze({
  species: { name: 'Scarabée', hp: 1500, size: 1.9, speedMps: 0.07, color: '#d0a14b' },
  material: 'carapace',
  wave: { pack: { min: 1, max: 2 } },
  // Its symbol on the wave forecast.
  symbol: '🪲🛡',
  // Office presentation and hit geometry factor (wave budget and HP stay independent).
  // Set from its in-game height (Meshy model at rest, wings included): 17 mm in the office.
  sizeFactor: 3.559,
} satisfies SpeciesRecipe);
