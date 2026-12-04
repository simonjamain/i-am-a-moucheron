// The ground defenses in the room's ECS world (docs/ecs.md): one entity per structure (wall
// piece, tape, sugar, turret, fortification) and per construction still falling from a Castor
// volant. The world is their only copy: snapshots, the shared rules (groundCommand) and the walk
// of ground insects read views of it, and only this module writes it.
import {
  Refs,
  attach,
  defineComponent,
  despawn,
  has,
  slots,
  spawn,
  tag,
  type Entity,
  type GameWorld,
} from '../../engine/ecs/ecs.ts';
import {
  BLOCKING_KINDS,
  groundCommand,
  type GroundChange,
  type GroundDefenseSnapshot,
  type GroundDefenseState,
  type GroundDrop,
  type GroundLedger,
  type GroundStructure,
} from '../ground-defense-state.ts';
import { deliveryHeightAt } from '../../economy/delivery.ts';
import { FORTIFICATIONS, isFortification } from '../ground-fortifications.ts';
import { money } from '../../common/balance.ts';
import {
  dueShots,
  isTurret,
  pickTarget,
  shotClock,
  turretSpec,
  type SentryTarget,
} from '../ground-sentry.ts';
import { swarmFrame } from '../../waves/waves.ts';
import type { RoomSystem } from '../../common/server/room.ts';
import type { WavePlan } from '../../waves/waves.ts';
import type { Room } from '../../common/server/room.ts';
import type { ServicedStructure } from '../../economy/paid-service.ts';
import type { EquipmentStation } from '../../economy/equipment.ts';
import { groundPoses } from '../../creatures/server/ground-walk.ts';

/** What a structure is and where: what snapshots send besides its components' values. */
export type StructureShape = Omit<GroundStructure, 'hp' | 'maxHp' | 'ammo' | 'aimTarget'>;

/** The structure's shape. Never changed in place: an upgrade gives a new one. */
export const Structure = new Refs<StructureShape>();
/** Hit points (walls, turrets, fortifications). */
export const Durability = defineComponent('Durability', {
  hp: Float64Array,
  maxHp: Float64Array,
});
/** Rounds left (turrets, fortifications). */
export const Magazine = defineComponent('Magazine', { ammo: Float64Array });
/**
 * Fires at the insects in range on its own (src/defenses/ground-sentry.ts): when its last round
 * left (-Infinity: never), and at what (`aimed`: it has a target, for the client's model).
 */
export const AutoTurret = defineComponent('AutoTurret', {
  lastShotAt: Float64Array,
  aimX: Float64Array,
  aimY: Float64Array,
  aimZ: Float64Array,
  aimed: Uint8Array,
});
/** A construction falling from a Castor volant: built where it lands. */
export const Falling = new Refs<GroundDrop>();

/** Each world's entities by id, in order of arrival (the snapshots keep that order). */
type Index = WeakMap<GameWorld, Map<string, Entity>>;
const structureIndexes: Index = new WeakMap();
const dropIndexes: Index = new WeakMap();
function indexOf(indexes: Index, world: GameWorld): Map<string, Entity> {
  let index = indexes.get(world);
  if (!index) indexes.set(world, (index = new Map()));
  return index;
}

/** The structure as snapshots send it, with its components' current values. */
function structureView(world: GameWorld, entity: Entity): GroundStructure {
  const view: GroundStructure = { ...Structure.get(entity)! };
  if (has(world, entity, Durability)) {
    view.hp = Durability.hp.get(entity);
    view.maxHp = Durability.maxHp.get(entity);
  }
  if (has(world, entity, Magazine)) view.ammo = Magazine.ammo.get(entity);
  if (has(world, entity, AutoTurret) && AutoTurret.aimed.get(entity))
    view.aimTarget = [
      AutoTurret.aimX.get(entity),
      AutoTurret.aimY.get(entity),
      AutoTurret.aimZ.get(entity),
    ];
  return view;
}

/** The room's standing structures, in order of construction. */
export const structureList = (world: GameWorld): GroundStructure[] =>
  [...indexOf(structureIndexes, world).values()].map((entity) => structureView(world, entity));

export const structureCount = (world: GameWorld): number => indexOf(structureIndexes, world).size;

/** What a command is judged against (groundCommand). */
export const groundLedger = (world: GameWorld, defense: GroundDefenseState): GroundLedger => ({
  structures: structureList(world),
  nextId: defense.nextId,
});

/** The room's ground defense as snapshots send it. */
export function groundSnapshot(
  world: GameWorld,
  defense: GroundDefenseState,
): GroundDefenseSnapshot {
  const drops = [...indexOf(dropIndexes, world).values()].map((entity) => {
    const { id, kind, command, x, z, angle, fromY, landingY, startedAt } = Falling.get(entity)!;
    return structuredClone({ id, kind, command, x, z, angle, fromY, landingY, startedAt });
  });
  return {
    revision: defense.revision,
    navigationRevision: defense.navigationRevision,
    structures: structureList(world),
    ...(drops.length ? { drops } : {}),
  };
}

function build(world: GameWorld, item: GroundStructure): void {
  const { hp, maxHp, ammo, aimTarget: _aimTarget, ...shape } = item;
  const entity = spawn(world);
  Structure.set(entity, shape);
  tag(world, entity, Structure);
  if (hp !== undefined) attach(world, entity, Durability, { hp, maxHp: maxHp ?? hp });
  if (ammo !== undefined) attach(world, entity, Magazine, { ammo });
  if (isTurret(shape.kind)) attach(world, entity, AutoTurret, { lastShotAt: -Infinity });
  indexOf(structureIndexes, world).set(shape.id, entity);
}

/** Applies a change that groundCommand accepted. */
export function applyGroundChange(
  world: GameWorld,
  defense: GroundDefenseState,
  change: GroundChange,
): void {
  defense.revision++;
  if (change.action === 'build') {
    for (const item of change.items) build(world, item);
    defense.nextId++;
    const [first] = change.items;
    if (BLOCKING_KINDS.includes(first.kind) && !first.y) defense.navigationRevision++;
    return;
  }
  const index = indexOf(structureIndexes, world);
  const entity = index.get(change.id)!;
  if (change.action === 'upgrade') {
    // Refitted: fully repaired and reloaded, its cadence restarts.
    const spec = turretSpec(change.kind);
    Structure.set(entity, { ...Structure.get(entity)!, kind: change.kind });
    attach(world, entity, Durability, { hp: spec.hp, maxHp: spec.hp });
    attach(world, entity, Magazine, { ammo: spec.ammo });
    attach(world, entity, AutoTurret, { lastShotAt: -Infinity });
  } else if (change.action === 'repair') {
    Durability.hp.set(entity, Durability.maxHp.get(entity));
  } else {
    if (BLOCKING_KINDS.includes(Structure.get(entity)!.kind)) defense.navigationRevision++;
    Structure.set(entity, undefined);
    index.delete(change.id);
    despawn(world, entity);
  }
}

/**
 * Ground insects hit wall `id` (server combat only, never a network command). Returns its hit
 * points left, or null when it is not a standing wall.
 */
export function damageBarricade(
  world: GameWorld,
  defense: GroundDefenseState,
  id: string,
  damage: number,
): number | null {
  if (!Number.isFinite(damage) || damage <= 0) throw Error('Dégâts invalides.');
  const entity = indexOf(structureIndexes, world).get(id);
  if (entity === undefined || Structure.get(entity)!.kind !== 'barricade') return null;
  const hp = Durability.hp.get(entity);
  if (hp <= 0) return null;
  const left = Math.max(0, hp - damage);
  Durability.hp.set(entity, left);
  defense.revision++;
  if (left === 0) defense.navigationRevision++;
  return left;
}

/** The structures the paid service may repair or reload (src/economy/paid-service.ts). */
export function servicedStructures(
  world: GameWorld,
  defense: GroundDefenseState,
): ServicedStructure[] {
  return [...indexOf(structureIndexes, world).values()].map((entity) => ({
    ...structureView(world, entity),
    setHp(hp: number) {
      Durability.hp.set(entity, hp);
      defense.revision++;
    },
    setAmmo(ammo: number) {
      Magazine.ammo.set(entity, ammo);
      defense.revision++;
    },
  }));
}

/**
 * Fortification `id` as an equipment station (its seat, its refills). Its hit points and rounds
 * are the structure's: the station reads and writes them on its entity.
 */
export function fortificationStation(world: GameWorld, id: string, slot: number): EquipmentStation {
  const entity = indexOf(structureIndexes, world).get(id)!;
  const shape = Structure.get(entity)!;
  if (!isFortification(shape.kind) || !shape.position) throw Error('Not a fortification: ' + id);
  const station: EquipmentStation = {
    ...shape,
    slot,
    x: shape.position[0],
    y: Math.max(0.00005, shape.y || 0),
    z: shape.position[1],
    name: FORTIFICATIONS[shape.kind].name,
  };
  return Object.defineProperties(station, {
    hp: {
      enumerable: true,
      get: () => Durability.hp.get(entity),
      set: (hp: number) => Durability.hp.set(entity, hp),
    },
    maxHp: { enumerable: true, get: () => Durability.maxHp.get(entity) },
    ammo: {
      enumerable: true,
      get: () => Magazine.ammo.get(entity),
      set: (ammo: number) => Magazine.ammo.set(entity, ammo),
    },
  });
}

/** A Castor volant drops a construction: it falls until `landGroundDrops` builds it. */
export function dropConstruction(
  world: GameWorld,
  defense: GroundDefenseState,
  drop: Omit<GroundDrop, 'id'>,
): void {
  const id = 'drop-' + ++defense.dropSeq;
  const entity = spawn(world);
  Falling.set(entity, { id, ...drop });
  tag(world, entity, Falling);
  indexOf(dropIndexes, world).set(id, entity);
  defense.revision++;
}

/**
 * The world's automatic turrets fire at `targets`; `hit` deals each round. Returns the rounds
 * fired.
 */
export function fireTurretsAt<E extends SentryTarget>(
  world: GameWorld,
  targets: readonly (E | null | undefined)[],
  now: number,
  hit: (target: E, turretSlot: number, damage: number) => void,
): number {
  let fired = 0;
  for (const slot of slots(world, [AutoTurret, Durability, Magazine, Structure])) {
    if (Durability.hp.array[slot] <= 0 || Magazine.ammo.array[slot] < 1) continue;
    const shape = Structure.array[slot]!;
    const spec = turretSpec(shape.kind as Parameters<typeof turretSpec>[0]);
    const lastShotAt = AutoTurret.lastShotAt.array[slot];
    const owed = dueShots(lastShotAt, spec, now);
    if (!owed) continue;
    let shots = 0;
    for (; shots < owed && Magazine.ammo.array[slot] >= 1; shots++) {
      const target = pickTarget(
        shape.position![0],
        shape.y || 0,
        shape.position![1],
        spec.range,
        targets,
      );
      if (!target) break;
      // Only the last target is replicated, for the turret's articulated model.
      AutoTurret.aimX.array[slot] = target.p[0];
      AutoTurret.aimY.array[slot] = target.p[1];
      AutoTurret.aimZ.array[slot] = target.p[2];
      AutoTurret.aimed.array[slot] = 1;
      Magazine.ammo.array[slot]--;
      hit(target, slot, spec.damage);
      fired++;
    }
    if (shots) AutoTurret.lastShotAt.array[slot] = shotClock(lastShotAt, spec, now, shots);
  }
  return fired;
}

/** What the structures' systems ask of the room's rules (src/app/server/game.ts). */
interface StructureRules {
  plan(room: Room): WavePlan;
  defeatEnemy(room: Room, index: number, position?: number[] | null): boolean;
  registerFortification(room: Room, id: string): void;
}

/**
 * The turrets fire at the swarm. A Gatling may owe several rounds per server tick (dueShots in
 * ground-sentry.ts): one effect per turret and tick carries the count, the client spreads them.
 */
export const fireTurrets: RoomSystem<StructureRules> = (world, _seconds, { game, room, now }) => {
  if (room.phase !== 'combat') return;
  const turrets = slots(world, [AutoTurret, Durability, Magazine, Structure]);
  if (!turrets.some((slot) => Durability.hp.array[slot] > 0 && Magazine.ammo.array[slot] >= 1))
    return;
  // Ticks at half the fastest live cadence, so that an exact cadence never falls behind.
  const fastest = Math.min(
    ...turrets.map((slot) => {
      const spec = turretSpec(Structure.array[slot]!.kind as Parameters<typeof turretSpec>[0]);
      return spec.exactCadence ? spec.intervalMs / 2 : spec.intervalMs;
    }),
  );
  if (now - room.sentryClock < fastest) return;
  room.sentryClock = now;
  const plan = game.plan(room);
  const frames = swarmFrame(plan.roster, (now - room.started) / 1000, groundPoses(world));
  const targets = frames.map((frame: any, index: number) =>
    frame && !room.kills.has(index) && (room.enemyDamage[index] || 0) < plan.roster[index].hp
      ? { id: index, p: frame.p, dead: false }
      : null,
  );
  const bursts = new Map<string, Record<string, any>>();
  const fired = fireTurretsAt(world, targets, now, (target, turretSlot, damage) => {
    const id = target.id;
    const dealt = damage * room.balance.damage;
    room.enemyDamage[id] = (room.enemyDamage[id] || 0) + dealt;
    if (room.enemyDamage[id] >= plan.roster[id].hp) {
      game.defeatEnemy(room, id, target.p);
      target.dead = true;
    }
    const turret = Structure.array[turretSlot]!;
    const burst = bursts.get(turret.id);
    if (burst) {
      burst.shots++;
      burst.target = target.p;
      return;
    }
    const effect: Record<string, any> = {
      id: ++room.effectSeq,
      kind: 'sentry-shot',
      sentry: turret.id,
      p: [turret.position![0], (turret.y || 0) + 0.03, turret.position![1]],
      target: target.p,
      at: now,
    };
    if (turretSpec(turret.kind as Parameters<typeof turretSpec>[0]).exactCadence) {
      effect.turret = turret.kind;
      effect.shots = 1;
      bursts.set(turret.id, effect);
    }
    room.effects.push(effect);
  });
  if (fired) room.groundDefense.revision++;
};

/** A construction dropped by a Castor volant is built where it lands. */
export const landGroundDrops: RoomSystem<StructureRules> = (
  world,
  _seconds,
  { game, room, now },
) => {
  const index = indexOf(dropIndexes, world);
  for (const [id, entity] of [...index]) {
    const drop = Falling.get(entity)!;
    if (deliveryHeightAt(drop, now) > drop.landingY) continue;
    index.delete(id);
    Falling.set(entity, undefined);
    despawn(world, entity);
    room.groundDefense.revision++;
    // Paid when dropped (Game.airdrop): a server drop always has its price.
    const price = drop.price ?? 0;
    try {
      const { change, ids } = groundCommand(
        groundLedger(world, room.groundDefense),
        drop.command,
        [drop.x, drop.z],
        price,
        { castor: true, y: drop.landingY },
      );
      applyGroundChange(world, room.groundDefense, change);
      if (isFortification(drop.kind)) game.registerFortification(room, ids[0]);
    } catch {
      room.dollars = money(room.dollars + price); // the spot was taken meanwhile
    }
  }
};
