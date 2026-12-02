// The room's vehicles as entities of a client ECS world (docs/ecs.md): one entity per vehicle
// of the snapshot, with its model and what its model has (rotors, propellers, wheels…) as
// components. The vehicle this client pilots is posed by its own physics (driven-vehicle.ts);
// every other one follows the pose it receives (`Follower`).
import type * as THREE from 'three/webgpu';
import {
  Refs,
  Schedule,
  attach,
  createGameWorld,
  despawn,
  detach,
  has,
  slots,
  spawn,
  tag,
  defineTag,
  type Entity,
  type GameWorld,
} from '../../engine/ecs/ecs.ts';
import { Transform } from '../../engine/ecs/components.ts';
import { PoseSmoother } from '../../engine/net/pose-smoother.ts';
import { MAP } from '../../common/scale.ts';
import type { Three } from '../../common/types.ts';
import { VEHICLE_PROFILES, vehicleUnit, type VehicleType } from '../fleet.ts';
import { PLANE_TYPES, planeSpec } from '../plane-physics.ts';
import { parkedCompression, poseWheels } from '../aircraft-wheels.ts';
import { damageRatio } from '../engine-smoke.ts';
import { paintVehicle, updateInscriptions } from './vehicle-livery.ts';

/** A vehicle as the snapshot gives it. */
export interface SnapshotVehicle {
  id: string;
  type: VehicleType;
  state: VehicleMotion & { hp: number; engine?: number | boolean; landed?: boolean };
  seats: { seat: string; pilot?: string }[];
  supplies?: { sequence?: number; fuel?: number; ammo?: Record<string, number> };
}
/** Where a vehicle is and how it moves: its pilot's relayed motion, or the server's state. */
export interface VehicleMotion {
  p: number[];
  q: number[];
  v?: number[];
  [field: string]: unknown;
}
/** What the snapshot says of a vehicle this frame, and the motion it is displayed with. */
export interface Received {
  vehicle: SnapshotVehicle;
  motion: VehicleMotion;
  /** Someone sits in the pilot's seat (the motion is theirs, not the server's). */
  piloted: boolean;
}

export const Model = new Refs<THREE.Object3D>();
export const Snapshot = new Refs<Received>();
/** Follows the pose it receives, smoothed; absent on the vehicle this client pilots. */
export const Follower = new Refs<PoseSmoother>();
export const Rotors = new Refs<{
  main: THREE.Object3D;
  counter?: THREE.Object3D;
  tail?: THREE.Object3D;
  /** Hidden in the vertical view of its own pilot (Castor volant over the drop point). */
  hull?: THREE.Object3D;
}>();
export const Propellers = new Refs<THREE.Object3D[]>();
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
  local: { hp: number; velocity: THREE.Vector3; landed: boolean };
  pilots: readonly { id: string; name?: string }[];
  engineSmoke: { emit(model: THREE.Object3D, damage: number, deltaSeconds: number): void };
  airRibbons: {
    emit(
      id: string,
      type: string,
      model: THREE.Object3D,
      velocity: THREE.Vector3,
      params: unknown,
      active: boolean,
      deltaSeconds: number,
    ): void;
    forget(id: string): void;
  };
}

/** Body colour of a new model, and the colour of its livery (`paintVehicle`). */
const BODY_COLOUR: Partial<Record<VehicleType, string>> = { bomber: '#c5ba92' };
const LIVERY_COLOUR: Partial<Record<VehicleType, string>> = {
  bomber: '#c5ba92',
  medbomber: '#c5ba92',
  interceptor: '#8eb7c6',
  tank: '#8eb7c6',
};
const MAX_GAP_METRES = 30;

export class FleetView {
  readonly world: GameWorld = createGameWorld(128);
  private readonly ids = new Map<string, Entity>();
  private readonly schedule: Schedule<FleetFrame>;
  private readonly THREE: Three;
  private readonly makeModel: (type: VehicleType, colour: string) => THREE.Object3D;
  private readonly onRemove: (id: string, model: THREE.Object3D) => void;

  /**
   * `makeModel` builds and adds to the scene the model of a vehicle type, in a body colour;
   * `onRemove` is called with a model that leaves the scene (effects keyed by the vehicle forget it).
   */
  constructor(
    THREE: Three,
    makeModel: (type: VehicleType, colour: string) => THREE.Object3D,
    onRemove: (id: string, model: THREE.Object3D) => void,
  ) {
    this.THREE = THREE;
    this.makeModel = makeModel;
    this.onRemove = onRemove;
    const scratch = {
      position: new THREE.Vector3(),
      target: new THREE.Vector3(),
      quaternion: new THREE.Quaternion(),
      received: new THREE.Quaternion(),
    };
    const velocity = new THREE.Vector3();
    const velocityOf = (received: Received, frame: FleetFrame) =>
      received.vehicle.id === frame.drivenId
        ? frame.local.velocity
        : velocity.fromArray(received.motion.v ?? [0, 0, 0]);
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
          updateInscriptions(THREE, Model.get(slot)!, received.vehicle, frame.pilots);
        }
      })
      .add('render', (world, deltaSeconds, frame) => {
        for (const slot of slots(world, [Snapshot, Model, SmokesWhenDamaged])) {
          const { vehicle } = Snapshot.get(slot)!;
          const model = Model.get(slot)!;
          if (!model.visible) continue;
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
            model.visible && vehicle.state.hp > 0 && !landed,
            deltaSeconds,
          );
        }
      });
  }

  /** The model of vehicle `id`, built on first use (a crash replays with it). */
  model(vehicle: Pick<SnapshotVehicle, 'id' | 'type' | 'supplies'>): THREE.Object3D {
    return Model.get(this.entityOf(vehicle))!;
  }

  /** The model of a vehicle on the scene, if any. */
  modelOf(id: string): THREE.Object3D | undefined {
    const entity = this.ids.get(id);
    return entity === undefined ? undefined : Model.get(entity);
  }

  /** Every vehicle model on the scene, by vehicle id. */
  *models(): IterableIterator<[string, THREE.Object3D]> {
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
        despawn(this.world, entity);
        this.ids.delete(id);
        this.onRemove(id, model);
      }
    this.schedule.run(this.world, deltaSeconds, frame);
  }

  private entityOf(vehicle: Pick<SnapshotVehicle, 'id' | 'type' | 'supplies'>): Entity {
    const known = this.ids.get(vehicle.id);
    if (known !== undefined) return known;
    const { THREE } = this;
    const entity = spawn(this.world);
    const model = this.makeModel(vehicle.type, BODY_COLOUR[vehicle.type] ?? '#7b8155');
    paintVehicle(
      THREE,
      model,
      vehicle.supplies?.sequence || 0,
      LIVERY_COLOUR[vehicle.type] ?? '#e3ebc0',
    );
    model.scale.setScalar(vehicleUnit(vehicle.type));
    model.userData.vehicleType = vehicle.type;
    Model.set(entity, model);
    tag(this.world, entity, Model);
    attach(this.world, entity, Transform);
    this.copyModelPose(entity);
    // What the model has decides what animates it.
    const parts = model.userData;
    if (parts.rotor) {
      Rotors.set(entity, {
        main: parts.rotor,
        counter: parts.counterRotor,
        tail: parts.tailRotor,
        hull: parts.counterRotor && model.getObjectByName('meshy-flying-castor-body'),
      });
      tag(this.world, entity, Rotors);
    }
    const propellers = (parts.props || [parts.prop]).filter(Boolean);
    if (propellers.length) {
      Propellers.set(entity, propellers);
      tag(this.world, entity, Propellers);
    }
    if (parts.wheels) tag(this.world, entity, ParkedWheels);
    if (!VEHICLE_PROFILES[vehicle.type].ground) tag(this.world, entity, SmokesWhenDamaged);
    if (PLANE_TYPES.has(vehicle.type)) tag(this.world, entity, WingRibbons);
    this.ids.set(vehicle.id, entity);
    return entity;
  }

  private copyModelPose(entity: Entity): void {
    const { position, quaternion } = Model.get(entity)!;
    Transform.px.set(entity, position.x);
    Transform.py.set(entity, position.y);
    Transform.pz.set(entity, position.z);
    Transform.qx.set(entity, quaternion.x);
    Transform.qy.set(entity, quaternion.y);
    Transform.qz.set(entity, quaternion.z);
    Transform.qw.set(entity, quaternion.w);
  }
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
    position: THREE.Vector3;
    target: THREE.Vector3;
    quaternion: THREE.Quaternion;
    received: THREE.Quaternion;
  },
): void {
  for (const slot of slots(world, [Follower, Snapshot, Transform])) {
    const { motion, piloted } = Snapshot.get(slot)!;
    const smoother = Follower.get(slot)!;
    const age = piloted ? 0 : frame.snapshotAgeSeconds;
    const velocity = motion.v ?? [0, 0, 0];
    const target = motion.p.map((coordinate, axis) => coordinate + velocity[axis] * age);
    const { position, quaternion } = scratch;
    position.set(Transform.px.get(slot), Transform.py.get(slot), Transform.pz.get(slot));
    const shown =
      position.distanceTo(scratch.target.fromArray(target)) > MAP.metres(MAX_GAP_METRES)
        ? (smoother.reset(), target)
        : smoother.update(target, velocity, deltaSeconds);
    Transform.px.set(slot, shown[0]);
    Transform.py.set(slot, shown[1]);
    Transform.pz.set(slot, shown[2]);
    quaternion
      .set(
        Transform.qx.get(slot),
        Transform.qy.get(slot),
        Transform.qz.get(slot),
        Transform.qw.get(slot),
      )
      .slerp(scratch.received.fromArray(motion.q), 1 - Math.exp(-24 * deltaSeconds));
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
    model.quaternion.set(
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
    rotors.main.rotation.y += turn;
    if (rotors.counter) rotors.counter.rotation.y -= turn;
    if (rotors.tail) rotors.tail.rotation.x += turn * 4;
    if (rotors.hull) rotors.hull.visible = !(frame.airView && frame.aboardId === vehicle.id);
  }
}

/** Propellers of followed vehicles turn while the engine runs with a pilot aboard. */
function spinPropellers(world: GameWorld, deltaSeconds: number): void {
  for (const slot of slots(world, [Propellers, Follower, Snapshot])) {
    const { vehicle } = Snapshot.get(slot)!;
    const piloted = vehicle.seats.some((seat) => seat.seat === 'pilot');
    const turn = deltaSeconds * (running(vehicle) && piloted ? 45 : 0);
    for (const propeller of Propellers.get(slot)!) propeller.rotation.z += turn;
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
    Model.get(slot)!.visible = Snapshot.get(slot)!.vehicle.state.hp > 0;
}
