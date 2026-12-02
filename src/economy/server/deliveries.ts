// Parcels falling under their parachute, as a system of the room's step
// (src/app/server/room-schedule.ts).
import { ACTOR_UNIT } from '../../common/scale.ts';
import { VEHICLES, type VehicleType } from '../../vehicles/fleet.ts';
import { deliveryHeightAt, deliveryLanding } from '../delivery.ts';
import { groundFor, initialStation, values } from '../../app/server/game.js';
import type { RoomSystem } from '../../app/server/room-schedule.ts';

/** A parcel lands on what is under it, then becomes its vehicle or equipment. */
export const landDeliveries: RoomSystem = (_world, _seconds, { game, room, now }) => {
  for (const delivery of room.deliveries) {
    const landing = deliveryLanding(delivery, groundFor(room.layout, game.solids), [
      ...room.equipment,
      initialStation(),
      ...values(room.vehicles)
        .filter((vehicle: any) => vehicle.state.landed)
        .map((vehicle: any) => ({
          x: vehicle.state.p[0],
          y: vehicle.state.p[1],
          z: vehicle.state.p[2],
          clearance: (VEHICLES[vehicle.type as VehicleType].span * ACTOR_UNIT) / 2,
        })),
    ]);
    delivery.fromY ??= delivery.y;
    delivery.startedAt ??= delivery.at;
    delivery.landingY = landing?.y ?? 0.00005;
    delivery.y = deliveryHeightAt(delivery, now);
    delivery.at = now;
    if (!landing) {
      delivery.y = Math.max(0.00005, delivery.y);
      continue;
    }
    if (delivery.y > landing.y) continue;
    if (Object.hasOwn(VEHICLES, delivery.item))
      game.createVehicle(room, delivery.item, 'purchase', landing);
    else game.installEquipment(room, delivery.item, landing);
    delivery.done = true;
  }
  room.deliveries = room.deliveries.filter((delivery: any) => !delivery.done);
};
