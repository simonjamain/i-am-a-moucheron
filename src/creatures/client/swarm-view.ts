// The swarm on a client, as entities of an ECS world (docs/ecs.md): one entity per insect of
// the wave's roster that is alive, placed each frame where the swarm's shared clock puts it
// (src/mechanics/waves/waves.rules.ts). What its model is decides its systems: batched on the GPU or a scene
// mesh, a walker that strides, a debug dummy that stays put, legs, wings, a flight cycle.
// `models` indexes the models by roster index for impacts, sound, the HUD and the batches.
import type { DebugEnemyKind } from '../../mechanics/waves/waves.rules.ts';
import { Model } from '../../engine/render/model-component.ts';
import type * as THREE from 'three/webgpu';
import {
  Refs,
  Schedule,
  attach,
  defineComponent,
  defineTag,
  despawn,
  slotOf,
  slots,
  spawn,
  tag,
  type Entity,
  type GameWorld,
} from '../../engine/ecs/ecs.ts';
import type { Three } from '../../common/types.ts';
import type { MidgeBatch } from '../../elements/creatures/midge/client/midge-batch.view.ts';
import type { WalkerBatch } from '../../catalog/client/walker-batch.ts';
import type { FlyerBatch } from '../../catalog/client/flyer-batch.ts';
import { insectScale } from '../../mechanics/insect-hits/insect-status.view.ts';
import { INSECT_SCALE } from '../../common/scale.ts';
import type { InsectModels } from '../../catalog/client/insect-models.ts';

/** An insect of the roster, as the wave describes it. */
export interface InsectProfile {
  type: string;
  phase: number;
  hp: number;
  size?: number;
  ground?: boolean;
  /** A debug dummy: where it was placed (truthy) instead of a flight. */
  dummy?: unknown;
  /** Placed by hand in the test room. */
  debug?: DebugEnemyKind;
  travelSpeed?: number;
  speedMps?: number;
}
/** Where the swarm's clock puts an insect this frame, and where it heads. */
export interface InsectState {
  p: number[];
  dir: number[];
}
/**
 * An insect of the swarm: its roster index and wave, and what its systems read of its profile
 * (flight and stride phase, hit points, speed, size of its health bar).
 */
export const Swarming = defineComponent('Swarming', {
  rosterIndex: Uint32Array,
  wave: Uint32Array,
  phase: Float64Array,
  maxHp: Float64Array,
  speed: Float64Array,
  barScale: Float64Array,
});
/** Where the swarm's clock puts it this frame, and where it heads. */
export const SwarmPose = defineComponent('SwarmPose', {
  x: Float64Array,
  y: Float64Array,
  z: Float64Array,
  headingX: Float64Array,
  headingY: Float64Array,
  headingZ: Float64Array,
});
/** Covered since the last frame (`x`, `y`, `z`), over how long (s), since when (ms), placed (1). */
export const SwarmStep = defineComponent('SwarmStep', {
  x: Float64Array,
  y: Float64Array,
  z: Float64Array,
  seconds: Float64Array,
  lastMoveAt: Float64Array,
  placed: Uint8Array,
});
/** The roster entry it was made from: a new type at its index replaces it. */
export const SwarmProfile = new Refs<InsectProfile>();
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
    treadmill(
      model: THREE.Object3D,
      headingX: number,
      headingZ: number,
      speed: number,
      seconds: number,
    ): void;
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
  /** The client's world (shared with the vehicles and the souls). */
  readonly world: GameWorld;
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
    world: GameWorld,
    THREE: Three,
    makeModel: (profile: InsectProfile) => THREE.Object3D,
    dispose: (model: THREE.Object3D) => void,
  ) {
    this.world = world;
    this.makeModel = makeModel;
    this.dispose = dispose;
    const forward = new THREE.Vector3(0, 0, -1);
    const heading = new THREE.Vector3();
    const target = new THREE.Quaternion();
    this.schedule = new Schedule<SwarmFrame>()
      .add('simulate', (world, _seconds, frame) => {
        for (const slot of slots(world, [SwarmPose, SwarmStep, Model])) {
          const model = Model.get(slot)!;
          SwarmStep.x.array[slot] = SwarmPose.x.array[slot] - model.position.x;
          SwarmStep.y.array[slot] = SwarmPose.y.array[slot] - model.position.y;
          SwarmStep.z.array[slot] = SwarmPose.z.array[slot] - model.position.z;
          const stepSeconds = Math.max(0.01, (frame.now - SwarmStep.lastMoveAt.array[slot]) / 1000);
          SwarmStep.seconds.array[slot] = stepSeconds;
          const velocity: THREE.Vector3 = (model.userData.velocity ??= new THREE.Vector3());
          velocity
            .set(SwarmStep.x.array[slot], SwarmStep.y.array[slot], SwarmStep.z.array[slot])
            .divideScalar(stepSeconds);
        }
      })
      .add('simulate', (world) => {
        for (const slot of slots(world, [FacesTravel, SwarmStep, Model])) {
          if (!SwarmStep.placed.array[slot]) continue;
          heading.set(SwarmStep.x.array[slot], SwarmStep.y.array[slot], SwarmStep.z.array[slot]);
          if (heading.lengthSq() <= 1e-12) continue;
          target.setFromUnitVectors(forward, heading.normalize());
          Model.get(slot)!.quaternion.slerp(target, TURN_RATE);
        }
      })
      .add('simulate', (world) => {
        for (const slot of slots(world, [FacesDirection, SwarmPose, Model])) {
          heading
            .set(
              SwarmPose.headingX.array[slot],
              SwarmPose.headingY.array[slot],
              SwarmPose.headingZ.array[slot],
            )
            .normalize();
          Model.get(slot)!.quaternion.setFromUnitVectors(forward, heading);
        }
      })
      .add('simulate', (world, _seconds, frame) => {
        for (const slot of slots(world, [Strides, SwarmStep, Model]))
          frame.walkerBatch.step(
            Model.get(slot)!,
            SwarmStep.x.array[slot],
            SwarmStep.z.array[slot],
            SwarmStep.seconds.array[slot],
          );
      })
      .add('simulate', (world, _seconds, frame) => {
        for (const slot of slots(world, [Treadmill, Swarming, SwarmPose, SwarmStep, Model]))
          frame.walkerBatch.treadmill(
            Model.get(slot)!,
            SwarmPose.headingX.array[slot],
            SwarmPose.headingZ.array[slot],
            Swarming.speed.array[slot],
            SwarmStep.seconds.array[slot],
          );
      })
      .add('sync', (world, _seconds, frame) => {
        for (const slot of slots(world, [SwarmPose, SwarmStep, Model])) {
          Model.get(slot)!.position.set(
            SwarmPose.x.array[slot],
            SwarmPose.y.array[slot],
            SwarmPose.z.array[slot],
          );
          SwarmStep.lastMoveAt.array[slot] = frame.now;
          SwarmStep.placed.array[slot] = 1;
        }
      })
      .add('render', (world) => {
        for (const slot of slots(world, [Upright, Model])) {
          const model = Model.get(slot)!;
          model.rotation.x = 0;
          model.rotation.z = 0;
        }
      })
      .add('render', (world, _seconds, frame) => {
        for (const slot of slots(world, [Legs, Swarming])) {
          const phase = Swarming.phase.array[slot];
          for (const [legIndex, leg] of Legs.get(slot)!.entries())
            leg.rotation.y = Math.sin(frame.now * 0.025 + phase + legIndex) * 0.3;
        }
      })
      .add('render', (world, _seconds, frame) => {
        for (const slot of slots(world, [FlightCycle, Swarming]))
          FlightCycle.get(slot)!.animate(frame.now, Swarming.phase.array[slot]);
      })
      .add('render', (world, _seconds, frame) => {
        for (const slot of slots(world, [Wings, Swarming])) {
          const phase = Swarming.phase.array[slot];
          for (const [wingIndex, wing] of Wings.get(slot)!.entries())
            wing.rotation.z = Math.sin(frame.now * 0.065 + phase) * (wingIndex ? 1 : -1) * 0.65;
        }
      })
      .add('render', (world, _seconds, frame) => {
        const shown = new Set<number>();
        for (const slot of slots(world, [HealthBar, Swarming, Model])) {
          const index = Swarming.rosterIndex.array[slot],
            maxHp = Swarming.maxHp.array[slot];
          shown.add(index);
          frame.insectStatus.update(
            index,
            Model.get(slot)!,
            maxHp - frame.damageOf(index),
            maxHp,
            frame.camera,
            performance.now() / 1000,
            Swarming.barScale.array[slot],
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
      if (
        entity !== undefined &&
        (Swarming.wave.get(entity) !== wave || SwarmProfile.get(entity)!.type !== profile.type)
      ) {
        this.dispose(this.remove(index)!);
        entity = undefined;
      }
      if (entity === undefined) {
        entity = this.add(index, wave, profile, frame);
        onNew(index, Model.get(entity)!, profile);
      }
      const slot = slotOf(entity);
      SwarmPose.x.array[slot] = state.p[0];
      SwarmPose.y.array[slot] = state.p[1];
      SwarmPose.z.array[slot] = state.p[2];
      SwarmPose.headingX.array[slot] = state.dir[0];
      SwarmPose.headingY.array[slot] = state.dir[1];
      SwarmPose.headingZ.array[slot] = state.dir[2];
    }
    for (const index of [...this.entities.keys()])
      if (!present.has(index)) this.dispose(this.remove(index)!);
    this.schedule.run(this.world, 0, frame);
  }

  /** Takes an insect out of the swarm (it falls as a corpse) and returns its model. */
  remove(index: number): THREE.Object3D | undefined {
    const entity = this.entities.get(index);
    if (entity === undefined) return undefined;
    const model = Model.get(entity)!;
    for (const refs of [Model, SwarmProfile, Legs, Wings, FlightCycle] as Refs<unknown>[])
      refs.set(entity, undefined);
    despawn(this.world, entity);
    this.entities.delete(index);
    this.models.delete(index);
    return model;
  }

  private add(index: number, wave: number, profile: InsectProfile, frame: SwarmFrame): Entity {
    const { world } = this;
    const model = this.makeModel(profile);
    const entity = spawn(world);
    Model.set(entity, model);
    tag(world, entity, Model);
    attach(world, entity, Swarming, {
      rosterIndex: index,
      wave,
      phase: profile.phase,
      maxHp: profile.hp,
      speed: profile.travelSpeed || profile.speedMps || 0,
      barScale: frame.barScale(profile),
    });
    attach(world, entity, SwarmPose);
    attach(world, entity, SwarmStep, { seconds: 0.016, lastMoveAt: frame.now - 16 });
    SwarmProfile.set(entity, profile);
    tag(world, entity, SwarmProfile);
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

/** Where the swarm's insect models come from: shared batches when they can draw the species. */
export interface SwarmModels {
  readonly scene: THREE.Scene;
  readonly midgeBatch: MidgeBatch;
  readonly walkerBatch: WalkerBatch;
  readonly flyerBatch: FlyerBatch;
  /** A standalone model, for a species no batch draws. */
  readonly insect: InsectModels['insect'];
}

/** The client's swarm, its models taken from the batches and given back to them. */
export function makeSwarmView(world: GameWorld, THREE: Three, models: SwarmModels) {
  return new SwarmView(
    world,
    THREE,
    (profile) => {
      const model =
        profile.type === 'midge' && models.midgeBatch.enabled
          ? models.midgeBatch.create(profile.phase)
          : models.walkerBatch.enabled && models.walkerBatch.handles(profile.type)
            ? models.walkerBatch.create(profile.type, profile.phase)
            : models.flyerBatch.handles(profile.type)
              ? models.flyerBatch.create(profile.type, profile.phase)
              : models.insect(profile.type);
      model.userData.enemyType = profile.type;
      model.scale.setScalar(insectScale(profile.type, INSECT_SCALE, profile.size));
      return model;
    },
    (model) => {
      models.scene.remove(model);
      model.traverse((part) => (part as THREE.Mesh).geometry?.dispose());
      for (const material of model.userData.disposables || []) material.dispose();
    },
  );
}
