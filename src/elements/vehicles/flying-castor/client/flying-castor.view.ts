import { MODEL_DATA } from './flying-castor.data.ts';
import { texturedMeshyParts } from '../../../../engine/render/meshy-texture.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../../common/types.ts';

// Castor volant: one Meshy mesh whose two tandem rotors (hub and three blades
// each) are separate islands; scripts/import-meshy-flying-castor.py stores each
// rotor around its vertical axis. Geometry, material and atlas are shared
// between helicopters; the rotor groups are per vehicle. Nose toward -Z.
export const FLYING_CASTOR_ROTORS = Object.freeze(['rotorFront', 'rotorRear'] as const);
// Version 355: the helicopter was too big, everything shrinks by 30 %. The
// profile (span, length, gear in vehicles.ts) follows the same factor.
export const FLYING_CASTOR_SCALE = 0.7;

export function makeFlyingCastorModel(THREE: Three, scene: THREE.Object3D): THREE.Group {
  const model = new THREE.Group();
  const rig = new THREE.Group();
  rig.name = 'flying-castor-rig';
  rig.scale.setScalar(FLYING_CASTOR_SCALE);
  model.add(rig);
  const rotors: THREE.Group[] = [];
  for (const { part, geometry, material } of texturedMeshyParts(THREE, MODEL_DATA)) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'meshy-flying-castor-' + part.part;
    mesh.userData.meshyShared = true;
    mesh.castShadow = mesh.receiveShadow = true;
    if (part.part === 'body') {
      rig.add(mesh);
      continue;
    }
    const group = new THREE.Group();
    group.name = part.part;
    group.position.fromArray(part.pivot);
    group.add(mesh);
    rig.add(group);
    rotors.push(group);
  }
  if (rotors.length !== FLYING_CASTOR_ROTORS.length) throw Error('Missing Castor volant rotor');
  // Engine smoke under each rotor hub (damage shows as smoke, never as a change of shape).
  const engines = rotors.map((rotor) => {
    const anchor = new THREE.Object3D();
    anchor.name = 'engine-smoke';
    anchor.position.copy(rotor.position).add(new THREE.Vector3(0, -0.4, 0));
    rig.add(anchor);
    return anchor;
  });
  model.userData = {
    engines,
    preserveTexture: true,
    // Tandem rotors turn in opposite directions (no tail rotor).
    rotor: rotors[0],
    counterRotor: rotors[1],
    rotors,
    prop: new THREE.Object3D(),
    wing: new THREE.Object3D(),
  };
  scene.add(model);
  return model;
}
