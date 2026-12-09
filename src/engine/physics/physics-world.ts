import { ACTOR_UNIT, MAP } from '../../common/scale.ts';
import type { Havok } from './havok.ts';
import { RigidWorld, type Collider as RigidCollider } from './rigid-world.ts';
import { yawRotation } from './rotation.ts';
import { colliderBounds } from './oriented-collider.ts';
import type { Collider } from './oriented-collider.ts';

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

// Half-width of the floor slab, physics metres: the room is about 500 m wide here.
const FLOOR_HALF = 5000;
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

/** What the decor (office-collision.physics.ts) lends a physics world: its props as fixed colliders. */
export interface DecorSource {
  addTo(world: RigidWorld): RigidCollider[];
}

// Fixed solids of the room in a rigid world (rigid-world.ts). `colliders` is the game's list of
// Box3 (optionally with a yaw frame, see oriented-collider.ts); the list changes when
// placements are added or removed, so sync() diffs it on every step.
export class PhysicsWorld {
  readonly havok: Havok;
  readonly world: RigidWorld;
  solids = new Map<Solid, { collider: RigidCollider; signature: Float64Array }>();
  private scratch = new Float64Array(SIG_LENGTH);
  readonly floor: RigidCollider;
  /** Gravity of the world (m/s²). */
  gravity: number;
  /** Shared worlds (src/mechanics/vehicle/vehicle-physics.system.ts): rigs ask for a step, the world steps once. */
  deferred = false;
  private requested = 0;
  /** The decor whose triangles stand for the props' boxes, and their copies here. */
  decor: DecorSource | null = null;
  decorColliders: RigidCollider[] = [];

  constructor(havok: Havok, { gravity = GRAVITY } = {}) {
    this.havok = havok;
    this.gravity = gravity;
    this.world = new RigidWorld(havok, { x: 0, y: -gravity, z: 0 });
    // The office floor (y = 0) is a wide slab, not a box of the layout.
    this.floor = this.world.createCollider({
      shape: { kind: 'box', half: [FLOOR_HALF, 1, FLOOR_HALF] },
      position: { x: 0, y: -1, z: 0 },
      friction: 1,
    });
  }

  addSolid(box: Solid): RigidCollider {
    const frame = box.oriented,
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
    return this.world.createCollider({
      shape: { kind: 'box', half },
      position: { x: toPhysics(centreX), y: toPhysics(centreY), z: toPhysics(centreZ) },
      rotation: yawRotation(frame ? Math.atan2(frame.sine, frame.cosine) : 0),
      friction: 0.4,
    });
  }

  /**
   * Uses the props' real triangles (office-collision.physics.ts) instead of their boxes:
   * copies the decor's colliders into this world, once per decor.
   */
  useDecor(decor: DecorSource | null | undefined): void {
    if ((decor ?? null) === this.decor) return;
    for (const decorCollider of this.decorColliders) this.world.removeCollider(decorCollider);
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
    const thick = toPhysics(1),
      halfHeight = toPhysics(height) / 2,
      wallX = toPhysics(halfX),
      wallZ = toPhysics(halfZ);
    const wall = (x: number, z: number, halfX: number, halfZ: number): void => {
      this.world.createCollider({
        shape: { kind: 'box', half: [halfX, halfHeight, halfZ] },
        position: { x, y: halfHeight, z },
        friction: 0.4,
      });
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
          this.world.removeCollider(entry.collider);
          this.solids.delete(box);
          changed = true;
        }
    }
    for (const box of colliders) {
      const known = this.solids.get(box);
      signature(box, this.scratch);
      if (known && sameSignature(known.signature, this.scratch)) continue;
      if (known) this.world.removeCollider(known.collider);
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
    this.world.step(deltaSeconds);
  }

  /** Steps a shared world once for all the rigs that asked for a step; false if none did. */
  flush(): boolean {
    if (!this.requested) return false;
    const deltaSeconds = this.requested;
    this.requested = 0;
    this.world.step(deltaSeconds);
    return true;
  }

  dispose(): void {
    this.world.free();
    this.solids.clear();
  }
}
