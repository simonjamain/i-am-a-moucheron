import type { BuildableRecipe } from '../../../mechanics/buildable/buildable.components.ts';

// A sugar sachet: ground insects within its radius walk to it and stop to eat.
export const SUGAR = Object.freeze({
  name: 'Sucre',
  cost: 3,
  bait: { radius: 0.15, mealSeconds: 4 },
  build: { airdrop: {} },
}) satisfies BuildableRecipe;
