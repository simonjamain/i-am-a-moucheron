// The bomb dropped by the bombers: a body, a nose and four fins, never solid to projectiles.
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { Primitives } from '../../../engine/render/primitives.ts';
import { group } from '../../../engine/render/scene-nodes.ts';

export function makeBomb(
  scene: Scene,
  { ball, box }: Pick<Primitives, 'ball' | 'box'>,
): TransformNode {
  const model = group('bomb', scene);
  const body = ball(0, 0, 0, 0.35, '#3c4937', model);
  body.scaling.set(1, 1, 2.6);
  const nose = ball(0, 0, -0.65, 0.25, '#536044', model);
  nose.scaling.z = 1.3;
  box(0, 0, 0.73, 0.9, 0.045, 0.5, '#59664b', model);
  box(0, 0, 0.73, 0.045, 0.9, 0.5, '#59664b', model);
  model.metadata = { projectileSolid: false };
  return model;
}
