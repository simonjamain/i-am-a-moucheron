// The machine gun's part of the command help: on the click, or on Space when the click fires
// the seat's heavy gun.
import type { HintItem, SeatHudContext } from '../../seating/client/seating.hud.ts';

export const machineGunHints = ({ profile, seat, post }: SeatHudContext): HintItem[] =>
  Object.values(profile.magazines).some((magazine) => magazine.seat === seat && magazine.gun)
    ? [`${post?.heavyGun ? 'Espace' : 'Clic'} : mitrailleuse`]
    : [];
