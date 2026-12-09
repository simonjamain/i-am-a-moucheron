import { MODEL_DATA } from './bed.data.ts';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { meshyMesh, texturedMeshyParts } from '../../../../engine/render/meshy-texture.ts';
import { group } from '../../../../engine/render/scene-nodes.ts';

// One static, open drawer bed. Its original geometry and atlas are shared by
// placed beds, placement previews and purchase thumbnails.
export function makeBed(scene: Scene): TransformNode {
  const root = group('bed', scene);
  for (const resource of texturedMeshyParts(scene, MODEL_DATA)) {
    const mesh = meshyMesh(resource, 'meshy-drawer-bed', root);
    mesh.position.fromArray(resource.part.pivot as number[]);
  }
  return root;
}
