import { BIPLANE_BOMBER_DATA } from './bomber.data.ts';
import { buildMeshyRig } from '../../../../engine/render/meshy-rig.ts';
import { gunMount } from '../../../../engine/render/gun-mount.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../../common/types.ts';
import { rigWheels } from '../../../../mechanics/flight/aircraft-wheels.view.ts';

// Biplane bomber (B3 slot): one propeller, a pilot and a rear gunner whose
// machine gun yaws and elevates on its ring (backward at rest).
export function makeBomberModel(THREE: Three, scene: THREE.Object3D): THREE.Group {
  const {
    root: model,
    nodes,
    anchors,
  } = buildMeshyRig(THREE, BIPLANE_BOMBER_DATA, 'biplane-bomber');
  const turrets = [gunMount(nodes.dorsal, nodes.dorsalGun, anchors.dorsalMuzzle[0])];
  model.userData = {
    preserveTexture: true,
    turrets,
    props: [nodes.prop],
    prop: nodes.prop,
    wing: new THREE.Object3D(),
  };
  rigWheels(model, nodes, 'bomber');
  scene.add(model);
  return model;
}
