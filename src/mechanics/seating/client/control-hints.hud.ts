// The command help of each vehicle, by seat (shown bottom left, src/app/client/live-hud.ts). It
// lists only the inputs the client really routes for that seat.
import { VEHICLES, type VehicleType } from '../../../catalog/vehicles.ts';
import { pilotGunOf } from '../../magazine/armament.rules.ts';

/** One line of help; `false` and `null` lines are left out. */
export type HintItem = string | false | null;
export const AIR_EXIT = 'F : sauter / sortir · Espace en chute : parachute';
export const GROUND_EXIT = 'F : sortir';
export const BUILD = 'G / clic molette : construire';

/** What a vehicle's help depends on besides its type. */
interface HintContext {
  type: string;
  seat: string | null | undefined;
  /** The seat may build (Castor constructions). */
  build: boolean;
  /** The vehicle carries bombs. */
  bombs: boolean;
}

function postsHint(type: string): string | null {
  const count = VEHICLES[type as VehicleType]?.seats.length || 1;
  return count > 1 ? '1–' + count + ' : postes (contrats)' : null;
}

const castor = ({ build }: HintContext): HintItem[] => [
  'Z/S : avancer/reculer',
  'Q/D : tourner',
  'Souris : viser',
  'Clic : mitrailleuse',
  build && BUILD,
  'V : vue de dessus',
  'Clic droit : zoom',
  GROUND_EXIT,
];

const flyingCastor = ({ type, seat, build }: HintContext): HintItem[] => [
  ...(seat === 'pilot'
    ? [
        'Souris : incliner',
        'Z/S/Q/D : tangage et roulis',
        'Maj : monter',
        'Ctrl : descendre',
        'V : vue verticale (A/E : tourner)',
      ]
    : ['Souris : regarder', 'V : vue verticale']),
  build && 'G / clic molette : larguer',
  'Clic droit : zoom',
  postsHint(type),
  AIR_EXIT,
];

const helicopter = ({ type, seat }: HintContext): HintItem[] => [
  ...(seat === 'pilot'
    ? [
        'Souris : incliner',
        'Q/D/Gauche/Droite : roulis',
        'Z/S/Haut/Bas : tangage',
        'Maj : monter',
        'Ctrl : descendre',
        'Relâcher : stationnaire',
        'C : vue libre',
        'Clic : roquettes',
      ]
    : ['Souris : viser', 'Clic : mitrailleuse', 'Espace : missile guidé / détonation']),
  'Clic droit : zoom',
  postsHint(type),
  AIR_EXIT,
];

const flakTruck = ({ type, seat }: HintContext): HintItem[] => [
  ...(seat === 'pilot'
    ? ['Z/S : avancer/reculer', 'Q/D : tourner']
    : ['Souris : canon', 'Clic : obus', 'Molette : proximité 0,5–20 m']),
  'Clic droit : zoom',
  postsHint(type),
  GROUND_EXIT,
];

const tank = ({ type, seat }: HintContext): HintItem[] => [
  ...(seat === 'pilot'
    ? ['Z/S : avancer/reculer', 'Q/D : tourner', 'Souris : viser (±15°)', 'Clic : MG']
    : seat === 'cannon'
      ? [
          'Souris : tourelle',
          'Clic : canon',
          'Espace : coaxiale',
          'R : obus HE / AP',
          'C : observer',
        ]
      : ['Souris : tourelle', 'Clic : MG']),
  'Clic droit : zoom',
  postsHint(type),
  GROUND_EXIT,
];

const airplane = ({ type, seat, bombs }: HintContext): HintItem[] => [
  ...(seat === 'pilot'
    ? [
        'Souris : cap',
        'Z/S : tangage',
        'Q/D : roulis',
        'A/E : gouverne',
        'Maj/Ctrl ou molette : gaz',
        'C : regard libre',
        !!pilotGunOf(type) && 'Clic : MG',
        bombs && 'Espace : bombes',
      ]
    : ['Souris : tourelle', 'Clic : MG']),
  'Clic droit : zoom',
  postsHint(type),
  AIR_EXIT,
];

const VEHICLE_HINTS: Readonly<Record<VehicleType, (context: HintContext) => HintItem[]>> = {
  fighter: airplane,
  lightfighter: airplane,
  interceptor: airplane,
  spitfire: airplane,
  bomber: airplane,
  medbomber: airplane,
  helicopter,
  flaktruck: flakTruck,
  tank,
  castor,
  flyingcastor: flyingCastor,
};
const HINTS_BY_TYPE: Readonly<Record<string, ((context: HintContext) => HintItem[]) | undefined>> =
  VEHICLE_HINTS;

/** The help of `seat` in a vehicle (an airplane's for an unknown type). */
export function vehicleHints(
  { type, supplies }: { type: string; supplies?: { ammo: { bomb?: number } } | null },
  seat: string | null | undefined,
  build: boolean,
): HintItem[] {
  const hints = (Object.hasOwn(HINTS_BY_TYPE, type) && HINTS_BY_TYPE[type]) || airplane;
  return hints({ type, seat, build, bombs: supplies?.ammo?.bomb !== undefined });
}
