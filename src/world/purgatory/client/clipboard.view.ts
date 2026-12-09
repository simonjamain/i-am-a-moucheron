// The clipboard on Saint Pierre's counter (docs/purgatory-scene.md): clicking it
// opens the papers. Owner-supplied model, imported by scripts/import-clipboard.py.
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { meshFromArrays } from '../../../engine/render/geometry.ts';
import { litMaterial } from '../../../engine/render/materials.ts';
import { castShadow } from '../../../engine/render/shadows.ts';
import { CLIPBOARD_DATA as D } from './clipboard.data.ts';

/** Size of the clipboard in metres: width (x), thickness (y), length (z). */
export const CLIPBOARD_SIZE = D.size;

/** A clipboard lying flat, in metres: bottom at y = 0, clip toward -Z. */
export function createClipboard(scene: Scene): TransformNode {
  const group = new TransformNode('porte-bloc', scene);
  for (const part of D.groups) {
    const mesh = meshFromArrays('porte-bloc-' + part.name, scene, {
      positions: D.positions,
      normals: D.normals,
      indices: part.indices,
    });
    const material = litMaterial(scene, 'porte-bloc', { roughness: 0.55 });
    // The source colours are linear.
    material.albedoColor.set(part.color[0], part.color[1], part.color[2]);
    mesh.material = material;
    mesh.parent = group;
    castShadow(mesh);
  }
  return group;
}
