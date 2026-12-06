import RAPID_FLAK_DATA from './rapid-flak.data.ts';
import { buildFlakModel } from '../../../../mechanics/manned-gun/client/flak.view.ts';
import type { FlakPlacement } from '../../../../mechanics/manned-gun/client/flak.view.ts';
import type * as THREE from 'three/webgpu';
import type { Three, Vec3 } from '../../../../common/types.ts';

/** Where the gunner sits on the model (reference metres). */
const SEAT: Vec3 = [0.27, 0.92, 1.78];

export function makeRapidFlakModel(THREE: Three, placement: FlakPlacement): THREE.Group {
  return buildFlakModel(THREE, RAPID_FLAK_DATA, SEAT, placement);
}
