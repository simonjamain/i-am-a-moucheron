import { MODEL_DATA } from './bed.data.ts';
import { texturedMeshyParts } from '../../../../engine/render/meshy-texture.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../../common/types.ts';

// One static, open drawer bed. Its original geometry and atlas are shared by
// placed beds, placement previews and purchase thumbnails.
export function makeBed(THREE: Three): THREE.Group {
  const root = new THREE.Group();
  for (const { part, geometry, material } of texturedMeshyParts(THREE, MODEL_DATA)) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.fromArray(part.pivot);
    mesh.name = 'meshy-drawer-bed';
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.meshyShared = true;
    root.add(mesh);
  }
  return root;
}
