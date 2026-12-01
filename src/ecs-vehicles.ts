// Prototype of a driven vehicle in the ECS (docs/ecs.md): the Castor on its Rapier rig, owned by
// the server while nobody drives it and by its driver otherwise. The same systems run on both
// sides; each simulates only the vehicles it owns. Not wired into the game yet.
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
import { CastorRig, type CastorState } from './castor-physics.ts';
import { VEHICLES } from './fleet.ts';
import type { Rapier } from './physics-world.ts';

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

/** A vehicle entity with its pose; a rig only on a side that has Rapier. */
export function spawnVehicle(w: GameWorld, p: readonly number[], R?: Rapier): Entity {
  const e = spawn(w);
  attach(w, e, Transform, { px: p[0], py: p[1], pz: p[2], qw: 1 });
  attach(w, e, Motion);
  attach(w, e, Authority, { owner: SERVER });
  attach(w, e, Drive);
  if (R) giveRig(w, e, R);
  return e;
}

export function giveRig(w: GameWorld, e: Entity, R: Rapier): void {
  Rig.set(e, { rig: new CastorRig(R), state: stateOf(e) });
  addComponent(w.ecs, e, Rig);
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
export function setOwner(w: GameWorld, e: Entity, owner: number): void {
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

/** Vehicles this side owns and can simulate. */
export function owned(w: GameWorld, me: number): Entity[] {
  return entities(w, [Rig, Authority, Transform]).filter((e) => Authority.owner.get(e) === me);
}

/** Physics: the rigs of the owned vehicles advance one step. */
export const stepRigs: System<Side> = (w, dt, side) => {
  for (const e of owned(w, side.me)) {
    const { rig, state } = Rig.get(e)!;
    rig.step(
      state,
      { forward: Drive.forward.get(e), turn: Drive.turn.get(e) },
      [],
      dt,
      VEHICLES.castor,
    );
  }
};

/** Sync: the single copy, from the rig to the arrays the other systems read. */
export const syncPoses: System<Side> = (w, _dt, side) => {
  for (const e of owned(w, side.me)) {
    const { p, q, v, omega } = Rig.get(e)!.state;
    Transform.px.set(e, p[0]);
    Transform.py.set(e, p[1]);
    Transform.pz.set(e, p[2]);
    Transform.qx.set(e, q[0]);
    Transform.qy.set(e, q[1]);
    Transform.qz.set(e, q[2]);
    Transform.qw.set(e, q[3]);
    Motion.vx.set(e, v[0]);
    Motion.vy.set(e, v[1]);
    Motion.vz.set(e, v[2]);
    Motion.wx.set(e, omega?.[0] ?? 0);
    Motion.wy.set(e, omega?.[1] ?? 0);
    Motion.wz.set(e, omega?.[2] ?? 0);
  }
};

export const vehicleSchedule = (): Schedule<Side> =>
  new Schedule<Side>().add('physics', stepRigs).add('sync', syncPoses);
