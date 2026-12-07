// Damaged aircraft trail small smoke puffs from their engine(s), denser,
// bigger and darker as their hit points drop. Purely visual: damage no longer
// changes the shape of any aircraft. One instanced batch of quads (one draw call) holds
// every puff; puffs stay where they were emitted, so a moving aircraft leaves
// a trail behind it.
import type * as THREE from 'three/webgpu';
import { ACTOR_UNIT } from '../../common/scale.ts';
import { tsl } from '../../engine/render/gpu-passes.ts';
import type { Three } from '../../common/types.ts';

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
export function engineAnchors(THREE: Three, model: THREE.Object3D): THREE.Object3D[] {
  if (model.userData.engines) return model.userData.engines;
  const sources: [THREE.Object3D, [number, number, number]][] = model.userData.rotor
    ? [[model.userData.rotor, [0, -0.25, 0.8]]]
    : (model.userData.props || [model.userData.prop])
        .filter((prop: THREE.Object3D | undefined) => prop?.parent === model)
        .map((prop: THREE.Object3D) => [prop, [0, 0.12, 0.6]]);
  const engines = sources.map(([pivot, offset]) => {
    const anchor = new THREE.Object3D();
    anchor.name = 'engine-smoke';
    anchor.position.copy(pivot.position).add(new THREE.Vector3(...offset));
    model.add(anchor);
    return anchor;
  });
  model.userData.engines = engines;
  return engines;
}

interface SmokePuff extends SmokeLook {
  p: THREE.Vector3;
  v: THREE.Vector3;
  age: number;
}
export interface EngineSmokeOptions {
  capacity?: number;
  random?: () => number;
}

export class EngineSmoke {
  THREE: Three;
  capacity: number;
  random: () => number;
  puffs: SmokePuff[];
  positions: Float32Array;
  sizes: Float32Array;
  alphas: Float32Array;
  shades: Float32Array;
  material: THREE.SpriteNodeMaterial;
  /** One camera-facing quad per puff, drawn instanced (WebGPU has no sized points). */
  points: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.SpriteNodeMaterial>;

  constructor(
    THREE: Three,
    scene: THREE.Object3D,
    { capacity = SMOKE_CAPACITY, random = Math.random }: EngineSmokeOptions = {},
  ) {
    this.THREE = THREE;
    this.capacity = capacity;
    this.random = random;
    this.puffs = [];
    const geometry = new THREE.InstancedBufferGeometry().copy(
      new THREE.PlaneGeometry(1, 1) as unknown as THREE.InstancedBufferGeometry,
    );
    this.positions = new Float32Array(capacity * 3);
    this.sizes = new Float32Array(capacity);
    this.alphas = new Float32Array(capacity);
    this.shades = new Float32Array(capacity);
    geometry.setAttribute('offset', new THREE.InstancedBufferAttribute(this.positions, 3));
    geometry.setAttribute('size', new THREE.InstancedBufferAttribute(this.sizes, 1));
    geometry.setAttribute('alpha', new THREE.InstancedBufferAttribute(this.alphas, 1));
    geometry.setAttribute('shade', new THREE.InstancedBufferAttribute(this.shades, 1));
    geometry.instanceCount = 0;
    // A grey disc, soft at the edge: the quad's own coordinates give the radius.
    const { attribute, vec3, uv, length, float } = tsl(THREE);
    const radius = length(uv().sub(0.5)).mul(2);
    this.material = new THREE.SpriteNodeMaterial();
    this.material.positionNode = attribute('offset', 'vec3');
    this.material.scaleNode = attribute('size', 'float');
    this.material.colorNode = vec3(attribute('shade', 'float'));
    this.material.opacityNode = attribute('alpha', 'float').mul(
      float(1).sub(radius.mul(radius)).max(0),
    );
    this.material.transparent = true;
    this.material.depthWrite = false;
    this.points = new THREE.Mesh(geometry, this.material);
    this.points.name = 'engine-smoke';
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }

  // Emit for one aircraft this frame, according to its damage ratio.
  emit(model: THREE.Object3D, damage: number, deltaSeconds: number): number {
    const rate = smokeRate(damage);
    const memory = model.userData;
    if (!rate || !(deltaSeconds > 0)) {
      memory.smokeCarry = 0;
      return 0;
    }
    const engines = engineAnchors(this.THREE, model);
    if (!engines.length) return 0;
    const look = smokeLook(damage);
    memory.smokeCarry = (memory.smokeCarry || 0) + rate * deltaSeconds;
    let emitted = 0;
    model.updateWorldMatrix(true, false);
    while (memory.smokeCarry >= 1) {
      memory.smokeCarry--;
      for (const engine of engines) {
        if (this.puffs.length >= this.capacity) this.puffs.shift();
        const jitter = () => (this.random() - 0.5) * 0.3 * ACTOR_UNIT;
        const position = engine.getWorldPosition(new this.THREE.Vector3());
        position.x += jitter();
        position.y += jitter();
        position.z += jitter();
        this.puffs.push({
          p: position,
          v: new this.THREE.Vector3(jitter(), (0.6 + this.random() * 0.5) * ACTOR_UNIT, jitter()),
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
      puff.p.addScaledVector(puff.v, deltaSeconds);
      const progress = puff.age / puff.life;
      this.positions.set([puff.p.x, puff.p.y, puff.p.z], puffIndex * 3);
      this.sizes[puffIndex] =
        (puff.startSize + (puff.endSize - puff.startSize) * progress) * ACTOR_UNIT;
      this.alphas[puffIndex] = puff.opacity * (1 - progress) ** 1.5;
      this.shades[puffIndex] = puff.shade;
    });
    const geometry = this.points.geometry;
    geometry.instanceCount = this.puffs.length;
    for (const name of ['offset', 'size', 'alpha', 'shade'])
      geometry.attributes[name].needsUpdate = true;
    return this.puffs.length;
  }

  clear(): void {
    this.puffs = [];
    this.points.geometry.instanceCount = 0;
  }
}
