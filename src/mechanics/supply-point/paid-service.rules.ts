import { VEHICLES } from '../../catalog/vehicles.ts';
import { SERVICE_RADIUS, type SupplyPointSpec } from './supply-point.components.ts';
import { levelOf } from '../delivery/airdrop.rules.ts';
import { isTurret, turretSpec } from '../../catalog/turrets.ts';
import { FORTIFICATIONS } from '../../catalog/fortifications.ts';
import { distanceToSegment } from '../ground-walk/ground-navigation.rules.ts';
import { FIXED_DCA, firesBullets } from '../../catalog/fixed-flak.ts';
import { ammoCapacity, FUEL_SECONDS, SERVICE_SECONDS } from '../magazine/logistics.rules.ts';
import type { MagazinesSpec } from '../magazine/magazine.components.ts';
import type { AmmoLoad, Installation, SupplyBalance } from '../magazine/logistics.rules.ts';
import type { GroundStructure } from '../buildable/ground-defense.rules.ts';
import { distance } from '../../engine/vector.ts';
import { isKeyOf } from '../../engine/net/received.ts';
import type { HeavyKind } from '../magazine/armament.rules.ts';

/** The vehicle fields read and refilled by the paid service. */
export interface ServicedVehicle {
  type: string;
  state: { p: readonly number[]; hp: number; engine?: number; wing?: number };
  supplies: { servicing?: boolean; fuel: number; ammo: AmmoLoad; revision: number };
  /** Its magazines, refilled up to their full load. */
  readonly magazines: MagazinesSpec;
  /** Its own service sphere, when it serves the players near it (it then serves itself too). */
  readonly supplyPoint?: SupplyPointSpec;
}
/**
 * Installations; fixed DCA guns and fortifications also hold rounds and hit points, and say
 * where to write their refilled rounds.
 */
export interface ServicedInstallation extends Installation {
  ammo?: number;
  hp?: number;
  setAmmo?(ammo: number): void;
}
/**
 * A ground structure the service may repair or reload: its current values, and how to write
 * new ones (the server writes them to the structure's entity, src/mechanics/buildable/server/structures.entities.ts).
 */
export interface ServicedStructure extends Readonly<GroundStructure> {
  setHp(hp: number): void;
  setAmmo(ammo: number): void;
}
interface ServiceSource {
  position: readonly number[];
  radius: number;
}
interface ServiceNeed {
  cost: number;
  apply: (fraction: number) => void;
}
interface ServiceJob {
  needs: ServiceNeed[];
  cost: number;
  mark: () => void;
}
export interface PaidServiceResult {
  dollars: number;
  spent: number;
  recipients: number;
}

export const SERVICE_RATES = Object.freeze({
  hp: 0.01,
  fuel: 1 / 60,
  machineGun: 0.001,
  shell: 0.1,
  bomb: 0.2,
  missile: 0.5,
});

/** Price of one round of each heavy weapon (src/mechanics/magazine/armament.rules.ts); the rest are bullets. */
const HEAVY_ROUND_PRICES: Readonly<Record<HeavyKind, number>> = {
  rocket: SERVICE_RATES.shell,
  missile: SERVICE_RATES.missile,
  proximity: SERVICE_RATES.shell,
  dcaHeavy: SERVICE_RATES.shell,
  bomb: SERVICE_RATES.bomb,
  he: SERVICE_RATES.shell,
  ap: SERVICE_RATES.shell,
  antitank: SERVICE_RATES.shell,
};

/** Price of one round of the supply `key`. */
const ammoServiceRate = (key: string): number =>
  isKeyOf(HEAVY_ROUND_PRICES, key) ? HEAVY_ROUND_PRICES[key] : SERVICE_RATES.machineGun;

// No landed/velocity checks: stations work for aircraft in flight.
function serviceSources(
  installations: readonly Installation[],
  fleet: readonly ServicedVehicle[],
): ServiceSource[] {
  return [
    ...installations
      .filter((installation) => installation.kind === 'refuel')
      .map((installation) => ({
        position: [installation.x, installation.y, installation.z],
        radius: SERVICE_RADIUS,
      })),
    ...fleet
      .filter((vehicle) => vehicle.supplyPoint && vehicle.state.hp > 0)
      .map((vehicle) => ({ position: vehicle.state.p, radius: vehicle.supplyPoint!.radius })),
  ];
}

export function withinService(
  vehicle: ServicedVehicle,
  installations: readonly Installation[],
  fleet: readonly ServicedVehicle[] = [],
): boolean {
  if (vehicle.state.hp <= 0) return false;
  if (vehicle.supplyPoint) return true;
  const sources = serviceSources(installations, fleet);
  return sources.some(({ position, radius }) => distance(position, vehicle.state.p) <= radius);
}

// Max-min fairness by dollars spent per recipient, not by number of guns.
export function fairServiceShares(needs: readonly number[], dollars: number): number[] {
  const shares = needs.map(() => 0);
  let budget = Math.max(0, Number.isFinite(dollars) ? dollars : 0);
  let active = needs
    .map((cost, index) => ({ cost: Math.max(0, cost), index }))
    .filter((need) => need.cost > 0);
  while (active.length && budget > 1e-10) {
    const share = budget / active.length;
    const small = active.filter(({ cost, index }) => cost - shares[index] <= share);
    if (!small.length) {
      for (const { index } of active) shares[index] += share;
      break;
    }
    for (const { cost, index } of small) {
      const amount = Math.max(0, cost - shares[index]);
      shares[index] += amount;
      budget -= amount;
    }
    const done = new Set(small.map(({ index }) => index));
    active = active.filter(({ index }) => !done.has(index));
  }
  return shares;
}

// Server-only transaction: all sources and consumers share the same room budget.
// Called once per second by the authoritative room, never per client snapshot.
export function advancePaidService(
  fleet: readonly ServicedVehicle[],
  installations: readonly ServicedInstallation[],
  dollars: number,
  balance: Partial<SupplyBalance> = {},
  seconds: number = 1,
  structures: readonly ServicedStructure[] = [],
): PaidServiceResult {
  const elapsedSeconds = Math.max(0, Math.min(5, Number.isFinite(seconds) ? seconds : 0));
  const jobs: ServiceJob[] = [];
  for (const vehicle of fleet) {
    vehicle.supplies.servicing = withinService(vehicle, installations, fleet);
    if (!vehicle.supplies.servicing || !elapsedSeconds) continue;
    const needs: ServiceNeed[] = [];
    const maxHP =
      (VEHICLES as Record<string, { maxHP?: number } | undefined>)[vehicle.type]?.maxHP || 100;
    const hp = Math.min(Math.max(0, maxHP - vehicle.state.hp), maxHP * elapsedSeconds * 0.1);
    if (hp > 0)
      needs.push({
        cost: hp * SERVICE_RATES.hp,
        apply: (fraction) => (vehicle.state.hp += hp * fraction),
      });
    for (const key of ['engine', 'wing'] as const) {
      if (!Number.isFinite(vehicle.state[key])) continue;
      const change = Math.min(Math.max(0, 1 - vehicle.state[key]!), elapsedSeconds * 0.1);
      if (change > 0)
        needs.push({
          cost: change,
          apply: (fraction) => (vehicle.state[key]! += change * fraction),
        });
    }
    const cap = FUEL_SECONDS * (balance.fuel ?? 1);
    const fuel = Math.min(
      Math.max(0, cap - vehicle.supplies.fuel),
      (cap * elapsedSeconds) / SERVICE_SECONDS,
    );
    if (fuel > 0)
      needs.push({
        cost: fuel * SERVICE_RATES.fuel,
        apply: (fraction) => (vehicle.supplies.fuel += fuel * fraction),
      });
    for (const [key, current] of Object.entries(vehicle.supplies.ammo || {})) {
      const capAmmo = ammoCapacity(
        vehicle.magazines,
        key,
        balance.ammo === undefined ? null : (balance as SupplyBalance),
      );
      const amount = Math.min(
        Math.max(0, capAmmo - current),
        (capAmmo * elapsedSeconds) / SERVICE_SECONDS,
      );
      if (amount > 0)
        needs.push({
          cost: amount * ammoServiceRate(key),
          apply: (fraction) => (vehicle.supplies.ammo[key] += amount * fraction),
        });
    }
    const cost = needs.reduce((sum, need) => sum + need.cost, 0);
    if (cost > 0) jobs.push({ needs, cost, mark: () => vehicle.supplies.revision++ });
  }
  // Fixed DCA guns also compete for the same budget; no remote top-ups.
  // A shell requires a real supply source near the fixed emplacement.
  if (elapsedSeconds) {
    const sources = serviceSources(installations, fleet);
    for (const gun of installations) {
      const fortification = (FORTIFICATIONS as Record<string, { ammo: number } | undefined>)[
        gun.kind
      ];
      const capacity =
        fortification?.ammo ??
        (FIXED_DCA as Record<string, { ammo: number } | undefined>)[gun.kind]?.ammo;
      if (
        !capacity ||
        !gun.setAmmo ||
        !Number.isFinite(gun.ammo) ||
        gun.ammo! >= capacity ||
        gun.hp === 0
      )
        continue;
      if (
        !sources.some(
          ({ position, radius }) =>
            Math.hypot(gun.x - position[0], gun.y - position[1], gun.z - position[2]) <= radius,
        )
      )
        continue;
      const quantity = Math.min(
        capacity - gun.ammo!,
        (capacity * elapsedSeconds) / SERVICE_SECONDS,
      );
      const cost =
        quantity * (firesBullets(gun.kind) ? SERVICE_RATES.machineGun : SERVICE_RATES.shell);
      if (cost > 0)
        jobs.push({
          cost,
          needs: [{ cost, apply: (fraction) => gun.setAmmo!(gun.ammo! + quantity * fraction) }],
          mark: () => {},
        });
    }
  }
  // Structures with hit points (barricades, turrets, fortifications) compete in the same fair,
  // paid allocation as vehicles; a wall's nearest point (not just its center) must be within the
  // spherical service zone. Ruined ones (0 HP) stay ruined, preserving ground navigation;
  // rebuilding one requires a future explicit action.
  if (elapsedSeconds && structures.length) {
    const sources = serviceSources(installations, fleet);
    for (const wall of structures) {
      if (
        !Number.isFinite(wall.hp) ||
        !Number.isFinite(wall.maxHp) ||
        wall.hp! <= 0 ||
        wall.hp! >= wall.maxHp!
      )
        continue;
      if (
        !sources.some(({ position, radius }) =>
          wall.position
            ? Math.hypot(
                wall.position[0] - position[0],
                position[1] - levelOf(wall) - 0.025,
                wall.position[1] - position[2],
              ) <= radius
            : Math.hypot(
                distanceToSegment([position[0], position[2]], wall.a!, wall.b!),
                position[1] - 0.01,
              ) <= radius,
        )
      )
        continue;
      const amount = Math.min(wall.maxHp! - wall.hp!, wall.maxHp! * elapsedSeconds * 0.1);
      const cost = amount * SERVICE_RATES.hp;
      jobs.push({
        cost,
        needs: [
          {
            cost,
            apply: (fraction) => wall.setHp(Math.min(wall.maxHp!, wall.hp! + amount * fraction)),
          },
        ],
        mark: () => {},
      });
    }
    for (const sentry of structures) {
      if (!isTurret(sentry.kind) || sentry.hp! <= 0) continue;
      const capacity = turretSpec(sentry.kind).ammo;
      if (sentry.ammo! >= capacity) continue;
      if (
        !sources.some(
          ({ position, radius }) =>
            Math.hypot(
              sentry.position![0] - position[0],
              position[1] - levelOf(sentry) - 0.025,
              sentry.position![1] - position[2],
            ) <= radius,
        )
      )
        continue;
      const amount = Math.min(
        capacity - sentry.ammo!,
        (capacity * elapsedSeconds) / SERVICE_SECONDS,
      );
      const cost = amount * SERVICE_RATES.machineGun;
      if (cost > 0)
        jobs.push({
          cost,
          needs: [
            {
              cost,
              apply: (fraction) => sentry.setAmmo(sentry.ammo! + amount * fraction),
            },
          ],
          mark: () => {},
        });
    }
  }
  const shares = fairServiceShares(
    jobs.map((job) => job.cost),
    dollars,
  );
  let spent = 0;
  for (const [index, job] of jobs.entries()) {
    const paid = Math.min(job.cost, shares[index]);
    if (paid <= 0) continue;
    for (const need of job.needs) need.apply(paid / job.cost);
    job.mark();
    spent += paid;
  }
  return {
    dollars: Math.round((dollars - spent) * 1e6) / 1e6,
    spent,
    recipients: jobs.length,
  };
}
