// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
// The flight settings panel (flight-tuning.ui.ts) wired to the game: opened from its
// button when no paper is on screen, the settings kept in the game and in this browser.
import { FlightTuningUI } from './flight-tuning.ui.ts';
import type { FlightTuning } from '../flight-tuning.rules.ts';
import type { EconomyFrame } from '../../shop/client/economy.frame.ts';
import type { PaperForms } from '../../paperwork/client/paper-forms.frame.ts';

export interface FlightTuningPanelContext {
  readonly $: (id: string) => HTMLElement;
  readonly flightStorage: Storage | undefined;
  flightTuning: FlightTuning;
  readonly joined: boolean;
  readonly boardingBusy: boolean;
  readonly boardingSelectionBusy: boolean;
  readonly openPaperForm: PaperForms['openPaperForm'];
  readonly renderPaper: EconomyFrame['renderPaper'];
  readonly releaseMouse: () => void;
  readonly captureMouse: () => Promise<void>;
  readonly clearControls: () => void;
  readonly cancelPlacement: () => void;
}

export function createFlightTuningPanel(ctx: FlightTuningPanelContext) {
  const flightTuningUI = new FlightTuningUI({
    root: ctx.$('flightSettingsPanel'),
    document,
    storage: ctx.flightStorage,
    initial: ctx.flightTuning,
    onChange: (settings) => {
      ctx.flightTuning = settings;
    },
    onOpen: () => {
      ctx.releaseMouse();
      ctx.clearControls();
      ctx.cancelPlacement();
      ctx.$('shop').classList.add('hidden');
      ctx.renderPaper();
    },
    onClose: (resume) => {
      ctx.renderPaper();
      if (resume) ctx.captureMouse();
    },
  });
  ctx.$('flightSettingsOpen').onclick = () => {
    if (!ctx.joined || ctx.openPaperForm() || ctx.boardingBusy || ctx.boardingSelectionBusy) return;
    flightTuningUI.open();
  };
  return { flightTuningUI };
}
