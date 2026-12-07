// Heavy weapons (rockets, missiles, bombs, tank shells, proximity shells, heavy
// gun) are simulated by the player who fires them, like machine guns: flight,
// collisions and damage are computed in the shooter's browser, then reported
// to the server, which only debits ammunition, applies the reported damage and
// tells the other players. This module is the shared simulation, moved from the
// server unchanged; it works on a `world` view supplied by the caller:
//
//   solidSegment(from, to)      first solid met by the step from→to: { fraction, normal } or
//                               null (boxes and prop triangles, see SolidQuery)
//   solidNearest(point, radius) distance to the nearest solid within radius, or null
//                               (proximity fuses)
//   frames(time)                enemy samples indexed like `roster` ([] outside combat)
//   roster, killed(index)       enemy profiles and already defeated indices
//   vehicles                    [{ id, type, state: { p, q, hp } }]
//   players                     [{ id, p }] alive players outside vehicles
//   equipment                   [{ x, y, z }] ground equipment (proximity fuse)
//   guidance(projectile)        missile direction, or null when not guided
//   missileLost(projectile)     true when the launching helicopter is gone
import { MAP, enemySizeFactor, INSECT_SCALE, MIDGE_SPHERE_RADIUS } from '../../common/scale.ts';
import { AP_PIERCE_KEEP, HEAVY, heavyDamage } from '../magazine/armament.rules.ts';
import { VEHICLES } from '../../catalog/vehicles.ts';
import { integrateOrdnance, segmentSphere } from './ordnance.components.ts';
import { add, addScaled, dot, lerp, normalize, scale, subtract } from '../../engine/vector.ts';
import { sweptSphereMayTouch } from '../../engine/physics/swept-broadphase.ts';
import { PROJECTILES } from '../projectile/projectiles.rules.ts';
import { bounce } from '../projectile/ricochet.rules.ts';
import { vehicleMaterial, insectMaterial } from '../projectile/materials.rules.ts';
import { steerMissile } from '../rotor/helicopter.rules.ts';
import {
  sweptVehicle,
  proximityRadius,
  fuseSegment,
  sweptSphereProximity,
  closestSphereProximity,
} from '../turret/mobile-flak.rules.ts';
import type { OrdnanceState } from './ordnance.components.ts';
import type { VehicleType } from '../../catalog/vehicles.ts';
import type { ProjectileId } from '../projectile/projectiles.rules.ts';
import type { Vec3 } from '../../common/types.ts';
import type { Vector } from '../../engine/vector.ts';

/** One enemy sample of `world.frames` (null for an enemy not on the field). */
export interface HeavyFrame {
  p: number[];
}
export interface HeavyVehicle {
  id: string;
  type: VehicleType;
  state: { p: number[]; q: number[]; hp: number };
}
/** The caller's view of the room (see the header comment). */
export interface HeavyWorld {
  solidSegment?: (from: Vector, to: Vector) => { fraction: number; normal?: number[] } | null;
  solidNearest?: (point: Vector, radius: number) => number | null;
  frames: (time: number, projectile: HeavyProjectile) => readonly (HeavyFrame | null | undefined)[];
  roster: readonly ({ type: string; size: number } | undefined)[];
  killed: (index: number) => boolean;
  vehicles: readonly HeavyVehicle[];
  players: readonly { id: unknown; p: number[] }[];
  equipment: readonly { x: number; y: number; z: number; slot?: unknown }[];
  guidance?: (projectile: HeavyProjectile) => number[] | null;
  missileLost?: (projectile: HeavyProjectile) => boolean;
}
/** A ricochet noted for the shooter to report (`heavy-bounce`). */
export interface HeavySkid {
  p: number[];
  v: number[];
  age: number;
  updated: number;
  bounces: number;
  at: number[];
}
/** A heavy projectile in flight (createOrdnance), mutated by stepHeavy. */
export interface HeavyProjectile extends OrdnanceState {
  weapon: string;
  shot: string;
  /** The firing vehicle, or none for a fixed gun (`station`). */
  vehicle?: string | null;
  shooter?: string;
  station?: number;
  /** The wave it was fired in: it hits only that wave's insects. */
  wave?: number;
  /** The copilot's post when it fired a missile. */
  occupation?: unknown;
  /** Server-clock ms of the shot and of the last simulated step. */
  at: number;
  updated: number;
  done?: boolean;
  proximity?: number;
  /** Damage multiplier. */
  bonus: number;
  radiusFactor?: number;
  /** AP shell: enemies already crossed (index → where they stood), and the new ones to report. */
  pierced?: Record<number, number[]>;
  fresh?: [number, number, number[]][];
  bounces?: number;
  skids?: HeavySkid[];
  solidNear?: number;
  solidFrom?: number[];
}
/** What a step struck: a solid, an enemy, a vehicle or a player. */
export interface HeavyHit {
  fraction?: number;
  solid?: boolean;
  normal?: number[];
  enemy?: number;
  centre?: number[];
  vehicle?: string;
  kind?: string;
  player?: unknown;
}
export interface HeavyImpactPoint {
  hit: HeavyHit;
  point: number[];
  frames: readonly (HeavyFrame | null | undefined)[];
}
type Hit = HeavyHit & { fraction: number };
const HEAVY_BY_WEAPON: Readonly<Record<string, (typeof HEAVY)[keyof typeof HEAVY]>> = HEAVY;
/** Damage report sent by the shooter (`heavy-impact`). */
export interface HeavyReport {
  shot: string;
  weapon: string;
  p: number[];
  kind: 'piercing' | 'blast';
  radius: number;
  enemies: [number, number, number[] | null][];
  vehicles: [string, number][];
  players: [unknown, number][];
  kills: unknown[];
}

function enemyRadius(enemy: { type: string; size: number }): number {
  return enemy.type === 'midge' || enemy.type === 'spiderling'
    ? INSECT_SCALE *
        enemy.size *
        enemySizeFactor(enemy.type) *
        (enemy.type === 'midge' ? MIDGE_SPHERE_RADIUS : 1.2)
    : MAP.metres(enemy.size * 0.7 * enemySizeFactor(enemy.type));
}

// Advances `projectile` (mutated) up to `end` (ms on the server clock). Returns
// the impact { hit, point, frames } when it detonates or hits something; sets
// projectile.done on impact or at the end of its lifetime.
export function stepHeavy(
  projectile: HeavyProjectile,
  end: number,
  world: HeavyWorld,
): HeavyImpactPoint | null {
  if (projectile.done) return null;
  if (projectile.weapon === 'proximity' || projectile.weapon === 'dcaHeavy')
    return stepProximity(projectile, end, world);
  // A missile dies with its helicopter.
  if (projectile.weapon === 'missile' && world.missileLost?.(projectile)) {
    projectile.done = true;
    return null;
  }
  const profile = HEAVY_BY_WEAPON[projectile.weapon];
  end = Math.min(end, projectile.at + profile.lifetime * 1000);
  // Only the shells with a ricochet angle (src/mechanics/projectile/projectiles.rules.ts) look for surface normals.
  const skids =
    ((PROJECTILES as Record<string, { ricochetMaxAngle?: number } | undefined>)[projectile.weapon]
      ?.ricochetMaxAngle ?? 0) > 0;
  let impact: HeavyImpactPoint | null = null;
  while (projectile.updated < end && !projectile.done) {
    const stepSeconds = Math.min(1 / 120, (end - projectile.updated) / 1000);
    if (projectile.weapon === 'missile') {
      const direction = world.guidance?.(projectile);
      if (direction) {
        // Directional guidance must not chase a fixed point behind the missile.
        steerMissile(projectile, add(projectile.p, normalize(direction)), stepSeconds);
      }
    }
    const stepStart = integrateOrdnance(projectile, stepSeconds),
      stepEnd = projectile.p;
    projectile.updated += stepSeconds * 1000;
    let hit = null as Hit | null;
    const consider = (fraction: number | null, target: HeavyHit) => {
      if (fraction !== null && fraction >= 0 && fraction <= 1 && (!hit || fraction < hit.fraction))
        hit = { fraction, ...target };
    };
    // Boxes and the props' real triangles (a ray along the step, like any bullet).
    const wall = world.solidSegment?.(stepStart, stepEnd) ?? null;
    if (wall) consider(wall.fraction, { solid: true, normal: wall.normal });
    if (stepEnd[1] <= 0)
      consider(stepStart[1] / Math.max(1e-12, stepStart[1] - stepEnd[1]), {
        solid: true,
        normal: [0, 1, 0],
      });
    const frames = world.frames(projectile.updated, projectile);
    const crossings: { fraction: number; index: number; p: number[] }[] = [];
    for (let frameIndex = 0; frameIndex < frames.length; frameIndex++) {
      if (!frames[frameIndex] || world.killed(frameIndex)) continue;
      const radius = enemyRadius(world.roster[frameIndex]!);
      // Cheap swept-AABB rejection before the exact segment/sphere calculation.
      const frame = frames[frameIndex]!;
      if (!sweptSphereMayTouch(stepStart, stepEnd, frame.p, radius)) continue;
      const fraction = segmentSphere(stepStart, stepEnd, frame.p, radius);
      // The armour-piercing shell goes through enemies: it only notes them
      // (once each, where they stood) and flies on until a wall or a vehicle.
      if (projectile.weapon === 'ap') {
        if (
          fraction !== null &&
          fraction >= 0 &&
          fraction <= 1 &&
          !projectile.pierced?.[frameIndex]
        )
          crossings.push({ fraction, index: frameIndex, p: frame.p });
      } else consider(fraction, { enemy: frameIndex, centre: skids ? frame.p : undefined });
    }
    for (const vehicle of world.vehicles)
      if (vehicle.id !== projectile.vehicle && vehicle.state.hp > 0)
        consider(
          segmentSphere(
            stepStart,
            stepEnd,
            vehicle.state.p,
            MAP.metres(VEHICLES[vehicle.type].span * 0.3),
          ),
          {
            vehicle: vehicle.id,
            kind: vehicle.type,
            centre: skids ? vehicle.state.p : undefined,
          },
        );
    for (const player of world.players)
      // A fixed gun's own crew stands behind the muzzle, never in its path.
      if (player.id !== projectile.shooter)
        consider(segmentSphere(stepStart, stepEnd, player.p, MAP.metres(0.6)), {
          player: player.id,
        });
    // Each crossed enemy takes the shell's remaining damage on contact, then
    // the shell keeps 80 % of it for the next one. Enemies behind the wall or
    // vehicle that stops the shell in this step are not reached.
    crossings
      .sort((first, second) => first.fraction - second.fraction)
      .forEach((crossing) => {
        if (hit && crossing.fraction > hit.fraction) return;
        projectile.pierced ??= {};
        const count = Object.keys(projectile.pierced).length;
        projectile.pierced[crossing.index] = crossing.p;
        (projectile.fresh ??= []).push([
          crossing.index,
          HEAVY.ap.damage * (projectile.bonus ?? 1) * AP_PIERCE_KEEP ** count,
          crossing.p,
        ]);
      });
    if (hit && skids) {
      const point = lerp(stepStart, stepEnd, hit.fraction);
      const result = skid(projectile, hit, stepStart, stepEnd, point, world);
      if (result) {
        if (result === 'spent') projectile.done = true;
        continue;
      }
    }
    if (hit) {
      const point = lerp(stepStart, stepEnd, hit.fraction);
      projectile.p = point;
      projectile.done = true;
      impact = { hit, point, frames };
    }
  }
  if (
    projectile.age >= profile.lifetime ||
    projectile.updated >= projectile.at + profile.lifetime * 1000
  )
    projectile.done = true;
  return impact;
}

// A contact of a shell that may ricochet (src/mechanics/projectile/ricochet.rules.ts). Returns false when it hits as usual,
// 'spent' when it stops harmlessly after its last bounce, or true when it flew on, turned: the
// ricochet is noted in `projectile.skids` for the shooter to report (heavy-bounce).
function skid(
  projectile: HeavyProjectile,
  hit: Hit,
  stepStart: Vector,
  stepEnd: Vector,
  point: number[],
  world: HeavyWorld,
): boolean | 'spent' {
  const material = hit.solid
    ? 'decor'
    : hit.vehicle
      ? vehicleMaterial(hit.kind)
      : hit.enemy !== undefined
        ? insectMaterial(world.roster[hit.enemy]?.type)
        : null;
  const centre = hit.centre;
  const normal = hit.normal ?? (centre ? subtract(point, centre) : null);
  if (!material || !normal) return false;
  const direction = subtract(stepEnd, stepStart);
  const result = bounce(
    direction as unknown as Vec3,
    normal as unknown as Vec3,
    projectile.weapon as ProjectileId,
    material,
    projectile.bounces ?? 0,
  );
  if (!result) return false;
  if (result.kind === 'spent') {
    projectile.p = point;
    return 'spent';
  }
  // The surface's normal, turned against the incoming direction.
  const outward = normalize(normal);
  const facing = dot(outward, direction) > 0 ? scale(outward, -1) : outward;
  const speed = Math.hypot(...projectile.v) * result.speedFactor;
  projectile.p = addScaled(point, facing, MAP.metres(0.05));
  projectile.v = scale(normalize(result.direction), speed);
  projectile.bounces = (projectile.bounces ?? 0) + 1;
  (projectile.skids ??= []).push({
    p: [...projectile.p],
    v: [...projectile.v],
    age: projectile.age,
    updated: projectile.updated,
    bounces: projectile.bounces,
    at: point,
  });
  return true;
}

// Where, along the straight run from `from` to `to`, `distance` is least; on a plateau of equal
// distance (flying along a face), its far end. Distances are sampled: ternary search for the
// least, then bisection for the end of the plateau.
function closestPassage(
  distance: (point: number[]) => number,
  from: Vector,
  to: Vector,
  tolerance: number,
): number[] {
  const at = (fraction: number) => lerp(from, to, fraction);
  let low = 0,
    high = 1;
  for (let iteration = 0; iteration < 24; iteration++) {
    const m1 = low + (high - low) / 3,
      m2 = high - (high - low) / 3;
    if (distance(at(m1)) < distance(at(m2))) high = m2;
    else low = m1;
  }
  const least = distance(at(low)) + tolerance;
  if (distance(at(1)) <= least) return at(1);
  high = 1;
  for (let iteration = 0; iteration < 24; iteration++) {
    const middle = (low + high) / 2;
    if (distance(at(middle)) <= least) low = middle;
    else high = middle;
  }
  return at(low);
}

function stepProximity(
  projectile: HeavyProjectile,
  end: number,
  world: HeavyWorld,
): HeavyImpactPoint | null {
  const profile = HEAVY_BY_WEAPON[projectile.weapon];
  end = Math.min(end, projectile.at + profile.lifetime * 1000);
  const radius = proximityRadius(projectile.proximity);
  let impact: HeavyImpactPoint | null = null;
  while (projectile.updated < end && !projectile.done) {
    const ageBefore = projectile.age;
    const stepSeconds = Math.min(
      1 / 120,
      (end - projectile.updated) / 1000,
      ageBefore < 0.3 - 1e-12 ? 0.3 - ageBefore : Infinity,
    );
    const stepStart = integrateOrdnance(projectile, stepSeconds),
      stepEnd = projectile.p;
    projectile.updated += stepSeconds * 1000;
    const frames = world.frames(projectile.updated, projectile);
    const armed = fuseSegment(stepStart, stepEnd, ageBefore, projectile.age);
    let hit = null as { fraction: number; kind: string; point?: number[] } | null;
    const consider = (fraction: number | null, kind: string, point?: number[]) => {
      if (fraction !== null && (!hit || fraction < hit.fraction)) hit = { fraction, kind, point };
    };
    // Boxes and props, on their real surfaces: a ray along the step is a contact (inert
    // before arming); once armed, the fuse waits for the closest approach inside the
    // radius, so it fires as the shell moves away. The floor is the plane y = 0.
    const touch = world.solidSegment?.(stepStart, stepEnd)?.fraction ?? null;
    const flat = stepEnd[1] <= 0 ? stepStart[1] / Math.max(1e-12, stepStart[1] - stepEnd[1]) : null;
    for (const contact of [touch, flat])
      if (contact !== null && (!armed || contact < armed.fraction - 1e-12))
        consider(contact, 'inert');
    if (armed) {
      const wall = world.solidNearest?.(stepEnd, radius) ?? null;
      const near =
        stepEnd[1] <= radius ? Math.min(wall ?? Infinity, Math.max(0, stepEnd[1])) : wall;
      const before = projectile.solidNear,
        from = projectile.solidFrom;
      if (near === null) {
        delete projectile.solidNear;
        delete projectile.solidFrom;
      } else {
        projectile.solidNear = near;
        projectile.solidFrom = stepStart;
      }
      // Moving away after coming within the radius: the fuse fires where the passage was closest.
      if (before !== undefined && (near === null || near > before + radius * 1e-4))
        consider(
          armed.fraction,
          'fuse',
          closestPassage(
            (point) =>
              Math.min(world.solidNearest?.(point, Infinity) ?? Infinity, Math.max(0, point[1])),
            from ?? stepStart,
            stepEnd,
            radius * 1e-4,
          ),
        );
    }
    const previousFrames =
      armed && frames.length
        ? world.frames(projectile.updated - stepSeconds * 1000, projectile)
        : [];
    const sphere = (centre: Vector, size: number, own = false, previous: Vector = centre) => {
      const contact = sweptSphereProximity(stepStart, stepEnd, centre, size);
      if (!own && contact !== null && (!armed || contact < armed.fraction - 1e-12))
        consider(contact, 'inert');
      if (armed) {
        const centreAtArming = lerp(previous, centre, armed.fraction);
        const relativeEnd = add(stepEnd, subtract(centreAtArming, centre));
        const fraction = closestSphereProximity(
          armed.start,
          relativeEnd,
          centreAtArming,
          size,
          radius,
        );
        if (fraction !== null) consider(armed.fraction + fraction * (1 - armed.fraction), 'fuse');
      }
    };
    frames.forEach((frame, enemyIndex) => {
      if (frame && !world.killed(enemyIndex))
        sphere(
          frame.p,
          MAP.metres(
            world.roster[enemyIndex]!.size *
              0.7 *
              (enemySizeFactor(world.roster[enemyIndex]!.type) *
                (world.roster[enemyIndex]!.type === 'midge' ? 1.2 : 1)),
          ),
          false,
          previousFrames[enemyIndex]?.p || frame.p,
        );
    });
    for (const vehicle of world.vehicles)
      if (vehicle.state.hp > 0) {
        const contact = sweptVehicle(stepStart, stepEnd, vehicle, 0);
        if (
          vehicle.id !== projectile.vehicle &&
          contact !== null &&
          (!armed || contact < armed.fraction - 1e-12)
        )
          consider(contact, 'inert');
        if (armed) {
          const fraction = sweptVehicle(armed.start, stepEnd, vehicle, radius, true);
          if (fraction !== null) consider(armed.fraction + fraction * (1 - armed.fraction), 'fuse');
        }
      }
    for (const player of world.players)
      sphere(
        player.p,
        MAP.metres(0.6),
        projectile.station != null && player.id === projectile.shooter,
      );
    for (const station of world.equipment)
      sphere(
        [station.x, station.y + MAP.metres(1), station.z],
        MAP.metres(1),
        projectile.station === station.slot && station.slot != null,
      );
    if (hit) {
      projectile.done = true;
      projectile.p = hit.point ?? lerp(stepStart, stepEnd, hit.fraction);
      if (hit.kind === 'fuse') impact = { hit: {}, point: projectile.p, frames };
    }
  }
  if (projectile.updated >= projectile.at + profile.lifetime * 1000) projectile.done = true;
  return impact;
}

// Damage of an impact, as the shooter reports it. Same rules as before the
// move: direct hit (AP shell, heavy gun), blast with falloff and obstruction
// by office solids, friends included.
export function heavyImpact(
  projectile: HeavyProjectile,
  hit: HeavyHit,
  frames: readonly (HeavyFrame | null | undefined)[],
  point: number[],
  world: Pick<HeavyWorld, 'roster' | 'killed' | 'solidSegment' | 'vehicles' | 'players'>,
): HeavyReport {
  const weapon = projectile.weapon,
    profile = HEAVY_BY_WEAPON[weapon],
    report: HeavyReport = {
      shot: projectile.shot,
      weapon,
      p: point,
      kind: weapon === 'ap' ? 'piercing' : 'blast',
      radius: profile.radius * (projectile.radiusFactor || 1),
      enemies: [],
      vehicles: [],
      players: [],
      kills: [],
    };
  const enemy = (index: number, amount: number) => {
    if (!world.roster[index] || world.killed(index)) return;
    report.enemies.push([index, amount, frames[index]?.p || null]);
  };
  if (weapon === 'ap') {
    if (hit.vehicle) report.vehicles.push([hit.vehicle, profile.damage * projectile.bonus!]);
    if (hit.player) report.kills.push(hit.player);
    return report;
  }
  const damage = (position: Vector) => {
    const distance = Math.hypot(...subtract(point, position));
    if (distance > profile.radius * (projectile.radiusFactor || 1)) return 0;
    const wall = world.solidSegment?.(add(point, [0, MAP.metres(0.05), 0]), position);
    const obstructed = !!wall && wall.fraction > 0.001 && wall.fraction < 0.999;
    return obstructed
      ? 0
      : heavyDamage(weapon, distance, projectile.bonus, projectile.radiusFactor || 1);
  };
  // The heavy gun's small blast is narrower than a large insect: the target it
  // strikes takes the full charge, the blast only reaches the others.
  const direct = weapon === 'antitank';
  if (direct && hit.enemy !== undefined) enemy(hit.enemy, profile.damage * projectile.bonus!);
  if (direct && hit.vehicle)
    report.vehicles.push([hit.vehicle, profile.damage * projectile.bonus!]);
  frames.forEach((frame, enemyIndex) => {
    if (frame && !(direct && hit.enemy === enemyIndex)) {
      const amount = damage(frame.p);
      if (amount) enemy(enemyIndex, amount);
    }
  });
  for (const vehicle of world.vehicles)
    if (vehicle.state.hp > 0 && !(direct && hit.vehicle === vehicle.id)) {
      const amount = damage(vehicle.state.p);
      if (amount) report.vehicles.push([vehicle.id, amount]);
    }
  for (const player of world.players) {
    const amount = damage(player.p);
    if (amount) report.players.push([player.id, amount]);
  }
  return report;
}
