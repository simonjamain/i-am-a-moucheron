// The airplanes' part of the HUD: flying, from the pilot's seat.
import { formatDistance, formatSpeed } from '../../../common/units.ts';
import {
  conditionLine,
  fuelLine,
  type HintItem,
  type Rail,
  type SeatHudContext,
  type SeatReadings,
} from '../../seating/client/seating.hud.ts';

const flies = ({ profile, seat }: SeatHudContext): boolean =>
  seat === 'pilot' && !profile.wheels && !profile.helicopter;

export const flightHints = (context: SeatHudContext): HintItem[] =>
  flies(context)
    ? [
        'Souris : cap',
        'Z/S : tangage',
        'Q/D : roulis',
        'A/E : gouverne',
        'Maj/Ctrl ou molette : gaz',
        'C : regard libre',
      ]
    : [];

/** The pilot's rail: speed, altitude, throttle, and the stall. */
export const flightRail = (context: SeatHudContext, readings: SeatReadings): Rail | null =>
  flies(context)
    ? [
        'VOL',
        formatSpeed(readings.speed),
        `Altitude ${formatDistance(readings.altitude)} · Gaz ${Math.round(readings.gas * 100)} %`,
        `${fuelLine(readings)} · ${readings.stall ? 'DÉCROCHAGE' : conditionLine(readings)}`,
      ]
    : null;
