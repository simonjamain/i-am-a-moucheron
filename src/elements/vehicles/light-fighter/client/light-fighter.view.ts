import { M1_DATA } from './light-fighter.data.ts';
import { buildMeshyRig } from '../../../../engine/render/meshy-rig.ts';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { rigWheels } from '../../../../mechanics/flight/aircraft-wheels.view.ts';

// Remodelled M1 light fighter: propeller and the two sculpted nose machine
// guns as muzzles. Damage shows as engine smoke, so the wing is not separate.
export function makeLightFighterModel(scene: Scene): TransformNode {
  const { root: model, nodes, anchors } = buildMeshyRig(scene, M1_DATA, 'm1');
  model.metadata = {
    preserveTexture: true,
    prop: nodes.prop,
    pilotMuzzles: anchors.gun,
    vehicleType: 'lightfighter',
  };
  rigWheels(model, nodes, 'lightfighter');
  return model;
}
