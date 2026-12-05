// Shared loader for offline-embedded Meshy UV atlases. No runtime GLTF decoder.
// Instances share immutable geometry and the original atlas; moving groups are local.
import type * as THREE from 'three/webgpu';
import type { Three } from '../../common/types.ts';
import { decodeArray } from './encoded-arrays.ts';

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
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
}
const caches = new WeakMap<Three, WeakMap<MeshyTexturedData, MeshyPartResource[]>>();

function unpack(encoded: string, signed: boolean, scale: number): Float32Array {
  const values = signed ? decodeArray(encoded, Int16Array) : decodeArray(encoded, Uint16Array);
  return Float32Array.from(values, (value) => value * scale);
}

export function texturedMeshyParts<D extends MeshyTexturedData>(
  THREE: Three,
  data: D,
): MeshyPartResource<D['parts'][number]>[] {
  let byModel = caches.get(THREE);
  if (!byModel) {
    byModel = new WeakMap<MeshyTexturedData, MeshyPartResource[]>();
    caches.set(THREE, byModel);
  }
  let resources = byModel.get(data);
  if (!resources) {
    const texture =
      typeof document === 'undefined'
        ? new THREE.Texture()
        : new THREE.TextureLoader().load(data.texture);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false;
    const material = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.85,
      flatShading: true,
      side: data.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    });
    resources = data.parts.map((part) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(unpack(part.positions, true, 0.0005), 3),
      );
      geometry.setAttribute('uv', new THREE.BufferAttribute(unpack(part.uv, false, 1 / 65535), 2));
      geometry.setIndex(new THREE.BufferAttribute(decodeArray(part.indices, Uint16Array), 1));
      geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      return { part, geometry, material };
    });
    byModel.set(data, resources);
  }
  return resources;
}
