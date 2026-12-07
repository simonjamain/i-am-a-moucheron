// The rotorcraft's part of the HUD: flying, from the pilot's seat.
import { formatDistance, formatSpeed } from '../../../common/units.ts';
import {
  conditionLine,
  fuelLine,
  type HintItem,
  type Rail,
  type SeatHudContext,
  type SeatReadings,
} from '../../seating/client/seating.hud.ts';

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

/** The pilot's rail: speed and altitude. */
export const rotorRail = (
  { profile, seat }: SeatHudContext,
  readings: SeatReadings,
): Rail | null =>
  seat === 'pilot' && profile.helicopter
    ? [
        'VOL',
        formatSpeed(readings.speed),
        `Altitude ${formatDistance(readings.altitude)}`,
        `${fuelLine(readings)} · ${conditionLine(readings)}`,
      ]
    : null;
