// Models stored as separated parts with encoded arrays and one texture atlas (the fixed flak
// guns, the howitzer: scripts/import-fixed-dca.py): a hidden template mesh per part, per
// scene and model, whose clones share its geometry and material.
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { decodeArray } from './encoded-arrays.ts';
import { meshFromArrays } from './geometry.ts';
import { litMaterial } from './materials.ts';
import { meshyTexture } from './meshy-texture.ts';
import { castShadow } from './shadows.ts';

/** One separated part, its arrays encoded. */
export interface EncodedPart {
  positions: string;
  normals: string;
  uvs: string;
  indices: string;
}
export interface EncodedModel<Name extends string = string> {
  parts: Record<Name, EncodedPart>;
  texture: string;
}

const templates = new WeakMap<Scene, Map<EncodedModel, Record<string, Mesh>>>();

/** The template of each part of `model` in `scene` (built once). */
export function partTemplates<Name extends string>(
  scene: Scene,
  model: EncodedModel<Name>,
  roughness: number,
): Record<Name, Mesh> {
  let models = templates.get(scene);
  if (!models) templates.set(scene, (models = new Map()));
  let parts = models.get(model);
  if (parts) return parts as Record<Name, Mesh>;
  const material = litMaterial(scene, 'encoded-part', {
    map: meshyTexture(scene, model.texture),
    roughness,
  });
  parts = {};
  for (const [name, part] of Object.entries(model.parts) as [Name, EncodedPart][]) {
    const template = meshFromArrays(`${name}-template`, scene, {
      positions: decodeArray(part.positions, Float32Array),
      normals: decodeArray(part.normals, Float32Array),
      uvs: decodeArray(part.uvs, Float32Array),
      indices: decodeArray(part.indices, Uint16Array),
    });
    template.material = material;
    template.setEnabled(false);
    parts[name] = template;
  }
  models.set(model, parts);
  return parts as Record<Name, Mesh>;
}

/** A shown copy of a part template, casting and receiving shadows. */
export function partMesh(template: Mesh, name: string, parent: TransformNode): Mesh {
  const mesh = template.clone(name, parent, true, false);
  mesh.setEnabled(true);
  castShadow(mesh);
  return mesh;
}
