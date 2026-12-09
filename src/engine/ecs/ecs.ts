// The game's entity-component-system layer over bitECS (npm `bitecs`): entity ids,
// components as typed arrays read through `get`/`set`, systems ordered by phase, and the
// network ids that link a server entity to its copy on a client. See docs/ecs.md.
import {
  addComponent,
  addEntity,
  createEntityIndex,
  createWorld,
  entityExists,
  getAllEntities,
  hasComponent,
  query,
  removeComponent,
  removeEntity,
  type QueryTerm,
  type World,
} from 'bitecs';
export type { QueryTerm };
/** A query term: the entities without this component. */
export { Not } from 'bitecs';

/**
 * An entity id: the slot (index into every component array) and the slot's generation. The
 * generation is this layer's: bitECS 0.4.0's own versioning loses live entities once ids are
 * recycled (its `sparse` table is written with versioned ids and read with bare ones;
 * src/engine/ecs/ecs.test.mjs reproduces it), so bitECS only ever sees bare slots.
 */
export type Entity = number;
export const SLOT_BITS = 20;
export const GENERATION_BITS = 12;
const GENERATION_MASK = (1 << GENERATION_BITS) - 1;
export const SLOT_MASK = (1 << SLOT_BITS) - 1;
/**
 * Slots of the process. All worlds of a process (the server's rooms, the worlds of a test) share
 * one entity index, so that no two entities ever share a slot of the component arrays, which are
 * one per process. The arrays start at `INITIAL_SLOTS` and double when a slot beyond them is
 * taken, up to `MAX_SLOTS`; each world has its own budget (`createGameWorld(capacity)`).
 */
export const MAX_SLOTS = 1 << SLOT_BITS;
const INITIAL_SLOTS = 1 << 14;
let slotCount = INITIAL_SLOTS;
const INDEX = createEntityIndex();
/** Current generation of each slot, incremented when its entity is despawned. */
let GENERATIONS = new Uint16Array(slotCount);
/** The current id of the entity in a slot (a query yields slots). */
export const idOf = (slot: number): Entity => ((GENERATIONS[slot] << SLOT_BITS) | slot) >>> 0;

/** Index of an entity in the component arrays. A raw id with a generation is out of range. */
export const slotOf = (entity: Entity): number => entity & SLOT_MASK;
export const generationOf = (entity: Entity): number => entity >>> SLOT_BITS;

export type NumberArray =
  | Float64Array
  | Float32Array
  | Int32Array
  | Uint32Array
  | Int16Array
  | Uint16Array
  | Int8Array
  | Uint8Array;
export type ArrayType = new (length: number) => NumberArray;

/** Every field of the process, grown together with the slots. */
const FIELDS: Field[] = [];

/** One numeric field of a component: a dense array indexed by slot. */
export class Field {
  /**
   * Hot loops read the array directly, at `slotOf(e)`. It is replaced when the slots grow: read
   * it through the field, never keep it across a spawn.
   */
  array: NumberArray;
  constructor(Type: ArrayType) {
    this.array = new Type(slotCount);
    FIELDS.push(this);
  }
  /** The same values in an array of `length` slots. */
  grow(length: number): void {
    const grown = new (this.array.constructor as ArrayType)(length);
    grown.set(this.array);
    this.array = grown;
  }
  get(entity: Entity): number {
    return this.array[entity & SLOT_MASK];
  }
  set(entity: Entity, value: number): void {
    this.array[entity & SLOT_MASK] = value;
  }
}

/** A reference outside the arrays (a physics rig, a mesh): kept by slot, never serialized. */
export class Refs<T> {
  readonly array: (T | undefined)[] = [];
  get(entity: Entity): T | undefined {
    return this.array[entity & SLOT_MASK];
  }
  set(entity: Entity, value: T | undefined): void {
    this.array[entity & SLOT_MASK] = value;
  }
}

export type Schema = Readonly<Record<string, ArrayType>>;
export type Component<S extends Schema = Schema> = { readonly [K in keyof S]: Field } & {
  readonly name: string;
  /** Clears the entity's values: a reused slot keeps those of its former occupant. */
  clear(entity: Entity): void;
};

/** A component: one dense array per field. The object itself is the bitECS component. */
export function defineComponent<S extends Schema>(name: string, schema: S): Component<S> {
  const fields = Object.fromEntries(
    Object.entries(schema).map(([key, Type]) => [key, new Field(Type)]),
  ) as { [K in keyof S]: Field };
  const list = Object.values(fields) as Field[];
  return Object.freeze({
    ...fields,
    name,
    clear(entity: Entity): void {
      const slot = entity & SLOT_MASK;
      for (const field of list) field.array[slot] = 0;
    },
  });
}

/** A tag: a component without data, for queries only (bitECS compares references). */
export function defineTag(name: string): Readonly<{ name: string }> {
  return Object.freeze({ name });
}

export interface GameWorld {
  readonly ecs: World;
  /** Entities this world may hold at once (a room's budget). */
  readonly capacity: number;
  /** Entities it holds. */
  size: number;
}

/** The slots grow to hold `slot` (doubling). */
function growSlots(slot: number): void {
  let length = slotCount;
  while (length <= slot) length *= 2;
  for (const field of FIELDS) field.grow(length);
  const generations = new Uint16Array(length);
  generations.set(GENERATIONS);
  GENERATIONS = generations;
  slotCount = length;
}

export function createGameWorld(capacity = MAX_SLOTS): GameWorld {
  return { ecs: createWorld(INDEX), capacity, size: 0 };
}

export function spawn(world: GameWorld): Entity {
  if (world.size >= world.capacity)
    throw RangeError(`ECS: world full (${world.capacity} entities)`);
  const slot = addEntity(world.ecs);
  if (slot >= MAX_SLOTS) {
    removeEntity(world.ecs, slot);
    throw RangeError(`ECS: no free slot in the process (${MAX_SLOTS})`);
  }
  if (slot >= slotCount) growSlots(slot);
  world.size++;
  return idOf(slot);
}

/** False for an id whose slot was freed or reused since (the generation differs). */
export const alive = (world: GameWorld, entity: Entity): boolean =>
  entityExists(world.ecs, entity & SLOT_MASK) &&
  GENERATIONS[entity & SLOT_MASK] === generationOf(entity);

export function despawn(world: GameWorld, entity: Entity): void {
  if (!alive(world, entity)) return;
  const slot = entity & SLOT_MASK;
  removeEntity(world.ecs, slot);
  GENERATIONS[slot] = (GENERATIONS[slot] + 1) & GENERATION_MASK;
  world.size--;
}

/**
 * Despawns every entity of the world (a room closes): the slots go back to the process, which
 * all worlds share.
 */
export function clear(world: GameWorld): void {
  for (const slot of [...getAllEntities(world.ecs)]) despawn(world, idOf(slot));
}

/** Adds a component with cleared values, then the given ones. */
export function attach<S extends Schema>(
  world: GameWorld,
  entity: Entity,
  component: Component<S>,
  values: Partial<Record<keyof S, number>> = {},
): void {
  component.clear(entity);
  for (const key in values) (component[key] as Field).set(entity, values[key] as number);
  addComponent(world.ecs, entity & SLOT_MASK, component);
}

export function tag(world: GameWorld, entity: Entity, marker: object): void {
  addComponent(world.ecs, entity & SLOT_MASK, marker);
}

/** Removes a component or a tag: queries no longer see it, its values stay unread. */
export function detach(world: GameWorld, entity: Entity, component: object): void {
  removeComponent(world.ecs, entity & SLOT_MASK, component);
}

export const has = (world: GameWorld, entity: Entity, component: object): boolean =>
  hasComponent(world.ecs, entity & SLOT_MASK, component);

/**
 * Slots of the entities with every term (bitECS `query`), without allocation: what systems
 * iterate. Fields and refs read a slot like an id. Do not keep the result across changes.
 */
export const slots = (world: GameWorld, terms: QueryTerm[]): readonly number[] =>
  query(world.ecs, terms) as unknown as readonly number[];

/** Ids of the entities with every term (a new array). */
export const entities = (world: GameWorld, terms: QueryTerm[]): Entity[] =>
  Array.from(slots(world, terms), idOf);

// ------------------------------------------------------------------- systems
/** Order of a frame (or of a server tick); a system runs in its phase, in order of addition. */
export const PHASES = [
  'input',
  'simulate',
  'physics',
  'sync',
  'rules',
  'replicate',
  'render',
] as const;
export type Phase = (typeof PHASES)[number];
/** A system is a function; one with state of its own closes over it. */
export type System<C> = (world: GameWorld, deltaSeconds: number, context: C) => void;

export class Schedule<C> {
  private readonly phases = new Map<Phase, System<C>[]>(PHASES.map((phase) => [phase, []]));
  add(phase: Phase, system: System<C>): this {
    this.phases.get(phase)!.push(system);
    return this;
  }
  run(world: GameWorld, deltaSeconds: number, context: C): void {
    for (const systems of this.phases.values())
      for (const system of systems) system(world, deltaSeconds, context);
  }
}

// ------------------------------------------------------------------- network ids
/**
 * Server entity ids (`NetId`, same format) and their copies on this side. A reference that
 * arrives before its entity waits here and is resolved when the entity is bound.
 */
export class NetIds {
  private readonly toLocal = new Map<number, Entity>();
  private readonly toNet = new Map<Entity, number>();
  private readonly waiting = new Map<number, ((entity: Entity) => void)[]>();

  bind(net: number, entity: Entity): void {
    this.toLocal.set(net, entity);
    this.toNet.set(entity, net);
    const callbacks = this.waiting.get(net);
    if (!callbacks) return;
    this.waiting.delete(net);
    for (const callback of callbacks) callback(entity);
  }
  unbind(net: number): void {
    const entity = this.toLocal.get(net);
    if (entity !== undefined) this.toNet.delete(entity);
    this.toLocal.delete(net);
    this.waiting.delete(net);
  }
  local(net: number): Entity | undefined {
    return this.toLocal.get(net);
  }
  net(entity: Entity): number | undefined {
    return this.toNet.get(entity);
  }
  /** Calls back now if the entity is known, otherwise once it is bound. */
  resolve(net: number, callback: (entity: Entity) => void): void {
    const entity = this.toLocal.get(net);
    if (entity !== undefined) return callback(entity);
    const list = this.waiting.get(net);
    if (list) list.push(callback);
    else this.waiting.set(net, [callback]);
  }
  get pending(): number {
    return this.waiting.size;
  }
}

// ------------------------------------------------------------------- fixed step
/**
 * Fixed-step clock: how many steps of `step` seconds are owed at `now` (ms). A stalled caller
 * catches up `maxSteps` at most; the rest is dropped, not owed.
 */
export class FixedStep {
  readonly step: number;
  readonly maxSteps: number;
  private last: number | null = null;
  private pending = 0;
  constructor(step: number, maxSteps: number) {
    this.step = step;
    this.maxSteps = maxSteps;
  }
  due(now: number): number {
    if (this.last === null) this.last = now;
    this.pending = Math.min(
      this.pending + Math.max(0, now - this.last) / 1000,
      this.maxSteps * this.step,
    );
    this.last = now;
    // The epsilon absorbs float error on whole multiples of the step.
    const steps = Math.floor(this.pending / this.step + 1e-9);
    this.pending = Math.max(0, this.pending - steps * this.step);
    return steps;
  }
  /** Time already gathered toward the next step: the last step due ended this long ago. */
  get pendingSeconds(): number {
    return this.pending;
  }
}
