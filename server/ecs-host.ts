// The server's ECS world for the vehicles nobody drives (docs/ecs.md): one per room, with its
// Rapier world and the decor. It replaces src/parked-host.ts type by type; it hosts the
// ground vehicles (Castor, tank, DCA truck) today. Same interface as ParkedHost: `sync` the hosted vehicles, `step` to now, and
// read back the vehicles that moved.
import { FixedStep, createGameWorld, slotOf, type Entity, type GameWorld } from '../src/ecs.ts';
import {
  GROUND_TYPES,
  Rest,
  Rig,
  SERVER,
  despawnVehicle,
  isGroundType,
  kickVehicle,
  spawnVehicle,
  usePhysics,
  vehicleSchedule,
  vehicleState,
  worldStepped,
} from '../src/ecs-vehicles.ts';
import type { PhysicsWorld, Rapier, Solid } from '../src/physics-world.ts';

/** Vehicle types this host simulates (the aircraft are still src/parked-host.ts's). */
export const ECS_HOSTED: ReadonlySet<string> = new Set(GROUND_TYPES);

const STEP = 1 / 60;
const MAX_STEPS = 15; // a stalled server catches up at most a quarter of a second
/** Slots per room: a room holds far fewer vehicles. */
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
  private readonly schedule = vehicleSchedule();
  private readonly side = { me: SERVER };
  private readonly entities = new Map<string, Entity>();

  constructor(R: Rapier, decor: Parameters<PhysicsWorld['useDecor']>[0], solids: readonly Solid[]) {
    this.w = createGameWorld(CAPACITY);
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
    const entry = e === undefined ? undefined : Rig.get(e);
    return !!entry && entry.rig.bodies.every((b) => b.isSleeping());
  }

  /** The vehicles to simulate now: new ones enter where they stand, the others leave. */
  sync(wanted: Iterable<HostedVehicle>): void {
    const ids = new Set<string>();
    for (const vehicle of wanted) {
      if (!isGroundType(vehicle.type)) continue;
      ids.add(vehicle.id);
      if (this.entities.has(vehicle.id)) continue;
      const e = spawnVehicle(this.w, {
        ...vehicle.state,
        type: vehicle.type,
        state: vehicle.state,
      });
      const entry = Rig.get(e);
      if (entry) entry.state.hp = vehicle.state.hp ?? 100;
      this.entities.set(vehicle.id, e);
    }
    for (const [id, e] of this.entities)
      if (!ids.has(id)) {
        despawnVehicle(this.w, e);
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
    // Like the parked host: once a step finds every vehicle asleep, the rest of the call is
    // skipped (nothing moves until a command wakes one).
    for (let i = 0; i < steps; i++) {
      this.schedule.run(this.w, STEP, this.side);
      if (!worldStepped(this.w)) break;
    }
    const updates: HostUpdate[] = [];
    for (const [id, e] of this.entities) {
      if (!Rest.moved.array[slotOf(e)]) continue;
      Rest.moved.set(e, 0);
      const state = vehicleState(e);
      updates.push({ id, state, destroyed: state.hp <= 0 });
    }
    return updates;
  }

  dispose(): void {
    this.physics.dispose();
    this.entities.clear();
  }
}
