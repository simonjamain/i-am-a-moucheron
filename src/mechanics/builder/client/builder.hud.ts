// The builder's part of the command help: building, and the view from above to aim it.
import type { HintItem, SeatHudContext } from '../../seating/client/seating.hud.ts';

export const BUILD = 'G / clic molette : construire';

export const builderHints = ({ profile, seat, build }: SeatHudContext): HintItem[] =>
  profile.builder
    ? [
        build && BUILD,
        'V : vue de dessus',
        profile.builder.from === 'airdrop' && seat === 'pilot' && 'A/E en vue de dessus : tourner',
      ]
    : [];
