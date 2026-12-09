import { Space } from '@babylonjs/core/Maths/math.axis.js';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { SolidProbe } from '../../engine/physics/solid-query.ts';
import { MAP } from '../../common/scale.ts';
import { litMaterial } from '../../engine/render/materials.ts';
import { forEachNode } from '../../engine/render/scene-nodes.ts';
import { cloneWithShadows } from '../../engine/render/shadows.ts';

/** Server crash event: vehicle id, timestamp (ms) and position/quaternion/velocity arrays. */
export interface CrashEvent {
  vehicle: string;
  at: number;
  p: number[];
  q: number[];
  v: number[];
}
export interface CrashEffectsOptions {
  sound?: (name: 'fall' | 'crash', position: Vector3) => void;
  blast?: (position: Vector3) => void;
  limit?: number;
}
interface CrashDebris {
  mesh: Mesh;
  v: Vector3;
}
interface CrashItem {
  root: TransformNode;
  v: Vector3;
  age: number;
  impact: number | null;
  debris: CrashDebris[];
}
const X_AXIS = new Vector3(1, 0, 0),
  Z_AXIS = new Vector3(0, 0, 1);

export class CrashEffects {
  scene: Scene;
  sound: CrashEffectsOptions['sound'];
  blast: CrashEffectsOptions['blast'];
  limit: number;
  items: Map<string, CrashItem>;
  seen: Set<string>;

  constructor(scene: Scene, { sound, blast, limit = 12 }: CrashEffectsOptions = {}) {
    this.scene = scene;
    this.sound = sound;
    this.blast = blast;
    this.limit = limit;
    this.items = new Map();
    this.seen = new Set();
  }
  add(
    event: CrashEvent,
    source: TransformNode,
    now: number,
    ground: SolidProbe | null = null,
  ): void {
    if (this.seen.has(event.vehicle) || now - event.at > 20000) return;
    this.seen.add(event.vehicle);
    if (this.seen.size > 1024) this.seen.delete(this.seen.values().next().value!);
    // The wreck shares the model's geometry and materials; it fades by its meshes' visibility.
    const root = cloneWithShadows(source, (model) => model.clone('epave', null)!);
    forEachNode(root, (node) => {
      node.metadata = { projectileSolid: false };
    });
    root.position.fromArray(event.p);
    root.rotationQuaternion = Quaternion.FromArray(event.q);
    root.setEnabled(true);
    this.items.set(event.vehicle, {
      root,
      v: Vector3.FromArray(event.v),
      age: 0,
      impact: null,
      debris: [],
    });
    let elapsed = Math.max(0, (now - event.at) / 1000);
    while (elapsed > 0 && this.items.has(event.vehicle)) {
      const stepSeconds = Math.min(1 / 120, elapsed);
      this.update(stepSeconds, ground, event.vehicle, true);
      elapsed -= stepSeconds;
    }
    if (now - event.at < 500 && this.items.has(event.vehicle)) this.sound?.('fall', root.position);
    while (this.items.size > this.limit) this.remove(this.items.keys().next().value!);
  }
  remove(id: string): void {
    const item = this.items.get(id);
    if (!item) return;
    item.root.dispose(false, false);
    for (const fragment of item.debris) fragment.mesh.dispose(false, true);
    this.items.delete(id);
  }
  update(
    deltaSeconds: number,
    ground: SolidProbe | null,
    only: string | null = null,
    silent = false,
  ): void {
    for (const [id, item] of this.items) {
      if (only !== null && id !== only) continue;
      item.age += deltaSeconds;
      if (item.impact === null) {
        const start = item.root.position.clone();
        item.v.y -= MAP.metres(9.81) * deltaSeconds;
        item.root.position.addInPlace(item.v.scale(deltaSeconds));
        const delta = item.root.position.subtract(start),
          end = item.root.position;
        let point: Vector3 | null = end.y <= 0 ? new Vector3(end.x, 0, end.z) : null;
        const wall =
          delta.lengthSquared() > 0 ? ground?.segment(start.asArray(), end.asArray()) : null;
        if (wall) {
          const contact = start.add(delta.scale(wall.fraction));
          if (!point || Vector3.Distance(contact, start) < Vector3.Distance(point, start))
            point = contact;
        }
        item.root.rotate(Z_AXIS, deltaSeconds * 1.4, Space.LOCAL);
        item.root.rotate(X_AXIS, deltaSeconds * 0.8, Space.LOCAL);
        if (point || item.age > 16) {
          if (point) item.root.position.copyFrom(point);
          item.impact = item.age;
          if (!silent) {
            this.blast?.(item.root.position);
            this.sound?.('crash', item.root.position);
          }
          for (let debrisIndex = 0; debrisIndex < 10; debrisIndex++) {
            const mesh = CreateBox(
              'debris',
              { width: MAP.metres(0.5), height: MAP.metres(0.25), depth: MAP.metres(1) },
              this.scene,
            );
            mesh.material = litMaterial(this.scene, 'debris', {
              color: debrisIndex % 2 ? '#6f7960' : '#c1b77b',
            });
            mesh.position.copyFrom(item.root.position);
            mesh.metadata = { projectileSolid: false };
            item.debris.push({
              mesh,
              v: new Vector3(
                Math.cos(debrisIndex * 2.4),
                0.7 + 0.1 * debrisIndex,
                Math.sin(debrisIndex * 2.4),
              ).scaleInPlace(MAP.metres(3)),
            });
          }
        }
      } else {
        const alpha = Math.max(0, 1 - (item.age - item.impact) / 4);
        for (const mesh of item.root.getChildMeshes(false)) mesh.visibility = alpha;
        for (const fragment of item.debris) {
          fragment.v.y -= MAP.metres(9.81) * deltaSeconds;
          fragment.mesh.position.addInPlace(fragment.v.scale(deltaSeconds));
          fragment.mesh.rotation.x += deltaSeconds * 2;
          if (fragment.mesh.position.y < 0) fragment.mesh.position.y = 0;
        }
        if (alpha === 0) this.remove(id);
      }
    }
  }
}
