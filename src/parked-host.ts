import type { World, RigidBody, Collider } from '@dimforge/rapier3d-compat';
import { OFFICE_LAYOUT } from './layout.ts';
import { outOfFlight } from './sky-passage.ts';
import type { VehicleProfile } from './fleet.ts';
import { PLANE_CRASH_IMPACT, PLANE_TYPES, PlaneRig, type PlaneState } from './plane-physics.ts';
import { HELI_CRASH_IMPACT, HELI_TYPES, HeliRig } from './heli-physics.ts';
import { PhysicsWorld, toWorld, type Rapier, type Solid } from './physics-world.ts';

/** Aircraft the server simulates here while nobody is aboard (ground vehicles: server/ecs-host.ts). */
export const HOSTED_PLANES: ReadonlySet<string> = new Set([...PLANE_TYPES, ...HELI_TYPES]);
export const isHosted = (type: string): boolean => HOSTED_PLANES.has(type);

const STEP = 1 / 60;
const MAX_STEPS = 15; // a stalled server catches up at most a quarter of a second

export interface HostedVehicle {
  id: string;
  /** Vehicle type (src/fleet.ts): its geometry and its rig. */
  type: string;
  state: PlaneState & Record<string, unknown>;
  profile?: Partial<VehicleProfile> | null;
}
interface Entry extends HostedVehicle {
  plane: PlaneRig | HeliRig;
  impact: number;
  /** Reported once more after it fell asleep. */
  reported: boolean;
}
export interface ParkedUpdate {
  id: string;
  /** The fields of the vehicle's state that changed (position, attitude, speeds…). */
  state: Record<string, unknown>;
  /** The vehicle is destroyed: it hit something hard, fell, or left the room. */
  destroyed: boolean;
}

/**
 * The server's physics for the aircraft nobody flies (src/plane-physics.ts, src/heli-physics.ts):
 * all of a room's parked aircraft share one Rapier world with the decor's triangles. They are
 * left as the pilot left them (brakes on, engine off), come to rest and the engine puts them to
 * sleep. A sleeper costs nothing until someone takes the controls (the aircraft then leaves this
 * world, `sync`) or something wakes it. The ground vehicles are the ECS host's (server/ecs-host.ts).
 */
export class ParkedHost {
  readonly physics: PhysicsWorld;
  private entries = new Map<string, Entry>();
  private last: number | null = null;
  private pending = 0;
  private R: Rapier;
  private solids: readonly Solid[];

  constructor(
    R: Rapier,
    decor: { addTo(world: World): Collider[] } | null,
    solids: readonly Solid[],
  ) {
    this.R = R;
    this.solids = solids;
    this.physics = new PhysicsWorld(R);
    this.physics.deferred = true;
    this.physics.useDecor(decor);
    this.physics.sync(solids);
  }

  get size(): number {
    return this.entries.size;
  }
  has(id: string): boolean {
    return this.entries.has(id);
  }
  /** The first rigid body of a vehicle (tests and the debug view). */
  body(id: string): RigidBody | undefined {
    const entry = this.entries.get(id);
    return this.entries.get(id)?.plane.body;
  }
  /** The aircraft is asleep. */
  asleep(id: string): boolean {
    return !!this.entries.get(id)?.plane.asleep;
  }

  /** Vehicles that must be simulated now: the others are dropped from the world. */
  sync(wanted: Iterable<HostedVehicle>): void {
    const ids = new Set<string>();
    for (const vehicle of wanted) {
      ids.add(vehicle.id);
      if (this.entries.has(vehicle.id)) continue;
      if (!HOSTED_PLANES.has(vehicle.type)) continue;
      const state = { ...vehicle.state };
      const plane = HELI_TYPES.has(vehicle.type)
        ? new HeliRig(this.R, vehicle.type, this.physics, true)
        : new PlaneRig(this.R, vehicle.type, this.physics, true);
      plane.adopt({ ...state, gas: 0 });
      this.entries.set(vehicle.id, { ...vehicle, state, plane, impact: 0, reported: false });
    }
    for (const [id, entry] of this.entries)
      if (!ids.has(id)) {
        this.physics.world.removeRigidBody(entry.plane.body);
        this.entries.delete(id);
      }
  }

  /** Advances to `now` (ms). Returns the vehicles that moved (or were destroyed). */
  step(now: number): ParkedUpdate[] {
    if (this.last === null) this.last = now;
    this.pending = Math.min(this.pending + (now - this.last) / 1000, MAX_STEPS * STEP);
    this.last = now;
    const moved = new Set<string>();
    const idle = { pitch: 0, roll: 0, yaw: 0 };
    while (this.pending >= STEP) {
      this.pending -= STEP;
      let any = false;
      for (const entry of this.entries.values()) {
        if (entry.plane.asleep) continue;
        any = true;
        entry.state.gas = 0;
        entry.plane.forces(entry.state, idle, STEP, entry.profile, true);
      }
      if (!any) break;
      // Aircraft only apply their forces: the host steps the world once for all of them.
      this.physics.step(STEP);
      this.physics.flush();
      for (const entry of this.entries.values()) {
        if (entry.plane.asleep && entry.reported) continue;
        entry.impact = Math.max(entry.impact, entry.plane.impact());
        moved.add(entry.id);
      }
    }
    const updates: ParkedUpdate[] = [];
    const bounds = OFFICE_LAYOUT.bounds;
    for (const id of moved) {
      const entry = this.entries.get(id);
      if (!entry) continue;
      const body = entry.plane.body,
        p = body.translation(),
        q = body.rotation(),
        v = body.linvel(),
        w = body.angvel();
      const world = [toWorld(p.x), toWorld(p.y), toWorld(p.z)];
      // Aeroplanes meet the room's walls in the engine; helicopters keep the bounds rule.
      const heli = entry.plane instanceof HeliRig;
      const destroyed =
        entry.impact > (heli ? HELI_CRASH_IMPACT : PLANE_CRASH_IMPACT) ||
        (heli && outOfFlight({ x: world[0], y: world[1], z: world[2] }, bounds));
      entry.impact = 0;
      // A body that fell asleep reports once more, then stays out of the updates.
      entry.reported = body.isSleeping();
      entry.state.p = world;
      updates.push({
        id,
        state: {
          p: world,
          q: [q.x, q.y, q.z, q.w],
          v: [toWorld(v.x), toWorld(v.y), toWorld(v.z)],
          omega: [w.x, w.y, w.z],
          landed: entry.plane.compression[0] > 0 || entry.plane.compression[1] > 0,
          gas: 0,
          ...(entry.plane instanceof HeliRig ? { rotorPower: entry.plane.rotorPower } : {}),
        },
        destroyed,
      });
    }
    return updates;
  }

  dispose(): void {
    this.physics.dispose();
    this.entries.clear();
  }
}
