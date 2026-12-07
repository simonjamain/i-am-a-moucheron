// Where the swarm's insect models come from: the shared batch that draws each species, else a
// standalone model.
import type * as THREE from 'three/webgpu';
import type { GameWorld } from '../../engine/ecs/ecs.ts';
import type { Three } from '../../common/types.ts';
import type { MidgeBatch } from '../../elements/creatures/midge/client/midge-batch.view.ts';
import type { WalkerBatch } from './walker-batch.ts';
import type { FlyerBatch } from './flyer-batch.ts';
import type { InsectModels } from './insect-models.ts';
import { SwarmView } from '../../mechanics/swarm/client/swarm.view.ts';
import { insectScale } from '../../mechanics/insect-hits/insect-status.view.ts';
import { INSECT_SCALE } from '../../common/scale.ts';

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
