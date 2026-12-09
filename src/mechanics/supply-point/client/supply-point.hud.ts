// The supply point's part of the HUD: a support vehicle says what it gives the players near it.
import type { SeatHudContext, WeaponReadout } from '../../seating/client/seating.hud.ts';

export const supplyPointReadouts = ({ profile }: SeatHudContext): WeaponReadout[] =>
  profile.supplyPoint
    ? [{ name: 'SOUTIEN', left: 'Soins, munitions, réparations', onClick: false }]
    : [];
