// The heavy weapons' part of the HUD: the crew post's heavy gun or guided missile, otherwise
// each heavy magazine of the seat, on the click when its trigger fires it.
import { HEAVY_BY_NAME, availableShell } from '../../magazine/armament.rules.ts';
import { MAP } from '../../../common/scale.ts';
import { formatDistance, wholeCount } from '../../../common/units.ts';
import type {
  HintItem,
  SeatHudContext,
  SeatReadings,
  WeaponReadout,
} from '../../seating/client/seating.hud.ts';

const readyLine = (ready: boolean): string => (ready ? 'Prêt' : 'Recharge');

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

/** The seat's heavy weapons on the right rail: the loaded shell, or each magazine's rounds. */
export function heavyGunReadouts(
  { profile, seat, post }: SeatHudContext,
  readings: SeatReadings,
): WeaponReadout[] {
  if (post?.shells) {
    const shells = { he: readings.rounds('he'), ap: readings.rounds('ap') };
    const loaded = availableShell(shells, readings.shell);
    return [
      {
        name: 'CANON',
        left: loaded ? loaded.toUpperCase() : 'VIDE',
        details: [
          `HE ${wholeCount(shells.he)} / AP ${wholeCount(shells.ap)}`,
          readyLine(!!loaded && readings.ready(loaded)),
        ],
        onClick: true,
        focus: loaded ?? '',
      },
    ];
  }
  return Object.entries(profile.magazines)
    .filter(([, magazine]) => magazine.seat === seat && !magazine.gun)
    .map(([weapon, magazine]) => ({
      name: (HEAVY_BY_NAME[weapon]?.name ?? weapon).toUpperCase(),
      left: String(wholeCount(readings.rounds(weapon))),
      details: [
        readyLine(readings.ready(weapon)),
        ...(post?.antiAir
          ? [`Proximité ${formatDistance(MAP.metres(readings.proximityReferenceMetres))}`]
          : []),
      ],
      onClick: !!magazine.trigger || !!post?.heavyGun,
    }));
}
