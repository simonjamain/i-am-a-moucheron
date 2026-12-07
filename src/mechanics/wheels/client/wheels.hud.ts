// The ground vehicles' part of the HUD: driving, from the pilot's seat.
import { formatSpeed } from '../../../common/units.ts';
import {
  conditionLine,
  fuelLine,
  type HintItem,
  type Rail,
  type SeatHudContext,
  type SeatReadings,
} from '../../seating/client/seating.hud.ts';

export const wheelsHints = ({ profile, seat }: SeatHudContext): HintItem[] =>
  profile.ground && seat === 'pilot' ? ['Z/S : avancer/reculer', 'Q/D : tourner'] : [];

/** The driver's rail. */
export const wheelsRail = (
  { profile, seat }: SeatHudContext,
  readings: SeatReadings,
): Rail | null =>
  profile.ground && seat === 'pilot'
    ? [
        'CONDUITE',
        formatSpeed(readings.speed),
        `${fuelLine(readings)} · ${conditionLine(readings)}`,
      ]
    : null;
