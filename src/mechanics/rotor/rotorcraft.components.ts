// A rotorcraft's airframe, as its recipe declares it (`helicopter`): measured on the model's
// mesh islands (scripts/split-vehicle-parts.mjs), model units, x to the right, y up, the nose
// towards -z.
export interface HeliGeometry {
  /** Scale of the model in the game relative to the mesh data these numbers come from. */
  scale?: number;
  /** Height of the wheel or skid bottoms (model units). */
  ground: number;
  /** Springs: mount point at the wheel hub (model units), share of the weight. */
  gears: readonly { x: number; z: number; share: number; grip: number }[];
  com: readonly number[];
  boxes: readonly { name: string; half: readonly number[]; at: readonly number[] }[];
  /** Rotor discs (model units): centre and radius. */
  discs: readonly { at: readonly number[]; radius: number }[];
  size: { span: number; length: number; height: number };
}
