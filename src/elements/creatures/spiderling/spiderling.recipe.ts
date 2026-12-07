import type { SpeciesRecipe } from '../../../mechanics/swarm/species.components.ts';

export const SPIDERLING = Object.freeze({
  species: {
    name: 'Bébé araignée',
    hp: 10,
    size: 0.3,
    speedMps: 0.075,
    color: '#51463d',
    ground: true,
    offspringOnly: true,
  },
  walker: { body: 'small', lanes: 8 },
  crowd: { flock: { hitRadius: 1.2 } },
  // Its symbol on the wave forecast.
  symbol: '🕷',
  // Office presentation and hit geometry factor (wave budget and HP stay independent).
  sizeFactor: 5,
} satisfies SpeciesRecipe);
