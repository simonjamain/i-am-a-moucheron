import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Camera } from '@babylonjs/core/Cameras/camera.js';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { enemySizeFactor } from '../../catalog/species.ts';
import { facingPlane } from '../../engine/render/geometry.ts';
import { setColor, unlitMaterial } from '../../engine/render/materials.ts';
import { group, nodeData, worldPosition } from '../../engine/render/scene-nodes.ts';

export interface WoundState {
  fraction: number;
  visible: boolean;
  smoke: boolean;
  flames: boolean;
}
interface StatusItem {
  root: TransformNode;
  bar: TransformNode;
  back: Mesh;
  fill: Mesh;
  smoke: Mesh[];
  flames: Mesh[];
}
type InsectId = string | number;

// Presentation only: these meshes never enter the projectile collision surface.
export function insectScale(type: string, base: number, size = 1): number {
  return base * size * enemySizeFactor(type);
}
export function woundState(health: number, maximum: number): WoundState {
  const fraction = Math.max(0, Math.min(1, health / Math.max(1, maximum)));
  return {
    fraction,
    visible: fraction > 0 && fraction < 1,
    smoke: fraction > 0 && fraction < 1,
    flames: fraction > 0 && fraction <= 0.3,
  };
}
const materialOf = (mesh: Mesh): PBRMaterial => mesh.material as PBRMaterial;

/** Health bars, smoke and flames over wounded insects, facing the camera. */
export class InsectStatus {
  scene: Scene;
  scale: number;
  /** Where the markers hang (hidden with it); the scene's root by default. */
  parent: TransformNode | null;
  items: Map<InsectId, StatusItem>;
  /** Hidden shapes whose geometry every item shares. */
  templates: { plane: Mesh; puff: Mesh; flame: Mesh };
  constructor(
    scene: Scene,
    { scale = 1, parent = null }: { scale?: number; parent?: TransformNode | null } = {},
  ) {
    this.scene = scene;
    this.scale = scale;
    this.parent = parent;
    this.items = new Map();
    const plane = facingPlane('status-plane', scene, 1, 1);
    const puff = CreateDisc('status-puff', { radius: 0.5, tessellation: 8 }, scene);
    const flame = CreateDisc('status-flame', { radius: 0.5, tessellation: 3 }, scene);
    flame.rotation.z = Math.PI / 2;
    flame.bakeCurrentTransformIntoVertices();
    for (const template of [plane, puff, flame]) template.setEnabled(false);
    this.templates = { plane, puff, flame };
  }
  create(id: InsectId): StatusItem {
    const scene = this.scene,
      root = group('insect-status', scene, this.parent),
      bar = group('insect-status-bar', scene, root);
    const make = (template: Mesh, parent: TransformNode, color: string, opacity = 1): Mesh => {
      const mesh = template.clone('insect-status-part', parent, true, false);
      mesh.material = unlitMaterial(scene, 'insect-status', {
        color,
        opacity,
        transparent: true,
        depthWrite: false,
        doubleSided: true,
      });
      mesh.setEnabled(true);
      nodeData(mesh).projectileSolid = false;
      return mesh;
    };
    const back = make(this.templates.plane, bar, '#18241b', 0.9),
      fill = make(this.templates.plane, bar, '#9ddd64');
    fill.position.z = 0.001;
    const smoke = Array.from({ length: 3 }, () => make(this.templates.puff, root, '#536160', 0.5));
    const flames = Array.from({ length: 2 }, (_, flameIndex) =>
      make(this.templates.flame, root, flameIndex ? '#fff2a4' : '#ff883e', 0.8),
    );
    const item = { root, bar, back, fill, smoke, flames };
    this.items.set(id, item);
    return item;
  }
  update(
    id: InsectId,
    model: TransformNode,
    health: number,
    maximum: number,
    camera: Camera,
    time = 0,
    size = 1,
  ): void {
    const state = woundState(health, maximum);
    if (!state.visible) {
      this.remove(id);
      return;
    }
    const item = this.items.get(id) || this.create(id),
      unit = this.scale * size;
    // The model's world position: an anchor may hang in a scaled decor (Saint Pierre).
    const at = worldPosition(model);
    item.root.position.copyFrom(at);
    item.root.rotationQuaternion = camera.absoluteRotation.clone();
    const distance = Vector3.Distance(camera.globalPosition, at),
      width = Math.max(1.4 * unit, Math.min(5 * unit, distance * 0.018));
    item.bar.position.set(0, 1.6 * unit, 0);
    item.back.scaling.set(width, width * 0.13, 1);
    item.fill.scaling.set(width * state.fraction, width * 0.09, 1);
    item.fill.position.x = (-width * (1 - state.fraction)) / 2;
    setColor(materialOf(item.fill), state.flames ? '#ef6845' : '#c8df62');
    for (const [puffIndex, puff] of item.smoke.entries()) {
      const age = (time * 0.6 + puffIndex / 3) % 1;
      puff.position.set(
        Math.sin(puffIndex * 2.4 + time) * unit * 0.22,
        unit * (0.4 + age * 1.1),
        0,
      );
      puff.scaling.setAll(unit * (0.3 + age * 0.5));
      materialOf(puff).alpha = (1 - age) * (0.25 + 0.35 * (1 - state.fraction));
    }
    for (const [flameIndex, flame] of item.flames.entries()) {
      flame.setEnabled(state.flames);
      flame.position.set((flameIndex - 0.5) * unit * 0.25, unit * 0.5, unit * 0.05);
      flame.scaling.set(unit * 0.35, unit * (0.6 + 0.15 * Math.sin(time * 20 + flameIndex)), 1);
      flame.rotation.z = Math.sin(time * 13 + flameIndex) * 0.15;
    }
  }
  keep(ids: Set<InsectId>): void {
    for (const item of this.items.keys()) if (!ids.has(item)) this.remove(item);
  }
  remove(id: InsectId): void {
    const item = this.items.get(id);
    if (!item) return;
    // Each part's material is its own; the geometry stays with the templates.
    item.root.dispose(false, true);
    this.items.delete(id);
  }
  clear(): void {
    for (const item of this.items.keys()) this.remove(item);
  }
  dispose(): void {
    this.clear();
    for (const template of Object.values(this.templates)) template.dispose();
  }
}
