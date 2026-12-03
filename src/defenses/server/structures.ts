// The ground defenses in the room's ECS world (docs/ecs.md): one entity per structure of
// `room.groundDefense` (the record clients receive), with what it does as components. An
// automatic turret fires at the swarm on its own; the other structures only stand for now.
import {
  Refs,
  defineTag,
  despawn,
  slots,
  spawn,
  tag,
  idOf,
  type Entity,
} from '../../engine/ecs/ecs.ts';
import { groundCommand, type GroundStructure } from '../ground-defense-state.ts';
import { deliveryHeightAt } from '../../economy/delivery.ts';
import { isFortification } from '../ground-fortifications.ts';
import { money } from '../../common/balance.ts';
import { fireGroundSentries, isTurret, turretSource, turretSpec } from '../ground-sentry.ts';
import { swarmFrame } from '../../waves/waves.ts';
import type { RoomSystem } from '../../common/server/room.ts';
import type { WavePlan, WaveEnemy } from '../../waves/waves.ts';
import type { Room } from '../../common/server/room.ts';
import { groundUnits } from '../../creatures/server/ground-walk.ts';

/** The structure's record in the room's defense state. */
export const Placed = new Refs<GroundStructure>();
/** Fires at the insects in range, one cartridge a round (src/defenses/ground-sentry.ts). */
export const AutoTurret = defineTag('AutoTurret');

const entityOf = new WeakMap<GroundStructure, Entity>();

/** What the structures' systems ask of the room's rules (src/app/server/game.ts). */
interface StructureRules {
  plan(room: Room): WavePlan;
  /** Credits the turret's kind with the share of the insect's power its damage removes. */
  creditEnemy(
    room: Room,
    source: ReturnType<typeof turretSource>,
    index: number,
    enemy: WaveEnemy,
    amount: number,
  ): void;
  defeatEnemy(room: Room, index: number, position?: number[] | null): boolean;
  registerFortification(room: Room, id: string): void;
}
/** Structures built since the last step enter the world, removed ones leave it. */
export const trackStructures: RoomSystem<StructureRules> = (world, _seconds, { room }) => {
  const standing = new Set<GroundStructure>(room.groundDefense.structures);
  for (const slot of [...slots(world, [Placed])]) {
    const structure = Placed.get(slot)!;
    if (standing.has(structure)) continue;
    entityOf.delete(structure);
    Placed.set(slot, undefined);
    despawn(world, idOf(slot));
  }
  for (const structure of standing) {
    if (entityOf.has(structure)) continue;
    const entity = spawn(world);
    Placed.set(entity, structure);
    tag(world, entity, Placed);
    // An upgrade changes a turret's kind in place, never into something else than a turret.
    if (isTurret(structure.kind)) tag(world, entity, AutoTurret);
    entityOf.set(structure, entity);
  }
};

/**
 * The turrets fire at the swarm. A Gatling may owe several rounds per server tick (dueShots in
 * ground-sentry.ts): one effect per turret and tick carries the count, the client spreads them.
 */
export const fireTurrets: RoomSystem<StructureRules> = (world, _seconds, { game, room, now }) => {
  if (room.phase !== 'combat') return;
  const turrets = slots(world, [AutoTurret, Placed]).map((slot) => Placed.get(slot)! as any);
  if (!turrets.some((turret) => turret.hp > 0 && turret.ammo >= 1)) return;
  // Ticks at half the fastest live cadence, so that an exact cadence never falls behind.
  const fastest = Math.min(
    ...turrets.map((turret) => {
      const spec = turretSpec(turret.kind);
      return spec.exactCadence ? spec.intervalMs / 2 : spec.intervalMs;
    }),
  );
  if (now - room.sentryClock < fastest) return;
  room.sentryClock = now;
  const plan = game.plan(room);
  const frames = swarmFrame(plan.roster, (now - room.started) / 1000, groundUnits(world));
  const targets = frames.map((frame: any, index: number) =>
    frame && !room.kills.has(index) && (room.enemyDamage[index] || 0) < plan.roster[index].hp
      ? { id: index, p: frame.p, dead: false }
      : null,
  );
  const bursts = new Map();
  const fired = fireGroundSentries(turrets, targets, now, (target, turret, damage) => {
    const id = target.id;
    const dealt = damage * room.balance.damage;
    game.creditEnemy(room, turretSource(turret.kind), id, plan.roster[id], dealt);
    room.enemyDamage[id] = (room.enemyDamage[id] || 0) + dealt;
    if (room.enemyDamage[id] >= plan.roster[id].hp) {
      game.defeatEnemy(room, id, target.p);
      target.dead = true;
    }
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
      p: [turret.position[0], (turret.y || 0) + 0.03, turret.position[1]],
      target: target.p,
      at: now,
    };
    if (turretSpec(turret.kind).exactCadence) {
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
  _world,
  _seconds,
  { game, room, now },
) => {
  const drops = room.groundDefense.drops;
  if (!drops?.length) return;
  for (const drop of [...drops]) {
    if (deliveryHeightAt(drop, now) > drop.landingY) continue;
    // Paid when dropped (Game.airdrop): a server drop always has its price.
    const price = drop.price ?? 0;
    drops.splice(drops.indexOf(drop), 1);
    try {
      const { ids } = groundCommand(
        room.groundDefense,
        drop.command,
        [drop.x, drop.z],
        price,
        now,
        { castor: true, y: drop.landingY },
      );
      if (isFortification(drop.kind)) game.registerFortification(room, ids[0]);
    } catch {
      room.dollars = money(room.dollars + price); // the spot was taken meanwhile
    }
    room.groundDefense.revision++;
  }
};
