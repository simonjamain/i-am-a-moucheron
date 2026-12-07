import HEAVY_FLAK_DATA from './heavy-flak.data.ts';
import { MAP } from '../../../../common/scale.ts';
import { buildFlakModel } from '../../../../mechanics/manned-gun/client/flak.view.ts';
import type { FlakPlacement } from '../../../../mechanics/manned-gun/client/flak.view.ts';
import type * as THREE from 'three/webgpu';
import type { Three, Vec3 } from '../../../../common/types.ts';

/** Where the gunner sits on the model (reference metres). */
const SEAT: Vec3 = [0.64, 1.18, 2.34];

export function makeHeavyFlakModel(THREE: Three, placement: FlakPlacement): THREE.Group {
  const model = buildFlakModel(THREE, HEAVY_FLAK_DATA, SEAT, placement);
  // Its gunner aims through the sight.
  model.userData.sight = (camera: THREE.Camera) => positionHeavyFlakSight(THREE, camera, model);
  return model;
}

// Keep the sight just past the large tube so it cannot obstruct the view,
// even at vertical elevation. Copy the orientation to preserve azimuth there.
export function positionHeavyFlakSight(
  THREE: Three,
  camera: THREE.Camera,
  gun: THREE.Object3D,
): void {
  gun.userData.pitch.getWorldQuaternion(camera.quaternion);
  const ahead = new THREE.Vector3(0, 0, -MAP.metres(0.15)).applyQuaternion(camera.quaternion);
  gun.userData.muzzles[0].getWorldPosition(camera.position).add(ahead);
  camera.updateMatrixWorld();
}
