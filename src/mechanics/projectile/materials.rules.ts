/**
 * What a projectile hits. A material carries the largest grazing angle (degrees, from the
 * surface: 0° is tangent) at which a projectile may still ricochet off it; src/mechanics/projectile/ricochet.rules.ts
 * takes the minimum of this and the projectile type's own limit. 0° never ricochets.
 * The list is closed and small on purpose: new materials (paper, wood, metal, glass...) are
 * added here and assigned to props without touching the ballistics. See docs/projectiles.md.
 */
import type { VehicleType } from '../../catalog/vehicles.ts';
import type { EnemyType } from '../waves/waves.rules.ts';

export interface Material {
  readonly ricochetMaxAngle: number;
}
const material = (frozen: Material): Material => Object.freeze(frozen);

export const MATERIALS = Object.freeze({
  /** Every office prop, furniture, wall and floor until they get finer materials. */
  decor: material({ ricochetMaxAngle: 10 }),
  /** The tank's plating: any projectile may bounce, only the projectile's own limit counts. */
  armor: material({ ricochetMaxAngle: 90 }),
  /** The other vehicles. */
  hull: material({ ricochetMaxAngle: 0 }),
  /** The beetle's shell. */
  carapace: material({ ricochetMaxAngle: 12 }),
  /** Other insects and the players. */
  flesh: material({ ricochetMaxAngle: 0 }),
} satisfies Record<string, Material>);

export type MaterialId = keyof typeof MATERIALS;

/** Vehicles not listed are `hull`: only the tank is armoured. */
const VEHICLE_MATERIALS: Readonly<Partial<Record<VehicleType, MaterialId>>> = { tank: 'armor' };
/** Insects not listed are `flesh`: only the beetle ("brute" in the waves) carries a carapace. */
const INSECT_MATERIALS: Readonly<Partial<Record<EnemyType, MaterialId>>> = { brute: 'carapace' };

const listed = (
  table: Readonly<Partial<Record<string, MaterialId>>>,
  type: string | undefined,
): MaterialId | undefined =>
  type !== undefined && Object.hasOwn(table, type) ? table[type] : undefined;

export const vehicleMaterial = (type: string | undefined): MaterialId =>
  listed(VEHICLE_MATERIALS, type) ?? 'hull';

export const insectMaterial = (type: string | undefined): MaterialId =>
  listed(INSECT_MATERIALS, type) ?? 'flesh';
