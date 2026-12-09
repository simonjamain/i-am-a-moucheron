// What a shot can hit in Saint Pierre's sky (docs/purgatory-sky.md): the insects'
// souls of the queue, and Saint Pierre and the VIP guard (at their posts, or as
// souls in the queue once killed). Each target is a sphere in the world (office
// metres); the client reports hits with the 'purgatory-hit' command.
import type { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { blastDamage } from '../heavy-gun/blast.rules.ts';
import { InsectHitboxes } from '../insect-hits/insect-hitboxes.rules.ts';
import type { Havok } from '../../engine/physics/havok.ts';

export type Vec3 = readonly [number, number, number];
export interface SkyTarget {
  /** 'soul': a soul of the queue (key: its id); 'staff': Saint Pierre or the guard at his post. */
  kind: 'soul' | 'staff';
  key: number | string;
  center: Vec3;
  radius: number;
  /** Saint Pierre's or the guard's: hurt by the damage (an insect's soul is freed by any hit). */
  staff: boolean;
}
/** A hit reported to the server: [kind, key, damage]. */
export type SkyHit = [SkyTarget['kind'], SkyTarget['key'], number];

/**
 * The targets of Saint Pierre's sky as volumes in a rigid world (spheres, one per target,
 * moved onto the targets each frame): shots read them with a ray, blasts with a radius.
 */
export class SkyTargets {
  private boxes: InsectHitboxes;
  private proxies = new Map<string, TransformNode>();
  private byKey = new Map<string, SkyTarget>();
  private scene: Scene;

  constructor(scene: Scene, havok: Havok) {
    this.scene = scene;
    this.boxes = new InsectHitboxes(havok);
  }

  /** Brings the volumes in line with the targets of this frame. */
  sync(targets: readonly SkyTarget[]): void {
    this.byKey.clear();
    const models = new Map<string, TransformNode>();
    for (const target of targets) {
      const key = target.kind + ':' + target.key;
      this.byKey.set(key, target);
      let proxy = this.proxies.get(key);
      if (!proxy) this.proxies.set(key, (proxy = new TransformNode(key, this.scene)));
      proxy.metadata = { hitEllipsoid: [target.radius, target.radius, target.radius] };
      proxy.position.set(target.center[0], target.center[1], target.center[2]);
      models.set(key, proxy);
    }
    for (const [key, proxy] of this.proxies)
      if (!models.has(key)) {
        proxy.dispose();
        this.proxies.delete(key);
      }
    this.boxes.sync(models);
  }

  /** Nearest target along a bullet's step, within `far` (unit `direction`). */
  nearest(
    origin: Vector3,
    direction: Vector3,
    far: number,
  ): { target: SkyTarget; distance: number } | null {
    const hit = this.boxes.nearest(origin, direction, far);
    const target = hit && this.byKey.get(hit.id as string);
    return hit && target ? { target, distance: hit.distance } : null;
  }

  /** Hits of a blast at `point`: the usual blast damage, falling off to its edge. */
  blast(point: Vector3, radius: number): SkyHit[] {
    const hits: SkyHit[] = [];
    for (const { id, distance } of this.boxes.within(point, radius)) {
      const target = this.byKey.get(id as string);
      const damage = target ? blastDamage(distance, radius) : 0;
      if (target && damage > 0) hits.push([target.kind, target.key, damage]);
    }
    return hits;
  }
}
