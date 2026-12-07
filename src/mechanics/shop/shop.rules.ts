import type { VehicleProfile } from '../vehicle/vehicle-profile.components.ts';
import type { FootprintQuery } from '../../engine/physics/solid-query.ts';
import { VEHICLES } from '../../catalog/vehicles.ts';
import { FIXED_DCA } from '../../catalog/fixed-flak.ts';
import { equipmentFootprint } from '../../catalog/equipment.ts';
import { SHOP, type ShopItem, type ShopKey } from '../../catalog/shop.ts';
import type { PlacementFootprint } from './shop.components.ts';
import { MAP } from '../../common/scale.ts';
import { OFFICE_LAYOUT } from '../../world/office/office-layout.rules.ts';

/** How far from the builder equipment can be placed (horizontally), in world units. */
export const PLACEMENT_REACH = MAP.metres(9);
/** The preview stops a little inside the reach, so that the click that follows is accepted. */
export const PLACEMENT_PREVIEW_FRACTION = 0.97;
/**
 * The server accepts a pose a little beyond the reach: the body it knows is the last one
 * reported, the client's own may be a step ahead, and a pose computed exactly at the limit is
 * refused by a strict comparison about once in two.
 */
export const PLACEMENT_SLACK = MAP.metres(0.5);

/** A fixed gun or installation of the base, by its slot in the room's equipment. */
export interface EquipmentStation {
  x: number;
  y: number;
  z: number;
  kind: string;
  slot: number;
  name?: string;
  angle?: number;
  ammo?: number;
  /** Hit points, for a station that can be destroyed (fortifications). */
  hp?: number;
  maxHp?: number;
}
const SHOP_BY_KEY: Readonly<Record<string, ShopItem | undefined>> = SHOP;
const VEHICLE_BY_KEY: Readonly<Record<string, VehicleProfile | undefined>> = VEHICLES;
const FIXED_DCA_BY_KEY: Readonly<
  Record<string, (typeof FIXED_DCA)[keyof typeof FIXED_DCA] | undefined>
> = FIXED_DCA;
/** Room balance multipliers (only the price factor is read here). */
export interface PriceBalance {
  prices: number;
}
export function shopPrice(key: string, installed = 0, balance: PriceBalance | null = null): number {
  if (balance) return Math.round(shopPrice(key, installed) * balance.prices * 100) / 100;
  const item = Object.hasOwn(SHOP, key) ? SHOP_BY_KEY[key] : undefined;
  if (!item) return Infinity;
  const price = item.cost + (item.priceStep ?? 0) * Math.max(0, installed);
  return Math.min(item.priceCap ?? Infinity, price);
}
export function placementAhead(
  body: { x: number; y: number; z: number; face: number },
  distance = 5,
): { x: number; y: number; z: number } {
  return {
    x: body.x + Math.sin(body.face) * MAP.metres(distance),
    y: body.y,
    z: body.z - Math.cos(body.face) * MAP.metres(distance),
  };
}
// The same footprint/support test runs in the browser and on the server's office
// colliders. Full base support, free headroom and nearby placement.
/** Candidate point; `angle` (yaw) is optional. */
export interface PlacementPoint {
  x: number;
  y: number;
  z: number;
  angle?: number;
}
/** An existing installation that blocks nearby placements. */
export interface OccupiedSpot {
  x: number;
  y: number;
  z: number;
  kind?: string;
  clearance?: number;
}
/** What a placement needs from the solids (SolidQuery, src/engine/physics/solid-query.ts). */
export interface PlacementGround {
  /** Flat tops carrying the whole footprint, highest first. */
  supports(query: FootprintQuery, up: number, down: number): number[];
  /** True when nothing stands in the headroom above `y`. */
  clear(query: FootprintQuery, y: number): boolean;
}
// The spacing two items keep: the placed item's own, else the other's, if either has one.
const spacing = (kind: string, other: string | undefined): number | undefined =>
  equipmentFootprint(kind)?.spacing ??
  (other === undefined ? undefined : equipmentFootprint(other)?.spacing);
function placementFootprint(kind: string): PlacementFootprint {
  const profile = VEHICLE_BY_KEY[kind];
  if (profile)
    return { halfX: profile.span / 2 + 1, halfZ: profile.length / 2 + 1, height: 4, rugged: true };
  const dca = FIXED_DCA_BY_KEY[kind];
  return (
    equipmentFootprint(kind) ?? {
      halfX: dca?.clearance ?? 2.1,
      halfZ: dca?.clearance ?? 1.5,
      height: dca?.height ?? 3.2,
    }
  );
}
export function supportedPlacement(
  point: PlacementPoint,
  ground: PlacementGround | null,
  occupied: readonly OccupiedSpot[] = [],
  kind = 'dca',
  /** How far above and below the aimed height a support is looked for (world units). */
  window = { up: MAP.metres(2), down: MAP.metres(6) },
): PlacementPoint | null {
  if (!ground) return null;
  const footprint = placementFootprint(kind);
  const localRx = MAP.metres(footprint.halfX),
    localRz = MAP.metres(footprint.halfZ),
    height = MAP.metres(footprint.height);
  const angle = Number.isFinite(point.angle) ? (point.angle as number) : 0;
  const rx = Math.abs(Math.cos(angle)) * localRx + Math.abs(Math.sin(angle)) * localRz;
  const query: FootprintQuery = {
    x: point.x,
    y: point.y,
    z: point.z,
    angle,
    rx: localRx,
    rz: localRz,
    height,
    ...(footprint.rugged ? { rugged: true } : {}),
  };
  const surfaces = ground.supports(query, window.up, window.down);
  for (const y of surfaces) {
    const blocked = !ground.clear(query, y);
    if (
      blocked ||
      occupied.some((other) => {
        const kept = spacing(kind, other.kind);
        return (
          Math.abs(other.y - y) < height &&
          Math.hypot(other.x - point.x, other.z - point.z) <
            (other.clearance
              ? other.clearance + rx
              : kept !== undefined
                ? MAP.metres(kept) + rx
                : Math.max(
                    MAP.metres(5),
                    rx + MAP.metres(FIXED_DCA_BY_KEY[other.kind ?? '']?.clearance ?? 0),
                  ))
        );
      })
    )
      continue;
    return {
      x: point.x,
      y: y + 0.00005,
      z: point.z,
      ...(Number.isFinite(point.angle) ? { angle } : {}),
    };
  }
  return null;
}

/** A signed purchase order, paid from the common fund; `placed` once its item stands or falls. */
export interface Purchase {
  token: string;
  owner: string;
  item: ShopKey;
  price: number;
  placed: boolean;
}

// Include prepaid, unplaced installations in the next quote.
/** The part of a room snapshot that counts purchases. */
export interface PurchaseSnapshot {
  equipment?: readonly { kind: string; free?: boolean }[];
  deliveries?: readonly { item: string }[];
  pendingInstallations?: Partial<Record<string, number>>;
}
export function purchaseCount(snapshot: PurchaseSnapshot, kind: string): number {
  return (
    (snapshot.equipment || []).filter((station) => station.kind === kind && !station.free).length +
    (snapshot.deliveries || []).filter((delivery) => delivery.item === kind).length +
    (snapshot.pendingInstallations?.[kind] || 0)
  );
}

/** The base's refuelling station, always there and free (`initialStation` of snapshots). */
export function initialStation() {
  const base = OFFICE_LAYOUT.base;
  return {
    x: base.originX + base.refuelOffsetX,
    y: base.deckY + 0.00005,
    z: base.originZ + base.refuelOffsetZ,
    slot: -1,
    kind: 'refuel',
    name: 'Ravitaillement Alpha',
    free: true,
  };
}
