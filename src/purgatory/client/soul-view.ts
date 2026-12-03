// The souls of Saint Pierre's queue on a client, as entities of an ECS world (docs/ecs.md): one
// per body of the arena (players' walkers and insects; Saint Pierre and the guard walk as
// themselves). What a soul is decides its systems: a walker is posed by its stride, an insect
// hovers in the queue. Inside the purgatory the souls ease towards the simulated arena
// (`inside`); watched from outside they take the snapshot's places (`watched`).
import type * as THREE from 'three/webgpu';
import type { XYZ } from '../../common/types.ts';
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

/** A body of the purgatory's arena (src/purgatory/purgatory-queue.ts). */
export interface ArenaBody {
  id: number;
  kind: string;
  entity?: string | null;
  enemyType?: string;
  x: number;
  z: number;
  y?: number | null;
  vy?: number;
  face?: number;
  grounded?: boolean;
  gone?: boolean;
  health?: number;
  maxHealth?: number;
}

export const SoulModel = new Refs<THREE.Object3D>();
export const SoulBody = new Refs<ArenaBody>();
/** A player's walker. */
export const Walker = defineTag('Walker');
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
  place(body: ArenaBody, lift?: number): XYZ;
  floorY: number;
  hoverY: number;
  /** Purgatory units in world units. */
  unit: number;
  /** Queue places beyond this depth stand still (the animated ones are those in view). */
  animatedDepth: number;
  poseWalker(
    model: THREE.Object3D,
    body: ArenaBody,
    deltaSeconds: number,
    fall?: { falling: boolean; vy: number },
  ): number;
  walkerSteps(body: ArenaBody, speed: number, at: XYZ, key: string): void;
  insectSpeed(body: ArenaBody): number;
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
  readonly world: GameWorld = createGameWorld(1024);
  /** Models by arena body id. */
  readonly models = new Map<number, THREE.Object3D>();
  private readonly entities = new Map<number, Entity>();
  private readonly inside: Schedule<SoulFrame>;
  private readonly watched: Schedule<SoulFrame>;
  private readonly makeModel: (body: ArenaBody) => THREE.Object3D;
  private readonly dispose: (model: THREE.Object3D) => void;

  constructor(
    makeModel: (body: ArenaBody) => THREE.Object3D,
    dispose: (model: THREE.Object3D) => void,
  ) {
    this.makeModel = makeModel;
    this.dispose = dispose;
    const healthBars =
      (seconds: (frame: SoulFrame) => number) =>
      (world: GameWorld, _dt: number, frame: SoulFrame) => {
        for (const slot of slots(world, [QueuedInsect, SoulBody, SoulModel])) {
          const body = SoulBody.get(slot)!;
          frame.soulStatus.update(
            body.id,
            SoulModel.get(slot)!,
            body.health ?? 0,
            body.maxHealth || 100,
            frame.camera,
            seconds(frame),
          );
        }
      };
    this.inside = new Schedule<SoulFrame>()
      .add('sync', (world, deltaSeconds, frame) => {
        for (const slot of slots(world, [SoulBody, SoulModel])) {
          const model = SoulModel.get(slot)!;
          const at = frame.place(SoulBody.get(slot)!);
          model.position.x += (at.x - model.position.x) * ease(20, deltaSeconds);
          model.position.z += (at.z - model.position.z) * ease(20, deltaSeconds);
        }
      })
      .add('sync', (world, deltaSeconds, frame) => {
        for (const slot of slots(world, [Walker, SoulBody, SoulModel])) {
          const model = SoulModel.get(slot)!;
          const body = SoulBody.get(slot)!;
          const floor = body.y ?? frame.floorY;
          model.position.y += (floor - model.position.y) * ease(30, deltaSeconds);
        }
        // A jump keeps its apex: our own height is simulated every frame, not eased.
        for (const slot of slots(world, [OwnSoul, SoulBody, SoulModel]))
          SoulModel.get(slot)!.position.y = SoulBody.get(slot)!.y ?? frame.floorY;
      })
      .add('render', (world, deltaSeconds, frame) => {
        for (const slot of slots(world, [Walker, SoulBody, SoulModel])) {
          const body = SoulBody.get(slot)!;
          const speed = frame.poseWalker(SoulModel.get(slot)!, body, deltaSeconds, {
            falling: body.grounded === false,
            vy: (body.vy || 0) / frame.mapRatio,
          });
          if (body.grounded !== false)
            frame.walkerSteps(body, speed, frame.place(body, 0.1), 'step:' + body.id);
        }
      })
      .add('render', (world, deltaSeconds, frame) => {
        for (const slot of slots(world, [QueuedInsect, SoulBody, SoulModel])) {
          const body = SoulBody.get(slot)!;
          const model = SoulModel.get(slot)!;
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
      .add('sync', (world, _dt, frame) => {
        for (const slot of slots(world, [SoulBody, SoulModel]))
          SoulModel.get(slot)!.position.copy(frame.place(SoulBody.get(slot)!));
        for (const slot of slots(world, [Walker, SoulBody, SoulModel]))
          SoulModel.get(slot)!.position.y = SoulBody.get(slot)!.y ?? frame.floorY;
        for (const slot of slots(world, [QueuedInsect, SoulModel]))
          SoulModel.get(slot)!.position.y = frame.hoverY;
      })
      .add('render', (world, deltaSeconds, frame) => {
        for (const slot of slots(world, [Walker, SoulBody, SoulModel]))
          frame.poseWalker(SoulModel.get(slot)!, SoulBody.get(slot)!, deltaSeconds);
        for (const slot of slots(world, [QueuedInsect, SoulBody, SoulModel]))
          SoulModel.get(slot)!.userData.animate?.(deltaSeconds, {
            speed: frame.insectSpeed(SoulBody.get(slot)!),
          });
      })
      .add(
        'render',
        healthBars(() => performance.now() / 1000),
      );
  }

  /**
   * Brings the souls in line with the arena's `bodies` (those `shown` accepts) and runs the
   * systems of the place the player watches them from. `localId` owns its walker.
   */
  update(
    bodies: readonly ArenaBody[],
    shown: (body: ArenaBody) => boolean,
    localId: string,
    from: 'inside' | 'watched',
    deltaSeconds: number,
    frame: SoulFrame,
  ): void {
    const present = new Set<number>();
    for (const body of bodies) {
      if (!shown(body)) continue;
      present.add(body.id);
      let entity = this.entities.get(body.id);
      if (entity === undefined) {
        entity = this.add(body, localId);
        const model = SoulModel.get(entity)!;
        model.position.copy(frame.place(body));
        model.rotation.y = from === 'watched' ? body.face || 0 : model.rotation.y;
      }
      SoulBody.set(entity, body);
    }
    for (const [id, entity] of [...this.entities])
      if (!present.has(id)) {
        this.dispose(SoulModel.get(entity)!);
        SoulModel.set(entity, undefined);
        SoulBody.set(entity, undefined);
        despawn(this.world, entity);
        this.entities.delete(id);
        this.models.delete(id);
      }
    (from === 'inside' ? this.inside : this.watched).run(this.world, deltaSeconds, frame);
  }

  private add(body: ArenaBody, localId: string): Entity {
    const { world } = this;
    const model = this.makeModel(body);
    const entity = spawn(world);
    SoulModel.set(entity, model);
    tag(world, entity, SoulModel);
    SoulBody.set(entity, body);
    tag(world, entity, SoulBody);
    if (body.kind === 'player') {
      tag(world, entity, Walker);
      if (body.entity === localId) tag(world, entity, OwnSoul);
    } else tag(world, entity, QueuedInsect);
    this.entities.set(body.id, entity);
    this.models.set(body.id, model);
    return entity;
  }
}
