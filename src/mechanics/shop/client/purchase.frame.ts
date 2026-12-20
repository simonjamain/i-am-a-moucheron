// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import { showText } from '../../../engine/dom-text.ts';
import type { PlacementPoint } from '../shop.rules.ts';
import type { RoomApi } from '../../../engine/net/room-command.ts';
import type { OwnBodyReport } from '../../walking/walk-arena.components.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { VipPassUI } from '../../purgatory-queue/client/vip-pass.ui.ts';
import type { GameSound } from '../../sound/client/game-sound.sound.ts';
import { LAYOUTS } from '../../../world/office/office-layouts.rules.ts';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import { activeLayout } from '../../../world/office/office-layouts.rules.ts';
import { layoutThumbnail } from '../../../world/office/office-layouts.rules.ts';
import { nearVipGuard } from '../../purgatory-queue/purgatory-queue.rules.ts';
import { pilotOf } from '../../player/pilot.components.ts';
import type { WalkBody } from '../../walking/walk-arena.components.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface PurchaseContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly accept: (reply: unknown, force?: boolean) => void;
  readonly api: RoomApi;
  readonly applyLayout: (planId: string) => void;
  readonly camera: TargetCamera;
  readonly canCapture: () => boolean;
  readonly cancelPlacement: () => void;
  readonly groundReport: () => OwnBodyReport | null;
  id: string;
  readonly notify: (message: string, seconds?: number) => void;
  placementCandidate: PlacementPoint | null;
  placementToken: string | null;
  purchaseBusy: boolean;
  readonly renderShop: () => void;
  snap: RoomSnapshot | null;
  readonly sound: GameSound;
  readonly updatePlacement: () => void;
  readonly vipSelf: () => WalkBody | null;
  readonly vipUI: VipPassUI;
}

export function createPurchase(ctx: PurchaseContext) {
  // A paper document is open while shown, except a stamped sheet that is leaving the
  // screen: the game (mouse capture, controls) takes over as soon as it is done.
  function sheetOpen(name: string) {
    const sheet = ctx.$(name);
    return !sheet.classList.contains('hidden') && !sheet.classList.contains('leaving');
  }
  // Plan picker: the choice previews in the background and only applies when this
  // join creates the room; an existing room keeps its own plan.
  function renderPlanPicker() {
    const box = ctx.$('plans');
    if (!box) return;
    box.replaceChildren(
      ...LAYOUTS.map((layout) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('role', 'radio');
        button.setAttribute('aria-checked', String(layout.id === activeLayout().id));
        button.title = `${layout.name} : ${layout.summary}`;
        button.setAttribute('aria-label', layout.name);
        button.innerHTML = layoutThumbnail(layout);
        const name = document.createElement('span');
        showText(name, layout.name);
        button.append(name);
        button.addEventListener('click', () => {
          ctx.applyLayout(layout.id);
          try {
            localStorage.setItem('moucheron-plan', layout.id);
          } catch {}
          renderPlanPicker();
        });
        return button;
      }),
    );
  }
  function openVipPass() {
    const body = ctx.vipSelf();
    if (!body || body.vip || !nearVipGuard(body) || ctx.vipUI.opened) return false;
    ctx.vipUI.open({ slot: -1 }, pilotOf(ctx.snap, ctx.id));
    return ctx.vipUI.opened;
  }
  async function placePurchased() {
    ctx.updatePlacement();
    const snap = ctx.snap,
      self = pilotOf(snap, ctx.id);
    if (
      !snap ||
      !self ||
      !ctx.placementCandidate ||
      !ctx.placementToken ||
      ctx.purchaseBusy ||
      !ctx.canCapture()
    )
      return;
    ctx.purchaseBusy = true;
    const token = ctx.placementToken;
    try {
      ctx.accept(
        await ctx.api('place-purchase', {
          id: ctx.id,
          token,
          epoch: snap.base.epoch,
          incarnation: self.incarnation,
          ground: ctx.groundReport(),
          position: ctx.placementCandidate,
        }),
      );
      ctx.cancelPlacement();
      ctx.sound.play('board', ctx.camera.position, { ref: 8 });
    } catch (error) {
      ctx.notify((error as Error).message, 4);
    } finally {
      ctx.purchaseBusy = false;
      ctx.renderShop();
    }
  }
  renderPlanPicker();
  return {
    placePurchased,
    sheetOpen,
    renderPlanPicker,
    openVipPass,
  };
}

/** The functions this module gives the game. */
export type Purchase = ReturnType<typeof createPurchase>;
