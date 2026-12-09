// The canopy a walker opens when falling: a half sphere above the body, held by four cords.
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Material } from '@babylonjs/core/Materials/material.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { group } from '../../../engine/render/scene-nodes.ts';

/** A parachute in the walker's model units (its feet at the origin), under `parent`. */
export function makeParachute(
  scene: Scene,
  material: (color: string) => Material,
  parent: TransformNode,
): TransformNode {
  const chute = group('parachute', scene);
  chute.parent = parent;
  const canopy = CreateSphere(
    'parachute-canopy',
    { diameter: 3.2, segments: 6, slice: 0.5, sideOrientation: Mesh.DOUBLESIDE },
    scene,
  );
  canopy.material = material('#eee6bb');
  canopy.position.y = 4;
  canopy.parent = chute;
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      const top = new Vector3(x, 4, z),
        bottom = new Vector3(x * 0.3, 1.6, z * 0.2),
        along = top.subtract(bottom);
      const cord = CreateCylinder(
        'parachute-cord',
        { diameter: 0.03, height: along.length(), tessellation: 4 },
        scene,
      );
      cord.material = material('#eee9cb');
      cord.position = Vector3.Center(top, bottom);
      // The cylinder stands along +Y; its axis turns along the cord.
      cord.rotationQuaternion = Quaternion.FromUnitVectorsToRef(
        Vector3.UpReadOnly,
        along.normalizeToNew(),
        new Quaternion(),
      );
      cord.parent = chute;
    }
  return chute;
}
