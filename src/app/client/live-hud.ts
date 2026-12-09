import { groundBuild } from '../../catalog/ground-builds.ts';
import { MAP } from '../../common/scale.ts';
import { formatDistance } from '../../common/units.ts';
import { VEHICLE_PROFILES, vehicleMagazines, vehicleMaxHP } from '../../catalog/vehicles.ts';
import { HEAVY_BY_NAME } from '../../mechanics/magazine/armament.rules.ts';
import { vehicleHints } from '../../mechanics/vehicle/client/vehicle.hud.ts';
import { BUILD } from '../../mechanics/builder/client/builder.hud.ts';
import { mannedGunHints } from '../../mechanics/manned-gun/client/manned-gun.hud.ts';
import { GROUND_EXIT, type HintItem } from '../../mechanics/seating/client/seating.hud.ts';

/** Ammunition stocks read by the HUD (absent kinds are not carried). */
export type HudAmmo = Readonly<Partial<Record<string, number>>>;
/** The vehicle fields read by the HUD (a room vehicle or snapshot entry). */
export interface HudVehicle {
  type: string;
  supplies?: { ammo: HudAmmo } | null;
}
export interface BuildingHintContext {
  mode?: string;
  castor?: boolean;
  anchored?: boolean;
  air?: boolean;
}
export interface ControlHintContext {
  vehicle?: HudVehicle | null;
  seat?: string | null;
  dead?: boolean;
  turret?: boolean;
  station?: string | null;
  airborne?: boolean;
  placing?: boolean;
  observing?: boolean;
  /** In Saint Pierre's sky: no bank, workshop nor construction. */
  heaven?: boolean;
  build?: boolean;
  wheel?: boolean;
  building?: BuildingHintContext | null;
}

// Single source of the bottom-left command help. Each context lists only the inputs
// that client.ts really routes for the current role, seat, station or tool.

function buildingHints({
  mode = 'barricade',
  castor = false,
  anchored = false,
  air = false,
}: BuildingHintContext): HintItem[] {
  // Castor volant: drops straight below, turned like the helicopter.
  if (air)
    return [
      'V : vue de dessus · A/E : tourner',
      'Clic : ' + (mode === 'repair' ? 'réparer' : mode === 'remove' ? 'enlever' : 'larguer'),
      "G / clic molette : changer d'outil",
      'Échap : quitter',
    ];
  const move = castor ? 'Z/S/Q/D : conduire' : 'ZQSD / flèches : marcher';
  const build = groundBuild(mode),
    line = !!build?.traced;
  const verb =
    mode === 'repair' ? 'réparer' : mode === 'remove' ? 'enlever' : line ? null : 'poser';
  return [
    move,
    'Souris : viser',
    line
      ? castor
        ? 'Clic : ' + (anchored ? 'arrêter' : 'démarrer') + ' la dépose (1 $ / 20 cm)'
        : 'Clic : ' + (anchored ? 'poser la fin' : 'fixer le début')
      : 'Clic : ' + verb,
    !!build && !line && 'R : orienter',
    "G / clic molette : changer d'outil",
    'Échap : quitter',
  ];
}

export function controlHintItems({
  vehicle,
  seat,
  dead = false,
  turret = false,
  station = turret ? 'dca' : null,
  airborne = false,
  placing = false,
  observing = false,
  heaven = false,
  build = false,
  wheel = false,
  building = null,
}: ControlHintContext = {}): HintItem[] {
  if (observing) return ['Votre âme monte au ciel…'];
  if (wheel)
    return ['Souris : choisir un outil', 'Relâcher G / clic molette : valider', 'Échap : annuler'];
  if (building) return buildingHints(building).filter(Boolean);
  if (placing)
    return [
      'ZQSD / flèches : marcher',
      'Souris : orienter',
      'Clic gauche : poser',
      'Clic droit / Échap : conserver',
    ];
  const common = heaven
    ? ['Tab : vague', 'Échap : curseur']
    : ['Tab : vague', 'N : banque', 'Échap : curseur'];
  build = build && !heaven;
  let items: HintItem[];
  if (station) items = [...mannedGunHints(station), 'Clic droit : zoom', GROUND_EXIT];
  else if (vehicle) items = vehicleHints(vehicle, seat, build);
  else if (dead)
    items = [
      'ZQSD / flèches : marcher',
      'Molette : zoom',
      'Espace : sauter',
      'Clic sur le porte-bloc : formulaires',
    ];
  else if (airborne) items = ['ZQSD / flèches : diriger', 'Espace : parachute', 'Molette : zoom'];
  else
    items = [
      'ZQSD / flèches : marcher',
      'Molette : zoom',
      'Espace : sauter',
      'Clic : utiliser ce qui est entouré',
      'P : achats',
      build && BUILD,
    ];
  return [...items, ...common].filter(Boolean);
}

export function controlHints(context: ControlHintContext = {}): string {
  return controlHintItems(context).join(' · ');
}
export interface CursorStatsInput {
  vehicle: HudVehicle | null | undefined;
  seat: string | null | undefined;
  hp: number;
  speed: number;
  ammo?: number | null;
}
export interface CursorStats {
  speed: number;
  hp: number;
  ammo: number;
  bombs: number | null;
}
export function cursorStats({
  vehicle,
  seat,
  hp,
  speed,
  ammo,
}: CursorStatsInput): CursorStats | null {
  if (!vehicle) return null;
  const bombs = seat === 'pilot' ? vehicle.supplies?.ammo.bomb : undefined;
  return {
    speed: Math.max(0, speed),
    hp: Math.max(0, Math.min(vehicleMaxHP(vehicle.type), hp)),
    ammo: Math.max(0, Math.floor(ammo || 0)),
    bombs: bombs === undefined ? null : Math.floor(bombs),
  };
}

export interface CursorAmmoInput {
  vehicle: HudVehicle;
  seat: string | null | undefined;
  /** The magazine the seat's trigger currently fires, and what is left in it on this client. */
  ammoKey?: string;
  ammo?: number | null;
  proximity?: number;
  guiding?: boolean;
}
/**
 * The ammunition beside the crosshair: each magazine of the seat (machine gun first), or the
 * seat's role when it fires nothing.
 */
export function cursorAmmoText({
  vehicle,
  seat,
  ammoKey,
  ammo,
  proximity = 5,
  guiding = false,
}: CursorAmmoInput): string {
  const count = (value: number | null | undefined): number => Math.max(0, Math.floor(value || 0));
  const stock: HudAmmo = vehicle.supplies?.ammo || {};
  const loads = Object.entries(vehicleMagazines(vehicle.type))
    .filter(([, load]) => load?.seat === seat)
    .sort(([, first], [, second]) => Number(!first?.gun) - Number(!second?.gun));
  if (!loads.length)
    return seat !== 'pilot'
      ? 'Passager'
      : VEHICLE_PROFILES[vehicle.type]?.wheels
        ? 'Conducteur'
        : 'Pilote';
  const lines = loads.map(([key, load]) => {
    const rounds = count(key === ammoKey ? ammo : stock[key]);
    if (load?.gun) return rounds + ' balles';
    const weapon = HEAVY_BY_NAME[key];
    return (
      rounds +
      ' ' +
      (weapon?.name ?? key) +
      (weapon?.proximity ? ' · ' + formatDistance(MAP.metres(proximity)) : '')
    );
  });
  return [...lines, ...(guiding ? ['GUIDAGE'] : [])].join(' · ');
}
