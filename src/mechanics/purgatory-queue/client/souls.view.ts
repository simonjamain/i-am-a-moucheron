// The souls of Saint Pierre's queue on a client (docs/ecs.md): the purgatory's walkers of the
// client's world (src/mechanics/walking/walk-arena.components.ts) get a model while they are shown. What a soul is
// decides its systems: a walker is posed by its stride, an insect hovers in the queue. Inside the
// purgatory the souls ease towards the simulated arena (`inside`); watched from outside they take
// the snapshot's places (`watched`).
import { Model } from '../../../engine/render/model-component.ts';
import type * as THREE from 'three/webgpu';
import type { XYZ } from '../../../common/types.ts';
import {
  Schedule,
  alive,
  defineTag,
  detach,
  slots,
  tag,
  type Entity,
  type GameWorld,
} from '../../../engine/ecs/ecs.ts';
import {
  InPurgatory,
  Walker,
  walkersOf,
  type WalkBody,
} from '../../walking/walk-arena.components.ts';
import type { InsectModels } from '../../../catalog/client/insect-models.ts';

/** A player's soul, walking. */
export const WalkingSoul = defineTag('WalkingSoul');
/** This client's own walker: simulated every frame, its height is never eased. */
export const OwnSoul = defineTag('OwnSoul');
/** An insect's soul, hovering in the queue with its health over it. */
export const QueuedInsect = defineTag('QueuedInsect');

/** What the souls' systems read from the game. */
export interface SoulFrame {
  /** ms clock of the frame. */
  now: number;
  camera: THREE.Camera;
  /** The arena's place of a body in the world, `lift` units above its floor. */
  place(body: WalkBody, lift?: number): XYZ;
  floorY: number;
  hoverY: number;
  /** Purgatory units in world units. */
  unit: number;
  /** Queue places beyond this depth stand still (the animated ones are those in view). */
  animatedDepth: number;
  poseWalker(
    model: THREE.Object3D,
    body: WalkBody,
    deltaSeconds: number,
    fall?: { falling: boolean; vy: number },
  ): number;
  walkerSteps(body: WalkBody, speed: number, at: XYZ, key: string): void;
  insectSpeed(body: WalkBody): number;
  /** Map units in metres (a walker's vertical speed). */
  mapRatio: number;
  soulStatus: {
    update(
      id: number,
      model: THREE.Object3D,
      hp: number,
      maxHp: number,
      camera: THREE.Camera,
      seconds: number,
    ): void;
    keep(ids: Set<number>): void;
  };
}

const ease = (rate: number, deltaSeconds: number) => 1 - Math.exp(-rate * deltaSeconds);

export class SoulView {
  /** The client's world (shared with the vehicles and the swarm). */
  readonly world: GameWorld;
  /** Models by arena body id. */
  readonly models = new Map<number, THREE.Object3D>();
  /** Walkers shown, by arena body id. */
  private readonly entities = new Map<number, Entity>();
  private readonly inside: Schedule<SoulFrame>;
  private readonly watched: Schedule<SoulFrame>;
  private readonly makeModel: (body: WalkBody) => THREE.Object3D;
  private readonly dispose: (model: THREE.Object3D) => void;

  constructor(
    world: GameWorld,
    makeModel: (body: WalkBody) => THREE.Object3D,
    dispose: (model: THREE.Object3D) => void,
  ) {
    this.world = world;
    this.makeModel = makeModel;
    this.dispose = dispose;
    const healthBars =
      (seconds: (frame: SoulFrame) => number) =>
      (world: GameWorld, _deltaSeconds: number, frame: SoulFrame) => {
        for (const slot of slots(world, [QueuedInsect, Walker, Model])) {
          const body = Walker.get(slot)!;
          frame.soulStatus.update(
            body.id,
            Model.get(slot)!,
            body.health,
            body.maxHealth || 100,
            frame.camera,
            seconds(frame),
          );
        }
      };
    this.inside = new Schedule<SoulFrame>()
      .add('sync', (world, deltaSeconds, frame) => {
        for (const slot of slots(world, [Walker, InPurgatory, Model])) {
          const model = Model.get(slot)!;
          const at = frame.place(Walker.get(slot)!);
          model.position.x += (at.x - model.position.x) * ease(20, deltaSeconds);
          model.position.z += (at.z - model.position.z) * ease(20, deltaSeconds);
        }
      })
      .add('sync', (world, deltaSeconds, frame) => {
        for (const slot of slots(world, [WalkingSoul, Walker, Model])) {
          const model = Model.get(slot)!;
          const body = Walker.get(slot)!;
          model.position.y += (body.y - model.position.y) * ease(30, deltaSeconds);
        }
        // A jump keeps its apex: our own height is simulated every frame, not eased.
        for (const slot of slots(world, [OwnSoul, Walker, Model]))
          Model.get(slot)!.position.y = Walker.get(slot)!.y;
      })
      .add('render', (world, deltaSeconds, frame) => {
        for (const slot of slots(world, [WalkingSoul, Walker, Model])) {
          const body = Walker.get(slot)!;
          const speed = frame.poseWalker(Model.get(slot)!, body, deltaSeconds, {
            falling: !body.grounded,
            vy: body.vy / frame.mapRatio,
          });
          if (body.grounded)
            frame.walkerSteps(body, speed, frame.place(body, 0.1), 'step:' + body.id);
        }
      })
      .add('render', (world, deltaSeconds, frame) => {
        for (const slot of slots(world, [QueuedInsect, Walker, Model])) {
          const body = Walker.get(slot)!;
          const model = Model.get(slot)!;
          model.rotation.x = Math.sin(frame.now * 0.009 + body.id) * 0.06;
          model.position.y =
            frame.hoverY + Math.sin(frame.now * 0.008 + body.id) * 0.08 * frame.unit;
          if (body.z < frame.animatedDepth)
            model.userData.animate?.(deltaSeconds, { speed: frame.insectSpeed(body) });
        }
      })
      .add(
        'render',
        healthBars((frame) => frame.now / 1000),
      );
    this.watched = new Schedule<SoulFrame>()
      .add('sync', (world, _deltaSeconds, frame) => {
        for (const slot of slots(world, [Walker, InPurgatory, Model]))
          Model.get(slot)!.position.copy(frame.place(Walker.get(slot)!));
        for (const slot of slots(world, [WalkingSoul, Walker, Model]))
          Model.get(slot)!.position.y = Walker.get(slot)!.y;
        for (const slot of slots(world, [QueuedInsect, Model]))
          Model.get(slot)!.position.y = frame.hoverY;
      })
      .add('render', (world, deltaSeconds, frame) => {
        for (const slot of slots(world, [WalkingSoul, Walker, Model]))
          frame.poseWalker(Model.get(slot)!, Walker.get(slot)!, deltaSeconds);
        for (const slot of slots(world, [QueuedInsect, Walker, Model]))
          Model.get(slot)!.userData.animate?.(deltaSeconds, {
            speed: frame.insectSpeed(Walker.get(slot)!),
          });
      })
      .add(
        'render',
        healthBars(() => performance.now() / 1000),
      );
  }

  /**
   * Gives a model to the purgatory's walkers that `shown` accepts (and takes it from the others),
   * and runs the systems of the place the player watches them from. `localId` owns its walker.
   */
  update(
    shown: (body: WalkBody) => boolean,
    localId: string,
    from: 'inside' | 'watched',
    deltaSeconds: number,
    frame: SoulFrame,
  ): void {
    const present = new Set<number>();
    for (const body of walkersOf(this.world, InPurgatory)) {
      if (!shown(body)) continue;
      present.add(body.id);
      if (this.entities.get(body.id) === body.walker) continue;
      this.remove(body.id);
      const model = this.add(body, localId);
      model.position.copy(frame.place(body));
      if (from === 'watched') model.rotation.y = body.face;
    }
    for (const id of [...this.entities.keys()]) if (!present.has(id)) this.remove(id);
    (from === 'inside' ? this.inside : this.watched).run(this.world, deltaSeconds, frame);
  }

  private add(body: WalkBody, localId: string): THREE.Object3D {
    const { world } = this;
    const model = this.makeModel(body);
    Model.set(body.walker, model);
    tag(world, body.walker, Model);
    if (body.kind === 'player') {
      tag(world, body.walker, WalkingSoul);
      if (body.entity === localId) tag(world, body.walker, OwnSoul);
    } else tag(world, body.walker, QueuedInsect);
    this.entities.set(body.id, body.walker);
    this.models.set(body.id, model);
    return model;
  }

  /** The soul `id` loses its model (its walker may already have left the world). */
  private remove(id: number): void {
    const walker = this.entities.get(id),
      model = this.models.get(id);
    if (walker === undefined || !model) return;
    this.dispose(model);
    if (Model.get(walker) === model) Model.set(walker, undefined);
    if (alive(this.world, walker))
      for (const component of [Model, WalkingSoul, OwnSoul, QueuedInsect])
        detach(this.world, walker, component);
    this.entities.delete(id);
    this.models.delete(id);
  }
}

/** Where the souls' models come from: a person on foot for a player, an insect otherwise. */
export interface SoulModels {
  /** The purgatory's scene, where the models are shown. */
  readonly place: THREE.Object3D;
  readonly person: (entity: string) => THREE.Object3D;
  readonly insect: InsectModels['insect'];
}

/** The purgatory's souls, their models added to its scene and disposed when gone. */
export function makeSoulView(world: GameWorld, models: SoulModels) {
  return new SoulView(
    world,
    (body) => {
      const model =
        body.kind === 'player' ? models.person(body.entity!) : models.insect(body.enemyType);
      models.place.add(model);
      return model;
    },
    (model) => {
      models.place.remove(model);
      model.traverse((part) => {
        // The player character's geometry and texture are shared by everyone.
        if (part.userData.meshyShared) return;
        const mesh = part as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
        mesh.geometry?.dispose();
        mesh.material?.map?.dispose();
      });
    },
  );
}
