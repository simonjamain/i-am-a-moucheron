import { B3_DATA } from './medium-bomber.data.ts';
import { buildMeshyRig } from '../../../../engine/render/meshy-rig.ts';
import { gunMount } from '../../../../engine/render/gun-mount.ts';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { rigWheels } from '../../../../mechanics/flight/aircraft-wheels.view.ts';

// Remodelled B3: two propellers, detachable-looking wings for damage, and the
// three gunner turrets in seat order (dorsal, tail, ventral). The tail and
// ventral guns keep their sculpted rest pose until a gunner aims them.
export function makeMediumBomberModel(scene: Scene): TransformNode {
  const { root: model, nodes, anchors } = buildMeshyRig(scene, B3_DATA, 'b3');
  const turrets = ['dorsal', 'tail', 'ventral'].map((name) =>
    gunMount(nodes[name], nodes[name + 'Gun'], anchors[name + 'Muzzle'][0]),
  );
  const props = [nodes.propLeft, nodes.propRight];
  model.metadata = {
    preserveTexture: true,
    turrets,
    props,
    prop: props[0],
  };
  rigWheels(model, nodes, 'medbomber');
  return model;
}
