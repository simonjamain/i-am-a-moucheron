import { MODEL_DATA as STUKA } from './interceptor.data.ts';
import { buildMeshyRig } from '../../../../engine/render/meshy-rig.ts';
import { rigWheels } from '../../../../mechanics/flight/aircraft-wheels.view.ts';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

// Remodelled Stuka: gull wings, propeller and two wing guns; its belly bomb
// is part of the hull.
export function makeInterceptorModel(scene: Scene): TransformNode {
  const { root: model, nodes, anchors } = buildMeshyRig(scene, STUKA, 'stuka');
  model.metadata = {
    prop: nodes.prop,
    pilotMuzzles: anchors.gun,
    muzzles: anchors.gun,
    vehicleType: 'interceptor',
    preserveTexture: true,
  };
  rigWheels(model, nodes, 'interceptor');
  return model;
}
