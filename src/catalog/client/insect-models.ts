// The insects' rigged Meshy models, for what the instanced batches do not draw: corpses,
// purgatory souls. Living insects are drawn by the batches
// (walker-batch.ts, flyer-batch.ts, midge-batch.view.ts).
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { group } from '../../engine/render/scene-nodes.ts';
import { castShadow } from '../../engine/render/shadows.ts';
import { hitUserData } from '../../mechanics/insect-hits/insect-hits.rules.ts';
import {
  createMidgeRig,
  createStillMidge,
} from '../../elements/creatures/midge/client/midge.view.ts';
import { WALKERS, walkerStride, type WalkerType } from './walker-batch.ts';
import { FLYERS, type FlyerType } from './flyer-batch.ts';
import { TAU, type CreatureRig, type StillCreature } from '../../engine/render/rigged-creature.ts';

/** A species whose still copies can be made. */
type StillSource = { createStill(scene: Scene): StillCreature };
import {
  FLYER_HIT_TOLERANCE,
  MIDGE_HIT_TOLERANCE,
  MIDGE_SPHERE_RADIUS,
} from '../../common/scale.ts';

export type InsectModels = ReturnType<typeof createInsectModels>;

/** Insect models in `scene` (their rigs share the species' material). */
export function createInsectModels(scene: Scene) {
  /**
   * An insect's model. `still`: a copy in the resting pose that never moves its limbs (a soul far
   * down the purgatory's queue), far cheaper than a rig (rigged-creature.ts createStill).
   */
  function insect(type: string = 'midge', still = false): TransformNode {
    const model = group(type, scene);
    if (still) {
      const species =
        (WALKERS as Record<string, { creature: StillSource } | undefined>)[type] ??
        (FLYERS as Record<string, { creature: StillSource } | undefined>)[type];
      const copy = species ? species.creature.createStill(scene) : createStillMidge(scene);
      castShadow(copy.mesh, true, false);
      copy.container.parent = model;
      model.metadata = { enemyType: type };
      return model;
    }
    if ((WALKERS as Record<string, unknown>)[type]) {
      // Rigged Meshy walkers (corpses, purgatory souls).
      // Living walkers are drawn by WalkerBatch; hits use the ellipsoid.
      const walker = WALKERS[type as WalkerType];
      const rig = walker.creature.createRig(scene);
      castShadow(rig.mesh, true, false);
      rig.container.parent = model;
      model.metadata = {
        enemyType: type,
        hitTolerance: 1,
        hitEllipsoid: [...walker.hit.radii],
        hitCentre: [...walker.hit.centre],
        walk: rig,
        // Purgatory souls: walk at their physical speed (world units per second).
        animate(deltaSeconds: number, { speed = 0 }: { speed?: number } = {}) {
          if (speed > 1e-6)
            rig.pose(
              rig.phase +
                (speed * deltaSeconds) / walkerStride(type as WalkerType, model.scaling.x),
            );
          // Standing in the queue: the skeleton is not computed again until the next step.
          else rig.still();
        },
      };
      return model;
    }
    if ((FLYERS as Record<string, unknown>)[type]) {
      // Rigged Meshy flyers (corpses, purgatory souls).
      // Living flyers are drawn by FlyerBatch; hits use the ellipsoid.
      const flyer = FLYERS[type as FlyerType];
      const rig: CreatureRig & { animate?: (milliseconds: number, phase?: number) => CreatureRig } =
        flyer.creature.createRig(scene);
      castShadow(rig.mesh, true, false);
      // Flight cycle at time `ms` for a flyer whose roster phase is in radians.
      rig.animate = (milliseconds: number, phase = 0) =>
        rig.pose(milliseconds / 1000 / flyer.flight.loop + phase / TAU);
      rig.container.parent = model;
      model.metadata = {
        enemyType: type,
        hitTolerance: FLYER_HIT_TOLERANCE,
        ...hitUserData(flyer.hit),
        flight: rig,
        // Purgatory souls keep beating their wings.
        animate(deltaSeconds: number) {
          rig.pose(rig.phase + deltaSeconds / flyer.flight.loop);
        },
      };
      return model;
    }
    // Rigged Meshy midge (corpses). Living midges
    // are drawn by MidgeBatch; hits use the sphere, not the mesh.
    const rig = createMidgeRig(scene);
    castShadow(rig.mesh, true, false);
    rig.container.parent = model;
    model.metadata = {
      hitTolerance: MIDGE_HIT_TOLERANCE,
      sphereRadius: MIDGE_SPHERE_RADIUS,
      flight: rig,
    };
    return model;
  }
  return { insect };
}
