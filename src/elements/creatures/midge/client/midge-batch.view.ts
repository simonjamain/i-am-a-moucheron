// Midges are drawn in one batch, with cheap node proxies for gameplay; proxies
// carry no mesh so thousands of midges share a single draw call.
// Every midge uses the rigged Meshy model through a vertex animation texture
// (src/mechanics/swarm/creature-batch.view.ts, cycle in src/elements/creatures/midge/client/midge.view.ts), whatever its distance: there
// is deliberately no level of detail. A future one will be uniform for all creatures.
import { MIDGE_HIT_TOLERANCE, MIDGE_SPHERE_RADIUS } from '../../../../common/scale.ts';
import { MIDGE_CREATURE, MIDGE_FLIGHT } from './midge.view.ts';
import {
  CreatureBatch,
  type CreatureVat,
} from '../../../../mechanics/swarm/creature-batch.view.ts';
import { Matrix, Quaternion } from '@babylonjs/core/Maths/math.vector.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { orientationOf } from '../../../../engine/render/scene-nodes.ts';

export class MidgeBatch {
  scene: Scene;
  detail: CreatureBatch;
  root = new Matrix();
  constructor(scene: Scene, { vat = null }: { vat?: CreatureVat | null } = {}) {
    this.scene = scene;
    this.detail = new CreatureBatch(scene, MIDGE_CREATURE, { name: 'moucherons', vat });
  }
  create(phase = 0): TransformNode {
    const model = new TransformNode('moucheron', this.scene);
    model.rotationQuaternion = new Quaternion();
    model.metadata = {
      enemyType: 'midge',
      instancedMidge: true,
      sphereRadius: MIDGE_SPHERE_RADIUS,
      // Loop offset in [0, 1): each midge beats out of step with its neighbours.
      phase,
      loopPhase: (((phase * 0.6180339887) % 1) + 1) % 1,
      hitTolerance: MIDGE_HIT_TOLERANCE,
      wings: [],
      legs: [],
      disposables: [],
    };
    // This node is only an inexpensive logical transform; the batch draws it.
    return model;
  }
  // `now` in ms: the shared animation clock.
  flush(insects: ReadonlyMap<unknown, TransformNode>, now = 0): void {
    let count = 0;
    for (const model of insects.values())
      if (model.metadata?.instancedMidge && model.isEnabled()) count++;
    const detail = this.detail,
      root = this.root;
    detail.begin(count);
    for (const model of insects.values()) {
      if (!model.metadata?.instancedMidge || !model.isEnabled()) continue;
      Matrix.ComposeToRef(model.scaling, orientationOf(model), model.position, root);
      detail.add(root, model.metadata.loopPhase ?? 0);
    }
    detail.end(now / 1000 / MIDGE_FLIGHT.loop);
  }
  dispose(): void {
    this.detail.dispose();
  }
}
