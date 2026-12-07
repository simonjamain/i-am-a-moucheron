import { MIDGE_SPHERE_RADIUS } from '../../../common/scale.ts';
import type { SpeciesRecipe } from '../../../mechanics/swarm/species.components.ts';

export const MIDGE = Object.freeze({
  species: { name: 'Moucheron', hp: 100, size: 1, speedMps: 0.11, color: '#bfb36c' },
  crowd: { flock: { hitRadius: MIDGE_SPHERE_RADIUS }, swarm: 5, fuseReach: 1.2 },
} satisfies SpeciesRecipe);
