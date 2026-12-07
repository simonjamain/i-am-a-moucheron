import type * as THREE from 'three/webgpu';
import type { SolidProbe } from '../../engine/physics/solid-query.ts';
import { MAP } from '../../common/scale.ts';
import type { Three } from '../../common/types.ts';

/** Server crash event: vehicle id, timestamp (ms) and position/quaternion/velocity arrays. */
export interface CrashEvent {
  vehicle: string;
  at: number;
  p: number[];
  q: number[];
  v: number[];
}
export interface CrashEffectsOptions {
  sound?: (name: 'fall' | 'crash', position: THREE.Vector3) => void;
  blast?: (position: THREE.Vector3) => void;
  limit?: number;
}
interface CrashDebris {
  mesh: THREE.Mesh;
  v: THREE.Vector3;
}
interface CrashItem {
  root: THREE.Object3D;
  v: THREE.Vector3;
  age: number;
  impact: number | null;
  debris: CrashDebris[];
}
/** Object3D as seen by traverse(): meshes carry geometry/material. */
type Renderable = THREE.Object3D & {
  geometry?: THREE.BufferGeometry;
  material?: THREE.Material | THREE.Material[];
};

export class CrashEffects {
  THREE: Three;
  scene: THREE.Object3D;
  sound: CrashEffectsOptions['sound'];
  blast: CrashEffectsOptions['blast'];
  limit: number;
  items: Map<string, CrashItem>;
  seen: Set<string>;

  constructor(
    THREE: Three,
    scene: THREE.Object3D,
    { sound, blast, limit = 12 }: CrashEffectsOptions = {},
  ) {
    this.THREE = THREE;
    this.scene = scene;
    this.sound = sound;
    this.blast = blast;
    this.limit = limit;
    this.items = new Map();
    this.seen = new Set();
  }
  add(
    event: CrashEvent,
    source: THREE.Object3D,
    now: number,
    ground: SolidProbe | null = null,
  ): void {
    if (this.seen.has(event.vehicle) || now - event.at > 20000) return;
    this.seen.add(event.vehicle);
    if (this.seen.size > 1024) this.seen.delete(this.seen.values().next().value!);
    const THREE = this.THREE,
      root = source.clone(true);
    root.traverse((node: Renderable) => {
      node.userData = { projectileSolid: false };
      if (node.geometry) node.geometry = node.geometry.clone();
      if (node.material)
        node.material = Array.isArray(node.material)
          ? node.material.map((material) => material.clone())
          : node.material.clone();
    });
    root.position.fromArray(event.p);
    root.quaternion.fromArray(event.q);
    root.visible = true;
    root.userData.projectileSolid = false;
    this.scene.add(root);
    this.items.set(event.vehicle, {
      root,
      v: new THREE.Vector3().fromArray(event.v),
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
    for (const root of [item.root, ...item.debris.map((fragment) => fragment.mesh)]) {
      this.scene.remove(root);
      root.traverse((node: Renderable) => {
        node.geometry?.dispose();
        for (const material of Array.isArray(node.material) ? node.material : [node.material])
          material?.dispose();
      });
    }
    this.items.delete(id);
  }
  update(
    deltaSeconds: number,
    ground: SolidProbe | null,
    only: string | null = null,
    silent = false,
  ): void {
    const THREE = this.THREE;
    for (const [id, item] of this.items) {
      if (only !== null && id !== only) continue;
      item.age += deltaSeconds;
      if (item.impact === null) {
        const start = item.root.position.clone();
        item.v.y -= MAP.metres(9.81) * deltaSeconds;
        item.root.position.addScaledVector(item.v, deltaSeconds);
        const delta = item.root.position.clone().sub(start),
          end = item.root.position;
        let point: THREE.Vector3 | null = end.y <= 0 ? new THREE.Vector3(end.x, 0, end.z) : null;
        const wall = delta.lengthSq() > 0 ? ground?.segment(start.toArray(), end.toArray()) : null;
        if (wall) {
          const contact = start.clone().addScaledVector(delta, wall.fraction);
          if (!point || contact.distanceTo(start) < point.distanceTo(start)) point = contact;
        }
        item.root.rotateZ(deltaSeconds * 1.4);
        item.root.rotateX(deltaSeconds * 0.8);
        if (point || item.age > 16) {
          if (point) item.root.position.copy(point);
          item.impact = item.age;
          if (!silent) {
            this.blast?.(item.root.position);
            this.sound?.('crash', item.root.position);
          }
          for (let debrisIndex = 0; debrisIndex < 10; debrisIndex++) {
            const mesh = new THREE.Mesh(
              new THREE.BoxGeometry(MAP.metres(0.5), MAP.metres(0.25), MAP.metres(1)),
              new THREE.MeshStandardMaterial({ color: debrisIndex % 2 ? '#6f7960' : '#c1b77b' }),
            );
            mesh.position.copy(item.root.position);
            mesh.userData.projectileSolid = false;
            this.scene.add(mesh);
            item.debris.push({
              mesh,
              v: new THREE.Vector3(
                Math.cos(debrisIndex * 2.4),
                0.7 + 0.1 * debrisIndex,
                Math.sin(debrisIndex * 2.4),
              ).multiplyScalar(MAP.metres(3)),
            });
          }
        }
      } else {
        const alpha = Math.max(0, 1 - (item.age - item.impact) / 4);
        item.root.traverse((node: Renderable) => {
          for (const material of Array.isArray(node.material) ? node.material : [node.material])
            if (material) {
              material.transparent = true;
              material.opacity = alpha;
            }
        });
        for (const fragment of item.debris) {
          fragment.v.y -= MAP.metres(9.81) * deltaSeconds;
          fragment.mesh.position.addScaledVector(fragment.v, deltaSeconds);
          fragment.mesh.rotation.x += deltaSeconds * 2;
          if (fragment.mesh.position.y < 0) fragment.mesh.position.y = 0;
        }
        if (alpha === 0) this.remove(id);
      }
    }
  }
}
