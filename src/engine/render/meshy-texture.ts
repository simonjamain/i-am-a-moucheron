// Shared loader for offline-embedded Meshy UV atlases. No runtime GLTF decoder.
// Instances share immutable geometry and the original atlas (a hidden template mesh per part
// keeps them alive); moving groups are local.
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { decodeArray } from './encoded-arrays.ts';
import { meshFromArrays } from './geometry.ts';
import { litMaterial } from './materials.ts';
import { castShadow } from './shadows.ts';

/** One embedded part: base64 int16 positions, uint16 UVs and uint16 indices. */
export interface MeshyPartData {
  positions: string;
  uv: string;
  indices: string;
  [key: string]: unknown;
}
export interface MeshyTexturedData {
  texture: string;
  doubleSided?: boolean;
  parts: readonly MeshyPartData[];
}
export interface MeshyPartResource<P extends MeshyPartData = MeshyPartData> {
  part: P;
  /** Hidden mesh holding the part's geometry; `meshyMesh` draws copies of it. */
  template: Mesh;
  material: PBRMaterial;
}
const caches = new WeakMap<Scene, WeakMap<MeshyTexturedData, MeshyPartResource[]>>();

function unpack(encoded: string, signed: boolean, scale: number): Float32Array {
  const values = signed ? decodeArray(encoded, Int16Array) : decodeArray(encoded, Uint16Array);
  return Float32Array.from(values, (value) => value * scale);
}

/** A Meshy atlas texture (rows from the top, as the importers write UVs). */
export function meshyTexture(scene: Scene, source: string): Texture {
  return new Texture(typeof document === 'undefined' ? null : source, scene, {
    invertY: false,
  });
}

export function texturedMeshyParts<D extends MeshyTexturedData>(
  scene: Scene,
  data: D,
): MeshyPartResource<D['parts'][number]>[] {
  let byModel = caches.get(scene);
  if (!byModel) {
    byModel = new WeakMap<MeshyTexturedData, MeshyPartResource[]>();
    caches.set(scene, byModel);
  }
  let resources = byModel.get(data);
  if (!resources) {
    const material = litMaterial(scene, 'meshy', {
      map: meshyTexture(scene, data.texture),
      roughness: 0.85,
      doubleSided: data.doubleSided,
    });
    resources = data.parts.map((part) => {
      const template = meshFromArrays(
        'meshy-template',
        scene,
        {
          positions: unpack(part.positions, true, 0.0005),
          uvs: unpack(part.uv, false, 1 / 65535),
          indices: decodeArray(part.indices, Uint16Array),
        },
        { flat: true },
      );
      template.material = material;
      template.setEnabled(false);
      return { part, template, material };
    });
    byModel.set(data, resources);
  }
  return resources;
}

/** A shown copy of a part (shared geometry and material), casting and receiving shadows. */
export function meshyMesh(
  resource: MeshyPartResource,
  name: string,
  parent: TransformNode | null = null,
): Mesh {
  const mesh = resource.template.clone(name, parent, true, false);
  mesh.setEnabled(true);
  castShadow(mesh);
  return mesh;
}
