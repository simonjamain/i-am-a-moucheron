// Two bounded-cost presets for the same lights, meshes and 2048² shadow map.
// "landing" remains a candidate until the issue #11 WebGL comparison is accepted.
// Intensities are Babylon's: a hemispheric light lights π times more than three.js's did at
// the same intensity, so the sky values are the old ones divided by π.
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import type { Scene } from '@babylonjs/core/scene.js';

export interface ShadowPreset {
  filter: 'hard' | 'pcf';
  ambient: number;
  sunlight: number;
}
export type ShadowPresetName = 'baseline' | 'landing';
export const SHADOW_PRESETS: Readonly<Record<ShadowPresetName, Readonly<ShadowPreset>>> =
  Object.freeze({
    baseline: Object.freeze({ filter: 'pcf', ambient: 2.5 / Math.PI, sunlight: 3 }),
    // Issue #135: same dark, contrasted landing shadows, with slightly blurred
    // edges (PCF over a few texels) instead of hard, aliased edges; wider
    // blurs washed out the small vehicle shadows (checked on rendered close-ups).
    landing: Object.freeze({ filter: 'pcf', ambient: 1.5 / Math.PI, sunlight: 4 }),
  });

/** Sets the scene's sky and sun to a preset (the sun's shadow map filters as it says). */
export function applyShadowPreset(
  scene: Scene,
  sunShadows: ShadowGenerator | null,
  name: string = 'landing',
): Readonly<ShadowPreset> {
  const preset = SHADOW_PRESETS[name as ShadowPresetName];
  if (!preset) throw Error('Unknown shadow preset: ' + name);
  for (const light of scene.lights) {
    if (light instanceof HemisphericLight) light.intensity = preset.ambient;
    if (light instanceof DirectionalLight) light.intensity = preset.sunlight;
  }
  if (sunShadows) sunShadows.usePercentageCloserFiltering = preset.filter === 'pcf';
  return preset;
}
