// The rotorcraft's part of the command help: flying, from the pilot's seat.
import type { HintItem, SeatHudContext } from '../../seating/client/seating.hud.ts';

export const rotorHints = ({ profile, seat }: SeatHudContext): HintItem[] =>
  seat === 'pilot' && profile.helicopter
    ? [
        'Souris : incliner',
        'Z/S : tangage',
        'Q/D : roulis',
        'Maj : monter',
        'Ctrl : descendre',
        'Relâcher : stationnaire',
        'C : regard libre',
      ]
    : [];
