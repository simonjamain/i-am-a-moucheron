import { BIPLANE_DATA } from './fighter.data.ts';
import { buildMeshyRig } from '../../../../engine/render/meshy-rig.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../../common/types.ts';
import { rigWheels } from '../../../../mechanics/flight/aircraft-wheels.view.ts';

// Biplane fighter (M1 slot): propeller and one central machine gun, sculpted on
// the hull, whose muzzle is the single pilot barrel. Damage shows as engine
// smoke, so nothing else is separate.
export function makeFighterModel(THREE: Three, scene: THREE.Object3D): THREE.Group {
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
