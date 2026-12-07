// Shop layout: one column per category, items sorted from weakest (top) to
// strongest (bottom) by base price, which tracks power across the catalogue.
import { SHOP, type ShopItem } from '../../catalog/shop.ts';

/** One shop column: a category and its item keys. */
export interface ShopCategory {
  id: ShopItem['category'];
  title: string;
  items: string[];
}

const TITLES: Readonly<Record<ShopItem['category'], string>> = {
  air: 'Aéronefs',
  ground: 'Véhicules au sol',
  base: 'Installations',
};

/** The shop's columns in display order; equal prices keep the catalogue's order. */
export function shopColumns(shop: Readonly<Record<string, ShopItem>> = SHOP): ShopCategory[] {
  return (Object.keys(TITLES) as ShopItem['category'][])
    .map((id) => ({
      id,
      title: TITLES[id],
      items: Object.keys(shop)
        .filter((key) => shop[key].category === id)
        .map((key, order) => ({ key, order }))
        .sort(
          (first, second) =>
            shop[first.key].cost - shop[second.key].cost || first.order - second.order,
        )
        .map((entry) => entry.key),
    }))
    .filter((column) => column.items.length);
}
