// The world's haze, drawn as the scene's fog in one of two styles:
// - the office: exponential-squared distance fog plus the cloud layer under the ceiling
//   (its heights in src/world/office/office-fog.rules.ts);
// - Saint Pierre's sky: things melt into the sky's own colour in their direction (the dome's
//   gradient) with distance, and below the sky floor, so what lies under the office's clouds
//   never shows from the sky, which stays blue all around.
// The style is a uniform: switching costs no shader compilation.
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase.js';
import { RegisterMaterialPlugin } from '@babylonjs/core/Materials/materialPluginManager.js';
import { clearUnusedLightDefines } from '../../engine/render/light-defines.ts';
import type { Material } from '@babylonjs/core/Materials/material.js';
import type { MaterialDefines } from '@babylonjs/core/Materials/materialDefines.js';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer.js';
import type { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Scene } from '@babylonjs/core/scene.js';
import { linearColor } from '../../engine/render/materials.ts';
import { setBackground } from '../../engine/render/renderer.ts';
import {
  FOG_START_RATIO,
  OFFICE_CLOUD_TOP,
  OFFICE_DISTANCE_FOG,
  OFFICE_HAZE,
} from '../office/office-fog.rules.ts';
import { SKY_HAZE, SKY_LOOK } from '../purgatory/purgatory-clouds.view.ts';

export { OFFICE_HAZE } from '../office/office-fog.rules.ts';
export type FogStyle = 'office' | 'sky';

interface WorldFog {
  style: FogStyle;
  /** The office's cloud layer: where it starts and how thick it is. */
  start: number;
  thickness: number;
  zenith: Color3;
  horizon: Color3;
}
const fogs = new WeakMap<Scene, WorldFog>();

// Office: the haze's optical depth integrated along the view ray through the layer, added to
// the usual exponential-squared distance fog (three.js's FogExp2: the view depth, not the
// distance). Sky: linear in distance between near and far, and fully hazed below the floor.
// Both replace Babylon's fog factor and colour, kept in linear space.
const FOG_VISIBILITY = `float fog;
vec3 worldFogColor;
if (worldFogStyle < 0.5) {
  float officeFogCamera = max(0.0, vEyePosition.y - worldFogLayer.x);
  float officeFogPoint = max(0.0, vPositionW.y - worldFogLayer.x);
  float officeFogRise = vPositionW.y - vEyePosition.y;
  float officeFogAverage = abs(officeFogRise) < 0.000001
    ? officeFogCamera / worldFogLayer.y
    : (officeFogPoint * officeFogPoint - officeFogCamera * officeFogCamera) / (officeFogRise * 2.0 * worldFogLayer.y);
  float officeFogDepth = vFogDistance.z;
  float officeFogOptical = max(0.0, officeFogAverage) * length(vPositionW - vEyePosition.xyz) * 9.0
    + vFogInfos.w * vFogInfos.w * officeFogDepth * officeFogDepth;
  fog = exp(-officeFogOptical);
  worldFogColor = vFogColor;
} else {
  vec3 skyFogRay = vPositionW - vEyePosition.xyz;
  float skyFogUp = normalize(skyFogRay).y;
  worldFogColor = mix(worldFogHorizon, worldFogZenith, pow(smoothstep(0.0, 1.0, abs(skyFogUp)), 0.65));
  float skyFogRange = smoothstep(worldFogSky.x, worldFogSky.y, length(skyFogRay));
  float skyFogUnder = smoothstep(worldFogSky.z, worldFogSky.z - worldFogSky.w, vPositionW.y);
  fog = 1.0 - max(skyFogRange, skyFogUnder);
}`;

class WorldFogPlugin extends MaterialPluginBase {
  constructor(material: Material) {
    super(material, 'WorldFog', 300, { WORLD_FOG: false });
    this._enable(true);
  }
  override prepareDefines(defines: MaterialDefines, scene: Scene): void {
    defines.WORLD_FOG = fogs.has(scene);
    // Every lit material has this plugin, and it runs after Babylon has counted the lights.
    clearUnusedLightDefines(defines);
  }
  override getUniforms() {
    return {
      ubo: [
        { name: 'worldFogStyle', size: 1, type: 'float' },
        { name: 'worldFogLayer', size: 2, type: 'vec2' },
        { name: 'worldFogSky', size: 4, type: 'vec4' },
        { name: 'worldFogZenith', size: 3, type: 'vec3' },
        { name: 'worldFogHorizon', size: 3, type: 'vec3' },
      ],
      fragment: `#ifdef WORLD_FOG
uniform float worldFogStyle;
uniform vec2 worldFogLayer;
uniform vec4 worldFogSky;
uniform vec3 worldFogZenith;
uniform vec3 worldFogHorizon;
#endif`,
    };
  }
  override bindForSubMesh(uniformBuffer: UniformBuffer, scene: Scene): void {
    const fog = fogs.get(scene);
    if (!fog) return;
    uniformBuffer.updateFloat('worldFogStyle', fog.style === 'sky' ? 1 : 0);
    uniformBuffer.updateFloat2('worldFogLayer', fog.start, fog.thickness);
    uniformBuffer.updateFloat4(
      'worldFogSky',
      SKY_HAZE.near,
      SKY_HAZE.far,
      SKY_HAZE.floor,
      SKY_HAZE.depth,
    );
    uniformBuffer.updateColor3('worldFogZenith', fog.zenith);
    uniformBuffer.updateColor3('worldFogHorizon', fog.horizon);
  }
  override getCustomCode(shaderType: string) {
    if (shaderType !== 'fragment') return null;
    return {
      '!float fog=CalcFogFactor\\(\\);': `#ifdef WORLD_FOG\n${FOG_VISIBILITY}\n#else\nfloat fog=CalcFogFactor();\nvec3 worldFogColor=vFogColor;\n#endif`,
      '!fog=toLinearSpace\\(fog\\);': '#ifndef WORLD_FOG\nfog=toLinearSpace(fog);\n#endif',
      '!=mix\\(vFogColor,': '=mix(worldFogColor,',
    };
  }
  override getClassName(): string {
    return 'WorldFogPlugin';
  }
}

let registered = false;
/**
 * Gives `scene` the world's haze, in the office's style: background, distance fog and the cloud
 * layer below `cloudTop`. Call before creating the scene's materials (the plugin joins new
 * materials).
 */
export function installWorldFog(scene: Scene, cloudTop: number = OFFICE_CLOUD_TOP): void {
  const start = cloudTop * FOG_START_RATIO;
  fogs.set(scene, {
    style: 'office',
    start,
    thickness: cloudTop - start,
    zenith: linearColor(SKY_LOOK.zenith),
    horizon: linearColor(SKY_LOOK.horizon),
  });
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = OFFICE_DISTANCE_FOG;
  scene.fogColor = linearColor(OFFICE_HAZE);
  setFogStyle(scene, 'office');
  if (registered) return;
  registered = true;
  RegisterMaterialPlugin('WorldFog', (material) =>
    fogs.has(material.getScene()) ? new WorldFogPlugin(material) : null,
  );
}

/** Switches `scene`'s haze (and background) to the office's or the sky's. */
export function setFogStyle(scene: Scene, style: FogStyle): void {
  const fog = fogs.get(scene);
  if (!fog) return;
  fog.style = style;
  setBackground(scene, style === 'sky' ? SKY_LOOK.horizon : OFFICE_HAZE);
}
