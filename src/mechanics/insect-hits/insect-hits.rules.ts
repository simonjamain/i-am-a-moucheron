import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { CreatePolyhedron } from '@babylonjs/core/Meshes/Builders/polyhedronBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { unlitMaterial } from '../../engine/render/materials.ts';
import { orientationOf } from '../../engine/render/scene-nodes.ts';
import { nearestRayMeshHit, type MeshHit } from '../../engine/render/mesh-ray.ts';
import {
  boundsOf,
  colliderContains,
  rayCollider,
  type Bounds,
} from '../../engine/physics/oriented-collider.ts';

export type HitUserData =
  { sphereRadius: number } | { hitEllipsoid: number[]; hitCentre: number[] };

/** A solid model prepared once per frame (see solidTarget). */
export interface SolidTarget<E extends object = Record<string, unknown>> {
  model: TransformNode;
  meshes: AbstractMesh[];
  box: Bounds;
  extra: E;
}

interface HitBurst {
  group: TransformNode;
  material: PBRMaterial;
  flash: Mesh;
  ring: Mesh;
  sparks: { mesh: Mesh; velocity: Vector3 }[];
  age: number;
}

/** The meshes of `model` a projectile can meet: shown, and not marked `projectileSolid: false`. */
function solidMeshes(model: TransformNode): AbstractMesh[] {
  return model
    .getChildMeshes(false)
    .concat((model as AbstractMesh).getBoundingInfo ? [model as AbstractMesh] : [])
    .filter(
      (mesh) => mesh.isEnabled() && mesh.isVisible && mesh.metadata?.projectileSolid !== false,
    );
}

// Projectile collisions use physical meshes only. Labels are UI billboards:
// testing them would make hitboxes view-dependent.
export function nearestMeshHit(
  origin: Vector3,
  direction: Vector3,
  maxDistance: number,
  model: TransformNode,
): MeshHit | null {
  return nearestRayMeshHit(origin, direction, maxDistance, solidMeshes(model));
}

// A solid target (vehicle, pilot) prepared once per frame for every projectile
// slice of that frame: its solid meshes listed once, and a padded world box (the
// animated pose can leave the bind-pose box) rejects the rays that cannot touch it
// before any triangle is tested.
export function solidTarget<E extends object>(
  model: TransformNode,
  extra: E,
  padding = 0.3,
): SolidTarget<E> | null {
  model.computeWorldMatrix(true);
  const meshes = solidMeshes(model);
  if (!meshes.length) return null;
  const min = new Vector3(Infinity, Infinity, Infinity),
    max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const mesh of meshes) {
    mesh.computeWorldMatrix(true);
    const box = mesh.getBoundingInfo().boundingBox;
    min.minimizeInPlace(box.minimumWorld);
    max.maximizeInPlace(box.maximumWorld);
  }
  const pad = max.subtract(min).scaleInPlace(padding);
  return {
    model,
    meshes,
    box: boundsOf(
      min.x - pad.x,
      min.y - pad.y,
      min.z - pad.z,
      max.x + pad.x,
      max.y + pad.y,
      max.z + pad.z,
    ),
    extra,
  };
}
// Nearest triangle hit over prepared targets within `maxDistance`. `skipVehicle`
// excludes the target whose extra.vehicle equals it (the shooter's own vehicle).
// Same order and tie rule as testing each model in turn with nearestMeshHit.
export function nearestSolidHit<E extends { vehicle?: unknown }>(
  origin: Vector3,
  direction: Vector3,
  maxDistance: number,
  targets: Iterable<SolidTarget<E>>,
  skipVehicle: unknown = undefined,
): (MeshHit & E) | null {
  let best: (MeshHit & E) | null = null;
  for (const target of targets) {
    if (skipVehicle !== undefined && target.extra.vehicle === skipVehicle) continue;
    if (!colliderContains(target.box, origin)) {
      const entry = rayCollider(origin, direction, target.box);
      if (entry === null || entry > maxDistance) continue;
    }
    const hit = nearestRayMeshHit(origin, direction, maxDistance, target.meshes);
    if (hit && (!best || hit.distance < best.distance)) best = { ...hit, ...target.extra };
  }
  return best;
}
// Hit-volume user data of a species: equal radii on the origin make a sphere
// (cheap ray test, no matrix); anything else is an ellipsoid. The sphere is
// stored like the midge's, whose radius is normalised by 1.2 (see hitRadius).
export function hitUserData({
  centre,
  radii,
}: {
  centre: readonly number[];
  radii: readonly number[];
}): HitUserData {
  const [radius] = radii;
  if (radii.every((other) => other === radius) && centre.every((offset) => offset === 0))
    return { sphereRadius: radius * 1.2 };
  return { hitEllipsoid: [...radii], hitCentre: [...centre] };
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
  constructor(
    scene: Scene,
    { maxBursts = 16, scale = 1 }: { maxBursts?: number; scale?: number } = {},
  ) {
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
  burst(point: Vector3, camera: TargetCamera, { key }: { key?: unknown } = {}): boolean {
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
    if (camera.rotationQuaternion) orientationOf(ring).copyFrom(camera.rotationQuaternion);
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
  update(deltaSeconds: number, camera: TargetCamera): void {
    for (const effect of [...this.active]) {
      effect.age += deltaSeconds;
      const progress = effect.age / 0.45;
      if (progress >= 1) {
        this.remove(effect);
        continue;
      }
      effect.material.alpha = (1 - progress) ** 2;
      effect.flash.scaling.setAll(Math.max(0, 1 - effect.age / 0.09));
      if (camera.rotationQuaternion) orientationOf(effect.ring).copyFrom(camera.rotationQuaternion);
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
