// The vehicles nobody drives, in the room's ECS world (docs/ecs.md), with a Rapier world and the
// decor, for every type (ground vehicles and aircraft). `sync` the hosted vehicles, `step` to
// now, and read back the vehicles that moved. A vehicle is one entity of the room for its whole
// life (src/mechanics/vehicle/server/room-vehicles.entities.ts): being hosted (`Hosted`) only gives it a rig,
// which it loses when a pilot boards.
import { SERVER } from '../../../engine/ecs/components.ts';
import {
  FixedStep,
  clear,
  createGameWorld,
  defineTag,
  detach,
  has,
  slots,
  tag,
  type Entity,
  type GameWorld,
} from '../../../engine/ecs/ecs.ts';
import { AIR_TYPES, GROUND_TYPES, isVehicleType } from '../../../catalog/vehicle-rigs.ts';
import {
  asleepOf,
  bodyOf,
  wrecked,
  Rest,
  Rig,
  kickVehicle,
  placeVehicle,
  rigVehicle,
  setOwner,
  unrigVehicle,
  usePhysics,
  syncPoses,
  vehicleSteps,
  rigReport,
  worldStepped,
} from '../vehicle-physics.system.ts';
import { VehicleId, entityOfVehicle, vehicleEntity } from './room-vehicles.entities.ts';
import type { PhysicsWorld, Rapier, Solid } from '../../../engine/physics/physics-world.ts';
import type { RigidBody } from '@dimforge/rapier3d-compat';

/** Vehicle types the server simulates while nobody drives them: all of them. */
export const ECS_HOSTED: ReadonlySet<string> = new Set([...GROUND_TYPES, ...AIR_TYPES]);
export const isHosted = (type: string): boolean => ECS_HOSTED.has(type);

/**
 * A vehicle the room's physics simulates while nobody drives it: born so, or left by its pilot.
 * It gets its rig at the host's next step (once Rapier has loaded), the server's.
 */
export const Hosted = defineTag('Hosted');

/** The room's physics takes vehicle `id` (bought, or left by its pilot). */
export function hostVehicle(world: GameWorld, id: string): void {
  const entity = entityOfVehicle(world, id);
  if (entity !== undefined) tag(world, entity, Hosted);
}
/** The room's physics lets go of vehicle `id` (a pilot boarded, or it was wrecked). */
export function unhostVehicle(world: GameWorld, id: string): void {
  const entity = entityOfVehicle(world, id);
  if (entity === undefined || !has(world, entity, Hosted)) return;
  unrigVehicle(world, entity);
  detach(world, entity, Hosted);
}
/** The room's physics simulates vehicle `id`. */
export function isHostedVehicle(world: GameWorld, id: string): boolean {
  const entity = entityOfVehicle(world, id);
  return entity !== undefined && has(world, entity, Hosted);
}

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
  };
}
export interface HostUpdate {
  id: string;
  /** What its rig reports besides the columns (src/mechanics/vehicle/vehicle-physics.system.ts `rigReport`). */
  state: ReturnType<typeof rigReport>;
  destroyed: boolean;
}

export class EcsVehicleHost {
  readonly world: GameWorld;
  readonly physics: PhysicsWorld;
  private readonly clock = new FixedStep(STEP, MAX_STEPS);
  private readonly schedule = vehicleSteps();
  private readonly side = { me: SERVER };
  /** A world of its own (the tests'): cleared with the host. */
  private readonly ownsWorld: boolean;

  /** `world` is the room's world; without one the host has a world of its own. */
  constructor(
    RAPIER: Rapier,
    decor: Parameters<PhysicsWorld['useDecor']>[0],
    solids: readonly Solid[],
    world?: GameWorld,
  ) {
    this.ownsWorld = !world;
    this.world = world ?? createGameWorld(CAPACITY);
    this.physics = usePhysics(this.world, RAPIER, solids, decor);
  }

  get size(): number {
    return slots(this.world, [Hosted, Rig]).length;
  }
  has(id: string): boolean {
    return this.entity(id) !== undefined;
  }
  /** The entity of a vehicle this host simulates (hosted, with its rig). */
  entity(id: string): Entity | undefined {
    const entity = entityOfVehicle(this.world, id);
    return entity !== undefined && has(this.world, entity, Hosted) && has(this.world, entity, Rig)
      ? entity
      : undefined;
  }
  /** Every body of the vehicle is asleep. */
  asleep(id: string): boolean {
    const entity = this.entity(id);
    return entity !== undefined && asleepOf(entity);
  }
  /** The vehicle's main rigid body (tests and the debug view). */
  body(id: string): RigidBody | undefined {
    const entity = this.entity(id);
    return entity === undefined ? undefined : bodyOf(entity);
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
      const entity = vehicleEntity(this.world, vehicle.id, vehicle.state);
      tag(this.world, entity, Hosted);
      if (has(this.world, entity, Rig)) continue;
      placeVehicle(this.world, entity, vehicle.state);
      setOwner(this.world, entity, SERVER);
      rigVehicle(this.world, entity, vehicle.type, vehicle.state);
    }
    for (const slot of [...slots(this.world, [Hosted])]) {
      const id = VehicleId.get(slot)!;
      if (!ids.has(id)) unhostVehicle(this.world, id);
    }
  }

  /** The recoil of a gun on a parked tank (fired by its gunner): wakes it. */
  kick(id: string, aim: readonly number[]): void {
    const entity = this.entity(id);
    if (entity !== undefined) kickVehicle(this.world, entity, aim);
  }

  /** Advances to `now` (ms) in fixed steps; returns the vehicles simulated meanwhile. */
  step(now: number): HostUpdate[] {
    const steps = this.clock.due(now);
    // Once a step finds every vehicle asleep, the rest of the call is skipped (nothing moves
    // until a command wakes one).
    for (let stepIndex = 0; stepIndex < steps; stepIndex++) {
      this.schedule.run(this.world, STEP, this.side);
      if (!worldStepped(this.world)) break;
    }
    // The poses are read once per call, not at every step (Rapier calls are the cost).
    syncPoses(this.world, STEP, this.side);
    const updates: HostUpdate[] = [];
    for (const slot of slots(this.world, [Hosted, Rig])) {
      if (!Rest.moved.array[slot]) continue;
      Rest.moved.array[slot] = 0;
      updates.push({
        id: VehicleId.get(slot)!,
        state: rigReport(slot),
        destroyed: wrecked(slot),
      });
    }
    return updates;
  }

  /** The rigs leave with the Rapier world; the vehicles stay hosted, rigged again by a new host. */
  dispose(): void {
    for (const slot of [...slots(this.world, [Hosted])]) unrigVehicle(this.world, slot);
    this.physics.dispose();
    if (this.ownsWorld) clear(this.world);
  }
}
