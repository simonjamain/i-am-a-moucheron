// Prototype of a driven vehicle in the ECS (docs/ecs.md): the Castor on its Rapier rig, owned by
// the server while nobody drives it and by its driver otherwise. The same systems run on both
// sides. Each side has one Rapier world (with its decor) for all its vehicles: it simulates the
// vehicles it owns and holds the others as kinematic bodies at their received pose, so that its
// own vehicles meet them. Not wired into the game yet.
import { addComponent, createRelation, makeExclusive, removeComponent } from '../vendor/bitecs.js';
import {
  Refs,
  Schedule,
  attach,
  defineComponent,
  despawn,
  entities,
  spawn,
  type Entity,
  type GameWorld,
  type System,
} from './ecs.ts';
import { type Replicated } from './ecs-replication.ts';
import { CASTOR_PHYSICS, CastorRig, type CastorState } from './castor-physics.ts';
import { VEHICLES } from './fleet.ts';
import { MAP } from './scale.ts';
import { PhysicsWorld, toPhysics, toWorld, type Rapier, type Solid } from './physics-world.ts';

/** Owner id of the server; a player's owner id is the net id of its entity (never 0). */
export const SERVER = 0;

export const Transform = defineComponent('Transform', {
  px: Float64Array,
  py: Float64Array,
  pz: Float64Array,
  qx: Float64Array,
  qy: Float64Array,
  qz: Float64Array,
  qw: Float64Array,
});
export const Motion = defineComponent('Motion', {
  vx: Float64Array,
  vy: Float64Array,
  vz: Float64Array,
  wx: Float64Array,
  wy: Float64Array,
  wz: Float64Array,
});
export const Authority = defineComponent('Authority', { owner: Uint32Array });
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
/** The Rapier rig and the state object it reads and writes (outside the arrays). */
export const Rig = new Refs<{ rig: CastorRig; state: CastorState }>();
/** A player sits in one vehicle at a time. */
export const SeatedIn = createRelation(makeExclusive);

/** What a side replicates of a vehicle: pose, speeds, owner. */
export const POSE: readonly Replicated[] = [
  ...(['px', 'py', 'pz'] as const).map((k) => ({ field: Transform[k], kind: 'f32' as const })),
  ...(['qx', 'qy', 'qz', 'qw'] as const).map((k) => ({
    field: Transform[k],
    kind: 'snorm16' as const,
  })),
  ...(['vx', 'vy', 'vz'] as const).map((k) => ({ field: Motion[k], kind: 'f32' as const })),
];
export const OWNER: readonly Replicated[] = [{ field: Authority.owner, kind: 'u32' }];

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
}

/** A vehicle entity at its pose; with a rig in the world's Rapier world, if it has one. */
export function spawnVehicle(
  w: GameWorld,
  { p, q = [0, 0, 0, 1], v = [0, 0, 0], omega }: Pose,
): Entity {
  const e = spawn(w);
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
  const physics = physicsOf.get(w);
  if (physics) {
    const rig = new CastorRig(physics.R, CASTOR_PHYSICS, physics.world);
    // At its pose at once: every rig is built at the origin, and two bodies overlapping there
    // during the first step throw each other out (the kinematic one only moves at the step).
    rig.body.setTranslation({ x: toPhysics(p[0]), y: toPhysics(p[1]), z: toPhysics(p[2]) }, false);
    rig.body.setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] }, false);
    Rig.set(e, { rig, state: stateOf(e) });
    addComponent(w.ecs, e, Rig);
  }
  return e;
}

function stateOf(e: Entity): CastorState {
  return {
    p: [Transform.px.get(e), Transform.py.get(e), Transform.pz.get(e)],
    q: [Transform.qx.get(e), Transform.qy.get(e), Transform.qz.get(e), Transform.qw.get(e)],
    v: [Motion.vx.get(e), Motion.vy.get(e), Motion.vz.get(e)],
    omega: [Motion.wx.get(e), Motion.wy.get(e), Motion.wz.get(e)],
    hp: 100,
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
  if (rig) rig.state = stateOf(e);
}

/** Removes a vehicle and its bodies from the world. */
export function despawnVehicle(w: GameWorld, e: Entity): void {
  const entry = Rig.get(e);
  const world = physicsOf.get(w)?.world;
  if (entry && world) for (const body of entry.rig.bodies) world.world.removeRigidBody(body);
  Rig.set(e, undefined);
  despawn(w, e);
}

export function board(w: GameWorld, player: Entity, vehicle: Entity, owner: number): void {
  addComponent(w.ecs, player, SeatedIn(vehicle));
  setOwner(w, vehicle, owner);
}

export function leave(w: GameWorld, player: Entity, vehicle: Entity): void {
  removeComponent(w.ecs, player, SeatedIn(vehicle));
  setOwner(w, vehicle, SERVER);
}

/** Vehicles with a rig, split by who simulates them. */
const rigged = (w: GameWorld): readonly Entity[] => entities(w, [Rig, Authority, Transform]);
export const owned = (w: GameWorld, me: number): Entity[] =>
  rigged(w).filter((e) => Authority.owner.get(e) === me);

// ------------------------------------------------------------------- systems
/**
 * Simulate: the vehicles this side does not own are kinematic bodies moved to their received
 * pose; its own are dynamic again and their rigs apply engine, brakes and steering.
 */
export const driveRigs: System<Side> = (w, dt, side) => {
  const physics = physicsOf.get(w);
  if (!physics) return;
  const { R, solids } = physics;
  for (const e of rigged(w)) {
    const entry = Rig.get(e)!,
      body = entry.rig.body;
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
    if (body.isKinematic()) {
      // Taken over: the rig starts again from the pose it was given (setOwner).
      body.setBodyType(R.RigidBodyType.Dynamic, true);
      entry.rig.pose = null;
    }
    if (Rest.frozen.get(e)) {
      // Put to sleep: only something that wakes it (a collision) brings it back.
      if (entry.rig.bodies.every((b) => b.isSleeping())) continue;
      Rest.frozen.set(e, 0);
    }
    entry.rig.step(
      entry.state,
      { forward: Drive.forward.get(e), turn: Drive.turn.get(e) },
      solids,
      dt,
      VEHICLES.castor,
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

/** Sync: the single copy, from the bodies this side simulates to the arrays. */
export const syncPoses: System<Side> = (w, _dt, side) => {
  for (const e of rigged(w)) {
    if (Authority.owner.get(e) !== side.me || Rest.frozen.get(e)) continue;
    Rest.moved.set(e, 1);
    const body = Rig.get(e)!.rig.body,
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
    Motion.vx.set(e, toWorld(v.x));
    Motion.vy.set(e, toWorld(v.y));
    Motion.vz.set(e, toWorld(v.z));
    Motion.wx.set(e, a.x);
    Motion.wy.set(e, a.y);
    Motion.wz.set(e, a.z);
  }
};

/** Seconds a vehicle must be calm before it is put to sleep. */
export const CALM_SECONDS = 1;

/**
 * Rest: a vehicle at rest reports no motion (the solver leaves a small upward residue that
 * clients would carry on, making it creep upwards in the display); calm for a second, its
 * bodies are stopped and put to sleep, and it costs nothing until something wakes it.
 */
export const restRigs: System<Side> = (w, dt, side) => {
  for (const e of rigged(w)) {
    if (Authority.owner.get(e) !== side.me || Rest.frozen.get(e)) continue;
    const calm =
      Math.hypot(Motion.vx.get(e), Motion.vz.get(e)) < MAP.metres(0.15) &&
      Math.abs(Motion.vy.get(e)) < MAP.metres(1.2) &&
      Math.hypot(Motion.wx.get(e), Motion.wy.get(e), Motion.wz.get(e)) < 0.05;
    if (!calm) {
      Rest.calm.set(e, 0);
      continue;
    }
    for (const f of [Motion.vx, Motion.vy, Motion.vz, Motion.wx, Motion.wy, Motion.wz]) f.set(e, 0);
    Rest.calm.set(e, Rest.calm.get(e) + dt);
    if (Rest.calm.get(e) < CALM_SECONDS) continue;
    for (const body of Rig.get(e)!.rig.bodies) {
      body.setLinvel({ x: 0, y: 0, z: 0 }, false);
      body.setAngvel({ x: 0, y: 0, z: 0 }, false);
      body.sleep();
    }
    Rest.frozen.set(e, 1);
    Rest.calm.set(e, 0);
  }
};

/** The state the game keeps for a simulated vehicle (server/game.js `v.state`). */
export function vehicleState(e: Entity): {
  p: number[];
  q: number[];
  v: number[];
  omega: number[];
  landed: boolean;
  gas: number;
  hp: number;
} {
  const entry = Rig.get(e);
  return {
    p: [Transform.px.get(e), Transform.py.get(e), Transform.pz.get(e)],
    q: [Transform.qx.get(e), Transform.qy.get(e), Transform.qz.get(e), Transform.qw.get(e)],
    v: [Motion.vx.get(e), Motion.vy.get(e), Motion.vz.get(e)],
    omega: [Motion.wx.get(e), Motion.wy.get(e), Motion.wz.get(e)],
    landed: !!entry?.state.landed,
    gas: 0,
    hp: entry?.state.hp ?? 100,
  };
}

export const vehicleSchedule = (): Schedule<Side> =>
  new Schedule<Side>()
    .add('simulate', driveRigs)
    .add('physics', stepWorld)
    .add('sync', syncPoses)
    .add('sync', restRigs);
