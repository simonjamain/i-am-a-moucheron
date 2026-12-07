import { MAP, FLAK } from '../../common/scale.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../common/types.ts';

export function spreadDirection(
  THREE: Three,
  direction: THREE.Vector3,
  random: () => number = Math.random,
  angle = 0.003,
): THREE.Vector3 {
  const forward = direction.clone().normalize(),
    right = new THREE.Vector3(0, 1, 0).cross(forward);
  if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
  right.normalize();
  const up = forward.clone().cross(right),
    spread = Math.sqrt(random()) * Math.tan(angle),
    turn = random() * Math.PI * 2;
  return forward
    .addScaledVector(right, spread * Math.cos(turn))
    .addScaledVector(up, spread * Math.sin(turn))
    .normalize();
}
// Continuous within bounds: held Shift/Ctrl reaches any distance (issue #102).
export function fuseRange(value: number): number {
  if (!Number.isFinite(value)) return FLAK.range;
  return Math.max(FLAK.minRange, Math.min(FLAK.maxRange, value));
}
export function blastDamage(distance: number, radius = MAP.metres(FLAK.radius)): number {
  return distance > radius ? 0 : Math.round(80 - (60 * Math.max(0, distance)) / radius);
}
// Direct contact consumes a shell; only a solid obstacle beyond the safety
// distance can turn contact into an explosion. The timed fuse is handled once
// by the caller when there was no earlier contact.
export function shellImpact(
  hit: { wall?: unknown },
  distance: number,
  minimum: number,
): { kind: 'direct' | 'blast' | 'inert'; damage: number } {
  if (!hit.wall) return { kind: 'direct', damage: 200 };
  return { kind: distance >= minimum ? 'blast' : 'inert', damage: 0 };
}
export function diveIntensity(speed: number, forwardY: number, maxSpeed: number): number {
  return (
    Math.max(0, Math.min(1, (speed / maxSpeed - 0.68) / 0.28)) *
    Math.max(0, Math.min(1, (-forwardY - 0.25) / 0.45))
  );
}
interface Particle {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
}
interface MuzzleEffect {
  kind: 'muzzle';
  group: THREE.Group;
  material: THREE.MeshBasicMaterial;
  anchor: THREE.Object3D | null;
  direction: THREE.Vector3;
  age: number;
  life: number;
}
interface BlastEffect {
  kind: 'blast';
  group: THREE.Group;
  material: THREE.MeshStandardMaterial;
  core: THREE.Mesh;
  flash: THREE.MeshBasicMaterial;
  metal: THREE.MeshBasicMaterial;
  smoke: Particle[];
  shards: Particle[];
  age: number;
  life: number;
  radius: number;
}
type Effect = MuzzleEffect | BlastEffect;
export class CombatEffects {
  THREE: Three;
  scene: THREE.Object3D;
  items: Effect[];
  constructor(THREE: Three, scene: THREE.Object3D) {
    this.THREE = THREE;
    this.scene = scene;
    this.items = [];
  }
  muzzle(
    position: THREE.Vector3,
    direction: THREE.Vector3,
    anchor: THREE.Object3D | null = null,
  ): void {
    const THREE = this.THREE,
      group = new THREE.Group(),
      material = new THREE.MeshBasicMaterial({
        color: '#fff1a5',
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      });
    group.add(new THREE.Mesh(new THREE.OctahedronGeometry(MAP.metres(0.3), 0), material));
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(MAP.metres(0.12), MAP.metres(0.8), 6),
      material,
    );
    flame.rotation.x = -Math.PI / 2;
    flame.position.z = -MAP.metres(0.3);
    group.add(flame);
    group.position.copy(position);
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), direction);
    this.scene.add(group);
    this.items.push({
      group,
      material,
      anchor,
      direction: direction.clone(),
      age: 0,
      life: 0.07,
      kind: 'muzzle',
    });
    this.followMuzzle(this.items.at(-1) as MuzzleEffect);
    this.trim();
  }
  followMuzzle(effect: MuzzleEffect): void {
    if (!effect.anchor) return;
    effect.anchor.updateWorldMatrix(true, false);
    effect.anchor.getWorldPosition(effect.group.position);
    // The flame leaves along the shot, not along the model node's own axes: a
    // gunner's barrel node is not always oriented like its aim.
    effect.group.quaternion.setFromUnitVectors(new this.THREE.Vector3(0, 0, -1), effect.direction);
  }
  blast(position: THREE.Vector3, radius = MAP.metres(FLAK.radius)): void {
    const THREE = this.THREE,
      group = new THREE.Group(),
      flash = new THREE.MeshBasicMaterial({
        color: '#ffd497',
        transparent: true,
        opacity: 1,
        depthWrite: false,
      }),
      material = new THREE.MeshStandardMaterial({
        color: '#20251f',
        roughness: 1,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(radius * 0.3, 1), flash);
    group.add(core);
    const smoke: Particle[] = [];
    for (let puffIndex = 0; puffIndex < 11; puffIndex++) {
      const heading = puffIndex * 2.39996,
        velocity = new THREE.Vector3(
          Math.cos(heading),
          Math.sin(puffIndex * 1.71) * 0.6,
          Math.sin(heading),
        ).normalize();
      const puff = new THREE.Mesh(
        new THREE.IcosahedronGeometry(radius * (0.24 + (puffIndex % 3) * 0.06), 1),
        material,
      );
      puff.position.copy(velocity).multiplyScalar(radius * 0.15);
      group.add(puff);
      smoke.push({ mesh: puff, velocity: velocity.multiplyScalar(radius * 0.28) });
    }
    const shards: Particle[] = [],
      metal = new THREE.MeshBasicMaterial({
        color: '#414437',
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
    for (let shardIndex = 0; shardIndex < 20; shardIndex++) {
      const heading = shardIndex * 2.39996,
        velocity = new THREE.Vector3(
          Math.cos(heading),
          Math.sin(shardIndex * 1.37),
          Math.sin(heading),
        )
          .normalize()
          .multiplyScalar(radius * (1.5 + (shardIndex % 4) * 0.3)),
        mesh = new THREE.Mesh(new THREE.OctahedronGeometry(radius * 0.025, 0), metal);
      group.add(mesh);
      shards.push({ mesh, velocity });
    }
    group.position.copy(position);
    this.scene.add(group);
    this.items.push({
      group,
      material,
      core,
      flash,
      metal,
      smoke,
      shards,
      age: 0,
      life: 4.8,
      kind: 'blast',
      radius,
    });
    this.trim();
  }
  trim(): void {
    while (this.items.length > 40) this.remove(this.items[0]);
  }
  remove(effect: Effect): void {
    this.scene.remove(effect.group);
    effect.group.traverse((node) => (node as THREE.Mesh).geometry?.dispose());
    effect.material.dispose();
    if (effect.kind === 'blast') {
      effect.flash.dispose();
      effect.metal.dispose();
    }
    this.items.splice(this.items.indexOf(effect), 1);
  }
  update(deltaSeconds: number, _camera?: unknown): void {
    for (const effect of [...this.items]) {
      if (effect.kind === 'muzzle') this.followMuzzle(effect);
      effect.age += deltaSeconds;
      const progress = effect.age / effect.life;
      if (progress >= 1) {
        this.remove(effect);
        continue;
      }
      effect.material.opacity =
        effect.kind === 'muzzle'
          ? (1 - progress) * 0.95
          : Math.min(1, effect.age * 8) * 0.8 * Math.pow(1 - progress, 0.7);
      if (effect.kind === 'blast') {
        effect.flash.opacity = Math.max(0, 1 - effect.age / 0.13);
        effect.core.visible = effect.age < 0.16;
        effect.core.scale.setScalar(1 + effect.age * 8);
        effect.metal.opacity = Math.max(0, 1 - effect.age / 3.5);
        for (const puff of effect.smoke) {
          puff.mesh.position.addScaledVector(puff.velocity, deltaSeconds);
          puff.mesh.position.y += MAP.metres(0.4) * deltaSeconds;
          puff.mesh.scale.setScalar(0.7 + Math.min(2.2, effect.age * 0.7));
        }
        for (const shard of effect.shards) {
          shard.velocity.y -= MAP.metres(9.81) * deltaSeconds;
          shard.velocity.multiplyScalar(Math.exp(-0.8 * deltaSeconds));
          shard.mesh.position.addScaledVector(shard.velocity, deltaSeconds);
          shard.mesh.rotation.x += deltaSeconds * 5;
        }
      }
    }
  }
}
