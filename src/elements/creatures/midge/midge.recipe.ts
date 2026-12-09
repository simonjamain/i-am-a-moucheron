import { MIDGE_SPHERE_RADIUS } from '../../../common/scale.ts';
import type { SpeciesRecipe } from '../../../mechanics/swarm/species.components.ts';

export const MIDGE = Object.freeze({
  species: { name: 'Moucheron', hp: 100, size: 1, speedMps: 0.11, color: '#bfb36c' },
  crowd: { flock: { hitRadius: MIDGE_SPHERE_RADIUS }, swarm: 5, fuseReach: 1.2 },
  wave: {
    pack: { min: 20, max: 400, groups: 3 },
    crowd: { memberGapSeconds: [0.003, 0.01] },
    opening: { share: 0.35, seconds: 1, jitterSeconds: 2 },
  },
  // Its symbol on the wave forecast.
  symbol: '🪰',
  // Office presentation and hit geometry factor (wave budget and HP stay independent).
  sizeFactor: 1.35 * 1.5 * 3,
} satisfies SpeciesRecipe);
