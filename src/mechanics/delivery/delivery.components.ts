import type { VehicleProfile } from '../vehicle/vehicle-profile.components.ts';
import { MAP, ACTOR_UNIT } from '../../common/scale.ts';
import { VEHICLES } from '../../catalog/vehicles.ts';
import { supportedPlacement } from '../shop/shop.rules.ts';
import type { OccupiedSpot, PlacementGround, PlacementPoint } from '../shop/shop.rules.ts';
import type { VehicleType } from '../../catalog/vehicles.ts';
import type { Vec3Like } from '../../common/types.ts';

const PROFILES: Readonly<Record<string, VehicleProfile | undefined>> = VEHICLES;

/** An airdrop in flight: item key, drop point and optional fall timing. */
export interface Delivery {
  item: string;
  x: number;
  y: number;
  z: number;
  fromY?: number;
  startedAt?: number;
  at?: number;
  landingY?: number;
}
/** A parcel falling toward its drop point, as the room keeps it and its snapshots send it. */
export interface Parcel extends Delivery {
  /** The purchase it fulfils. */
  token: string;
  fromY: number;
  startedAt: number;
  /** Server clock (ms) of its last height (`y`). */
  at: number;
}
/** The carrier fields read to pick a drop point. */
export interface DeliveryCarrier {
  type: VehicleType;
  state: { p: Vec3Like };
}
// World-space metres per second: the previous scaled 1 mm/s looked stationary
// for several minutes after a drop from a plane above the office furniture;
// 1 m/s then looked like a free fall, so equipment falls three times slower.
export const DELIVERY_SPEED = 1 / 3;
// Absolute server time is shared by simulation and rendering; no accumulated
// snapshot deltas and no visual freeze while waiting for the next snapshot.
/** What a falling thing's height is read from: a parcel, or a Castor volant's construction. */
export interface Falling {
  fromY?: number;
  y?: number;
  startedAt?: number;
  at?: number;
  landingY?: number;
}
export function deliveryHeightAt(delivery: Falling, now: number): number {
  const from = (delivery.fromY ?? delivery.y) as number;
  const at = (delivery.startedAt ?? delivery.at) as number;
  return Math.max(
    delivery.landingY ?? 0.00005,
    from - DELIVERY_SPEED * Math.max(0, (now - at) / 1000),
  );
}
export function deliveryLanding(
  delivery: Delivery,
  ground: PlacementGround | null,
  occupied: readonly OccupiedSpot[] = [],
): PlacementPoint | null {
  const point = supportedPlacement(
    { x: delivery.x, y: delivery.y, z: delivery.z },
    ground,
    occupied,
    delivery.item,
    // Anything below, however far: it falls from the carrier's height.
    { up: 0, down: delivery.y + 1 },
  );
  return point && point.y <= delivery.y + 0.0001 ? point : null;
}
export function deliveryStart(
  carrier: DeliveryCarrier,
  item: string,
  sequence: number,
  ground: PlacementGround | null,
  occupied: readonly OccupiedSpot[],
): Delivery | null {
  const profile = PROFILES[item];
  const spacing =
    (profile ? Math.max(profile.span, profile.length) * ACTOR_UNIT : MAP.metres(8)) + MAP.metres(8);
  // Spiral reserves distinct nearby columns for repeated drops.
  for (let attempt = 0; attempt < 1024; attempt++) {
    const slot = sequence + attempt,
      angle = slot * 2.399963229728653;
    const radius =
      Math.max(VEHICLES[carrier.type].span, VEHICLES[carrier.type].length) * ACTOR_UNIT +
      spacing * Math.sqrt(slot + 1);
    const delivery: Delivery = {
      item,
      x: carrier.state.p[0] + Math.cos(angle) * radius,
      y: Math.max(carrier.state.p[1], 0) + MAP.metres(8),
      z: carrier.state.p[2] + Math.sin(angle) * radius,
    };
    if (Math.abs(delivery.x) > 4 || Math.abs(delivery.z) > 3.4) continue;
    if (occupied.some((other) => Math.hypot(other.x - delivery.x, other.z - delivery.z) < spacing))
      continue;
    if (deliveryLanding(delivery, ground, occupied)) return delivery;
  }
  return null;
}
