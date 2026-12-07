// Vehicles in the ECS (docs/ecs.md): the ground vehicles (Castor, tank, DCA truck) and the
// aircraft on their Rapier rigs, owned by the server while nobody drives them and by their
// driver otherwise. The
// same systems run on both sides. Each side has one Rapier world (with its decor) for all its
// vehicles: it simulates the vehicles it owns and holds the others as kinematic bodies at their
// received pose, so that its own vehicles meet them. In the game, the server's room world
// simulates them while nobody drives them (src/mechanics/vehicle/server/parked-vehicles.system.ts).
import {
  Refs,
  Schedule,
  attach,
  defineComponent,
  despawn,
  detach,
  entities,
  has,
  slots,
  tag,
  spawn,
  type Entity,
  type GameWorld,
  type System,
} from '../engine/ecs/ecs.ts';
import { Authority, Motion, SERVER, Transform } from '../engine/ecs/components.ts';
import {
  CASTOR_PHYSICS,
  CastorRig,
  type CastorState,
} from '../elements/vehicles/castor/castor.physics.ts';
import { TANK_PHYSICS, TankRig } from '../elements/vehicles/tank/tank.physics.ts';
import { TRUCK_PHYSICS, TruckRig } from '../elements/vehicles/flak-truck/flak-truck.physics.ts';
import { PLANE_CRASH_IMPACT, PLANE_TYPES, PlaneRig } from '../mechanics/flight/plane.physics.ts';
import { HELI_CRASH_IMPACT, HELI_TYPES, HeliRig } from '../mechanics/rotor/helicopter.physics.ts';
import { OFFICE_LAYOUT } from '../world/office/office-layout.rules.ts';
import { outOfFlight } from '../mechanics/base/sky-passage.rules.ts';
import type { RigidBody } from '@dimforge/rapier3d-compat';
import { VEHICLES } from '../catalog/vehicles.ts';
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
/** The physics rig of a vehicle the ECS simulates: ground or air. */
export type VehicleRig = GroundRig | AirRig;
const RIGS = {
  castor: (RAPIER: Rapier, world: PhysicsWorld): GroundRig =>
    new CastorRig(RAPIER, CASTOR_PHYSICS, world),
  tank: (RAPIER: Rapier, world: PhysicsWorld): GroundRig =>
    new TankRig(RAPIER, TANK_PHYSICS, world),
  flaktruck: (RAPIER: Rapier, world: PhysicsWorld): GroundRig =>
    new TruckRig(RAPIER, TRUCK_PHYSICS, world),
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
const makeRig = (type: string, RAPIER: Rapier, world: PhysicsWorld): GroundRig | AirRig =>
  isGroundType(type)
    ? RIGS[type](RAPIER, world)
    : HELI_TYPES.has(type)
      ? new HeliRig(RAPIER, type, world, true)
      : new PlaneRig(RAPIER, type, world, true);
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
export const bodyOf = (vehicle: Entity): RigidBody | undefined => {
  const entry = Rig.get(vehicle);
  return entry && bodiesOf(entry.rig)[0];
};
/** Strongest contact impulse an aircraft took since its last report (crash rule). */
export const Crash = defineComponent('Crash', { impact: Float32Array });

export interface Side {
  /** The owner id this side simulates for: SERVER, or the local player's net id. */
  me: number;
}

// ------------------------------------------------------------------- the side's Rapier world
interface Physics {
  readonly RAPIER: Rapier;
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
  world: GameWorld,
  RAPIER: Rapier,
  solids: readonly Solid[] = [],
  decor: Parameters<PhysicsWorld['useDecor']>[0] = null,
): PhysicsWorld {
  const physics = new PhysicsWorld(RAPIER);
  physics.deferred = true;
  physics.useDecor(decor);
  physics.sync(solids);
  physicsOf.set(world, { RAPIER: RAPIER, world: physics, solids });
  return physics;
}
export const physicsWorld = (world: GameWorld): PhysicsWorld | undefined =>
  physicsOf.get(world)?.world;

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
export function spawnVehicle(world: GameWorld, pose: Pose): Entity {
  const vehicle = spawn(world);
  placeVehicle(world, vehicle, pose);
  if (!pose.bodiless) rigVehicle(world, vehicle, pose.type ?? 'castor', pose.state ?? {});
  return vehicle;
}

/** Puts a vehicle entity at a pose, at rest, the server's (its rig, if any, is not moved). */
export function placeVehicle(
  world: GameWorld,
  vehicle: Entity,
  { p: position, q: orientation = [0, 0, 0, 1], v: velocity = [0, 0, 0], omega }: Pose,
): void {
  attach(world, vehicle, Transform, {
    px: position[0],
    py: position[1],
    pz: position[2],
    qx: orientation[0],
    qy: orientation[1],
    qz: orientation[2],
    qw: orientation[3],
  });
  attach(world, vehicle, Motion, {
    vx: velocity[0],
    vy: velocity[1],
    vz: velocity[2],
    wx: omega?.[0] ?? 0,
    wy: omega?.[1] ?? 0,
    wz: omega?.[2] ?? 0,
  });
  attach(world, vehicle, Authority, { owner: SERVER });
  attach(world, vehicle, Drive);
  attach(world, vehicle, Rest);
  attach(world, vehicle, Crash);
}

/**
 * Gives a vehicle entity its rig in the world's Rapier world, at the entity's pose (a client
 * whose physics loads after the vehicles appeared rigs them then). No physics: nothing to do.
 */
export function rigVehicle(
  world: GameWorld,
  vehicle: Entity,
  type: string,
  state: Readonly<Record<string, unknown>> = {},
): void {
  const physics = physicsOf.get(world);
  if (!physics || Rig.get(vehicle)) return;
  const rig = makeRig(type, physics.RAPIER, physics.world);
  const rigState: RigState = { hp: 100, ...state, ...poseOf(vehicle) };
  // At its pose at once: every rig is built at the origin, and two bodies overlapping there
  // during the first step throw each other out (the kinematic one only moves at the step).
  rig.adopt((isAir(rig) ? { ...rigState, gas: 0 } : rigState) as never);
  Rig.set(vehicle, { rig, type, state: rigState });
  tag(world, vehicle, Rig);
}

/** The pose and speeds of the columns, in the rig's state form (hit points stay the game's). */
export function poseOf(vehicle: Entity): Omit<CastorState, 'hp'> {
  return {
    p: [Transform.px.get(vehicle), Transform.py.get(vehicle), Transform.pz.get(vehicle)],
    q: [
      Transform.qx.get(vehicle),
      Transform.qy.get(vehicle),
      Transform.qz.get(vehicle),
      Transform.qw.get(vehicle),
    ],
    v: [Motion.vx.get(vehicle), Motion.vy.get(vehicle), Motion.vz.get(vehicle)],
    omega: [Motion.wx.get(vehicle), Motion.wy.get(vehicle), Motion.wz.get(vehicle)],
  };
}

/**
 * The single transfer of authority: the new owner starts from the vehicle's replicated pose
 * and speed. Handed back to the server, the engine is off and the brakes on; a vehicle left
 * moving carries its speed (the game's rule), the rest rule zeroes the solver's residue.
 */
export function setOwner(_world: GameWorld, vehicle: Entity, owner: number): void {
  if (owner === SERVER) {
    Drive.forward.set(vehicle, 0);
    Drive.turn.set(vehicle, 0);
  }
  Rest.calm.set(vehicle, 0);
  Rest.frozen.set(vehicle, 0);
  Authority.owner.set(vehicle, owner);
  const rig = Rig.get(vehicle);
  if (rig) rig.state = { ...rig.state, ...poseOf(vehicle) };
}

/** The recoil of a gun on a tank this side simulates: wakes it. */
export function kickVehicle(_world: GameWorld, vehicle: Entity, aim: readonly number[]): void {
  const entry = Rig.get(vehicle);
  if (!(entry?.rig instanceof TankRig)) return;
  entry.rig.kick(aim);
  Rest.frozen.set(vehicle, 0);
  Rest.calm.set(vehicle, 0);
}

/** Removes a vehicle and its bodies from the world. */
/** Takes the vehicle's bodies out of the Rapier world; the entity stays, bodiless. */
export function unrigVehicle(world: GameWorld, vehicle: Entity): void {
  const entry = Rig.get(vehicle);
  const physics = physicsOf.get(world)?.world;
  if (entry && physics) for (const body of bodiesOf(entry.rig)) physics.world.removeRigidBody(body);
  Rig.set(vehicle, undefined);
  Piloting.set(vehicle, undefined);
  if (has(world, vehicle, Rig)) detach(world, vehicle, Rig);
}

export function despawnVehicle(world: GameWorld, vehicle: Entity): void {
  unrigVehicle(world, vehicle);
  despawn(world, vehicle);
}

/** Vehicles with a rig, as slots (no allocation: what the systems iterate). */
const rigged = (world: GameWorld): readonly number[] => slots(world, [Rig, Authority, Transform]);
/** Ids of the vehicles a side simulates. */
export const owned = (world: GameWorld, me: number): Entity[] =>
  entities(world, [Rig, Authority, Transform]).filter(
    (vehicle) => Authority.owner.get(vehicle) === me,
  );

// ------------------------------------------------------------------- systems
/**
 * Simulate: the vehicles this side does not own are kinematic bodies moved to their received
 * pose; its own are dynamic again and their rigs apply engine, brakes and steering.
 */
const IDLE = Object.freeze({ pitch: 0, roll: 0, yaw: 0 });
const isAsleep = (rig: GroundRig | AirRig): boolean =>
  isAir(rig) ? rig.asleep : rig.bodies.every((body) => body.isSleeping());
/** Every body of the vehicle sleeps (a helicopter's rotor has stopped too). */
export const asleepOf = (vehicle: Entity): boolean => {
  const entry = Rig.get(vehicle);
  return !!entry && isAsleep(entry.rig);
};

export const driveRigs: System<Side> = (world, deltaSeconds, side) => {
  const physics = physicsOf.get(world);
  if (!physics) return;
  const { RAPIER: RAPIER, solids } = physics;
  for (const vehicle of rigged(world)) {
    const entry = Rig.get(vehicle)!,
      body = bodiesOf(entry.rig)[0];
    if (Authority.owner.get(vehicle) !== side.me) {
      if (!body.isKinematic()) body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
      body.setNextKinematicTranslation({
        x: toPhysics(Transform.px.get(vehicle)),
        y: toPhysics(Transform.py.get(vehicle)),
        z: toPhysics(Transform.pz.get(vehicle)),
      });
      body.setNextKinematicRotation({
        x: Transform.qx.get(vehicle),
        y: Transform.qy.get(vehicle),
        z: Transform.qz.get(vehicle),
        w: Transform.qw.get(vehicle),
      });
      continue;
    }
    const rig = entry.rig,
      profile = VEHICLES[entry.type as keyof typeof VEHICLES];
    if (body.isKinematic()) {
      // Taken over: the rig starts again from the pose it was given (setOwner).
      body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      if (isAir(rig)) rig.adopt({ ...entry.state, gas: 0 } as never);
      else rig.pose = null;
    }
    if (Rest.frozen.get(vehicle)) {
      // Put to sleep: only something that wakes it (a collision) brings it back.
      if (isAsleep(rig)) continue;
      Rest.frozen.set(vehicle, 0);
    }
    const controls = Piloting.get(vehicle);
    if (isAir(rig) && controls) {
      // Flown by a pilot of this side: the rig steps with the controls (the client's world).
      Rest.moved.set(vehicle, 1);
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
        Authority.owner.get(vehicle) === SERVER,
      );
      physics.world.step(deltaSeconds);
      Rest.moved.set(vehicle, 1);
      continue;
    }
    Rest.moved.set(vehicle, 1);
    rig.step(
      entry.state as never,
      { forward: Drive.forward.get(vehicle), turn: Drive.turn.get(vehicle) },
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
export const stepWorld: System<Side> = (world) => {
  const physics = physicsOf.get(world);
  if (physics) stepped.set(world, physics.world.flush());
};
const stepped = new WeakMap<GameWorld, boolean>();
/** The last `physics` phase stepped the world: false when everything it simulates sleeps. */
export const worldStepped = (world: GameWorld): boolean => stepped.get(world) ?? false;

/**
 * Sync: the single copy, from the bodies of the vehicles this side simulated (`Rest.moved`) to
 * the arrays. A ground vehicle at rest copies no motion (the solver's residue is no speed). The
 * server runs it once per call, after its steps (src/mechanics/vehicle/server/parked-vehicles.system.ts); a client once per frame.
 */
export const syncPoses: System<Side> = (world, _deltaSeconds, side) => {
  for (const vehicle of rigged(world)) {
    if (Authority.owner.get(vehicle) !== side.me || !Rest.moved.get(vehicle)) continue;
    const entry = Rig.get(vehicle)!,
      still = !isAir(entry.rig) && (Rest.calm.get(vehicle) > 0 || Rest.frozen.get(vehicle) === 1);
    const body = bodiesOf(entry.rig)[0],
      position = body.translation(),
      rotation = body.rotation(),
      velocity = body.linvel(),
      spin = body.angvel();
    Transform.px.set(vehicle, toWorld(position.x));
    Transform.py.set(vehicle, toWorld(position.y));
    Transform.pz.set(vehicle, toWorld(position.z));
    Transform.qx.set(vehicle, rotation.x);
    Transform.qy.set(vehicle, rotation.y);
    Transform.qz.set(vehicle, rotation.z);
    Transform.qw.set(vehicle, rotation.w);
    Motion.vx.set(vehicle, still ? 0 : toWorld(velocity.x));
    Motion.vy.set(vehicle, still ? 0 : toWorld(velocity.y));
    Motion.vz.set(vehicle, still ? 0 : toWorld(velocity.z));
    Motion.wx.set(vehicle, still ? 0 : spin.x);
    Motion.wy.set(vehicle, still ? 0 : spin.y);
    Motion.wz.set(vehicle, still ? 0 : spin.z);
  }
};

/** Seconds a vehicle must be calm before it is put to sleep. */
export const CALM_SECONDS = 1;

/**
 * Rest: a calm vehicle reports no motion (`syncPoses`: the solver leaves a small upward residue
 * that clients would carry on, making it creep upwards in the display); calm for a second, its
 * bodies are stopped and put to sleep, and it costs nothing until something wakes it.
 */
export const restRigs: System<Side> = (world, deltaSeconds, side) => {
  for (const vehicle of rigged(world)) {
    if (Authority.owner.get(vehicle) !== side.me || Rest.frozen.get(vehicle)) continue;
    const rig = Rig.get(vehicle)!.rig;
    if (isAir(rig)) {
      // The engine puts an aircraft to sleep; it keeps the strongest impact for the crash rule.
      // Asleep, it is reported once more, then left out until woken.
      Crash.impact.set(vehicle, Math.max(Crash.impact.get(vehicle), rig.impact()));
      if (rig.asleep) {
        Rest.frozen.set(vehicle, 1);
        Rest.moved.set(vehicle, 1);
      }
      continue;
    }
    // Judged on the state the rig wrote, which already drops what a type knows is no speed
    // (a parked tank's horizontal residue), as the parked host did.
    const { v: velocity, omega = [0, 0, 0] } = Rig.get(vehicle)!.state;
    const calm =
      Math.hypot(velocity[0], velocity[2]) < MAP.metres(0.15) &&
      Math.abs(velocity[1]) < MAP.metres(1.2) &&
      Math.hypot(omega[0], omega[1], omega[2]) < 0.05;
    if (!calm) {
      Rest.calm.set(vehicle, 0);
      continue;
    }
    Rest.calm.set(vehicle, Rest.calm.get(vehicle) + deltaSeconds);
    if (Rest.calm.get(vehicle) < CALM_SECONDS) continue;
    for (const body of rig.bodies) {
      body.setLinvel({ x: 0, y: 0, z: 0 }, false);
      body.setAngvel({ x: 0, y: 0, z: 0 }, false);
      body.sleep();
    }
    Rest.frozen.set(vehicle, 1);
    Rest.calm.set(vehicle, 0);
  }
};

/**
 * What a simulated vehicle's rig reports besides its pose, speeds and hit points (those are the
 * entity's columns): the truck's trailer angles, the helicopter's rotor, whether it is landed;
 * the engine off.
 */
export function rigReport(
  vehicle: Entity,
): Record<string, unknown> & { landed: boolean; gas: number } {
  const entry = Rig.get(vehicle);
  const air = entry && isAir(entry.rig) ? entry.rig : null;
  const { p: position, q: orientation, v: velocity, omega, hp, ...reported } = entry?.state ?? {};
  return {
    ...reported,
    ...(air instanceof HeliRig ? { rotorPower: air.rotorPower } : {}),
    landed: air ? air.compression[0] > 0 || air.compression[1] > 0 : !!entry?.state.landed,
    gas: 0,
  };
}

/**
 * The vehicle is destroyed: a ground vehicle by its rig (a deadly fall); an aircraft by an
 * impact above its threshold since its last report, or a helicopter by leaving the room.
 * Reading it starts the next report's impact from zero.
 */
export function wrecked(vehicle: Entity): boolean {
  const entry = Rig.get(vehicle);
  if (!entry) return false;
  if (!isAir(entry.rig)) return (entry.state.hp ?? 100) <= 0;
  const impact = Crash.impact.get(vehicle);
  Crash.impact.set(vehicle, 0);
  const heli = entry.rig instanceof HeliRig;
  return (
    impact > (heli ? HELI_CRASH_IMPACT : PLANE_CRASH_IMPACT) ||
    (heli &&
      outOfFlight(
        {
          x: Transform.px.get(vehicle),
          y: Transform.py.get(vehicle),
          z: Transform.pz.get(vehicle),
        },
        OFFICE_LAYOUT.bounds,
      ))
  );
}

/** The fixed steps without the copy to the arrays (the server copies once per call). */
export const vehicleSteps = (): Schedule<Side> =>
  new Schedule<Side>().add('simulate', driveRigs).add('physics', stepWorld).add('sync', restRigs);

/** Steps and copy (a client, once per frame; the tests). */
export const vehicleSchedule = (): Schedule<Side> => vehicleSteps().add('sync', syncPoses);
