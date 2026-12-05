// The placement ghosts: a translucent copy of everything that can be placed (fixed AA,
// installations, vehicles), hidden until a placement shows one (placement-frame.ts).
import * as THREE from 'three/webgpu';
import { FIXED_DCA, isFixedDca } from '../fixed-dca.ts';
import type { FixedDcaKind } from '../fixed-dca.ts';
import { makeFixedDca } from './fixed-dca-model.ts';
import { VEHICLES, vehicleUnit } from '../../vehicles/fleet.ts';
import type { Boarding } from '../../vehicles/client/boarding.ts';

/** Ghost colour of the vehicles. */
const GHOST_VEHICLE_COLOUR = '#badb84';
const GHOST_OPACITY = 0.45;

export function makePlacementGhosts(
  scene: THREE.Scene,
  installationModel: Boarding['installationModel'],
  vehicleModels: Readonly<Record<string, (colour: string) => THREE.Object3D>>,
): Record<string, THREE.Object3D> {
  const ghosts: Record<string, THREE.Object3D> = {
    ...Object.fromEntries(
      Object.keys(FIXED_DCA).map((kind) => [
        kind,
        makeFixedDca(THREE, { kind: kind as FixedDcaKind }),
      ]),
    ),
    refuel: installationModel({ kind: 'refuel', x: 0, y: 0, z: 0 }),
    radar: installationModel({ kind: 'radar', x: 0, y: 0, z: 0 }),
    bed: installationModel({ kind: 'bed', x: 0, y: 0, z: 0 }),
    ...Object.fromEntries(
      Object.entries(vehicleModels).map(([type, make]) => [type, make(GHOST_VEHICLE_COLOUR)]),
    ),
  };
  for (const [kind, model] of Object.entries(ghosts)) {
    if (kind in VEHICLES) model.scale.setScalar(vehicleUnit(kind));
    if (isFixedDca(kind)) scene.add(model);
    model.visible = false;
    model.traverse((part) => {
      if (part instanceof THREE.Mesh) {
        part.material = part.material.clone();
        part.material.transparent = true;
        part.material.opacity = GHOST_OPACITY;
        part.material.depthWrite = false;
        part.userData.projectileSolid = false;
      }
    });
  }
  return ghosts;
}
