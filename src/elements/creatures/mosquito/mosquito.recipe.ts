import type { SpeciesRecipe } from '../../../mechanics/swarm/species.components.ts';

export const MOSQUITO = Object.freeze({
  species: { name: 'Moustique', hp: 150, size: 0.58, speedMps: 0.115, color: '#6b807e' },
  crowd: { dodges: true },
  wave: { pack: { min: 6, max: 60, groups: 2 }, crowd: { memberGapSeconds: [0.01, 0.02] } },
  // Its symbol on the wave forecast.
  symbol: '🦟',
  // Office presentation and hit geometry factor (wave budget and HP stay independent).
  // Set from its in-game height (Meshy model at rest, wings included): 12 mm in the office.
  sizeFactor: 7.368,
} satisfies SpeciesRecipe);
