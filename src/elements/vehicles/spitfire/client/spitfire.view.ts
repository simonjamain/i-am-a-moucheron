import { MODEL_DATA as SPITFIRE } from './spitfire.data.ts';
import { buildMeshyRig } from '../../../../engine/render/meshy-rig.ts';
import { rigWheels } from '../../../../mechanics/flight/aircraft-wheels.view.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../../common/types.ts';

// Remodelled Spitfire: real propeller, wings and six wing-gun muzzles.
export function makeSpitfireModel(THREE: Three, scene: THREE.Object3D): THREE.Group {
  const { root: model, nodes, anchors } = buildMeshyRig(THREE, SPITFIRE, 'spitfire');
  model.userData = {
    wing: nodes.wing,
    prop: nodes.prop,
    gunMeshes: [],
    pilotMuzzles: anchors.gun,
    muzzles: anchors.gun,
    vehicleType: 'spitfire',
    preserveTexture: true,
  };
  rigWheels(model, nodes, 'spitfire');
  scene.add(model);
  return model;
}
