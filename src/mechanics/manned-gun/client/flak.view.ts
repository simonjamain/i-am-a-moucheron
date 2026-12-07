import { MAP } from '../../../common/scale.ts';
import type * as THREE from 'three/webgpu';
import type { Three, Vec3 } from '../../../common/types.ts';
import { decodeArray } from '../../../engine/render/encoded-arrays.ts';

/** One separated part of a flak model, its arrays encoded (scripts/import-fixed-dca.py). */
interface EncodedPart {
  positions: string;
  normals: string;
  uvs: string;
  indices: string;
}
/** The generated data of a fixed flak gun: base, yawing mount and pitching barrels. */
export interface FlakModelData {
  parts: Record<'base' | 'mount' | 'barrels', EncodedPart>;
  pivot: number[];
  muzzles: number[][];
  texture: string;
}
/** Where a flak gun stands (scaled reference coordinates). */
export interface FlakPlacement {
  x?: number;
  y?: number;
  z?: number;
}
interface FlakShared {
  material: THREE.MeshStandardMaterial;
  geometries: Record<string, THREE.BufferGeometry>;
}
const cache = new WeakMap<Three, Map<FlakModelData, FlakShared>>();

function shared(THREE: Three, model: FlakModelData): FlakShared {
  if (!cache.has(THREE)) cache.set(THREE, new Map());
  const models = cache.get(THREE)!;
  if (models.has(model)) return models.get(model)!;
  const texture =
    typeof document === 'undefined'
      ? new THREE.Texture()
      : new THREE.TextureLoader().load(model.texture);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85 });
  const geometries: Record<string, THREE.BufferGeometry> = {};
  for (const [name, part] of Object.entries(model.parts)) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(decodeArray(part.positions, Float32Array), 3),
    );
    geometry.setAttribute(
      'normal',
      new THREE.BufferAttribute(decodeArray(part.normals, Float32Array), 3),
    );
    geometry.setAttribute('uv', new THREE.BufferAttribute(decodeArray(part.uvs, Float32Array), 2));
    geometry.setIndex(new THREE.BufferAttribute(decodeArray(part.indices, Uint16Array), 1));
    geometries[name] = geometry;
  }
  const result = { material, geometries };
  models.set(model, result);
  return result;
}

/** A fixed flak gun built from its data, with its gunner's `seat`, at `placement`. */
export function buildFlakModel(
  THREE: Three,
  model: FlakModelData,
  seat: Vec3,
  placement: FlakPlacement,
): THREE.Group {
  const { x = 0, y = 0, z = 0 } = placement;
  const { material, geometries } = shared(THREE, model);
  const root = new THREE.Group();
  root.position.set(x, y, z);
  root.scale.setScalar(MAP.ratio);
  const yaw = new THREE.Group();
  const pitch = new THREE.Group();
  root.add(yaw);
  yaw.add(pitch);
  pitch.position.fromArray(model.pivot);
  for (const [name, parent] of [
    ['base', root],
    ['mount', yaw],
    ['barrels', pitch],
  ] as const) {
    const mesh = new THREE.Mesh(geometries[name], material);
    mesh.userData.meshyShared = true;
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    if (name === 'base') root.userData.baseMesh = mesh;
  }
  const muzzles = model.muzzles.map((point) => {
    const muzzle = new THREE.Object3D();
    muzzle.position.fromArray(point);
    pitch.add(muzzle);
    return muzzle;
  });
  yaw.userData.pitch = pitch;
  Object.assign(root.userData, {
    yaw,
    pitch,
    muzzles,
    barrel: 0,
    shotAt: 0,
    rapidCooldown: 0,
    seat,
  });
  return root;
}
