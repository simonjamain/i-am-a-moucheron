// The running gear of a vehicle model, from how it moves (the fleet view passes the driven
// vehicle's own speed or the received one): steered wheels and a trailer's, tracks riding the
// terrain, skid-steered wheels. Each model hands over its parts and their measures in its
// userData. Rendering only.
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../common/types.ts';
import type { SolidProbe } from '../../../engine/physics/solid-query.ts';
import { ACTOR_UNIT } from '../../../common/scale.ts';
import { VEHICLE_PROFILES, vehicleUnit } from '../../../catalog/vehicles.ts';
import {
  animateCastorWheels,
  animateDrivenWheels,
  animateRollingWheels,
  animateTrackedWheels,
  trackGroundMotion,
} from '../wheel-kinematics.rules.ts';

/** Steered wheels (the truck's), with a towed trailer's: model units, as its model sets them. */
export interface SteeredWheels {
  wheels: THREE.Object3D[];
  /** Model z of the steering pivot, wheelbase and wheel radius. */
  pivotZ: number;
  wheelbase: number;
  radius: number;
  trailer?: { wheels: THREE.Object3D[]; radius: number };
}
export interface GearMotion {
  velocity: THREE.Vector3;
  /** Front wheel lock of a steered vehicle (the truck). */
  steer: number;
  trailerAngle: number;
  trailerPitch: number;
}

export function animateRunningGear(
  THREE: Three,
  // The model's parts are found in its userData, set by each vehicle's model builder.
  model: THREE.Object3D,
  type: string,
  motion: GearMotion,
  solids: SolidProbe | null,
  deltaSeconds: number,
): void {
  if (model.userData.trailer)
    model.userData.trailer.rotation.set(motion.trailerPitch, motion.trailerAngle, 0, 'YXZ');
  const steered: SteeredWheels | undefined = model.userData.steeredWheels;
  if (steered) {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(model.quaternion);
    const ground = trackGroundMotion(
      (model.userData.wheelMemory ??= {}),
      Math.atan2(-forward.x, -forward.z),
      motion.velocity.dot(forward),
      deltaSeconds,
    );
    animateDrivenWheels(
      steered.wheels,
      { steer: motion.steer, ...ground },
      {
        scale: ACTOR_UNIT,
        pivotZ: steered.pivotZ,
        wheelbase: steered.wheelbase,
        radius: steered.radius,
      },
      deltaSeconds,
    );
    if (steered.trailer)
      animateRollingWheels(
        steered.trailer.wheels,
        ground.forwardSpeed * Math.cos(motion.trailerAngle),
        { scale: ACTOR_UNIT, radius: steered.trailer.radius },
        deltaSeconds,
      );
  }
  model.userData.rideTerrain?.(solids, deltaSeconds);
  if (model.userData.runningGear) {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(model.quaternion);
    animateTrackedWheels(
      model.userData.runningGear,
      trackGroundMotion(
        (model.userData.wheelMemory ??= {}),
        Math.atan2(-forward.x, -forward.z),
        motion.velocity.dot(forward),
        deltaSeconds,
      ),
      vehicleUnit(type),
      deltaSeconds,
    );
  }
  if (model.userData.wheels && !model.userData.fixedWheels) {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(model.quaternion);
    animateCastorWheels(
      model.userData.wheels,
      trackGroundMotion(
        (model.userData.wheelMemory ??= {}),
        Math.atan2(-forward.x, -forward.z),
        motion.velocity.dot(forward),
        deltaSeconds,
      ),
      { scale: ACTOR_UNIT, turnRate: VEHICLE_PROFILES[type]?.wheels?.turnRate ?? 1 },
      deltaSeconds,
    );
  }
}
