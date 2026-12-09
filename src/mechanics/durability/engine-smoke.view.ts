// Damaged aircraft trail small smoke puffs from their engine(s), denser,
// bigger and darker as their hit points drop. Purely visual: damage no longer
// changes the shape of any aircraft. One instanced batch of quads (one draw call) holds
// every puff; puffs stay where they were emitted, so a moving aircraft leaves
// a trail behind it.
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { ACTOR_UNIT } from '../../common/scale.ts';
import { facingPlane, showInstances } from '../../engine/render/geometry.ts';
import { nodeData, worldPosition } from '../../engine/render/scene-nodes.ts';
import { BILLBOARD_VERTEX, glslMaterial } from '../../engine/render/shader-materials.ts';

export const SMOKE_THRESHOLD = 0.15; // damage ratio below which nothing is emitted
export const SMOKE_CAPACITY = 1500;

// Damage ratio in [0, 1] from current and maximum hit points.
export function damageRatio(hp: number, maxHP: number): number {
  if (!(maxHP > 0) || !Number.isFinite(hp)) return 0;
  return Math.max(0, Math.min(1, 1 - hp / maxHP));
}

// Puffs per second, per engine: none when nearly intact, then steadily more.
export function smokeRate(damage: number): number {
  if (!(damage > SMOKE_THRESHOLD)) return 0;
  const level = (damage - SMOKE_THRESHOLD) / (1 - SMOKE_THRESHOLD);
  return 2 + 24 * level ** 1.2;
}

// Look of a puff for a damage level: sizes in model units (× ACTOR_UNIT in
// the world), lifetime in seconds, grey level from light grey to near black.
export interface SmokeLook {
  startSize: number;
  endSize: number;
  life: number;
  shade: number;
  opacity: number;
}
export function smokeLook(damage: number): SmokeLook {
  const level = Math.max(0, Math.min(1, (damage - SMOKE_THRESHOLD) / (1 - SMOKE_THRESHOLD)));
  return {
    startSize: 0.4 + 0.5 * level,
    endSize: 1.4 + 2.2 * level,
    life: 1 + 1.6 * level,
    shade: 0.75 - 0.62 * level,
    opacity: 0.45 + 0.35 * level,
  };
}

// Where the engines are: behind each propeller, or under the main rotor.
export function engineAnchors(model: TransformNode): TransformNode[] {
  const data = nodeData(model);
  if (data.engines) return data.engines;
  const sources: [TransformNode, [number, number, number]][] = data.rotor
    ? [[data.rotor, [0, -0.25, 0.8]]]
    : ((data.props || []) as TransformNode[])
        .filter((prop) => prop.parent === model)
        .map((prop) => [prop, [0, 0.12, 0.6]]);
  const engines = sources.map(([pivot, offset]) => {
    const anchor = new TransformNode('engine-smoke', model.getScene());
    anchor.position.copyFrom(pivot.position).addInPlace(new Vector3(...offset));
    anchor.parent = model;
    return anchor;
  });
  data.engines = engines;
  return engines;
}

interface SmokePuff extends SmokeLook {
  p: Vector3;
  v: Vector3;
  age: number;
}
export interface EngineSmokeOptions {
  capacity?: number;
  random?: () => number;
}

export class EngineSmoke {
  capacity: number;
  random: () => number;
  puffs: SmokePuff[];
  /** Per puff: its centre and size (thin-instance matrix), its grey and opacity (colour). */
  matrices: Float32Array;
  colors: Float32Array;
  /** One camera-facing quad per puff, drawn as thin instances of one plane. */
  points: Mesh;

  constructor(
    scene: Scene,
    { capacity = SMOKE_CAPACITY, random = Math.random }: EngineSmokeOptions = {},
  ) {
    this.capacity = capacity;
    this.random = random;
    this.puffs = [];
    this.matrices = new Float32Array(capacity * 16);
    this.colors = new Float32Array(capacity * 4);
    this.points = facingPlane('engine-smoke', scene, 1, 1);
    // A grey disc, soft at the edge: the quad's own coordinates give the radius.
    this.points.material = glslMaterial(scene, 'engine-smoke', {
      vertex: BILLBOARD_VERTEX,
      fragment: `precision highp float;
varying vec2 vUV;
varying vec4 vColor;
void main(void) {
  float radius = length(vUV - 0.5) * 2.0;
  gl_FragColor = vec4(vColor.rgb, vColor.a * max(0.0, 1.0 - radius * radius));
  #include<logDepthFragment>
}`,
      attributes: ['position', 'uv'],
      uniforms: ['view'],
      transparent: true,
      depthWrite: false,
      doubleSided: true,
    });
    this.points.thinInstanceSetBuffer('matrix', this.matrices, 16, false);
    this.points.thinInstanceSetBuffer('color', this.colors, 4, false);
    showInstances(this.points, 0);
    this.points.alwaysSelectAsActiveMesh = true;
    this.points.alphaIndex = 5;
    nodeData(this.points).projectileSolid = false;
  }

  // Emit for one aircraft this frame, according to its damage ratio.
  emit(model: TransformNode, damage: number, deltaSeconds: number): number {
    const rate = smokeRate(damage);
    const memory = nodeData(model);
    if (!rate || !(deltaSeconds > 0)) {
      memory.smokeCarry = 0;
      return 0;
    }
    const engines = engineAnchors(model);
    if (!engines.length) return 0;
    const look = smokeLook(damage);
    memory.smokeCarry = (memory.smokeCarry || 0) + rate * deltaSeconds;
    let emitted = 0;
    while (memory.smokeCarry >= 1) {
      memory.smokeCarry--;
      for (const engine of engines) {
        if (this.puffs.length >= this.capacity) this.puffs.shift();
        const jitter = () => (this.random() - 0.5) * 0.3 * ACTOR_UNIT;
        const position = worldPosition(engine);
        position.x += jitter();
        position.y += jitter();
        position.z += jitter();
        this.puffs.push({
          p: position,
          v: new Vector3(jitter(), (0.6 + this.random() * 0.5) * ACTOR_UNIT, jitter()),
          age: 0,
          ...look,
          life: look.life * (0.8 + this.random() * 0.4),
        });
        emitted++;
      }
    }
    return emitted;
  }

  // Age, drift and upload every puff (sizes are world units: the quads face the camera).
  update(deltaSeconds: number): number {
    this.puffs = this.puffs.filter((puff) => (puff.age += deltaSeconds) < puff.life);
    this.puffs.forEach((puff, puffIndex) => {
      puff.p.addInPlace(puff.v.scale(deltaSeconds));
      const progress = puff.age / puff.life;
      const size = (puff.startSize + (puff.endSize - puff.startSize) * progress) * ACTOR_UNIT;
      const matrix = puffIndex * 16;
      this.matrices.fill(0, matrix, matrix + 16);
      this.matrices[matrix] = size;
      this.matrices[matrix + 5] = size;
      this.matrices[matrix + 10] = size;
      this.matrices.set([puff.p.x, puff.p.y, puff.p.z, 1], matrix + 12);
      this.colors.set(
        [puff.shade, puff.shade, puff.shade, puff.opacity * (1 - progress) ** 1.5],
        puffIndex * 4,
      );
    });
    showInstances(this.points, this.puffs.length);
    this.points.thinInstanceBufferUpdated('matrix');
    this.points.thinInstanceBufferUpdated('color');
    return this.puffs.length;
  }

  clear(): void {
    this.puffs = [];
    showInstances(this.points, 0);
  }
}
