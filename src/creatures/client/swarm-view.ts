// The swarm on a client, as entities of an ECS world (docs/ecs.md): one entity per insect of
// the wave's roster that is alive, placed each frame where the swarm's shared clock puts it
// (src/waves/waves.ts). What its model is decides its systems: batched on the GPU or a scene
// mesh, a walker that strides, a debug dummy that stays put, legs, wings, a flight cycle.
// `models` indexes the models by roster index for impacts, sound, the HUD and the batches.
import type * as THREE from 'three/webgpu';
import {
  Refs,
  Schedule,
  createGameWorld,
  defineTag,
  despawn,
  slots,
  spawn,
  tag,
  type Entity,
  type GameWorld,
} from '../../engine/ecs/ecs.ts';
import type { Three } from '../../common/types.ts';

/** An insect of the roster, as the wave describes it. */
export interface InsectProfile {
  type: string;
  phase: number;
  hp: number;
  size?: number;
  ground?: boolean;
  /** A debug dummy: where it was placed (truthy) instead of a flight. */
  dummy?: unknown;
  debug?: boolean;
  travelSpeed?: number;
  speedMps?: number;
}
/** Where the swarm's clock puts an insect this frame, and where it heads. */
export interface InsectState {
  p: number[];
  dir: number[];
}
interface Movement {
  index: number;
  wave: number;
  profile: InsectProfile;
  state: InsectState;
  /** Covered since the last frame, and over how long (s). */
  step: THREE.Vector3;
  stepSeconds: number;
  lastMoveAt: number;
  placed: boolean;
}

export const InsectModel = new Refs<THREE.Object3D>();
export const Swarming = new Refs<Movement>();
/** Turns towards where it goes. */
export const FacesTravel = defineTag('FacesTravel');
/** A batched debug dummy: faces the way it was placed. */
export const FacesDirection = defineTag('FacesDirection');
/** A batched walker: turns on the floor plane and steps with the distance covered. */
export const Strides = defineTag('Strides');
/** A batched walker dummy: walks in place. */
export const Treadmill = defineTag('Treadmill');
/** A mesh walker: stays level on the floor. */
export const Upright = defineTag('Upright');
export const Legs = new Refs<THREE.Object3D[]>();
export const Wings = new Refs<THREE.Object3D[]>();
export const FlightCycle = new Refs<{ animate(now: number, phase: number): void }>();
/** Shows its health over it (not the debug dummies). */
export const HealthBar = defineTag('HealthBar');

/** The game's services the swarm's systems use. */
export interface SwarmFrame {
  /** The frame's clock (ms), the one the swarm is sampled at. */
  now: number;
  walkerBatch: {
    step(model: THREE.Object3D, dx: number, dz: number, seconds: number): void;
    treadmill(model: THREE.Object3D, dir: number[], speed: number, seconds: number): void;
  };
  insectStatus: {
    update(
      index: number,
      model: THREE.Object3D,
      hp: number,
      maxHp: number,
      camera: THREE.Camera,
      seconds: number,
      scale: number,
    ): void;
    keep(indices: Set<number>): void;
  };
  camera: THREE.Camera;
  /** Hit points this client already took off an insect, not yet in the snapshot. */
  damageOf(index: number): number;
  /** Scale of the health bar of an insect. */
  barScale(profile: InsectProfile): number;
}

const TURN_RATE = 0.25;

export class SwarmView {
  readonly world: GameWorld = createGameWorld(4096);
  /** The living insects' models by roster index. */
  readonly models = new Map<number, THREE.Object3D>();
  private readonly entities = new Map<number, Entity>();
  private readonly schedule: Schedule<SwarmFrame>;
  private readonly makeModel: (profile: InsectProfile) => THREE.Object3D;
  private readonly dispose: (model: THREE.Object3D) => void;

  /**
   * `makeModel` builds an insect's model (batched or a scene mesh); `dispose` takes one out of
   * the scene for good.
   */
  constructor(
    THREE: Three,
    makeModel: (profile: InsectProfile) => THREE.Object3D,
    dispose: (model: THREE.Object3D) => void,
  ) {
    this.makeModel = makeModel;
    this.dispose = dispose;
    const forward = new THREE.Vector3(0, 0, -1);
    const heading = new THREE.Vector3();
    const target = new THREE.Quaternion();
    this.schedule = new Schedule<SwarmFrame>()
      .add('simulate', (world, _seconds, frame) => {
        for (const slot of slots(world, [Swarming, InsectModel])) {
          const movement = Swarming.get(slot)!;
          const model = InsectModel.get(slot)!;
          const [x, y, z] = movement.state.p;
          movement.step.set(x - model.position.x, y - model.position.y, z - model.position.z);
          movement.stepSeconds = Math.max(0.01, (frame.now - movement.lastMoveAt) / 1000);
          const velocity: THREE.Vector3 = (model.userData.velocity ??= new THREE.Vector3());
          velocity.copy(movement.step).divideScalar(movement.stepSeconds);
        }
      })
      .add('simulate', (world) => {
        for (const slot of slots(world, [FacesTravel, Swarming, InsectModel])) {
          const { step, placed } = Swarming.get(slot)!;
          if (!placed || step.lengthSq() <= 1e-12) continue;
          target.setFromUnitVectors(forward, heading.copy(step).normalize());
          InsectModel.get(slot)!.quaternion.slerp(target, TURN_RATE);
        }
      })
      .add('simulate', (world) => {
        for (const slot of slots(world, [FacesDirection, Swarming, InsectModel])) {
          heading.fromArray(Swarming.get(slot)!.state.dir).normalize();
          InsectModel.get(slot)!.quaternion.setFromUnitVectors(forward, heading);
        }
      })
      .add('simulate', (world, _seconds, frame) => {
        for (const slot of slots(world, [Strides, Swarming, InsectModel])) {
          const { step, stepSeconds } = Swarming.get(slot)!;
          frame.walkerBatch.step(InsectModel.get(slot)!, step.x, step.z, stepSeconds);
        }
      })
      .add('simulate', (world, _seconds, frame) => {
        for (const slot of slots(world, [Treadmill, Swarming, InsectModel])) {
          const { state, profile, stepSeconds } = Swarming.get(slot)!;
          const speed = profile.travelSpeed || profile.speedMps || 0;
          frame.walkerBatch.treadmill(InsectModel.get(slot)!, state.dir, speed, stepSeconds);
        }
      })
      .add('sync', (world, _seconds, frame) => {
        for (const slot of slots(world, [Swarming, InsectModel])) {
          const movement = Swarming.get(slot)!;
          InsectModel.get(slot)!.position.fromArray(movement.state.p);
          movement.lastMoveAt = frame.now;
          movement.placed = true;
        }
      })
      .add('render', (world) => {
        for (const slot of slots(world, [Upright, InsectModel])) {
          const model = InsectModel.get(slot)!;
          model.rotation.x = 0;
          model.rotation.z = 0;
        }
      })
      .add('render', (world, _seconds, frame) => {
        for (const slot of slots(world, [Legs, Swarming])) {
          const { phase } = Swarming.get(slot)!.profile;
          for (const [legIndex, leg] of Legs.get(slot)!.entries())
            leg.rotation.y = Math.sin(frame.now * 0.025 + phase + legIndex) * 0.3;
        }
      })
      .add('render', (world, _seconds, frame) => {
        for (const slot of slots(world, [FlightCycle, Swarming]))
          FlightCycle.get(slot)!.animate(frame.now, Swarming.get(slot)!.profile.phase);
      })
      .add('render', (world, _seconds, frame) => {
        for (const slot of slots(world, [Wings, Swarming])) {
          const { phase } = Swarming.get(slot)!.profile;
          for (const [wingIndex, wing] of Wings.get(slot)!.entries())
            wing.rotation.z = Math.sin(frame.now * 0.065 + phase) * (wingIndex ? 1 : -1) * 0.65;
        }
      })
      .add('render', (world, _seconds, frame) => {
        const shown = new Set<number>();
        for (const slot of slots(world, [HealthBar, Swarming, InsectModel])) {
          const { index, profile } = Swarming.get(slot)!;
          shown.add(index);
          frame.insectStatus.update(
            index,
            InsectModel.get(slot)!,
            profile.hp - frame.damageOf(index),
            profile.hp,
            frame.camera,
            performance.now() / 1000,
            frame.barScale(profile),
          );
        }
        frame.insectStatus.keep(shown);
      });
  }

  /**
   * Brings the entities in line with the swarm's frame (`states[index]`, null when not flying)
   * and runs the systems. `onNew` is called with each insect that appears.
   */
  update(
    states: readonly (InsectState | null | undefined)[],
    roster: readonly InsectProfile[],
    wave: number,
    killed: (index: number) => boolean,
    frame: SwarmFrame,
    onNew: (index: number, model: THREE.Object3D, profile: InsectProfile) => void,
  ): void {
    const present = new Set<number>();
    for (let index = 0; index < states.length; index++) {
      const state = states[index];
      if (!state || killed(index)) continue;
      present.add(index);
      const profile = roster[index];
      let entity = this.entities.get(index);
      if (entity !== undefined) {
        const movement = Swarming.get(entity)!;
        if (movement.wave !== wave || movement.profile.type !== profile.type) {
          this.dispose(this.remove(index)!);
          entity = undefined;
        }
      }
      if (entity === undefined) {
        entity = this.add(index, wave, profile, state, frame.now);
        onNew(index, InsectModel.get(entity)!, profile);
      }
      Swarming.get(entity)!.state = state;
    }
    for (const index of [...this.entities.keys()])
      if (!present.has(index)) this.dispose(this.remove(index)!);
    this.schedule.run(this.world, 0, frame);
  }

  /** Takes an insect out of the swarm (it falls as a corpse) and returns its model. */
  remove(index: number): THREE.Object3D | undefined {
    const entity = this.entities.get(index);
    if (entity === undefined) return undefined;
    const model = InsectModel.get(entity)!;
    for (const refs of [InsectModel, Swarming, Legs, Wings, FlightCycle] as Refs<unknown>[])
      refs.set(entity, undefined);
    despawn(this.world, entity);
    this.entities.delete(index);
    this.models.delete(index);
    return model;
  }

  private add(
    index: number,
    wave: number,
    profile: InsectProfile,
    state: InsectState,
    now: number,
  ): Entity {
    const { world } = this;
    const model = this.makeModel(profile);
    const entity = spawn(world);
    InsectModel.set(entity, model);
    tag(world, entity, InsectModel);
    Swarming.set(entity, {
      index,
      wave,
      profile,
      state,
      step: model.position.clone().set(0, 0, 0),
      stepSeconds: 0.016,
      lastMoveAt: now - 16,
      placed: false,
    });
    tag(world, entity, Swarming);
    const parts = model.userData;
    const batched = parts.instancedMidge || parts.instancedWalker || parts.instancedFlyer;
    if (parts.instancedWalker) tag(world, entity, profile.dummy ? Treadmill : Strides);
    else if (batched && profile.dummy) tag(world, entity, FacesDirection);
    else tag(world, entity, FacesTravel);
    if (!batched) {
      if (profile.ground) tag(world, entity, Upright);
      if (parts.legs?.length) {
        Legs.set(entity, parts.legs);
        tag(world, entity, Legs);
      }
      if (parts.wings?.length) {
        Wings.set(entity, parts.wings);
        tag(world, entity, Wings);
      }
      if (parts.flight) {
        FlightCycle.set(entity, parts.flight);
        tag(world, entity, FlightCycle);
      }
    }
    if (!profile.dummy) tag(world, entity, HealthBar);
    this.entities.set(index, entity);
    this.models.set(index, model);
    return entity;
  }
}
