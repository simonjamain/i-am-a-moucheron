// The office's cloud layer drawn as the scene's fog (its heights in office-fog.rules.ts).
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase.js';
import { RegisterMaterialPlugin } from '@babylonjs/core/Materials/materialPluginManager.js';
import type { Material } from '@babylonjs/core/Materials/material.js';
import type { MaterialDefines } from '@babylonjs/core/Materials/materialDefines.js';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer.js';
import { Scene } from '@babylonjs/core/scene.js';
import { linearColor } from '../../engine/render/materials.ts';
import { setBackground } from '../../engine/render/renderer.ts';
import {
  FOG_START_RATIO,
  OFFICE_CLOUD_TOP,
  OFFICE_DISTANCE_FOG,
  OFFICE_HAZE,
} from './office-fog.rules.ts';

export { OFFICE_HAZE } from './office-fog.rules.ts';

/** The cloud layer of each scene that has one: where it starts and how thick it is. */
const layers = new WeakMap<Scene, { start: number; thickness: number }>();

// The haze's optical depth integrated along the view ray through the layer, added to the usual
// exponential-squared distance fog (three.js's FogExp2: the view depth, not the distance).
// Replaces Babylon's fog factor, kept as is in linear space.
const FOG_VISIBILITY = `float officeFogCamera = max(0.0, vEyePosition.y - officeFogLayer.x);
float officeFogPoint = max(0.0, vPositionW.y - officeFogLayer.x);
float officeFogRise = vPositionW.y - vEyePosition.y;
float officeFogAverage = abs(officeFogRise) < 0.000001
  ? officeFogCamera / officeFogLayer.y
  : (officeFogPoint * officeFogPoint - officeFogCamera * officeFogCamera) / (officeFogRise * 2.0 * officeFogLayer.y);
float officeFogDepth = vFogDistance.z;
float officeFogOptical = max(0.0, officeFogAverage) * length(vPositionW - vEyePosition.xyz) * 9.0
  + vFogInfos.w * vFogInfos.w * officeFogDepth * officeFogDepth;
float fog = exp(-officeFogOptical);`;

class OfficeFogPlugin extends MaterialPluginBase {
  constructor(material: Material) {
    super(material, 'OfficeFog', 300, { OFFICE_FOG: false });
    this._enable(true);
  }
  override prepareDefines(defines: MaterialDefines, scene: Scene): void {
    defines.OFFICE_FOG = layers.has(scene);
  }
  override getUniforms() {
    return {
      ubo: [{ name: 'officeFogLayer', size: 2, type: 'vec2' }],
      fragment: '#ifdef OFFICE_FOG\nuniform vec2 officeFogLayer;\n#endif',
    };
  }
  override bindForSubMesh(uniformBuffer: UniformBuffer, scene: Scene): void {
    const layer = layers.get(scene);
    if (layer) uniformBuffer.updateFloat2('officeFogLayer', layer.start, layer.thickness);
  }
  override getCustomCode(shaderType: string) {
    if (shaderType !== 'fragment') return null;
    return {
      '!float fog=CalcFogFactor\\(\\);': `#ifdef OFFICE_FOG\n${FOG_VISIBILITY}\n#else\nfloat fog=CalcFogFactor();\n#endif`,
      '!fog=toLinearSpace\\(fog\\);': '#ifndef OFFICE_FOG\nfog=toLinearSpace(fog);\n#endif',
    };
  }
  override getClassName(): string {
    return 'OfficeFogPlugin';
  }
}

let registered = false;
/**
 * Gives `scene` the office's haze: background, distance fog and the cloud layer below
 * `cloudTop`. Call before creating the scene's materials (the plugin joins new materials).
 */
export function installOfficeFog(scene: Scene, cloudTop: number = OFFICE_CLOUD_TOP): void {
  const start = cloudTop * FOG_START_RATIO;
  layers.set(scene, { start, thickness: cloudTop - start });
  setBackground(scene, OFFICE_HAZE);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = OFFICE_DISTANCE_FOG;
  scene.fogColor = linearColor(OFFICE_HAZE);
  if (registered) return;
  registered = true;
  RegisterMaterialPlugin('OfficeFog', (material) =>
    layers.has(material.getScene()) ? new OfficeFogPlugin(material) : null,
  );
}
