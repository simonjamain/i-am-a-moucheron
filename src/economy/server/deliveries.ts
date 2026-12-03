// Parcels falling under their parachute, as entities of the room's ECS world (docs/ecs.md),
// and the system of its step (src/app/server/room-schedule.ts) that lands them.
import { Refs, despawn, idOf, slots, spawn, tag, type GameWorld } from '../../engine/ecs/ecs.ts';
import { ACTOR_UNIT } from '../../common/scale.ts';
import { VEHICLES, type VehicleType } from '../../vehicles/fleet.ts';
import { deliveryHeightAt, deliveryLanding, type Parcel } from '../delivery.ts';
import { groundFor } from '../../office/server/office-physics.ts';
import { initialStation } from '../equipment.ts';
import type { RoomSystem } from '../../common/server/room.ts';
import type { Collider } from '../../engine/physics/oriented-collider.ts';
import type { Room } from '../../common/server/room.ts';
import { roomVehicles } from '../../vehicles/server/room-vehicles.ts';

/** The parcel an entity stands for. */
export const Dropped = new Refs<Parcel>();

export function dropParcel(world: GameWorld, parcel: Parcel): void {
  const entity = spawn(world);
  Dropped.set(entity, parcel);
  tag(world, entity, Dropped);
}

/** The parcels still falling, in order of their drop. */
export const parcels = (world: GameWorld): Parcel[] =>
  slots(world, [Dropped])
    .map((slot) => Dropped.get(slot)!)
    .sort((first, second) => first.startedAt - second.startedAt);

/** What the landing of parcels asks of the room's rules (src/app/server/game.ts). */
interface DeliveryRules {
  /** The layout's solids the parcels land on. */
  readonly solids: readonly Collider[];
  createVehicle(room: Room, type: string, origin: string, placement: Placement): unknown;
  installEquipment(room: Room, kind: string, placement: Placement): void;
}
type Placement = { x: number; y: number; z: number; angle?: number };
/** A parcel lands on what is under it, then becomes its vehicle or equipment. */
export const landDeliveries: RoomSystem<DeliveryRules> = (world, _seconds, { game, room, now }) => {
  for (const slot of [...slots(world, [Dropped])]) {
    const parcel = Dropped.get(slot)!;
    const landing = deliveryLanding(parcel, groundFor(room.layout, game.solids), [
      ...room.equipment,
      initialStation(),
      ...[...roomVehicles(room.world)]
        .filter((vehicle) => vehicle.state.landed)
        .map((vehicle) => ({
          x: vehicle.state.p[0],
          y: vehicle.state.p[1],
          z: vehicle.state.p[2],
          clearance: (VEHICLES[vehicle.type as VehicleType].span * ACTOR_UNIT) / 2,
        })),
    ]);
    parcel.landingY = landing?.y ?? 0.00005;
    parcel.y = deliveryHeightAt(parcel, now);
    parcel.at = now;
    if (!landing) {
      parcel.y = Math.max(0.00005, parcel.y);
      continue;
    }
    if (parcel.y > landing.y) continue;
    Dropped.set(slot, undefined);
    despawn(world, idOf(slot));
    if (Object.hasOwn(VEHICLES, parcel.item))
      game.createVehicle(room, parcel.item, 'purchase', landing);
    else game.installEquipment(room, parcel.item, landing);
  }
};
