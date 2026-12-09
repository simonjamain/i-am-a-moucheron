import { H2_DATA } from './helicopter.data.ts';
import { buildMeshyRig } from '../../../../engine/render/meshy-rig.ts';
import { gunMount } from '../../../../engine/render/gun-mount.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../../common/types.ts';

// Remodelled H2: five-blade main rotor (Y axis), tail rotor (X axis) and the
// copilot's nose gun (housing yaws, twin barrels elevate).
export function makeHelicopterModel(THREE: Three, scene: THREE.Object3D): THREE.Group {
  const { root: model, nodes, anchors } = buildMeshyRig(THREE, H2_DATA, 'h2');
  // Keep elevation on the original node; spin only the sculpted tubes around
  // their common longitudinal axis. No geometry or UV is modified.
  const spin = new THREE.Group();
  spin.position.set(0.0115, -0.0055, 0);
  for (const mesh of [...nodes.gunBarrel.children].filter(
    (child) => (child as THREE.Mesh).isMesh,
  )) {
    nodes.gunBarrel.remove(mesh);
    mesh.position.sub(spin.position);
    spin.add(mesh);
  }
  nodes.gunBarrel.add(spin);
  const muzzles = [0.027, -0.038].map((y) => {
    const point = new THREE.Object3D();
    point.position.set(0, y - spin.position.y, -0.5295);
    spin.add(point);
    return point;
  });
  nodes.gun.userData.muzzles = muzzles;
  let speed = 0;
  model.userData = {
    preserveTexture: true,
    turrets: [gunMount(nodes.gun, nodes.gunBarrel, anchors.muzzle[0])],
    rotor: nodes.rotor,
    tailRotor: nodes.tailRotor,
    prop: new THREE.Object3D(),
    wing: new THREE.Object3D(),
    gunSpin: spin,
    animateGun(deltaSeconds: number, firing: boolean): number {
      speed +=
        ((firing ? 60 : 0) - speed) *
        (1 - Math.exp(-Math.max(0, deltaSeconds) * (firing ? 12 : 7)));
      spin.rotation.z = (spin.rotation.z + speed * Math.max(0, deltaSeconds)) % (2 * Math.PI);
      return speed;
    },
  };
  scene.add(model);
  return model;
}
