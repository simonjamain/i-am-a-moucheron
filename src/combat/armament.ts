import { MAP } from '../common/scale.ts';
import { PROJECTILES, type ProjectileId } from './projectiles.ts';
import { pilotFireInterval, type SeatName, type VehicleType } from '../vehicles/fleet.ts';
import { HELI } from '../vehicles/helicopter.ts';
/** A heavy (explosive or armour-piercing) weapon; distances in map units. */
export interface HeavyWeapon {
  interval: number;
  damage: number;
  edge: number;
  radius: number;
  speed: number;
  lifetime: number;
}
/** A heavy weapon: its own rate of fire on top of its projectile type (src/combat/projectiles.ts). */
const heavy = (id: ProjectileId, interval: number): HeavyWeapon => {
  const projectile = PROJECTILES[id];
  return {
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
  he: heavy('he', 2),
  ap: heavy('ap', 2),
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

export const TANK_MG = Object.freeze({
  pilot: { interval: 0.09, projectile: 'mgLight' as const, damage: PROJECTILES.mgLight.damage },
  top: { interval: 0.06, projectile: 'mg' as const, damage: PROJECTILES.mg.damage },
  coax: { interval: 0.06, projectile: 'coax' as const, damage: PROJECTILES.coax.damage },
});
/** Damage per bullet of the Castor driver's machine gun. */
export const CASTOR_GUN_DAMAGE = PROJECTILES.castorGun.damage;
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
/**
 * A vehicle's magazine: the seat that fires it and its rounds when full, before the room's
 * balance. A machine gun gives its rate (`intervalSeconds`) and is what its seat's trigger fires;
 * `trigger` marks a heavy weapon fired by the trigger (the helicopter's rockets, the flak shell).
 */
export interface Magazine {
  readonly seat: SeatName;
  readonly rounds: number;
  readonly intervalSeconds?: number;
  readonly trigger?: true;
}
const GUNNER_INTERVAL_SECONDS = 0.09;
/** A machine gun holding `firingSeconds` of continuous fire. */
const machineGun = (seat: SeatName, intervalSeconds: number, firingSeconds = 60): Magazine => ({
  seat,
  rounds: Math.round(firingSeconds / intervalSeconds),
  intervalSeconds,
});
const noseGun = (type: VehicleType): Magazine => machineGun('pilot', pilotFireInterval(type));
const gunner = (seat: SeatName): Magazine => machineGun(seat, GUNNER_INTERVAL_SECONDS);
/** The tank's machine guns hold 90 s of fire. */
const tankGun = (seat: SeatName, gun: keyof typeof TANK_MG): Magazine =>
  machineGun(seat, TANK_MG[gun].interval, 90);

/** Every vehicle's magazines, by supply key: what each seat fires and what a full load holds. */
export const MAGAZINES: Readonly<Record<VehicleType, Readonly<Record<string, Magazine>>>> = {
  fighter: { pilot: noseGun('fighter') },
  lightfighter: { pilot: noseGun('lightfighter') },
  interceptor: { pilot: noseGun('interceptor'), bomb: { seat: 'pilot', rounds: 6 } },
  spitfire: { pilot: { ...noseGun('spitfire'), rounds: 1000 } },
  bomber: { dorsal: gunner('dorsal'), bomb: { seat: 'pilot', rounds: 30 } },
  medbomber: {
    dorsal: gunner('dorsal'),
    tail: gunner('tail'),
    ventral: gunner('ventral'),
    bomb: { seat: 'pilot', rounds: 50 },
  },
  tank: {
    pilot: tankGun('pilot', 'pilot'),
    top: tankGun('top', 'top'),
    coax: tankGun('cannon', 'coax'),
    he: { seat: 'cannon', rounds: 30 },
    ap: { seat: 'cannon', rounds: 30 },
  },
  helicopter: {
    rocket: { seat: 'pilot', rounds: 30, trigger: true },
    missile: { seat: 'copilot', rounds: 10 },
    copilot: { seat: 'copilot', rounds: 1000, intervalSeconds: HELI.gunInterval },
  },
  flaktruck: { proximity: { seat: 'cannon', rounds: 100, trigger: true } },
  castor: { pilot: { seat: 'pilot', rounds: 500, intervalSeconds: 0.16 } },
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

/** The supply key the seat's trigger fires: its machine gun, else its trigger weapon ('' if none). */
export function triggerMagazine(type: string, seat: string): string {
  const magazines = Object.entries(magazinesOf(type));
  const fired = (match: (load: Magazine) => boolean) =>
    magazines.find(([, load]) => load?.seat === seat && match(load))?.[0];
  return (
    fired((load) => load.intervalSeconds !== undefined) ?? fired((load) => !!load.trigger) ?? ''
  );
}
