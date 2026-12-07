// The equipment HUD of each vehicle, by seat: the two rails src/app/client/hud.ts shows while a
// player rides it.
import { availableShell, gunOf, type Shell } from '../../magazine/armament.rules.ts';
import { PROJECTILES } from '../../projectile/projectiles.rules.ts';
import { MAP } from '../../../common/scale.ts';
import { formatDistance, formatSpeed, wholeCount } from '../../../common/units.ts';
import { MOBILE_FUSE } from '../../turret/mobile-flak.rules.ts';
import type { VehicleType } from '../../../catalog/vehicles.ts';

/** What a vehicle's rails show besides its type. */
export interface VehiclePanelContext {
  seat: string | null | undefined;
  speed: number;
  altitude: number;
  gas: number;
  fuel: number;
  /** Rounds of the seat's machine gun. */
  ammo: number;
  shell: Shell;
  ready: boolean;
  stall: boolean;
  health: string;
  supplies: Partial<Record<string, number>>;
  servicing: boolean;
}
/** A vehicle seat's two rails. */
export interface VehiclePanel {
  left: string[];
  right: string[];
}

const fuelLine = (fuel: number): string => `Carburant ${Math.ceil(fuel)} s`;

const flyingCastor = ({ seat, speed, health, fuel }: VehiclePanelContext): VehiclePanel => ({
  left: [seat === 'pilot' ? 'PILOTE' : 'PASSAGER', formatSpeed(speed), health, fuelLine(fuel)],
  right: ['SOUTIEN', 'Ravitaillement 50 cm', 'G : construire', 'V : vue de dessus'],
});

const driving = ({ seat, speed, health, fuel }: VehiclePanelContext): string[] => [
  seat === 'pilot' ? 'CONDUITE' : 'VISÉE',
  formatSpeed(speed),
  health,
  fuelLine(fuel),
];

const flakTruck = (context: VehiclePanelContext): VehiclePanel => ({
  left: driving(context),
  right: [
    'PROXIMITÉ',
    `${wholeCount(context.supplies.proximity)} obus`,
    'Fusée armée à 0,3 s',
    `Molette : ${formatDistance(MAP.metres(MOBILE_FUSE.min))}–${formatDistance(MAP.metres(MOBILE_FUSE.max))}`,
  ],
});

const helicopter = (context: VehiclePanelContext): VehiclePanel => ({
  left: driving(context),
  right:
    context.seat === 'pilot'
      ? [
          'ROQUETTES',
          `${wholeCount(context.supplies.rocket)}`,
          'Clic : tirer · C : observer',
          'Stationnaire assisté',
        ]
      : [
          'COPILOTE',
          `${wholeCount(context.supplies.copilot)} balles · ${wholeCount(context.supplies.missile)} missiles`,
          'Maj MG / Ctrl missile',
          'Clic : tir / détonation',
        ],
});

/** The rails of a crew gunner. */
const gunner = (
  { ammo, health, servicing }: VehiclePanelContext,
  aim: string,
  detail: string,
): VehiclePanel => ({
  left: ['VISÉE', aim, health, servicing ? 'Ravitaillement en cours' : health],
  right: ['MITRAILLEUSE', `${wholeCount(ammo)}`, detail, 'Clic / Espace : tir · Clic droit : zoom'],
});

/** The pilot's or driver's rails: motion on the left, weapons on the right. */
const piloting = (context: VehiclePanelContext, label: string, stalls: boolean): VehiclePanel => {
  const { speed, altitude, gas, fuel, ammo, ready, stall, health, supplies, servicing } = context;
  return {
    left: [
      label,
      formatSpeed(speed),
      `Altitude ${formatDistance(altitude)} · Gaz ${Math.round(gas * 100)} %`,
      `${fuelLine(fuel)} · ${stall && stalls ? 'DÉCROCHAGE' : servicing ? 'Ravitaillement en cours' : health}`,
    ],
    right: [
      'ARMEMENT',
      supplies.bomb === undefined ? `${wholeCount(ammo)}` : `${wholeCount(supplies.bomb)} bombes`,
      supplies.bomb === undefined
        ? `Mitrailleuse · ${wholeCount(ammo)} balles`
        : `Espace : largage · ${ready ? 'prêt' : 'recharge'}`,
      supplies.pilot === undefined ? 'Espace maintenu : bombes' : `MG ${wholeCount(ammo)} · Clic`,
    ],
  };
};

const tank = (context: VehiclePanelContext): VehiclePanel => {
  const { seat, ammo, shell, ready, health, supplies } = context;
  if (seat === 'cannon') {
    const active = availableShell(supplies, shell);
    return {
      left: [
        'CANON',
        active ? active.toUpperCase() : 'VIDE',
        `HE ${wholeCount(supplies.he)} / AP ${wholeCount(supplies.ap)}`,
        `Shift HE / Ctrl AP · Clic : tirer · ${ready ? 'prêt' : 'recharge'}`,
      ],
      right: [
        'COAXIALE',
        `${wholeCount(ammo)}`,
        `Canon ${wholeCount(active ? supplies[active] : undefined)} obus · ${health}`,
        'Espace : coaxiale · C maintenu : observer · Clic droit : zoom',
      ],
    };
  }
  if (seat !== 'pilot')
    return gunner(
      context,
      '360°',
      `Supérieure · ${PROJECTILES[gunOf('tank', 'top')!.projectile].damage} dégâts`,
    );
  return piloting(context, 'CONDUITE', false);
};

/** Where an aircraft's gunner aims from, as the HUD names it. */
const GUNNER_POSTS: Readonly<Record<string, string | undefined>> = {
  tail: 'QUEUE',
  ventral: 'VENTRALE',
};

/** The Castor drives on the floor: it never stalls. */
const castor = (context: VehiclePanelContext): VehiclePanel => piloting(context, 'CONDUITE', false);

const aircraft = (context: VehiclePanelContext): VehiclePanel =>
  context.seat === 'pilot'
    ? piloting(context, 'VOL', true)
    : gunner(context, GUNNER_POSTS[context.seat ?? ''] ?? 'DORSALE', 'Réserve du poste');

const VEHICLE_PANELS: Readonly<
  Record<VehicleType, (context: VehiclePanelContext) => VehiclePanel>
> = {
  fighter: aircraft,
  lightfighter: aircraft,
  interceptor: aircraft,
  spitfire: aircraft,
  bomber: aircraft,
  medbomber: aircraft,
  castor,
  tank,
  helicopter,
  flaktruck: flakTruck,
  flyingcastor: flyingCastor,
};
const PANELS_BY_TYPE: Readonly<
  Record<string, ((context: VehiclePanelContext) => VehiclePanel) | undefined>
> = VEHICLE_PANELS;

/** The rails of a seat in a vehicle of `type` (an aircraft's for an unknown type). */
export const vehiclePanel = (type: string, context: VehiclePanelContext): VehiclePanel =>
  ((Object.hasOwn(PANELS_BY_TYPE, type) && PANELS_BY_TYPE[type]) || aircraft)(context);
