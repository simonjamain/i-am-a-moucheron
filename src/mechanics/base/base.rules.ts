import type { Vec3, XYZ } from '../../common/types.ts';
import {
  ACTOR_UNIT,
  MAP,
  WALK_WORLDS,
  WALKER_RADIUS,
  walkAcceleration,
} from '../../common/scale.ts';
import { OFFICE_LAYOUT } from '../../world/office/office-layout.rules.ts';
import {
  OnDeck,
  advanceArena,
  removeWalker,
  spawnWalker,
  walkersOf,
} from '../walking/walk-arena.components.ts';
import type { GameWorld } from '../../engine/ecs/ecs.ts';
import { arenaWorld } from '../walking/arena-frame.rules.ts';
import type { ArenaFrame } from '../walking/arena-frame.rules.ts';
import type { Arena, WalkBody, WalkEntity, WalkRules } from '../walking/walk-arena.components.ts';

/** Walk spawn stored in a pilot's state (where the pilot left its aircraft). */
export interface WalkSpawn {
  x?: number;
  y?: number;
  z?: number;
  vx?: number;
  vy?: number;
  vz?: number;
  airborne?: boolean;
  parachute?: boolean;
}
/** The pilot fields read by the base deck. */
export interface BasePilot {
  id: string;
  bay: number;
  name?: string;
  life?: string;
  mode?: string;
  /** The pilot's state: where its body steps on the deck after the shop. */
  state?: (Readonly<Record<string, unknown>> & { readonly walkSpawn?: WalkSpawn | null }) | null;
  board_paper?: unknown;
  walkSpawn?: WalkSpawn | null;
}
export interface BayPosition {
  x: number;
  z: number;
  entryX: number;
  entryZ: number;
}
export function aircraftBay(index: number): BayPosition {
  const col = index % 10,
    row = Math.floor(index / 10);
  const x = -29 + col * 6.4,
    z = 4 + row * 3.6;
  return { x, z, entryX: x + (col === 9 ? -3.15 : 3.15), entryZ: z };
}
/** The office deck in the world: the active plan's base origin, in actor units. */
export const OFFICE_FRAME: ArenaFrame = Object.freeze({
  get originX() {
    return OFFICE_LAYOUT.base.originX;
  },
  get originY() {
    return OFFICE_LAYOUT.base.deckY;
  },
  get originZ() {
    return OFFICE_LAYOUT.base.originZ;
  },
  unit: ACTOR_UNIT,
  mirrorZ: true,
});
export function baseWorld(point: { x: number; y?: number | null; z: number }): XYZ {
  return arenaWorld(OFFICE_FRAME, point);
}
// Walking collision radius in actor units, for players and furniture alike: the
// same person as in the purgatory (scale.ts WALKER_RADIUS); shot hit volumes are separate.
export const BASE_WALK_RADIUS = MAP.metres(WALKER_RADIUS) / ACTOR_UNIT;
/** Where and how a pilot starts walking on the deck: where it left its aircraft, else by its bay. */
export function baseStart(pilot: BasePilot): {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  grounded: boolean;
  parachute: boolean;
} {
  const bay = aircraftBay(pilot.bay);
  return {
    x: pilot.walkSpawn?.x ?? bay.entryX,
    z: pilot.walkSpawn?.z ?? Math.max(0.5, bay.z - 2.4),
    y: pilot.walkSpawn?.y ?? OFFICE_LAYOUT.base.deckY,
    vy: pilot.walkSpawn?.vy ?? 0,
    grounded: !pilot.walkSpawn?.airborne,
    vx: (pilot.walkSpawn?.vx ?? 0) / ACTOR_UNIT,
    vz: -(pilot.walkSpawn?.vz ?? 0) / ACTOR_UNIT,
    parachute: !!pilot.walkSpawn?.parachute,
  };
}
/** The pilot steps onto the deck (src/mechanics/walking/walk-arena.components.ts). */
export function spawnBaseWalker(world: GameWorld, pilot: BasePilot, now: number): WalkBody {
  const start = baseStart(pilot);
  const body = spawnWalker(
    world,
    OnDeck,
    { id: pilot.bay + 1, entity: pilot.id, kind: 'player', name: pilot.name },
    start,
    now,
    { radius: BASE_WALK_RADIUS },
  );
  body.vx = start.vx;
  body.vy = start.vy;
  body.vz = start.vz;
  body.grounded = start.grounded;
  body.parachute = start.parachute;
  body.paper = Number(pilot.board_paper) || 0;
  return body;
}
// Footsteps only while walking on a support: never in free fall or under the
// parachute (issue #135), whatever the horizontal speed.
export function footstepsAudible(
  body: WalkBody | null | undefined,
  speed: number,
  minimum: number = 0.6,
): boolean {
  return !!body && body.grounded && !body.parachute && speed > minimum;
}
export function baseAccess(body: WalkBody | null | undefined, bay: BayPosition): boolean {
  return (
    !!body &&
    !body.gone &&
    !body.parachute &&
    Math.abs(body.y - OFFICE_LAYOUT.base.deckY) < 2 * ACTOR_UNIT &&
    Math.hypot(body.x - bay.entryX, body.z - bay.entryZ) < 1.25
  );
}

/** The player's body on the deck, if the player walks there. */
export const deckWalker = (world: GameWorld, playerId: string): WalkBody | undefined =>
  walkersOf(world, OnDeck).find((body) => body.entity === playerId);
/** The player's body leaves the deck. */
export function leaveDeck(world: GameWorld, playerId: string): void {
  const body = deckWalker(world, playerId);
  if (body) removeWalker(world, OnDeck, body);
}
/** The deck's walkers are the pilots alive on foot: new ones step on, the others leave. */
export function reconcileBase(
  world: GameWorld,
  arena: Arena,
  pilots: readonly BasePilot[],
  now: number,
): void {
  arena.bounds = {
    minX: (-OFFICE_LAYOUT.bounds.x - OFFICE_LAYOUT.base.originX) / ACTOR_UNIT + 1,
    maxX: (OFFICE_LAYOUT.bounds.x - OFFICE_LAYOUT.base.originX) / ACTOR_UNIT - 1,
    minZ: (OFFICE_LAYOUT.base.originZ - OFFICE_LAYOUT.bounds.z) / ACTOR_UNIT + 1,
    maxZ: (OFFICE_LAYOUT.base.originZ + OFFICE_LAYOUT.bounds.z) / ACTOR_UNIT - 1,
  };
  const walkers = new Map(
    pilots
      .filter((pilot) => pilot.life === 'alive' && pilot.mode === 'foot')
      .map((pilot) => [pilot.id, pilot]),
  );
  for (const body of walkersOf(world, OnDeck))
    if (!walkers.has(body.entity!)) removeWalker(world, OnDeck, body);
  for (const walker of walkers.values()) {
    const body =
      deckWalker(world, walker.id) ??
      spawnBaseWalker(
        world,
        {
          id: walker.id,
          bay: walker.bay,
          name: walker.name,
          board_paper: walker.board_paper,
          walkSpawn: walker.state?.walkSpawn ?? null,
        },
        now,
      );
    body.paper = Number(walker.board_paper) || 0;
  }
}
/** The office deck: falls in scene height units, no NPC, no queue. */
export const OFFICE_RULES: WalkRules = Object.freeze({
  realm: OnDeck,
  // Same walking law as in the purgatory (scale.ts, walkAcceleration).
  acceleration: walkAcceleration(WALK_WORLDS.office),
  verticalUnit: ACTOR_UNIT,
});
export function advanceBase(
  world: GameWorld,
  arena: Arena,
  now: number,
  owner: WalkEntity = null,
): Arena {
  return advanceArena(world, arena, now, OFFICE_RULES, owner);
}

export function aircraftPose(
  index: number,
  airborne: boolean = false,
): { p: Vec3; q: [number, number, number, number]; v: Vec3 } {
  const bay = baseWorld(aircraftBay(index)),
    base = OFFICE_LAYOUT.base;
  return {
    p: [bay.x, airborne ? base.departureY : base.parkedY, bay.z],
    q: [0, Math.sin(base.yaw / 2), 0, Math.cos(base.yaw / 2)],
    v: airborne
      ? [-Math.sin(base.yaw) * base.speed, 0, -Math.cos(base.yaw) * base.speed]
      : [0, 0, 0],
  };
}
