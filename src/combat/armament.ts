import { MAP } from '../common/scale.ts';
import { PROJECTILES, type ProjectileId } from './projectiles.ts';
import type { SeatName, VehicleType } from '../vehicles/fleet.ts';
import { HELI } from '../vehicles/helicopter.ts';
/** A heavy (explosive or armour-piercing) weapon; distances in map units. */
export interface HeavyWeapon {
  interval: number;
  damage: number;
  edge: number;
  radius: number;
  speed: number;
  lifetime: number;
  /** Its shot kicks the vehicle that fires it back (the tank's shells). */
  kicksHull?: true;
}
/** A heavy weapon: its own rate of fire on top of its projectile type (src/combat/projectiles.ts). */
const heavy = (
  id: ProjectileId,
  interval: number,
  traits: Pick<HeavyWeapon, 'kicksHull'> = {},
): HeavyWeapon => {
  const projectile = PROJECTILES[id];
  return {
    ...traits,
    interval,
    damage: projectile.damage,
    edge: projectile.edge,
    radius: MAP.metres(projectile.radius),
    speed: MAP.metres(projectile.speed),
    lifetime: projectile.lifetime,
  };
};
export const HEAVY = Object.freeze({
  rocket: heavy('rocket', 0.3),
  missile: heavy('missile', 0),
  // Mobile AA shell: same blast as the fixed light flak, only the rate differs.
  proximity: heavy('proximity', 0.8),
  dcaHeavy: heavy('dcaHeavy', 1),
  bomb: heavy('bomb', 0.5),
  he: heavy('he', 2, { kicksHull: true }),
  ap: heavy('ap', 2, { kicksHull: true }),
  // Fixed anti-materiel howitzer (#113): ballistic like the tank shells, faster
  // than both, more damage than HE on a small 5 m blast.
  antitank: heavy('antitank', 1.8),
} satisfies Record<string, HeavyWeapon>);
export type HeavyKind = keyof typeof HEAVY;
const HEAVY_BY_NAME: Readonly<Record<string, HeavyWeapon | undefined>> = HEAVY;
/** Highest elevation of the medium tank's main gun, in the hull's frame (30°). */
export const TANK_GUN_MAX_PITCH = (30 * Math.PI) / 180;

/** Share of its damage the armour-piercing shell keeps after each enemy it crosses. */
export const AP_PIERCE_KEEP = 0.8;

export type Shell = 'he' | 'ap';
export function availableShell(
  ammo: Partial<Record<string, number>>,
  selected: Shell = 'he',
): Shell | null {
  if ((ammo[selected] || 0) >= 1) return selected;
  const other = selected === 'he' ? 'ap' : 'he';
  return (ammo[other] || 0) >= 1 ? other : null;
}
// Seconds between two uses of a heavy weapon on a vehicle: the biplane bomber
// drops its bombs half as fast as the Stuka's rack.
export function heavyInterval(weapon: string, type?: string): number {
  const base = HEAVY_BY_NAME[weapon]?.interval ?? 0;
  return weapon === 'bomb' && type === 'bomber' ? base * 2 : base;
}
export function heavyDamage(weapon: string, distance: number, bonus = 1, radiusFactor = 1): number {
  const profile = HEAVY_BY_NAME[weapon];
  return profile && distance <= profile.radius * radiusFactor
    ? Math.round(
        (profile.damage -
          ((profile.damage - profile.edge) * distance) /
            Math.max(profile.radius * radiusFactor, 1e-9)) *
          bonus,
      )
    : 0;
}
/** A machine gun: seconds between two rounds, and what it fires (src/combat/projectiles.ts). */
export interface MachineGun {
  readonly intervalSeconds: number;
  readonly projectile: ProjectileId;
}
/**
 * A vehicle's magazine: the seat that fires it and its rounds when full, before the room's
 * balance. A machine gun's magazine (`gun`) is what its seat's trigger fires; `trigger` marks a
 * heavy weapon fired by the trigger (the helicopter's rockets, the flak shell). `blastFactor`
 * widens the blast of its rounds (a bomber's heavy bombs).
 */
export interface Magazine {
  readonly seat: SeatName;
  readonly rounds: number;
  readonly gun?: MachineGun;
  readonly trigger?: true;
  readonly blastFactor?: number;
}
/** Seconds between two rounds of a fighter's nose guns (one round per gun on the Spitfire). */
export const NOSE_GUN_INTERVAL_SECONDS = 0.06;
const GUNNER_INTERVAL_SECONDS = 0.09;
/** A machine gun holding `firingSeconds` of continuous fire. */
const machineGun = (
  seat: SeatName,
  intervalSeconds: number,
  {
    firingSeconds = 60,
    projectile = 'mg',
  }: { firingSeconds?: number; projectile?: ProjectileId } = {},
): Magazine => ({
  seat,
  rounds: Math.round(firingSeconds / intervalSeconds),
  gun: { intervalSeconds, projectile },
});
const noseGun = (intervalSeconds = NOSE_GUN_INTERVAL_SECONDS): Magazine =>
  machineGun('pilot', intervalSeconds);
const gunner = (seat: SeatName): Magazine => machineGun(seat, GUNNER_INTERVAL_SECONDS);
/** The tank's machine guns hold 90 s of fire. */
const tankGun = (seat: SeatName, intervalSeconds: number, projectile: ProjectileId): Magazine =>
  machineGun(seat, intervalSeconds, { firingSeconds: 90, projectile });

/** Every vehicle's magazines, by supply key: what each seat fires and what a full load holds. */
export const MAGAZINES: Readonly<Record<VehicleType, Readonly<Record<string, Magazine>>>> = {
  // The biplane fighter fires half as fast.
  fighter: { pilot: noseGun(2 * NOSE_GUN_INTERVAL_SECONDS) },
  lightfighter: { pilot: noseGun() },
  interceptor: { pilot: noseGun(), bomb: { seat: 'pilot', rounds: 6 } },
  spitfire: { pilot: { ...noseGun(), rounds: 1000 } },
  bomber: { dorsal: gunner('dorsal'), bomb: { seat: 'pilot', rounds: 30, blastFactor: 2 } },
  medbomber: {
    dorsal: gunner('dorsal'),
    tail: gunner('tail'),
    ventral: gunner('ventral'),
    bomb: { seat: 'pilot', rounds: 50, blastFactor: 2 },
  },
  tank: {
    pilot: tankGun('pilot', 0.09, 'mgLight'),
    top: tankGun('top', 0.06, 'mg'),
    coax: tankGun('cannon', 0.06, 'coax'),
    he: { seat: 'cannon', rounds: 30 },
    ap: { seat: 'cannon', rounds: 30 },
  },
  helicopter: {
    rocket: { seat: 'pilot', rounds: 30, trigger: true },
    missile: { seat: 'copilot', rounds: 10 },
    copilot: { ...machineGun('copilot', HELI.gunInterval), rounds: 1000 },
  },
  flaktruck: { proximity: { seat: 'cannon', rounds: 100, trigger: true } },
  castor: { pilot: { ...machineGun('pilot', 0.16, { projectile: 'castorGun' }), rounds: 500 } },
  // An unarmed transport.
  flyingcastor: {},
};
const MAGAZINES_BY_TYPE: Readonly<
  Record<string, Readonly<Record<string, Magazine | undefined>> | undefined>
> = MAGAZINES;

/** The magazines of a vehicle type (none for an unknown one). */
export const magazinesOf = (type: string): Readonly<Record<string, Magazine | undefined>> =>
  MAGAZINES_BY_TYPE[type] ?? {};

/** The magazine `key` of a vehicle type, if it has one. */
export const magazine = (type: string, key: string): Magazine | undefined =>
  Object.hasOwn(magazinesOf(type), key) ? magazinesOf(type)[key] : undefined;

/** Whether `seat` fires the weapon of the magazine `key`. */
export const canUseWeapon = (type: string, seat: string, key: string): boolean =>
  magazine(type, key)?.seat === seat;

/** The machine gun the pilot's trigger fires, if any (bombers' pilots have none). */
export const pilotGunOf = (type: string): MachineGun | undefined =>
  gunOf(type, triggerMagazine(type, 'pilot'));

/** The machine gun of the magazine `key`, if it is one. */
export const gunOf = (type: string, key: string): MachineGun | undefined =>
  magazine(type, key)?.gun;

/** The supply key the seat's trigger fires: its machine gun, else its trigger weapon ('' if none). */
export function triggerMagazine(type: string, seat: string): string {
  const magazines = Object.entries(magazinesOf(type));
  const fired = (match: (load: Magazine) => boolean) =>
    magazines.find(([, load]) => load?.seat === seat && match(load))?.[0];
  return fired((load) => load.gun !== undefined) ?? fired((load) => !!load.trigger) ?? '';
}
