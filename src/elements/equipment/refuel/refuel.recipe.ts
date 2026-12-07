import type { PlacementFootprint, ShopOffer } from '../../../mechanics/shop/shop.components.ts';

// A refuelling station: repairs and refills the vehicles near it, for a fee.
export const REFUEL = {
  name: 'Station de ravitaillement',
  shop: {
    cost: 20,
    priceStep: 2,
    description:
      'Répare et recharge automatiquement les véhicules proches, même en mouvement, contre paiement.',
  } satisfies ShopOffer,
  footprint: { halfX: 6.1, halfZ: 3.7, height: 6.3, spacing: 6.3 } satisfies PlacementFootprint,
};
