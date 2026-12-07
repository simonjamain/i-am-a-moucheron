// The ground vehicles' part of the command help: driving, from the pilot's seat.
import type { HintItem, SeatHudContext } from '../../seating/client/seating.hud.ts';

export const wheelsHints = ({ profile, seat }: SeatHudContext): HintItem[] =>
  profile.ground && seat === 'pilot' ? ['Z/S : avancer/reculer', 'Q/D : tourner'] : [];
