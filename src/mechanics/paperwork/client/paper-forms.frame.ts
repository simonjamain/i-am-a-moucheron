// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
// The forms signed on paper and paid for (docs/economy.md): bank loan, bed contract,
// purchase order, VIP lane pass (docs/purgatory-queue.md) and turret refit order
// (docs/gatling-turret.md). Each one frees the mouse and hides the shop while open, and
// takes the mouse back when closed.
import { BankUI } from '../../bank/client/bank.ui.ts';
import { BedUI } from '../../bed/client/bed.ui.ts';
import { PurchaseUI } from '../../shop/client/purchase.ui.ts';
import { VipPassUI } from '../../purgatory-queue/client/vip-pass.ui.ts';
import { UpgradeUI } from '../../auto-turret/client/upgrade.ui.ts';
import type { RoomApi } from '../../../engine/net/room-command.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { OwnBodyReport } from '../../walking/walk-arena.components.ts';
import type { GameSound } from '../../sound/client/game-sound.sound.ts';
import type { LocalPlayer } from '../../player/local-player.components.ts';
import type { PlacementFrame } from '../../builder/client/placement.frame.ts';
import type { EconomyFrame } from '../../shop/client/economy.frame.ts';

export interface PaperFormsContext {
  readonly $: (id: string) => HTMLElement;
  readonly api: RoomApi;
  readonly accept: (reply: unknown, force?: boolean) => void;
  readonly id: string;
  readonly snap: RoomSnapshot | null;
  readonly localPlayer: LocalPlayer;
  readonly sound: GameSound;
  readonly groundReport: () => OwnBodyReport | null;
  readonly releaseMouse: () => void;
  readonly captureMouse: () => Promise<void>;
  readonly cancelPlacement: () => void;
  readonly beginPlacement: PlacementFrame['beginPlacement'];
  readonly renderPaper: EconomyFrame['renderPaper'];
  readonly paperSource: EconomyFrame['paperSource'];
  readonly notify: (message: string, seconds?: number) => void;
}

export function createPaperForms(ctx: PaperFormsContext) {
  function opened() {
    ctx.releaseMouse();
    ctx.$('shop').classList.add('hidden');
    ctx.renderPaper();
  }
  function closed() {
    ctx.renderPaper();
    ctx.captureMouse();
  }
  const snapshot = () => ctx.snap;

  const bankUI = new BankUI({
    root: ctx.$('bank'),
    document,
    snapshot,
    command: (path, body) => ctx.api(path, { id: ctx.id, ...body }),
    accept: ctx.accept,
    onOpen: () => {
      ctx.cancelPlacement();
      opened();
    },
    onClose: closed,
    onSigned: () => ctx.sound.play('stamp', ctx.paperSource(), { ref: 6 }),
  });

  const bedUI = new BedUI({
    root: ctx.$('bedPanel'),
    snapshot,
    command: (body) => ctx.api('bed-contract', { id: ctx.id, ...body }),
    accept: ctx.accept,
    ground: ctx.groundReport,
    onOpen: opened,
    onClose: closed,
  });

  // E next to the guard opens the slip.
  const vipUI = new VipPassUI({
    root: ctx.$('vipPanel'),
    snapshot,
    command: (body) => ctx.api('vip-pass', { id: ctx.id, ...body }),
    accept: ctx.accept,
    ground: ctx.groundReport,
    onOpen: opened,
    onClose: closed,
  });

  // Paid from the common fund; the server refits the turret (fully repaired and reloaded).
  const upgradeUI = new UpgradeUI({
    root: ctx.$('upgradePanel'),
    snapshot,
    command: () =>
      ctx.api('ground-defense', {
        id: ctx.id,
        epoch: ctx.snap?.base.epoch,
        ground: ctx.groundReport(),
        action: 'upgrade',
        target: upgradeUI.turret!.id,
        variant: upgradeUI.variant(),
      }),
    accept: ctx.accept,
    ground: ctx.groundReport,
    onOpen: opened,
    onClose: closed,
  });

  const purchaseUI = new PurchaseUI({
    root: ctx.$('purchasePanel'),
    snapshot,
    ground: ctx.groundReport,
    command: (body) =>
      ctx.api('purchase-sign', {
        id: ctx.id,
        ...body,
        item: purchaseUI.item,
        request: purchaseUI.request,
        expectedPrice: purchaseUI.price,
      }),
    accept: ctx.accept,
    onOpen: opened,
    onClose: () => {
      ctx.renderPaper();
      const order = ctx.snap?.purchases?.find(
        (purchase) => purchase.token === purchaseUI.request && purchase.owner === ctx.id,
      );
      if (order && !purchaseUI.invalidated) ctx.beginPlacement(order);
      else {
        if (ctx.localPlayer.vehicle && !purchaseUI.invalidated)
          ctx.notify('Colis en descente · 1 m/s dans la pièce', 6);
        ctx.captureMouse();
      }
    },
  });

  const forms: readonly { readonly opened: boolean; close(): void }[] = [
    purchaseUI,
    vipUI,
    upgradeUI,
    bedUI,
    bankUI,
  ];
  /** The form on screen (one at most), or null. */
  function openPaperForm() {
    return forms.find((form) => form.opened) ?? null;
  }

  return { bankUI, bedUI, vipUI, upgradeUI, purchaseUI, openPaperForm };
}

/** The forms and what this module gives the game. */
export type PaperForms = ReturnType<typeof createPaperForms>;
