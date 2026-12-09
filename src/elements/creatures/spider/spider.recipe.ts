import type { SpeciesRecipe } from '../../../mechanics/swarm/species.components.ts';

export const SPIDER = Object.freeze({
  species: {
    name: 'Araignée pondeuse',
    hp: 1200,
    size: 2.3,
    speedMps: 0.055,
    color: '#453b35',
    ground: true,
    onDeath: { spawn: 'spiderling', count: 100 },
  },
  walker: { body: 'medium', attackDamage: 10, lanes: 2 },
  wave: { pack: { min: 1, max: 1 } },
  // Its symbol on the wave forecast.
  symbol: '🕷',
  // Office presentation and hit geometry factor (wave budget and HP stay independent).
  sizeFactor: 6,
} satisfies SpeciesRecipe);
