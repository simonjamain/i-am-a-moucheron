import { showText } from '../../../engine/dom-text.ts';
import { ClauseSheet, REFUSAL_TEXT, stamp } from '../../paperwork/client/paper-form.ui.ts';
import type { ClauseRule } from '../../paperwork/client/paper-form.ui.ts';
// Paper document with a signature (docs/ui-guidelines.md): personal bed contract,
// base of the workshop order (PurchaseUI). The bed contract is signed as it is;
// the order first asks for a ticked motive (never by default). The signature,
// released, sends the document; APPROUVÉ is stamped on the signed sheet, which
// leaves the screen while the game goes on. The order's « convenance personnelle »
// is really refused: REFUSÉ, nothing sent, the sheet closes and the request must
// be started again.
const STAMP_LINGER_MS = 900;
const REFUSAL_LINGER_MS = 1600;
/** The snapshot fields read by the bed contract. */
export interface BedSnapshot {
  base: { epoch: unknown };
}
/** Body of the `bed-contract` command (the server only receives `signature: true`). */
export interface BedContractBody {
  bed: number;
  cancel: boolean;
  signature: true;
  epoch: unknown;
  incarnation: number | undefined;
  ground: unknown;
}
/** The player fields read when opening or watching the document. */
export interface BedSelf {
  bedId?: number | null;
  incarnation?: number;
  life?: string;
}
export interface BedUIOptions<Snapshot extends BedSnapshot = BedSnapshot> {
  root: HTMLElement;
  /** The last snapshot, or none before the first. */
  snapshot: () => Snapshot | null;
  command: (body: BedContractBody) => Promise<unknown>;
  accept: (result: unknown) => void;
  ground: () => unknown;
  onOpen: () => void;
  onClose: () => void;
}
type InkPoint = [number, number];
export class BedUI<Snapshot extends BedSnapshot = BedSnapshot> {
  root!: HTMLElement;
  snapshot!: BedUIOptions<Snapshot>['snapshot'];
  command!: BedUIOptions['command'];
  accept!: BedUIOptions['accept'];
  ground!: BedUIOptions['ground'];
  onOpen!: BedUIOptions['onOpen'];
  onClose!: BedUIOptions['onClose'];
  opened: boolean;
  busy: boolean;
  canvas: HTMLCanvasElement;
  ink: CanvasRenderingContext2D;
  pointer: number | null;
  points: InkPoint[];
  refusing?: boolean;
  keepInk?: boolean;
  stamped?: boolean;
  invalidated?: boolean;
  linger?: ReturnType<typeof setTimeout>;
  bed?: number;
  cancel?: boolean;
  epoch?: unknown;
  incarnation?: number;
  clauses?: ClauseSheet | null;
  constructor({
    root,
    snapshot,
    command,
    accept,
    ground,
    onOpen,
    onClose,
  }: BedUIOptions<Snapshot>) {
    Object.assign(this, { root, snapshot, command, accept, ground, onOpen, onClose });
    this.opened = false;
    this.busy = false;
    this.canvas = root.querySelector('canvas')!;
    this.ink = this.canvas.getContext('2d')!;
    this.pointer = null;
    this.points = [];
    root.querySelector<HTMLElement>('[data-bed-close]')!.onclick = () => this.close();
    this.canvas.onpointerdown = (event) => {
      event.preventDefault();
      if (this.busy || this.pointer !== null || this.refusing) return;
      if (!this.canSign()) {
        this.status(this.lockedText());
        return;
      }
      this.pointer = event.pointerId;
      this.canvas.setPointerCapture?.(event.pointerId);
      this.points = [this.point(event)];
    };
    this.canvas.onpointermove = (event) => {
      if (event.pointerId !== this.pointer) return;
      this.points.push(this.point(event));
      this.draw();
    };
    this.canvas.onpointerup = (event) => {
      if (event.pointerId !== this.pointer) return;
      this.points.push(this.point(event));
      this.pointer = null;
      this.draw();
      let strokeLength = 0;
      for (let pointIndex = 1; pointIndex < this.points.length; pointIndex++)
        strokeLength += Math.hypot(
          this.points[pointIndex][0] - this.points[pointIndex - 1][0],
          this.points[pointIndex][1] - this.points[pointIndex - 1][1],
        );
      if (strokeLength > 0.12) this.submit();
      else this.clear();
    };
    this.canvas.onpointercancel = () => this.clear();
    this.canvas.onlostpointercapture = () => {
      this.pointer = null;
    };
  }
  status(text: string): void {
    showText(this.root.querySelector<HTMLElement>('[data-bed-status]')!, text);
  }
  // Clauses of the document being opened (a ClauseRule from paper-form.ui.ts), or
  // null for a document signed as it is (the bed contract).
  motives(): ClauseRule | null {
    return null;
  }
  // Text after a confirmed signature, and where to start again after a refusal.
  signedText(): string {
    return 'SIGNÉ · Destination mise à jour.';
  }
  restartText(): string {
    return 'Revenez au lit pour recommencer.';
  }
  canSign(): boolean {
    return !this.clauses || this.clauses.complete;
  }
  // The signature is turned down (REFUSÉ, nothing sent): by default a refused clause.
  declined(): boolean {
    return !!this.clauses?.refused;
  }
  refusalText(): string {
    return REFUSAL_TEXT;
  }
  // Why the signature line is locked.
  lockedText(): string {
    return 'Cochez un motif avant de signer.';
  }
  refreshLock() {
    this.root.classList[this.canSign() ? 'remove' : 'add']('locked');
    this.status(
      this.canSign() ? 'Signez puis relâchez pour confirmer.' : 'Cochez un motif, puis signez.',
    );
  }
  point(event: { clientX: number; clientY: number }): InkPoint {
    const rect = this.canvas.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
    ];
  }
  // The signature stays on a stamped sheet until it leaves the screen.
  clear() {
    const pointer = this.pointer;
    this.pointer = null;
    this.points = [];
    if (pointer !== null && this.canvas.hasPointerCapture?.(pointer))
      this.canvas.releasePointerCapture(pointer);
    if (!this.keepInk) this.ink.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
  draw() {
    this.ink.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ink.beginPath();
    this.ink.lineWidth = 3;
    this.ink.strokeStyle = '#183832';
    this.points.forEach(([x, y], pointIndex) =>
      this.ink[pointIndex ? 'lineTo' : 'moveTo'](x * this.canvas.width, y * this.canvas.height),
    );
    this.ink.stroke();
    if (this.points.length > 300)
      this.points = this.points.filter(
        (point, pointIndex, points) => pointIndex % 2 === 0 || pointIndex === points.length - 1,
      );
  }
  /** Opens the document for this player; not before the first snapshot nor without its record. */
  open(bed: { slot: number }, self: BedSelf | undefined): void {
    const snapshot = this.snapshot();
    if (this.busy || !snapshot || !self) return;
    clearTimeout(this.linger);
    this.root.classList.remove('leaving');
    this.root.querySelector<HTMLElement>('[data-stamp]')?.classList.remove('printed');
    this.keepInk = false;
    this.stamped = false;
    this.refusing = false;
    this.opened = true;
    this.invalidated = false;
    this.bed = bed.slot;
    this.cancel = self.bedId === bed.slot;
    this.epoch = snapshot.base.epoch;
    this.incarnation = self.incarnation;
    this.clear();
    showText(
      this.root.querySelector('h2')!,
      this.cancel ? 'Résiliation du domicile posthume' : 'Contrat personnel de réapparition',
    );
    showText(
      this.root.querySelector<HTMLElement>('[data-bed-text]')!,
      this.cancel
        ? 'Je renonce à ce lit comme destination de retour. Ma prochaine résurrection utilisera la zone de départ. Aucun déménagement immédiat : les draps ne constituent pas un moyen de transport.'
        : 'Après mon passage au purgatoire, je demande à réapparaître à ce lit. Ce contrat remplace mon précédent point personnel et ne réserve pas le matelas aux autres joueurs. Si le lit disparaît ou devient impraticable, retour au départ. Le service décline toute responsabilité pour les ronflements des ressuscités.',
    );
    const motives = this.motives(),
      box = this.root.querySelector<HTMLElement>('[data-clauses]');
    this.clauses = motives ? new ClauseSheet(motives, box, () => this.refreshLock()) : null;
    if (!motives) box?.replaceChildren?.();
    this.refreshLock();
    this.root.classList.remove('hidden');
    this.onOpen();
  }
  observe(self: BedSelf | null | undefined): void {
    if (
      this.opened &&
      (this.snapshot()?.base.epoch !== this.epoch ||
        self?.incarnation !== this.incarnation ||
        self?.life !== 'alive')
    ) {
      this.invalidated = true;
      if (!this.busy) this.close();
    }
  }
  close() {
    if (this.busy) return;
    if (this.stamped) {
      this.stamped = false;
      this.closeLingering(STAMP_LINGER_MS);
      return;
    }
    this.opened = false;
    this.clear();
    this.root.classList.add('hidden');
    this.onClose();
  }
  // Closes now (the game takes over) while the stamped sheet stays a moment on screen.
  closeLingering(milliseconds: number): void {
    this.opened = false;
    this.clear();
    this.root.classList.add('leaving');
    this.onClose();
    clearTimeout(this.linger);
    this.linger = setTimeout(() => {
      this.root.classList.add('hidden');
      this.root.classList.remove('leaving');
      this.keepInk = false;
    }, milliseconds);
  }
  // Really refused: no command is sent; the document closes and must be started again.
  refuse() {
    this.keepInk = true;
    this.refusing = true;
    stamp(this.root.querySelector<HTMLElement>('[data-stamp]'), 'REFUSÉ', true);
    this.status(this.refusalText() + ' ' + this.restartText());
    this.invalidated = true;
    this.closeLingering(REFUSAL_LINGER_MS);
  }
  async submit() {
    if (this.busy || !this.opened) return;
    if (this.declined()) {
      this.refuse();
      return;
    }
    this.busy = true;
    this.root.querySelector<HTMLButtonElement>('[data-bed-close]')!.disabled = true;
    this.status('Transmission du contrat…');
    let success = false;
    try {
      const result = await this.command({
        bed: this.bed!,
        cancel: this.cancel!,
        signature: true,
        epoch: this.epoch,
        incarnation: this.incarnation,
        ground: this.ground(),
      });
      this.accept(result);
      stamp(this.root.querySelector<HTMLElement>('[data-stamp]'), 'APPROUVÉ');
      this.status(this.signedText());
      this.keepInk = true;
      this.stamped = true;
      success = true;
    } catch (error) {
      this.status((error as Error).message);
      this.clear();
    } finally {
      this.busy = false;
      this.root.querySelector<HTMLButtonElement>('[data-bed-close]')!.disabled = false;
      if (success || this.invalidated) this.close();
    }
  }
}
