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
  entities,
  spawn,
  type Entity,
  type GameWorld,
  type System,
} from './ecs.ts';
import { type Replicated } from './ecs-replication.ts';
import { CASTOR_PHYSICS, CastorRig, type CastorState } from './castor-physics.ts';
import { VEHICLES } from './fleet.ts';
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
export function usePhysics(w: GameWorld, R: Rapier, solids: readonly Solid[] = []): PhysicsWorld {
  const world = new PhysicsWorld(R);
  world.deferred = true;
  world.sync(solids);
  physicsOf.set(w, { R, world, solids });
  return world;
}
export const physicsWorld = (w: GameWorld): PhysicsWorld | undefined => physicsOf.get(w)?.world;

/** A vehicle entity with its pose; with a rig in the world's Rapier world, if it has one. */
export function spawnVehicle(w: GameWorld, p: readonly number[]): Entity {
  const e = spawn(w);
  attach(w, e, Transform, { px: p[0], py: p[1], pz: p[2], qw: 1 });
  attach(w, e, Motion);
  attach(w, e, Authority, { owner: SERVER });
  attach(w, e, Drive);
  const physics = physicsOf.get(w);
  if (physics) {
    const rig = new CastorRig(physics.R, CASTOR_PHYSICS, physics.world);
    // At its pose at once: every rig is built at the origin, and two bodies overlapping there
    // during the first step throw each other out (the kinematic one only moves at the step).
    rig.body.setTranslation({ x: toPhysics(p[0]), y: toPhysics(p[1]), z: toPhysics(p[2]) }, false);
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
 * The single transfer of authority: the new owner starts from the vehicle's replicated pose.
 * Handed back to the server, the vehicle is at rest (no residual speed, docs/ecs.md).
 */
export function setOwner(_w: GameWorld, e: Entity, owner: number): void {
  if (owner === SERVER) {
    for (const f of [Motion.vx, Motion.vy, Motion.vz, Motion.wx, Motion.wy, Motion.wz]) f.set(e, 0);
    Drive.forward.set(e, 0);
    Drive.turn.set(e, 0);
  }
  Authority.owner.set(e, owner);
  const rig = Rig.get(e);
  if (rig) rig.state = stateOf(e);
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
    entry.rig.step(
      entry.state,
      { forward: Drive.forward.get(e), turn: Drive.turn.get(e) },
      solids,
      dt,
      VEHICLES.castor,
    );
  }
};

/** Physics: the side's Rapier world advances once, for every vehicle. */
export const stepWorld: System<Side> = (w, dt) => {
  const world = physicsOf.get(w)?.world;
  if (!world) return;
  world.step(dt);
  world.flush();
};

/** Sync: the single copy, from the bodies this side simulates to the arrays. */
export const syncPoses: System<Side> = (w, _dt, side) => {
  for (const e of owned(w, side.me)) {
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

export const vehicleSchedule = (): Schedule<Side> =>
  new Schedule<Side>().add('simulate', driveRigs).add('physics', stepWorld).add('sync', syncPoses);
