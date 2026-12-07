import LIGHT_FLAK_DATA from './light-flak.data.ts';
import { buildFlakModel } from '../../../../mechanics/manned-gun/client/flak.view.ts';
import type { FlakPlacement } from '../../../../mechanics/manned-gun/client/flak.view.ts';
import type * as THREE from 'three/webgpu';
import type { Three, Vec3 } from '../../../../common/types.ts';

/** Where the gunner sits on the model (reference metres). */
const SEAT: Vec3 = [-0.43, 0.9, 1.68];

export function makeLightFlakModel(THREE: Three, placement: FlakPlacement): THREE.Group {
  return buildFlakModel(THREE, LIGHT_FLAK_DATA, SEAT, placement);
}
