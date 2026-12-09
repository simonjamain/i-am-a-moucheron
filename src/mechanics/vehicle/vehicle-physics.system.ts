// Vehicles in the ECS (docs/ecs.md): each on its physics rig, owned by the server while nobody
// drives them and by their driver otherwise. What rolls (`Wheels`) is driven by the wheels'
// systems (src/mechanics/wheels/wheel-drive.system.ts); what has an `Airframe` flies, here. The same systems
// run on both sides. Each side has one physics world (with its decor) for all its
// vehicles: it simulates the vehicles it owns and holds the others as kinematic bodies at their
// received pose, so that its own vehicles meet them. In the game, the server's room world
// simulates them while nobody drives them (src/mechanics/vehicle/server/parked-vehicles.system.ts).
import type { Havok } from '../../engine/physics/havok.ts';
import {
  Refs,
  defineTag,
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
} from '../../engine/ecs/ecs.ts';
import { Authority, Motion, SERVER, Transform } from '../../engine/ecs/components.ts';
import { PLANE_CRASH_IMPACT } from '../flight/plane.physics.ts';
import { HELI_CRASH_IMPACT, HeliRig, type HeliControls } from '../rotor/helicopter.physics.ts';
import { PlaneRig, type PlaneControls } from '../flight/plane.physics.ts';
import { Wheels, type WheeledRig, type WheeledState } from '../wheels/wheels.components.ts';
import { Wings } from '../flight/flight.components.ts';
import { Rotor } from '../rotor/rotorcraft.components.ts';
import type { VehicleProfile } from './vehicle-profile.components.ts';
import { OFFICE_LAYOUT } from '../../world/office/office-layout.rules.ts';
import { outOfFlight } from '../base/sky-passage.rules.ts';
import type { RigidBody } from '../../engine/physics/rigid-world.ts';
import { VEHICLES } from '../../catalog/vehicles.ts';
import {
  PhysicsWorld,
  toPhysics,
  toWorld,
  type Solid,
} from '../../engine/physics/physics-world.ts';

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
/**
 * A pilot's controls of an aircraft this side flies (pitch, roll, yaw; collective and aim for a
 * rotorcraft): with them the rig flies it, without them it idles, engine off.
 */
export const Piloting = new Refs<AirControls>();
/** A pilot's controls of an aircraft: a plane's or a rotorcraft's. */
export type AirControls = PlaneControls | HeliControls;
/**
 * What flies, on wings (`Wings`) or a rotor (`Rotor`): flown by `flyAircraft`, which only applies
 * the forces of the aircraft nobody aboard flies, the engine putting them to sleep itself.
 */
export const Airframe = defineTag('Airframe');
/** An aircraft's rig: it only applies forces, and the engine puts it to sleep itself. */
type AirRig = PlaneRig | HeliRig;
/** The physics rig of a vehicle: a chassis on wheels or tracks, or an airframe. */
export type VehicleRig = WheeledRig | AirRig;
/** The rig's state: pose and speeds, plus what a type adds (the truck's trailer angles). */
export type RigState = WheeledState & Record<string, unknown>;
/** A vehicle's pose and speeds, in the rigs' state form. */
export type VehiclePose = Omit<WheeledState, 'hp'>;
/**
 * The physics rig, its type, its recipe and the state object it reads and writes (outside the
 * arrays).
 */
export const Rig = new Refs<{
  rig: VehicleRig;
  type: string;
  profile: VehicleProfile;
  state: RigState;
}>();
/** The main body of a vehicle (tests, debug view). */
export const bodyOf = (vehicle: Entity): RigidBody | undefined => Rig.get(vehicle)?.rig.bodies[0];
/** Strongest contact impulse an aircraft took since its last report (crash rule). */
export const Crash = defineComponent('Crash', { impact: Float32Array });

export interface Side {
  /** The owner id this side simulates for: SERVER, or the local player's net id. */
  me: number;
}

// ------------------------------------------------------------------- the side's physics world
interface Physics {
  readonly havok: Havok;
  readonly world: PhysicsWorld;
  /** The decor's boxes (layout solids), handed to every rig step. */
  readonly solids: readonly Solid[];
}
const physicsOf = new WeakMap<GameWorld, Physics>();

/**
 * Gives the ECS world its single physics world, with the decor. Rigs only apply their forces;
 * the `physics` phase steps the world once for all of them (`PhysicsWorld.deferred`).
 */
export function usePhysics(
  world: GameWorld,
  havok: Havok,
  solids: readonly Solid[] = [],
  decor: Parameters<PhysicsWorld['useDecor']>[0] = null,
): PhysicsWorld {
  const physics = new PhysicsWorld(havok);
  physics.deferred = true;
  physics.useDecor(decor);
  physics.sync(solids);
  physicsOf.set(world, { havok: havok, world: physics, solids });
  return physics;
}
export const physicsWorld = (world: GameWorld): PhysicsWorld | undefined =>
  physicsOf.get(world)?.world;
/** The side's physics world with the decor its rigs step against. */
export const vehiclePhysics = (world: GameWorld): Physics | undefined => physicsOf.get(world);

export interface Pose {
  p: readonly number[];
  q?: readonly number[];
  v?: readonly number[];
  omega?: readonly number[];
  /** Vehicle type; the Castor when not given. */
  type?: string;
  /** The game's whole state of the vehicle (fields a rig reads beyond the pose). */
  state?: Readonly<Record<string, unknown>>;
  /** No body in the physics world (a model shown without a pose of its own). */
  bodiless?: boolean;
}

/** A vehicle entity at its pose; with a rig in the world's physics world, if it has one. */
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
 * Gives a vehicle entity its rig in the world's physics world, at the entity's pose (a client
 * whose physics loads after the vehicles appeared rigs them then), as its recipe has it: the
 * chassis of its `wheels`, with the `Wheels` component, or its airframe. No physics: nothing
 * to do.
 */
export function rigVehicle(
  world: GameWorld,
  vehicle: Entity,
  type: string,
  state: Readonly<Record<string, unknown>> = {},
): void {
  const physics = physicsOf.get(world);
  if (!physics || Rig.get(vehicle)) return;
  const profile: VehicleProfile = VEHICLES[type as keyof typeof VEHICLES];
  const rigState: RigState = { hp: 100, ...state, ...poseOf(vehicle) };
  // At its pose at once: every rig is built at the origin, and two bodies overlapping there
  // during the first step throw each other out (the kinematic one only moves at the step).
  let rig: VehicleRig;
  if (profile.wheels) {
    const chassis = profile.wheels.rig(physics.havok, physics.world);
    chassis.adopt(rigState);
    Wheels.set(vehicle, profile.wheels);
    tag(world, vehicle, Wheels);
    rig = chassis;
  } else {
    let airframe: AirRig;
    if (profile.rotor) {
      airframe = new HeliRig(physics.havok, type, physics.world, true);
      Rotor.set(vehicle, profile.rotor);
      tag(world, vehicle, Rotor);
    } else {
      airframe = new PlaneRig(physics.havok, type, physics.world, true);
      Wings.set(vehicle, profile.flight!);
      tag(world, vehicle, Wings);
    }
    airframe.adopt({ ...rigState, gas: 0 } as never);
    tag(world, vehicle, Airframe);
    rig = airframe;
  }
  Rig.set(vehicle, { rig, type, profile, state: rigState });
  tag(world, vehicle, Rig);
}

/** The pose and speeds of the columns, in the rig's state form (hit points stay the game's). */
export function poseOf(vehicle: Entity): VehiclePose {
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
  if (!entry || !('kick' in entry.rig) || !entry.rig.kick) return;
  entry.rig.kick(aim);
  Rest.frozen.set(vehicle, 0);
  Rest.calm.set(vehicle, 0);
}

/** Removes a vehicle and its bodies from the world. */
/** Takes the vehicle's bodies out of the physics world; the entity stays, bodiless. */
export function unrigVehicle(world: GameWorld, vehicle: Entity): void {
  const entry = Rig.get(vehicle);
  const physics = physicsOf.get(world)?.world;
  if (entry && physics) for (const body of entry.rig.bodies) physics.world.removeBody(body);
  Rig.set(vehicle, undefined);
  Wheels.set(vehicle, undefined);
  Wings.set(vehicle, undefined);
  Rotor.set(vehicle, undefined);
  Piloting.set(vehicle, undefined);
  for (const component of [Rig, Wheels, Wings, Rotor, Airframe])
    if (has(world, vehicle, component)) detach(world, vehicle, component);
}

export function despawnVehicle(world: GameWorld, vehicle: Entity): void {
  unrigVehicle(world, vehicle);
  despawn(world, vehicle);
}

/** Vehicles with a rig, as slots (no allocation: what the systems iterate). */
const rigged = (world: GameWorld): readonly number[] => slots(world, [Rig, Authority, Transform]);
/** Aircraft with a rig, on wings or a rotor. */
const airborne = (world: GameWorld): readonly number[] =>
  slots(world, [Airframe, Rig, Authority, Transform]);
/** Ids of the vehicles a side simulates. */
export const owned = (world: GameWorld, me: number): Entity[] =>
  entities(world, [Rig, Authority, Transform]).filter(
    (vehicle) => Authority.owner.get(vehicle) === me,
  );

// ------------------------------------------------------------------- systems
/** Every body of the vehicle sleeps (a helicopter's rotor has stopped too). */
export const asleepOf = (vehicle: Entity): boolean => !!Rig.get(vehicle)?.rig.asleep;

/**
 * Simulate: the vehicles this side does not own are kinematic bodies moved to their received
 * pose (the owner's systems make their own dynamic again when they take one over).
 */
export const followReceivedPoses: System<Side> = (world, _deltaSeconds, side) => {
  const physics = physicsOf.get(world);
  if (!physics) return;
  for (const vehicle of rigged(world)) {
    if (Authority.owner.get(vehicle) === side.me) continue;
    const body = Rig.get(vehicle)!.rig.bodies[0];
    if (!body.isKinematic()) body.setMotion('kinematic');
    body.moveTo(
      {
        x: toPhysics(Transform.px.get(vehicle)),
        y: toPhysics(Transform.py.get(vehicle)),
        z: toPhysics(Transform.pz.get(vehicle)),
      },
      {
        x: Transform.qx.get(vehicle),
        y: Transform.qy.get(vehicle),
        z: Transform.qz.get(vehicle),
        w: Transform.qw.get(vehicle),
      },
    );
  }
};

const IDLE = Object.freeze({ pitch: 0, roll: 0, yaw: 0 });
/**
 * Simulate: the aircraft this side owns. Flown by a pilot of this side, the rig steps with the
 * controls; otherwise it applies its forces, engine off, and asks for the step.
 */
export const flyAircraft: System<Side> = (world, deltaSeconds, side) => {
  const physics = physicsOf.get(world);
  if (!physics) return;
  for (const vehicle of airborne(world)) {
    if (Authority.owner.get(vehicle) !== side.me) continue;
    const entry = Rig.get(vehicle)!,
      rig = entry.rig as AirRig;
    if (rig.body.isKinematic()) {
      // Taken over: the rig starts again from the pose it was given (setOwner).
      rig.body.setMotion('dynamic');
      rig.adopt({ ...entry.state, gas: 0 } as never);
    }
    if (Rest.frozen.get(vehicle)) {
      // Put to sleep: only something that wakes it (a collision) brings it back.
      if (rig.asleep) continue;
      Rest.frozen.set(vehicle, 0);
    }
    const controls = Piloting.get(vehicle);
    if (controls) {
      // Flown by a pilot of this side (the client's world).
      Rest.moved.set(vehicle, 1);
      rig.step(
        entry.state as never,
        controls as never,
        physics.solids,
        deltaSeconds,
        entry.profile,
      );
      continue;
    }
    // Nobody aboard (the server's): engine off, brakes on; asleep, nothing is applied.
    if (rig.asleep) continue;
    entry.state.gas = 0;
    rig.forces(
      entry.state as never,
      IDLE,
      deltaSeconds,
      entry.profile,
      Authority.owner.get(vehicle) === SERVER,
    );
    physics.world.step(deltaSeconds);
    Rest.moved.set(vehicle, 1);
  }
};

/**
 * Physics: the side's physics world advances once, for every vehicle, if a rig asked for a step.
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
      still =
        has(world, vehicle, Wheels) &&
        (Rest.calm.get(vehicle) > 0 || Rest.frozen.get(vehicle) === 1);
    const body = entry.rig.bodies[0],
      position = body.position(),
      rotation = body.rotation(),
      velocity = body.linearVelocity(),
      spin = body.angularVelocity();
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

/**
 * Rest of an aircraft: the engine puts it to sleep; it keeps the strongest impact for the crash
 * rule. Asleep, it is reported once more, then left out until woken.
 */
export const restAircraft: System<Side> = (world, _deltaSeconds, side) => {
  for (const vehicle of airborne(world)) {
    if (Authority.owner.get(vehicle) !== side.me || Rest.frozen.get(vehicle)) continue;
    const rig = Rig.get(vehicle)!.rig as AirRig;
    Crash.impact.set(vehicle, Math.max(Crash.impact.get(vehicle), rig.impact()));
    if (rig.asleep) {
      Rest.frozen.set(vehicle, 1);
      Rest.moved.set(vehicle, 1);
    }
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
  const air = entry && !Wheels.get(vehicle) ? (entry.rig as AirRig) : null,
    rotor = air && Rotor.get(vehicle) ? (air as HeliRig) : null;
  const { p: position, q: orientation, v: velocity, omega, hp, ...reported } = entry?.state ?? {};
  return {
    ...reported,
    ...(rotor ? { rotorPower: rotor.rotorPower } : {}),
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
  if (Wheels.get(vehicle)) return (entry.state.hp ?? 100) <= 0;
  const impact = Crash.impact.get(vehicle);
  Crash.impact.set(vehicle, 0);
  const heli = !!Rotor.get(vehicle);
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
