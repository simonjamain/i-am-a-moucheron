// The machine gun's part of the HUD: on the click, or on Space when the click fires
// the seat's heavy gun.
import { wholeCount } from '../../../common/units.ts';
import type {
  HintItem,
  SeatHudContext,
  SeatReadings,
  WeaponReadout,
} from '../../seating/client/seating.hud.ts';

export const machineGunHints = ({ profile, seat, post }: SeatHudContext): HintItem[] =>
  Object.values(profile.magazines).some((magazine) => magazine.seat === seat && magazine.gun)
    ? [`${post?.heavyGun ? 'Espace' : 'Clic'} : mitrailleuse`]
    : [];

/** The seat's machine guns on the right rail, with their rounds. */
export const machineGunReadouts = (
  { profile, seat, post }: SeatHudContext,
  readings: SeatReadings,
): WeaponReadout[] =>
  Object.entries(profile.magazines)
    .filter(([, magazine]) => magazine.seat === seat && magazine.gun)
    .map(([key]) => ({
      name: 'MITRAILLEUSE',
      left: String(wholeCount(readings.rounds(key))),
      onClick: !post?.heavyGun,
    }));
