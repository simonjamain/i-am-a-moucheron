import { VEHICLES } from './vehicles.ts';
import { EQUIPMENT } from './equipment.ts';
import { FIXED_DCA } from './fixed-flak.ts';
import type { ShopOffer } from '../mechanics/shop/shop.components.ts';

/** A shop entry: a vehicle bought to place, or an installation of the base. */
export interface ShopItem extends ShopOffer {
  readonly name: string;
  readonly kind: 'vehicle' | 'placement';
  /** Its column in the shop. */
  readonly category: 'air' | 'ground' | 'base';
}
interface Sold {
  readonly name: string;
  readonly shop?: ShopOffer;
  readonly wheels?: unknown;
}

const entries = (
  elements: Readonly<Record<string, Sold>>,
  kind: ShopItem['kind'],
): [string, ShopItem][] =>
  Object.entries(elements).flatMap(([key, element]): [string, ShopItem][] =>
    element.shop
      ? [
          [
            key,
            {
              ...element.shop,
              name: element.shop.name ?? element.name,
              kind,
              category: kind === 'placement' ? 'base' : element.wheels ? 'ground' : 'air',
            },
          ],
        ]
      : [],
  );

type SoldKey<Elements> = {
  [Key in keyof Elements]: Elements[Key] extends { shop: ShopOffer } ? Key : never;
}[keyof Elements];
export type ShopKey =
  SoldKey<typeof VEHICLES> | SoldKey<typeof EQUIPMENT> | SoldKey<typeof FIXED_DCA>;

// Everything the shop sells, from the recipes that have a `shop` offer.
export const SHOP = Object.freeze(
  Object.fromEntries([
    ...entries(VEHICLES, 'vehicle'),
    ...entries(EQUIPMENT, 'placement'),
    ...entries(FIXED_DCA, 'placement'),
  ]),
) as Readonly<Record<ShopKey, ShopItem>>;
