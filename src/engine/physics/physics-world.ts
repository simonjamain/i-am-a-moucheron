import type RAPIER from '@dimforge/rapier3d-compat';
import type { Collider as RapierCollider, World } from '@dimforge/rapier3d-compat';
import { ACTOR_UNIT, MAP } from '../../common/scale.ts';
import { colliderBounds } from './oriented-collider.ts';
import type { Collider } from './oriented-collider.ts';
import type { XYZ } from '../../common/types.ts';

/** The Rapier module (the default export of `rapier.compat.mjs`). */
export type Rapier = typeof RAPIER;
/** A room solid as the physics reads it: its corners and, for a turned piece, its yaw frame
 * (oriented-collider.ts). A THREE.Box3 is one. */
export type Solid = Collider;

// Physics runs in real human units: a pilot is 1.8 m tall, gravity is 9.81 m/s².
// The game world is much smaller (a pilot is ~3 cm in the office), so every value
// crosses this boundary through toPhysics / toWorld. Making the players twice as
// small only changes ACTOR_UNIT: the feel of the physics is untouched.
export const HUMAN_HEIGHT = 1.8; // metres
export const PILOT_MODEL_UNITS = 5.6; // height of a pilot model, in model units
export const GRAVITY = 9.81;
// Physics metres per model unit (a model unit is ACTOR_UNIT world metres).
export const MODEL_UNIT = HUMAN_HEIGHT / PILOT_MODEL_UNITS;
// World metres per physics metre.
export const WORLD_PER_METRE = ACTOR_UNIT / MODEL_UNIT;
export const toPhysics = (world: number): number => world / WORLD_PER_METRE;
export const toWorld = (metres: number): number => metres * WORLD_PER_METRE;

// Falling from a desk kills a ground vehicle above this drop height (about 6 cm of
// the office, as before the physics engine); kept as a height so that it does not
// depend on the gravity value.
const KILL_DROP = toPhysics(MAP.metres(20) ** 2 / (2 * MAP.metres(9.81)));
export const FALL_KILL_SPEED = Math.sqrt(2 * GRAVITY * KILL_DROP);

/** `vector` turned by the unit quaternion `rotation` (Rapier objects). */
export const rotate = (rotation: Rotation, vector: { x: number; y: number; z: number }): XYZ => {
  const { x, y, z, w } = rotation,
    crossX = 2 * (y * vector.z - z * vector.y),
    crossY = 2 * (z * vector.x - x * vector.z),
    crossZ = 2 * (x * vector.y - y * vector.x);
  return {
    x: vector.x + w * crossX + (y * crossZ - z * crossY),
    y: vector.y + w * crossY + (z * crossX - x * crossZ),
    z: vector.z + w * crossZ + (x * crossY - y * crossX),
  };
};

/** A rotation as Rapier gives and takes it: a unit quaternion. */
export interface Rotation {
  x: number;
  y: number;
  z: number;
  w: number;
}
/** `first` then `second` in the frame `first` makes (the quaternion product first · second). */
export function composeRotations(first: Rotation, second: Rotation): Rotation {
  return {
    x: first.w * second.x + first.x * second.w + first.y * second.z - first.z * second.y,
    y: first.w * second.y - first.x * second.z + first.y * second.w + first.z * second.x,
    z: first.w * second.z + first.x * second.y - first.y * second.x + first.z * second.w,
    w: first.w * second.w - first.x * second.x - first.y * second.y - first.z * second.z,
  };
}
/** The opposite turn of a unit quaternion. */
export function inverseRotation(rotation: Rotation): Rotation {
  return { x: -rotation.x, y: -rotation.y, z: -rotation.z, w: rotation.w };
}
/** A turn of `angle` radians about the axis (x, y, z), which need not be unit length. */
export function axisRotation(x: number, y: number, z: number, angle: number): Rotation {
  const sine = Math.sin(angle / 2),
    length = Math.hypot(x, y, z) || 1;
  return {
    x: (x / length) * sine,
    y: (y / length) * sine,
    z: (z / length) * sine,
    w: Math.cos(angle / 2),
  };
}

let loading: Promise<Rapier> | null = null;
// Rapier is a 4 MB script (WebAssembly inlined): load it only when a rig needs
// it. The caller passes the import itself, `() => import('@dimforge/rapier3d-compat')`, so that
// the build can version the URL; Node tests import the vendor file.
export function loadRapier(
  importer: () => Promise<{ default?: Rapier } & Partial<Rapier>>,
): Promise<Rapier> {
  loading ??= importer().then(async (module) => {
    const rapier = (module.default ?? module) as Rapier;
    await rapier.init();
    return rapier;
  });
  return loading;
}

const FLOOR_CELLS = 40;
const MIN_HALF = 0.005; // metres: thinner solids would be degenerate cuboids
// A solid's geometry as numbers (box corners, then yaw frame), to spot a moved box without
// building strings every step.
const SIG_LENGTH = 10;
function signature(box: Solid, into: Float64Array = new Float64Array(SIG_LENGTH)): Float64Array {
  const frame = box.oriented;
  into[0] = box.min.x;
  into[1] = box.min.y;
  into[2] = box.min.z;
  into[3] = box.max.x;
  into[4] = box.max.y;
  into[5] = box.max.z;
  into[6] = frame ? frame.x : NaN;
  into[7] = frame ? frame.z : NaN;
  into[8] = frame ? frame.cosine : NaN;
  into[9] = frame ? frame.sine : NaN;
  return into;
}
const sameSignature = (first: Float64Array, second: Float64Array): boolean => {
  for (let index = 0; index < SIG_LENGTH; index++)
    if (
      first[index] !== second[index] &&
      !(first[index] !== first[index] && second[index] !== second[index])
    )
      return false;
  return true;
};

// Fixed solids of the room in a Rapier world. `colliders` is the game's list of
// Box3 (optionally with a yaw frame, see oriented-collider.ts); the list changes
// when placements are added or removed, so sync() diffs it on every step.
export class PhysicsWorld {
  RAPIER: Rapier;
  world: World;
  solids = new Map<Solid, { collider: RapierCollider; signature: Float64Array }>();
  private scratch = new Float64Array(SIG_LENGTH);
  floor: RapierCollider;
  /** Gravity of the world (m/s²). */
  gravity: number;
  /** Shared worlds (src/mechanics/vehicle/vehicle-physics.system.ts): rigs ask for a step, the world steps once. */
  deferred = false;
  private requested = 0;
  /** The decor whose triangles stand for the props' boxes, and their copies here. */
  decor: { addTo(world: World): RapierCollider[] } | null = null;
  decorColliders: RapierCollider[] = [];

  /**
   * `floorHalf`: a flat heightfield floor (physics metres from the centre) instead of the huge
   * slab: a shape cast against a very wide cuboid loses precision (a character controller ends
   * centimetres inside it), a heightfield made of small cells does not.
   */
  constructor(RAPIER: Rapier, { gravity = GRAVITY, floorHalf = 0 } = {}) {
    this.RAPIER = RAPIER;
    this.gravity = gravity;
    this.world = new RAPIER.World({ x: 0, y: -gravity, z: 0 });
    // The office floor (y = 0) is a wide slab, not a box of the layout.
    this.floor = this.world.createCollider(
      (floorHalf > 0
        ? RAPIER.ColliderDesc.heightfield(
            FLOOR_CELLS,
            FLOOR_CELLS,
            new Float32Array((FLOOR_CELLS + 1) ** 2),
            { x: 2 * floorHalf, y: 1, z: 2 * floorHalf },
          )
        : RAPIER.ColliderDesc.cuboid(5000, 1, 5000).setTranslation(0, -1, 0)
      ).setFriction(1),
    );
  }

  addSolid(box: Solid): RapierCollider {
    const RAPIER = this.RAPIER,
      frame = box.oriented,
      bounds = colliderBounds(box);
    // The local rectangle is relative to the frame origin; y is already world y.
    const localX = (bounds.min.x + bounds.max.x) / 2,
      localZ = (bounds.min.z + bounds.max.z) / 2,
      centreX = frame ? frame.x + frame.cosine * localX + frame.sine * localZ : localX,
      centreZ = frame ? frame.z - frame.sine * localX + frame.cosine * localZ : localZ,
      centreY = (box.min.y + box.max.y) / 2,
      half = [
        (bounds.max.x - bounds.min.x) / 2,
        (box.max.y - box.min.y) / 2,
        (bounds.max.z - bounds.min.z) / 2,
      ].map((extent) => Math.max(MIN_HALF, toPhysics(extent))) as [number, number, number];
    const yaw = frame ? Math.atan2(frame.sine, frame.cosine) : 0;
    const description = RAPIER.ColliderDesc.cuboid(...half)
      .setTranslation(toPhysics(centreX), toPhysics(centreY), toPhysics(centreZ))
      .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
      .setFriction(0.4);
    return this.world.createCollider(description);
  }

  /**
   * Uses the props' real triangles (office-collision.physics.ts) instead of their boxes:
   * copies the decor's trimesh colliders into this world, once per decor.
   */
  useDecor(decor: { addTo(world: World): RapierCollider[] } | null | undefined): void {
    if ((decor ?? null) === this.decor) return;
    for (const decorCollider of this.decorColliders)
      this.world.removeCollider(decorCollider, false);
    this.decor = decor ?? null;
    this.decorColliders = decor ? decor.addTo(this.world) : [];
  }

  private walled = false;
  /**
   * Invisible walls round the room (inner faces at ±halfX and ±halfZ, game metres, up to
   * `height`), once per world: the room has no front wall, and an aircraft that leaves it
   * must meet a contact like any other, not a rule of its own.
   */
  addRoomWalls(halfX: number, halfZ: number, height: number): void {
    if (this.walled) return;
    this.walled = true;
    const RAPIER = this.RAPIER,
      thick = toPhysics(1),
      halfHeight = toPhysics(height) / 2,
      wallX = toPhysics(halfX),
      wallZ = toPhysics(halfZ);
    const wall = (x: number, z: number, ex: number, ez: number): void => {
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(ex, halfHeight, ez)
          .setTranslation(x, halfHeight, z)
          .setFriction(0.4),
      );
    };
    wall(wallX + thick, 0, thick, wallZ + 2 * thick);
    wall(-wallX - thick, 0, thick, wallZ + 2 * thick);
    wall(0, wallZ + thick, wallX + 2 * thick, thick);
    wall(0, -wallZ - thick, wallX + 2 * thick, thick);
  }

  /** Mirrors the game's solids; returns true when a solid was added, moved or removed. */
  sync(allColliders: readonly Solid[]): boolean {
    // With the decor's triangles here, the pack props' boxes are left out.
    const colliders = this.decor
      ? allColliders.filter((allCollider) => !(allCollider as Solid & { decor?: boolean }).decor)
      : allColliders;
    let changed = false;
    {
      const live = new Set(colliders);
      for (const [box, entry] of this.solids)
        if (!live.has(box)) {
          this.world.removeCollider(entry.collider, false);
          this.solids.delete(box);
          changed = true;
        }
    }
    for (const box of colliders) {
      const known = this.solids.get(box);
      signature(box, this.scratch);
      if (known && sameSignature(known.signature, this.scratch)) continue;
      if (known) this.world.removeCollider(known.collider, false);
      this.solids.set(box, { collider: this.addSolid(box), signature: signature(box) });
      changed = true;
    }
    return changed;
  }

  step(deltaSeconds: number): void {
    if (this.deferred) {
      this.requested = deltaSeconds;
      return;
    }
    this.world.timestep = deltaSeconds;
    this.world.step();
  }

  /** Steps a shared world once for all the rigs that asked for a step; false if none did. */
  flush(): boolean {
    if (!this.requested) return false;
    this.world.timestep = this.requested;
    this.requested = 0;
    this.world.step();
    return true;
  }

  dispose(): void {
    this.world.free();
    this.solids.clear();
  }
}
