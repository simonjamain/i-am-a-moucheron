import RAPID_FLAK_DATA from './rapid-flak.data.ts';
import { buildFlakModel } from '../../../../mechanics/manned-gun/client/flak.view.ts';
import type { FlakPlacement } from '../../../../mechanics/manned-gun/client/flak.view.ts';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { Vec3 } from '../../../../common/types.ts';

/** Where the gunner sits on the model (reference metres). */
const SEAT: Vec3 = [0.27, 0.92, 1.78];

export function makeRapidFlakModel(scene: Scene, placement: FlakPlacement): TransformNode {
  return buildFlakModel(scene, RAPID_FLAK_DATA, SEAT, placement);
}
