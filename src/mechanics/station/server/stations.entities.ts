// The room's equipment stations (beds, radars, refuel points, fixed anti-aircraft guns,
// fortifications) as entities of its ECS world, their only copy (docs/ecs.md). A station keeps
// its slot for the whole game: players name it by slot (posts, beds), and a removed fortification
// leaves a retired station in its place. A fortification is one entity, both a ground structure
// (src/mechanics/buildable/server/structures.entities.ts) and a station.
import {
  Refs,
  attach,
  defineComponent,
  detach,
  has,
  spawn,
  tag,
  type Entity,
  type GameWorld,
} from '../../../engine/ecs/ecs.ts';
import { Durability, Magazine } from '../../../common/server/components.ts';
import { FIXED_DCA, isFixedDca, firesBullets } from '../../../catalog/fixed-flak.ts';
import { type EquipmentStation } from '../../shop/shop.rules.ts';
import { SHOP } from '../../../catalog/shop.ts';
import type { ServicedInstallation } from '../../supply-point/paid-service.rules.ts';

/** What a station is and where (its hit points and rounds are components): never changed in place. */
export type StationShape = EquipmentStation;
export const Station = new Refs<StationShape>();
/** A rapid-fire gun's fire credit (rounds it may fire at once) and when it last fired. */
export const RapidFire = defineComponent('RapidFire', {
  credit: Float64Array,
  lastShotAt: Float64Array,
});
/** Rounds a rapid-fire gun may fire at once. */
export const RAPID_CREDIT = 8;

/** Each world's stations by slot. */
const indexes = new WeakMap<GameWorld, Entity[]>();
function indexOf(world: GameWorld): Entity[] {
  let index = indexes.get(world);
  if (!index) indexes.set(world, (index = []));
  return index;
}

/** The entity of the station at `slot`, if there is one. */
export const stationAt = (world: GameWorld, slot: unknown): Entity | undefined =>
  Number.isInteger(slot) ? indexOf(world)[slot as number] : undefined;

/** Stations the room holds, retired ones included (their slots stay taken). */
export const stationCount = (world: GameWorld): number => indexOf(world).length;

/** The station as snapshots send it, with its components' current values. */
export function stationView(world: GameWorld, entity: Entity): EquipmentStation {
  const view: EquipmentStation = { ...Station.get(entity)! };
  if (has(world, entity, Durability)) {
    view.hp = Durability.hp.get(entity);
    view.maxHp = Durability.maxHp.get(entity);
  }
  if (has(world, entity, Magazine)) view.ammo = Magazine.ammo.get(entity);
  return view;
}

/** The station at `slot` as snapshots send it. */
export function stationOf(world: GameWorld, slot: unknown): EquipmentStation | undefined {
  const entity = stationAt(world, slot);
  return entity === undefined ? undefined : stationView(world, entity);
}

/** The bed at `slot`, if that station is a bed. */
export function bedAt(world: GameWorld, slot: unknown): EquipmentStation | undefined {
  const station = stationOf(world, slot);
  return station?.kind === 'bed' ? station : undefined;
}

/** The room's stations, by slot. */
export const stationList = (world: GameWorld): EquipmentStation[] =>
  indexOf(world).map((entity) => stationView(world, entity));

function addStation(world: GameWorld, entity: Entity, shape: StationShape): void {
  Station.set(entity, shape);
  tag(world, entity, Station);
  indexOf(world)[shape.slot] = entity;
}

/** A bought station is set up where its parcel landed or where its buyer put it. */
export function installStation(
  world: GameWorld,
  kind: string,
  placement: { x: number; y: number; z: number; angle?: number },
): void {
  const entity = spawn(world);
  addStation(world, entity, {
    ...placement,
    kind,
    name: SHOP[kind as keyof typeof SHOP].name,
    slot: stationCount(world),
  });
  if (isFixedDca(kind)) attach(world, entity, Magazine, { ammo: FIXED_DCA[kind].ammo });
  if (firesBullets(kind))
    attach(world, entity, RapidFire, { credit: RAPID_CREDIT, lastShotAt: -Infinity });
}

/**
 * A fortification's entity (a ground structure) becomes a station too: posts, refills. Its hit
 * points and rounds are the structure's.
 */
export function fortifyStation(
  world: GameWorld,
  entity: Entity,
  shape: Pick<StationShape, 'x' | 'y' | 'z' | 'kind'> & Record<string, unknown>,
): void {
  addStation(world, entity, { ...shape, slot: stationCount(world) });
}

/**
 * The station at `slot` goes (its fortification is being removed): its slot stays, retired. Its
 * entity stays the structure's until that is removed.
 */
export function retireStation(world: GameWorld, slot: number): void {
  const entity = indexOf(world)[slot];
  const { x, y, z } = Station.get(entity)!;
  Station.set(entity, undefined);
  detach(world, entity, Station);
  addStation(world, spawn(world), { kind: 'retired', slot, x, y, z });
}

/** The stations the paid service may refill (src/mechanics/supply-point/paid-service.rules.ts). */
export const servicedStations = (world: GameWorld): ServicedInstallation[] =>
  indexOf(world).map((entity) => ({
    ...stationView(world, entity),
    setAmmo: (ammo: number) => Magazine.ammo.set(entity, ammo),
  }));
