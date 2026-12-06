// Shared structural types for modules migrated to TypeScript (docs/typescript.md).
// Runtime-free: every export here is a type, erased by Node and Vite.

/** World coordinates in office metres: x (east), y (up), z (south). */
export type Vec3 = [number, number, number];
/** Horizontal office coordinates [x, z]. */
export type Vec2 = [number, number];
/** Any indexable xyz triple (tuple, Float32Array view, plain array). */
export type Vec3Like = ArrayLike<number>;
/** Mutable xyz object (THREE.Vector3 satisfies it). */
export interface XYZ {
  x: number;
  y: number;
  z: number;
}
/**
 * The three.js namespace injected into scene modules (`createPrimitives(THREE, scene)`): the WebGPU
 * build, which also carries the core classes and TSL (`T.TSL`).
 */
export type Three = typeof import('three/webgpu');

/**
 * Enemy species keys, derived from the species recipes (`SPECIES_RECIPES`, src/catalog/species.ts), re-exported
 * here for convenience. Exhaustive tables typed `Record<EnemyType, …>` make tsc list every
 * place a new species must be added.
 */
export type { EnemyType } from '../mechanics/waves/waves.rules.ts';

/**
 * A value not typed yet (vehicle models, arenas, papers on the client): named so that what is left to type
 * can be found. Snapshots are typed (`RoomSnapshot`, src/common/room-snapshot.ts).
 */
export type Untyped = any;
