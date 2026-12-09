import HEAVY_FLAK_DATA from './heavy-flak.data.ts';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { MAP } from '../../../../common/scale.ts';
import { buildFlakModel } from '../../../../mechanics/manned-gun/client/flak.view.ts';
import type { FlakPlacement } from '../../../../mechanics/manned-gun/client/flak.view.ts';
import type { Vec3 } from '../../../../common/types.ts';
import { worldOrientation, worldPosition } from '../../../../engine/render/scene-nodes.ts';

/** Where the gunner sits on the model (reference metres). */
const SEAT: Vec3 = [0.64, 1.18, 2.34];

export function makeHeavyFlakModel(scene: Scene, placement: FlakPlacement): TransformNode {
  const model = buildFlakModel(scene, HEAVY_FLAK_DATA, SEAT, placement);
  // Its gunner aims through the sight.
  model.metadata.sight = (camera: TargetCamera) => positionHeavyFlakSight(camera, model);
  return model;
}

// Keep the sight just past the large tube so it cannot obstruct the view,
// even at vertical elevation. Copy the orientation to preserve azimuth there.
export function positionHeavyFlakSight(camera: TargetCamera, gun: TransformNode): void {
  const rotation = worldOrientation(
    gun.metadata.pitch,
    (camera.rotationQuaternion ??= Quaternion.Identity()),
  );
  const ahead = new Vector3(0, 0, -MAP.metres(0.15)).applyRotationQuaternionInPlace(rotation);
  worldPosition(gun.metadata.muzzles[0], camera.position).addInPlace(ahead);
}
