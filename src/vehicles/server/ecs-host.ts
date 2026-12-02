// The vehicles nobody drives, in the room's ECS world (docs/ecs.md), with a Rapier world and the
// decor, for every type (ground vehicles and aircraft). `sync` the hosted vehicles, `step` to
// now, and read back the vehicles that moved.
import { SERVER } from '../../engine/ecs/components.ts';
import {
  FixedStep,
  createGameWorld,
  slotOf,
  type Entity,
  type GameWorld,
} from '../../engine/ecs/ecs.ts';
import {
  AIR_TYPES,
  GROUND_TYPES,
  asleepOf,
  bodyOf,
  isVehicleType,
  wrecked,
  Rest,
  despawnVehicle,
  kickVehicle,
  spawnVehicle,
  usePhysics,
  syncPoses,
  vehicleSteps,
  vehicleState,
  worldStepped,
} from '../ecs-vehicles.ts';
import type { PhysicsWorld, Rapier, Solid } from '../../engine/physics/physics-world.ts';
import type { RigidBody } from '@dimforge/rapier3d-compat';

/** Vehicle types the server simulates while nobody drives them: all of them. */
export const ECS_HOSTED: ReadonlySet<string> = new Set([...GROUND_TYPES, ...AIR_TYPES]);
export const isHosted = (type: string): boolean => ECS_HOSTED.has(type);

const STEP = 1 / 60;
const MAX_STEPS = 15; // a stalled server catches up at most a quarter of a second
/** Slots of a world of its own (the tests'): a room holds far fewer vehicles. */
const CAPACITY = 1024;

export interface HostedVehicle {
  id: string;
  type: string;
  state: {
    p: number[];
    q: number[];
    v: number[];
    omega?: number[];
    hp?: number;
    [field: string]: unknown;
  };
}
export interface HostUpdate {
  id: string;
  state: ReturnType<typeof vehicleState>;
  destroyed: boolean;
}

export class EcsVehicleHost {
  readonly w: GameWorld;
  readonly physics: PhysicsWorld;
  private readonly clock = new FixedStep(STEP, MAX_STEPS);
  private readonly schedule = vehicleSteps();
  private readonly side = { me: SERVER };
  private readonly entities = new Map<string, Entity>();

  /** `w` is the room's world; without one the host has a world of its own. */
  constructor(
    R: Rapier,
    decor: Parameters<PhysicsWorld['useDecor']>[0],
    solids: readonly Solid[],
    w: GameWorld = createGameWorld(CAPACITY),
  ) {
    this.w = w;
    this.physics = usePhysics(this.w, R, solids, decor);
  }

  get size(): number {
    return this.entities.size;
  }
  has(id: string): boolean {
    return this.entities.has(id);
  }
  entity(id: string): Entity | undefined {
    return this.entities.get(id);
  }
  /** Every body of the vehicle is asleep. */
  asleep(id: string): boolean {
    const e = this.entities.get(id);
    return e !== undefined && asleepOf(e);
  }
  /** The vehicle's main rigid body (tests and the debug view). */
  body(id: string): RigidBody | undefined {
    const e = this.entities.get(id);
    return e === undefined ? undefined : bodyOf(e);
  }

  /** The vehicles to simulate now: new ones enter where they stand, the others leave. */
  sync(wanted: Iterable<HostedVehicle>): void {
    const ids = new Set<string>();
    for (const vehicle of wanted) {
      if (!isVehicleType(vehicle.type)) continue;
      ids.add(vehicle.id);
      if (this.entities.has(vehicle.id)) continue;
      const e = spawnVehicle(this.w, {
        ...vehicle.state,
        type: vehicle.type,
        state: vehicle.state,
      });
      this.entities.set(vehicle.id, e);
    }
    for (const [id, entity] of this.entities)
      if (!ids.has(id)) {
        despawnVehicle(this.w, entity);
        this.entities.delete(id);
      }
  }

  /** The recoil of a gun on a parked tank (fired by its gunner): wakes it. */
  kick(id: string, aim: readonly number[]): void {
    const e = this.entities.get(id);
    if (e !== undefined) kickVehicle(this.w, e, aim);
  }

  /** Advances to `now` (ms) in fixed steps; returns the vehicles simulated meanwhile. */
  step(now: number): HostUpdate[] {
    const steps = this.clock.due(now);
    // Once a step finds every vehicle asleep, the rest of the call is skipped (nothing moves
    // until a command wakes one).
    for (let i = 0; i < steps; i++) {
      this.schedule.run(this.w, STEP, this.side);
      if (!worldStepped(this.w)) break;
    }
    // The poses are read once per call, not at every step (Rapier calls are the cost).
    syncPoses(this.w, STEP, this.side);
    const updates: HostUpdate[] = [];
    for (const [id, entity] of this.entities) {
      if (!Rest.moved.array[slotOf(entity)]) continue;
      Rest.moved.set(entity, 0);
      updates.push({ id, state: vehicleState(entity), destroyed: wrecked(entity) });
    }
    return updates;
  }

  dispose(): void {
    for (const entity of this.entities.values()) despawnVehicle(this.w, entity);
    this.entities.clear();
    this.physics.dispose();
  }
}
