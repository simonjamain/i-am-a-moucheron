// A vehicle's motion as its pilot reports it: checked field by field by the server, before it
// keeps and relays it, and by each client that receives it (docs/trust-model.md: robustness,
// no anti-cheat). A missing control takes its rest value; a malformed pose refuses the whole.
import { finite, finiteArray, isFields, isOrientation } from '../../engine/net/network.ts';
import { isVector } from '../../engine/net/received.ts';
import type { VehicleMotion } from './room-vehicle.components.ts';
import { TRAILER_LIMITS } from './trailer.rules.ts';

const within = (value: unknown, min: number, max: number, rest: number): number =>
  finite(value) ? Math.max(min, Math.min(max, value)) : rest;

/** The vehicle motion in `value`, or null when its id, pose or hit points are malformed. */
export function checkedVehicleMotion(value: unknown): VehicleMotion | null {
  if (!isFields(value)) return null;
  const { id, p, q, v, omega, hp } = value;
  if (
    typeof id !== 'string' ||
    !id ||
    id.length > 80 ||
    !finiteArray(p, 3) ||
    !isOrientation(q) ||
    !finiteArray(v, 3) ||
    !finite(hp) ||
    hp < 0
  )
    return null;
  return {
    id,
    p: [...p],
    q: [...q],
    v: [...v],
    omega: isVector(omega) ? [...omega] : [0, 0, 0],
    hp,
    landed: value.landed === true,
    wing: value.wing === 0 ? 0 : 1,
    engine: value.engine === 0 ? 0 : 1,
    gas: within(value.gas, 0, 1, 0),
    steer: within(value.steer, -1, 1, 0),
    collective: within(value.collective, -1, 1, 0),
    rotorPower: within(value.rotorPower, 0, 1, 1),
    trailerAngle: within(value.trailerAngle, -TRAILER_LIMITS.yaw, TRAILER_LIMITS.yaw, 0),
    trailerPitch: within(value.trailerPitch, -TRAILER_LIMITS.pitch, TRAILER_LIMITS.pitch, 0),
  };
}
