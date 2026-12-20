import type { Havok } from '../../engine/physics/havok.ts';
import { RigidWorld, type Collider } from '../../engine/physics/rigid-world.ts';
import { IDENTITY } from '../../engine/physics/rotation.ts';
import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { orientationOf } from '../../engine/render/scene-nodes.ts';
import { toPhysics, toWorld } from '../../engine/physics/physics-world.ts';
import type { DebugSink } from '../../engine/physics/physics-debug.ts';

/** Enemy id keying the insect map (numeric or string, as the server sends it). */
export type InsectId = string | number;
export type InsectEntries = Iterable<readonly [InsectId, TransformNode]>;

/** Where a shot meets an insect: its id, the distance from the muzzle and the point. */
export interface InsectHit {
  id: InsectId;
  distance: number;
  point: Vector3;
}

/** Hit proxy fields read from an insect model's metadata (set by the species' builder). */
export interface InsectHitData {
  /** Radii of the body ellipsoid (model units) and its centre; scaled by `hitTolerance`. */
  hitEllipsoid?: readonly number[];
  hitCentre?: readonly number[];
  /** A midge: one sphere, radius normalised by 1.2. */
  sphereRadius?: number;
  hitTolerance?: number;
}

/**
 * The shape a species is hit with: a sphere or a capsule along one model axis, in model units
 * (before the model's scale and the species' tolerance).
 */
export interface HitShape {
  radius: number;
  /** 0 for a sphere. */
  halfHeight: number;
  axis: 'x' | 'y' | 'z';
  centre: readonly [number, number, number];
}

// A body whose longest radius is under this ratio of the others is hit as a sphere.
const SPHERE_RATIO = 1.15;

/** Sphere or capsule that holds an ellipsoid: the longest radius becomes the capsule's length. */
export function capsuleOf(
  radii: readonly number[],
  centre: readonly number[] = [0, 0, 0],
): HitShape {
  const order = [0, 1, 2].sort((first, second) => radii[second] - radii[first]);
  const [long, mid, short] = order.map((axis) => radii[axis]);
  const shapeCentre: [number, number, number] = [centre[0] ?? 0, centre[1] ?? 0, centre[2] ?? 0];
  if (long < mid * SPHERE_RATIO)
    return { radius: Math.max(long, mid, short), halfHeight: 0, axis: 'y', centre: shapeCentre };
  // The capsule holds the ellipsoid: its radius is the wider of the other two radii.
  const radius = Math.max(mid, short);
  return {
    radius,
    halfHeight: Math.max(0, long - radius),
    axis: 'xyz'[order[0]] as 'x',
    centre: shapeCentre,
  };
}

/** The hit shape declared by a model's metadata, or null (see `fitShape`). */
export function declaredShape(model: TransformNode): HitShape | null {
  const data: InsectHitData = model.metadata ?? {};
  if (data.hitEllipsoid) return capsuleOf(data.hitEllipsoid, data.hitCentre);
  if (data.sphereRadius)
    return { radius: data.sphereRadius / 1.2, halfHeight: 0, axis: 'y', centre: [0, 0, 0] };
  return null;
}

/** For a model with no declared proxy: the capsule of its drawn parts, measured once. */
function fitShape(model: TransformNode): HitShape {
  const rotation = orientationOf(model);
  const savedRotation = rotation.clone();
  rotation.copyFromFloats(0, 0, 0, 1);
  const box = model.getHierarchyBoundingVectors(true);
  rotation.copyFrom(savedRotation);
  const world = model.computeWorldMatrix(true);
  const scale = new Vector3();
  world.decompose(scale);
  const centre = box.min.add(box.max).scaleInPlace(0.5).subtractInPlace(world.getTranslation());
  const half = box.max.subtract(box.min).scaleInPlace(0.5);
  const absoluteScale = [Math.abs(scale.x) || 1, Math.abs(scale.y) || 1, Math.abs(scale.z) || 1];
  return capsuleOf(
    [half.x / absoluteScale[0], half.y / absoluteScale[1], half.z / absoluteScale[2]],
    [centre.x / absoluteScale[0], centre.y / absoluteScale[1], centre.z / absoluteScale[2]],
  );
}

interface Hitbox {
  model: TransformNode;
  shape: HitShape;
  collider: Collider;
  /** The size the collider was last given (physics metres). */
  size: number;
  enabled: boolean;
  /** Where its collider stands since it was last moved: a sphere that holds it (world metres). */
  placedX: number;
  placedY: number;
  placedZ: number;
  placedReach: number;
}

/** Margin of the spheres that decide which volumes a query may touch. */
const REACH_MARGIN = 1.02;

/** A grid cell's key. Two cells may share a key: a query then tries a few volumes more. */
const cellKey = (cellX: number, cellY: number, cellZ: number): number =>
  (Math.imul(cellX, 73856093) ^ Math.imul(cellY, 19349663) ^ Math.imul(cellZ, 83492791)) | 0;
/** Cells kept from one frame to the next, and cells a query looks into before trying every volume. */
const MAX_CELLS = 8192,
  MAX_CROSSED = 512;

/** Whether the segment from `origin` along the unit vector `unit`, `length` long, comes within `reach` of a point. */
function segmentNear(
  originX: number,
  originY: number,
  originZ: number,
  unitX: number,
  unitY: number,
  unitZ: number,
  length: number,
  pointX: number,
  pointY: number,
  pointZ: number,
  reach: number,
): boolean {
  const toX = pointX - originX,
    toY = pointY - originY,
    toZ = pointZ - originZ;
  const along = Math.min(length, Math.max(0, toX * unitX + toY * unitY + toZ * unitZ));
  const offX = toX - unitX * along,
    offY = toY - unitY * along,
    offZ = toZ - unitZ * along;
  return offX * offX + offY * offY + offZ * offZ <= reach * reach;
}

/**
 * Hit volumes of the living insects in a rigid world (rigid-world.ts): a sphere for a midge, a
 * capsule for the other species. Only shots look at them (no collision, no insect against
 * insect, the world never steps): each volume is a fixed collider moved by hand.
 *
 * A volume moves only when a query may touch it: a frame without a shot moves none, and a shot
 * moves the few that stand near its path, where they are now or where their collider was left.
 */
export class InsectHitboxes {
  private world: RigidWorld;
  private boxes = new Map<InsectId, Hitbox>();
  private ids = new Map<number, InsectId>();
  private position = { x: 0, y: 0, z: 0 };
  private rotation = { x: 0, y: 0, z: 0, w: 1 };
  private axes: Record<'x' | 'y' | 'z', Quaternion>;
  private worldRotation = new Quaternion();
  private worldPosition = new Vector3();
  private worldScale = new Vector3();
  private worldCentre = new Vector3();
  /** The volumes in play since the last `sync`, and whether each stands where its model is. */
  private live: Hitbox[] = [];
  private placed: boolean[] = [];
  /** Where each volume in play should stand: the sphere that holds it (world metres). */
  private centres: number[] = [];
  private reaches: number[] = [];
  /** Whether `centres` and `reaches` were read from the models since the last `sync`. */
  private located = false;
  /** The volumes in play by grid cell (`cellKey`), the cells' side and the widest reach. */
  private cells = new Map<number, number[]>();
  private cellSize = 1;
  private widest = 0;

  constructor(havok: Havok) {
    this.world = new RigidWorld(havok, { x: 0, y: 0, z: 0 });
    // A capsule stands along Y; these turn it onto a model axis.
    const up = Vector3.Up();
    this.axes = {
      x: Quaternion.FromUnitVectorsToRef(up, Vector3.Right(), new Quaternion()),
      y: Quaternion.Identity(),
      z: Quaternion.FromUnitVectorsToRef(up, new Vector3(0, 0, 1), new Quaternion()),
    };
  }

  /** Number of hit volumes. */
  get size(): number {
    return this.boxes.size;
  }

  /**
   * Brings the volumes in line with the insects: one per model, placed on it; a hidden or
   * `excluded` (already killed) insect has none in play. Call once a frame, after they moved.
   */
  sync(insects: InsectEntries, excluded: ReadonlySet<InsectId> | null = null): void {
    const seen = new Set<InsectId>();
    this.live.length = 0;
    this.located = false;
    for (const [id, model] of insects) {
      seen.add(id);
      let box = this.boxes.get(id);
      if (box && box.model !== model) {
        this.drop(id, box);
        box = undefined;
      }
      const live = model.isEnabled() && !excluded?.has(id);
      if (!box) {
        if (!live) continue;
        box = this.create(model);
        this.boxes.set(id, box);
        this.ids.set(box.collider.handle, id);
      }
      if (box.enabled !== live) {
        box.collider.setEnabled(live);
        box.enabled = live;
      }
      if (live) this.live.push(box);
    }
    for (const [id, box] of this.boxes) if (!seen.has(id)) this.drop(id, box);
  }

  /**
   * Reads from the models where each volume in play should stand (once per `sync`), and sorts
   * the volumes into the cells of a grid, by where they should stand and by where their collider
   * was left: a query then looks only at the cells it crosses.
   */
  private locate(): void {
    if (this.located) return;
    this.located = true;
    const { live, centres, reaches, placed, cells } = this;
    let widest = 0;
    for (let liveIndex = 0; liveIndex < live.length; liveIndex++) {
      const box = live[liveIndex];
      const sizeFactor = this.readPose(box);
      centres[liveIndex * 3] = this.worldCentre.x;
      centres[liveIndex * 3 + 1] = this.worldCentre.y;
      centres[liveIndex * 3 + 2] = this.worldCentre.z;
      const reach = (box.shape.radius + box.shape.halfHeight) * sizeFactor * REACH_MARGIN;
      reaches[liveIndex] = reach;
      placed[liveIndex] = false;
      widest = Math.max(widest, reach, box.placedReach);
    }
    this.widest = widest;
    this.cellSize = Math.max(widest * 4, 1e-6);
    if (cells.size > MAX_CELLS) cells.clear();
    else for (const cell of cells.values()) cell.length = 0;
    const size = this.cellSize;
    const keyAt = (x: number, y: number, z: number): number =>
      cellKey(Math.floor(x / size), Math.floor(y / size), Math.floor(z / size));
    const sort = (key: number, liveIndex: number): void => {
      const cell = cells.get(key);
      if (cell) cell.push(liveIndex);
      else cells.set(key, [liveIndex]);
    };
    for (let liveIndex = 0; liveIndex < live.length; liveIndex++) {
      const box = live[liveIndex];
      const stands = keyAt(
          centres[liveIndex * 3],
          centres[liveIndex * 3 + 1],
          centres[liveIndex * 3 + 2],
        ),
        left = keyAt(box.placedX, box.placedY, box.placedZ);
      sort(stands, liveIndex);
      if (left !== stands) sort(left, liveIndex);
    }
  }

  /** Moves the volume `liveIndex` onto its model if `near` holds where it stands or was left. */
  private settleOne(
    liveIndex: number,
    near: (x: number, y: number, z: number, reach: number) => boolean,
  ): void {
    const { live, centres, reaches, placed } = this;
    if (placed[liveIndex]) return;
    const box = live[liveIndex];
    if (
      near(
        centres[liveIndex * 3],
        centres[liveIndex * 3 + 1],
        centres[liveIndex * 3 + 2],
        reaches[liveIndex],
      ) ||
      near(box.placedX, box.placedY, box.placedZ, box.placedReach)
    ) {
      this.place(box);
      placed[liveIndex] = true;
    }
  }

  /**
   * Moves onto their models the volumes a query may touch: those for which `near(x, y, z, reach)`
   * holds, either where they should stand or where their collider was left. `bounds` is the box
   * the query lies in ([minX, minY, minZ, maxX, maxY, maxZ]); without it every volume is tried.
   */
  private settle(
    near: (x: number, y: number, z: number, reach: number) => boolean,
    bounds: readonly number[] | null = null,
  ): void {
    this.locate();
    const { live, cells, cellSize, widest } = this;
    if (bounds) {
      // A volume the query may touch has its centre within `widest` of the query's box.
      const fromX = Math.floor((bounds[0] - widest) / cellSize),
        fromY = Math.floor((bounds[1] - widest) / cellSize),
        fromZ = Math.floor((bounds[2] - widest) / cellSize),
        toX = Math.floor((bounds[3] + widest) / cellSize),
        toY = Math.floor((bounds[4] + widest) / cellSize),
        toZ = Math.floor((bounds[5] + widest) / cellSize);
      const crossed = (toX - fromX + 1) * (toY - fromY + 1) * (toZ - fromZ + 1);
      // A long ray crosses more cells than there are volumes: trying them all is shorter.
      if (crossed <= live.length && crossed <= MAX_CROSSED) {
        for (let cellX = fromX; cellX <= toX; cellX++)
          for (let cellY = fromY; cellY <= toY; cellY++)
            for (let cellZ = fromZ; cellZ <= toZ; cellZ++) {
              const cell = cells.get(cellKey(cellX, cellY, cellZ));
              if (cell) for (const liveIndex of cell) this.settleOne(liveIndex, near);
            }
        return;
      }
    }
    for (let liveIndex = 0; liveIndex < live.length; liveIndex++) this.settleOne(liveIndex, near);
  }

  /** First insect met by a ray within `maxDistance` (direction need not be a unit vector). */
  nearest(
    origin: Vector3,
    direction: Vector3,
    maxDistance = 60,
    excluded: ReadonlySet<InsectId> | null = null,
  ): InsectHit | null {
    const length = direction.length();
    if (!(length > 1e-6) || !Number.isFinite(length) || !Number.isFinite(maxDistance)) return null;
    const unit = { x: direction.x / length, y: direction.y / length, z: direction.z / length };
    this.settle(
      (x, y, z, reach) =>
        segmentNear(
          origin.x,
          origin.y,
          origin.z,
          unit.x,
          unit.y,
          unit.z,
          maxDistance,
          x,
          y,
          z,
          reach,
        ),
      [
        Math.min(origin.x, origin.x + unit.x * maxDistance),
        Math.min(origin.y, origin.y + unit.y * maxDistance),
        Math.min(origin.z, origin.z + unit.z * maxDistance),
        Math.max(origin.x, origin.x + unit.x * maxDistance),
        Math.max(origin.y, origin.y + unit.y * maxDistance),
        Math.max(origin.z, origin.z + unit.z * maxDistance),
      ],
    );
    const hit = this.world.castRay(
      { x: toPhysics(origin.x), y: toPhysics(origin.y), z: toPhysics(origin.z) },
      unit,
      toPhysics(maxDistance),
      {
        solid: true,
        accepts: excluded
          ? (collider) => !excluded.has(this.ids.get(collider.handle) as InsectId)
          : undefined,
      },
    );
    if (!hit) return null;
    const id = this.ids.get(hit.collider.handle);
    if (id === undefined) return null;
    const distance = toWorld(hit.distance);
    return {
      id,
      distance,
      point: new Vector3(unit.x, unit.y, unit.z).scaleInPlace(distance).addInPlace(origin),
    };
  }

  /** The first insect whose volume lies within `padding` of a point (an aircraft's nose), or null. */
  contact(point: Vector3, padding = 0): InsectId | null {
    this.settleAround(point, padding);
    const [found] = this.world.overlaps(
      { kind: 'sphere', radius: Math.max(1e-6, toPhysics(padding)) },
      { x: toPhysics(point.x), y: toPhysics(point.y), z: toPhysics(point.z) },
    );
    return found ? (this.ids.get(found.handle) ?? null) : null;
  }

  /** Every insect whose volume lies within `radius` of a point, with its distance to the surface. */
  within(point: Vector3, radius: number): { id: InsectId; distance: number }[] {
    const found: { id: InsectId; distance: number }[] = [];
    this.settleAround(point, radius);
    const at = { x: toPhysics(point.x), y: toPhysics(point.y), z: toPhysics(point.z) };
    const reach = Math.max(1e-6, toPhysics(radius));
    for (const collider of this.world.overlaps({ kind: 'sphere', radius: reach }, at, IDENTITY)) {
      const id = this.ids.get(collider.handle),
        projection = this.world.projectPoint(at, reach, { only: collider });
      if (id !== undefined && projection)
        found.push({ id, distance: toWorld(projection.distance) });
    }
    return found;
  }

  /** The volumes' edges, for the "Volumes" view (physics metres, see physics-debug.ts). */
  debugDraw(sink: DebugSink): void {
    this.settle(() => true);
    for (const box of this.boxes.values())
      if (box.enabled)
        box.collider.body.edges((from, to) =>
          sink([from.x, from.y, from.z], [to.x, to.y, to.z], 0xff5ad2),
        );
  }

  /** Moves onto their models the volumes that may lie within `radius` of a point. */
  private settleAround(point: Vector3, radius: number): void {
    const around = Math.max(0, radius);
    this.settle(
      (x, y, z, reach) => {
        const span = around + reach;
        return (x - point.x) ** 2 + (y - point.y) ** 2 + (z - point.z) ** 2 <= span * span;
      },
      [
        point.x - around,
        point.y - around,
        point.z - around,
        point.x + around,
        point.y + around,
        point.z + around,
      ],
    );
  }

  dispose(): void {
    this.live.length = 0;
    this.boxes.clear();
    this.ids.clear();
    this.world.free();
  }

  private create(model: TransformNode): Hitbox {
    const shape = declaredShape(model) ?? fitShape(model);
    const collider = this.world.createCollider({
      shape:
        shape.halfHeight > 0
          ? { kind: 'capsule', halfHeight: 1e-3, radius: 1e-3 }
          : { kind: 'sphere', radius: 1e-3 },
    });
    const box: Hitbox = {
      model,
      shape,
      collider,
      size: 0,
      enabled: true,
      placedX: 0,
      placedY: 0,
      placedZ: 0,
      placedReach: 0,
    };
    // A new collider stands at the world's origin: it joins its model at once.
    this.place(box);
    return box;
  }

  private drop(id: InsectId, box: Hitbox): void {
    this.world.removeCollider(box.collider);
    this.ids.delete(box.collider.handle);
    this.boxes.delete(id);
  }

  /**
   * Reads the model's pose in the world into `worldRotation` and `worldCentre` (the shape's
   * centre); answers the factor from the shape's sizes (model units) to world metres.
   */
  private readPose(box: Hitbox): number {
    const { model, shape } = box;
    if (!model.parent) {
      this.worldPosition.copyFrom(model.position);
      this.worldRotation.copyFrom(orientationOf(model));
      this.worldScale.copyFrom(model.scaling);
    } else
      model
        .computeWorldMatrix(true)
        .decompose(this.worldScale, this.worldRotation, this.worldPosition);
    const scale = Math.max(
      Math.abs(this.worldScale.x),
      Math.abs(this.worldScale.y),
      Math.abs(this.worldScale.z),
    );
    const tolerance = (model.metadata as InsectHitData | null)?.hitTolerance || 1;
    // The shape's centre is in model units, turned by the model.
    this.worldCentre.set(shape.centre[0], shape.centre[1], shape.centre[2]).scaleInPlace(scale);
    this.worldCentre
      .applyRotationQuaternionInPlace(this.worldRotation)
      .addInPlace(this.worldPosition);
    return scale * tolerance;
  }

  private place(box: Hitbox): void {
    const { shape, collider } = box;
    const sizeFactor = this.readPose(box);
    // Size, only when the model or its tolerance changed.
    const radius = toPhysics(shape.radius * sizeFactor);
    if (radius !== box.size) {
      box.size = radius;
      collider.setShape(
        shape.halfHeight > 0
          ? { kind: 'capsule', halfHeight: toPhysics(shape.halfHeight * sizeFactor), radius }
          : { kind: 'sphere', radius },
      );
    }
    box.placedX = this.worldCentre.x;
    box.placedY = this.worldCentre.y;
    box.placedZ = this.worldCentre.z;
    box.placedReach = (shape.radius + shape.halfHeight) * sizeFactor * REACH_MARGIN;
    const position = this.position;
    position.x = toPhysics(this.worldCentre.x);
    position.y = toPhysics(this.worldCentre.y);
    position.z = toPhysics(this.worldCentre.z);
    const rotation = this.rotation;
    // The capsule turns onto its axis.
    if (shape.halfHeight > 0) {
      this.worldRotation.multiplyInPlace(this.axes[shape.axis]);
      rotation.x = this.worldRotation.x;
      rotation.y = this.worldRotation.y;
      rotation.z = this.worldRotation.z;
      rotation.w = this.worldRotation.w;
    }
    this.world.placeCollider(collider, position, rotation);
  }
}
