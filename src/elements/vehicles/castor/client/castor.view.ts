import { MODEL_DATA } from '../castor.data.ts';
import { texturedMeshyParts } from '../../../../engine/render/meshy-texture.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../../common/types.ts';

// The remodelled Castor is one Meshy mesh whose movable pieces are separate
// islands; scripts/import-meshy-castor.py stores each piece around its pivot.
// Geometry, material and atlas are shared between Castors; pivots are per vehicle.
function piece(THREE: Three, name: string): { mesh: THREE.Mesh; pivot: readonly number[] } {
  const found = texturedMeshyParts(THREE, MODEL_DATA).find(({ part }) => part.part === name);
  if (!found) throw Error('Missing Castor piece ' + name);
  const mesh = new THREE.Mesh(found.geometry, found.material);
  mesh.name = 'meshy-castor-' + name;
  mesh.userData.meshyShared = true;
  mesh.castShadow = mesh.receiveShadow = true;
  return { mesh, pivot: found.part.pivot };
}

function pivotGroup(
  THREE: Three,
  parent: THREE.Object3D,
  name: string,
  origin: readonly number[] = [0, 0, 0],
): { group: THREE.Group; pivot: readonly number[] } {
  const { mesh, pivot } = piece(THREE, name);
  const group = new THREE.Group();
  group.position.set(pivot[0] - origin[0], pivot[1] - origin[1], pivot[2] - origin[2]);
  group.add(mesh);
  parent.add(group);
  return { group, pivot };
}

export const CASTOR_WHEEL_COUNT = 6;

export function makeCastorModel(THREE: Three, scene: THREE.Object3D): THREE.Group {
  const model = new THREE.Group();
  model.add(piece(THREE, 'body').mesh);
  const wheels: THREE.Group[] = [];
  for (let wheelIndex = 0; wheelIndex < CASTOR_WHEEL_COUNT; wheelIndex++)
    wheels.push(pivotGroup(THREE, model, 'wheel' + wheelIndex).group);
  const { group: turret, pivot: yawPivot } = pivotGroup(THREE, model, 'turret');
  const { group: pitch } = pivotGroup(THREE, turret, 'gun', yawPivot);
  const muzzle = new THREE.Object3D();
  muzzle.position.fromArray(MODEL_DATA.muzzle);
  pitch.add(muzzle);
  turret.userData = { pitch, muzzle, coaxMuzzle: muzzle };
  model.userData = {
    preserveTexture: true,
    wheels,
    turrets: [turret],
    pilotMuzzles: [muzzle],
    muzzles: [muzzle],
    prop: new THREE.Object3D(),
    wing: new THREE.Object3D(),
  };
  scene.add(model);
  return model;
}
