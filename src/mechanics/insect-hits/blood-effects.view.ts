import type * as THREE from 'three/webgpu';
import { MAP } from '../../common/scale.ts';
import type { Three } from '../../common/types.ts';

export interface BloodEffectsOptions {
  capacity?: number;
  particlesPerHit?: number;
  scale?: number;
}
interface BloodDrop {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  radius: number;
  age: number;
  lifetime: number;
  /** Index into `BloodEffects.colors`. */
  color: number;
}

// Purely cosmetic insect impacts: one instanced draw call for all the droplets.
// Nothing here participates in projectile collisions or shared game physics.
export class BloodEffects {
  THREE: Three;
  scene: THREE.Object3D;
  capacity: number;
  particlesPerHit: number;
  scale: number;
  drops: BloodDrop[];
  bursts: number;
  geometry: THREE.IcosahedronGeometry;
  material: THREE.MeshBasicMaterial;
  mesh: THREE.InstancedMesh<THREE.IcosahedronGeometry, THREE.MeshBasicMaterial>;
  colors: THREE.Color[];
  dummy: THREE.Object3D;
  heading: THREE.Vector3;
  up: THREE.Vector3;

  constructor(
    THREE: Three,
    scene: THREE.Object3D,
    { capacity = 240, particlesPerHit = 18, scale = MAP.ratio }: BloodEffectsOptions = {},
  ) {
    this.THREE = THREE;
    this.scene = scene;
    this.capacity = capacity;
    this.particlesPerHit = Math.min(particlesPerHit, capacity);
    this.scale = scale;
    this.drops = [];
    this.bursts = 0;
    this.geometry = new THREE.IcosahedronGeometry(1, 0);
    this.material = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.userData.projectileSolid = false;
    scene.add(this.mesh);
    this.colors = ['#a60819', '#da1c2b', '#7c0613', '#e34237'].map(
      (color) => new THREE.Color(color),
    );
    this.dummy = new THREE.Object3D();
    this.heading = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
  }

  burst(
    point: THREE.Vector3 | null | undefined,
    { size = this.scale }: { size?: number } = {},
  ): boolean {
    if (!point || ![point.x, point.y, point.z, size].every(Number.isFinite)) return false;
    const radius = Math.max(this.scale * 0.55, Math.min(this.scale * 1.7, size * 0.22));
    const burst = this.bursts++;
    for (let particleIndex = 0; particleIndex < this.particlesPerHit; particleIndex++) {
      const angle = (particleIndex + burst * 0.73) * 2.399963229728653;
      const rise = 0.15 + ((particleIndex * 7 + burst) % 9) * 0.11;
      const spread = Math.sqrt(Math.max(0, 1 - rise * rise));
      const velocity = new this.THREE.Vector3(
        Math.cos(angle) * spread,
        rise,
        Math.sin(angle) * spread,
      ).multiplyScalar(this.scale * (5.5 + (particleIndex % 5) * 2.2));
      this.drops.push({
        position: point.clone(),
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
      drop.position.addScaledVector(drop.velocity, deltaSeconds);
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
      this.dummy.position.copy(drop.position);
      this.heading.copy(drop.velocity);
      if (this.heading.lengthSq() < 1e-12) this.heading.copy(this.up);
      this.heading.normalize();
      this.dummy.quaternion.setFromUnitVectors(this.up, this.heading);
      this.dummy.scale.set(radius * 0.85, radius * 1.6, radius * 0.85);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(dropIndex, this.dummy.matrix);
      this.mesh.setColorAt(dropIndex, this.colors[drop.color]);
    }
    this.mesh.count = this.drops.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear(): void {
    this.drops.length = 0;
    this.mesh.count = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.clear();
    this.scene.remove(this.mesh);
    this.mesh.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}
