// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
// Two local views, independent of the room's debug mode (which restarts the game): the
// volumes (hit boxes, collision boxes, ranges) and the physics (rigid bodies, springs,
// forces, see physics-debug.ts). Each button remembers its state in this browser.
// In debug mode, the tools of debug-tools.ts are drawn here every frame too.
import type * as THREE from 'three/webgpu';
import type { Three } from '../../common/types.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { createOffice, OfficeCollider } from '../../office/office.ts';
import type { FleetView } from '../../vehicles/client/fleet-view.ts';
import type { InsectHitboxes } from '../../creatures/insect-hitboxes.ts';
import type { SwarmView } from '../../creatures/client/swarm-view.ts';
import type { WaveEnemy } from '../../waves/waves.ts';
import type { DebugTools } from './debug-tools.ts';
import { PhysicsOverlay } from '../../engine/physics/physics-debug.ts';

export interface DebugViewsContext {
  readonly THREE: Three;
  readonly scene: THREE.Scene;
  readonly $: (id: string) => HTMLElement;
  readonly joined: boolean;
  readonly snap: RoomSnapshot | null;
  readonly office: ReturnType<typeof createOffice>;
  readonly colliders: readonly OfficeCollider[];
  readonly fleet: FleetView;
  readonly swarm: SwarmView;
  readonly debugTools: DebugTools;
  readonly insectBoxes: () => InsectHitboxes | null;
  readonly currentRoster: () => WaveEnemy[];
  readonly localEnemyDamage: ReadonlyMap<number, number>;
}

const VIEW_BUTTONS = { volumes: 'viewVolumes', physics: 'viewPhysics' } as const;
type View = keyof typeof VIEW_BUTTONS;

export function createDebugViews(ctx: DebugViewsContext) {
  const physicsOverlay = new PhysicsOverlay(ctx.THREE, ctx.scene);
  // The enemies' hit volumes ("Volumes" view), drawn from their Rapier world.
  const hitVolumesOverlay = new PhysicsOverlay(ctx.THREE, ctx.scene);
  const views: Record<View, boolean> = { volumes: false, physics: false };
  for (const [view, buttonId] of Object.entries(VIEW_BUTTONS) as [View, string][]) {
    const button = ctx.$(buttonId);
    try {
      views[view] = localStorage.getItem('view.' + view) === '1';
    } catch {
      // storage unavailable: the view starts off
    }
    const show = () => button.setAttribute('aria-pressed', String(views[view]));
    show();
    button.addEventListener('click', () => {
      views[view] = !views[view];
      show();
      try {
        localStorage.setItem('view.' + view, views[view] ? '1' : '0');
      } catch {
        // not persisted
      }
    });
  }

  function updateDebugViews() {
    const lab = ctx.joined && !!ctx.snap?.lab?.enabled;
    const volumesOn = ctx.joined && views.volumes;
    const drivenRig = ctx.fleet.drivenRig();
    physicsOverlay.update(drivenRig ? [drivenRig] : [], ctx.joined && views.physics);
    if (ctx.debugTools.active && !lab) ctx.debugTools.cancel();
    else if (ctx.debugTools.active) ctx.debugTools.render();
    const hitboxes = ctx.insectBoxes();
    hitVolumesOverlay.update(volumesOn && hitboxes ? [hitboxes] : [], volumesOn);
    ctx.debugTools.showRanges(ctx.snap?.groundDefense?.structures, volumesOn);
    ctx.debugTools.showColliders(ctx.colliders, volumesOn, ctx.office.decorWire);
    if (ctx.snap)
      ctx.debugTools.showDummyDamage(
        lab ? ctx.swarm.models : new Map(),
        ctx.currentRoster(),
        (enemyIndex) => ctx.localEnemyDamage.get(enemyIndex) || 0,
        ctx.snap.wave,
        performance.now() / 1000,
      );
  }

  return { updateDebugViews };
}
