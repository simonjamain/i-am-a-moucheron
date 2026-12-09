// Materials written as GLSL, for what the material factories cannot draw (glows, rims, clouds).
// They take part in the logarithmic depth like every other material; the scene's fog does not
// reach them. Their colours are linear, tone-mapped with the rest of the image.
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial.js';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore.js';
import type { Scene } from '@babylonjs/core/scene.js';

export interface GlslOptions {
  /** Vertex shader: declares its own inputs, ends `main` with `#include<logDepthVertex>`. */
  vertex: string;
  /** Fragment shader: ends `main` with `#include<logDepthFragment>`. */
  fragment: string;
  attributes?: string[];
  /** Uniforms; Babylon fills `world`, `view`, `projection`, `viewProjection`, `cameraPosition`. */
  uniforms?: string[];
  samplers?: string[];
  defines?: string[];
  /** Blended over what is behind (premultiplied when `additive`). */
  transparent?: boolean;
  additive?: boolean;
  doubleSided?: boolean;
  /** False: does not hide what is drawn after it. */
  depthWrite?: boolean;
  /** False: drawn over everything. */
  depthTest?: boolean;
}

/** A shader that draws a mesh with position and normal, in world space: the common vertex stage. */
export const WORLD_VERTEX = `precision highp float;
attribute vec3 position;
attribute vec3 normal;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec3 vPositionW;
varying vec3 vNormalW;
#include<logDepthDeclaration>
void main(void) {
  vec4 worldPosition = world * vec4(position, 1.0);
  vPositionW = worldPosition.xyz;
  vNormalW = normalize(mat3(world) * normal);
  gl_Position = viewProjection * worldPosition;
  #include<logDepthVertex>
}`;

let shaderCount = 0;
/** A material of `scene` drawn by `options`' shaders. */
export function glslMaterial(scene: Scene, name: string, options: GlslOptions): ShaderMaterial {
  const key = `glsl${shaderCount++}`;
  ShaderStore.ShadersStore[key + 'VertexShader'] = options.vertex;
  ShaderStore.ShadersStore[key + 'FragmentShader'] = options.fragment.includes(
    'logDepthDeclaration',
  )
    ? options.fragment
    : options.fragment.replace(/void main/, '#include<logDepthDeclaration>\nvoid main');
  const material = new ShaderMaterial(name, scene, key, {
    attributes: options.attributes ?? ['position', 'normal'],
    uniforms: ['world', 'viewProjection', ...(options.uniforms ?? [])],
    samplers: options.samplers ?? [],
    defines: options.defines ?? [],
    needAlphaBlending: !!(options.transparent || options.additive),
  });
  material.useLogarithmicDepth = true;
  material.backFaceCulling = !options.doubleSided;
  if (options.additive) material.alphaMode = Constants.ALPHA_ADD;
  if (options.depthWrite === false) material.disableDepthWrite = true;
  if (options.depthTest === false) material.depthFunction = Constants.ALWAYS;
  return material;
}

/**
 * Camera-facing quads of a 1 × 1 plane, as thin instances or as a mesh of their own: the world
 * matrix gives the centre (translation) and the size (its first column's length). With
 * `ROTATED`, that column's direction in x and y also turns the quad in the screen; with
 * `SCREEN_SIZE`, the size is a fraction of the view height at any distance (three.js's sprites
 * without size attenuation). The instance colour (`thinInstanceSetBuffer('color', …)`) reaches
 * the fragment as `vColor`; `vUV` runs 0 to 1 across the quad.
 */
export const BILLBOARD_VERTEX = `precision highp float;
attribute vec3 position;
attribute vec2 uv;
#include<instancesDeclaration>
uniform mat4 view;
uniform mat4 viewProjection;
varying vec2 vUV;
varying vec4 vColor;
#include<logDepthDeclaration>
void main(void) {
  #include<instancesVertex>
  vec3 centre = finalWorld[3].xyz;
  float size = length(finalWorld[0].xyz);
  vec2 corner = position.xy;
  #ifdef ROTATED
  vec2 axis = finalWorld[0].xy / max(size, 1e-12);
  corner = vec2(corner.x * axis.x - corner.y * axis.y, corner.x * axis.y + corner.y * axis.x);
  #endif
  #ifdef SCREEN_SIZE
  size *= abs((view * vec4(centre, 1.0)).z);
  #endif
  vec3 right = vec3(view[0][0], view[1][0], view[2][0]);
  vec3 up = vec3(view[0][1], view[1][1], view[2][1]);
  gl_Position = viewProjection * vec4(centre + (right * corner.x + up * corner.y) * size, 1.0);
  vUV = uv;
  #ifdef INSTANCESCOLOR
  vColor = instanceColor;
  #else
  vColor = vec4(1.0);
  #endif
  #include<logDepthVertex>
}`;
