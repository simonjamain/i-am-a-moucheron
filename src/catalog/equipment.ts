import { BED } from '../elements/equipment/bed/bed.recipe.ts';
import { REFUEL } from '../elements/equipment/refuel/refuel.recipe.ts';
import { RADAR } from '../elements/equipment/radar/radar.recipe.ts';
import type { PlacementFootprint } from '../mechanics/shop/shop.components.ts';

// The installations a player places in the base, each described by its recipe in
// src/elements/equipment/.
export const EQUIPMENT = Object.freeze({ bed: BED, refuel: REFUEL, radar: RADAR });
export type EquipmentKind = keyof typeof EQUIPMENT;
const FOOTPRINT_BY_KIND: Readonly<Record<string, object>> = EQUIPMENT;
/** The room an installation of that kind takes, if its recipe sets one. */
export const equipmentFootprint = (kind: string): PlacementFootprint | undefined =>
  Object.hasOwn(EQUIPMENT, kind) && 'footprint' in FOOTPRINT_BY_KIND[kind]
    ? (FOOTPRINT_BY_KIND[kind].footprint as PlacementFootprint)
    : undefined;
