// The purgatory's rules on top of the walking arena (walk-arena.components.ts): the
// insects' physical queue, Saint Pierre's desk and the paid VIP lane
// (docs/purgatory-queue.md). Shared by the server (authority on souls and
// signatures) and the clients (each simulates its own soul, the host the insects).
import {
  ACTOR_UNIT,
  PERSON_HEIGHT,
  HUMANOID_UNITS,
  WALK_WORLDS,
  WALKER_RADIUS,
  walkAcceleration,
} from '../../common/scale.ts';
import { PURGATORY_FRAME } from '../walking/arena-frame.rules.ts';
import {
  InPurgatory,
  acceptArena,
  advanceArena,
  bodyView,
  spawnWalker,
  walkerById,
  walkersOf,
} from '../walking/walk-arena.components.ts';
import type {
  Arena,
  ArenaBounds,
  ArenaObstacle,
  ArenaSnapshot,
  PlanarPoint,
  WalkBody,
  WalkBodyView,
  WalkEntity,
  WalkRules,
  WalkerIdentity,
} from '../walking/walk-arena.components.ts';
import type { GameWorld } from '../../engine/ecs/ecs.ts';

// Movement radius only (hits use meshes elsewhere). Issue #135 halved it so the
// slimmer character no longer snags on other players.
export const SOUL_RADIUS = (WALKER_RADIUS * HUMANOID_UNITS) / PERSON_HEIGHT,
  INSECT_RADIUS = 0.43,
  INSECT_MASS = 0.65;
export const QUEUE_SPACING = 1.85;
/** The insects' queue runs along x = 0, from the desk (z = 1.1) backwards. */
const LANE_HALF_WIDTH = 1.1,
  DESK = Object.freeze({ x: 0, z: 1.1, r: 1.25 }),
  /** Time Saint Pierre takes to stamp an insect's papers (ms). */
  INSECT_SERVICE_MS = 1500;
const inLane = (point: PlanarPoint): boolean => Math.abs(point.x) < LANE_HALF_WIDTH;

export function soulSpawn(index: number): PlanarPoint {
  return { x: DESK.x, z: DESK.z + index * QUEUE_SPACING };
}
// ---------------------------------------------------------------- staff
/**
 * Saint Pierre and the VIP guard (docs/purgatory-sky.md): STAFF_HP points of life
 * each. Killed, each walks the queue as a soul (kind 'enemy', enemyType its role),
 * the size of a person. The guard's soul is served like the insects and goes back to
 * its post; Saint Pierre cannot serve himself, so his soul waits until it is killed
 * again (STAFF_HP once more), and then he goes back behind his desk.
 */
export const STAFF_HP = 10000;
/**
 * Saint Pierre and the VIP guard. The guard's role is 'vipGuard', never 'guard': that
 * is an insect species (the bee), whose souls queue like the other insects.
 */
export type StaffRole = 'saint' | 'vipGuard';
export const STAFF_ROLES: readonly StaffRole[] = Object.freeze(['saint', 'vipGuard']);
export const isStaff = (type: unknown): type is StaffRole =>
  type === 'saint' || type === 'vipGuard';

/** A soul's shape: the insects' and the guard's stand on their queue places (fixed). */
function soulShape(identity: Pick<WalkerIdentity, 'kind' | 'enemyType'>): {
  radius: number;
  mass?: number;
  fixed: boolean;
} {
  if (identity.kind === 'enemy' && !isStaff(identity.enemyType))
    return { radius: INSECT_RADIUS, mass: INSECT_MASS, fixed: true };
  return {
    radius: SOUL_RADIUS,
    fixed: identity.kind === 'enemy' && identity.enemyType !== 'saint',
  };
}
/**
 * A soul joins the purgatory, `index` places down the queue, or at `at`. Bodies stand on the
 * cloud's floor, at its height in the world. The queue's souls (the insects and the guard's) have
 * their place by a formula and do not collide with each other.
 */
export function spawnSoul(
  world: GameWorld,
  identity: Omit<WalkerIdentity, 'fixed'>,
  index: number,
  now: number,
  at: PlanarPoint = soulSpawn(index),
): WalkBody {
  const shape = soulShape(identity);
  return spawnWalker(
    world,
    InPurgatory,
    { ...identity, fixed: shape.fixed },
    { x: at.x, z: at.z, y: PURGATORY_FRAME.originY },
    now,
    shape,
  );
}

// ---------------------------------------------------------------- VIP lane
// A roped lane on the right of the insects' queue, closed by a rope gate that
// only lets players with the pass through. It ends at Saint Pierre's second
// window, where he serves a VIP once the insect at his first window is done.
// The pass is bought from the guard at the gate.
export const VIP_DESK = Object.freeze({ x: 5.2, z: 1.1 });
export const VIP_GATE_Z = 9.2;
/**
 * The VIP window's zone, invisible: the front half of the lane, between its ropes,
 * from the desk to halfway to the gate. A soul with the pass standing there is
 * served at the VIP window (Saint Pierre comes in front of it).
 */
export const VIP_ZONE = Object.freeze({ minX: 4, maxX: 6.4, maxZ: VIP_GATE_Z / 2 });
export const VIP_LANE: readonly ArenaObstacle[] = Object.freeze([
  { x: 3.9, z: VIP_GATE_Z / 2, width: 0.12, depth: VIP_GATE_Z },
  { x: 6.5, z: VIP_GATE_Z / 2, width: 0.12, depth: VIP_GATE_Z },
  { x: 5.2, z: VIP_GATE_Z, width: 2.72, depth: 0.12, vip: true },
]);
/** Interaction reach of a soul in the purgatory (arena units, about 2.6 m): guard, clipboard. */
export const PURGATORY_REACH = 3.5;
export const VIP_GUARD = Object.freeze({ x: 7.1, z: 9.9, reach: PURGATORY_REACH });
/**
 * Where each window's clipboard lies on its desk (src/world/purgatory/client/purgatory-scene.view.ts): offset
 * from the desk's middle (dx) and its z, just over the counter's front edge.
 */
export const CLIPBOARD_AT = Object.freeze({ dx: 0.3, z: -0.85 });
/** A player's soul at the main window: within reach of its clipboard, anywhere. */
export function nearDeskClipboard(point: PlanarPoint): boolean {
  return (
    Math.hypot(point.x - (DESK.x + CLIPBOARD_AT.dx), point.z - CLIPBOARD_AT.z) < PURGATORY_REACH
  );
}
/**
 * Where a player appears in the purgatory: by the sofa on the VIP side, from where
 * both queues show (no need to cross the insects' queue).
 */
export const SOUL_ENTRANCE = Object.freeze({ x: 8.6, z: 13.5 });
/** Price of the pass in dollars: the wave number (wave 1: 1 $). */
export function vipPrice(wave: number): number {
  return Math.max(1, Math.floor(Number(wave) || 0));
}
export function inVipDesk(body: WalkBody): boolean {
  return !body.gone && body.x > VIP_ZONE.minX && body.x < VIP_ZONE.maxX && body.z < VIP_ZONE.maxZ;
}
/**
 * Where Saint Pierre stands behind the counter (arena x) to serve `served`: the
 * middle of the main desk, or in front of the soul at the VIP desk.
 */
export function saintWindowX(served: PlanarPoint | null | undefined): number {
  if (!served || served.x <= VIP_DESK.x / 2) return 0;
  return Math.max(VIP_DESK.x - 0.6, Math.min(VIP_DESK.x + 0.6, served.x));
}
export function nearVipGuard(point: PlanarPoint): boolean {
  return Math.hypot(point.x - VIP_GUARD.x, point.z - VIP_GUARD.z) < VIP_GUARD.reach;
}

// ---------------------------------------------------------------- queue
/** An insect waiting earlier than this player (lower id) stands in the lane. */
function insectAhead(bodies: readonly WalkBody[], body: WalkBody): WalkBody[] {
  return bodies.filter(
    (other) => other.kind === 'enemy' && !other.gone && inLane(other) && other.id < body.id,
  );
}
/**
 * The queue's places, by a formula: the souls in ticket order (then id) stand one every
 * QUEUE_SPACING along the lane from the desk, leaving the place of a player who stands in the
 * lane. They are never pushed (a player is), never walk round anything, and may stand beyond
 * the cloud's edge in the air.
 */
function queueOrder(bodies: readonly WalkBody[]): WalkBody[] {
  return bodies
    .filter((body) => body.kind === 'enemy' && !body.gone && body.enemyType !== 'saint')
    .sort((first, second) => first.queueTicket - second.queueTicket || first.id - second.id);
}
/** Puts every soul of the queue on its place (no walking, no obstacles, no pushing). */
function placeSouls(bodies: readonly WalkBody[]): void {
  const players = bodies.filter((body) => body.kind === 'player' && !body.gone && inLane(body));
  const taken = (z: number): boolean =>
    players.some((player) => Math.abs(player.z - z) < QUEUE_SPACING * 0.85);
  let z = DESK.z;
  for (const body of queueOrder(bodies)) {
    if (players.length) while (taken(z)) z += QUEUE_SPACING;
    if (body.fixed) {
      body.x = 0;
      body.z = z;
      body.vx = 0;
      body.vz = 0;
      body.face = Math.PI;
    }
    z += QUEUE_SPACING;
  }
}
/** The side aisle is an entrance, not a shortcut past waiting insects. */
function keepQueueOrder(bodies: readonly WalkBody[], body: WalkBody): void {
  if (body.kind !== 'player' || !inLane(body)) return;
  const earlier = insectAhead(bodies, body);
  if (!earlier.length) return;
  const tail = Math.max(...earlier.map((other) => other.z)) + QUEUE_SPACING;
  if (body.z < tail) {
    body.z = tail;
    body.vz = Math.max(0, body.vz);
  }
}

// ---------------------------------------------------------------- desk
/**
 * At the main window: an insect in the zone in front of the desk; a player's soul
 * anywhere within reach of the clipboard (it never needs to stand on a mark).
 */
export function inDeskZone(body: WalkBody): boolean {
  if (body.gone) return false;
  if (body.kind === 'player') return nearDeskClipboard(body);
  return body.z >= 0.48 && Math.hypot(body.x - DESK.x, body.z - DESK.z) < DESK.r;
}
/** Closest body at the insects' window; a player waits behind earlier insects. */
function mainWindowOccupant(bodies: readonly WalkBody[]): WalkBody | null {
  const distanceSquared = (body: WalkBody): number =>
    (body.x - DESK.x) ** 2 + (body.z - DESK.z) ** 2;
  return (
    bodies
      .filter(
        (body) => inDeskZone(body) && (body.kind !== 'player' || !insectAhead(bodies, body).length),
      )
      .sort(
        (first, second) => distanceSquared(first) - distanceSquared(second) || first.id - second.id,
      )[0] || null
  );
}
/** Body Saint Pierre serves now: the insect he started, else a VIP, else the queue. */
function occupant(arena: Arena, bodies: readonly WalkBody[]): WalkBody | null {
  // Saint Pierre is dead: nobody is served.
  if (arena.saintDown) return null;
  const main = mainWindowOccupant(bodies);
  if (main?.kind === 'enemy' && main.served > 0) return main;
  const distance = (body: WalkBody): number => Math.hypot(body.x - VIP_DESK.x, body.z - VIP_DESK.z);
  // The guard is dead: the VIP window is closed.
  const vip = bodies
    .filter((body) => !arena.vipClosed && body.kind === 'player' && body.vip && inVipDesk(body))
    .sort((first, second) => distance(first) - distance(second) || first.id - second.id)[0];
  return vip || main;
}
/** Body Saint Pierre serves now in the purgatory of `world`. */
export const deskOccupant = (world: GameWorld, arena: Arena): WalkBody | null =>
  occupant(arena, walkersOf(world, InPurgatory));
/**
 * The clipboard a player's soul may use now (docs/purgatory-scene.md): the one of
 * the window where Saint Pierre serves it ('desk' or 'vip'), else none. A soul
 * without the pass never gets the VIP clipboard.
 */
export function clipboardWindow(
  world: GameWorld,
  arena: Arena,
  body: WalkBody | null | undefined,
): 'desk' | 'vip' | null {
  if (!body || body.gone || body.kind !== 'player' || deskOccupant(world, arena)?.id !== body.id)
    return null;
  return body.vip && inVipDesk(body) ? 'vip' : 'desk';
}
/**
 * Saint Pierre's soul (docs/purgatory-sky.md) takes the VIP lane, through its gate, and
 * waits at the VIP window, where nobody can sign for him.
 */
export function saintIntent(point: PlanarPoint): PlanarPoint {
  const inLane = point.x > 3.9 && point.x < 6.5 && point.z < VIP_GATE_Z + 0.3;
  const target = inLane
    ? { x: VIP_DESK.x, z: VIP_DESK.z }
    : Math.abs(point.x - VIP_DESK.x) < 0.4
      ? { x: VIP_DESK.x, z: VIP_DESK.z }
      : { x: VIP_DESK.x, z: VIP_GATE_Z + 1 };
  const dx = target.x - point.x,
    dz = target.z - point.z,
    distance = Math.hypot(dx, dz);
  if (distance < 0.2) return { x: 0, z: 0 };
  return { x: dx / Math.max(1, distance), z: dz / Math.max(1, distance) };
}
/** Saint Pierre stamps the insect at his desk; players sign their papers themselves. */
function serveDesk(
  arena: Arena,
  bodies: readonly WalkBody[],
  now: number,
  milliseconds: number,
  owned: (body: WalkBody) => boolean,
): void {
  arena.desk = occupant(arena, bodies)?.id ?? null;
  for (const body of bodies) {
    if (owned(body) && body.kind === 'enemy' && body.id === arena.desk) {
      body.served += milliseconds;
      if (body.served >= INSECT_SERVICE_MS) {
        body.gone = true;
        arena.desk = null;
        arena.events.push({
          id: ++arena.eventSeq,
          at: now,
          kind: 'stamp',
          target: body.id,
          x: 0,
          z: -1,
        });
        if (arena.events.length > 24) arena.events.shift();
      }
    } else body.served = 0;
  }
}

export const PURGATORY_RULES: WalkRules = Object.freeze({
  realm: InPurgatory,
  // A soul walks exactly like a person in the office (scale.ts, walkAcceleration).
  acceleration: walkAcceleration(WALK_WORLDS.purgatory),
  // Heights are world heights of the same person as in the office.
  verticalUnit: ACTOR_UNIT,
  npcAcceleration: 14,
  bounds: (bodies: readonly WalkBody[]): ArenaBounds => ({
    minX: -10,
    maxX: 10,
    minZ: 0,
    maxZ: Math.max(80, bodies.length * QUEUE_SPACING + 5),
  }),
  steer(bodies: readonly WalkBody[]): Map<number, PlanarPoint> {
    const intents = new Map<number, PlanarPoint>();
    for (const body of bodies)
      if (!body.gone && body.enemyType === 'saint') intents.set(body.id, saintIntent(body));
    return intents;
  },
  constrain: keepQueueOrder,
  passes: (body: WalkBody, obstacle: ArenaObstacle): boolean =>
    !!(obstacle.vip && (body.vip || body.enemyType === 'saint')),
  afterStep(
    arena: Arena,
    bodies: readonly WalkBody[],
    now: number,
    milliseconds: number,
    owned: (body: WalkBody) => boolean,
  ): void {
    placeSouls(bodies);
    serveDesk(arena, bodies, now, milliseconds, owned);
  },
});

export function advancePurgatory(
  world: GameWorld,
  arena: Arena,
  to: number,
  owner: WalkEntity = null,
): Arena {
  return advanceArena(world, arena, to, PURGATORY_RULES, owner);
}

// ---------------------------------------------------------------- wire
/** A queue soul on the wire: [id, entity, enemyType, ticket, health, maxHealth, served]. */
export type QueueRow = [number, WalkEntity, string | undefined, number, number, number, number];
/** An arena as snapshots carry it: the places of the queue's souls travel as short rows. */
export type ArenaWire = ArenaSnapshot & { queue?: QueueRow[] };

/**
 * The purgatory for a snapshot: the queue's souls (which stand where a formula puts them) as
 * rows of seven numbers or words instead of whole bodies, so that a long queue stays cheap.
 */
export function queueView(world: GameWorld, arena: Arena): ArenaWire {
  const bodies: WalkBodyView[] = [],
    queue: QueueRow[] = [];
  for (const body of walkersOf(world, InPurgatory))
    if (body.fixed && body.kind === 'enemy')
      queue.push([
        body.id,
        body.entity,
        body.enemyType,
        body.queueTicket,
        body.health,
        body.maxHealth,
        body.served,
      ]);
    else bodies.push(bodyView(body));
  return { ...arena, bodies, queue };
}
/** The queue's rows as bodies (their places are set once they are walkers). */
function queueBodies(queue: readonly QueueRow[], time: number): WalkBodyView[] {
  return queue.map(([id, entity, enemyType, queueTicket, health, maxHealth, served], index) => {
    const shape = soulShape({ kind: 'enemy', enemyType });
    const at = soulSpawn(index);
    return {
      id,
      entity,
      kind: 'enemy',
      ...(enemyType === undefined ? {} : { enemyType }),
      fixed: shape.fixed,
      x: at.x,
      z: at.z,
      y: PURGATORY_FRAME.originY,
      vx: 0,
      vz: 0,
      vy: 0,
      face: Math.PI,
      r: shape.radius,
      mass: shape.mass ?? 1,
      input: { x: 0, z: 0 },
      inputAt: time,
      gone: false,
      grounded: true,
      parachute: false,
      queueTicket,
      served,
      health,
      maxHealth,
      paper: 0,
      vip: false,
    };
  });
}
/** The rows each client world last took, by soul id, and the epoch they came in. */
const ACCEPTED_ROWS = new WeakMap<GameWorld, { epoch: string; rows: Map<number, QueueRow> }>();

/**
 * A client takes a snapshot's purgatory (src/mechanics/walking/walk-arena.components.ts acceptArena), the queue's
 * souls standing on their places. A row that is the very array of the last snapshot
 * (src/engine/net/room-view.ts keeps unchanged rows) leaves its soul as it is: a long queue
 * costs only the rows that changed.
 */
export function acceptPurgatory(
  world: GameWorld,
  previous: Arena | null | undefined,
  wire: ArenaWire,
  localId: WalkEntity,
): Arena {
  const { queue = [], ...snapshot } = wire;
  let accepted = ACCEPTED_ROWS.get(world);
  if (!accepted || !previous || accepted.epoch !== snapshot.epoch)
    ACCEPTED_ROWS.set(world, (accepted = { epoch: snapshot.epoch, rows: new Map() }));
  const unchanged = new Set<number>(),
    changed: QueueRow[] = [],
    rows = new Map<number, QueueRow>();
  for (const row of queue) {
    rows.set(row[0], row);
    if (accepted.rows.get(row[0]) === row && walkerById(world, InPurgatory, row[0]))
      unchanged.add(row[0]);
    else changed.push(row);
  }
  accepted.rows = rows;
  const arena = acceptArena(
    world,
    InPurgatory,
    previous,
    { ...snapshot, bodies: [...snapshot.bodies, ...queueBodies(changed, snapshot.time)] },
    localId,
    unchanged,
  );
  placeSouls(walkersOf(world, InPurgatory));
  return arena;
}
