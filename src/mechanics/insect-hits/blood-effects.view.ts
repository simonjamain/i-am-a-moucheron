import { CreatePolyhedron } from '@babylonjs/core/Meshes/Builders/polyhedronBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { MAP } from '../../common/scale.ts';
import { linearColor, unlitMaterial } from '../../engine/render/materials.ts';
import { nodeData } from '../../engine/render/scene-nodes.ts';
import { showInstances } from '../../engine/render/geometry.ts';

export interface BloodEffectsOptions {
  capacity?: number;
  particlesPerHit?: number;
  scale?: number;
}
interface BloodDrop {
  position: Vector3;
  velocity: Vector3;
  radius: number;
  age: number;
  lifetime: number;
  /** Index into `BloodEffects.colors`. */
  color: number;
}
const UP = Vector3.Up();

// Purely cosmetic insect impacts: one instanced draw call for all the droplets.
// Nothing here participates in projectile collisions or shared game physics.
export class BloodEffects {
  capacity: number;
  particlesPerHit: number;
  scale: number;
  drops: BloodDrop[];
  bursts: number;
  mesh: Mesh;
  matrices: Float32Array;
  instanceColors: Float32Array;
  /** Linear RGBA per palette entry. */
  colors: number[][];
  heading: Vector3;
  rotation: Quaternion;
  scaling: Vector3;
  matrix: Matrix;

  constructor(
    scene: Scene,
    { capacity = 240, particlesPerHit = 18, scale = MAP.ratio }: BloodEffectsOptions = {},
  ) {
    this.capacity = capacity;
    this.particlesPerHit = Math.min(particlesPerHit, capacity);
    this.scale = scale;
    this.drops = [];
    this.bursts = 0;
    // Type 3 is the icosahedron; size 1 gives a circumradius of 1.1756, scaled to 1 as three.js had it.
    this.mesh = CreatePolyhedron('blood-drops', { type: 3, size: 1 / 1.1756 }, scene);
    this.mesh.material = unlitMaterial(scene, 'blood-drops', {
      color: '#ffffff',
      opacity: 0.96,
      transparent: true,
      depthWrite: false,
    });
    this.mesh.alwaysSelectAsActiveMesh = true;
    nodeData(this.mesh).projectileSolid = false;
    this.matrices = new Float32Array(capacity * 16);
    this.instanceColors = new Float32Array(capacity * 4);
    this.mesh.thinInstanceSetBuffer('matrix', this.matrices, 16, false);
    this.mesh.thinInstanceSetBuffer('color', this.instanceColors, 4, false);
    showInstances(this.mesh, 0);
    this.colors = ['#a60819', '#da1c2b', '#7c0613', '#e34237'].map((color) => {
      const linear = linearColor(color);
      return [linear.r, linear.g, linear.b, 1];
    });
    this.heading = new Vector3();
    this.rotation = new Quaternion();
    this.scaling = new Vector3();
    this.matrix = new Matrix();
  }

  burst(point: Vector3 | null | undefined, { size = this.scale }: { size?: number } = {}): boolean {
    if (!point || ![point.x, point.y, point.z, size].every(Number.isFinite)) return false;
    const radius = Math.max(this.scale * 0.55, Math.min(this.scale * 1.7, size * 0.22));
    const burst = this.bursts++;
    for (let particleIndex = 0; particleIndex < this.particlesPerHit; particleIndex++) {
      const angle = (particleIndex + burst * 0.73) * 2.399963229728653;
      const rise = 0.15 + ((particleIndex * 7 + burst) % 9) * 0.11;
      const spread = Math.sqrt(Math.max(0, 1 - rise * rise));
      const velocity = new Vector3(
        Math.cos(angle) * spread,
        rise,
        Math.sin(angle) * spread,
      ).scaleInPlace(this.scale * (5.5 + (particleIndex % 5) * 2.2));
      this.drops.push({
        position: new Vector3(point.x, point.y, point.z),
        velocity,
        radius: radius * (particleIndex % 6 === 0 ? 1.65 : particleIndex % 3 === 0 ? 1.2 : 0.8),
        age: 0,
        lifetime: 0.65 + (particleIndex % 5) * 0.08,
        color: (particleIndex + burst) % this.colors.length,
      });
    }
    if (this.drops.length > this.capacity) this.drops.splice(0, this.drops.length - this.capacity);
    this.flush();
    return true;
  }

  update(deltaSeconds: number): void {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
    for (let dropIndex = this.drops.length - 1; dropIndex >= 0; dropIndex--) {
      const drop = this.drops[dropIndex];
      drop.age += deltaSeconds;
      if (drop.age >= drop.lifetime) {
        this.drops.splice(dropIndex, 1);
        continue;
      }
      drop.velocity.y -= this.scale * 14 * deltaSeconds;
      drop.position.addInPlace(drop.velocity.scale(deltaSeconds));
      const floor = drop.radius * 0.65;
      if (drop.position.y < floor) {
        drop.position.y = floor;
        drop.velocity.y = Math.abs(drop.velocity.y) * 0.16;
        drop.velocity.x *= 0.82;
        drop.velocity.z *= 0.82;
      }
    }
    this.flush();
  }

  flush(): void {
    for (const [dropIndex, drop] of this.drops.entries()) {
      const fade = Math.min(1, Math.max(0, (drop.lifetime - drop.age) / 0.25));
      const radius = drop.radius * fade;
      this.heading.copyFrom(drop.velocity);
      if (this.heading.lengthSquared() < 1e-12) this.heading.copyFrom(UP);
      this.heading.normalize();
      Quaternion.FromUnitVectorsToRef(UP, this.heading, this.rotation);
      this.scaling.set(radius * 0.85, radius * 1.6, radius * 0.85);
      Matrix.ComposeToRef(this.scaling, this.rotation, drop.position, this.matrix);
      this.matrix.copyToArray(this.matrices, dropIndex * 16);
      this.instanceColors.set(this.colors[drop.color], dropIndex * 4);
    }
    showInstances(this.mesh, this.drops.length);
    this.mesh.thinInstanceBufferUpdated('matrix');
    this.mesh.thinInstanceBufferUpdated('color');
  }

  clear(): void {
    this.drops.length = 0;
    showInstances(this.mesh, 0);
  }

  dispose(): void {
    this.clear();
    this.mesh.dispose(false, true);
  }
}
