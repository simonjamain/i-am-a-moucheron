// Vehicles in the ECS (docs/ecs.md): the ground vehicles (Castor, tank, DCA truck) and the
// aircraft on their Rapier rigs, owned by the server while nobody drives them and by their
// driver otherwise. The
// same systems run on both sides. Each side has one Rapier world (with its decor) for all its
// vehicles: it simulates the vehicles it owns and holds the others as kinematic bodies at their
// received pose, so that its own vehicles meet them. In the game, the server's room world
// simulates them while nobody drives them (src/vehicles/server/ecs-host.ts).
import { addComponent, createRelation, makeExclusive, removeComponent } from 'bitecs';
import {
  Refs,
  Schedule,
  attach,
  defineComponent,
  despawn,
  detach,
  entities,
  has,
  slotOf,
  slots,
  tag,
  spawn,
  type Entity,
  type GameWorld,
  type System,
} from '../engine/ecs/ecs.ts';
import { Authority, Motion, SERVER, Transform } from '../engine/ecs/components.ts';
import { CASTOR_PHYSICS, CastorRig, type CastorState } from './castor-physics.ts';
import { TANK_PHYSICS, TankRig } from './tank-physics.ts';
import { TRUCK_PHYSICS, TruckRig } from './truck-physics.ts';
import { PLANE_CRASH_IMPACT, PLANE_TYPES, PlaneRig } from './plane-physics.ts';
import { HELI_CRASH_IMPACT, HELI_TYPES, HeliRig } from './heli-physics.ts';
import { OFFICE_LAYOUT } from '../office/layout.ts';
import { outOfFlight } from '../office/sky-passage.ts';
import type { RigidBody } from '@dimforge/rapier3d-compat';
import { VEHICLES } from './fleet.ts';
import { MAP } from '../common/scale.ts';
import {
  PhysicsWorld,
  toPhysics,
  toWorld,
  type Rapier,
  type Solid,
} from '../engine/physics/physics-world.ts';

export const Drive = defineComponent('Drive', { forward: Float32Array, turn: Float32Array });
/**
 * Rest of a simulated vehicle: seconds it has been calm, put to sleep (`frozen`), simulated
 * during the last step (`moved`, cleared by whoever reports the poses).
 */
export const Rest = defineComponent('Rest', {
  calm: Float32Array,
  frozen: Uint8Array,
  moved: Uint8Array,
});
/** The rigs of the ground vehicles, by type: the only place a type chooses its physics. */
type GroundRig = CastorRig | TankRig | TruckRig;
const RIGS = {
  castor: (R: Rapier, world: PhysicsWorld): GroundRig => new CastorRig(R, CASTOR_PHYSICS, world),
  tank: (R: Rapier, world: PhysicsWorld): GroundRig => new TankRig(R, TANK_PHYSICS, world),
  flaktruck: (R: Rapier, world: PhysicsWorld): GroundRig => new TruckRig(R, TRUCK_PHYSICS, world),
} as const;
export type GroundType = keyof typeof RIGS;
export const GROUND_TYPES = Object.freeze(Object.keys(RIGS) as GroundType[]);
export const isGroundType = (type: unknown): type is GroundType =>
  typeof type === 'string' && Object.hasOwn(RIGS, type);
/** Aircraft: their rigs only apply forces, and the engine puts them to sleep itself. */
type AirRig = PlaneRig | HeliRig;
export const AIR_TYPES: ReadonlySet<string> = new Set([...PLANE_TYPES, ...HELI_TYPES]);
/** Every type the ECS simulates. */
export const isVehicleType = (type: unknown): type is string =>
  isGroundType(type) || AIR_TYPES.has(type as string);
const makeRig = (type: string, R: Rapier, world: PhysicsWorld): GroundRig | AirRig =>
  isGroundType(type)
    ? RIGS[type](R, world)
    : HELI_TYPES.has(type)
      ? new HeliRig(R, type, world, true)
      : new PlaneRig(R, type, world, true);
const isAir = (rig: GroundRig | AirRig): rig is AirRig =>
  rig instanceof PlaneRig || rig instanceof HeliRig;
const bodiesOf = (rig: GroundRig | AirRig): RigidBody[] => (isAir(rig) ? [rig.body] : rig.bodies);
/** The rig's state: pose and speeds, plus what a type adds (the truck's trailer angles). */
type RigState = CastorState & Record<string, unknown>;
/** The Rapier rig, its type and the state object it reads and writes (outside the arrays). */
/**
 * A pilot's controls of an aircraft this side flies (pitch, roll, yaw; collective and aim for a
 * rotorcraft): with them the rig flies it, without them it idles, engine off.
 */
export const Piloting = new Refs<Record<string, unknown>>();
export const Rig = new Refs<{ rig: GroundRig | AirRig; type: string; state: RigState }>();
/** The main body of a vehicle (tests, debug view). */
export const bodyOf = (e: Entity): RigidBody | undefined => {
  const entry = Rig.get(e);
  return entry && bodiesOf(entry.rig)[0];
};
/** Strongest contact impulse an aircraft took since its last report (crash rule). */
export const Crash = defineComponent('Crash', { impact: Float32Array });
/** A player sits in one vehicle at a time. */
export const SeatedIn = createRelation(makeExclusive);

export interface Side {
  /** The owner id this side simulates for: SERVER, or the local player's net id. */
  me: number;
}

// ------------------------------------------------------------------- the side's Rapier world
interface Physics {
  readonly R: Rapier;
  readonly world: PhysicsWorld;
  /** The decor's boxes (layout solids), handed to every rig step. */
  readonly solids: readonly Solid[];
}
const physicsOf = new WeakMap<GameWorld, Physics>();

/**
 * Gives the ECS world its single Rapier world, with the decor. Rigs only apply their forces;
 * the `physics` phase steps the world once for all of them (`PhysicsWorld.deferred`).
 */
export function usePhysics(
  w: GameWorld,
  R: Rapier,
  solids: readonly Solid[] = [],
  decor: Parameters<PhysicsWorld['useDecor']>[0] = null,
): PhysicsWorld {
  const world = new PhysicsWorld(R);
  world.deferred = true;
  world.useDecor(decor);
  world.sync(solids);
  physicsOf.set(w, { R, world, solids });
  return world;
}
export const physicsWorld = (w: GameWorld): PhysicsWorld | undefined => physicsOf.get(w)?.world;

export interface Pose {
  p: readonly number[];
  q?: readonly number[];
  v?: readonly number[];
  omega?: readonly number[];
  /** Vehicle type; the Castor when not given. */
  type?: string;
  /** The game's whole state of the vehicle (fields a rig reads beyond the pose). */
  state?: Readonly<Record<string, unknown>>;
  /** No body in the Rapier world (a model shown without a pose of its own). */
  bodiless?: boolean;
}

/** A vehicle entity at its pose; with a rig in the world's Rapier world, if it has one. */
export function spawnVehicle(w: GameWorld, pose: Pose): Entity {
  const e = spawn(w);
  placeVehicle(w, e, pose);
  if (!pose.bodiless) rigVehicle(w, e, pose.type ?? 'castor', pose.state ?? {});
  return e;
}

/** Puts a vehicle entity at a pose, at rest, the server's (its rig, if any, is not moved). */
export function placeVehicle(
  w: GameWorld,
  e: Entity,
  { p, q = [0, 0, 0, 1], v = [0, 0, 0], omega }: Pose,
): void {
  attach(w, e, Transform, { px: p[0], py: p[1], pz: p[2], qx: q[0], qy: q[1], qz: q[2], qw: q[3] });
  attach(w, e, Motion, {
    vx: v[0],
    vy: v[1],
    vz: v[2],
    wx: omega?.[0] ?? 0,
    wy: omega?.[1] ?? 0,
    wz: omega?.[2] ?? 0,
  });
  attach(w, e, Authority, { owner: SERVER });
  attach(w, e, Drive);
  attach(w, e, Rest);
  attach(w, e, Crash);
}

/**
 * Gives a vehicle entity its rig in the world's Rapier world, at the entity's pose (a client
 * whose physics loads after the vehicles appeared rigs them then). No physics: nothing to do.
 */
export function rigVehicle(
  w: GameWorld,
  e: Entity,
  type: string,
  state: Readonly<Record<string, unknown>> = {},
): void {
  const physics = physicsOf.get(w);
  if (!physics || Rig.get(e)) return;
  const rig = makeRig(type, physics.R, physics.world);
  const rigState: RigState = { hp: 100, ...state, ...poseOf(e) };
  // At its pose at once: every rig is built at the origin, and two bodies overlapping there
  // during the first step throw each other out (the kinematic one only moves at the step).
  rig.adopt((isAir(rig) ? { ...rigState, gas: 0 } : rigState) as never);
  Rig.set(e, { rig, type, state: rigState });
  tag(w, e, Rig);
}

/** The pose and speeds of the arrays, in the rig's state form (hit points stay the game's). */
function poseOf(e: Entity): Omit<CastorState, 'hp'> {
  return {
    p: [Transform.px.get(e), Transform.py.get(e), Transform.pz.get(e)],
    q: [Transform.qx.get(e), Transform.qy.get(e), Transform.qz.get(e), Transform.qw.get(e)],
    v: [Motion.vx.get(e), Motion.vy.get(e), Motion.vz.get(e)],
    omega: [Motion.wx.get(e), Motion.wy.get(e), Motion.wz.get(e)],
  };
}

/**
 * The single transfer of authority: the new owner starts from the vehicle's replicated pose
 * and speed. Handed back to the server, the engine is off and the brakes on; a vehicle left
 * moving carries its speed (the game's rule), the rest rule zeroes the solver's residue.
 */
export function setOwner(_w: GameWorld, e: Entity, owner: number): void {
  if (owner === SERVER) {
    Drive.forward.set(e, 0);
    Drive.turn.set(e, 0);
  }
  Rest.calm.set(e, 0);
  Rest.frozen.set(e, 0);
  Authority.owner.set(e, owner);
  const rig = Rig.get(e);
  if (rig) rig.state = { ...rig.state, ...poseOf(e) };
}

/** The recoil of a gun on a tank this side simulates: wakes it. */
export function kickVehicle(_w: GameWorld, e: Entity, aim: readonly number[]): void {
  const entry = Rig.get(e);
  if (!(entry?.rig instanceof TankRig)) return;
  entry.rig.kick(aim);
  Rest.frozen.set(e, 0);
  Rest.calm.set(e, 0);
}

/** Removes a vehicle and its bodies from the world. */
/** Takes the vehicle's bodies out of the Rapier world; the entity stays, bodiless. */
export function unrigVehicle(w: GameWorld, e: Entity): void {
  const entry = Rig.get(e);
  const world = physicsOf.get(w)?.world;
  if (entry && world) for (const body of bodiesOf(entry.rig)) world.world.removeRigidBody(body);
  Rig.set(e, undefined);
  Piloting.set(e, undefined);
  if (has(w, e, Rig)) detach(w, e, Rig);
}

export function despawnVehicle(w: GameWorld, e: Entity): void {
  unrigVehicle(w, e);
  despawn(w, e);
}

export function board(w: GameWorld, player: Entity, vehicle: Entity, owner: number): void {
  // bitECS knows entities by their slot (src/engine/ecs/ecs.ts).
  addComponent(w.ecs, slotOf(player), SeatedIn(slotOf(vehicle)));
  setOwner(w, vehicle, owner);
}

export function leave(w: GameWorld, player: Entity, vehicle: Entity): void {
  removeComponent(w.ecs, slotOf(player), SeatedIn(slotOf(vehicle)));
  setOwner(w, vehicle, SERVER);
}

/** Vehicles with a rig, as slots (no allocation: what the systems iterate). */
const rigged = (w: GameWorld): readonly number[] => slots(w, [Rig, Authority, Transform]);
/** Ids of the vehicles a side simulates. */
export const owned = (w: GameWorld, me: number): Entity[] =>
  entities(w, [Rig, Authority, Transform]).filter((e) => Authority.owner.get(e) === me);

// ------------------------------------------------------------------- systems
/**
 * Simulate: the vehicles this side does not own are kinematic bodies moved to their received
 * pose; its own are dynamic again and their rigs apply engine, brakes and steering.
 */
const IDLE = Object.freeze({ pitch: 0, roll: 0, yaw: 0 });
const isAsleep = (rig: GroundRig | AirRig): boolean =>
  isAir(rig) ? rig.asleep : rig.bodies.every((body) => body.isSleeping());
/** Every body of the vehicle sleeps (a helicopter's rotor has stopped too). */
export const asleepOf = (e: Entity): boolean => {
  const entry = Rig.get(e);
  return !!entry && isAsleep(entry.rig);
};

export const driveRigs: System<Side> = (w, deltaSeconds, side) => {
  const physics = physicsOf.get(w);
  if (!physics) return;
  const { R, solids } = physics;
  for (const e of rigged(w)) {
    const entry = Rig.get(e)!,
      body = bodiesOf(entry.rig)[0];
    if (Authority.owner.get(e) !== side.me) {
      if (!body.isKinematic()) body.setBodyType(R.RigidBodyType.KinematicPositionBased, true);
      body.setNextKinematicTranslation({
        x: toPhysics(Transform.px.get(e)),
        y: toPhysics(Transform.py.get(e)),
        z: toPhysics(Transform.pz.get(e)),
      });
      body.setNextKinematicRotation({
        x: Transform.qx.get(e),
        y: Transform.qy.get(e),
        z: Transform.qz.get(e),
        w: Transform.qw.get(e),
      });
      continue;
    }
    const rig = entry.rig,
      profile = VEHICLES[entry.type as keyof typeof VEHICLES];
    if (body.isKinematic()) {
      // Taken over: the rig starts again from the pose it was given (setOwner).
      body.setBodyType(R.RigidBodyType.Dynamic, true);
      if (isAir(rig)) rig.adopt({ ...entry.state, gas: 0 } as never);
      else rig.pose = null;
    }
    if (Rest.frozen.get(e)) {
      // Put to sleep: only something that wakes it (a collision) brings it back.
      if (isAsleep(rig)) continue;
      Rest.frozen.set(e, 0);
    }
    const controls = Piloting.get(e);
    if (isAir(rig) && controls) {
      // Flown by a pilot of this side: the rig steps with the controls (the client's world).
      Rest.moved.set(e, 1);
      rig.step(entry.state as never, controls as never, solids, deltaSeconds, profile);
      continue;
    }
    if (isAir(rig)) {
      // An aircraft applies its forces and asks for the step; asleep, nothing is applied. Nobody
      // aboard (the server's): engine off, brakes on.
      if (rig.asleep) continue;
      entry.state.gas = 0;
      rig.forces(
        entry.state as never,
        IDLE,
        deltaSeconds,
        profile,
        Authority.owner.get(e) === SERVER,
      );
      physics.world.step(deltaSeconds);
      Rest.moved.set(e, 1);
      continue;
    }
    Rest.moved.set(e, 1);
    rig.step(
      entry.state as never,
      { forward: Drive.forward.get(e), turn: Drive.turn.get(e) },
      solids,
      deltaSeconds,
      profile,
    );
  }
};

/**
 * Physics: the side's Rapier world advances once, for every vehicle, if a rig asked for a step.
 * When every vehicle it simulates sleeps, the world does not step at all (like the parked host).
 */
export const stepWorld: System<Side> = (w) => {
  const physics = physicsOf.get(w);
  if (physics) stepped.set(w, physics.world.flush());
};
const stepped = new WeakMap<GameWorld, boolean>();
/** The last `physics` phase stepped the world: false when everything it simulates sleeps. */
export const worldStepped = (w: GameWorld): boolean => stepped.get(w) ?? false;

/**
 * Sync: the single copy, from the bodies of the vehicles this side simulated (`Rest.moved`) to
 * the arrays. A ground vehicle at rest copies no motion (the solver's residue is no speed). The
 * server runs it once per call, after its steps (src/vehicles/server/ecs-host.ts); a client once per frame.
 */
export const syncPoses: System<Side> = (w, _dt, side) => {
  for (const e of rigged(w)) {
    if (Authority.owner.get(e) !== side.me || !Rest.moved.get(e)) continue;
    const entry = Rig.get(e)!,
      still = !isAir(entry.rig) && (Rest.calm.get(e) > 0 || Rest.frozen.get(e) === 1);
    const body = bodiesOf(entry.rig)[0],
      p = body.translation(),
      q = body.rotation(),
      v = body.linvel(),
      a = body.angvel();
    Transform.px.set(e, toWorld(p.x));
    Transform.py.set(e, toWorld(p.y));
    Transform.pz.set(e, toWorld(p.z));
    Transform.qx.set(e, q.x);
    Transform.qy.set(e, q.y);
    Transform.qz.set(e, q.z);
    Transform.qw.set(e, q.w);
    Motion.vx.set(e, still ? 0 : toWorld(v.x));
    Motion.vy.set(e, still ? 0 : toWorld(v.y));
    Motion.vz.set(e, still ? 0 : toWorld(v.z));
    Motion.wx.set(e, still ? 0 : a.x);
    Motion.wy.set(e, still ? 0 : a.y);
    Motion.wz.set(e, still ? 0 : a.z);
  }
};

/** Seconds a vehicle must be calm before it is put to sleep. */
export const CALM_SECONDS = 1;

/**
 * Rest: a calm vehicle reports no motion (`syncPoses`: the solver leaves a small upward residue
 * that clients would carry on, making it creep upwards in the display); calm for a second, its
 * bodies are stopped and put to sleep, and it costs nothing until something wakes it.
 */
export const restRigs: System<Side> = (w, deltaSeconds, side) => {
  for (const e of rigged(w)) {
    if (Authority.owner.get(e) !== side.me || Rest.frozen.get(e)) continue;
    const rig = Rig.get(e)!.rig;
    if (isAir(rig)) {
      // The engine puts an aircraft to sleep; it keeps the strongest impact for the crash rule.
      // Asleep, it is reported once more, then left out until woken.
      Crash.impact.set(e, Math.max(Crash.impact.get(e), rig.impact()));
      if (rig.asleep) {
        Rest.frozen.set(e, 1);
        Rest.moved.set(e, 1);
      }
      continue;
    }
    // Judged on the state the rig wrote, which already drops what a type knows is no speed
    // (a parked tank's horizontal residue), as the parked host did.
    const { v, omega = [0, 0, 0] } = Rig.get(e)!.state;
    const calm =
      Math.hypot(v[0], v[2]) < MAP.metres(0.15) &&
      Math.abs(v[1]) < MAP.metres(1.2) &&
      Math.hypot(omega[0], omega[1], omega[2]) < 0.05;
    if (!calm) {
      Rest.calm.set(e, 0);
      continue;
    }
    Rest.calm.set(e, Rest.calm.get(e) + deltaSeconds);
    if (Rest.calm.get(e) < CALM_SECONDS) continue;
    for (const body of rig.bodies) {
      body.setLinvel({ x: 0, y: 0, z: 0 }, false);
      body.setAngvel({ x: 0, y: 0, z: 0 }, false);
      body.sleep();
    }
    Rest.frozen.set(e, 1);
    Rest.calm.set(e, 0);
  }
};

/**
 * The state the game keeps for a simulated vehicle (src/app/server/game.js `v.state`): what its rig
 * adds (the truck's trailer angles, the helicopter's rotor), then the pose and speeds of the
 * arrays.
 */
export function vehicleState(e: Entity): Record<string, unknown> & {
  p: number[];
  q: number[];
  v: number[];
  omega: number[];
  landed: boolean;
  gas: number;
  hp: number;
} {
  const entry = Rig.get(e);
  const air = entry && isAir(entry.rig) ? entry.rig : null;
  return {
    ...entry?.state,
    ...(air instanceof HeliRig ? { rotorPower: air.rotorPower } : {}),
    p: [Transform.px.get(e), Transform.py.get(e), Transform.pz.get(e)],
    q: [Transform.qx.get(e), Transform.qy.get(e), Transform.qz.get(e), Transform.qw.get(e)],
    v: [Motion.vx.get(e), Motion.vy.get(e), Motion.vz.get(e)],
    omega: [Motion.wx.get(e), Motion.wy.get(e), Motion.wz.get(e)],
    landed: air ? air.compression[0] > 0 || air.compression[1] > 0 : !!entry?.state.landed,
    gas: 0,
    hp: entry?.state.hp ?? 100,
  };
}

/**
 * The vehicle is destroyed: a ground vehicle by its rig (a deadly fall); an aircraft by an
 * impact above its threshold since its last report, or a helicopter by leaving the room.
 * Reading it starts the next report's impact from zero.
 */
export function wrecked(e: Entity): boolean {
  const entry = Rig.get(e);
  if (!entry) return false;
  if (!isAir(entry.rig)) return (entry.state.hp ?? 100) <= 0;
  const impact = Crash.impact.get(e);
  Crash.impact.set(e, 0);
  const heli = entry.rig instanceof HeliRig;
  return (
    impact > (heli ? HELI_CRASH_IMPACT : PLANE_CRASH_IMPACT) ||
    (heli &&
      outOfFlight(
        { x: Transform.px.get(e), y: Transform.py.get(e), z: Transform.pz.get(e) },
        OFFICE_LAYOUT.bounds,
      ))
  );
}

/** The fixed steps without the copy to the arrays (the server copies once per call). */
export const vehicleSteps = (): Schedule<Side> =>
  new Schedule<Side>().add('simulate', driveRigs).add('physics', stepWorld).add('sync', restRigs);

/** Steps and copy (a client, once per frame; the tests). */
export const vehicleSchedule = (): Schedule<Side> => vehicleSteps().add('sync', syncPoses);
