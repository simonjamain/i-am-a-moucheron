// The airplanes' part of the command help: flying, from the pilot's seat.
import type { HintItem, SeatHudContext } from '../../seating/client/seating.hud.ts';

export const flightHints = ({ profile, seat }: SeatHudContext): HintItem[] =>
  seat === 'pilot' && !profile.ground && !profile.helicopter
    ? [
        'Souris : cap',
        'Z/S : tangage',
        'Q/D : roulis',
        'A/E : gouverne',
        'Maj/Ctrl ou molette : gaz',
        'C : regard libre',
      ]
    : [];
