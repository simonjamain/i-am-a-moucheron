import { MODEL_DATA } from './flying-castor.data.ts';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { meshyMesh, texturedMeshyParts } from '../../../../engine/render/meshy-texture.ts';
import { group } from '../../../../engine/render/scene-nodes.ts';

// Castor volant: one Meshy mesh whose two tandem rotors (hub and three blades
// each) are separate islands; scripts/import-meshy-flying-castor.py stores each
// rotor around its vertical axis. Geometry, material and atlas are shared
// between helicopters; the rotor groups are per vehicle. Nose toward -Z.
export const FLYING_CASTOR_ROTORS = Object.freeze(['rotorFront', 'rotorRear'] as const);
// Version 355: the helicopter was too big, everything shrinks by 30 %. The
// profile (span, length, gear in vehicles.ts) follows the same factor.
export const FLYING_CASTOR_SCALE = 0.7;

export function makeFlyingCastorModel(scene: Scene): TransformNode {
  const model = group('flying-castor', scene);
  const rig = group('flying-castor-rig', scene, model);
  rig.scaling.setAll(FLYING_CASTOR_SCALE);
  const rotors: TransformNode[] = [];
  for (const resource of texturedMeshyParts(scene, MODEL_DATA)) {
    const name = resource.part.part;
    if (name === 'body') {
      meshyMesh(resource, 'meshy-flying-castor-body', rig);
      continue;
    }
    const rotor = group(name, scene, rig);
    rotor.position.fromArray(resource.part.pivot as number[]);
    meshyMesh(resource, 'meshy-flying-castor-' + name, rotor);
    rotors.push(rotor);
  }
  if (rotors.length !== FLYING_CASTOR_ROTORS.length) throw Error('Missing Castor volant rotor');
  // Engine smoke under each rotor hub (damage shows as smoke, never as a change of shape).
  const engines = rotors.map((rotor) => {
    const anchor = group('engine-smoke', scene, rig);
    anchor.position.copyFrom(rotor.position);
    anchor.position.y -= 0.4;
    return anchor;
  });
  model.metadata = {
    engines,
    preserveTexture: true,
    // Tandem rotors turn in opposite directions (no tail rotor).
    rotor: rotors[0],
    counterRotor: rotors[1],
    rotors,
    props: [],
  };
  return model;
}
