// The rest of what rolls: a calm vehicle reports no motion, then sleeps until something wakes it.
import type { System } from '../../engine/ecs/ecs.ts';
import { Authority } from '../../engine/ecs/components.ts';
import { MAP } from '../../common/scale.ts';
import { Rest, Rig, type Side } from '../vehicle/vehicle-physics.system.ts';
import { chassisOf, rolling } from './wheel-drive.system.ts';

/** Seconds a vehicle must be calm before it is put to sleep. */
export const CALM_SECONDS = 1;

/**
 * Rest: a calm vehicle reports no motion (`syncPoses`: the solver leaves a small upward residue
 * that clients would carry on, making it creep upwards in the display); calm for a second, its
 * bodies are stopped and put to sleep, and it costs nothing until something wakes it.
 */
export const restWheels: System<Side> = (world, deltaSeconds, side) => {
  for (const vehicle of rolling(world)) {
    if (Authority.owner.get(vehicle) !== side.me || Rest.frozen.get(vehicle)) continue;
    // Judged on the state the chassis wrote, which already drops what it knows is no speed
    // (a parked tank's horizontal residue).
    const { v: velocity, omega = [0, 0, 0] } = Rig.get(vehicle)!.state;
    const calm =
      Math.hypot(velocity[0], velocity[2]) < MAP.metres(0.15) &&
      Math.abs(velocity[1]) < MAP.metres(1.2) &&
      Math.hypot(omega[0], omega[1], omega[2]) < 0.05;
    if (!calm) {
      Rest.calm.set(vehicle, 0);
      continue;
    }
    Rest.calm.set(vehicle, Rest.calm.get(vehicle) + deltaSeconds);
    if (Rest.calm.get(vehicle) < CALM_SECONDS) continue;
    for (const body of chassisOf(vehicle).bodies) {
      body.setLinearVelocity({ x: 0, y: 0, z: 0 });
      body.setAngularVelocity({ x: 0, y: 0, z: 0 });
      body.sleep();
    }
    Rest.frozen.set(vehicle, 1);
    Rest.calm.set(vehicle, 0);
  }
};
