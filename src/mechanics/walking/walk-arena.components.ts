// Walking arena shared by every world where people walk (the office deck, the
// purgatories): 2.5D bodies, steering, collisions, obstacles and the cooperative
// network relay. Each client simulates its own body; the host simulates the NPCs.
// A world adds its own behaviour through WalkRules (the purgatory queue lives in
// purgatory-queue.rules.ts); nothing here knows about a particular world.
//
// The bodies are entities of an ECS world (docs/ecs.md), the room's on the server and the
// client's on a client: their numbers are the columns of `Walking` and `WalkerCard`, their
// realm a tag (`OnDeck`, `InPurgatory`). `Walker` gives each its `WalkBody`, which is what the
// walker is (never changes) and reads and writes its columns.
import { MAP } from '../../common/scale.ts';
import { WALKER_FREEFALL_SPEED } from './walker-fall.rules.ts';
import {
  Refs,
  attach,
  defineComponent,
  defineTag,
  despawn,
  spawn,
  tag,
  type Entity,
  type GameWorld,
} from '../../engine/ecs/ecs.ts';
import { clamp } from '../../engine/clamp.ts';

export type WalkKind = 'player' | 'enemy';
/** Player id (pilot entity) owning a body or hosting the NPCs. */
export type WalkEntity = string | null;

/** Unit walking intent of a body, in arena axes. */
export interface WalkInput {
  x: number;
  z: number;
}

/** Where a walker walks: a tag of its entity. */
export type Realm = Readonly<{ name: string }>;
/** The office deck. */
export const OnDeck: Realm = defineTag('OnDeck');
/** Saint Pierre's purgatory. */
export const InPurgatory: Realm = defineTag('InPurgatory');

/** A body's motion, in arena units (heights are world heights). */
export const Walking = defineComponent('Walking', {
  x: Float64Array,
  y: Float64Array,
  z: Float64Array,
  vx: Float64Array,
  vy: Float64Array,
  vz: Float64Array,
  face: Float64Array,
  radius: Float64Array,
  mass: Float64Array,
  inputX: Float64Array,
  inputZ: Float64Array,
  /** When its input was last given (ms). */
  inputAt: Float64Array,
  /** How far its parachute is open (0 to 1, src/mechanics/walking/walker-fall.rules.ts). */
  canopyInflation: Float64Array,
  // Queue state relayed with the motion (purgatory-queue.rules.ts).
  queueTicket: Float64Array,
  /** Time spent at Saint Pierre's desk (ms). */
  served: Float64Array,
  gone: Uint8Array,
  grounded: Uint8Array,
  parachute: Uint8Array,
});
/** What a walker shows: its life (souls), the forms it signed, the VIP pass it holds. */
export const WalkerCard = defineComponent('WalkerCard', {
  health: Float64Array,
  maxHealth: Float64Array,
  paper: Float64Array,
  vip: Uint8Array,
});

/** What a walker is: never changes. */
export interface WalkerIdentity {
  id: number;
  entity: WalkEntity;
  kind: WalkKind;
  name?: string;
  /** Insect type or staff role of an NPC soul. */
  enemyType?: string;
  /**
   * Put in place by the world's rules (a queue place): never moved by the arena, never pushed,
   * blocks the bodies that move, ignores every obstacle and every other fixed body.
   */
  fixed?: boolean;
}

/** A walker: what it is, and its columns read and written as properties. */
export class WalkBody implements Readonly<WalkerIdentity> {
  readonly id: number;
  readonly entity: WalkEntity;
  readonly kind: WalkKind;
  readonly name?: string;
  readonly enemyType?: string;
  readonly fixed: boolean;
  /** Its entity in the ECS world. */
  readonly walker: Entity;
  constructor(walker: Entity, identity: WalkerIdentity) {
    this.walker = walker;
    this.id = identity.id;
    this.entity = identity.entity;
    this.kind = identity.kind;
    this.name = identity.name;
    this.enemyType = identity.enemyType;
    this.fixed = !!identity.fixed;
  }
  get x(): number {
    return Walking.x.get(this.walker);
  }
  set x(value: number) {
    Walking.x.set(this.walker, value);
  }
  get y(): number {
    return Walking.y.get(this.walker);
  }
  set y(value: number) {
    Walking.y.set(this.walker, value);
  }
  get z(): number {
    return Walking.z.get(this.walker);
  }
  set z(value: number) {
    Walking.z.set(this.walker, value);
  }
  get vx(): number {
    return Walking.vx.get(this.walker);
  }
  set vx(value: number) {
    Walking.vx.set(this.walker, value);
  }
  get vy(): number {
    return Walking.vy.get(this.walker);
  }
  set vy(value: number) {
    Walking.vy.set(this.walker, value);
  }
  get vz(): number {
    return Walking.vz.get(this.walker);
  }
  set vz(value: number) {
    Walking.vz.set(this.walker, value);
  }
  get face(): number {
    return Walking.face.get(this.walker);
  }
  set face(value: number) {
    Walking.face.set(this.walker, value);
  }
  get radius(): number {
    return Walking.radius.get(this.walker);
  }
  set radius(value: number) {
    Walking.radius.set(this.walker, value);
  }
  get mass(): number {
    return Walking.mass.get(this.walker);
  }
  get input(): WalkInput {
    return { x: Walking.inputX.get(this.walker), z: Walking.inputZ.get(this.walker) };
  }
  set input(value: WalkInput) {
    Walking.inputX.set(this.walker, value.x);
    Walking.inputZ.set(this.walker, value.z);
  }
  get inputAt(): number {
    return Walking.inputAt.get(this.walker);
  }
  set inputAt(value: number) {
    Walking.inputAt.set(this.walker, value);
  }
  get canopyInflation(): number {
    return Walking.canopyInflation.get(this.walker);
  }
  set canopyInflation(value: number) {
    Walking.canopyInflation.set(this.walker, value);
  }
  get queueTicket(): number {
    return Walking.queueTicket.get(this.walker);
  }
  set queueTicket(value: number) {
    Walking.queueTicket.set(this.walker, value);
  }
  get served(): number {
    return Walking.served.get(this.walker);
  }
  set served(value: number) {
    Walking.served.set(this.walker, value);
  }
  get gone(): boolean {
    return Walking.gone.get(this.walker) === 1;
  }
  set gone(value: boolean) {
    Walking.gone.set(this.walker, value ? 1 : 0);
  }
  get grounded(): boolean {
    return Walking.grounded.get(this.walker) === 1;
  }
  set grounded(value: boolean) {
    Walking.grounded.set(this.walker, value ? 1 : 0);
  }
  get parachute(): boolean {
    return Walking.parachute.get(this.walker) === 1;
  }
  set parachute(value: boolean) {
    Walking.parachute.set(this.walker, value ? 1 : 0);
  }
  get health(): number {
    return WalkerCard.health.get(this.walker);
  }
  set health(value: number) {
    WalkerCard.health.set(this.walker, value);
  }
  get maxHealth(): number {
    return WalkerCard.maxHealth.get(this.walker);
  }
  set maxHealth(value: number) {
    WalkerCard.maxHealth.set(this.walker, value);
  }
  get paper(): number {
    return WalkerCard.paper.get(this.walker);
  }
  set paper(value: number) {
    WalkerCard.paper.set(this.walker, value);
  }
  get vip(): boolean {
    return WalkerCard.vip.get(this.walker) === 1;
  }
  set vip(value: boolean) {
    WalkerCard.vip.set(this.walker, value ? 1 : 0);
  }
}
/** Each walker's body: the same object for the walker's whole life. */
export const Walker = new Refs<WalkBody>();

/** A body as snapshots send it. */
export interface WalkBodyView extends WalkerIdentity {
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  vy: number;
  face: number;
  r: number;
  mass: number;
  input: WalkInput;
  inputAt: number;
  gone: boolean;
  grounded: boolean;
  parachute: boolean;
  queueTicket: number;
  served: number;
  health: number;
  maxHealth: number;
  paper: number;
  vip: boolean;
}

export interface ArenaEvent {
  id: number;
  at: number;
  kind: 'stamp';
  /** The player who caused it, if any. */
  origin?: string;
  target: number;
  x: number;
  z: number;
}

export interface ArenaBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Axis-aligned box obstacle (centre x/z, width along x, depth along z). */
export interface ArenaObstacle {
  x: number;
  z: number;
  width: number;
  depth: number;
  y?: number;
  /** Only stops bodies without the VIP pass (the purgatory lane's rope gate). */
  vip?: boolean;
}

/** An arena's state besides its bodies (which are entities). */
export interface Arena {
  epoch: string;
  /** Time the arena was advanced to (ms). */
  time: number;
  events: ArenaEvent[];
  eventSeq: number;
  host?: WalkEntity;
  /** Body served at Saint Pierre's desk (purgatories only). */
  desk?: number | null;
  bounds?: ArenaBounds;
  obstacles?: readonly ArenaObstacle[];
  revision?: number;
  /** Saint Pierre is dead (docs/purgatory-sky.md): nobody is served at his desk. */
  saintDown?: boolean;
  /** The VIP guard is dead: the VIP window is closed. */
  vipClosed?: boolean;
}
/** An arena as snapshots send it, with its bodies. */
export type ArenaSnapshot = Arena & { bodies: WalkBodyView[] };

/** A new arena of the epoch `epoch`, not advanced yet. */
export const newArena = (epoch: string): Arena => ({
  epoch,
  time: NaN,
  events: [],
  eventSeq: 0,
  revision: 0,
});

export interface PlanarPoint {
  x: number;
  z: number;
}

/** How a world walks: its units and the behaviour it adds to the arena. */
export interface WalkRules {
  /** The tag of the world's bodies. */
  realm: Realm;
  /** Player acceleration in arena units/s² (scale.ts walkAcceleration). */
  acceleration: number;
  /** NPC acceleration in arena units/s². */
  npcAcceleration?: number;
  /** Arena units of the scene's height, for worlds with falls (office); flat otherwise. */
  verticalUnit?: number;
  /** Bounds used when the arena has none. */
  bounds?(bodies: readonly WalkBody[]): ArenaBounds;
  /** Unit intent of each NPC, once per step (NPCs absent from the map stand still). */
  steer?(bodies: readonly WalkBody[]): Map<number, PlanarPoint>;
  /** Extra constraint on an owned body after collisions (e.g. queue order). */
  constrain?(bodies: readonly WalkBody[], body: WalkBody): void;
  /** True when this body walks through this obstacle. */
  passes?(body: WalkBody, obstacle: ArenaObstacle): boolean;
  /** Called after each step with its duration (e.g. desk service). */
  afterStep?(
    arena: Arena,
    bodies: readonly WalkBody[],
    now: number,
    milliseconds: number,
    owned: (body: WalkBody) => boolean,
  ): void;
}

// ---------------------------------------------------------------- walkers
/** Each world's walkers, by realm and then by body id, in order of arrival. */
const indexes = new WeakMap<GameWorld, Map<Realm, Map<number, Entity>>>();
function indexOf(world: GameWorld, realm: Realm): Map<number, Entity> {
  let realms = indexes.get(world);
  if (!realms) indexes.set(world, (realms = new Map()));
  let index = realms.get(realm);
  if (!index) realms.set(realm, (index = new Map()));
  return index;
}

/** Each index's walkers as a list, kept until a walker arrives or leaves. */
const lists = new WeakMap<Map<number, Entity>, readonly WalkBody[]>();

/**
 * The walkers of `realm`, in order of arrival. The list is shared between calls until a walker
 * arrives or leaves (a long queue is listed many times a step): never change it in place.
 */
export function walkersOf(world: GameWorld, realm: Realm): readonly WalkBody[] {
  const index = indexOf(world, realm);
  let list = lists.get(index);
  if (!list) {
    list = Array.from(index.values(), (walker) => Walker.get(walker)!);
    lists.set(index, list);
  }
  return list;
}

/** The walker with this body id. */
export function walkerById(world: GameWorld, realm: Realm, id: unknown): WalkBody | undefined {
  const walker = indexOf(world, realm).get(id as number);
  return walker === undefined ? undefined : Walker.get(walker);
}

/** The player's own body there, unless it is gone. */
export const walkerOfPlayer = (
  world: GameWorld,
  realm: Realm,
  playerId: WalkEntity,
): WalkBody | undefined =>
  walkersOf(world, realm).find(
    (body) => body.kind === 'player' && body.entity === playerId && !body.gone,
  );

/** A walker of this shape steps into `realm` at `at`, standing still. */
export function spawnWalker(
  world: GameWorld,
  realm: Realm,
  identity: WalkerIdentity,
  at: { x: number; z: number; y: number },
  now: number,
  shape: { radius: number; mass?: number },
): WalkBody {
  const walker = spawn(world);
  attach(world, walker, Walking, {
    x: at.x,
    y: at.y,
    z: at.z,
    face: Math.PI,
    radius: shape.radius,
    mass: shape.mass ?? 1,
    inputAt: now,
    queueTicket: identity.id,
    grounded: 1,
  });
  attach(world, walker, WalkerCard);
  tag(world, walker, realm);
  const body = new WalkBody(walker, identity);
  Walker.set(walker, body);
  tag(world, walker, Walker);
  const index = indexOf(world, realm);
  index.set(identity.id, walker);
  lists.delete(index);
  return body;
}

/** The walker leaves its realm and the world. */
export function removeWalker(world: GameWorld, realm: Realm, body: WalkBody): void {
  const index = indexOf(world, realm);
  if (index.get(body.id) !== body.walker) return;
  index.delete(body.id);
  lists.delete(index);
  Walker.set(body.walker, undefined);
  despawn(world, body.walker);
}

/** Every walker of `realm` leaves. */
export function clearWalkers(world: GameWorld, realm: Realm): void {
  for (const body of walkersOf(world, realm)) removeWalker(world, realm, body);
}

/** The body as snapshots send it. */
export function bodyView(body: WalkBody): WalkBodyView {
  return {
    id: body.id,
    entity: body.entity,
    kind: body.kind,
    ...(body.name === undefined ? {} : { name: body.name }),
    ...(body.enemyType === undefined ? {} : { enemyType: body.enemyType }),
    ...(body.fixed ? { fixed: true } : {}),
    x: body.x,
    z: body.z,
    y: body.y,
    vx: body.vx,
    vz: body.vz,
    vy: body.vy,
    face: body.face,
    r: body.radius,
    mass: body.mass,
    input: body.input,
    inputAt: body.inputAt,
    gone: body.gone,
    grounded: body.grounded,
    parachute: body.parachute,
    queueTicket: body.queueTicket,
    served: body.served,
    health: body.health,
    maxHealth: body.maxHealth,
    paper: body.paper,
    vip: body.vip,
  };
}

/** The arena with the bodies of `realm`, as snapshots send it. */
export const arenaView = <Shape extends Arena>(
  world: GameWorld,
  realm: Realm,
  shape: Shape,
): Shape & { bodies: WalkBodyView[] } => ({
  ...shape,
  bodies: walkersOf(world, realm).map(bodyView),
});

/** A body's card, as the server sends it (never simulated by a client). */
function writeCard(body: WalkBody, view: WalkBodyView): void {
  body.health = Number(view.health) || 0;
  body.maxHealth = Number(view.maxHealth) || 0;
  body.paper = Number(view.paper) || 0;
  body.vip = !!view.vip;
}
/** A body's motion, as a snapshot sends it. */
function writeMotion(body: WalkBody, view: WalkBodyView): void {
  body.x = view.x;
  body.y = view.y;
  body.z = view.z;
  body.vx = view.vx;
  body.vy = view.vy ?? 0;
  body.vz = view.vz;
  body.face = view.face;
  body.radius = view.r;
  body.input = view.input ?? { x: 0, z: 0 };
  body.inputAt = view.inputAt;
  body.queueTicket = view.queueTicket;
  body.served = view.served;
  body.gone = !!view.gone;
  body.grounded = view.grounded !== false;
  body.parachute = !!view.parachute;
}

/** The walker of a snapshot's body: spawned when new, every column as the snapshot sends it. */
export function placeWalker(world: GameWorld, realm: Realm, view: WalkBodyView): WalkBody {
  let body = walkerById(world, realm, view.id);
  if (body && (body.entity !== view.entity || body.kind !== view.kind)) {
    removeWalker(world, realm, body);
    body = undefined;
  }
  body ??= spawnWalker(world, realm, view, view, view.inputAt, {
    radius: view.r,
    mass: view.mass,
  });
  writeMotion(body, view);
  writeCard(body, view);
  return body;
}

/**
 * A client takes a snapshot's arena: its walkers of `realm` become the snapshot's bodies, except
 * the motion of those it simulates itself (its own, and the NPCs while it hosts them). Returns
 * the arena's other state. The walkers named by `unchanged` stay as they are: the snapshot says
 * of them what the last one said.
 */
export function acceptArena(
  world: GameWorld,
  realm: Realm,
  previous: Arena | null | undefined,
  snapshot: ArenaSnapshot,
  localId: WalkEntity,
  unchanged: ReadonlySet<number> | null = null,
): Arena {
  const { bodies, ...arena } = structuredClone(snapshot);
  const sameEpoch = !!previous && arena.epoch === previous.epoch;
  if (!sameEpoch) clearWalkers(world, realm);
  else arena.time = previous.time;
  const present = new Set<number>();
  for (const view of bodies) {
    present.add(view.id);
    const body = sameEpoch ? walkerById(world, realm, view.id) : undefined;
    const owned =
      !!body &&
      body.entity === view.entity &&
      (view.entity === localId ||
        (view.kind === 'enemy' && arena.host === localId && previous!.host === localId));
    if (!owned) {
      placeWalker(world, realm, view);
      continue;
    }
    writeCard(body, view);
    body.gone = view.kind === 'enemy' ? !!view.gone || body.gone : !!view.gone;
  }
  for (const body of walkersOf(world, realm))
    if (!present.has(body.id) && !unchanged?.has(body.id)) removeWalker(world, realm, body);
  return arena;
}

// ---------------------------------------------------------------- simulation
export const STEP = 1 / 60;
const INPUT_TIMEOUT = 450, // ms: an input older than this is released
  DRAG = 7,
  FREE_FALL_DRAG = 0.25,
  PARACHUTE_DRAG = 1.5,
  MAX_SPEED = 15,
  MAX_AIR_SPEED = 100;

function collide(
  first: WalkBody,
  second: WalkBody,
  owned: (body: WalkBody) => boolean,
  verticalUnit: number,
): void {
  if (
    first.gone ||
    second.gone ||
    (first.fixed && second.fixed) ||
    Math.abs(first.y - second.y) > 1.7 * verticalUnit ||
    (!owned(first) && !owned(second))
  )
    return;
  let dx = second.x - first.x,
    dz = second.z - first.z,
    distance = Math.hypot(dx, dz);
  const reach = first.radius + second.radius;
  if (distance >= reach) return;
  if (distance < 0.0001) {
    dx = first.id < second.id ? 0.001 : -0.001;
    dz = 0;
    distance = 0.001;
  }
  const nx = dx / distance,
    nz = dz / distance,
    firstShare = owned(first) && !first.fixed ? 1 / first.mass : 0,
    secondShare = owned(second) && !second.fixed ? 1 / second.mass : 0,
    movable = firstShare + secondShare;
  // Neither can move here (a fixed body against a body this client does not simulate).
  if (!(movable > 0)) return;
  const penetration = ((reach - distance) * 0.8) / movable;
  first.x -= nx * penetration * firstShare;
  first.z -= nz * penetration * firstShare;
  second.x += nx * penetration * secondShare;
  second.z += nz * penetration * secondShare;
  const closing = (second.vx - first.vx) * nx + (second.vz - first.vz) * nz;
  if (closing < 0) {
    const impulse = (-closing * 1.08) / movable;
    first.vx -= nx * impulse * firstShare;
    first.vz -= nz * impulse * firstShare;
    second.vx += nx * impulse * secondShare;
    second.vz += nz * impulse * secondShare;
  }
}

function keepInside(body: WalkBody, bounds: ArenaBounds): void {
  if (body.x < bounds.minX + body.radius) {
    body.x = bounds.minX + body.radius;
    body.vx = Math.abs(body.vx) * 0.15;
  }
  if (body.x > bounds.maxX - body.radius) {
    body.x = bounds.maxX - body.radius;
    body.vx = -Math.abs(body.vx) * 0.15;
  }
  if (body.z < bounds.minZ + body.radius) {
    body.z = bounds.minZ + body.radius;
    body.vz = Math.abs(body.vz) * 0.15;
  }
  if (body.z > bounds.maxZ - body.radius) {
    body.z = bounds.maxZ - body.radius;
    body.vz = -Math.abs(body.vz) * 0.15;
  }
}

function pushOutOf(body: WalkBody, obstacle: ArenaObstacle): void {
  const dx = body.x - obstacle.x,
    dz = body.z - obstacle.z,
    px = obstacle.width / 2 + body.radius - Math.abs(dx),
    pz = obstacle.depth / 2 + body.radius - Math.abs(dz);
  if (px <= 0 || pz <= 0) return;
  if (px < pz) {
    body.x += Math.sign(dx || 1) * px;
    body.vx = 0;
  } else {
    body.z += Math.sign(dz || 1) * pz;
    body.vz = 0;
  }
}

const DEFAULT_BOUNDS: ArenaBounds = Object.freeze({ minX: -10, maxX: 10, minZ: 0, maxZ: 80 });

/**
 * Advances the arena and its bodies to `to` (ms) in fixed steps. With an `owner`, only the
 * bodies that client simulates move (its own, and the NPCs if it hosts them).
 */
export function advanceArena(
  world: GameWorld,
  arena: Arena,
  to: number,
  rules: WalkRules,
  owner: WalkEntity = null,
): Arena {
  const owned = (body: WalkBody): boolean =>
    !owner || body.entity === owner || (body.kind === 'enemy' && arena.host === owner);
  const vertical = rules.verticalUnit;
  if (!Number.isFinite(arena.time)) arena.time = to;
  const elapsed = Math.min(500, Math.max(0, to - arena.time));
  const end = arena.time + elapsed;
  const bodies = walkersOf(world, rules.realm);
  while (arena.time < end - 0.001) {
    const milliseconds = Math.min(STEP * 1000, end - arena.time),
      deltaSeconds = milliseconds / 1000,
      now = arena.time + milliseconds;
    const intents = rules.steer?.(bodies);
    for (const body of bodies) {
      if (body.gone || body.fixed || !owned(body)) continue;
      let dx = 0,
        dz = 0;
      if (body.kind === 'enemy') {
        const intent = intents?.get(body.id);
        if (intent) ({ x: dx, z: dz } = intent);
      } else if (now - body.inputAt < INPUT_TIMEOUT) {
        ({ x: dx, z: dz } = body.input);
      }
      const norm = Math.max(1, Math.hypot(dx, dz));
      dx /= norm;
      dz /= norm;
      if (dx || dz) body.face = Math.atan2(dx, dz);
      else if (body.kind === 'enemy') body.face = Math.PI;
      // A jump keeps the ground's control and speed limit; only a real fall (faster than a jump
      // ever comes down) is free fall.
      const airborne = !!vertical && !body.grounded && body.vy < -WALKER_FREEFALL_SPEED * MAP.ratio;
      const accel = body.kind === 'enemy' ? (rules.npcAcceleration ?? 14) : rules.acceleration,
        drag = airborne ? (body.parachute ? PARACHUTE_DRAG : FREE_FALL_DRAG) : DRAG;
      body.vx = (body.vx + dx * accel * deltaSeconds) * Math.exp(-drag * deltaSeconds);
      body.vz = (body.vz + dz * accel * deltaSeconds) * Math.exp(-drag * deltaSeconds);
      const speed = Math.hypot(body.vx, body.vz),
        maxSpeed = airborne ? MAX_AIR_SPEED : MAX_SPEED;
      if (speed > maxSpeed) {
        body.vx *= maxSpeed / speed;
        body.vz *= maxSpeed / speed;
      }
      body.x += body.vx * deltaSeconds;
      body.z += body.vz * deltaSeconds;
    }
    const bounds = arena.bounds || rules.bounds?.(bodies) || DEFAULT_BOUNDS;
    for (let pass = 0; pass < 3; pass++) {
      // Broad phase: most pairs are far apart, so the cheap planar test comes before the call.
      // Fixed bodies (queue places) meet only the bodies that move: the pairs among them are not tried.
      for (let bodyIndex = 0; bodyIndex < bodies.length; bodyIndex++) {
        const moving = bodies[bodyIndex];
        if (moving.fixed) continue;
        for (let otherIndex = 0; otherIndex < bodies.length; otherIndex++) {
          const other = bodies[otherIndex];
          if (otherIndex === bodyIndex || (!other.fixed && otherIndex < bodyIndex)) continue;
          const reach = moving.radius + other.radius;
          if (Math.abs(other.x - moving.x) >= reach || Math.abs(other.z - moving.z) >= reach)
            continue;
          collide(moving, other, owned, vertical || 1);
        }
      }
      for (const body of bodies) {
        if (body.fixed || !owned(body)) continue;
        rules.constrain?.(bodies, body);
        keepInside(body, bounds);
        for (const obstacle of arena.obstacles || []) {
          if (Number.isFinite(obstacle.y) && Math.abs(body.y - obstacle.y!) > 1.7 * (vertical || 1))
            continue;
          if (!rules.passes?.(body, obstacle)) pushOutOf(body, obstacle);
        }
      }
    }
    rules.afterStep?.(arena, bodies, now, milliseconds, owned);
    arena.time = now;
  }
  // Do not fast-forward through long unattended periods or apply ancient movement inputs.
  if (to - arena.time > 500) arena.time = to;
  return arena;
}

// ---------------------------------------------------------------- network relay
// Cooperative authority: a body is simulated by its player, NPCs by the host.
const MOTION_KEYS = ['x', 'z', 'vx', 'vz', 'face', 'served', 'queueTicket'] as const;
export type MotionKey = (typeof MOTION_KEYS)[number];

/** Owned body state relayed by its simulating client (see bodyMotion). */
export type BodyMotion = Record<MotionKey, number> & {
  id: number;
  input: WalkInput;
  gone: boolean;
  y: number | null;
  vy: number;
  parachute: boolean;
  grounded: boolean;
};

/** What a client sends of its own body (and, as host, its NPCs) with its commands. */
export interface OwnBodyReport {
  epoch: string;
  body: BodyMotion;
  npcs: BodyMotion[];
}
/** Network report of a client's own body and, for the host, its NPCs. */
export interface BodyReport {
  epoch?: unknown;
  body?: BodyMotion;
  npcs?: BodyMotion[];
}

export function bodyMotion(body: WalkBody): BodyMotion;
export function bodyMotion(body: WalkBody | null | undefined): BodyMotion | null;
export function bodyMotion(body: WalkBody | null | undefined): BodyMotion | null {
  if (!body) return null;
  return {
    id: body.id,
    x: body.x,
    z: body.z,
    vx: body.vx,
    vz: body.vz,
    face: body.face,
    served: body.served,
    queueTicket: body.queueTicket,
    input: body.input,
    gone: body.gone,
    y: body.y,
    vy: body.vy,
    parachute: body.parachute,
    grounded: body.grounded,
  };
}
// `motion` comes from the network: every field is validated before use.
export function acceptBodyMotion(body: WalkBody, motion: BodyMotion | null | undefined): boolean {
  if (
    !motion ||
    motion.id !== body.id ||
    !MOTION_KEYS.every((key) => Number.isFinite(motion[key]) && Math.abs(motion[key]) < 1e15) ||
    Math.abs(motion.x) > 1000000 ||
    Math.abs(motion.z) > 1000000 ||
    Math.abs(motion.vx) > 100 ||
    Math.abs(motion.vz) > 100
  )
    return false;
  for (const key of MOTION_KEYS) body[key] = motion[key];
  if (Number.isFinite(motion.y) && Math.abs(motion.y!) < 2000) body.y = motion.y!;
  body.vy = Number.isFinite(motion.vy) ? clamp(motion.vy, -100, 100) : 0;
  body.parachute = !!motion.parachute;
  body.grounded = motion.grounded !== false;
  body.input = {
    x: clamp(Number(motion.input?.x) || 0, -1, 1),
    z: clamp(Number(motion.input?.z) || 0, -1, 1),
  };
  return true;
}
/** Server side: applies a client's report to its body (and the host's NPCs). */
export function relayBodyReport(
  world: GameWorld,
  realm: Realm,
  arena: Arena,
  actor: WalkBody,
  report: BodyReport | null | undefined,
  now: number,
): void {
  if (!report || report.epoch !== arena.epoch || report.body?.id !== actor.id) return;
  if (!acceptBodyMotion(actor, report.body)) return;
  actor.inputAt = now;
  if (arena.host === actor.entity)
    for (const motion of (report.npcs || []).slice(0, 100)) {
      const npc = walkerById(world, realm, motion?.id);
      if (npc?.kind === 'enemy' && acceptBodyMotion(npc, motion)) {
        if (!npc.gone && motion.gone)
          arena.events.push({
            id: ++arena.eventSeq,
            at: now,
            kind: 'stamp',
            target: npc.id,
            x: 0,
            z: -1,
          });
        npc.gone = !!motion.gone;
      }
    }
  arena.events = arena.events.slice(-128);
}
