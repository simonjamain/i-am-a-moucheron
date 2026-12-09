import { MAP, FLAK } from '../../common/scale.ts';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';

/** A shot's direction scattered within a cone of half-angle `angle` (radians); a new unit vector. */
export function spreadDirection(
  direction: Vector3,
  random: () => number = Math.random,
  angle = 0.003,
): Vector3 {
  const forward = direction.normalizeToNew(),
    right = Vector3.Cross(Vector3.UpReadOnly, forward);
  if (right.lengthSquared() < 1e-8) right.set(1, 0, 0);
  right.normalize();
  const up = Vector3.Cross(forward, right),
    spread = Math.sqrt(random()) * Math.tan(angle),
    turn = random() * Math.PI * 2;
  return forward
    .addInPlace(right.scaleInPlace(spread * Math.cos(turn)))
    .addInPlace(up.scaleInPlace(spread * Math.sin(turn)))
    .normalize();
}
// Continuous within bounds: held Shift/Ctrl reaches any distance (issue #102).
export function fuseRange(value: number): number {
  if (!Number.isFinite(value)) return FLAK.range;
  return Math.max(FLAK.minRange, Math.min(FLAK.maxRange, value));
}
export function blastDamage(distance: number, radius = MAP.metres(FLAK.radius)): number {
  return distance > radius ? 0 : Math.round(80 - (60 * Math.max(0, distance)) / radius);
}
// Direct contact consumes a shell; only a solid obstacle beyond the safety
// distance can turn contact into an explosion. The timed fuse is handled once
// by the caller when there was no earlier contact.
export function shellImpact(
  hit: { wall?: unknown },
  distance: number,
  minimum: number,
): { kind: 'direct' | 'blast' | 'inert'; damage: number } {
  if (!hit.wall) return { kind: 'direct', damage: 200 };
  return { kind: distance >= minimum ? 'blast' : 'inert', damage: 0 };
}
export function diveIntensity(speed: number, forwardY: number, maxSpeed: number): number {
  return (
    Math.max(0, Math.min(1, (speed / maxSpeed - 0.68) / 0.28)) *
    Math.max(0, Math.min(1, (-forwardY - 0.25) / 0.45))
  );
}
