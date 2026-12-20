// Muzzle flames and flak bursts: short-lived meshes that fade, grow and fall, then go.
import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { CreatePolyhedron } from '@babylonjs/core/Meshes/Builders/polyhedronBuilder.js';
import { CreateIcoSphere } from '@babylonjs/core/Meshes/Builders/icoSphereBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { MAP, FLAK } from '../../../common/scale.ts';
import { litMaterial, unlitMaterial } from '../../../engine/render/materials.ts';
import { group, worldPosition } from '../../../engine/render/scene-nodes.ts';

interface Particle {
  mesh: Mesh;
  velocity: Vector3;
  /** Where it starts and how fast it leaves, for the effect's next use. */
  from: Vector3;
  launch: Vector3;
}
interface MuzzleEffect {
  kind: 'muzzle';
  group: TransformNode;
  material: PBRMaterial;
  anchor: TransformNode | null;
  direction: Vector3;
  age: number;
  life: number;
}
interface BlastEffect {
  kind: 'blast';
  group: TransformNode;
  material: PBRMaterial;
  core: Mesh;
  flash: PBRMaterial;
  metal: PBRMaterial;
  smoke: Particle[];
  shards: Particle[];
  age: number;
  life: number;
  radius: number;
}
type Effect = MuzzleEffect | BlastEffect;

const FORWARD = new Vector3(0, 0, -1);
const octahedron = (name: string, scene: Scene, radius: number): Mesh =>
  CreatePolyhedron(name, { type: 1, size: radius / Math.SQRT2 }, scene);
const icosahedron = (name: string, scene: Scene, radius: number): Mesh =>
  CreateIcoSphere(name, { radius, subdivisions: 2, flat: false }, scene);

/** Effects kept ready for the next shot or blast instead of being built again. */
const SPARE_MUZZLES = 40,
  SPARE_BLASTS = 6;
const MUZZLE_OPACITY = 0.95,
  SMOKE_OPACITY = 0.85,
  METAL_OPACITY = 0.9;

/**
 * Muzzle flashes and shell blasts. A machine gun shows a flash per round and a blast is thirty
 * meshes: an effect that ends is kept, with its meshes and materials, and shown again for the
 * next one (a blast for the next blast of the same radius).
 */
export class CombatEffects {
  scene: Scene;
  items: Effect[];
  private spareMuzzles: MuzzleEffect[] = [];
  private spareBlasts = new Map<number, BlastEffect[]>();
  constructor(scene: Scene) {
    this.scene = scene;
    this.items = [];
  }
  private makeMuzzle(): MuzzleEffect {
    const scene = this.scene,
      root = group('muzzle', scene),
      material = unlitMaterial(scene, 'muzzle', {
        color: '#fff1a5',
        opacity: MUZZLE_OPACITY,
        depthWrite: false,
      });
    const burst = octahedron('muzzle-burst', scene, MAP.metres(0.3));
    burst.material = material;
    burst.parent = root;
    const flame = CreateCylinder(
      'muzzle-flame',
      {
        diameterTop: 0,
        diameterBottom: MAP.metres(0.24),
        height: MAP.metres(0.8),
        tessellation: 6,
      },
      scene,
    );
    flame.material = material;
    flame.rotation.x = -Math.PI / 2;
    flame.position.z = -MAP.metres(0.3);
    flame.parent = root;
    root.rotationQuaternion = new Quaternion();
    return {
      group: root,
      material,
      anchor: null,
      direction: new Vector3(),
      age: 0,
      life: 0.07,
      kind: 'muzzle',
    };
  }
  muzzle(position: Vector3, direction: Vector3, anchor: TransformNode | null = null): void {
    const effect = this.spareMuzzles.pop() ?? this.makeMuzzle();
    effect.group.setEnabled(true);
    effect.material.alpha = MUZZLE_OPACITY;
    effect.group.position.copyFrom(position);
    Quaternion.FromUnitVectorsToRef(FORWARD, direction, effect.group.rotationQuaternion!);
    effect.anchor = anchor;
    effect.direction.copyFrom(direction);
    effect.age = 0;
    this.items.push(effect);
    this.followMuzzle(effect);
    this.trim();
  }
  followMuzzle(effect: MuzzleEffect): void {
    if (!effect.anchor) return;
    worldPosition(effect.anchor, effect.group.position);
    // The flame leaves along the shot, not along the model node's own axes: a
    // gunner's barrel node is not always oriented like its aim.
    Quaternion.FromUnitVectorsToRef(FORWARD, effect.direction, effect.group.rotationQuaternion!);
  }
  private makeBlast(radius: number): BlastEffect {
    const scene = this.scene,
      root = group('blast', scene),
      flash = unlitMaterial(scene, 'blast-flash', {
        color: '#ffd497',
        transparent: true,
        depthWrite: false,
      }),
      material = litMaterial(scene, 'blast-smoke', {
        color: '#20251f',
        roughness: 1,
        opacity: SMOKE_OPACITY,
        depthWrite: false,
      });
    const core = icosahedron('blast-core', scene, radius * 0.3);
    core.material = flash;
    core.parent = root;
    const smoke: Particle[] = [];
    for (let puffIndex = 0; puffIndex < 11; puffIndex++) {
      const heading = puffIndex * 2.39996,
        velocity = new Vector3(
          Math.cos(heading),
          Math.sin(puffIndex * 1.71) * 0.6,
          Math.sin(heading),
        ).normalize();
      const puff = icosahedron('blast-puff', scene, radius * (0.24 + (puffIndex % 3) * 0.06));
      puff.material = material;
      puff.parent = root;
      const from = velocity.scale(radius * 0.15),
        launch = velocity.scale(radius * 0.28);
      smoke.push({ mesh: puff, velocity: launch.clone(), from, launch });
    }
    const shards: Particle[] = [],
      metal = unlitMaterial(scene, 'blast-metal', {
        color: '#414437',
        opacity: METAL_OPACITY,
        depthWrite: false,
      });
    for (let shardIndex = 0; shardIndex < 20; shardIndex++) {
      const heading = shardIndex * 2.39996,
        launch = new Vector3(Math.cos(heading), Math.sin(shardIndex * 1.37), Math.sin(heading))
          .normalize()
          .scaleInPlace(radius * (1.5 + (shardIndex % 4) * 0.3)),
        mesh = octahedron('blast-shard', scene, radius * 0.025);
      mesh.material = metal;
      mesh.parent = root;
      shards.push({ mesh, velocity: launch.clone(), from: Vector3.Zero(), launch });
    }
    return {
      group: root,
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
    };
  }
  blast(position: Vector3, radius = MAP.metres(FLAK.radius)): void {
    const effect = this.spareBlasts.get(radius)?.pop() ?? this.makeBlast(radius);
    // As a new blast stands before its first update.
    effect.group.setEnabled(true);
    effect.age = 0;
    effect.flash.alpha = 1;
    effect.material.alpha = SMOKE_OPACITY;
    effect.metal.alpha = METAL_OPACITY;
    effect.core.setEnabled(true);
    effect.core.scaling.setAll(1);
    for (const particle of [...effect.smoke, ...effect.shards]) {
      particle.mesh.position.copyFrom(particle.from);
      particle.mesh.scaling.setAll(1);
      particle.mesh.rotation.x = 0;
      particle.velocity.copyFrom(particle.launch);
    }
    effect.group.position.copyFrom(position);
    this.items.push(effect);
    this.trim();
  }
  trim(): void {
    while (this.items.length > 40) this.remove(this.items[0]);
  }
  /** The effect leaves the scene; it is kept for the next one while there is room. */
  remove(effect: Effect): void {
    this.items.splice(this.items.indexOf(effect), 1);
    effect.group.setEnabled(false);
    if (effect.kind === 'muzzle') {
      effect.anchor = null;
      if (this.spareMuzzles.length < SPARE_MUZZLES) return void this.spareMuzzles.push(effect);
    } else {
      let spares = this.spareBlasts.get(effect.radius);
      if (!spares) this.spareBlasts.set(effect.radius, (spares = []));
      if (spares.length < SPARE_BLASTS) return void spares.push(effect);
    }
    effect.group.dispose(false, false);
    effect.material.dispose();
    if (effect.kind === 'blast') {
      effect.flash.dispose();
      effect.metal.dispose();
    }
  }
  update(deltaSeconds: number): void {
    for (const effect of [...this.items]) {
      if (effect.kind === 'muzzle') this.followMuzzle(effect);
      effect.age += deltaSeconds;
      const progress = effect.age / effect.life;
      if (progress >= 1) {
        this.remove(effect);
        continue;
      }
      effect.material.alpha =
        effect.kind === 'muzzle'
          ? (1 - progress) * 0.95
          : Math.min(1, effect.age * 8) * 0.8 * Math.pow(1 - progress, 0.7);
      if (effect.kind === 'blast') {
        effect.flash.alpha = Math.max(0, 1 - effect.age / 0.13);
        effect.core.setEnabled(effect.age < 0.16);
        effect.core.scaling.setAll(1 + effect.age * 8);
        effect.metal.alpha = Math.max(0, 1 - effect.age / 3.5);
        for (const puff of effect.smoke) {
          puff.mesh.position.addInPlace(puff.velocity.scale(deltaSeconds));
          puff.mesh.position.y += MAP.metres(0.4) * deltaSeconds;
          puff.mesh.scaling.setAll(0.7 + Math.min(2.2, effect.age * 0.7));
        }
        for (const shard of effect.shards) {
          shard.velocity.y -= MAP.metres(9.81) * deltaSeconds;
          shard.velocity.scaleInPlace(Math.exp(-0.8 * deltaSeconds));
          shard.mesh.position.addInPlace(shard.velocity.scale(deltaSeconds));
          shard.mesh.rotation.x += deltaSeconds * 5;
        }
      }
    }
  }
}
