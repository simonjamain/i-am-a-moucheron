import { orientedBox } from '../../engine/physics/oriented-collider.ts';
import { MODEL_DATA as REFUEL } from './meshy-refuel-data.ts';
import { MODEL_DATA as RADAR } from './meshy-radar-data.ts';
import { texturedMeshyParts } from '../../engine/render/meshy-texture.ts';
import type { OrientedBox3 } from '../../engine/physics/oriented-collider.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../common/types.ts';

export type ServiceStationKind = 'radar' | 'refuel';

export function makeServiceStation(T: Three, kind: ServiceStationKind): THREE.Group {
  const model = new T.Group();
  for (const { part, geometry, material } of texturedMeshyParts(
    T,
    kind === 'radar' ? RADAR : REFUEL,
  )) {
    const pivot = new T.Group();
    pivot.position.fromArray(part.pivot);
    if (kind === 'refuel') {
      pivot.position.multiplyScalar(3);
      pivot.scale.setScalar(3);
    }
    const mesh = new T.Mesh(geometry, material);
    mesh.name = `meshy-${kind}-${part.part}`;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.meshyShared = true;
    pivot.add(mesh);
    model.add(pivot);
    if (part.part === 'antenna') model.userData.dish = pivot;
  }
  return model;
}
export function animateRadar(model: THREE.Object3D, deltaSeconds: number, active = true): void {
  if (active && model.userData.dish)
    model.userData.dish.rotation.y =
      (model.userData.dish.rotation.y + deltaSeconds) % (2 * Math.PI);
}

export function makeInstallationCollider(T: Three, model: THREE.Object3D): OrientedBox3 {
  model.updateWorldMatrix(true, true);
  const inverse = model.matrixWorld.clone().invert();
  const bounds = new T.Box3();
  model.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    mesh.geometry.computeBoundingBox();
    bounds.union(
      mesh.geometry
        .boundingBox!.clone()
        .applyMatrix4(new T.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld)),
    );
  });
  const scale = new T.Vector3().setFromMatrixScale(model.matrixWorld);
  bounds.min.multiply(scale);
  bounds.max.multiply(scale);
  const position = model.getWorldPosition(new T.Vector3());
  bounds.min.y += position.y;
  bounds.max.y += position.y;
  const angle = new T.Euler().setFromQuaternion(
    model.getWorldQuaternion(new T.Quaternion()),
    'YXZ',
  ).y;
  const broad = bounds
    .clone()
    .applyMatrix4(new T.Matrix4().makeRotationY(angle).setPosition(position.x, 0, position.z));
  return orientedBox(T, broad, {
    x: position.x,
    z: position.z,
    c: Math.cos(angle),
    s: Math.sin(angle),
    bounds,
  });
}

// Keep the established refuel helper available to existing callers.
export const makeRefuelCollider = makeInstallationCollider;
