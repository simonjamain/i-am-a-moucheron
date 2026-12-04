import { isInteger, isKeyOf, isText, isVector, type Received } from '../../engine/net/received.ts';
import { crewOf, occupantOf, playerById } from '../../player/server/room-players.ts';
// Methods of Game for this domain; `this` is the Game (attached to its prototype), known by what
// these methods read of it (`CombatRules`).
import type { Room } from '../../common/server/room.ts';
import type { Pilot } from '../../player/pilot.ts';
import { HEAVY } from '../armament.ts';
import { PROJECTILES } from '../projectiles.ts';
import { RAPID_DCA_DAMAGE } from '../../defenses/fixed-dca.ts';
import { TANK_MG } from '../armament.ts';
import { ammoCapacity } from '../../economy/logistics.ts';
import { availableShell } from '../armament.ts';
import { canUseWeapon } from '../armament.ts';
import { clampProximity } from '../../vehicles/mobile-flak.ts';
import { createOrdnance } from '../ordnance.ts';
import { inFlight, land, launch, launchOf } from './ordnance.ts';
import { MAX_ORDNANCE } from './ordnance.ts';
import { requireGame } from '../../engine/net/require-game.ts';
import { amountOf, isFiniteNumber } from '../../engine/net/received.ts';
import { realmOf } from '../../player/pilot.ts';
import { vehicleById, vehicleOf } from '../../vehicles/server/room-vehicles.ts';
import type { Launch } from '../ordnance.ts';
import type { WavePlan } from '../../waves/waves.ts';

/** What these methods read of the Game. */
interface CombatRules {
  now(): number;
  plan(room: Room): WavePlan;
  sync(room: Room, player: Pilot, body: Received): void;
  kill(room: Room, player: Pilot, incarnation: unknown): void;
  once(room: Room, key: string, action: () => void): void;
  endOrdnance(room: Room, shot: Launch, now: number): void;
  defeatEnemy(room: Room, index: number, position?: number[] | null): void;
  rapidImpactAllowed(room: Room, player: Pilot, shot: string): boolean;
}

export const combatMethods = {
  heavyFire(this: CombatRules, room: Room, player: Pilot, body: Received) {
    const v = vehicleOf(room, player),
      weapon = body.weapon;
    requireGame(isText(body.shot, 120), 'Identifiant de tir invalide.', 400);
    if (room.ordnanceShots.has(player.id + ':' + body.shot)) return;
    requireGame(
      player.life === 'alive' &&
        v &&
        isKeyOf(HEAVY, weapon) &&
        canUseWeapon(v.type, player.seat ?? '', weapon),
      'Arme indisponible.',
    );
    requireGame(
      (body.vehicle === undefined || body.vehicle === v.id) &&
        (body.occupation === undefined || body.occupation === player.occupation),
      'Poste modifié.',
    );
    if (body.state)
      this.sync(room, player, {
        state: body.state,
        mode: player.mode,
        occupation: player.occupation,
      });
    if (weapon === 'missile') {
      requireGame(
        !inFlight(room.world).some((s) => s.vehicle === v.id && s.weapon === 'missile'),
        'Un missile est déjà en vol.',
      );
      v.arm({ missileOccupation: player.occupation });
    }
    const selected =
      weapon === 'he' || weapon === 'ap' ? availableShell(v.supplies.ammo, weapon) : weapon;
    requireGame(selected && v.supplies.ammo[selected] >= 1, 'Réserve vide.');
    const lane = selected === 'bomb' ? 'bomb' : 'cannon';
    requireGame(
      inFlight(room.world).length < MAX_ORDNANCE && room.ordnanceShots.size < 128000,
      'Trop de projectiles actifs.',
      429,
    );
    const direction = body.direction || [0, 0, -1];
    requireGame(isVector(direction) && Math.hypot(...direction) > 0.5, 'Visée invalide.', 400);
    if (selected === 'rocket') v.arm({ rocketSide: -(v.armament.rocketSide || -1) });
    if (selected === 'proximity') v.arm({ proximity: clampProximity(body.proximity) });
    v.supplies.ammo[selected]--;
    v.supplies.revision++;
    v.arm({ lastHeavy: { ...v.armament.lastHeavy, [lane]: this.now() } });
    room.ordnanceShots.add(player.id + ':' + body.shot);
    const record = createOrdnance({
      shot: body.shot,
      weapon: selected,
      vehicle: {
        ...v.armament,
        id: v.id,
        type: v.type,
        state: v.state,
        supplies: v.supplies,
        copilot: occupantOf(room.world, v.id, 'copilot')?.id,
      },
      shooter: player.id,
      direction,
      now: this.now(),
      wave: room.wave,
    });
    record.bonus *= room.balance.damage;
    launch(room.world, record);
    // A parked tank (nobody drives it) recoils on the server's physics.
    if (v.type === 'tank' && selected !== 'bomb') room.ecsHost?.kick(v.id, direction);
  },
  // Impact computed by the shooter and trusted: applied once. Damage to friends is the
  // shooter's decision too.
  heavyImpact(this: CombatRules, room: Room, player: Pilot, body: Received) {
    requireGame(typeof body.shot === 'string' && body.shot.length <= 120, 'Impact invalide.', 400);
    const shot = launchOf(room.world, player.id, body.shot);
    if (!shot) return; // already applied, expired or unknown: idempotent
    // Ended without blast (inert contact, lifetime, lost helicopter).
    if (body.fizzle === true) {
      land(room.world, shot);
      this.endOrdnance(room, shot, this.now());
      return;
    }
    // The report's lists of entries (each entry a list), at most 512.
    const entries = (value: unknown): unknown[][] =>
      Array.isArray(value) ? value.slice(0, 512).filter((entry) => Array.isArray(entry)) : [];
    const point = body.p;
    requireGame(
      Array.isArray(point) && point.length === 3 && point.every(Number.isFinite),
      'Impact invalide.',
      400,
    );
    const now = this.now(),
      profile = HEAVY[shot.weapon],
      // A piercing shell reports each enemy it crosses while it flies on.
      partial = shot.weapon === 'ap' && body.partial === true,
      // The shooter's report is trusted as is (cooperative game, no cheat control).
      amount = (damage: unknown) => (isFiniteNumber(damage) ? Math.max(0, damage) : 0);
    if (!partial) {
      land(room.world, shot);
      this.endOrdnance(room, shot, now);
    }
    room.effects.push({
      id: ++room.effectSeq,
      kind: shot.weapon === 'ap' ? 'piercing' : 'blast',
      p: point,
      shot: shot.shot,
      shooter: player.id,
      radius: profile.radius * (shot.radiusFactor || 1),
      at: now,
    });
    if (room.phase === 'combat' && shot.wave === room.wave) {
      const roster = this.plan(room).roster;
      for (const [index, damage, position] of entries(body.enemies)) {
        if (!isInteger(index) || room.kills.has(index)) continue;
        const enemy = roster[index];
        if (!enemy) continue;
        room.enemyDamage[index] = (room.enemyDamage[index] || 0) + amount(damage);
        if (room.enemyDamage[index] >= enemy.hp)
          this.defeatEnemy(room, index, isVector(position) ? position : undefined);
      }
    }
    for (const [id, damage] of entries(body.vehicles)) {
      const v = typeof id === 'string' ? vehicleById(room.world, id) : undefined;
      if (!v || v.state.hp <= 0) continue;
      v.state.hp = Math.max(0, v.state.hp - amount(damage));
      if (v.state.hp === 0) {
        v.ready = 0;
        for (const mate of crewOf(room.world, v.id)) this.kill(room, mate, mate.incarnation);
      }
    }
    const target = (id: unknown) => {
      const t = typeof id === 'string' ? playerById(room.world, id) : undefined;
      return t?.life === 'alive' && !t.vehicle_id ? t : null;
    };
    for (const [id, damage] of entries(body.players)) {
      const t = target(id);
      if (!t) continue;
      t.health = Math.max(0, t.health - amount(damage));
      if (!t.health) this.kill(room, t, t.incarnation);
    }
    // Only an armour-piercing shell kills outright on a direct hit.
    if (shot.weapon === 'ap' && Array.isArray(body.kills))
      for (const id of body.kills.slice(0, 512)) {
        const t = target(id);
        if (t) this.kill(room, t, t.incarnation);
      }
  },
  fire(this: CombatRules, room: Room, player: Pilot, body: Received) {
    const shots: unknown[] = Array.isArray(body.shots) ? body.shots : [body.shot],
      v = vehicleOf(room, player),
      seat = player.seat,
      weapon = body.weapon || seat;
    requireGame(
      shots.length > 0 &&
        shots.length <= 32 &&
        new Set(shots).size === shots.length &&
        shots.every((shot): shot is string => isText(shot, 120) && !shot.startsWith('used:')),
      'Rapport de tirs invalide.',
      400,
    );
    requireGame(
      player.life === 'alive' &&
        v &&
        ['flight', 'crew'].includes(player.mode) &&
        (!body.vehicle || body.vehicle === v.id) &&
        (!body.seat || body.seat === seat) &&
        typeof weapon === 'string' &&
        !isKeyOf(HEAVY, weapon) &&
        canUseWeapon(v.type, seat ?? '', weapon) &&
        ammoCapacity(v.type, weapon),
      'Poste armé requis.',
    );
    let allowed = false;
    for (const shot of shots) {
      const key = player.id + ':' + shot;
      if (v.shots.has(key)) {
        allowed = true;
        continue;
      }
      if (v.supplies.ammo[weapon] >= 1) {
        requireGame(
          v.shots.size < 128000,
          'Limite de rapports de tirs atteinte ; changez d’appareil.',
          429,
        );
        v.supplies.ammo[weapon]--;
        v.supplies.revision++;
        v.shots.add(key);
        allowed = true;
      }
    }
    return {
      allowed,
      shots,
      vehicle: v.id,
      seat,
      ammo: { ...v.supplies.ammo },
      revision: v.supplies.revision,
    };
  },
  friendly(this: CombatRules, room: Room, player: Pilot, body: Received) {
    requireGame(typeof body.shot === 'string' && body.shot.length <= 120, 'Impact invalide.');
    const rapid = body.shot.startsWith(player.id + ':rapid:');
    if (rapid ? !this.rapidImpactAllowed(room, player, body.shot) : player.mode === 'foot') return;
    const vehicle = vehicleOf(room, player),
      key = typeof body.weapon === 'string' && body.weapon ? body.weapon : (player.seat ?? '');
    const tankDamage =
      vehicle?.type === 'tank' && canUseWeapon('tank', player.seat ?? '', key)
        ? TANK_MG[key as keyof typeof TANK_MG]?.damage
        : undefined;
    const amount =
      (rapid
        ? RAPID_DCA_DAMAGE
        : player.mode === 'turret'
          ? Math.max(0, Math.round(amountOf(body.amount) || 80))
          : (tankDamage ?? PROJECTILES.mg.damage)) * room.balance.damage;
    if (body.vehicle) {
      const v =
        typeof body.vehicle === 'string' ? vehicleById(room.world, body.vehicle) : undefined;
      requireGame(realmOf(player) === 'office' && v, 'Appareil hors de cet espace.');
      this.once(room, JSON.stringify(['hull', v.id, player.id, body.shot]), () => {
        v.state.hp = Math.max(0, v.state.hp - amount);
      });
      if (v.state.hp <= 0) {
        v.ready = 0;
        for (const mate of crewOf(room.world, v.id)) this.kill(room, mate, mate.incarnation);
      }
      return;
    }
    const target =
      typeof body.target === 'string' ? playerById(room.world, body.target) : undefined;
    requireGame(
      target &&
        target !== player &&
        realmOf(target) === realmOf(player) &&
        (body.incarnation === undefined || body.incarnation === target.incarnation),
      'Cible absente de cet espace.',
    );
    this.once(
      room,
      JSON.stringify(['health', target.id, target.incarnation, player.id, body.shot]),
      () => {
        room.damageEvents.push({
          id: ++room.damageSeq,
          target: target.id,
          shooter: player.id,
          amount,
          at: this.now(),
        });
        target.health = Math.max(0, target.health - amount);
        if (!target.health) this.kill(room, target, target.incarnation);
      },
    );
  },
};
