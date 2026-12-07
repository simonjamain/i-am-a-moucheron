// The insects' rigged Meshy models, for what the instanced batches do not draw: corpses,
// purgatory souls and the fallback without WebGL. Living insects are drawn by the batches
// (walker-batch.ts, flyer-batch.ts, midge-batch.view.ts).
import type * as THREE from 'three/webgpu';
import type { Three } from '../../common/types.ts';
import { hitUserData } from '../../mechanics/insect-hits/insect-hits.rules.ts';
import { createMidgeRig } from '../../elements/creatures/midge/client/midge.view.ts';
import { WALKERS, walkerStride, type WalkerType } from './walker-batch.ts';
import { FLYERS, type FlyerType } from './flyer-batch.ts';
import { TAU, type CreatureRig } from '../../engine/render/rigged-creature.ts';
import {
  FLYER_HIT_TOLERANCE,
  MIDGE_HIT_TOLERANCE,
  MIDGE_SPHERE_RADIUS,
} from '../../common/scale.ts';

export type InsectModels = ReturnType<typeof createInsectModels>;

/** Insect models added to `scene`. */
export function createInsectModels(THREE: Three, scene: THREE.Object3D) {
  function insect(type: string = 'midge'): THREE.Group {
    const model = new THREE.Group();
    if ((WALKERS as Record<string, unknown>)[type]) {
      // Rigged Meshy walkers (corpses, purgatory souls, non-WebGL fallback).
      // Living WebGL walkers are drawn by WalkerBatch; hits use the ellipsoid.
      const walker = WALKERS[type as WalkerType];
      const rig = walker.creature.createRig(THREE);
      rig.mesh.castShadow = true;
      model.add(rig.container);
      model.userData = {
        enemyType: type,
        wings: [],
        legs: [],
        hitParts: [],
        disposables: [rig.mesh.material],
        hitTolerance: 1,
        hitEllipsoid: [...walker.hit.radii],
        hitCentre: [...walker.hit.centre],
        walk: rig,
        // Purgatory souls: walk at their physical speed (world units per second).
        animate(deltaSeconds: number, { speed = 0 }: { speed?: number } = {}) {
          if (speed > 1e-6)
            rig.pose(
              rig.phase + (speed * deltaSeconds) / walkerStride(type as WalkerType, model.scale.x),
            );
        },
      };
      scene.add(model);
      return model;
    }
    if ((FLYERS as Record<string, unknown>)[type]) {
      // Rigged Meshy flyers (corpses, purgatory souls, non-WebGL fallback).
      // Living WebGL flyers are drawn by FlyerBatch; hits use the ellipsoid.
      const flyer = FLYERS[type as FlyerType];
      const rig: CreatureRig & { animate?: (milliseconds: number, phase?: number) => CreatureRig } =
        flyer.creature.createRig(THREE);
      rig.mesh.castShadow = true;
      // Flight cycle at time `ms` for a flyer whose roster phase is in radians.
      rig.animate = (milliseconds: number, phase = 0) =>
        rig.pose(milliseconds / 1000 / flyer.flight.loop + phase / TAU);
      model.add(rig.container);
      model.userData = {
        enemyType: type,
        wings: [],
        legs: [],
        hitParts: [],
        disposables: [rig.mesh.material],
        hitTolerance: FLYER_HIT_TOLERANCE,
        ...hitUserData(flyer.hit),
        flight: rig,
        // Purgatory souls keep beating their wings.
        animate(deltaSeconds: number) {
          rig.pose(rig.phase + deltaSeconds / flyer.flight.loop);
        },
      };
      scene.add(model);
      return model;
    }
    // Rigged Meshy midge (corpses, non-WebGL fallback). Living WebGL midges
    // are drawn by MidgeBatch; hits use the sphere, not the mesh.
    const rig = createMidgeRig(THREE);
    rig.mesh.castShadow = true;
    model.add(rig.container);
    model.userData = {
      wings: [],
      legs: [],
      hitParts: [],
      disposables: [rig.mesh.material],
      hitTolerance: MIDGE_HIT_TOLERANCE,
      sphereRadius: MIDGE_SPHERE_RADIUS,
      flight: rig,
    };
    scene.add(model);
    return model;
  }
  return { insect };
}
