// Methods of Game for this domain; `this` is the Game (attached to its prototype).
import { HEAVY } from '../armament.ts';
import { PROJECTILES } from '../projectiles.ts';
import { RAPID_DCA_DAMAGE } from '../../defenses/fixed-dca.ts';
import { TANK_MG } from '../armament.ts';
import { ammoCapacity } from '../../economy/logistics.ts';
import { availableShell } from '../armament.ts';
import { canUseWeapon } from '../armament.ts';
import { clampProximity } from '../../vehicles/mobile-flak.ts';
import { createOrdnance } from '../ordnance.ts';
import { MAX_ORDNANCE, declaredDamage, requireGame, world } from '../../app/server/game.js';

export const combatMethods = {
  heavyFire(this: any, r: any, p: any, b: any) {
    const v = r.vehicles.get(p.vehicle_id),
      weapon = b.weapon;
    requireGame(
      typeof b.shot === 'string' && b.shot.length > 0 && b.shot.length <= 120,
      'Identifiant de tir invalide.',
      400,
    );
    if (r.ordnanceShots.has(p.id + ':' + b.shot)) return;
    requireGame(
      p.life === 'alive' &&
        v &&
        HEAVY[weapon as keyof typeof HEAVY] &&
        canUseWeapon(v.type, p.seat, weapon),
      'Arme indisponible.',
    );
    requireGame(
      (b.vehicle === undefined || b.vehicle === v.id) &&
        (b.occupation === undefined || b.occupation === p.occupation),
      'Poste modifié.',
    );
    if (b.state) this.sync(r, p, { state: b.state, mode: p.mode, occupation: p.occupation });
    if (weapon === 'missile') {
      requireGame(
        !r.ordnance.some((s: any) => !s.done && s.vehicle === v.id && s.weapon === 'missile'),
        'Un missile est déjà en vol.',
      );
      v.missileOccupation = p.occupation;
    }
    const selected =
      weapon === 'he' || weapon === 'ap' ? availableShell(v.supplies.ammo, weapon) : weapon;
    requireGame(selected && v.supplies.ammo[selected] >= 1, 'Réserve vide.');
    const lane = selected === 'bomb' ? 'bomb' : 'cannon';
    v.lastHeavy ??= {};
    requireGame(
      r.ordnance.length < MAX_ORDNANCE && r.ordnanceShots.size < 128000,
      'Trop de projectiles actifs.',
      429,
    );
    const direction = b.direction || [0, 0, -1];
    requireGame(
      Array.isArray(direction) &&
        direction.length === 3 &&
        direction.every(Number.isFinite) &&
        Math.hypot(...direction) > 0.5,
      'Visée invalide.',
      400,
    );
    if (selected === 'rocket') v.rocketSide = -(v.rocketSide || -1);
    if (selected === 'proximity') v.proximity = clampProximity(b.proximity);
    v.supplies.ammo[selected]--;
    v.supplies.revision++;
    v.lastHeavy[lane] = this.now();
    r.ordnanceShots.add(p.id + ':' + b.shot);
    r.ordnance.push(
      createOrdnance({
        shot: b.shot,
        weapon: selected,
        vehicle: v,
        shooter: p.id,
        direction,
        now: this.now(),
        wave: r.wave,
      }),
    );
    r.ordnance.at(-1).bonus *= r.balance.damage;
    // A parked tank (nobody drives it) recoils on the server's physics.
    if (v.type === 'tank' && selected !== 'bomb') r.ecsHost?.kick(v.id, direction);
  },
  // Impact computed by the shooter and trusted: applied once. Damage to friends is the
  // shooter's decision too.
  heavyImpact(this: any, r: any, p: any, b: any) {
    requireGame(typeof b.shot === 'string' && b.shot.length <= 120, 'Impact invalide.', 400);
    const shot = r.ordnance.find((s: any) => s.shot === b.shot && s.shooter === p.id);
    if (!shot) return; // already applied, expired or unknown: idempotent
    // Ended without blast (inert contact, lifetime, lost helicopter).
    if (b.fizzle === true) {
      r.ordnance = r.ordnance.filter((s: any) => s !== shot);
      this.endOrdnance(r, shot, this.now());
      return;
    }
    const list = (value: any) => (Array.isArray(value) ? value.slice(0, 512) : []);
    const point = b.p;
    requireGame(
      Array.isArray(point) && point.length === 3 && point.every(Number.isFinite),
      'Impact invalide.',
      400,
    );
    const now = this.now(),
      profile = HEAVY[shot.weapon as keyof typeof HEAVY],
      // A piercing shell reports each enemy it crosses while it flies on.
      partial = shot.weapon === 'ap' && b.partial === true,
      // The shooter's report is trusted as is (cooperative game, no cheat control).
      amount = (n: any) => (Number.isFinite(n) ? Math.max(0, n) : 0);
    if (!partial) {
      r.ordnance = r.ordnance.filter((s: any) => s !== shot);
      this.endOrdnance(r, shot, now);
    }
    r.effects.push({
      id: ++r.effectSeq,
      kind: shot.weapon === 'ap' ? 'piercing' : 'blast',
      p: point,
      shot: shot.shot,
      shooter: p.id,
      radius: profile.radius * (shot.radiusFactor || 1),
      at: now,
    });
    if (r.phase === 'combat' && shot.wave === r.wave) {
      const roster = this.plan(r).roster;
      for (const [index, damage, position] of list(b.enemies)) {
        const e = roster[index];
        if (!Number.isInteger(index) || !e || r.kills.has(index)) continue;
        this.creditEnemy(r, this.heavySource(r, p, shot), index, e, amount(damage));
        r.enemyDamage[index] = (r.enemyDamage[index] || 0) + amount(damage);
        if (r.enemyDamage[index] >= e.hp)
          this.defeatEnemy(
            r,
            index,
            Array.isArray(position) && position.length === 3 && position.every(Number.isFinite)
              ? position
              : undefined,
          );
      }
    }
    for (const [id, damage] of list(b.vehicles)) {
      const v = r.vehicles.get(id);
      if (!v || v.state.hp <= 0) continue;
      v.state.hp = Math.max(0, v.state.hp - amount(damage));
      if (v.state.hp === 0) {
        v.ready = 0;
        for (const crew of [...v.seats.values()]) {
          const mate = r.pilots.get(crew);
          if (mate) this.kill(r, mate, mate.incarnation);
        }
      }
    }
    const target = (id: any) => {
      const t = r.pilots.get(id);
      return t?.life === 'alive' && !t.vehicle_id ? t : null;
    };
    for (const [id, damage] of list(b.players)) {
      const t = target(id);
      if (!t) continue;
      t.health = Math.max(0, t.health - amount(damage));
      if (!t.health) this.kill(r, t, t.incarnation);
    }
    // Only an armour-piercing shell kills outright on a direct hit.
    if (shot.weapon === 'ap')
      for (const id of list(b.kills)) {
        const t = target(id);
        if (t) this.kill(r, t, t.incarnation);
      }
  },
  fire(this: any, r: any, p: any, b: any) {
    const shots = Array.isArray(b.shots) ? b.shots : [b.shot],
      v = r.vehicles.get(p.vehicle_id),
      seat = p.seat,
      weapon = b.weapon || seat;
    requireGame(
      shots.length > 0 &&
        shots.length <= 32 &&
        new Set(shots).size === shots.length &&
        shots.every(
          (s: any) =>
            typeof s === 'string' && s.length > 0 && s.length <= 120 && !s.startsWith('used:'),
        ),
      'Rapport de tirs invalide.',
      400,
    );
    requireGame(
      p.life === 'alive' &&
        v &&
        ['flight', 'crew'].includes(p.mode) &&
        (!b.vehicle || b.vehicle === v.id) &&
        (!b.seat || b.seat === seat) &&
        !HEAVY[weapon as keyof typeof HEAVY] &&
        canUseWeapon(v.type, seat, weapon) &&
        ammoCapacity(v.type, weapon),
      'Poste armé requis.',
    );
    let allowed = false;
    for (const shot of shots) {
      const key = p.id + ':' + shot;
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
      ammo: v.supplies.ammo,
      revision: v.supplies.revision,
    };
  },
  friendly(this: any, r: any, p: any, b: any) {
    requireGame(typeof b.shot === 'string' && b.shot.length <= 120, 'Impact invalide.');
    const rapid = b.shot.startsWith(p.id + ':rapid:');
    if (rapid ? !this.rapidImpactAllowed(r, p, b.shot) : p.mode === 'foot') return;
    const vehicle = r.vehicles.get(p.vehicle_id),
      key = b.weapon || p.seat;
    const tankDamage =
      vehicle?.type === 'tank' && canUseWeapon('tank', p.seat, key)
        ? TANK_MG[key as keyof typeof TANK_MG]?.damage
        : undefined;
    const amount =
      (rapid
        ? RAPID_DCA_DAMAGE
        : p.mode === 'turret'
          ? Math.max(0, Math.round(declaredDamage(b.amount) || 80))
          : (tankDamage ?? PROJECTILES.mg.damage)) * r.balance.damage;
    if (b.vehicle) {
      const v = r.vehicles.get(b.vehicle);
      requireGame(world(p) === 'office' && v, 'Appareil hors de cet espace.');
      this.once(r, JSON.stringify(['hull', v.id, p.id, b.shot]), () => {
        v.state.hp = Math.max(0, v.state.hp - amount);
      });
      if (v.state.hp <= 0) {
        v.ready = 0;
        for (const id of [...v.seats.values()]) {
          const mate = r.pilots.get(id);
          if (mate) this.kill(r, mate, mate.incarnation);
        }
      }
      return;
    }
    const target = r.pilots.get(b.target);
    requireGame(
      target &&
        target !== p &&
        world(target) === world(p) &&
        (b.incarnation === undefined || b.incarnation === target.incarnation),
      'Cible absente de cet espace.',
    );
    this.once(r, JSON.stringify(['health', target.id, target.incarnation, p.id, b.shot]), () => {
      r.damageEvents.push({
        id: ++r.damageSeq,
        target: target.id,
        shooter: p.id,
        amount,
        at: this.now(),
      });
      target.health = Math.max(0, target.health - amount);
      if (!target.health) this.kill(r, target, target.incarnation);
    });
  },
};
