// The placement ghosts: a translucent copy of everything that can be placed (fixed AA,
// installations, vehicles), hidden until a placement shows one (placement.frame.ts).
import * as THREE from 'three/webgpu';
import { SHOP } from '../../../catalog/shop.ts';
import { stationModel } from '../../../catalog/client/station-models.ts';
import { VEHICLES, vehicleUnit } from '../../../catalog/vehicles.ts';
import type { VehicleModelMaker } from '../../../catalog/client/vehicle-models.ts';

const GHOST_OPACITY = 0.45;
/** The shop's installations: everything bought that is not a vehicle. */
const INSTALLATIONS = Object.entries(SHOP)
  .filter(([, item]) => item.kind === 'placement')
  .map(([kind]) => kind);

export function makePlacementGhosts(
  scene: THREE.Scene,
  vehicleModels: Readonly<Record<string, VehicleModelMaker>>,
): Record<string, THREE.Object3D> {
  const ghosts: Record<string, THREE.Object3D> = {
    ...Object.fromEntries(
      INSTALLATIONS.map((kind) => [kind, stationModel(THREE, { kind, x: 0, y: 0, z: 0 })]),
    ),
    ...Object.fromEntries(Object.entries(vehicleModels).map(([type, make]) => [type, make()])),
  };
  for (const [kind, model] of Object.entries(ghosts)) {
    if (kind in VEHICLES) model.scale.setScalar(vehicleUnit(kind));
    if (!(kind in VEHICLES)) scene.add(model);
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
