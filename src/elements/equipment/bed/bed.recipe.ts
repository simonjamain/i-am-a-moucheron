import type { PlacementFootprint, ShopOffer } from '../../../mechanics/shop/shop.components.ts';

// A respawn bed placed in the base: a player signs its contract to come back there.
export const BED = {
  name: 'Lit de réapparition',
  shop: {
    cost: 15,
    priceStep: 2,
    description: 'Signez un contrat personnel au lit pour choisir votre retour après purgatoire.',
  } satisfies ShopOffer,
  footprint: { halfX: 3, halfZ: 2.1, height: 3.2 } satisfies PlacementFootprint,
};
