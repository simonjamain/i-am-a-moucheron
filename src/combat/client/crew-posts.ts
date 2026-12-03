// What a crew seat (any seat but the pilot's and the Castor volant's passengers) gives the
// player who takes it: which gun it aims, how far, through which sight, and what else it
// fires. One table per vehicle type and seat, read instead of asking the vehicle its type.
import { HELI } from '../../vehicles/helicopter.ts';
import { isPassengerSeat } from '../../vehicles/fleet.ts';
import { TANK_GUN_MAX_PITCH, TANK_MG } from '../armament.ts';

export interface CrewPost {
  /** Index of the gun mount the seat aims (`userData.turrets` of the model). */
  mount: number;
  /** Elevation limits of the aim (rad). */
  pitch: { min: number; max: number };
  /**
   * The view: over the gun (`gunner`), from under the belly (`belly`), through the heavy
   * gun's scope with the hull in view (`scope`), or the helicopter's chin turret (`chin`).
   */
  sight: 'gunner' | 'belly' | 'scope' | 'chin';
  /** Seconds between machine-gun rounds for the selected ammunition; null: no machine gun. */
  gunInterval: (ammo: string) => number | null;
  /** The click fires the heavy gun; the machine gun is then on Space. */
  heavyGun?: boolean;
  /** C: look around through the scope without firing. */
  observe?: boolean;
  /** The barrel recoils after a heavy round. */
  recoil?: boolean;
  /** The camera takes the barrel's elevation (the flak gun's sight). */
  sightOnBarrel?: boolean;
  /** Space: the guided missile, a second press detonates it. */
  missile?: boolean;
  /** R: switches the heavy gun's shell (HE ↔ AP). */
  shells?: boolean;
  /** An anti-aircraft gun: flak elevation limits and a time fuse set with the wheel. */
  antiAir?: boolean;
}

const GUNNER: CrewPost = {
  mount: 0,
  pitch: { min: -0.05, max: 1.2 },
  sight: 'gunner',
  gunInterval: () => 0.09,
};
const SEATS: Readonly<Record<string, Partial<CrewPost>>> = {
  ventral: { mount: 2, pitch: { min: -1.5, max: -0.05 }, sight: 'belly' },
  tail: { mount: 1 },
  top: { mount: 1 },
};
const tankMachineGun = (ammo: string) => TANK_MG[ammo as keyof typeof TANK_MG].interval;
const VEHICLES: Readonly<Record<string, Readonly<Record<string, Partial<CrewPost>>>>> = {
  tank: {
    cannon: {
      pitch: { min: -0.65, max: TANK_GUN_MAX_PITCH },
      sight: 'scope',
      gunInterval: tankMachineGun,
      heavyGun: true,
      observe: true,
      recoil: true,
      shells: true,
    },
    top: { pitch: { min: -0.65, max: 1.2 }, gunInterval: tankMachineGun },
  },
  flaktruck: {
    cannon: {
      sight: 'scope',
      gunInterval: () => null,
      heavyGun: true,
      sightOnBarrel: true,
      antiAir: true,
    },
  },
  helicopter: {
    copilot: {
      pitch: { min: HELI.minPitch, max: HELI.maxPitch },
      sight: 'chin',
      gunInterval: () => HELI.gunInterval,
      missile: true,
    },
  },
};

/** The post of `seat` aboard a vehicle of `type`. */
export const crewPost = (type: string, seat: string): CrewPost => ({
  ...GUNNER,
  ...SEATS[seat],
  ...VEHICLES[type]?.[seat],
});

/** The post the player holds aboard a vehicle, if any (not the pilot's, nor a passenger's). */
export const crewPostOf = (player: {
  vehicle?: { type: string } | null;
  seat?: string | null;
}): CrewPost | null =>
  player.vehicle && player.seat && player.seat !== 'pilot' && !isPassengerSeat(player.seat)
    ? crewPost(player.vehicle.type, player.seat)
    : null;
