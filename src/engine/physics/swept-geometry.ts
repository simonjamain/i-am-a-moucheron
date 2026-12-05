import { colliderPoint, colliderBounds, type Collider } from './oriented-collider.ts';
import { dot, subtract } from '../vector.ts';
import type { Vector } from '../vector.ts';
import type { Vec3Like } from '../../common/types.ts';

type Axis = 'x' | 'y' | 'z';
const AXES: readonly Axis[] = ['x', 'y', 'z'];

/** Entry fraction in [0, 1] of segment start→end into the box, or null when it misses. */
export function segmentBox(start: Vector, end: Vector, box: Collider): number | null {
  if (box.oriented)
    return segmentBox(colliderPoint(box, start), colliderPoint(box, end), colliderBounds(box));
  let entry = 0,
    exit = 1;
  for (let axis = 0; axis < 3; axis++) {
    const key = AXES[axis],
      step = end[axis] - start[axis];
    if (Math.abs(step) < 1e-12) {
      if (start[axis] < box.min[key] || start[axis] > box.max[key]) return null;
    } else {
      let near = (box.min[key] - start[axis]) / step,
        far = (box.max[key] - start[axis]) / step;
      if (near > far) [near, far] = [far, near];
      entry = Math.max(entry, near);
      exit = Math.min(exit, far);
      if (entry > exit) return null;
    }
  }
  return entry;
}
// Exact swept sphere against an axis-aligned box: piecewise quadratic distance
// to the box, split at its faces. Unlike expanded AABBs this keeps round corners.
export function sweptBoxProximity(
  start: Vector,
  end: Vector,
  box: Collider,
  radius: number,
  closest = false,
): number | null {
  if (box.oriented)
    return sweptBoxProximity(
      colliderPoint(box, start),
      colliderPoint(box, end),
      colliderBounds(box),
      radius,
      closest,
    );
  for (let axis = 0; axis < 3; axis++) {
    const key = AXES[axis];
    if (
      Math.max(start[axis], end[axis]) + radius < box.min[key] ||
      Math.min(start[axis], end[axis]) - radius > box.max[key]
    )
      return null;
  }
  const cuts = [0, 1],
    step = subtract(end, start);
  for (let axis = 0; axis < 3; axis++)
    if (Math.abs(step[axis]) > 1e-14)
      for (const face of [box.min[AXES[axis]], box.max[AXES[axis]]]) {
        const fraction = (face - start[axis]) / step[axis];
        if (fraction > 0 && fraction < 1) cuts.push(fraction);
      }
  cuts.sort((first, second) => first - second);
  for (let cutIndex = 0; cutIndex < cuts.length - 1; cutIndex++) {
    const pieceStart = cuts[cutIndex],
      pieceEnd = cuts[cutIndex + 1],
      middle = (pieceStart + pieceEnd) / 2;
    // On this piece, squared distance to the box minus radius² is
    // quadratic × t² + linear × t + constant.
    let quadratic = 0,
      linear = 0,
      constant = -radius * radius;
    for (let axis = 0; axis < 3; axis++) {
      const coordinate = start[axis] + step[axis] * middle,
        key = AXES[axis];
      const face =
        coordinate < box.min[key] ? box.min[key] : coordinate > box.max[key] ? box.max[key] : null;
      if (face === null) continue;
      const offset = start[axis] - face;
      quadratic += step[axis] * step[axis];
      linear += 2 * offset * step[axis];
      constant += offset * offset;
    }
    const excess = (fraction: number) => (quadratic * fraction + linear) * fraction + constant;
    if (closest) {
      // Distance to a convex box is piecewise quadratic. A zero-distance
      // contact is already optimal; otherwise wait until the minimum is passed.
      if (quadratic <= 1e-20) {
        if (constant <= -radius * radius + 1e-20) return pieceStart;
        continue;
      }
      const fraction = Math.max(pieceStart, -linear / (2 * quadratic));
      if (fraction < pieceEnd && excess(fraction) <= 1e-14) return fraction;
      continue;
    }
    if (excess(pieceStart) <= 1e-14) return pieceStart;
    if (quadratic > 1e-20) {
      const discriminant = linear * linear - 4 * quadratic * constant;
      if (discriminant >= 0) {
        const fraction = (-linear - Math.sqrt(discriminant)) / (2 * quadratic);
        if (fraction >= pieceStart - 1e-12 && fraction <= pieceEnd + 1e-12)
          return Math.max(pieceStart, fraction);
      }
    }
  }
  return closest ? null : segmentBox(start, end, box);
}
// Swept entry time (not closest approach) avoids tunnelling and orders triggers.
export function sweptSphereProximity(
  start: Vector,
  end: Vector,
  centre: Vec3Like,
  radius: number,
): number | null {
  const step = subtract(end, start),
    fromCentre = subtract(start, centre);
  const quadratic = dot(step, step),
    linear = 2 * dot(step, fromCentre),
    constant = dot(fromCentre, fromCentre) - radius * radius;
  if (constant <= 0) return 0;
  if (quadratic < 1e-20) return null;
  const discriminant = linear * linear - 4 * quadratic * constant;
  if (discriminant < 0) return null;
  const fraction = (-linear - Math.sqrt(discriminant)) / (2 * quadratic);
  return fraction >= 0 && fraction <= 1 ? fraction : null;
}

// Relative motion can be supplied by subtracting target displacement from `end`.
export function closestSphereProximity(
  start: Vector,
  end: Vector,
  centre: Vec3Like,
  size: number,
  radius: number,
): number | null {
  const step = subtract(end, start);
  const fromCentre = subtract(start, centre);
  const stepSquared = dot(step, step);
  if (dot(fromCentre, fromCentre) <= size * size) return 0;
  if (stepSquared < 1e-20) return null;
  const contact = sweptSphereProximity(start, end, centre, size);
  if (contact !== null) return contact;
  const fraction = Math.max(0, -dot(step, fromCentre) / stepSquared);
  if (fraction >= 1) return null;
  const nearestSquared = fromCentre.reduce(
    (sum, component, axis) => sum + (component + fraction * step[axis]) ** 2,
    0,
  );
  if (nearestSquared > (size + radius) ** 2) return null;
  // A direct contact reaches the minimum surface distance before centre passage.
  return fraction;
}
