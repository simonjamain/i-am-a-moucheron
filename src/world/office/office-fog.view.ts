// The office's cloud layer drawn as the scene's fog (its heights in office-fog.rules.ts).
import type * as THREE from 'three/webgpu';
import { tsl } from '../../engine/render/gpu-passes.ts';
import type { Three } from '../../common/types.ts';
import { FOG_START_RATIO, OFFICE_CLOUD_TOP } from './office-fog.rules.ts';

export { OFFICE_HAZE } from './office-fog.rules.ts';

const installed = new WeakMap<Three, { start: number; thickness: number }>();
export function installOfficeFog(THREE: Three, cloudTop: number = OFFICE_CLOUD_TOP): void {
  if (installed.has(THREE)) return;
  const start = cloudTop * FOG_START_RATIO,
    thickness = cloudTop - start;
  installed.set(THREE, { start, thickness });
}

/**
 * Give `scene` (whose `fog` is a FogExp2) the cloud layer: the optical depth of the haze
 * integrated along each view ray, added to the usual exponential-squared distance fog.
 * Written as the scene's fog node, evaluated per fragment from its world position.
 */
export function applyOfficeFog(THREE: Three, scene: THREE.Scene): void {
  const layer = installed.get(THREE),
    fog = scene.fog as THREE.FogExp2 | null;
  if (!layer || !fog?.isFogExp2) return;
  const {
    reference,
    positionWorld,
    positionView,
    cameraPosition,
    float,
    select,
    abs,
    max,
    length,
    exp,
    fog: fogEffect,
  } = tsl(THREE);
  const density = reference('density', 'float', fog),
    color = reference('color', 'color', fog);
  const cameraDepth = max(0, cameraPosition.y.sub(layer.start)),
    pointDepth = max(0, positionWorld.y.sub(layer.start)),
    dy = positionWorld.y.sub(cameraPosition.y);
  const average = select(
    abs(dy).lessThan(0.000001),
    cameraDepth.div(layer.thickness),
    pointDepth
      .mul(pointDepth)
      .sub(cameraDepth.mul(cameraDepth))
      .div(dy.mul(2 * layer.thickness)),
  );
  const viewZ = positionView.z.negate();
  const optical = max(0, average)
    .mul(length(positionWorld.sub(cameraPosition)))
    .mul(9)
    .add(density.mul(density).mul(viewZ).mul(viewZ));
  scene.fogNode = fogEffect(color, float(1).sub(exp(optical.negate())));
}
