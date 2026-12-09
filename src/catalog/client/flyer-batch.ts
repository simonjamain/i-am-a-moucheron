// Rigged Meshy flyers other than the midge (armoured beetle, bee, mosquito), drawn as
// one instanced mesh per species through their baked flight cycle
// (src/mechanics/swarm/creature-batch.view.ts). Gameplay keeps a cheap node proxy per creature,
// without a mesh; the client turns it towards its 3D movement like a midge.
// The wing beat follows the shared clock, each proxy keeps its own loop offset.
// A new flying species needs its model module and one entry below.
import { CreatureBatch, type CreatureVat } from '../../mechanics/swarm/creature-batch.view.ts';
import { Matrix, Quaternion } from '@babylonjs/core/Maths/math.vector.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { orientationOf } from '../../engine/render/scene-nodes.ts';
import {
  BEETLE_CREATURE,
  BEETLE_FLIGHT,
  BEETLE_HIT,
} from '../../elements/creatures/beetle/client/beetle.view.ts';
import { BEE_CREATURE, BEE_FLIGHT, BEE_HIT } from '../../elements/creatures/bee/client/bee.view.ts';
import {
  MOSQUITO_CREATURE,
  MOSQUITO_FLIGHT,
  MOSQUITO_HIT,
} from '../../elements/creatures/mosquito/client/mosquito.view.ts';
import { FLYER_HIT_TOLERANCE } from '../../common/scale.ts';
import { hitUserData } from '../../mechanics/insect-hits/insect-hits.rules.ts';

export const FLYERS = Object.freeze({
  brute: { creature: BEETLE_CREATURE, flight: BEETLE_FLIGHT, hit: BEETLE_HIT },
  guard: { creature: BEE_CREATURE, flight: BEE_FLIGHT, hit: BEE_HIT },
  mosquito: { creature: MOSQUITO_CREATURE, flight: MOSQUITO_FLIGHT, hit: MOSQUITO_HIT },
});

/** Flying species drawn by this batch (every flyer but the midge). */
export type FlyerType = keyof typeof FLYERS;

export class FlyerBatch {
  scene: Scene;
  batches: Partial<Record<FlyerType, CreatureBatch>>;
  matrix = new Matrix();
  constructor(
    scene: Scene,
    {
      shadows = true,
      vats = {},
    }: {
      shadows?: boolean;
      vats?: Partial<Record<FlyerType, CreatureVat | null>>;
    } = {},
  ) {
    this.scene = scene;
    this.batches = {};
    for (const [type, flyer] of Object.entries(FLYERS) as [FlyerType, (typeof FLYERS)[FlyerType]][])
      this.batches[type] = new CreatureBatch(scene, flyer.creature, {
        name: flyer.creature.name + 's',
        shadows,
        vat: vats[type],
      });
  }
  handles(type: string): type is FlyerType {
    return !!FLYERS[type as FlyerType];
  }
  create(type: FlyerType, phase = 0): TransformNode {
    const flyer = FLYERS[type];
    const model = new TransformNode(flyer.creature.name, this.scene);
    model.rotationQuaternion = new Quaternion();
    model.metadata = {
      enemyType: type,
      instancedFlyer: true,
      ...hitUserData(flyer.hit),
      hitTolerance: FLYER_HIT_TOLERANCE,
      phase,
      // Loop offset in [0, 1): neighbours beat out of step.
      loopPhase: (((phase * 0.6180339887) % 1) + 1) % 1,
      wings: [],
      legs: [],
      disposables: [],
    };
    // This node is only an inexpensive logical transform; the batch draws it.
    return model;
  }
  // `now` in ms drives the shared wing-beat clock.
  flush(insects: ReadonlyMap<unknown, TransformNode>, now = 0): void {
    const counts: Record<string, number> = {};
    for (const model of insects.values()) {
      const type = model.metadata?.enemyType;
      if (model.metadata?.instancedFlyer && model.isEnabled())
        counts[type] = (counts[type] || 0) + 1;
    }
    const batches = Object.entries(this.batches) as [FlyerType, CreatureBatch][];
    for (const [type, batch] of batches) batch.begin(counts[type] || 0);
    for (const model of insects.values()) {
      if (!model.metadata?.instancedFlyer || !model.isEnabled()) continue;
      Matrix.ComposeToRef(model.scaling, orientationOf(model), model.position, this.matrix);
      this.batches[model.metadata.enemyType as FlyerType]!.add(
        this.matrix,
        model.metadata.loopPhase,
      );
    }
    for (const [type, batch] of batches) batch.end(now / 1000 / FLYERS[type].flight.loop);
  }
  dispose(): void {
    for (const batch of Object.values(this.batches)) batch.dispose();
    this.batches = {};
  }
}
