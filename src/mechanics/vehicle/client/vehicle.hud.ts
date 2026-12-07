// A vehicle's HUD, by seat: the command help (bottom left, src/app/client/live-hud.ts) and the
// two equipment rails (src/app/client/hud.ts). Each mechanic of its recipe adds its part.
import { isPassengerSeat } from '../../seating/seat-names.rules.ts';
import { VEHICLE_PROFILES } from '../../../catalog/vehicles.ts';
import { crewPost } from '../../turret/client/crew-posts.rules.ts';
import { wheelsHints, wheelsRail } from '../../wheels/client/wheels.hud.ts';
import { flightHints, flightRail } from '../../flight/client/flight.hud.ts';
import { rotorHints, rotorRail } from '../../rotor/client/rotor.hud.ts';
import { aimHints } from '../../turret/client/turret.hud.ts';
import { heavyGunHints, heavyGunReadouts } from '../../heavy-gun/client/heavy-gun.hud.ts';
import { machineGunHints, machineGunReadouts } from '../../machine-gun/client/machine-gun.hud.ts';
import { builderHints } from '../../builder/client/builder.hud.ts';
import { supplyPointReadouts } from '../../supply-point/client/supply-point.hud.ts';
import {
  seatRail,
  seatingHints,
  type HintItem,
  type Rail,
  type SeatHudContext,
  type SeatReadings,
} from '../../seating/client/seating.hud.ts';

/** The command help's parts, in the order they are listed. */
const HINTS: readonly ((context: SeatHudContext) => HintItem[])[] = [
  wheelsHints,
  flightHints,
  rotorHints,
  aimHints,
  heavyGunHints,
  machineGunHints,
  builderHints,
  seatingHints,
];
/** The left rail: the first part that drives this seat, else the passenger's or gunner's. */
const MOTION_RAILS = [wheelsRail, flightRail, rotorRail, seatRail];
/** The right rail's weapons and tools. */
const READOUTS = [heavyGunReadouts, machineGunReadouts, supplyPointReadouts];

function seatContext(type: string, seat: string | null | undefined, build = false) {
  if (!Object.hasOwn(VEHICLE_PROFILES, type)) return null;
  const seatName = seat ?? '';
  const post =
    seatName && seatName !== 'pilot' && !isPassengerSeat(seatName)
      ? crewPost(type, seatName)
      : null;
  return { profile: VEHICLE_PROFILES[type], seat: seatName, post, build } satisfies SeatHudContext;
}

/** The help of `seat` in a vehicle of `type` (none for an unknown type). */
export function vehicleHints(
  { type }: { type: string },
  seat: string | null | undefined,
  build: boolean,
): HintItem[] {
  const context = seatContext(type, seat, build);
  return context ? HINTS.flatMap((part) => part(context)) : [];
}

/** A vehicle seat's two rails; a change of `focus` opens their details. */
export interface VehiclePanel {
  left: Rail;
  right: Rail;
  focus?: string;
}

/**
 * The rails of `seat` in a vehicle of `type`: how it moves on the left, its weapons on the
 * right (those of the click first, the others one per row).
 */
export function vehiclePanel(
  type: string,
  seat: string | null | undefined,
  readings: SeatReadings,
): VehiclePanel | null {
  const context = seatContext(type, seat);
  if (!context) return null;
  const left = MOTION_RAILS.map((rail) => rail(context, readings)).find((rail) => rail) ?? [
    'POSTE',
    readings.health,
  ];
  const readouts = READOUTS.flatMap((part) => part(context, readings)).sort(
    (first, second) => Number(second.onClick) - Number(first.onClick),
  );
  const [main, ...others] = readouts;
  const right = main
    ? [
        main.name,
        main.left,
        ...(main.details ?? []),
        ...others.map((readout) => `${readout.name} ${readout.left}`),
      ]
    : ['ARMEMENT', 'Aucun'];
  return { left, right, focus: main?.focus };
}
