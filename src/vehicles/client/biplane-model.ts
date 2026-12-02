import { BIPLANE_DATA } from './meshy-biplane-data.ts';
import { BIPLANE_BOMBER_DATA } from './meshy-biplane-bomber-data.ts';
import { buildMeshyRig, gunMount } from '../../engine/render/meshy-rig.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../common/types.ts';
import { rigWheels } from '../aircraft-wheels.ts';

// Biplane fighter (M1 slot): propeller and one central machine gun, sculpted on
// the hull, whose muzzle is the single pilot barrel. Damage shows as engine
// smoke, so nothing else is separate.
export function makeBiplane(THREE: Three, scene: THREE.Object3D): THREE.Group {
  const { root: model, nodes, anchors } = buildMeshyRig(THREE, BIPLANE_DATA, 'biplane');
  model.userData = {
    preserveTexture: true,
    wing: new THREE.Object3D(),
    prop: nodes.prop,
    gunMeshes: [],
    pilotMuzzles: anchors.gun,
    vehicleType: 'fighter',
  };
  rigWheels(model, nodes, 'fighter');
  scene.add(model);
  return model;
}

// Biplane bomber (B3 slot): one propeller, a pilot and a rear gunner whose
// machine gun yaws and elevates on its ring (backward at rest).
export function makeBiplaneBomber(THREE: Three, scene: THREE.Object3D): THREE.Group {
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
