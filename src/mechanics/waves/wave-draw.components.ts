// How the wave director draws a species, as its recipe declares it (`wave`); a species without
// this part is only born from another one (src/mechanics/waves/server/wave-preparation.rules.ts).

/** Pack sizes, from `min` on the first wave to `max` at a reference power of 2 400. */
export interface PackSize {
  readonly min: number;
  readonly max: number;
  /** Most packs of that species in one wave. */
  readonly groups?: number;
}
export interface WaveSpec {
  readonly pack: PackSize;
  /**
   * It comes in crowds: its packs mostly share an entrance and a path, a remainder too small
   * for a pack joins its last one, and its members leave the portal between these many seconds
   * apart (the fewest for the biggest pack). Other species leave by their power.
   */
  readonly crowd?: { readonly memberGapSeconds: readonly [number, number] };
  /**
   * It opens every wave with a pack worth this share of the budget, leaving after `seconds`
   * plus a whole number of seconds drawn below `jitterSeconds`.
   */
  readonly opening?: {
    readonly share: number;
    readonly seconds?: number;
    readonly jitterSeconds?: number;
  };
}
