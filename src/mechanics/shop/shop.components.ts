// What an element's recipe says about selling it in the shop (`shop`): the catalogue
// (src/catalog/shop.ts) gathers every recipe that has one.

/** How the shop sells an element. */
export interface ShopOffer {
  /** Its name in the shop, when it differs from the element's own. */
  readonly name?: string;
  readonly cost: number;
  readonly description: string;
  /** Dollars added to the price by each one already bought or installed. */
  readonly priceStep?: number;
  /** The most it ever costs. */
  readonly priceCap?: number;
}
/** Room an item takes where it stands (metres): half sizes, headroom, spacing from others. */
export interface PlacementFootprint {
  readonly halfX: number;
  readonly halfZ: number;
  readonly height: number;
  /** Distance kept from any other item, both ways; else the anti-aircraft spacing. */
  readonly spacing?: number;
  /** Rests on the highest contact under it (vehicles on uneven decor). */
  readonly rugged?: true;
}
