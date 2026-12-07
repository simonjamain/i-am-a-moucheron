// The aiming part of the command help: an armed seat aims with the mouse (an airplane's or
// rotorcraft's pilot steers with it instead), an unarmed one looks around.
import type { HintItem, SeatHudContext } from '../../seating/client/seating.hud.ts';

export function aimHints({ profile, seat }: SeatHudContext): HintItem[] {
  const armed = Object.values(profile.magazines).some((magazine) => magazine.seat === seat);
  if (seat === 'pilot') return profile.ground && armed ? ['Souris : viser'] : [];
  return [armed ? 'Souris : viser' : 'Souris : regarder'];
}
