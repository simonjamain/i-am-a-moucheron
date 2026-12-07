// The heavy weapons' part of the command help: the crew post's heavy gun or guided missile,
// otherwise each heavy magazine of the seat, on the click when its trigger fires it.
import { HEAVY_BY_NAME } from '../../magazine/armament.rules.ts';
import type { HintItem, SeatHudContext } from '../../seating/client/seating.hud.ts';

export function heavyGunHints({ profile, seat, post }: SeatHudContext): HintItem[] {
  if (post?.heavyGun)
    return [
      'Clic : canon',
      !!post.shells && 'R : obus HE / AP',
      !!post.observe && 'C : observer',
      !!post.antiAir && 'Molette : proximité 0,5–20 m',
    ];
  if (post?.missile) return ['Espace : missile guidé / détonation'];
  return Object.entries(profile.magazines)
    .filter(([, magazine]) => magazine.seat === seat && !magazine.gun)
    .map(
      ([weapon, magazine]) =>
        `${magazine.trigger ? 'Clic' : 'Espace'} : ${HEAVY_BY_NAME[weapon]?.name ?? weapon}`,
    );
}
