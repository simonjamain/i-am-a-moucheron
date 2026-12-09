import { H2_DATA } from './helicopter.data.ts';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { buildMeshyRig } from '../../../../engine/render/meshy-rig.ts';
import { gunMount } from '../../../../engine/render/gun-mount.ts';
import { eulerRotation, group } from '../../../../engine/render/scene-nodes.ts';

// Remodelled H2: five-blade main rotor (Y axis), tail rotor (X axis) and the
// copilot's nose gun (housing yaws, twin barrels elevate).
export function makeHelicopterModel(scene: Scene): TransformNode {
  const { root: model, nodes, anchors } = buildMeshyRig(scene, H2_DATA, 'h2');
  // Keep elevation on the original node; spin only the sculpted tubes around
  // their common longitudinal axis. No geometry or UV is modified.
  const spin = group('h2-gun-spin', scene, nodes.gunBarrel);
  spin.position.set(0.0115, -0.0055, 0);
  for (const mesh of nodes.gunBarrel.getChildMeshes(true)) {
    mesh.parent = spin;
    mesh.position.subtractInPlace(spin.position);
  }
  const muzzles = [0.027, -0.038].map((y, muzzleIndex) => {
    const point = group(`h2-muzzle-${muzzleIndex}`, scene, spin);
    point.position.set(0, y - spin.position.y, -0.5295);
    return point;
  });
  const turret = gunMount(nodes.gun, nodes.gunBarrel, anchors.muzzle[0]);
  turret.metadata.muzzles = muzzles;
  let speed = 0;
  model.metadata = {
    preserveTexture: true,
    turrets: [turret],
    rotor: nodes.rotor,
    tailRotor: nodes.tailRotor,
    props: [],
    gunSpin: spin,
    animateGun(deltaSeconds: number, firing: boolean): number {
      speed +=
        ((firing ? 60 : 0) - speed) *
        (1 - Math.exp(-Math.max(0, deltaSeconds) * (firing ? 12 : 7)));
      const rotation = eulerRotation(spin);
      rotation.z = (rotation.z + speed * Math.max(0, deltaSeconds)) % (2 * Math.PI);
      return speed;
    },
  };
  return model;
}
