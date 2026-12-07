import { M1_DATA } from './light-fighter.data.ts';
import { buildMeshyRig } from '../../../../engine/render/meshy-rig.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../../common/types.ts';
import { rigWheels } from '../../../../mechanics/flight/aircraft-wheels.view.ts';

// Remodelled M1 light fighter: propeller and the two sculpted nose machine
// guns as muzzles. Damage shows as engine smoke, so the wing is not separate.
export function makeLightFighterModel(THREE: Three, scene: THREE.Object3D): THREE.Group {
  const { root: model, nodes, anchors } = buildMeshyRig(THREE, M1_DATA, 'm1');
  model.userData = {
    preserveTexture: true,
    wing: new THREE.Object3D(),
    prop: nodes.prop,
    gunMeshes: [],
    pilotMuzzles: anchors.gun,
    vehicleType: 'lightfighter',
  };
  rigWheels(model, nodes, 'lightfighter');
  scene.add(model);
  return model;
}
