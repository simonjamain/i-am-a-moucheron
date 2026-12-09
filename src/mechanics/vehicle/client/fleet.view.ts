// The room's vehicles as entities of a client ECS world (docs/ecs.md): one entity per vehicle
// of the snapshot, with its model and what its model has (rotors, propellers, wheels…) as
// components. Every vehicle has its rig in the world's physics world (src/mechanics/vehicle/vehicle-physics.system.ts):
// the one this client pilots is owned by this side and simulated (`drive`); every other one
// follows the pose it receives (`Follower`) as a kinematic body the driven one collides with.
import { Model } from '../../../engine/render/model-component.ts';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { eulerRotation, nodeData, orientationOf } from '../../../engine/render/scene-nodes.ts';
import {
  Refs,
  Schedule,
  detach,
  has,
  slots,
  tag,
  defineTag,
  type Entity,
  type GameWorld,
} from '../../../engine/ecs/ecs.ts';
import { Motion, SERVER, Transform } from '../../../engine/ecs/components.ts';
import type { Solid } from '../../../engine/physics/physics-world.ts';
import type { Havok } from '../../../engine/physics/havok.ts';
import {
  Drive,
  Piloting,
  type AirControls,
  Rig,
  despawnVehicle,
  kickVehicle,
  physicsWorld,
  rigVehicle,
  setOwner,
  spawnVehicle,
  usePhysics,
  type Side,
  type VehicleRig,
} from '../vehicle-physics.system.ts';
import { vehicleDriving } from '../vehicle-steps.system.ts';
import { Wheels, type DriveControls } from '../../wheels/wheels.components.ts';
import { PoseSmoother } from '../../../engine/net/pose-smoother.ts';
import { MAP } from '../../../common/scale.ts';
import { VEHICLE_PROFILES, vehicleUnit, type VehicleType } from '../../../catalog/vehicles.ts';
import { planeSpec } from '../../flight/plane.physics.ts';
import { parkedCompression, poseWheels } from '../../flight/aircraft-wheels.view.ts';
import { damageRatio } from '../../durability/engine-smoke.view.ts';
import { updateInscriptions } from './vehicle-livery.view.ts';
import { animateRunningGear } from '../../wheels/client/running-gear.view.ts';
import type { SolidProbe } from '../../../engine/physics/solid-query.ts';
import { addScaled } from '../../../engine/vector.ts';
import type { VehicleMotionState } from '../room-vehicle.components.ts';
import type { PilotState } from '../../player/pilot.components.ts';

/** A vehicle as the snapshot gives it. */
export interface SnapshotVehicle {
  id: string;
  type: VehicleType;
  state: VehicleMotionState;
  seats: { seat: string; pilot?: string }[];
  supplies?: { sequence?: number; fuel?: number; ammo?: Record<string, number> };
}
/** What the snapshot says of a vehicle this frame, and the motion it is displayed with. */
export interface Received {
  vehicle: SnapshotVehicle;
  /** Where it is and how it moves: its pilot's relayed motion, or the server's state. */
  motion: VehicleMotionState;
  /** What its pilot does (fires, aims): relayed, or as the snapshot says; null without one. */
  pilotMotion: PilotState | null;
  /** The motion is its pilot's, relayed, not the server's (it is not extrapolated). */
  piloted: boolean;
  /** The player in the pilot's seat. */
  pilot?: { id: string };
}
/** Gives a new vehicle entity the components of other domains (its guns…), from its type and model. */
export type Equip = (
  world: GameWorld,
  entity: Entity,
  type: VehicleType,
  model: TransformNode,
) => void;

export const Snapshot = new Refs<Received>();
/** Follows the pose it receives, smoothed; absent on the vehicle this client pilots. */
export const Follower = new Refs<PoseSmoother>();
export const Rotors = new Refs<{
  main: TransformNode;
  counter?: TransformNode;
  tail?: TransformNode;
  /** Hidden in the vertical view of its own pilot (Castor volant over the drop point). */
  hull?: TransformNode;
}>();
export const Propellers = new Refs<TransformNode[]>();
/** Landing gear that settles on the ground when parked. */
export const ParkedWheels = defineTag('ParkedWheels');
/** Shows its damage as engine smoke (aircraft). */
export const SmokesWhenDamaged = defineTag('SmokesWhenDamaged');
/** Leaves wingtip ribbons in flight (planes). */
export const WingRibbons = defineTag('WingRibbons');

/** The game's services and the local player's state that the fleet's systems read. */
export interface FleetFrame {
  /** Vehicle this client pilots, posed by its own physics. */
  drivenId: string | null;
  /** Seconds since the snapshot arrived: what an unpiloted vehicle is extrapolated by. */
  snapshotAgeSeconds: number;
  /** The vertical view of the vehicle this client is aboard. */
  airView: boolean;
  /** Vehicle this client is aboard, in any seat. */
  aboardId: string | null;
  /** The driven vehicle's own state: hit points, speed, ground contact, front wheel lock. */
  local: { hp: number; velocity: Vector3; landed: boolean; steer: number };
  /** The scene's solids, under the tank's suspension. */
  solids: SolidProbe | null;
  pilots: readonly { id: string; name?: string }[];
  engineSmoke: { emit(model: TransformNode, damage: number, deltaSeconds: number): void };
  airRibbons: {
    emit(
      id: string,
      type: string,
      model: TransformNode,
      velocity: Vector3,
      params: unknown,
      active: boolean,
      deltaSeconds: number,
    ): void;
    forget(id: string): void;
  };
}

const MAX_GAP_METRES = 30;
/** Owner id of this client in its own world; every other vehicle is the server's (`SERVER`). */
const ME = 1;
type Decor = Parameters<typeof usePhysics>[3];

/**
 * What the driver or pilot asks: `forward` and `turn` for a ground vehicle; `pitch`, `roll`,
 * `yaw` for a plane; a rotorcraft adds `collective` and its aim (`direction`).
 */
/** A pilot's controls: a driver's, or an aircraft's (`Piloting`). */
export type Controls = DriveControls | AirControls;
/** The game's state of the driven vehicle: pose, speeds and what the rig reads or writes. */
export type DrivenState = Record<string, unknown> & {
  p: number[];
  q: number[];
  v: number[];
  hp: number;
};

export class FleetView {
  /** The client's world (shared with the swarm and the souls). */
  readonly world: GameWorld;
  private readonly ids = new Map<string, Entity>();
  private readonly schedule: Schedule<FleetFrame>;
  private readonly side: Side = { me: ME };
  // No rest rule: a driver's vehicle is never put to sleep under them.
  private readonly physicsSteps = vehicleDriving();
  private driven: Entity | null = null;
  private readonly makeModel: (type: VehicleType) => TransformNode;
  private readonly onRemove: (id: string, model: TransformNode) => void;
  private readonly equip: Equip;

  /**
   * `makeModel` builds and adds to the scene the model of a vehicle type;
   * `onRemove` is called with a model that leaves the scene (effects keyed by the vehicle forget it).
   */
  constructor(
    world: GameWorld,
    makeModel: (type: VehicleType) => TransformNode,
    onRemove: (id: string, model: TransformNode) => void,
    equip: Equip = () => {},
  ) {
    this.world = world;
    this.makeModel = makeModel;
    this.onRemove = onRemove;
    this.equip = equip;
    const scratch = {
      position: new Vector3(),
      target: new Vector3(),
      quaternion: new Quaternion(),
      received: new Quaternion(),
    };
    const velocity = new Vector3();
    const velocityOf = (received: Received, frame: FleetFrame) =>
      received.vehicle.id === frame.drivenId
        ? frame.local.velocity
        : Vector3.FromArrayToRef(received.motion.v ?? [0, 0, 0], 0, velocity);
    this.schedule = new Schedule<FleetFrame>()
      .add('simulate', (world, deltaSeconds, frame) =>
        followPoses(world, deltaSeconds, frame, scratch),
      )
      .add('render', placeModels)
      .add('render', spinRotors)
      .add('render', spinPropellers)
      .add('render', settleWheels)
      .add('render', showWrecks)
      .add('render', (world, deltaSeconds, frame) => {
        for (const slot of slots(world, [Snapshot, Model])) {
          const received = Snapshot.get(slot)!;
          const { vehicle, motion } = received;
          const driven = vehicle.id === frame.drivenId;
          animateRunningGear(
            Model.get(slot)!,
            vehicle.type,
            {
              velocity: velocityOf(received, frame),
              steer: driven ? frame.local.steer : Number(motion.steer) || 0,
              trailerAngle: Number(motion.trailerAngle) || 0,
              trailerPitch: Number(motion.trailerPitch) || 0,
            },
            frame.solids,
            deltaSeconds,
          );
        }
      })
      .add('render', (world, deltaSeconds, frame) => {
        for (const slot of slots(world, [Snapshot, Model])) {
          const received = Snapshot.get(slot)!;
          updateInscriptions(Model.get(slot)!, received.vehicle, frame.pilots);
        }
      })
      .add('render', (world, deltaSeconds, frame) => {
        for (const slot of slots(world, [Snapshot, Model, SmokesWhenDamaged])) {
          const { vehicle } = Snapshot.get(slot)!;
          const model = Model.get(slot)!;
          if (!model.isEnabled()) continue;
          const hp = vehicle.id === frame.drivenId ? frame.local.hp : vehicle.state.hp;
          const maxHP = VEHICLE_PROFILES[vehicle.type].maxHP || 100;
          frame.engineSmoke.emit(model, damageRatio(hp, maxHP), deltaSeconds);
        }
      })
      .add('render', (world, deltaSeconds, frame) => {
        for (const slot of slots(world, [Snapshot, Model, WingRibbons])) {
          const received = Snapshot.get(slot)!;
          const { vehicle, motion } = received;
          const model = Model.get(slot)!;
          const landed =
            vehicle.id === frame.drivenId
              ? frame.local.landed
              : ((motion.landed as boolean | undefined) ?? vehicle.state.landed);
          frame.airRibbons.emit(
            vehicle.id,
            vehicle.type,
            model,
            velocityOf(received, frame),
            planeSpec(vehicle.type).params,
            model.isEnabled() && vehicle.state.hp > 0 && !landed,
            deltaSeconds,
          );
        }
      });
  }

  /** The entity of vehicle `id`, if the fleet shows it. */
  entity(id: string): Entity | undefined {
    return this.ids.get(id);
  }

  /** The model of vehicle `id`, built on first use (a crash replays with it). */
  model(vehicle: Pick<SnapshotVehicle, 'id' | 'type' | 'supplies'>): TransformNode {
    return Model.get(this.entityOf(vehicle))!;
  }

  /**
   * Gives the world its physics world once Havok has loaded, and every vehicle its rig.
   * `solids` is the game's collider list, edited in place as stations come and go.
   */
  usePhysics(havok: Havok, solids: readonly Solid[]): void {
    if (physicsWorld(this.world)) return;
    usePhysics(this.world, havok, solids);
    // One simulated vehicle: its rig steps at once and writes back the stepped pose.
    physicsWorld(this.world)!.deferred = false;
    for (const entity of this.ids.values())
      if (has(this.world, entity, Snapshot))
        rigVehicle(this.world, entity, nodeData(Model.get(entity)!).vehicleType);
  }

  /**
   * Advances the vehicle this client pilots by `deltaSeconds` with the pilot's controls and writes `state`
   * back; the rig adopts the state when the game moved it (respawn, server correction). The
   * vehicle becomes this side's (`setOwner`) on its first step.
   */
  drive(
    vehicle: { id: string; type: VehicleType },
    state: DrivenState,
    controls: Controls,
    deltaSeconds: number,
    decor: Decor,
  ): void {
    const world = this.world;
    // The office's triangles arrive with its models, after the world was made.
    physicsWorld(world)?.useDecor(decor);
    const entity = this.entityOf({ ...vehicle, state });
    if (this.driven !== entity) {
      if (this.driven !== null) setOwner(world, this.driven, SERVER);
      writePose(entity, state);
      setOwner(world, entity, ME);
      this.driven = entity;
    }
    const entry = Rig.get(entity);
    if (!entry) return;
    Object.assign(entry.state, state);
    if (has(world, entity, Wheels)) {
      const { forward = 0, turn = 0 } = controls as DriveControls;
      Drive.forward.set(entity, forward);
      Drive.turn.set(entity, turn);
    } else Piloting.set(entity, controls as AirControls);
    this.physicsSteps.run(world, deltaSeconds, this.side);
    Object.assign(state, entry.state);
    writePose(entity, state);
  }

  /** Recoil of the driven tank's gun. */
  kick(aim: readonly number[]): void {
    if (this.driven !== null) kickVehicle(this.world, this.driven, aim);
  }

  /** The driven vehicle's rig: debug view, and what a plane reports (wheel compression, stall). */
  drivenRig(): VehicleRig | null {
    return this.driven === null ? null : (Rig.get(this.driven)?.rig ?? null);
  }

  /** The model of a vehicle on the scene, if any. */
  modelOf(id: string): TransformNode | undefined {
    const entity = this.ids.get(id);
    return entity === undefined ? undefined : Model.get(entity);
  }

  /** Every vehicle model on the scene, by vehicle id. */
  *models(): IterableIterator<[string, TransformNode]> {
    for (const [id, entity] of this.ids) yield [id, Model.get(entity)!];
  }

  /** Brings the entities in line with the snapshot and runs the fleet's systems. */
  update(
    vehicles: readonly SnapshotVehicle[],
    motionOf: (vehicle: SnapshotVehicle) => Received,
    deltaSeconds: number,
    frame: FleetFrame,
  ): void {
    const present = new Set<string>();
    for (const vehicle of vehicles) {
      present.add(vehicle.id);
      const entity = this.entityOf(vehicle);
      Snapshot.set(entity, motionOf(vehicle));
      if (!has(this.world, entity, Snapshot)) tag(this.world, entity, Snapshot);
      const driven = vehicle.id === frame.drivenId;
      if (driven && has(this.world, entity, Follower)) detach(this.world, entity, Follower);
      if (!driven && !has(this.world, entity, Follower)) {
        Follower.set(entity, new PoseSmoother());
        tag(this.world, entity, Follower);
        this.copyModelPose(entity);
        // Left (or never driven here): the server's, a kinematic body at its received pose.
        if (this.driven === entity) {
          setOwner(this.world, entity, SERVER);
          this.driven = null;
        }
      }
    }
    for (const [id, entity] of this.ids)
      if (!present.has(id)) {
        const model = Model.get(entity)!;
        Model.set(entity, undefined);
        Snapshot.set(entity, undefined);
        Follower.set(entity, undefined);
        Rotors.set(entity, undefined);
        Propellers.set(entity, undefined);
        if (this.driven === entity) this.driven = null;
        despawnVehicle(this.world, entity);
        this.ids.delete(id);
        this.onRemove(id, model);
      }
    this.schedule.run(this.world, deltaSeconds, frame);
  }

  private entityOf(
    vehicle: Pick<SnapshotVehicle, 'id' | 'type' | 'supplies'> & { state?: VehicleMotionState },
  ): Entity {
    const known = this.ids.get(vehicle.id);
    if (known !== undefined) return known;
    const pose = vehicle.state ?? { p: [0, 0, 0], q: [0, 0, 0, 1], v: [0, 0, 0] };
    const entity = spawnVehicle(this.world, {
      p: pose.p,
      q: pose.q,
      v: pose.v,
      type: vehicle.type,
      state: vehicle.state,
      // A crash replays with the model of a vehicle the snapshot no longer has.
      bodiless: !vehicle.state,
    });
    const model = this.makeModel(vehicle.type);
    model.scaling.setAll(vehicleUnit(vehicle.type));
    nodeData(model).vehicleType = vehicle.type;
    model.position.fromArray(pose.p);
    orientationOf(model).fromArray(pose.q);
    Model.set(entity, model);
    tag(this.world, entity, Model);
    // What the model has decides what animates it.
    const parts = nodeData(model);
    if (parts.rotor) {
      Rotors.set(entity, {
        main: parts.rotor,
        counter: parts.counterRotor,
        tail: parts.tailRotor,
        hull:
          parts.counterRotor &&
          model.getChildMeshes(false, (mesh) => mesh.name === 'meshy-flying-castor-body')[0],
      });
      tag(this.world, entity, Rotors);
    }
    const propellers = ((parts.props ?? []) as TransformNode[]).filter(Boolean);
    if (propellers.length) {
      Propellers.set(entity, propellers);
      tag(this.world, entity, Propellers);
    }
    if (parts.wheels) tag(this.world, entity, ParkedWheels);
    if (!VEHICLE_PROFILES[vehicle.type].wheels) tag(this.world, entity, SmokesWhenDamaged);
    if (VEHICLE_PROFILES[vehicle.type].flight) tag(this.world, entity, WingRibbons);
    this.equip(this.world, entity, vehicle.type, model);
    this.ids.set(vehicle.id, entity);
    return entity;
  }

  private copyModelPose(entity: Entity): void {
    const model = Model.get(entity)!;
    const { position } = model,
      quaternion = orientationOf(model);
    Transform.px.set(entity, position.x);
    Transform.py.set(entity, position.y);
    Transform.pz.set(entity, position.z);
    Transform.qx.set(entity, quaternion.x);
    Transform.qy.set(entity, quaternion.y);
    Transform.qz.set(entity, quaternion.z);
    Transform.qw.set(entity, quaternion.w);
  }
}

function writePose(entity: Entity, state: { p: number[]; q: number[]; v?: number[] }): void {
  const velocity = state.v ?? [0, 0, 0];
  Motion.vx.set(entity, velocity[0]);
  Motion.vy.set(entity, velocity[1]);
  Motion.vz.set(entity, velocity[2]);
  Transform.px.set(entity, state.p[0]);
  Transform.py.set(entity, state.p[1]);
  Transform.pz.set(entity, state.p[2]);
  Transform.qx.set(entity, state.q[0]);
  Transform.qy.set(entity, state.q[1]);
  Transform.qz.set(entity, state.q[2]);
  Transform.qw.set(entity, state.q[3]);
}

/**
 * A vehicle nobody aboard this client drives moves to the pose it receives: its pilot's relayed
 * motion, or the server's state carried on at its own speed for the age of the snapshot. A jump
 * of more than 30 m is taken at once.
 */
function followPoses(
  world: GameWorld,
  deltaSeconds: number,
  frame: FleetFrame,
  scratch: {
    position: Vector3;
    target: Vector3;
    quaternion: Quaternion;
    received: Quaternion;
  },
): void {
  for (const slot of slots(world, [Follower, Snapshot, Transform])) {
    const { motion, piloted } = Snapshot.get(slot)!;
    const smoother = Follower.get(slot)!;
    const age = piloted ? 0 : frame.snapshotAgeSeconds;
    const velocity = motion.v ?? [0, 0, 0];
    const target = addScaled(motion.p, velocity, age);
    const { position, quaternion } = scratch;
    position.set(Transform.px.get(slot), Transform.py.get(slot), Transform.pz.get(slot));
    const shown =
      Vector3.Distance(position, Vector3.FromArrayToRef(target, 0, scratch.target)) >
      MAP.metres(MAX_GAP_METRES)
        ? (smoother.reset(), target)
        : smoother.update(target, velocity, deltaSeconds);
    Transform.px.set(slot, shown[0]);
    Transform.py.set(slot, shown[1]);
    Transform.pz.set(slot, shown[2]);
    quaternion.set(
      Transform.qx.get(slot),
      Transform.qy.get(slot),
      Transform.qz.get(slot),
      Transform.qw.get(slot),
    );
    Quaternion.SlerpToRef(
      quaternion,
      Quaternion.FromArrayToRef(motion.q, 0, scratch.received),
      1 - Math.exp(-24 * deltaSeconds),
      quaternion,
    );
    Transform.qx.set(slot, quaternion.x);
    Transform.qy.set(slot, quaternion.y);
    Transform.qz.set(slot, quaternion.z);
    Transform.qw.set(slot, quaternion.w);
  }
}

/** Followed vehicles: their model takes the pose of their `Transform`. */
function placeModels(world: GameWorld): void {
  for (const slot of slots(world, [Follower, Model, Transform])) {
    const model = Model.get(slot)!;
    model.position.set(Transform.px.get(slot), Transform.py.get(slot), Transform.pz.get(slot));
    orientationOf(model).set(
      Transform.qx.get(slot),
      Transform.qy.get(slot),
      Transform.qz.get(slot),
      Transform.qw.get(slot),
    );
  }
}

const running = (vehicle: SnapshotVehicle): boolean =>
  !!vehicle.state.engine && (vehicle.supplies?.fuel ?? 0) > 0;

function spinRotors(world: GameWorld, deltaSeconds: number, frame: FleetFrame): void {
  for (const slot of slots(world, [Rotors, Snapshot])) {
    const { vehicle, motion } = Snapshot.get(slot)!;
    const rotors = Rotors.get(slot)!;
    const turn =
      deltaSeconds * (running(vehicle) ? 35 * ((motion.rotorPower as number | undefined) ?? 1) : 0);
    eulerRotation(rotors.main).y += turn;
    if (rotors.counter) eulerRotation(rotors.counter).y -= turn;
    if (rotors.tail) eulerRotation(rotors.tail).x += turn * 4;
    rotors.hull?.setEnabled(!(frame.airView && frame.aboardId === vehicle.id));
  }
}

/** Propellers of followed vehicles turn while the engine runs with a pilot aboard. */
function spinPropellers(world: GameWorld, deltaSeconds: number): void {
  for (const slot of slots(world, [Propellers, Follower, Snapshot])) {
    const { vehicle } = Snapshot.get(slot)!;
    const piloted = vehicle.seats.some((seat) => seat.seat === 'pilot');
    const turn = deltaSeconds * (running(vehicle) && piloted ? 45 : 0);
    for (const propeller of Propellers.get(slot)!) eulerRotation(propeller).z += turn;
  }
}

function settleWheels(world: GameWorld): void {
  for (const slot of slots(world, [ParkedWheels, Follower, Model, Snapshot])) {
    const model = Model.get(slot)!;
    poseWheels(model, parkedCompression(model, !!Snapshot.get(slot)!.vehicle.state.landed));
  }
}

/** A destroyed vehicle leaves the scene until the snapshot drops it (its crash replays). */
function showWrecks(world: GameWorld): void {
  for (const slot of slots(world, [Model, Snapshot]))
    Model.get(slot)!.setEnabled(Snapshot.get(slot)!.vehicle.state.hp > 0);
}
