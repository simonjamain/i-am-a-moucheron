export { segmentBox } from '../../engine/physics/swept-geometry.ts';
import { heliWeaponOrigin } from '../rotor/helicopter.rules.ts';
import { mobileBarrelOrigin, clampProximity } from '../turret/mobile-flak.rules.ts';
import { tankBarrelOrigin } from '../turret/tank-sight.rules.ts';
import { MAP } from '../../common/scale.ts';
import { add, addScaled, distance, dot, normalize, scale, subtract } from '../../engine/vector.ts';
import type { Vector } from '../../engine/vector.ts';
import { HEAVY, magazine } from '../magazine/armament.rules.ts';
import type { HeavyKind } from '../magazine/armament.rules.ts';
import type { VehicleType } from '../../catalog/vehicles.ts';

/** A heavy projectile's launch, as the room keeps it and its snapshots send it. */
export interface Launch {
  /** The shooter's id for this shot. */
  shot: string;
  weapon: HeavyKind;
  /** The firing vehicle, or null for a fixed gun (`station`). */
  vehicle: string | null;
  station?: number;
  /** The firing vehicle's supply sequence at launch. */
  sequence?: number;
  shooter: string;
  /** Position and velocity at `updated` (map units). */
  p: number[];
  v: number[];
  /** Seconds of flight at `updated`. */
  age: number;
  /** Server clock (ms) of the launch and of the last restart (ricochet). */
  at: number;
  updated: number;
  wave: number;
  radiusFactor: number;
  /** Damage multiplier. */
  bonus: number;
  /** Fuse distance of a proximity shell (metres). */
  proximity?: number;
  /** The copilot's post when it fired a missile. */
  occupation?: unknown;
  /** Ricochets reported so far. */
  bounces?: number;
}

/** A heavy projectile in flight (rocket, missile, shell, bomb), simulated by heavy-sim.js. */
export interface OrdnanceState {
  /** Rockets and missiles fly straight; anything else (or nothing) falls and slows. */
  weapon?: string;
  p: number[];
  v: number[];
  age: number;
}
/** The firing vehicle as createOrdnance reads it (server vehicle record). */
export interface OrdnanceVehicle {
  id: string;
  type: VehicleType;
  state: { p: number[]; q: number[]; v: number[]; trailerAngle?: number };
  supplies: { sequence: number };
  rocketSide?: number;
  proximity?: number;
  /** The player in the copilot's seat (the server's record only). */
  copilot?: string;
  missileOccupation?: unknown;
}
export interface OrdnanceRequest {
  shot: string;
  weapon: HeavyKind;
  vehicle: OrdnanceVehicle;
  shooter: string;
  direction: number[];
  now: number;
  wave: number;
}
export function segmentSphere(
  start: Vector,
  end: Vector,
  centre: Vector,
  radius: number,
): number | null {
  for (let axis = 0; axis < 3; axis++)
    if (
      centre[axis] + radius < Math.min(start[axis], end[axis]) ||
      centre[axis] - radius > Math.max(start[axis], end[axis])
    )
      return null;
  const step = subtract(end, start),
    fromCentre = subtract(start, centre),
    stepSquared = dot(step, step);
  if (stepSquared < 1e-16) return dot(fromCentre, fromCentre) <= radius * radius ? 0 : null;
  const fraction = Math.max(0, Math.min(1, -dot(fromCentre, step) / stepSquared));
  return distance(addScaled(start, step, fraction), centre) <= radius ? fraction : null;
}
export function integrateOrdnance(projectile: OrdnanceState, deltaSeconds: number): number[] {
  const before = [...projectile.p];
  if (projectile.weapon === 'rocket' || projectile.weapon === 'missile') {
    projectile.p = addScaled(projectile.p, projectile.v, deltaSeconds);
    projectile.age += deltaSeconds;
    return before;
  }
  projectile.v[1] -= MAP.metres(9.81) * deltaSeconds;
  const drag = 1 / (1 + ((Math.hypot(...projectile.v) * 0.00015) / MAP.ratio) * deltaSeconds);
  projectile.v = scale(projectile.v, drag);
  projectile.p = addScaled(projectile.p, projectile.v, deltaSeconds);
  projectile.age += deltaSeconds;
  return before;
}
export function createOrdnance({
  shot,
  weapon,
  vehicle,
  shooter,
  direction,
  now,
  wave,
}: OrdnanceRequest) {
  const profile = HEAVY[weapon],
    orientation = vehicle.state.q;
  const forward = [
    -2 * (orientation[0] * orientation[2] + orientation[3] * orientation[1]),
    -2 * (orientation[1] * orientation[2] - orientation[3] * orientation[0]),
    -(1 - 2 * (orientation[0] * orientation[0] + orientation[1] * orientation[1])),
  ];
  const aim = weapon === 'rocket' ? forward : normalize(direction);
  const position =
    weapon === 'bomb'
      ? add(vehicle.state.p, [0, -MAP.metres(1.5), 0])
      : vehicle.type === 'helicopter'
        ? heliWeaponOrigin(vehicle, weapon, vehicle.rocketSide || 1)
        : vehicle.type === 'flaktruck'
          ? mobileBarrelOrigin(vehicle, aim)
          : tankBarrelOrigin(vehicle, aim);
  const velocity =
    weapon === 'bomb' ? [...vehicle.state.v] : addScaled(vehicle.state.v, aim, profile.speed);
  return {
    shot,
    weapon,
    vehicle: vehicle.id,
    sequence: vehicle.supplies.sequence,
    proximity: weapon === 'proximity' ? clampProximity(vehicle.proximity ?? 5) : undefined,
    radiusFactor: magazine(vehicle.type, weapon)?.blastFactor ?? 1,
    shooter,
    occupation: vehicle.copilot === shooter ? vehicle.missileOccupation : undefined,
    p: position,
    v: velocity,
    age: 0,
    at: now,
    updated: now,
    wave,
    bonus: weapon === 'bomb' && forward[1] < -0.65 ? 1.35 : 1,
  };
}
