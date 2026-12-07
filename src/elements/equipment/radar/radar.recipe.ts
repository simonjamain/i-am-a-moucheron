import type { ShopOffer } from '../../../mechanics/shop/shop.components.ts';

// A radar: shows the enemies around it on the map.
export const RADAR = {
  name: 'Radar',
  shop: {
    cost: 10,
    priceStep: 2,
    description: 'Révèle les ennemis dans un cylindre de rayon 2 m sur la carte.',
  } satisfies ShopOffer,
};
