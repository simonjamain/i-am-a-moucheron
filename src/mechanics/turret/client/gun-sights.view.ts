// Where a gunner's camera sits: behind and above an open mount, or at a tank's sight (or, for
// the commander, orbiting the turret).
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { ACTOR_UNIT, MAP } from '../../../common/scale.ts';
import { vehicleUnit } from '../../../catalog/vehicles.ts';
import { gunMountParts } from '../../../engine/render/gun-mount.ts';
import { toWorld, worldPosition } from '../../../engine/render/scene-nodes.ts';

export interface GunnerView {
  eye: Vector3;
  muzzle: Vector3;
  target: Vector3;
}

/** An open mount's view: behind, beside and above the gun (below for a belly turret). */
export function gunnerView(
  mount: TransformNode,
  direction: Vector3,
  up: Vector3,
  ventral = false,
): GunnerView {
  const right = Vector3.Cross(direction, up).normalize(),
    horizontal = direction.subtract(up.scale(Vector3.Dot(direction, up))).normalize(),
    origin = worldPosition(mount),
    muzzle = worldPosition(gunMountParts(mount).muzzle),
    eye = origin
      .addInPlace(horizontal.scaleInPlace(-MAP.metres(2.1)))
      .addInPlace(right.scaleInPlace(MAP.metres(0.85)))
      .addInPlace(up.scale(MAP.metres(ventral ? -1.2 : 1.2)));
  return { eye, muzzle, target: muzzle.add(direction.scale(MAP.metres(100))) };
}

/** Free-look angles of the commander's observation view, in radians. */
export interface TankObservation {
  yaw: number;
  pitch: number;
}
export interface TankSight extends GunnerView {
  observing: boolean;
}
// Position of the gunner's eye relative to the gun's pivot, in model units.
const SIGHT = Object.freeze({ behind: 0.4, above: 0.75, left: 0 });

/** The tank gunner's sight, or the commander's observation view with `observation`. */
export function tankSight(
  mount: TransformNode,
  direction: Vector3,
  up: Vector3,
  observation: TankObservation | null = null,
): TankSight {
  const parts = gunMountParts(mount);
  const coax = worldPosition(parts.coaxMuzzle);
  if (observation) {
    const center = worldPosition(mount).addInPlace(up.scale(ACTOR_UNIT * 2));
    const offset = new Vector3(
      Math.sin(observation.yaw) * Math.cos(observation.pitch),
      Math.sin(observation.pitch),
      Math.cos(observation.yaw) * Math.cos(observation.pitch),
    ).scaleInPlace(9 * ACTOR_UNIT);
    return { eye: center.add(offset), target: center, muzzle: coax, observing: true };
  }
  // Close behind and above the gun's pivot, in the gun's own frame (so the eye rises with the
  // barrel): the barrel is seen from above, under the sight, clear of the turret roof at any
  // elevation, and is seen kicking back when it fires.
  const anchor = toWorld(mount, parts.pitch.position),
    unit = vehicleUnit('tank'),
    right = Vector3.Cross(direction, up).normalize(),
    // "Above" is perpendicular to the aim, so that the eye rises with the barrel and stays over
    // the turret roof when the gun is elevated.
    sightUp = up.subtract(direction.scale(Vector3.Dot(up, direction))).normalize();
  return {
    eye: anchor
      .add(direction.scale(-SIGHT.behind * unit))
      .addInPlace(sightUp.scaleInPlace(SIGHT.above * unit))
      .addInPlace(right.scaleInPlace(-SIGHT.left * unit)),
    target: anchor.add(direction.scale(100 * ACTOR_UNIT)),
    muzzle: coax,
    observing: false,
  };
}
