// A rotorcraft's airframe, as its recipe declares it (`rotor`), and the component its vehicle
// carries once it has a rig. Measured on the model's mesh islands
// (scripts/split-vehicle-parts.mjs), model units, x to the right, y up, the nose towards -z.
import { Refs } from '../../engine/ecs/ecs.ts';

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

/** The vehicle flies on a rotor: its rig is a `HeliRig`. */
export const Rotor = new Refs<HeliGeometry>();
