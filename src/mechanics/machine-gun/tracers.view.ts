import type { Camera } from '@babylonjs/core/Cameras/camera.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Color3 } from '@babylonjs/core/Maths/math.color.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { MAP } from '../../common/scale.ts';
import { type ColorValue, unlitMaterial } from '../../engine/render/materials.ts';
import { untonedColor } from '../../engine/render/renderer.ts';
import { nodeData } from '../../engine/render/scene-nodes.ts';
import { showInstances } from '../../engine/render/geometry.ts';

/** A tracer's state (its node's metadata): its size, kind, colour and pool bookkeeping. */
export interface TracerData {
  length: number;
  width: number;
  shell: boolean;
  /** Linear colour of the luminous core, drawn as it is (not tone-mapped). */
  color: Color3;
  released: boolean;
  /** Gives the tracer back to its pool. */
  dispose(): void;
}
export type Tracer = TransformNode & { metadata: TracerData };
interface TracerBatch {
  halo: Mesh;
  core: Mesh;
  matrices: Float32Array;
  colors: Float32Array;
}
export const TRACER_COLOR = '#ffad32';
export const TRACER_EDGE = '#402315';
const FORWARD = new Vector3(0, 0, 1);
const tracerSize = (shell: boolean) => ({
  length: MAP.metres(shell ? 7 : 11),
  width: MAP.metres(shell ? 0.14 : 0.09),
});

/** The two passes of one kind of tracer, drawn for every tracer of that kind at once. */
function makeBatch(scene: Scene, shell: boolean, limit: number): TracerBatch {
  const { length, width } = tracerSize(shell);
  // Along +Z from the tail to the head at the node's origin.
  const halo = CreateCylinder(
    'tracer-halo',
    { diameterTop: width * 1.8, diameterBottom: width * 1.1, height: length, tessellation: 6 },
    scene,
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.z = -length / 2;
  const core = CreateCylinder(
    'tracer-core',
    {
      diameterTop: width * 1.1,
      diameterBottom: width * 0.6,
      height: length * 0.85,
      tessellation: 5,
    },
    scene,
  );
  core.rotation.x = Math.PI / 2;
  core.position.z = -length * 0.425;
  const haloMaterial = unlitMaterial(scene, 'tracer-halo', { opacity: 0.95, depthWrite: false });
  haloMaterial.albedoColor = untonedColor(TRACER_EDGE);
  halo.material = haloMaterial;
  core.material = unlitMaterial(scene, 'tracer-core', { transparent: true, depthWrite: false });
  const matrices = new Float32Array(limit * 16),
    colors = new Float32Array(limit * 4);
  for (const mesh of [halo, core]) {
    mesh.bakeCurrentTransformIntoVertices();
    mesh.alwaysSelectAsActiveMesh = true;
    nodeData(mesh).projectileSolid = false;
    mesh.thinInstanceSetBuffer('matrix', matrices, 16, false);
    showInstances(mesh, 0);
  }
  core.thinInstanceSetBuffer('color', colors, 4, false);
  // Both passes stay depth-tested and fogged: the dark edge first, then the luminous core.
  halo.alphaIndex = 1000;
  core.alphaIndex = 1001;
  return { halo, core, matrices, colors };
}

// World-space luminous streaks; visibility never changes swept collision rays.
export function updateTracer(root: Tracer, direction: Vector3, camera: Camera): void {
  root.rotationQuaternion ??= new Quaternion();
  Quaternion.FromUnitVectorsToRef(FORWARD, direction, root.rotationQuaternion);
  // A minimum projected width keeps distant small-calibre tracers legible.
  const pixel =
    (2 * Vector3.Distance(root.position, camera.globalPosition) * Math.tan(camera.fov / 2)) /
    Math.max(1, globalThis.innerHeight || 900);
  const scale = Math.max(1, (pixel * 2) / (root.metadata.width * 1.1));
  root.scaling.set(scale, scale, 1);
}

/** The tracers in flight: nodes the game moves, drawn in one batch per kind (light, shell). */
export class TracerPool {
  scene: Scene;
  limit: number;
  batches: Map<boolean, TracerBatch>;
  free: Tracer[];
  all: Set<Tracer>;

  constructor(scene: Scene, limit = 256) {
    this.scene = scene;
    this.limit = limit;
    this.batches = new Map();
    this.free = [];
    this.all = new Set();
  }
  acquire(
    position: Vector3,
    direction: Vector3,
    color: ColorValue | null | undefined = TRACER_COLOR,
    shell = false,
  ): Tracer | null {
    let model = this.free.find((candidate) => candidate.metadata.shell === shell);
    if (model) this.free.splice(this.free.indexOf(model), 1);
    else {
      if (this.all.size >= this.limit) {
        const old = this.free.pop();
        if (!old) return null;
        old.dispose();
        this.all.delete(old);
      }
      const created = new TransformNode('tracer', this.scene) as Tracer;
      created.metadata = {
        ...tracerSize(shell),
        shell,
        color: untonedColor(TRACER_COLOR),
        released: false,
        dispose: () => {
          if (created.metadata.released) return;
          created.metadata.released = true;
          this.free.push(created);
        },
      };
      this.all.add(created);
      model = created;
    }
    if (!this.batches.has(shell)) this.batches.set(shell, makeBatch(this.scene, shell, this.limit));
    model.metadata.released = false;
    model.metadata.color = untonedColor(color ?? TRACER_COLOR);
    model.position.copyFrom(position);
    model.rotationQuaternion ??= new Quaternion();
    Quaternion.FromUnitVectorsToRef(FORWARD, direction, model.rotationQuaternion);
    model.scaling.setAll(1);
    return model;
  }
  // Submit only once after all ballistic substeps, immediately before rendering.
  flush(): void {
    for (const [shell, batch] of this.batches) {
      let count = 0;
      for (const model of this.all) {
        if (model.metadata.released || model.metadata.shell !== shell) continue;
        model.computeWorldMatrix(true).copyToArray(batch.matrices, count * 16);
        const { r, g, b } = model.metadata.color;
        batch.colors.set([r, g, b, 1], count * 4);
        count++;
      }
      for (const mesh of [batch.halo, batch.core]) {
        showInstances(mesh, count);
        mesh.thinInstanceBufferUpdated('matrix');
      }
      batch.core.thinInstanceBufferUpdated('color');
    }
  }
  dispose(): void {
    for (const batch of this.batches.values())
      for (const mesh of [batch.halo, batch.core]) mesh.dispose(false, true);
    this.batches.clear();
    for (const model of this.all) model.dispose();
    this.all.clear();
    this.free = [];
  }
}
