import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { MAP } from '../../../common/scale.ts';
import type { Vec3 } from '../../../common/types.ts';
import { group } from '../../../engine/render/scene-nodes.ts';
import {
  partMesh,
  partTemplates,
  type EncodedModel,
} from '../../../engine/render/encoded-parts.ts';

type PartName = 'base' | 'mount' | 'barrels';
/** The generated data of a fixed flak gun: base, yawing mount and pitching barrels. */
export interface FlakModelData extends EncodedModel<PartName> {
  pivot: number[];
  muzzles: number[][];
}
/** Where a flak gun stands (scaled reference coordinates). */
export interface FlakPlacement {
  x?: number;
  y?: number;
  z?: number;
}
/** A fixed flak gun built from its data, with its gunner's `seat`, at `placement`. */
export function buildFlakModel(
  scene: Scene,
  model: FlakModelData,
  seat: Vec3,
  placement: FlakPlacement,
) {
  const { x = 0, y = 0, z = 0 } = placement;
  const parts = partTemplates(scene, model, 0.85);
  const root = group('flak', scene);
  root.position.set(x, y, z);
  root.scaling.setAll(MAP.ratio);
  const yaw = group('flak-yaw', scene, root);
  const pitch = group('flak-pitch', scene, yaw);
  pitch.position.fromArray(model.pivot);
  const parents = { base: root, mount: yaw, barrels: pitch };
  const meshes = {} as Record<PartName, Mesh>;
  for (const name of ['base', 'mount', 'barrels'] as const) {
    meshes[name] = partMesh(parts[name], `flak-${name}`, parents[name]);
  }
  const muzzles = model.muzzles.map((point, muzzleIndex) => {
    const muzzle = group(`flak-muzzle-${muzzleIndex}`, scene, pitch);
    muzzle.position.fromArray(point);
    return muzzle;
  });
  yaw.metadata = { pitch };
  root.metadata = {
    baseMesh: meshes.base,
    yaw,
    pitch,
    muzzles,
    barrel: 0,
    shotAt: 0,
    rapidCooldown: 0,
    seat,
  };
  return root;
}
