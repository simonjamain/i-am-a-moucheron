// The flash, ring and sparks where a round hits something: presentation only.
import type { Camera } from '@babylonjs/core/Cameras/camera.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { CreatePolyhedron } from '@babylonjs/core/Meshes/Builders/polyhedronBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { unlitMaterial } from '../../engine/render/materials.ts';

interface HitBurst {
  group: TransformNode;
  material: PBRMaterial;
  flash: Mesh;
  ring: Mesh;
  sparks: { mesh: Mesh; velocity: Vector3 }[];
  age: number;
}

export class HitEffects {
  scale: number;
  scene: Scene;
  maxBursts: number;
  active: HitBurst[];
  seen: Set<unknown>;
  spark: Mesh;
  ring: Mesh;
  flash: Mesh;
  /** The camera the rings face. */
  camera: Camera;
  constructor(
    scene: Scene,
    camera: Camera,
    { maxBursts = 16, scale = 1 }: { maxBursts?: number; scale?: number } = {},
  ) {
    this.camera = camera;
    this.scale = scale;
    this.scene = scene;
    this.maxBursts = maxBursts;
    this.active = [];
    this.seen = new Set();
    // Hidden shapes the bursts copy (shared geometry).
    this.spark = CreatePolyhedron('hit-spark', { type: 1, size: 0.075 / Math.SQRT2 }, scene);
    this.ring = CreateTorus(
      'hit-ring',
      { diameter: 0.6, thickness: 0.05, tessellation: 20 },
      scene,
    );
    // The ring faces +Z, like the camera's back, so it can take the camera's rotation.
    this.ring.rotation.x = Math.PI / 2;
    this.ring.bakeCurrentTransformIntoVertices();
    this.flash = CreateSphere('hit-flash', { diameter: 0.4, segments: 4 }, scene);
    for (const shape of [this.spark, this.ring, this.flash]) shape.setEnabled(false);
  }
  private copy(shape: Mesh, group: TransformNode, material: PBRMaterial): Mesh {
    const mesh = shape.clone(shape.name, group, true, false);
    mesh.material = material;
    mesh.setEnabled(true);
    return mesh;
  }
  burst(point: Vector3, { key }: { key?: unknown } = {}): boolean {
    if (key && this.seen.has(key)) return false;
    if (key) {
      this.seen.add(key);
      if (this.seen.size > 256) this.seen.delete(this.seen.values().next().value);
    }
    if (this.active.length >= this.maxBursts) this.remove(this.active[0]);
    const group = new TransformNode('hit', this.scene),
      material = unlitMaterial(this.scene, 'hit', {
        color: '#ffe69a',
        transparent: true,
        depthWrite: false,
      });
    group.position.copyFrom(point);
    group.scaling.setAll(this.scale);
    const flash = this.copy(this.flash, group, material),
      ring = this.copy(this.ring, group, material);
    ring.rotationQuaternion = this.camera.absoluteRotation.clone();
    const sparks: HitBurst['sparks'] = [];
    for (let sparkIndex = 0; sparkIndex < 9; sparkIndex++) {
      const angle = sparkIndex * 2.39996,
        y = 1 - (2 * (sparkIndex + 0.5)) / 9,
        ringRadius = Math.sqrt(1 - y * y);
      sparks.push({
        mesh: this.copy(this.spark, group, material),
        velocity: new Vector3(
          Math.cos(angle) * ringRadius,
          y,
          Math.sin(angle) * ringRadius,
        ).scaleInPlace(2.5),
      });
    }
    this.active.push({ group, material, flash, ring, sparks, age: 0 });
    return true;
  }
  update(deltaSeconds: number): void {
    for (const effect of [...this.active]) {
      effect.age += deltaSeconds;
      const progress = effect.age / 0.45;
      if (progress >= 1) {
        this.remove(effect);
        continue;
      }
      effect.material.alpha = (1 - progress) ** 2;
      effect.flash.scaling.setAll(Math.max(0, 1 - effect.age / 0.09));
      effect.ring.rotationQuaternion!.copyFrom(this.camera.absoluteRotation);
      effect.ring.scaling.setAll(0.5 + progress * 3);
      for (const spark of effect.sparks) {
        spark.mesh.position.addInPlace(spark.velocity.scale(deltaSeconds));
        spark.velocity.scaleInPlace(Math.exp(-3 * deltaSeconds));
        spark.mesh.scaling.setAll(1 - progress);
      }
    }
  }
  remove(effect: HitBurst): void {
    effect.group.dispose();
    effect.material.dispose();
    this.active.splice(this.active.indexOf(effect), 1);
  }
  clear(): void {
    for (const effect of [...this.active]) this.remove(effect);
    this.seen.clear();
  }
  dispose(): void {
    this.clear();
    this.spark.dispose();
    this.ring.dispose();
    this.flash.dispose();
  }
}
