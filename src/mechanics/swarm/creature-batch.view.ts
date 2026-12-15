// One instanced mesh per rigged species: its procedural cycle (src/engine/render/rigged-creature.ts)
// is skinned once on the CPU into a vertex animation texture (positions and
// normals per frame, half floats) that the vertex shader samples per instance
// phase. Hundreds or thousands of animated creatures then cost one draw call
// and no per-instance skeleton. The optional shared clock (`time`) advances
// every instance together (midge wing beat); ground walkers keep time = 0 and
// drive their own phase from the distance they travel.
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase.js';
import { ShadowDepthWrapper } from '@babylonjs/core/Materials/shadowDepthWrapper.js';
import { ToHalfFloat } from '@babylonjs/core/Misc/textureTools.js';
import type { Matrix } from '@babylonjs/core/Maths/math.vector.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Material } from '@babylonjs/core/Materials/material.js';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { CreatureArrays } from '../../engine/render/rigged-creature.ts';
import { meshFromArrays, showInstances } from '../../engine/render/geometry.ts';
import { litMaterial } from '../../engine/render/materials.ts';
import { castShadow } from '../../engine/render/shadows.ts';

const TEXTURE_WIDTH = 1024;

/** Skinned cycle frames: positions and normals per frame, per vertex. */
export interface CreatureBake {
  frames: number;
  count: number;
  positions: ArrayLike<number>;
  normals: ArrayLike<number>;
}

/** Vertex animation texels built from a bake (half floats, RGBA), uploaded per scene. */
export interface CreatureVat {
  data: Uint16Array;
  frames: number;
  count: number;
  height: number;
  bytes: number;
}

/** The part of a rigged creature (src/engine/render/rigged-creature.ts) the batch uses. */
export interface BatchCreature {
  name: string;
  bake(scene: Scene): CreatureBake;
  bakeSteps(scene: Scene): Generator<unknown, CreatureBake, unknown>;
  arrays(): CreatureArrays;
  texture(scene: Scene): Texture | null;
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

function* vatSteps(bake: CreatureBake): Generator<undefined, CreatureVat, unknown> {
  const texels = bake.frames * bake.count;
  const height = Math.ceil((2 * texels) / TEXTURE_WIDTH);
  const data = new Uint16Array(TEXTURE_WIDTH * height * 4);
  for (let texel = 0; texel < texels; texel++) {
    for (let axis = 0; axis < 3; axis++) {
      data[texel * 4 + axis] = ToHalfFloat(bake.positions[texel * 3 + axis]);
      data[(texels + texel) * 4 + axis] = ToHalfFloat(bake.normals[texel * 3 + axis]);
    }
    if ((texel + 1) % 1024 === 0) yield;
  }
  return { data, frames: bake.frames, count: bake.count, height, bytes: data.byteLength };
}

function createVat(scene: Scene, creature: BatchCreature): CreatureVat {
  const steps = vatSteps(creature.bake(scene));
  let result: IteratorResult<undefined, CreatureVat>;
  do {
    result = steps.next();
  } while (!result.done);
  return result.value;
}

// Yield tasks, not just microtasks: the browser must be able to paint the loader.
export async function prepareCreatureVat(
  scene: Scene,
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
  const baked = await drain(creature.bakeSteps(scene));
  await yieldControl();
  return drain(vatSteps(baked));
}

/**
 * The vertex animation on a lit material: position and normal come from the texture (frame by
 * instance phase) before the instance's matrix places them, so lighting, fog and shadows see
 * the animated creature.
 */
class VertexAnimation extends MaterialPluginBase {
  time = 0;
  private readonly vat: CreatureVat;
  private readonly texture: RawTexture;
  constructor(material: Material, vat: CreatureVat, texture: RawTexture) {
    super(material, 'VertexAnimation', 200, { VERTEX_ANIMATION: false });
    this.vat = vat;
    this.texture = texture;
    this._enable(true);
  }
  override prepareDefines(defines: Record<string, unknown>): void {
    defines.VERTEX_ANIMATION = true;
  }
  override getClassName(): string {
    return 'VertexAnimation';
  }
  override getAttributes(attributes: string[]): void {
    attributes.push('vatVertex', 'vatPhase');
  }
  override getSamplers(samplers: string[]): void {
    samplers.push('vatTexture');
  }
  override getUniforms() {
    return {
      ubo: [
        { name: 'vatTime', size: 1, type: 'float' },
        { name: 'vatFrames', size: 1, type: 'float' },
        { name: 'vatCount', size: 1, type: 'float' },
      ],
      // Without uniform buffers (refused by some browsers and GPUs), Babylon declares each
      // uniform from this text instead of the `ubo` list above.
      vertex: `#ifdef VERTEX_ANIMATION
uniform float vatTime;
uniform float vatFrames;
uniform float vatCount;
#endif`,
    };
  }
  override bindForSubMesh(uniformBuffer: UniformBuffer): void {
    uniformBuffer.updateFloat('vatTime', this.time);
    uniformBuffer.updateFloat('vatFrames', this.vat.frames);
    uniformBuffer.updateFloat('vatCount', this.vat.count);
    uniformBuffer.setTexture('vatTexture', this.texture);
  }
  override getCustomCode(shaderType: string): Record<string, string> | null {
    if (shaderType !== 'vertex') return null;
    return {
      CUSTOM_VERTEX_DEFINITIONS: `
        attribute float vatVertex;
        attribute float vatPhase;
        uniform sampler2D vatTexture;
        vec3 vatFetch(float frame, float row) {
          float texel = vatFrames * vatCount * row + frame * vatCount + vatVertex;
          return texelFetch(vatTexture, ivec2(int(mod(texel, ${TEXTURE_WIDTH}.0)), int(floor(texel / ${TEXTURE_WIDTH}.0))), 0).xyz;
        }
        vec3 vatSample(float row) {
          float framePosition = fract(vatTime + vatPhase) * vatFrames;
          float frameIndex = floor(framePosition);
          return mix(vatFetch(frameIndex, row), vatFetch(mod(frameIndex + 1.0, vatFrames), row), framePosition - frameIndex);
        }`,
      CUSTOM_VERTEX_UPDATE_POSITION: 'positionUpdated = vatSample(0.0);',
      CUSTOM_VERTEX_UPDATE_NORMAL: `
        #ifdef NORMAL
        normalUpdated = normalize(vatSample(1.0));
        #endif`,
    };
  }
}

export class CreatureBatch {
  scene: Scene;
  creature: BatchCreature;
  name: string;
  capacity: number;
  count: number;
  mesh: Mesh;
  vat: CreatureVat;
  vatTexture: RawTexture;
  animation: VertexAnimation;
  material: PBRMaterial;
  matrices: Float32Array;
  phases: Float32Array;
  constructor(
    scene: Scene,
    creature: BatchCreature,
    { name = creature.name, shadows = false, vat = null }: CreatureBatchOptions = {},
  ) {
    this.scene = scene;
    this.creature = creature;
    this.name = name;
    this.capacity = 0;
    this.count = 0;
    this.vat = vat || createVat(scene, creature);
    this.vatTexture = new RawTexture(
      this.vat.data,
      TEXTURE_WIDTH,
      this.vat.height,
      Constants.TEXTUREFORMAT_RGBA,
      scene,
      false,
      false,
      Texture.NEAREST_SAMPLINGMODE,
      Constants.TEXTURETYPE_HALF_FLOAT,
    );
    const arrays = creature.arrays();
    // Position is only read for bounds; the vertex shader fetches the animation.
    this.mesh = meshFromArrays(name + '-meshy', scene, {
      positions: arrays.positions,
      normals: arrays.normals,
      uvs: arrays.uvs,
      indices: arrays.indices,
    });
    this.mesh.setVerticesData(
      'vatVertex',
      Float32Array.from({ length: this.vat.count }, (_, vertexIndex) => vertexIndex),
      false,
      1,
    );
    this.material = litMaterial(scene, name, {
      map: creature.texture(scene),
      roughness: 0.75,
      doubleSided: true,
    });
    this.animation = new VertexAnimation(this.material, this.vat, this.vatTexture);
    this.material.shadowDepthWrapper = new ShadowDepthWrapper(this.material, scene);
    this.mesh.material = this.material;
    this.mesh.alwaysSelectAsActiveMesh = true;
    this.mesh.metadata = { projectileSolid: false };
    castShadow(this.mesh, shadows, true);
    this.matrices = new Float32Array(0);
    this.phases = new Float32Array(0);
    showInstances(this.mesh, 0);
  }
  ensure(needed: number): void {
    if (this.capacity >= needed) return;
    let capacity = Math.max(64, this.capacity);
    while (capacity < needed) capacity *= 2;
    const matrices = new Float32Array(capacity * 16),
      phases = new Float32Array(capacity);
    matrices.set(this.matrices);
    phases.set(this.phases);
    this.matrices = matrices;
    this.phases = phases;
    this.mesh.thinInstanceSetBuffer('matrix', matrices, 16, false);
    this.mesh.thinInstanceSetBuffer('vatPhase', phases, 1, false);
    this.capacity = capacity;
  }
  // begin(n) reserves room, add() fills instances in order, end() uploads.
  begin(expected: number): void {
    this.ensure(expected);
    this.count = 0;
  }
  add(matrix: Matrix, phase: number): void {
    this.ensure(this.count + 1);
    matrix.copyToArray(this.matrices, this.count * 16);
    this.phases[this.count] = phase;
    this.count++;
  }
  end(time = 0): void {
    this.animation.time = ((time % 1) + 1) % 1;
    showInstances(this.mesh, this.count);
    if (this.count) {
      this.mesh.thinInstanceBufferUpdated('matrix');
      this.mesh.thinInstanceBufferUpdated('vatPhase');
    }
  }
  dispose(): void {
    this.mesh.dispose();
    this.capacity = 0;
    this.count = 0;
    this.material.dispose();
    this.vatTexture.dispose();
  }
}
