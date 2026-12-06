import { MODEL_DATA as FLAKTRUCK } from '../flak-truck.data.ts';
import { buildMeshyRig, gunMount } from '../../../../engine/render/meshy-rig.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../../common/types.ts';

// Remodelled D2: truck towing an articulated trailer whose carriage yaws
// and whose twin guns elevate; pivots match src/mechanics/vehicle/vehicle-anchors.data.ts.
export function makeFlakTruckModel(THREE: Three, scene: THREE.Object3D): THREE.Group {
  const { root: model, nodes, anchors } = buildMeshyRig(THREE, FLAKTRUCK, 'flaktruck');
  model.userData = {
    preserveTexture: true,
    turrets: [gunMount(nodes.cannon, nodes.cannonGun, anchors.muzzle[0])],
    trailer: nodes.trailer,
    // Wheels (parts of the rig): the tractor's six, steered and spun, and the trailer's four.
    truckWheels: [0, 1, 2, 3, 4, 5].map((wheelIndex) => nodes['wheel' + wheelIndex]),
    trailerWheels: [0, 1, 2, 3].map((wheelIndex) => nodes['trailerWheel' + wheelIndex]),
    prop: new THREE.Object3D(),
    wing: new THREE.Object3D(),
  };
  scene.add(model);
  return model;
}
