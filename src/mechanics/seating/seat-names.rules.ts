// The crew seats' names, as the player reads them.
import type { SeatName } from '../vehicle/vehicle-profile.components.ts';

export const isPassengerSeat = (seat: string | null | undefined): boolean =>
  /^passenger[1-3]$/.test(seat || '');
const SEAT_NAMES: Readonly<Record<SeatName, string>> = {
  pilot: 'Pilote',
  copilot: 'Copilote armement',
  dorsal: 'Mitrailleur dorsal',
  tail: 'Mitrailleur de queue',
  ventral: 'Mitrailleur ventral',
  cannon: 'Tireur principal',
  top: 'Mitrailleur supérieur',
  passenger1: 'Passager',
  passenger2: 'Passager',
  passenger3: 'Passager',
};
/** A seat's name shown to the player; an unknown seat is shown as it is called. */
export const seatName = (seat: string | null | undefined): string =>
  seat && Object.hasOwn(SEAT_NAMES, seat) ? SEAT_NAMES[seat as SeatName] : (seat ?? '');
