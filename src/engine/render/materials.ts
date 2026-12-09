// The game's materials (docs/rendering.md): lit ones (PBR, never metallic) and unlit ones, all
// with a logarithmic depth buffer, the only depth that holds an insect's centimetres and the
// office's forty metres in one image. Colours are given as display colours ('#rrggbb' or
// 0xrrggbb) and lit in linear light.
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Material } from '@babylonjs/core/Materials/material.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture.js';
import type { Scene } from '@babylonjs/core/scene.js';

/** A display colour: '#rrggbb' or 0xrrggbb. */
export type ColorValue = string | number;

/** Linear light of a display colour. */
export function linearColor(color: ColorValue): Color3 {
  return displayColor(color).toLinearSpace(true);
}
/** A display colour as Babylon's (still in display space). */
export function displayColor(color: ColorValue): Color3 {
  if (typeof color === 'number')
    return Color3.FromInts((color >> 16) & 255, (color >> 8) & 255, color & 255);
  return Color3.FromHexString(color.length === 4 ? expandShortHex(color) : color);
}
const expandShortHex = (hex: string): string =>
  '#' + [...hex.slice(1)].map((digit) => digit + digit).join('');

interface CommonOptions {
  /** Display colour multiplied with the texture (white by default). */
  color?: ColorValue;
  map?: BaseTexture | null;
  /** Both sides drawn (back faces culled by default). */
  doubleSided?: boolean;
  /** Below 1: blended over what is behind. */
  opacity?: number;
  /** Blended even at full opacity (the texture's alpha). */
  transparent?: boolean;
  /** Added to what is behind instead of covering it. */
  additive?: boolean;
  /** False: does not hide what is drawn after it. */
  depthWrite?: boolean;
  /** False: drawn over everything. */
  depthTest?: boolean;
}
export interface LitOptions extends CommonOptions {
  roughness?: number;
  emissive?: ColorValue;
  emissiveIntensity?: number;
}

function applyCommon(material: PBRMaterial, options: CommonOptions): PBRMaterial {
  material.metallic = 0;
  // Enough for the office (sky, sun, lamps) or the purgatory; hidden lights do not count.
  material.maxSimultaneousLights = 8;
  material.useLogarithmicDepth = true;
  material.albedoColor = linearColor(options.color ?? '#ffffff');
  if (options.map) material.albedoTexture = options.map;
  material.backFaceCulling = !options.doubleSided;
  material.twoSidedLighting = !!options.doubleSided;
  const opacity = options.opacity ?? 1;
  material.alpha = opacity;
  if (opacity < 1 || options.transparent || options.additive) {
    material.transparencyMode = Material.MATERIAL_ALPHABLEND;
    if (options.map) material.useAlphaFromAlbedoTexture = true;
  }
  if (options.additive) material.alphaMode = Constants.ALPHA_ADD;
  if (options.depthWrite === false) material.disableDepthWrite = true;
  if (options.depthTest === false) material.depthFunction = Constants.ALWAYS;
  return material;
}

/** A lit, rough, non-metallic surface (three.js's MeshStandardMaterial as the game used it). */
export function litMaterial(scene: Scene, name: string, options: LitOptions = {}): PBRMaterial {
  const material = applyCommon(new PBRMaterial(name, scene), options);
  material.roughness = options.roughness ?? 1;
  if (options.emissive !== undefined)
    material.emissiveColor = linearColor(options.emissive).scale(options.emissiveIntensity ?? 1);
  if (options.emissive !== undefined && options.map) material.emissiveTexture = options.map;
  return material;
}

/** An unlit surface: its colour (times its texture) whatever the lights; fog still applies. */
export function unlitMaterial(
  scene: Scene,
  name: string,
  options: CommonOptions = {},
): PBRMaterial {
  const material = applyCommon(new PBRMaterial(name, scene), options);
  material.unlit = true;
  return material;
}

/** Sets an unlit or lit material's colour (display colour). */
export function setColor(material: PBRMaterial, color: ColorValue): void {
  displayColor(color).toLinearSpaceToRef(material.albedoColor, true);
}
