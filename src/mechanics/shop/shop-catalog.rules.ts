// Shop layout: one column per category, items sorted from weakest (top) to
// strongest (bottom) by base price, which tracks power across the catalogue.
import { SHOP } from './shop.rules.ts';
import type { ShopItem } from './shop.rules.ts';

/** One shop column: a category and its item keys. */
export interface ShopCategory {
  id: string;
  title: string;
  items: string[];
}

export const SHOP_CATEGORIES: readonly ShopCategory[] = Object.freeze([
  {
    id: 'air',
    title: 'Aéronefs',
    items: [
      'fighter',
      'lightfighter',
      'interceptor',
      'bomber',
      'medbomber',
      'spitfire',
      'helicopter',
      'flyingcastor',
    ],
  },
  { id: 'ground', title: 'Véhicules au sol', items: ['tank', 'castor', 'flaktruck'] },
  {
    id: 'base',
    title: 'Installations',
    items: ['bed', 'refuel', 'radar', 'dca', 'dcaRapid', 'dcaHeavy'],
  },
]);

// Columns in display order; items missing from every category land in a last
// "Autres" column so a new SHOP entry is never hidden.
export function shopColumns(
  shop: Readonly<Record<string, ShopItem | undefined>> = SHOP,
): ShopCategory[] {
  const listed = new Set(SHOP_CATEGORIES.flatMap((category) => category.items));
  const columns: ShopCategory[] = SHOP_CATEGORIES.map((category) => ({
    ...category,
    items: category.items.filter((item) => shop[item]),
  }));
  const others = Object.keys(shop).filter((key) => !listed.has(key));
  if (others.length) columns.push({ id: 'other', title: 'Autres', items: others });
  return columns
    .map((column) => ({
      ...column,
      // Stable sort: equal prices keep the order written above.
      items: column.items
        .map((key, order) => ({ key, order }))
        .sort(
          (first, second) =>
            shop[first.key]!.cost - shop[second.key]!.cost || first.order - second.order,
        )
        .map((entry) => entry.key),
    }))
    .filter((category) => category.items.length);
}
