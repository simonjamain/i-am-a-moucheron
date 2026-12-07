import { MODEL_DATA as STUKA } from './interceptor.data.ts';
import { buildMeshyRig } from '../../../../engine/render/meshy-rig.ts';
import { rigWheels } from '../../../../mechanics/flight/aircraft-wheels.view.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../../common/types.ts';

// Remodelled Stuka: gull wings, propeller and two wing guns; its belly bomb
// is part of the hull.
export function makeInterceptorModel(THREE: Three, scene: THREE.Object3D): THREE.Group {
  const { root: model, nodes, anchors } = buildMeshyRig(THREE, STUKA, 'stuka');
  model.userData = {
    wing: nodes.wing,
    prop: nodes.prop,
    gunMeshes: [],
    pilotMuzzles: anchors.gun,
    muzzles: anchors.gun,
    vehicleType: 'interceptor',
    preserveTexture: true,
  };
  rigWheels(model, nodes, 'interceptor');
  scene.add(model);
  return model;
}
