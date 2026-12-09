import type { Havok } from './havok.ts';
import { CharacterMover, type MoverOptions } from './character-mover.ts';
import { PhysicsWorld, toPhysics, toWorld, type DecorSource, type Solid } from './physics-world.ts';
import type { XYZ } from '../../common/types.ts';

/** What a walker is for the engine: a capsule standing on `from`, in game metres. */
export interface WalkerShape {
  radius: number;
  height: number;
  /** Rest height of the walker's reference point above the surface it stands on. */
  hover: number;
  /** Highest step the walker climbs without jumping. */
  step: number;
}

export interface WalkerMove {
  x: number;
  y: number;
  z: number;
  /** True when the walker ends standing on a surface. */
  grounded: boolean;
}

const SKIN = 0.1; // share of `hover` kept as the mover's gap to every surface
const DOWN = { x: 0, y: -1, z: 0 };

/**
 * Where people walk: the room's solids in a rigid world (the floor, the boxes of the shell and
 * constructions, the props' triangles) and a character mover (character-mover.ts) to move a
 * capsule through it (sliding along walls, climbing steps, staying on the ground). Gravity,
 * jumps and parachutes stay the game's rules (src/mechanics/walking/walker-fall.rules.ts); this
 * only answers "where does the walker end up".
 */
export class WalkerWorld {
  private physics: PhysicsWorld;
  private mover: CharacterMover;
  private lastDecor: DecorSource | undefined;

  constructor(havok: Havok) {
    this.physics = new PhysicsWorld(havok, { gravity: 0 });
    this.mover = new CharacterMover(this.physics.world);
  }

  /** Brings the world in line with the game's solids and decor; cheap when nothing moved. */
  sync(colliders: readonly Solid[], decor?: DecorSource): void {
    if (decor !== this.lastDecor) {
      this.physics.useDecor(decor ?? null);
      this.lastDecor = decor;
    }
    this.physics.sync(colliders);
  }

  private options(shape: WalkerShape, snap: boolean): MoverOptions {
    const radius = toPhysics(shape.radius);
    return {
      shape: {
        kind: 'capsule',
        radius,
        halfHeight: Math.max(0.001, toPhysics(shape.height) / 2 - radius),
      },
      skin: toPhysics(shape.hover * SKIN),
      stepHeight: toPhysics(shape.step),
      stepMinWidth: radius * 0.3,
      maxClimbAngle: (60 * Math.PI) / 180,
      snapDistance: snap ? toPhysics(shape.step) : 0,
    };
  }

  /**
   * The reference height of a walker placed at `from`: lifted onto the surface just below
   * it (within a step) when it was put at floor level, as a newly spawned or teleported
   * body is. Unchanged where there is no surface close below.
   */
  settle(from: XYZ, shape: WalkerShape): number {
    const hit = this.physics.world.castRay(
      { x: toPhysics(from.x), y: toPhysics(from.y + shape.step), z: toPhysics(from.z) },
      DOWN,
      toPhysics(shape.step * 2),
    );
    if (!hit) return from.y;
    const surface = from.y + shape.step - toWorld(hit.distance);
    return Math.max(from.y, surface + shape.hover);
  }

  /** Moves the walker standing at `from` by `delta` through the solids. */
  move(from: XYZ, delta: XYZ, shape: WalkerShape, snap = true): WalkerMove {
    const skin = shape.hover * SKIN,
      // The capsule's feet rest `skin` above the surface when the reference point is `hover` up.
      feet = from.y - (shape.hover - skin),
      centreY = feet + shape.height / 2,
      result = this.mover.move(
        { x: toPhysics(from.x), y: toPhysics(centreY), z: toPhysics(from.z) },
        { x: toPhysics(delta.x), y: toPhysics(delta.y), z: toPhysics(delta.z) },
        this.options(shape, snap),
      );
    const dropY = toWorld(result.position.y) - centreY;
    // Falling, the ground is under the feet only when it stopped the descent.
    const blocked = delta.y < 0 && dropY - delta.y > shape.hover * 0.01;
    return {
      x: toWorld(result.position.x),
      y: from.y + dropY,
      z: toWorld(result.position.z),
      grounded: snap ? result.grounded : blocked,
    };
  }

  dispose(): void {
    this.physics.dispose();
  }
}
