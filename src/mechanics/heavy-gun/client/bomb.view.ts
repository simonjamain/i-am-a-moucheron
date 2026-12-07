// The bomb dropped by the bombers: a body, a nose and four fins, never solid to projectiles.
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../common/types.ts';
import type { Primitives } from '../../../engine/render/primitives.ts';

export function makeBomb(
  THREE: Three,
  { ball, box }: Pick<Primitives, 'ball' | 'box'>,
): THREE.Group {
  const model = new THREE.Group();
  const body = ball(0, 0, 0, 0.35, '#3c4937', model);
  body.scale.set(1, 1, 2.6);
  const nose = ball(0, 0, -0.65, 0.25, '#536044', model);
  nose.scale.z = 1.3;
  box(0, 0, 0.73, 0.9, 0.045, 0.5, '#59664b', model);
  box(0, 0, 0.73, 0.045, 0.9, 0.5, '#59664b', model);
  model.userData.projectileSolid = false;
  return model;
}
