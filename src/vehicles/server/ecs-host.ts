// The vehicles nobody drives, in the room's ECS world (docs/ecs.md), with a Rapier world and the
// decor, for every type (ground vehicles and aircraft). `sync` the hosted vehicles, `step` to
// now, and read back the vehicles that moved. A vehicle is one entity of the room for its whole
// life (`vehicleEntity`): being hosted only gives it a rig, which it loses when a pilot boards.
import { SERVER } from '../../engine/ecs/components.ts';
import {
  FixedStep,
  clear,
  createGameWorld,
  despawn,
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
  kickVehicle,
  placeVehicle,
  rigVehicle,
  setOwner,
  spawnVehicle,
  unrigVehicle,
  usePhysics,
  syncPoses,
  vehicleSteps,
  vehicleState,
  worldStepped,
  type Pose,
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

const named = new WeakMap<GameWorld, Map<string, Entity>>();
const namesOf = (w: GameWorld): Map<string, Entity> => {
  let names = named.get(w);
  if (!names) named.set(w, (names = new Map()));
  return names;
};
/** The entity of the room's vehicle `id`, born bodiless at `pose` the first time it is asked. */
export function vehicleEntity(w: GameWorld, id: string, pose: Pose): Entity {
  const names = namesOf(w);
  let entity = names.get(id);
  if (entity === undefined) names.set(id, (entity = spawnVehicle(w, { ...pose, bodiless: true })));
  return entity;
}
/** The vehicle left the room (its host has already released it). */
export function forgetVehicle(w: GameWorld, id: string): void {
  const entity = namesOf(w).get(id);
  if (entity === undefined) return;
  namesOf(w).delete(id);
  despawn(w, entity);
}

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
  /** The hosted vehicles' entities, by vehicle id. */
  private readonly entities = new Map<string, Entity>();
  /** A world of its own (the tests'): cleared with the host. */
  private readonly ownsWorld: boolean;

  /** `w` is the room's world; without one the host has a world of its own. */
  constructor(
    R: Rapier,
    decor: Parameters<PhysicsWorld['useDecor']>[0],
    solids: readonly Solid[],
    w?: GameWorld,
  ) {
    this.ownsWorld = !w;
    this.w = w ?? createGameWorld(CAPACITY);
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

  /**
   * The vehicles to simulate now: new ones get a rig where they stand, the server's; those
   * that leave lose it (a pilot boarded, or it was wrecked) and keep their entity.
   */
  sync(wanted: Iterable<HostedVehicle>): void {
    const ids = new Set<string>();
    for (const vehicle of wanted) {
      if (!isVehicleType(vehicle.type)) continue;
      ids.add(vehicle.id);
      if (this.entities.has(vehicle.id)) continue;
      const entity = vehicleEntity(this.w, vehicle.id, vehicle.state);
      placeVehicle(this.w, entity, vehicle.state);
      setOwner(this.w, entity, SERVER);
      rigVehicle(this.w, entity, vehicle.type, vehicle.state);
      this.entities.set(vehicle.id, entity);
    }
    for (const [id, entity] of this.entities)
      if (!ids.has(id)) {
        unrigVehicle(this.w, entity);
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
    for (const entity of this.entities.values()) unrigVehicle(this.w, entity);
    this.entities.clear();
    this.physics.dispose();
    if (this.ownsWorld) clear(this.w);
  }
}
