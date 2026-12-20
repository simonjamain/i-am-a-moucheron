// Babylon turns off a material's `LIGHT<n>` flags when a mesh loses a light, but leaves the
// light's falloff flag on. The leftover changes nothing in the shader, yet it is part of the
// program's name: the same material under the same lights was compiled again whenever it had
// been lit by more lights before (the office's lamps, then Saint Pierre's sky).
import type { MaterialDefines } from '@babylonjs/core/Materials/materialDefines.js';

const FALLOFFS = ['LIGHT_FALLOFF_PHYSICAL', 'LIGHT_FALLOFF_GLTF', 'LIGHT_FALLOFF_STANDARD'];

/** Turns off the falloff flags of the lights `defines` no longer counts. */
export function clearUnusedLightDefines(defines: MaterialDefines): void {
  const flags = defines as unknown as Record<string, unknown>;
  const used = Number(flags.LIGHTCOUNT) || 0,
    most = Number(flags.MAXLIGHTCOUNT) || 0;
  for (let light = used; light < most; light++)
    for (const falloff of FALLOFFS) if (flags[falloff + light]) flags[falloff + light] = false;
}
