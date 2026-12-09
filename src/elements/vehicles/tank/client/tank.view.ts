import { MODEL_DATA as TANK } from '../tank.data.ts';
import { buildMeshyRig } from '../../../../engine/render/meshy-rig.ts';
import { gunMount } from '../../../../engine/render/gun-mount.ts';
import { AXLE_PARTS, TRACK_HALF } from '../tank-gear.view.ts';
import { prepareBelts, prepareSuspension, updateSuspension } from '../track-suspension.view.ts';
import type { SolidProbe } from '../../../../engine/physics/solid-query.ts';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

// Remodelled T3: turret with elevating gun and coaxial MG, roof MG on its
// own pintle (carried by the turret), hull MG for the driver.
export function makeTankModel(scene: Scene): TransformNode {
  const { root: model, nodes, anchors } = buildMeshyRig(scene, TANK, 'tank');
  const main = gunMount(nodes.cannon, nodes.cannonGun, anchors.muzzle[0], anchors.coax[0]);
  main.metadata.barrel = nodes.cannonBarrel; // slides back when the gun fires
  const top = gunMount(nodes.top, nodes.topGun, anchors.topMuzzle[0]);
  // Running gear (parts of the rig): the road wheels, idlers and sprockets spin with their
  // track; the two belts are meshes of their own (the deformable tracks draw them).
  const gear = [
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((wheelIndex) => nodes['roadWheel' + wheelIndex]),
    ...[0, 1].map((wheelIndex) => nodes['idler' + wheelIndex]),
    ...[0, 1].map((wheelIndex) => nodes['sprocket' + wheelIndex]),
  ];
  for (const wheel of gear) {
    const { minimum, maximum } = wheel.getChildMeshes(true)[0].getBoundingInfo().boundingBox;
    wheel.metadata = { ...wheel.metadata, radius: (maximum.y - minimum.y) / 2 };
  }
  // Deformable tracks: own, finely cut belt geometry, and wheels that ride the terrain.
  const tracks = [nodes.trackL, nodes.trackR];
  prepareBelts(scene, tracks);
  const suspension = prepareSuspension(nodes, AXLE_PARTS);
  model.metadata = {
    preserveTexture: true,
    runningGear: gear,
    // The tracks and road wheels follow the terrain under them.
    rideTerrain: (solids: SolidProbe | null, deltaSeconds: number) =>
      updateSuspension(model, suspension, tracks, solids, TRACK_HALF, deltaSeconds),
    turrets: [main, top],
    pilotMuzzles: anchors.hullGun,
    props: [],
  };
  return model;
}
