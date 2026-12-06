// Midges are drawn in one batch, with cheap Object3D proxies for gameplay; proxies
// stay outside the render scene so thousands of midges share a single draw call.
// Every midge uses the rigged Meshy model through a vertex animation texture
// (src/mechanics/swarm/creature-batch.view.ts, cycle in src/elements/creatures/midge/client/midge.view.ts), whatever its distance: there
// is deliberately no level of detail. A future one will be uniform for all creatures.
import { MIDGE_HIT_TOLERANCE, MIDGE_SPHERE_RADIUS } from '../../../../common/scale.ts';
import { MIDGE_CREATURE, MIDGE_FLIGHT } from './midge.view.ts';
import {
  CreatureBatch,
  type CreatureVat,
} from '../../../../mechanics/swarm/creature-batch.view.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../../common/types.ts';

export class MidgeBatch {
  THREE: Three;
  scene: THREE.Object3D;
  enabled: boolean;
  detail: CreatureBatch | null;
  root?: THREE.Matrix4;
  constructor(
    THREE: Three,
    scene: THREE.Object3D,
    { enabled = true, vat = null }: { enabled?: boolean; vat?: CreatureVat | null } = {},
  ) {
    this.THREE = THREE;
    this.scene = scene;
    this.enabled = enabled;
    this.detail = null;
    if (!enabled) return;
    this.root = new THREE.Matrix4();
    this.detail = new CreatureBatch(THREE, scene, MIDGE_CREATURE, { name: 'moucherons', vat });
  }
  create(phase = 0): THREE.Object3D {
    const model = new this.THREE.Object3D();
    model.userData = {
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
    // This object is only an inexpensive logical transform; it never enters the scene.
    return model;
  }
  // `now` in ms: the shared animation clock.
  flush(insects: ReadonlyMap<unknown, THREE.Object3D>, now = 0): void {
    if (!this.enabled) return;
    let count = 0;
    for (const model of insects.values())
      if (model.userData.instancedMidge && model.visible) count++;
    const detail = this.detail!,
      root = this.root!;
    detail.begin(count);
    for (const model of insects.values()) {
      if (!model.userData.instancedMidge || !model.visible) continue;
      root.compose(model.position, model.quaternion, model.scale);
      detail.add(root, model.userData.loopPhase ?? 0);
    }
    detail.end(now / 1000 / MIDGE_FLIGHT.loop);
  }
  dispose(): void {
    this.detail?.dispose();
    this.detail = null;
  }
}
