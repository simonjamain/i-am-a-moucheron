import { MODEL_DATA } from '../castor.data.ts';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { meshyMesh, texturedMeshyParts } from '../../../../engine/render/meshy-texture.ts';
import { gunMount } from '../../../../engine/render/gun-mount.ts';
import { group } from '../../../../engine/render/scene-nodes.ts';

// The remodelled Castor is one Meshy mesh whose movable pieces are separate
// islands; scripts/import-meshy-castor.py stores each piece around its pivot.
// Geometry, material and atlas are shared between Castors; pivots are per vehicle.
function piece(scene: Scene, name: string, parent: TransformNode): readonly number[] {
  const found = texturedMeshyParts(scene, MODEL_DATA).find(({ part }) => part.part === name);
  if (!found) throw Error('Missing Castor piece ' + name);
  meshyMesh(found, 'meshy-castor-' + name, parent);
  return found.part.pivot;
}

function pivotGroup(
  scene: Scene,
  parent: TransformNode,
  name: string,
  origin: readonly number[] = [0, 0, 0],
): { node: TransformNode; pivot: readonly number[] } {
  const node = group('castor-' + name, scene, parent);
  const pivot = piece(scene, name, node);
  node.position.set(pivot[0] - origin[0], pivot[1] - origin[1], pivot[2] - origin[2]);
  return { node, pivot };
}

export const CASTOR_WHEEL_COUNT = 6;

export function makeCastorModel(scene: Scene): TransformNode {
  const model = group('castor', scene);
  piece(scene, 'body', model);
  const wheels: TransformNode[] = [];
  for (let wheelIndex = 0; wheelIndex < CASTOR_WHEEL_COUNT; wheelIndex++)
    wheels.push(pivotGroup(scene, model, 'wheel' + wheelIndex).node);
  const { node: turret, pivot: yawPivot } = pivotGroup(scene, model, 'turret');
  const { node: pitch } = pivotGroup(scene, turret, 'gun', yawPivot);
  const muzzle = group('castor-muzzle', scene, pitch);
  muzzle.position.fromArray(MODEL_DATA.muzzle);
  gunMount(turret, pitch, muzzle);
  model.metadata = {
    preserveTexture: true,
    wheels,
    turrets: [turret],
    pilotMuzzles: [muzzle],
    muzzles: [muzzle],
    props: [],
  };
  return model;
}
