// Rigged ground walkers (ant, egg-laying spider, spiderling, cockroach, rat) drawn as one InstancedMesh
// per species through their baked walk cycle (src/mechanics/swarm/creature-batch.view.ts). Gameplay
// keeps a cheap node proxy per creature, without a mesh: its heading
// follows its horizontal movement and its gait phase advances with the
// distance travelled, so feet stay planted whatever the server speed. A
// creature that stops (glue, bait, stall) settles into the nearest planted pose.
import { CreatureBatch, type CreatureVat } from '../../mechanics/swarm/creature-batch.view.ts';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { orientationOf } from '../../engine/render/scene-nodes.ts';
import {
  ANT_CREATURE,
  ANT_BONES,
  ANT_HIT,
  ANT_MODEL,
} from '../../elements/creatures/ant/client/ant.view.ts';
import {
  SPIDER_CREATURE,
  SPIDER_BONES,
  SPIDER_HIT,
  SPIDER_MODEL,
} from '../../elements/creatures/spider/client/spider.view.ts';
import {
  ROACH_CREATURE,
  ROACH_BONES,
  ROACH_HIT,
  ROACH_MODEL,
} from '../../elements/creatures/roach/client/roach.view.ts';
import {
  RAT_CREATURE,
  RAT_BONES,
  RAT_HIT,
  RAT_MODEL,
} from '../../elements/creatures/rat/client/rat.view.ts';
import {
  SPIDERLING_CREATURE,
  SPIDERLING_BONES,
  SPIDERLING_HIT,
  SPIDERLING_MODEL,
} from '../../elements/creatures/spiderling/client/spiderling.view.ts';
import { nearestRest } from '../../mechanics/ground-walk/walker-gait.view.ts';
import { TAU } from '../../engine/render/rigged-creature.ts';

export const WALKERS = Object.freeze({
  ant: { creature: ANT_CREATURE, model: ANT_MODEL, hit: ANT_HIT, bones: ANT_BONES },
  spider: { creature: SPIDER_CREATURE, model: SPIDER_MODEL, hit: SPIDER_HIT, bones: SPIDER_BONES },
  roach: { creature: ROACH_CREATURE, model: ROACH_MODEL, hit: ROACH_HIT, bones: ROACH_BONES },
  spiderling: {
    creature: SPIDERLING_CREATURE,
    model: SPIDERLING_MODEL,
    hit: SPIDERLING_HIT,
    bones: SPIDERLING_BONES,
  },
  // The rat replays its own Meshy walking clip instead of a procedural gait.
  rat: { creature: RAT_CREATURE, model: RAT_MODEL, hit: RAT_HIT, bones: RAT_BONES, clip: true },
});
/** Ground species drawn by this batch (every ground species). */
export type WalkerType = keyof typeof WALKERS;
// Stride of one cycle in world units for a proxy or model scaled by `scale`.
export const walkerStride = (type: WalkerType, scale = 1): number =>
  WALKERS[type].model.stride * WALKERS[type].model.scale * Math.abs(scale);
export const SETTLE_RATE = 6; // 1/s towards the nearest planted pose when stopped

export class WalkerBatch {
  scene: Scene;
  batches: Partial<Record<WalkerType, CreatureBatch>>;
  forward = new Vector3(0, 0, -1);
  heading = new Vector3();
  target = new Quaternion();
  matrix = new Matrix();
  constructor(
    scene: Scene,
    {
      shadows = true,
      vats = {},
    }: {
      shadows?: boolean;
      vats?: Partial<Record<WalkerType, CreatureVat | null>>;
    } = {},
  ) {
    this.scene = scene;
    this.batches = {};
    for (const [type, walker] of Object.entries(WALKERS) as [
      WalkerType,
      (typeof WALKERS)[WalkerType],
    ][])
      this.batches[type] = new CreatureBatch(scene, walker.creature, {
        name: walker.creature.name + 's',
        shadows,
        vat: vats[type],
      });
  }
  handles(type: string): type is WalkerType {
    return !!WALKERS[type as WalkerType];
  }
  create(type: WalkerType, phase = 0): TransformNode {
    const walker = WALKERS[type];
    const model = new TransformNode(walker.creature.name, this.scene);
    model.rotationQuaternion = new Quaternion();
    model.metadata = {
      enemyType: type,
      instancedWalker: true,
      hitEllipsoid: [...walker.hit.radii],
      hitCentre: [...walker.hit.centre],
      hitTolerance: 1,
      phase,
      // Gait phase in [0, 1): neighbours start out of step.
      walkPhase: (((walker.creature.rest + phase / TAU) % 1) + 1) % 1,
      wings: [],
      legs: [],
      disposables: [],
    };
    // This node is only an inexpensive logical transform; the batch draws it.
    return model;
  }
  // Horizontal move (dx, dz) since the previous frame: turn towards it and
  // advance the gait by the distance covered; ease to a planted pose at rest.
  step(model: TransformNode, dx: number, dz: number, deltaSeconds: number): void {
    const data = model.metadata;
    const moved = Math.hypot(dx, dz);
    if (data.hasPosition && moved > 1e-9) {
      this.heading.set(dx, 0, dz).normalize();
      Quaternion.FromUnitVectorsToRef(this.forward, this.heading, this.target);
      const rotation = orientationOf(model);
      Quaternion.SlerpToRef(rotation, this.target, 0.25, rotation);
      const cycles = moved / walkerStride(data.enemyType, model.scaling.x);
      data.walkPhase =
        (data.walkPhase +
          Math.min(cycles, WALKERS[data.enemyType as WalkerType].model.maxRate * deltaSeconds)) %
        1;
    } else if (data.hasPosition) {
      const rest = nearestRest(data.walkPhase);
      data.walkPhase += (rest - data.walkPhase) * Math.min(1, deltaSeconds * SETTLE_RATE);
      data.walkPhase = ((data.walkPhase % 1) + 1) % 1;
    }
  }
  // Debug dummy (debug-enemies.rules.ts): stays put facing its heading on the floor plane, walking
  // in place at `speed` (metres per second) as if it covered that distance.
  treadmill(
    model: TransformNode,
    headingX: number,
    headingZ: number,
    speed: number,
    deltaSeconds: number,
  ): void {
    const data = model.metadata;
    if (Math.hypot(headingX, headingZ) > 1e-9) {
      this.heading.set(headingX, 0, headingZ).normalize();
      Quaternion.FromUnitVectorsToRef(this.forward, this.heading, orientationOf(model));
    }
    const cycles = (speed * deltaSeconds) / walkerStride(data.enemyType, model.scaling.x);
    data.walkPhase =
      (data.walkPhase +
        Math.min(cycles, WALKERS[data.enemyType as WalkerType].model.maxRate * deltaSeconds)) %
      1;
  }
  flush(insects: ReadonlyMap<unknown, TransformNode>): void {
    const counts: Record<string, number> = {};
    for (const model of insects.values()) {
      const type = model.metadata?.enemyType;
      if (model.metadata?.instancedWalker && model.isEnabled())
        counts[type] = (counts[type] || 0) + 1;
    }
    for (const [type, batch] of Object.entries(this.batches) as [WalkerType, CreatureBatch][])
      batch.begin(counts[type] || 0);
    for (const model of insects.values()) {
      if (!model.metadata?.instancedWalker || !model.isEnabled()) continue;
      Matrix.ComposeToRef(model.scaling, orientationOf(model), model.position, this.matrix);
      this.batches[model.metadata.enemyType as WalkerType]!.add(
        this.matrix,
        model.metadata.walkPhase,
      );
    }
    for (const batch of Object.values(this.batches)) batch.end(0);
  }
  dispose(): void {
    for (const batch of Object.values(this.batches)) batch.dispose();
    this.batches = {};
  }
}
