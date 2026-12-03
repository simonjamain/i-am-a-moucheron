// The running gear of a vehicle model, from how it moves (src/app/client/client.ts passes the
// driven vehicle's own speed or the received one): truck and trailer wheels, tank tracks and
// suspension, Castor wheels. Rendering only.
import type * as THREE from 'three/webgpu';
import type { Three } from '../../common/types.ts';
import type { SolidProbe } from '../../engine/physics/solid-query.ts';
import { ACTOR_UNIT } from '../../common/scale.ts';
import { VEHICLES, vehicleUnit } from '../fleet.ts';
import { updateSuspension } from '../track-suspension.ts';
import { TRACK_HALF } from '../tank-gear.ts';
import {
  PIVOT_MODEL_Z as TRUCK_STEER_PIVOT,
  WHEELBASE_MODEL as TRUCK_WHEELBASE,
  TRAILER_WHEEL_MODEL_RADIUS as TRAILER_WHEEL_RADIUS,
  WHEEL_MODEL_RADIUS as TRUCK_WHEEL_RADIUS,
} from '../truck-physics.ts';
import {
  animateCastorWheels,
  animateDrivenWheels,
  animateRollingWheels,
  animateTrackedWheels,
  trackGroundMotion,
} from '../castor-wheels.ts';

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
  g: THREE.Object3D & { userData: Record<string, any> },
  type: string,
  motion: GearMotion,
  solids: SolidProbe | null,
  deltaSeconds: number,
): void {
  if (g.userData.trailer)
    g.userData.trailer.rotation.set(motion.trailerPitch, motion.trailerAngle, 0, 'YXZ');
  if (g.userData.truckWheels) {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(g.quaternion);
    const ground = trackGroundMotion(
      (g.userData.wheelMemory ??= {}),
      Math.atan2(-forward.x, -forward.z),
      motion.velocity.dot(forward),
      deltaSeconds,
    );
    animateDrivenWheels(
      g.userData.truckWheels,
      {
        steer: motion.steer,
        ...ground,
      },
      {
        scale: ACTOR_UNIT,
        pivotZ: TRUCK_STEER_PIVOT,
        wheelbase: TRUCK_WHEELBASE,
        radius: TRUCK_WHEEL_RADIUS,
      },
      deltaSeconds,
    );
    animateRollingWheels(
      g.userData.trailerWheels,
      ground.forwardSpeed * Math.cos(motion.trailerAngle),
      { scale: ACTOR_UNIT, radius: TRAILER_WHEEL_RADIUS },
      deltaSeconds,
    );
  }
  if (g.userData.suspension)
    updateSuspension(g, g.userData.suspension, g.userData.tracks, solids, TRACK_HALF, deltaSeconds);
  if (g.userData.runningGear) {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(g.quaternion);
    animateTrackedWheels(
      g.userData.runningGear,
      trackGroundMotion(
        (g.userData.wheelMemory ??= {}),
        Math.atan2(-forward.x, -forward.z),
        motion.velocity.dot(forward),
        deltaSeconds,
      ),
      vehicleUnit(type),
      deltaSeconds,
    );
  }
  if (g.userData.wheels && !g.userData.fixedWheels) {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(g.quaternion);
    animateCastorWheels(
      g.userData.wheels,
      trackGroundMotion(
        (g.userData.wheelMemory ??= {}),
        Math.atan2(-forward.x, -forward.z),
        motion.velocity.dot(forward),
        deltaSeconds,
      ),
      { scale: ACTOR_UNIT, turnRate: VEHICLES[type as keyof typeof VEHICLES].turn },
      deltaSeconds,
    );
  }
}
