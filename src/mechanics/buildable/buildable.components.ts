/** A construction drawn from one end to the other, priced by the length it covers. */
export interface TracedOffer {
  /** Length of one priced section, in office metres (a wall segment, 20 cm of tape). */
  readonly section: number;
  readonly sectionPrice: number;
  /** Drawn lengths snap down to whole steps of this (walls: half bricks); else kept as drawn. */
  readonly snapStep?: number;
  /** Built as pieces of at most this length (walls: one segment each); else in one piece. */
  readonly pieceLength?: number;
  /** Shortest length, and the refusal below it. */
  readonly minimum?: { readonly length: number; readonly refusal: string };
  /** What the Castor lays while it drives, as its status line names it. */
  readonly trailName: string;
}
/** Built from the Castor only; at most `max` stand in a room, its own kind and `sharedWith`. */
export interface CastorLimit {
  readonly max: number;
  readonly sharedWith?: readonly string[];
  /** The refusal away from a Castor. */
  readonly away: string;
  /** The refusal once `max` stand. */
  readonly full: string;
}
/** Dropped by the Castor volant below it, turned like it. */
export interface AirdropOffer {
  /** A traced construction is dropped as one strip this long, in office metres. */
  readonly stripMetres?: number;
}
/** How players set an element down on the floor or on furniture. */
export interface BuildOffer {
  /** Drawn from one end to the other; else set down at one point, for the recipe's `cost`. */
  readonly traced?: TracedOffer;
  readonly castor?: CastorLimit;
  /** Ground insects cannot cross it, and recompute their paths when it stands or falls. */
  readonly blocksWalkers?: boolean;
  /** The Castor volant drops it; else it is not dropped. */
  readonly airdrop?: AirdropOffer;
}
/** A bait ground insects walk to and eat at. */
export interface Bait {
  readonly radius: number;
  readonly mealSeconds: number;
}
/** What the buildable mechanic reads from an element's recipe. */
export interface BuildableRecipe {
  /** Its name, on the build wheel. */
  readonly name: string;
  readonly build: BuildOffer;
  /** Price of a point construction. */
  readonly cost?: number;
  readonly hp?: number;
  readonly ammo?: number;
  /** Width of a traced strip (tape), in office metres. */
  readonly width?: number;
  readonly bait?: Bait;
  /** Holds the small walkers that cross it a moment and slows the others. */
  readonly sticky?: true;
}
