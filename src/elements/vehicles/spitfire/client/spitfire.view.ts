import { MODEL_DATA as SPITFIRE } from './spitfire.data.ts';
import { buildMeshyRig } from '../../../../engine/render/meshy-rig.ts';
import { rigWheels } from '../../../../mechanics/flight/aircraft-wheels.view.ts';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

// Remodelled Spitfire: real propeller, wings and six wing-gun muzzles.
export function makeSpitfireModel(scene: Scene): TransformNode {
  const { root: model, nodes, anchors } = buildMeshyRig(scene, SPITFIRE, 'spitfire');
  model.metadata = {
    prop: nodes.prop,
    pilotMuzzles: anchors.gun,
    muzzles: anchors.gun,
    vehicleType: 'spitfire',
    preserveTexture: true,
  };
  rigWheels(model, nodes, 'spitfire');
  return model;
}
