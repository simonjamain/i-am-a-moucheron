// Collision of the office pack props on the real triangles of their models, in a
// Rapier world of the decor (one trimesh collider per placed prop). Rapier keeps
// its own acceleration structure; this module turns props into colliders and
// answers ray and nearest-point queries in game metres. A few models are
// approximated on purpose (paper stacks, crumpled paper) and flat wall items
// never block. Physics only runs on the client. See docs/collisions.md.
import type { Collider as RapierCollider, World } from '@dimforge/rapier3d-compat';
import { modelBoxes, ROD, type OfficeModel, type Prop } from './office-props.ts';
import { toPhysics, toWorld, type Rapier } from '../engine/physics/physics-world.ts';
import type { FootprintQuery } from '../economy/equipment.ts';

// Placement support on the decor (metres): rays start SUPPORT_RISE above the
// aimed height and reach SUPPORT_DROP below it; the five contacts must be flat
// (normal y above SUPPORT_FLAT) and level within SUPPORT_LEVEL; the headroom
// test starts HEADROOM_GAP above the surface.
const SUPPORT_RISE = 0.01;
const SUPPORT_DROP = 0.02;
const SUPPORT_FLAT = 0.95;
const SUPPORT_LEVEL = 0.002;
const HEADROOM_GAP = 0.001;
// Vehicles on uneven decor (FootprintQuery.rugged): any upward-ish contact under the
// centre carries the hull (normal y above RUGGED_FLAT, about 60°); corners over
// nothing or over lower ground just overhang; the highest contact is the support and
// the headroom starts RUGGED_GAP above it, so a hull never spawns inside a blade.
const RUGGED_FLAT = 0.5;
const RUGGED_GAP = 0.004;

/** How a model collides: its triangles, boxes standing for it, or not at all. */
export type CollisionShape = 'mesh' | 'proxy' | 'none';
// Piles of sheets and paper balls: many tiny corners, approximated by their
// hitboxes (office-props.ts). Vents and the door are flush with the shell wall,
// whose own solid stops everything; a lone flat sheet lies on the floor.
const SHAPES: Partial<Record<OfficeModel, CollisionShape>> = {
  Paper_Stack: 'proxy',
  Paper_Stack_Tall: 'proxy',
  Paper_Stack_Small: 'proxy',
  Paper_Crumpled: 'proxy',
  Paper_Crumpled_Pile: 'proxy',
  Paper_Crumpled_Yellow: 'proxy',
  Paper_Crumpled_Sheet: 'none',
  Wall_Vent: 'none',
  Office_Door: 'none',
};
export const collisionShape = (model: OfficeModel): CollisionShape => SHAPES[model] ?? 'mesh';

/** Embedded model data (office-pack-data.ts): int16 positions, uint16 indices. */
export interface PackData {
  parts: readonly { part: string; positions: string; indices: string }[];
}
const POSITION_STEP = 5e-4;
const bytes = (base64: string): Uint8Array => {
  const text = atob(base64),
    out = new Uint8Array(text.length);
  for (let charIndex = 0; charIndex < text.length; charIndex++)
    out[charIndex] = text.charCodeAt(charIndex);
  return out;
};

/** Twelve triangles of an axis-aligned box [minX, minY, minZ, maxX, maxY, maxZ]. */
export function boxTriangles(bounds: readonly number[]): number[] {
  const [x0, y0, z0, x1, y1, z1] = bounds;
  const corners = [
    [x0, y0, z0],
    [x1, y0, z0],
    [x1, y1, z0],
    [x0, y1, z0],
    [x0, y0, z1],
    [x1, y0, z1],
    [x1, y1, z1],
    [x0, y1, z1],
  ];
  // Outward winding (counter-clockwise seen from outside).
  const faces = [
    [0, 3, 2, 1],
    [4, 5, 6, 7],
    [0, 4, 7, 3],
    [1, 2, 6, 5],
    [0, 1, 5, 4],
    [3, 7, 6, 2],
  ];
  const out: number[] = [];
  for (const [first, second, third, fourth] of faces)
    out.push(
      ...corners[first],
      ...corners[second],
      ...corners[third],
      ...corners[first],
      ...corners[third],
      ...corners[fourth],
    );
  return out;
}

const triangles = new WeakMap<PackData, Map<OfficeModel, Float32Array>>();
/** Collision triangles of a model in its own frame, metres, 9 floats each (cached). */
export function modelTriangles(data: PackData, model: OfficeModel): Float32Array {
  let cache = triangles.get(data);
  if (!cache) triangles.set(data, (cache = new Map()));
  const known = cache.get(model);
  if (known) return known;
  const out: number[] = [];
  const shape = collisionShape(model);
  if (shape === 'proxy') for (const box of modelBoxes(model)) out.push(...boxTriangles(box));
  else if (shape === 'mesh') {
    const part = data.parts.find((part) => part.part === model);
    if (!part) throw Error('office pack model missing: ' + model);
    const positionBytes = bytes(part.positions),
      positions = new Int16Array(
        positionBytes.buffer,
        positionBytes.byteOffset,
        positionBytes.byteLength / 2,
      );
    const indexBytes = bytes(part.indices),
      indices = new Uint16Array(
        indexBytes.buffer,
        indexBytes.byteOffset,
        indexBytes.byteLength / 2,
      );
    for (const index of indices)
      for (let axis = 0; axis < 3; axis++) out.push(positions[index * 3 + axis] * POSITION_STEP);
    // Hanging models: the rod above the hanging point, up into the clouds.
    if (model === 'Ceiling_Fan') out.push(...boxTriangles([-0.008, 0, -0.008, 0.008, ROD, 0.008]));
  }
  const result = new Float32Array(out);
  cache.set(model, result);
  return result;
}

/** A placed prop in the decor world: its model, yaw frame and Rapier collider. */
export interface DecorSolid {
  model: OfficeModel;
  /** Origin of the prop and its yaw (c = cos, s = sin), Three.js convention. */
  frame: { x: number; y: number; z: number; c: number; s: number };
  collider: RapierCollider;
}
/** Ray hit, in game metres: distance along the unit direction, point, normal. */
export interface DecorHit {
  distance: number;
  point: [number, number, number];
  normal: [number, number, number];
  solid: DecorSolid;
}
/** Closest point of the decor to a query point, in game metres. */
export interface DecorNearest {
  distance: number;
  point: [number, number, number];
  solid: DecorSolid;
}

/**
 * The decor of one layout as a Rapier world (physics units, see physics-world.ts):
 * one fixed trimesh collider per colliding prop. Queries take and return game
 * metres. Built once per layout; `dispose` frees the world.
 */
export class DecorCollision {
  R: Rapier;
  world: World;
  solids: DecorSolid[] = [];
  byHandle = new Map<number, DecorSolid>();
  triangleCount = 0;
  /** Trimesh data per model (physics units), shared by every copy of the decor. */
  shapes = new Map<OfficeModel, { vertices: Float32Array; indices: Uint32Array }>();

  constructor(R: Rapier, data: PackData, props: readonly Prop[]) {
    this.R = R;
    this.world = new R.World({ x: 0, y: 0, z: 0 });
    const shapes = this.shapes;
    for (const prop of props) {
      if (prop.ghost || collisionShape(prop.model) === 'none') continue;
      let shape = shapes.get(prop.model);
      if (!shape) {
        const coordinates = modelTriangles(data, prop.model);
        const vertices = new Float32Array(coordinates.length);
        for (let coordinateIndex = 0; coordinateIndex < coordinates.length; coordinateIndex++)
          vertices[coordinateIndex] = toPhysics(coordinates[coordinateIndex]);
        const indices = new Uint32Array(coordinates.length / 3);
        for (let indexIndex = 0; indexIndex < indices.length; indexIndex++)
          indices[indexIndex] = indexIndex;
        shapes.set(prop.model, (shape = { vertices, indices }));
      }
      if (!shape.indices.length) continue;
      const frame = {
        x: prop.x,
        y: prop.y,
        z: prop.z,
        c: Math.cos(prop.yaw),
        s: Math.sin(prop.yaw),
      };
      const collider = this.world.createCollider(this.colliderDesc(prop.model, frame));
      const solid: DecorSolid = { model: prop.model, frame, collider };
      this.solids.push(solid);
      this.byHandle.set(collider.handle, solid);
      this.triangleCount += shape.indices.length / 3;
    }
    // Fills the broad phase, so queries see every collider (nothing moves).
    this.world.step();
  }

  // Fixed trimesh collider of a model at a frame (yaw only), physics units.
  private colliderDesc(model: OfficeModel, frame: DecorSolid['frame']) {
    const shape = this.shapes.get(model)!;
    const yaw = Math.atan2(frame.s, frame.c);
    return this.R.ColliderDesc.trimesh(shape.vertices, shape.indices)
      .setTranslation(toPhysics(frame.x), toPhysics(frame.y), toPhysics(frame.z))
      .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
      .setFriction(0.4);
  }

  /** Copies the decor's colliders into another Rapier world (a vehicle's). */
  addTo(world: World): RapierCollider[] {
    return this.solids.map((solid) =>
      world.createCollider(this.colliderDesc(solid.model, solid.frame)),
    );
  }

  /**
   * Closest hit of a ray (game metres, unit direction) within `far`, on the whole
   * decor or on one solid only; null when nothing is hit.
   */
  raycast(
    origin: readonly number[],
    direction: readonly number[],
    far = 1e3,
    only?: DecorSolid,
  ): DecorHit | null {
    const R = this.R;
    const ray = new R.Ray(
      { x: toPhysics(origin[0]), y: toPhysics(origin[1]), z: toPhysics(origin[2]) },
      { x: direction[0], y: direction[1], z: direction[2] },
    );
    const hit = only
      ? only.collider.castRayAndGetNormal(ray, toPhysics(far), false)
      : this.world.castRayAndGetNormal(ray, toPhysics(far), false);
    if (!hit) return null;
    const solid = only ?? this.byHandle.get((hit as { collider: RapierCollider }).collider.handle);
    if (!solid) return null;
    const distance = toWorld(hit.timeOfImpact);
    let normal: [number, number, number] = [hit.normal.x, hit.normal.y, hit.normal.z];
    // Facing the ray: the side that was hit.
    if (normal[0] * direction[0] + normal[1] * direction[1] + normal[2] * direction[2] > 0)
      normal = [-normal[0], -normal[1], -normal[2]];
    return {
      distance,
      point: [0, 1, 2].map((axis) => origin[axis] + direction[axis] * distance) as [
        number,
        number,
        number,
      ],
      normal,
      solid,
    };
  }

  /** Closest point of the decor's surfaces within `radius` of a point, or null. */
  nearest(point: readonly number[], radius = Infinity): DecorNearest | null {
    const projection = this.world.projectPoint(
      { x: toPhysics(point[0]), y: toPhysics(point[1]), z: toPhysics(point[2]) },
      false,
    );
    if (!projection) return null;
    const solid = this.byHandle.get(projection.collider.handle);
    if (!solid) return null;
    const nearest: [number, number, number] = [
      toWorld(projection.point.x),
      toWorld(projection.point.y),
      toWorld(projection.point.z),
    ];
    const distance = Math.hypot(
      nearest[0] - point[0],
      nearest[1] - point[1],
      nearest[2] - point[2],
    );
    return distance <= radius ? { distance, point: nearest, solid } : null;
  }

  /**
   * Placement support (equipment.ts DecorSupport): height of a flat, upward decor
   * surface under the centre and the four corners of the footprint, just below
   * q.y (within SUPPORT_DROP); null when the footprint overhangs or tilts.
   */
  surface(query: FootprintQuery): number | null {
    const cosine = Math.cos(query.angle),
      sine = Math.sin(query.angle);
    const from = query.y + SUPPORT_RISE;
    if (query.rugged) {
      const centre = this.raycast(
        [query.x, from, query.z],
        [0, -1, 0],
        SUPPORT_RISE + SUPPORT_DROP,
      );
      if (!centre || centre.normal[1] < RUGGED_FLAT) return null;
      let top = centre.point[1];
      for (const [along, across] of [
        [-query.rx, -query.rz],
        [-query.rx, query.rz],
        [query.rx, query.rz],
        [query.rx, -query.rz],
      ]) {
        const hit = this.raycast(
          [
            query.x + cosine * along + sine * across,
            from,
            query.z - sine * along + cosine * across,
          ],
          [0, -1, 0],
          SUPPORT_RISE + SUPPORT_DROP,
        );
        if (hit && hit.normal[1] >= RUGGED_FLAT) top = Math.max(top, hit.point[1]);
      }
      return top;
    }
    const ys: number[] = [];
    for (const [along, across] of [
      [0, 0],
      [-query.rx, -query.rz],
      [-query.rx, query.rz],
      [query.rx, query.rz],
      [query.rx, -query.rz],
    ]) {
      const x = query.x + cosine * along + sine * across,
        z = query.z - sine * along + cosine * across;
      const hit = this.raycast([x, from, z], [0, -1, 0], SUPPORT_RISE + SUPPORT_DROP);
      if (!hit || hit.normal[1] < SUPPORT_FLAT) return null;
      ys.push(hit.point[1]);
    }
    return Math.max(...ys) - Math.min(...ys) <= SUPPORT_LEVEL ? Math.max(...ys) : null;
  }

  /** True when no decor triangle lies in the footprint's headroom above `y`. */
  clear(query: FootprintQuery, y: number): boolean {
    const R = this.R;
    const gap = query.rugged ? RUGGED_GAP : HEADROOM_GAP;
    const half = (query.height - (gap - HEADROOM_GAP)) / 2;
    const shape = new R.Cuboid(
      toPhysics(query.rx),
      toPhysics(half - HEADROOM_GAP / 2),
      toPhysics(query.rz),
    );
    let blocked = false;
    this.world.intersectionsWithShape(
      { x: toPhysics(query.x), y: toPhysics(y + gap + half), z: toPhysics(query.z) },
      { x: 0, y: Math.sin(query.angle / 2), z: 0, w: Math.cos(query.angle / 2) },
      shape,
      () => {
        blocked = true;
        return false;
      },
    );
    return !blocked;
  }

  /** True when a sphere (game metres) touches a decor triangle. */
  touches(centre: readonly number[], radius: number): boolean {
    const R = this.R;
    let hit = false;
    this.world.intersectionsWithShape(
      { x: toPhysics(centre[0]), y: toPhysics(centre[1]), z: toPhysics(centre[2]) },
      { x: 0, y: 0, z: 0, w: 1 },
      new R.Ball(toPhysics(radius)),
      () => {
        hit = true;
        return false;
      },
    );
    return hit;
  }

  /**
   * Height of an upward decor surface (normal y at least `flat`) straight below
   * (x, z), searched from `from` down `depth` metres; null if none or another face
   * comes first.
   */
  supportBelow(x: number, from: number, z: number, depth: number, flat = 0.7): number | null {
    const hit = this.raycast([x, from, z], [0, -1, 0], depth);
    return hit && hit.normal[1] >= flat ? hit.point[1] : null;
  }

  dispose(): void {
    this.world.free();
    this.solids = [];
    this.byHandle.clear();
  }
}

/** World positions of every collision triangle of a solid (9 floats each), for drawing. */
export function solidTriangles(data: PackData, solid: DecorSolid): Float32Array {
  const frame = solid.frame,
    coordinates = modelTriangles(data, solid.model),
    out = new Float32Array(coordinates.length);
  for (let coordinateIndex = 0; coordinateIndex < coordinates.length; coordinateIndex += 3) {
    out[coordinateIndex] =
      frame.x + frame.c * coordinates[coordinateIndex] + frame.s * coordinates[coordinateIndex + 2];
    out[coordinateIndex + 1] = frame.y + coordinates[coordinateIndex + 1];
    out[coordinateIndex + 2] =
      frame.z - frame.s * coordinates[coordinateIndex] + frame.c * coordinates[coordinateIndex + 2];
  }
  return out;
}

/**
 * A moving body (a point padded by `pad`, game metres) against the decor: true
 * when it ends within `pad` of a triangle, or when the segment travelled since
 * `previous` crosses one (no tunnelling through thin sheets, panels or blades).
 */
export function sweptHitsDecor(
  decor: Pick<DecorCollision, 'touches' | 'raycast'>,
  previous: readonly number[],
  position: readonly number[],
  pad: number,
): boolean {
  if (decor.touches(position, pad)) return true;
  const delta = [0, 1, 2].map((axis) => position[axis] - previous[axis]);
  const length = Math.hypot(delta[0], delta[1], delta[2]);
  return (
    length > 1e-9 &&
    !!decor.raycast(
      previous,
      delta.map((component) => component / length),
      length,
    )
  );
}
