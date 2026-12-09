import { MODEL_DATA as FLAKTRUCK } from '../flak-truck.data.ts';
import { buildMeshyRig } from '../../../../engine/render/meshy-rig.ts';
import { gunMount } from '../../../../engine/render/gun-mount.ts';
import {
  PIVOT_MODEL_Z,
  TRAILER_WHEEL_MODEL_RADIUS,
  WHEELBASE_MODEL,
  WHEEL_MODEL_RADIUS,
} from '../flak-truck.physics.ts';
import type { SteeredWheels } from '../../../../mechanics/wheels/client/running-gear.view.ts';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

// Remodelled D2: truck towing an articulated trailer whose carriage yaws
// and whose twin guns elevate; pivots match src/mechanics/vehicle/vehicle-anchors.data.ts.
export function makeFlakTruckModel(scene: Scene): TransformNode {
  const { root: model, nodes, anchors } = buildMeshyRig(scene, FLAKTRUCK, 'flaktruck');
  model.metadata = {
    preserveTexture: true,
    turrets: [gunMount(nodes.cannon, nodes.cannonGun, anchors.muzzle[0])],
    trailer: nodes.trailer,
    // Wheels (parts of the rig): the tractor's six, steered and spun, and the trailer's four.
    steeredWheels: {
      wheels: [0, 1, 2, 3, 4, 5].map((wheelIndex) => nodes['wheel' + wheelIndex]),
      pivotZ: PIVOT_MODEL_Z,
      wheelbase: WHEELBASE_MODEL,
      radius: WHEEL_MODEL_RADIUS,
      trailer: {
        wheels: [0, 1, 2, 3].map((wheelIndex) => nodes['trailerWheel' + wheelIndex]),
        radius: TRAILER_WHEEL_MODEL_RADIUS,
      },
    } satisfies SteeredWheels,
    props: [],
  };
  return model;
}
