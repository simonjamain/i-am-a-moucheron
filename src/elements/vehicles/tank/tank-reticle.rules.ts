import { HEAVY } from '../../../mechanics/magazine/armament.rules.ts';
import { integrateOrdnance } from '../../../mechanics/heavy-gun/ordnance.components.ts';
import { addScaled, dot, lerp, normalize } from '../../../engine/vector.ts';
import type { HeavyKind } from '../../../mechanics/magazine/armament.rules.ts';

/** A graduation: its range (office metres) and the trajectory point reaching it. */
export interface BallisticMark {
  metres: number;
  point: number[];
}
// Graduations in real office metres (issue #105), out to the far end of the room
// (about 9 m). Each one is sampled on the authoritative trajectory.
export const TANK_MARKS = Object.freeze([0.15, 0.3, 0.6, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9]);
export function ballisticMarks(
  weapon: string,
  direction: readonly number[] = [0, 0, -1],
  carrier: readonly number[] = [0, 0, 0],
): BallisticMark[] {
  const profile = (HEAVY as Readonly<Record<string, (typeof HEAVY)[HeavyKind] | undefined>>)[
    weapon
  ];
  if (!profile || weapon === 'bomb') return [];
  const aim = normalize(direction);
  // No `weapon` on purpose: integrateOrdnance then always applies gravity and drag.
  const projectile = {
    p: [0, 0, 0],
    v: addScaled(carrier, aim, profile.speed),
    age: 0,
  };
  const ranges = TANK_MARKS;
  const marks: BallisticMark[] = [];
  let last = [...projectile.p];
  while (projectile.age < profile.lifetime && marks.length < ranges.length) {
    integrateOrdnance(projectile, 1 / 120);
    const before = dot(last, aim),
      after = dot(projectile.p, aim),
      range = ranges[marks.length];
    if (after >= range) {
      const fraction = Math.max(0, Math.min(1, (range - before) / (after - before)));
      marks.push({ metres: range, point: lerp(last, projectile.p, fraction) });
    }
    last = [...projectile.p];
  }
  return marks;
}
