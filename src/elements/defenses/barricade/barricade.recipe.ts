import type { BuildableRecipe } from '../../../mechanics/buildable/buildable.components.ts';
import { HALF_BRICK, WALL_SEGMENT } from './barricade.rules.ts';

// The LEGO wall: drawn on the floor, $0.25 per 48 mm after half-brick snapping, never rounded
// up to a full section. Ground insects cannot cross it and break it down.
export const BARRICADE = Object.freeze({
  name: 'Barricade',
  hp: 100,
  build: {
    traced: {
      section: WALL_SEGMENT,
      sectionPrice: 0.25,
      snapStep: HALF_BRICK,
      pieceLength: WALL_SEGMENT,
      minimum: { length: HALF_BRICK, refusal: 'Tracez au moins une demi-brique (12 mm).' },
      trailName: 'mur LEGO',
    },
    blocksWalkers: true,
  },
}) satisfies BuildableRecipe;
