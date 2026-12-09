import LIGHT_FLAK_DATA from './light-flak.data.ts';
import { buildFlakModel } from '../../../../mechanics/manned-gun/client/flak.view.ts';
import type { FlakPlacement } from '../../../../mechanics/manned-gun/client/flak.view.ts';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { Vec3 } from '../../../../common/types.ts';

/** Where the gunner sits on the model (reference metres). */
const SEAT: Vec3 = [-0.43, 0.9, 1.68];

export function makeLightFlakModel(scene: Scene, placement: FlakPlacement): TransformNode {
  return buildFlakModel(scene, LIGHT_FLAK_DATA, SEAT, placement);
}
