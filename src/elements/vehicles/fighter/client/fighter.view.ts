import { BIPLANE_DATA } from './fighter.data.ts';
import { buildMeshyRig } from '../../../../engine/render/meshy-rig.ts';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { rigWheels } from '../../../../mechanics/flight/aircraft-wheels.view.ts';

// Biplane fighter (M1 slot): propeller and one central machine gun, sculpted on
// the hull, whose muzzle is the single pilot barrel. Damage shows as engine
// smoke, so nothing else is separate.
export function makeFighterModel(scene: Scene): TransformNode {
  const { root: model, nodes, anchors } = buildMeshyRig(scene, BIPLANE_DATA, 'biplane');
  model.metadata = {
    preserveTexture: true,
    prop: nodes.prop,
    pilotMuzzles: anchors.gun,
    vehicleType: 'fighter',
  };
  rigWheels(model, nodes, 'fighter');
  return model;
}
