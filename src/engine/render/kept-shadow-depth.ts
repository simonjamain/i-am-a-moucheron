// The shadow program of a material that deforms its vertices itself (the insect batches' vertex
// animation) is made by Babylon's ShadowDepthWrapper from the material's colour program. Babylon
// throws it away whenever the material takes another colour program, and names every new one
// afresh: each time the view came back from Saint Pierre's sky to the office (other lights,
// other colour programs), every batch's shadow program was compiled again, a freeze of a tenth
// of a second or more. Here the shadow programs are kept by the colour program they were made
// from, and found again when the material returns to it.
import type { Effect } from '@babylonjs/core/Materials/effect.js';
import type { Material } from '@babylonjs/core/Materials/material.js';
import { ShadowDepthWrapper } from '@babylonjs/core/Materials/shadowDepthWrapper.js';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import type { SubMesh } from '@babylonjs/core/Meshes/subMesh.js';
import type { Scene } from '@babylonjs/core/scene.js';

/** A shadow program of the wrapper, as Babylon keeps it for a sub-mesh and a shadow map. */
interface DepthEntry {
  mainDrawWrapper: { effect: Effect | null };
}
/** The wrapper's private parts this file relies on (Babylon 9). */
interface WrapperInternals {
  _subMeshToEffect: Map<SubMesh | null, [Effect, number]>;
  _subMeshToDepthWrapper: {
    mm: Map<SubMesh | null, Map<ShadowGenerator, DepthEntry>>;
    get(subMesh: SubMesh | null, generator: ShadowGenerator): DepthEntry | undefined;
    set(subMesh: SubMesh | null, generator: ShadowGenerator, entry: DepthEntry): void;
  };
  _deleteDepthWrapperEffect(subMesh: SubMesh | null): void;
  _makeEffect(
    subMesh: SubMesh | null,
    defines: string[],
    generator: ShadowGenerator,
    passId: number,
  ): Effect | null;
}

/**
 * The shadow depth wrapper of `material`, keeping its shadow programs across the material's
 * changes of colour program. With a Babylon whose wrapper is built otherwise, it is Babylon's
 * own wrapper, unchanged.
 */
export function keptShadowDepth(material: Material, scene: Scene): ShadowDepthWrapper {
  const wrapper = new ShadowDepthWrapper(material, scene);
  const internals = wrapper as unknown as WrapperInternals;
  if (
    typeof internals._deleteDepthWrapperEffect !== 'function' ||
    typeof internals._makeEffect !== 'function' ||
    !(internals._subMeshToEffect instanceof Map) ||
    !(internals._subMeshToDepthWrapper?.mm instanceof Map)
  )
    return wrapper;
  /** Shadow programs set aside, by sub-mesh then by the colour program they were made from. */
  const kept = new Map<SubMesh | null, Map<Effect, Map<ShadowGenerator, DepthEntry>>>();
  /** The colour program each sub-mesh's current shadow programs were made from. */
  const madeFrom = new Map<SubMesh | null, Effect>();
  const make = internals._makeEffect.bind(wrapper),
    dispose = wrapper.dispose.bind(wrapper);
  // Babylon calls this when the sub-mesh takes another colour program: its shadow programs are
  // set aside instead of released.
  internals._deleteDepthWrapperEffect = (subMesh) => {
    const entries = internals._subMeshToDepthWrapper.mm.get(subMesh),
      source = madeFrom.get(subMesh);
    if (!entries) return;
    if (source) {
      let bySource = kept.get(subMesh);
      if (!bySource) kept.set(subMesh, (bySource = new Map()));
      let byGenerator = bySource.get(source);
      if (!byGenerator) bySource.set(source, (byGenerator = new Map()));
      for (const [generator, entry] of entries) byGenerator.set(generator, entry);
    } else for (const entry of entries.values()) entry.mainDrawWrapper.effect?.dispose();
    internals._subMeshToDepthWrapper.mm.delete(subMesh);
    madeFrom.delete(subMesh);
  };
  internals._makeEffect = (subMesh, defines, generator, passId) => {
    const source = internals._subMeshToEffect.get(subMesh)?.[0];
    if (source) {
      if (!internals._subMeshToDepthWrapper.get(subMesh, generator)) {
        const entry = kept.get(subMesh)?.get(source)?.get(generator);
        if (entry) internals._subMeshToDepthWrapper.set(subMesh, generator, entry);
      }
      madeFrom.set(subMesh, source);
    }
    return make(subMesh, defines, generator, passId);
  };
  wrapper.dispose = () => {
    for (const bySource of kept.values())
      for (const byGenerator of bySource.values())
        for (const entry of byGenerator.values()) entry.mainDrawWrapper.effect?.dispose();
    kept.clear();
    madeFrom.clear();
    dispose();
  };
  return wrapper;
}
