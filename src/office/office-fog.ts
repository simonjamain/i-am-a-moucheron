// Uniform horizontal layer, kept at its original altitude when the flight limit
// rises. Integrating along each view ray makes it visible from below and inside.
import type * as THREE from 'three/webgpu';
import { tsl } from '../engine/render/gpu-passes.ts';
import type { Three } from '../common/types.ts';

export const OFFICE_DISTANCE_FOG = 0.018;
/** Haze colour; also the scene background, seen only above the closed room's walls. */
export const OFFICE_HAZE = '#ffffff';
/** Altitude where the haze begins: air routes stay below it (test-layouts). */
export const OFFICE_FOG_START = 2.2125;
/** Top of the cloud layer: the top of the office walls (layouts.ts WALL_HEIGHT). */
export const OFFICE_CLOUD_TOP = 2.7;
export const FOG_START_RATIO = OFFICE_FOG_START / OFFICE_CLOUD_TOP;
export function officeFogOpacity(height: number, cloudTop: number = OFFICE_CLOUD_TOP): number {
  const fraction = Math.max(
    0,
    Math.min(1, (height / Math.max(cloudTop, 0.001) - FOG_START_RATIO) / (1 - FOG_START_RATIO)),
  );
  return 0.65 * fraction * fraction * (3 - 2 * fraction);
}
export function fogOpticalDepth(
  fromY: number,
  toY: number,
  distance: number,
  cloudTop: number = OFFICE_CLOUD_TOP,
): number {
  const start = cloudTop * FOG_START_RATIO,
    thickness = cloudTop - start;
  const primitive = (y: number) => Math.max(0, y - start) ** 2 / (2 * thickness);
  const average =
    Math.abs(toY - fromY) < 1e-6
      ? Math.max(0, fromY - start) / thickness
      : (primitive(toY) - primitive(fromY)) / (toY - fromY);
  return Math.max(0, distance) * average * 9;
}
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
