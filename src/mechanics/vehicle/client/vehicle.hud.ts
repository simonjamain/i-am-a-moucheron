// A vehicle's command help, by seat (shown bottom left, src/app/client/live-hud.ts): each
// mechanic of its recipe adds its lines, in this order.
import { VEHICLE_PROFILES, isPassengerSeat } from '../../../catalog/vehicles.ts';
import { crewPost } from '../../turret/client/crew-posts.rules.ts';
import { wheelsHints } from '../../wheels/client/wheels.hud.ts';
import { flightHints } from '../../flight/client/flight.hud.ts';
import { rotorHints } from '../../rotor/client/rotor.hud.ts';
import { aimHints } from '../../turret/client/turret.hud.ts';
import { heavyGunHints } from '../../heavy-gun/client/heavy-gun.hud.ts';
import { machineGunHints } from '../../machine-gun/client/machine-gun.hud.ts';
import { builderHints } from '../../builder/client/builder.hud.ts';
import {
  seatingHints,
  type HintItem,
  type SeatHudContext,
} from '../../seating/client/seating.hud.ts';

const PARTS: readonly ((context: SeatHudContext) => HintItem[])[] = [
  wheelsHints,
  flightHints,
  rotorHints,
  aimHints,
  heavyGunHints,
  machineGunHints,
  builderHints,
  seatingHints,
];

/** The help of `seat` in a vehicle of `type` (none for an unknown type). */
export function vehicleHints(
  { type }: { type: string },
  seat: string | null | undefined,
  build: boolean,
): HintItem[] {
  if (!Object.hasOwn(VEHICLE_PROFILES, type)) return [];
  const profile = VEHICLE_PROFILES[type];
  const seatName = seat ?? '';
  const post =
    seatName && seatName !== 'pilot' && !isPassengerSeat(seatName)
      ? crewPost(type, seatName)
      : null;
  const context: SeatHudContext = { profile, seat: seatName, post, build };
  return PARTS.flatMap((part) => part(context));
}
