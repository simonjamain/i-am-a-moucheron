import type { BuildableRecipe } from '../../../mechanics/buildable/buildable.components.ts';

// Sticky tape: drawn on the floor in one strip, $1 per 20 cm pro rata, never under a cent.
export const STICKY_TAPE = Object.freeze({
  name: 'Ruban',
  width: 0.03,
  build: { traced: { section: 0.2, sectionPrice: 1, trailName: 'ruban' } },
}) satisfies BuildableRecipe;
