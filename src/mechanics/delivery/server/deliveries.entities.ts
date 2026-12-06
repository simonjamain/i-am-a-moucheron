// Parcels falling under their parachute, as entities of the room's ECS world (docs/ecs.md),
// their only copy, and the system of its step (src/app/server/room-schedule.ts) that lands them.
import {
  Refs,
  attach,
  defineComponent,
  despawn,
  idOf,
  slots,
  spawn,
  tag,
  type Entity,
  type GameWorld,
} from '../../../engine/ecs/ecs.ts';
import { ACTOR_UNIT } from '../../../common/scale.ts';
import { VEHICLES, type VehicleType } from '../../../catalog/vehicles.ts';
import { deliveryHeightAt, deliveryLanding, type Parcel } from '../delivery.components.ts';
import { groundFor } from '../../../world/office/server/office.physics.ts';
import { initialStation } from '../../shop/shop.rules.ts';
import type { RoomSystem } from '../../../common/server/room.ts';
import type { Collider } from '../../../engine/physics/oriented-collider.ts';
import type { Room } from '../../../common/server/room.ts';
import { roomVehicles } from '../../vehicle/server/room-vehicles.entities.ts';
import { installStation, stationList } from '../../station/server/stations.entities.ts';

/** What a parcel is, where it was dropped and when: what does not change as it falls. */
export type ParcelDrop = Omit<Parcel, 'y' | 'landingY' | 'at'>;
/** The parcel's drop. */
export const Dropped = new Refs<ParcelDrop>();
/** Its fall: its height and where it will land, at the server clock `at` (ms). */
export const ParcelFall = defineComponent('ParcelFall', {
  y: Float64Array,
  landingY: Float64Array,
  at: Float64Array,
});

export function dropParcel(world: GameWorld, parcel: Parcel): void {
  const { y, landingY, at, ...drop } = parcel;
  const entity = spawn(world);
  Dropped.set(entity, drop);
  tag(world, entity, Dropped);
  attach(world, entity, ParcelFall, { y, landingY: landingY ?? 0.00005, at });
}

/** The parcel as snapshots send it. */
const parcelView = (entity: Entity): Parcel => ({
  ...Dropped.get(entity)!,
  y: ParcelFall.y.get(entity),
  landingY: ParcelFall.landingY.get(entity),
  at: ParcelFall.at.get(entity),
});

/** The parcels still falling, in order of their drop. */
export const parcels = (world: GameWorld): Parcel[] =>
  slots(world, [Dropped, ParcelFall])
    .map((slot) => parcelView(idOf(slot)))
    .sort((first, second) => first.startedAt - second.startedAt);

/** What the landing of parcels asks of the room's rules (src/app/server/game.ts). */
interface DeliveryRules {
  /** The layout's solids the parcels land on. */
  readonly solids: readonly Collider[];
  createVehicle(room: Room, type: string, origin: string, placement: Placement): unknown;
}
type Placement = { x: number; y: number; z: number; angle?: number };
/** A parcel lands on what is under it, then becomes its vehicle or equipment. */
export const landDeliveries: RoomSystem<DeliveryRules> = (world, _seconds, { game, room, now }) => {
  for (const slot of [...slots(world, [Dropped, ParcelFall])]) {
    const parcel = parcelView(idOf(slot));
    const landing = deliveryLanding(parcel, groundFor(room.layout, game.solids), [
      ...stationList(world),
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
    const landingY = landing?.y ?? 0.00005;
    const y = deliveryHeightAt({ ...parcel, landingY }, now);
    ParcelFall.landingY.array[slot] = landingY;
    ParcelFall.y.array[slot] = landing ? y : Math.max(0.00005, y);
    ParcelFall.at.array[slot] = now;
    if (!landing || y > landing.y) continue;
    Dropped.set(slot, undefined);
    despawn(world, idOf(slot));
    if (Object.hasOwn(VEHICLES, parcel.item))
      game.createVehicle(room, parcel.item, 'purchase', landing);
    else installStation(world, parcel.item, landing);
  }
};
