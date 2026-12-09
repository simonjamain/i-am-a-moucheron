// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
// Two local views, independent of the room's debug mode (which restarts the game): the
// volumes (hit boxes, collision boxes, ranges) and the physics (rigid bodies, springs,
// forces, see physics-debug.ts). Each button remembers its state in this browser.
// In debug mode, the tools of debug-tools.ts are built here and drawn every frame too.
import * as THREE from 'three/webgpu';
import { SPECIES_SYMBOLS } from '../../catalog/species.ts';
import type { Three } from '../../common/types.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { createOffice, OfficeCollider } from '../../world/office/office.view.ts';
import type { FleetView } from '../../mechanics/vehicle/client/fleet.view.ts';
import type { InsectHitboxes } from '../../mechanics/insect-hits/insect-hitboxes.rules.ts';
import type { SwarmView } from '../../mechanics/swarm/client/swarm.view.ts';
import type { WaveEnemy } from '../../mechanics/waves/waves.rules.ts';
import { DebugTools } from './debug-tools.ts';
import type { PlacementFrame } from '../../mechanics/builder/client/placement.frame.ts';
import type { RoomAction } from '../../engine/net/room-command.ts';
import type { EnemyType } from '../../common/types.ts';
import { ENEMY_TYPES } from '../../mechanics/waves/waves.rules.ts';
import { SENTRY } from '../../elements/defenses/sentry/sentry.recipe.ts';
import { MAP } from '../../common/scale.ts';
import { PhysicsOverlay } from '../../engine/render/physics-overlay.ts';
import { renderInfo } from '../../engine/render/render-info.ts';
import type { RoomApi } from '../../engine/net/room-command.ts';
import { LabUI } from './lab-ui.ts';

export interface DebugViewsContext {
  readonly THREE: Three;
  readonly scene: THREE.Scene;
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly joined: boolean;
  readonly snap: RoomSnapshot | null;
  readonly office: ReturnType<typeof createOffice>;
  readonly colliders: readonly OfficeCollider[];
  readonly fleet: FleetView;
  readonly swarm: SwarmView;
  readonly camera: THREE.PerspectiveCamera;
  readonly action: RoomAction;
  readonly notify: (message: string, seconds?: number) => void;
  readonly aimPlacement: PlacementFrame['aimPlacement'];
  readonly captureMouse: () => Promise<void>;
  readonly insectBoxes: () => InsectHitboxes | null;
  readonly currentRoster: () => WaveEnemy[];
  readonly localEnemyDamage: ReadonlyMap<number, number>;
  readonly renderer: { readonly isWebGPURenderer?: boolean };
  readonly id: string;
  readonly api: RoomApi;
  readonly accept: (reply: unknown, force?: boolean) => void;
}

const VIEW_BUTTONS = { volumes: 'viewVolumes', physics: 'viewPhysics' } as const;
type View = keyof typeof VIEW_BUTTONS;

export function createDebugViews(ctx: DebugViewsContext) {
  // The renderer's report, to copy into a bug report.
  const report = renderInfo(THREE, ctx.renderer as Parameters<typeof renderInfo>[1]).join('\n');
  ctx.$('renderInfoText').textContent = report;
  ctx.$('renderInfoCopy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(report);
      ctx.$('renderInfoCopy').textContent = 'Copié';
    } catch {
      ctx.$('renderInfoCopy').textContent = 'Copie impossible : sélectionnez le texte';
    }
  };
  if (!ctx.renderer.isWebGPURenderer)
    ctx.notify(
      'La 3D n’est pas disponible dans ce navigateur : l’affichage est simplifié. Activez l’accélération matérielle de Chrome.',
      12,
    );
  const labUI = new LabUI({
    button: ctx.$<HTMLButtonElement>('labOpen'),
    snapshot: () => (ctx.joined ? ctx.snap : null),
    command: (body) => ctx.api('lab', { id: ctx.id, ...body }),
    accept: ctx.accept,
    notify: ctx.notify,
  });
  const debugTools = new DebugTools({
    THREE,
    scene: ctx.scene,
    document,
    camera: ctx.camera,
    command: (body) => ctx.action('lab', { epoch: ctx.snap?.base.epoch, ...body }),
    notify: ctx.notify,
    aimSurface: () => {
      const origin = ctx.camera.getWorldPosition(new THREE.Vector3());
      const point = ctx.aimPlacement(
        origin,
        origin,
        ctx.camera.getWorldDirection(new THREE.Vector3()),
        MAP.metres(1000),
      );
      return point && new THREE.Vector3(point.x, point.y, point.z);
    },
    closeShop: () => {
      ctx.$('shop').classList.add('hidden');
      ctx.captureMouse();
    },
    names: Object.fromEntries(
      Object.entries(ENEMY_TYPES).map(([type, enemy]) => [type, enemy.name]),
    ) as Record<EnemyType, string>,
    grounded: Object.fromEntries(
      Object.entries(ENEMY_TYPES).map(([type, enemy]) => [type, !!enemy.ground]),
    ) as Record<EnemyType, boolean>,
    symbols: SPECIES_SYMBOLS,
    sentryRange: SENTRY.range,
  });
  const physicsOverlay = new PhysicsOverlay(ctx.THREE, ctx.scene);
  // The enemies' hit volumes ("Volumes" view), drawn from their physics world.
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
    if (debugTools.active && !lab) debugTools.cancel();
    else if (debugTools.active) debugTools.render();
    const hitboxes = ctx.insectBoxes();
    hitVolumesOverlay.update(volumesOn && hitboxes ? [hitboxes] : [], volumesOn);
    debugTools.showRanges(ctx.snap?.groundDefense?.structures, volumesOn);
    debugTools.showColliders(ctx.colliders, volumesOn, ctx.office.decorWire);
    if (ctx.snap)
      debugTools.showDummyDamage(
        lab ? ctx.swarm.models : new Map(),
        ctx.currentRoster(),
        (enemyIndex) => ctx.localEnemyDamage.get(enemyIndex) || 0,
        ctx.snap.wave,
        performance.now() / 1000,
      );
  }

  return { debugTools, updateDebugViews, labUI };
}
