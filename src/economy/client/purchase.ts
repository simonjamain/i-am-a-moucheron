// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { PlacementPoint, ShopKey } from '../equipment.ts';
import type { RoomApi } from '../../engine/net/room-command.ts';
import type { OwnBodyReport } from '../../office/walk-arena.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { VipPassUI } from '../../purgatory/client/vip-pass-ui.ts';
import type { GameSound } from '../../sound/client/game-sound.ts';
import { LAYOUTS } from '../../office/layouts.ts';
import { SHOP } from '../equipment.ts';
import * as THREE from 'three/webgpu';
import { activeLayout } from '../../office/layouts.ts';
import { layoutThumbnail } from '../../office/layouts.ts';
import { nearVipGuard } from '../../purgatory/purgatory-queue.ts';
import { purchaseCount } from '../equipment.ts';
import { shopPrice } from '../equipment.ts';
import { pilotOf } from '../../player/pilot.ts';
import type { WalkBody } from '../../office/walk-arena.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface PurchaseContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly accept: (reply: unknown, force?: boolean) => void;
  readonly api: RoomApi;
  readonly applyLayout: (planId: string) => void;
  boardingBusy: boolean;
  readonly camera: THREE.PerspectiveCamera;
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
        name.textContent = layout.name;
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
  async function purchase(item: ShopKey) {
    if (ctx.purchaseBusy) return;
    const snap = ctx.snap;
    if (!snap || SHOP[item].kind === 'placement') return;
    ctx.purchaseBusy = true;
    ctx.renderShop();
    try {
      ctx.accept(
        await ctx.api('buy', {
          id: ctx.id,
          item,
          expectedPrice: shopPrice(item, purchaseCount(snap, item), snap.balance),
          request:
            globalThis.crypto?.randomUUID?.() ||
            Date.now().toString(36) +
              '-' +
              Math.random().toString(36).slice(2) +
              '-' +
              Math.random().toString(36).slice(2),
          ground: ctx.groundReport(),
          position: ctx.placementCandidate,
        }),
      );
      ctx.sound.play('board', ctx.camera.position, { ref: 8 });
    } catch (error) {
      ctx.notify((error as Error).message, 4);
    } finally {
      ctx.purchaseBusy = false;
      ctx.renderShop();
    }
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
  return {
    purchase,
    placePurchased,
    sheetOpen,
    renderPlanPicker,
    openVipPass,
  };
}

/** The functions this module gives the game. */
export type Purchase = ReturnType<typeof createPurchase>;
