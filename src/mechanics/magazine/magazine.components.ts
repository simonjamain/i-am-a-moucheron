// What a vehicle's magazines are and how a recipe writes them (`magazines` of the vehicle
// recipes in src/elements/vehicles/); a room's vehicle carries them in its `Magazines`
// component. Read through src/mechanics/magazine/armament.rules.ts.
import { Refs } from '../../engine/ecs/ecs.ts';
import type { SeatName } from '../seating/seat-names.rules.ts';
import type { ProjectileId } from '../projectile/projectiles.rules.ts';

/** A machine gun: seconds between two rounds, and what it fires (src/mechanics/projectile/projectiles.rules.ts). */
export interface MachineGun {
  readonly intervalSeconds: number;
  readonly projectile: ProjectileId;
}
/**
 * A vehicle's magazine: the seat that fires it and its rounds when full, before the room's
 * balance. A machine gun's magazine (`gun`) is what its seat's trigger fires; `trigger` marks a
 * heavy weapon fired by the trigger (the helicopter's rockets, the flak shell). `blastFactor`
 * widens the blast of its rounds (a bomber's heavy bombs), `intervalFactor` stretches the time
 * between two of them.
 */
export interface Magazine {
  readonly seat: SeatName;
  readonly rounds: number;
  readonly gun?: MachineGun;
  readonly trigger?: true;
  readonly blastFactor?: number;
  readonly intervalFactor?: number;
}
/** A vehicle's magazines, by supply key: the `magazines` part of its recipe. */
export type MagazinesSpec = Readonly<Record<string, Magazine | undefined>>;
/** The magazines of a room's vehicle, from its recipe as it joins. */
export const Magazines = new Refs<MagazinesSpec>();
/** Seconds between two rounds of a fighter's nose guns (one round per gun on the Spitfire). */
export const NOSE_GUN_INTERVAL_SECONDS = 0.06;
const GUNNER_INTERVAL_SECONDS = 0.09;
/** A machine gun holding `firingSeconds` of continuous fire. */
export const machineGun = (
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
/** A fighter's nose guns, fired by the pilot. */
export const noseGun = (intervalSeconds = NOSE_GUN_INTERVAL_SECONDS): Magazine =>
  machineGun('pilot', intervalSeconds);
/** A bomber gunner's machine gun. */
export const gunner = (seat: SeatName): Magazine => machineGun(seat, GUNNER_INTERVAL_SECONDS);
/** The tank's machine guns hold 90 s of fire. */
export const tankGun = (
  seat: SeatName,
  intervalSeconds: number,
  projectile: ProjectileId,
): Magazine => machineGun(seat, intervalSeconds, { firingSeconds: 90, projectile });
