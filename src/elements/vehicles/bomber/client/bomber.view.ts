import { BIPLANE_BOMBER_DATA } from './bomber.data.ts';
import { buildMeshyRig } from '../../../../engine/render/meshy-rig.ts';
import { gunMount } from '../../../../engine/render/gun-mount.ts';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { rigWheels } from '../../../../mechanics/flight/aircraft-wheels.view.ts';

// Biplane bomber (B3 slot): one propeller, a pilot and a rear gunner whose
// machine gun yaws and elevates on its ring (backward at rest).
export function makeBomberModel(scene: Scene): TransformNode {
  const {
    root: model,
    nodes,
    anchors,
  } = buildMeshyRig(scene, BIPLANE_BOMBER_DATA, 'biplane-bomber');
  const turrets = [gunMount(nodes.dorsal, nodes.dorsalGun, anchors.dorsalMuzzle[0])];
  model.metadata = {
    preserveTexture: true,
    turrets,
    props: [nodes.prop],
    prop: nodes.prop,
  };
  rigWheels(model, nodes, 'bomber');
  return model;
}
