// The physics engine, Havok (docs/physics-engine.md): one WebAssembly module, the same in the
// browser and on the server. The rest of the game reaches it through rigid-world.ts, never
// through Havok's own functions.
import HavokPhysics, { type HavokPhysicsWithBindings } from '@babylonjs/havok';

/** The loaded Havok module. */
export type Havok = HavokPhysicsWithBindings;

let loading: Promise<Havok> | null = null;

/**
 * Loads Havok once (2 MB of WebAssembly): the browser fetches the file the build emitted next
 * to the script; Node reads it from the package, which has no fetch for files.
 */
export function loadPhysics(): Promise<Havok> {
  loading ??= (async () => {
    if (typeof document !== 'undefined') return HavokPhysics();
    const { readFile } = await import(/* @vite-ignore */ 'node:fs/promises');
    const wasm = new URL('HavokPhysics.wasm', import.meta.resolve('@babylonjs/havok'));
    return HavokPhysics({ wasmBinary: Uint8Array.from(await readFile(wasm)).buffer });
  })();
  return loading;
}
