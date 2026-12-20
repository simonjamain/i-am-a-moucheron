import { showText } from '../../../engine/dom-text.ts';
import { fundLedger } from '../../paperwork/client/paper-form.ui.ts';
import { BedUI } from '../../bed/client/bed.ui.ts';
import { shopPrice, purchaseCount } from '../shop.rules.ts';
import { SHOP } from '../../../catalog/shop.ts';
import { purchaseMotives } from '../../paperwork/client/paper-form.ui.ts';
import type { BedSelf, BedSnapshot } from '../../bed/client/bed.ui.ts';
import type { PriceBalance, PurchaseSnapshot } from '../shop.rules.ts';
import type { ShopKey } from '../../../catalog/shop.ts';
import type { ClauseRule } from '../../paperwork/client/paper-form.ui.ts';
// Workshop order on the same paper document as the bed contract (BedUI): motive,
// common-fund ledger, signature, stamp. Each order draws its motives; « convenance
// personnelle (systématiquement refusé) » is refused and the order must be started
// again from the workshop.
/** The snapshot fields read by the workshop order (beyond the bed contract's). */
export interface PurchaseUISnapshot extends BedSnapshot, PurchaseSnapshot {
  balance?: PriceBalance | null;
  dollars?: number;
}
export class PurchaseUI extends BedUI<PurchaseUISnapshot> {
  item!: ShopKey;
  request!: string;
  price!: number;
  override motives(): ClauseRule | null {
    return purchaseMotives();
  }
  override signedText(): string {
    return 'SIGNÉ · Commande transmise à l’intendance.';
  }
  override restartText(): string {
    return 'Recommencez la commande depuis l’atelier.';
  }
  // @ts-expect-error -- opens on a shop item, not a bed slot: PurchaseUI is not a
  // drop-in BedUI.
  override open(item: ShopKey, self: BedSelf | undefined): void {
    const snapshot = this.snapshot();
    if (!snapshot || !self) return;
    super.open({ slot: -1 }, self);
    this.item = item;
    this.request =
      globalThis.crypto?.randomUUID?.() ||
      Date.now().toString(36) +
        '-' +
        Math.random().toString(36).slice(2) +
        '-' +
        Math.random().toString(36).slice(2);
    this.price = shopPrice(item, purchaseCount(snapshot, item), snapshot.balance);
    showText(this.root.querySelector('h2')!, 'Bon de commande · ' + SHOP[item].name);
    this.root.querySelector('[data-bed-text]')!.textContent =
      `Je commande ${SHOP[item].name} pour ${this.price} $. La caisse commune sera débitée une fois à la signature. Depuis un appareil, le colis descend sous parachute ; à pied, un clic posera cet objet sans autre paiement ni signature. Échap conserve l’achat pour reprise dans l’atelier pendant cette connexion ; une déconnexion prolongée rembourse les objets non posés, une remise à zéro les supprime. Le ministère ne rembourse pas les hésitations décoratives.`;
    const ledger = this.root.querySelector<HTMLElement>('[data-ledger]');
    const cash = snapshot.dollars;
    if (ledger && Number.isFinite(cash))
      fundLedger(ledger, cash!, 'Prix réglementaire', this.price);
  }
}
