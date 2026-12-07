// One InstancedMesh per rigged species: its procedural cycle (src/engine/render/rigged-creature.ts)
// is skinned once on the CPU into a vertex animation texture (positions and
// normals per frame, half floats) that the vertex shader samples per instance
// phase. Hundreds or thousands of animated creatures then cost one draw call
// and no per-instance skeleton. The optional shared clock (`time`) advances
// every instance together (midge wing beat); ground walkers keep time = 0 and
// drive their own phase from the distance they travel.
import type * as THREE from 'three/webgpu';
import type { Three } from '../../common/types.ts';
import { tsl, type Node } from '../../engine/render/gpu-passes.ts';

const TEXTURE_WIDTH = 1024;

/** Skinned cycle frames: positions and normals per frame, per vertex. */
export interface CreatureBake {
  frames: number;
  count: number;
  positions: ArrayLike<number>;
  normals: ArrayLike<number>;
}

/** Vertex animation texture built from a bake. */
export interface CreatureVat {
  texture: THREE.DataTexture;
  frames: number;
  count: number;
  height: number;
  bytes: number;
}

/** The part of a rigged creature (src/engine/render/rigged-creature.ts) the batch uses. */
export interface BatchCreature {
  name: string;
  bake(THREE: Three): CreatureBake;
  bakeSteps(THREE: Three): Generator<unknown, CreatureBake, unknown>;
  geometry(THREE: Three): THREE.BufferGeometry;
  texture(THREE: Three): THREE.Texture | null;
}

export interface PrepareVatOptions {
  yieldControl?: () => Promise<unknown>;
  budgetMs?: number;
}

export interface CreatureBatchOptions {
  name?: string;
  shadows?: boolean;
  vat?: CreatureVat | null;
}

/** Uniform nodes of the vertex animation (each has a typed `.value`). */
interface VatUniforms {
  vatTime: { value: number };
  vatFrames: { value: number };
  vatCount: { value: number };
}

function* vatSteps(THREE: Three, bake: CreatureBake): Generator<undefined, CreatureVat, unknown> {
  const texels = bake.frames * bake.count;
  const height = Math.ceil((2 * texels) / TEXTURE_WIDTH);
  const data = new Uint16Array(TEXTURE_WIDTH * height * 4);
  for (let texel = 0; texel < texels; texel++) {
    for (let axis = 0; axis < 3; axis++) {
      data[texel * 4 + axis] = THREE.DataUtils.toHalfFloat(bake.positions[texel * 3 + axis]);
      data[(texels + texel) * 4 + axis] = THREE.DataUtils.toHalfFloat(
        bake.normals[texel * 3 + axis],
      );
    }
    if ((texel + 1) % 1024 === 0) yield;
  }
  const texture = new THREE.DataTexture(
    data,
    TEXTURE_WIDTH,
    height,
    THREE.RGBAFormat,
    THREE.HalfFloatType,
  );
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return { texture, frames: bake.frames, count: bake.count, height, bytes: data.byteLength };
}

function createVat(THREE: Three, creature: BatchCreature): CreatureVat {
  const steps = vatSteps(THREE, creature.bake(THREE));
  let result: IteratorResult<undefined, CreatureVat>;
  do {
    result = steps.next();
  } while (!result.done);
  return result.value;
}

// Yield tasks, not just microtasks: the browser must be able to paint the loader.
export async function prepareCreatureVat(
  THREE: Three,
  creature: BatchCreature,
  {
    yieldControl = () => new Promise((resolve) => setTimeout(resolve, 0)),
    budgetMs = 4,
  }: PrepareVatOptions = {},
): Promise<CreatureVat> {
  async function drain<Result>(steps: Generator<unknown, Result, unknown>): Promise<Result> {
    let since = performance.now();
    while (true) {
      const result = steps.next();
      if (result.done) return result.value;
      if (performance.now() - since >= budgetMs) {
        await yieldControl();
        since = performance.now();
      }
    }
  }
  await yieldControl();
  const baked = await drain(creature.bakeSteps(THREE));
  await yieldControl();
  return drain(vatSteps(THREE, baked));
}

/**
 * Node material of a batch: position and normal come from the vertex animation texture
 * (frame by instance phase), then go through the instance's own matrix. The instance
 * matrices are read from the interleaved attribute `vatM` (four vec4 columns) because a
 * node material applies the instancing before `positionNode`, which replaces the position.
 */
function vatMaterial(
  THREE: Three,
  vat: CreatureVat,
  uniforms: VatUniforms,
  texture: THREE.Texture | null,
): THREE.MeshStandardNodeMaterial {
  const {
    uniform,
    texture: textureNode,
    attribute,
    int,
    ivec2,
    vec4,
    mat4,
    floor,
    fract,
    mod,
    mix,
    transformNormal,
    transformNormalToView,
  } = tsl(THREE);
  const frames = uniform(vat.frames),
    count = uniform(vat.count),
    time = uniform(0);
  uniforms.vatFrames = frames;
  uniforms.vatCount = count;
  uniforms.vatTime = time;
  const vatTexture = textureNode(vat.texture);
  const vertex = attribute('vatVertex', 'float'),
    phase = attribute('vatPhase', 'float');
  const fetch = (frame: Node, row: number) => {
    const texelIndex = frames.mul(count).mul(row).add(frame.mul(count)).add(vertex);
    const x = mod(texelIndex, TEXTURE_WIDTH),
      y = floor(texelIndex.div(TEXTURE_WIDTH));
    return vatTexture.load(ivec2(int(x), int(y))).xyz;
  };
  const sample = (row: number) => {
    const framePosition = fract(time.add(phase)).mul(frames);
    const frameIndex = floor(framePosition);
    return mix(
      fetch(frameIndex, row),
      fetch(mod(frameIndex.add(1), frames), row),
      framePosition.sub(frameIndex),
    );
  };
  const matrix = mat4(...[0, 1, 2, 3].map((column) => attribute('vatM' + column, 'vec4')));
  const material = new THREE.MeshStandardNodeMaterial({
    map: texture,
    roughness: 0.75,
    side: THREE.DoubleSide,
  });
  material.positionNode = matrix.mul(vec4(sample(0), 1)).xyz;
  material.normalNode = transformNormalToView(transformNormal(sample(1).normalize(), matrix));
  return material;
}

export class CreatureBatch {
  THREE: Three;
  scene: THREE.Object3D;
  creature: BatchCreature;
  name: string;
  capacity: number;
  count: number;
  mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardNodeMaterial> | null;
  vat: CreatureVat;
  geometry: THREE.BufferGeometry;
  uniforms: VatUniforms;
  material: THREE.MeshStandardNodeMaterial;
  shadows: boolean;
  phases?: THREE.InstancedBufferAttribute;
  matrixBuffer?: THREE.InstancedInterleavedBuffer;
  constructor(
    THREE: Three,
    scene: THREE.Object3D,
    creature: BatchCreature,
    { name = creature.name, shadows = false, vat = null }: CreatureBatchOptions = {},
  ) {
    this.THREE = THREE;
    this.scene = scene;
    this.creature = creature;
    this.name = name;
    this.capacity = 0;
    this.count = 0;
    this.mesh = null;
    this.vat = vat || createVat(THREE, creature);
    const source = creature.geometry(THREE);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setIndex(source.index);
    // Position is only read for bounds; the vertex shader fetches the VAT.
    this.geometry.setAttribute('position', source.attributes.position);
    this.geometry.setAttribute('normal', source.attributes.normal);
    this.geometry.setAttribute('uv', source.attributes.uv);
    this.geometry.setAttribute(
      'vatVertex',
      new THREE.BufferAttribute(
        Float32Array.from({ length: this.vat.count }, (_, vertexIndex) => vertexIndex),
        1,
      ),
    );
    this.uniforms = {} as VatUniforms;
    this.material = vatMaterial(THREE, this.vat, this.uniforms, creature.texture(THREE));
    this.shadows = shadows;
  }
  ensure(needed: number): void {
    if (this.capacity >= needed) return;
    let capacity = Math.max(64, this.capacity);
    while (capacity < needed) capacity *= 2;
    if (this.mesh) this.scene.remove(this.mesh);
    this.phases = new this.THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    this.phases.setUsage(this.THREE.DynamicDrawUsage);
    this.geometry.setAttribute('vatPhase', this.phases);
    this.mesh = new this.THREE.InstancedMesh(this.geometry, this.material, capacity);
    this.mesh.name = this.name + '-meshy';
    this.mesh.count = 0;
    this.mesh.instanceMatrix.setUsage(this.THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.shadows;
    // The same instance matrices, as vertex attributes the material reads (see vatMaterial).
    this.matrixBuffer = new this.THREE.InstancedInterleavedBuffer(
      this.mesh.instanceMatrix.array,
      16,
      1,
    );
    this.matrixBuffer.setUsage(this.THREE.DynamicDrawUsage);
    for (let column = 0; column < 4; column++)
      this.geometry.setAttribute(
        'vatM' + column,
        new this.THREE.InterleavedBufferAttribute(this.matrixBuffer, 4, column * 4),
      );
    this.mesh.userData.projectileSolid = false;
    this.scene.add(this.mesh);
    this.capacity = capacity;
  }
  // begin(n) reserves room, add() fills instances in order, end() uploads.
  begin(expected: number): void {
    this.ensure(expected);
    this.count = 0;
  }
  add(matrix: THREE.Matrix4, phase: number): void {
    this.ensure(this.count + 1);
    this.mesh!.setMatrixAt(this.count, matrix);
    this.phases!.array[this.count] = phase;
    this.count++;
  }
  end(time = 0): void {
    if (!this.mesh) return;
    this.mesh.count = this.count;
    this.uniforms.vatTime.value = ((time % 1) + 1) % 1;
    if (this.count) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.matrixBuffer!.needsUpdate = true;
      this.phases!.needsUpdate = true;
    }
  }
  dispose(): void {
    if (this.mesh) this.scene.remove(this.mesh);
    this.mesh = null;
    this.capacity = 0;
    this.count = 0;
    this.material.dispose();
    this.vat.texture.dispose();
  }
}
