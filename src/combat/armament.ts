import { MAP } from '../common/scale.ts';
import { PROJECTILES, type ProjectileId } from './projectiles.ts';
import { VEHICLE_PROFILES } from '../vehicles/fleet.ts';
import type { MachineGun, Magazine } from './magazines.ts';
export type { MachineGun, Magazine } from './magazines.ts';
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
// Seconds between two uses of a heavy weapon on a vehicle, stretched by its magazine
// (the biplane bomber drops its bombs half as fast as the Stuka's rack).
export function heavyInterval(weapon: string, type: string): number {
  const base = HEAVY_BY_NAME[weapon]?.interval ?? 0;
  return base * (magazine(type, weapon)?.intervalFactor ?? 1);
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
/** The magazines of a vehicle type, from its recipe, by supply key (none for an unknown one). */
export const magazinesOf = (type: string): Readonly<Record<string, Magazine | undefined>> =>
  VEHICLE_PROFILES[type]?.magazines ?? {};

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
