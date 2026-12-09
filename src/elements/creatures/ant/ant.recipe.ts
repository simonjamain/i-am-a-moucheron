import type { SpeciesRecipe } from '../../../mechanics/swarm/species.components.ts';

export const ANT = Object.freeze({
  species: { name: 'Fourmi', hp: 100, size: 0.8, speedMps: 0.085, color: '#6e4432', ground: true },
  walker: { body: 'small', lanes: 6 },
  wave: {
    pack: { min: 8, max: 200, groups: 2 },
    crowd: { memberGapSeconds: [0.04, 0.09] },
    opening: { share: 0.25 },
  },
  // Its symbol on the wave forecast.
  symbol: '🐜',
  // Office presentation and hit geometry factor (wave budget and HP stay independent).
  sizeFactor: 6,
} satisfies SpeciesRecipe);
