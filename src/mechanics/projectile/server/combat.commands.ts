// Methods of Game for this domain; `this` is the Game (attached to its prototype), known by what
// these methods read of it (`CombatRules`).
import {
  isInteger,
  isKeyOf,
  isText,
  isVector,
  type Received,
  amountOf,
  isFiniteNumber,
} from '../../../engine/net/received.ts';
import { crewOf, occupantOf, playerById } from '../../player/server/room-players.entities.ts';
import { has, type Entity } from '../../../engine/ecs/ecs.ts';
import { queueHasRoom, type Room } from '../../../common/server/room.ts';
import type { Pilot } from '../../player/pilot.components.ts';
import {
  HEAVY,
  HEAVY_BY_NAME,
  availableShell,
  canUseWeapon,
  gunOf,
} from '../../magazine/armament.rules.ts';
import { PROJECTILES } from '../projectiles.rules.ts';
import { RAPID_DCA_DAMAGE, isFixedDca } from '../../../catalog/fixed-flak.ts';
import { ammoCapacity } from '../../magazine/logistics.rules.ts';
import { clampProximity } from '../../turret/mobile-flak.rules.ts';
import { createOrdnance } from '../../heavy-gun/ordnance.components.ts';
import {
  inFlight,
  land,
  launch,
  launchOf,
  MAX_ORDNANCE,
  rebound,
} from '../../heavy-gun/server/ordnance.entities.ts';
import { requireGame } from '../../../engine/net/require-game.ts';
import { realmOf } from '../../player/pilot.components.ts';
import { vehicleById, vehicleOf } from '../../vehicle/server/room-vehicles.entities.ts';
import { checkedPilotMotion } from '../../player/pilot-motion.rules.ts';
import { checkedVehicleMotion } from '../../vehicle/vehicle-motion.rules.ts';
import type { MotionReport } from '../../player/server/player.commands.ts';
import type { Launch } from '../../heavy-gun/ordnance.components.ts';
import type { WavePlan } from '../../waves/waves.rules.ts';
import { RapidFire, stationOf, stationAt } from '../../station/server/stations.entities.ts';
import { isFortification } from '../../../catalog/fortifications.ts';
import { Magazine } from '../../../common/server/components.ts';
import { addSoul } from '../../purgatory-queue/server/souls.entities.ts';
import {
  ENEMY_TYPES,
  swarmFrame,
  spawnOffspring,
  MAX_OFFSPRING_ROSTER,
  assignFlockSizes,
} from '../../waves/waves.rules.ts';
import { groundPoses } from '../../ground-walk/server/ground-walk.entities.ts';

/** What these methods read of the Game. */
interface CombatRules {
  now(): number;
  plan(room: Room): WavePlan;
  sync(room: Room, player: Pilot, report: MotionReport): boolean;
  kill(room: Room, player: Pilot, incarnation: unknown): void;
  once(room: Room, key: string, action: () => void, ledger?: Set<string>): void;
  hit(room: Room, player: Pilot, body: Received): void;
  friendly(room: Room, player: Pilot, body: Received): void;
  rapidDcaFire(room: Room, player: Pilot, gun: Entity, shots: unknown): unknown;
  endOrdnance(room: Room, shot: Launch, now: number): void;
  defeatEnemy(room: Room, index: number, position?: number[] | null): void;
  reward(room: Room, amount: number): void;
  rapidImpactAllowed(room: Room, player: Pilot, shot: string): boolean;
}

export const combatMethods = {
  heavyFire(this: CombatRules, room: Room, player: Pilot, body: Received) {
    const vehicle = vehicleOf(room, player),
      weapon = body.weapon;
    requireGame(isText(body.shot, 120), 'Identifiant de tir invalide.', 400);
    if (room.ordnanceShots.has(player.id + ':' + body.shot)) return;
    requireGame(
      player.life === 'alive' &&
        vehicle &&
        isKeyOf(HEAVY, weapon) &&
        canUseWeapon(vehicle.magazines, player.seat ?? '', weapon),
      'Arme indisponible.',
    );
    requireGame(
      (body.vehicle === undefined || body.vehicle === vehicle.id) &&
        (body.occupation === undefined || body.occupation === player.occupation),
      'Poste modifié.',
    );
    // The shooter's motion as it fired: the round leaves from where the others see it.
    const pilotMotion = checkedPilotMotion(body.pilotMotion);
    if (pilotMotion)
      this.sync(room, player, {
        mode: player.mode,
        occupation: player.occupation,
        pilotMotion,
        vehicleMotion: checkedVehicleMotion(body.vehicleMotion),
      });
    if (weapon === 'missile') {
      requireGame(
        !inFlight(room.world).some(
          (flight) => flight.vehicle === vehicle.id && flight.weapon === 'missile',
        ),
        'Un missile est déjà en vol.',
      );
      vehicle.arm({ missileOccupation: player.occupation });
    }
    const selected =
      weapon === 'he' || weapon === 'ap' ? availableShell(vehicle.supplies.ammo, weapon) : weapon;
    requireGame(selected && vehicle.supplies.ammo[selected] >= 1, 'Réserve vide.');
    const lane = selected === 'bomb' ? 'bomb' : 'cannon';
    requireGame(
      inFlight(room.world).length < MAX_ORDNANCE && room.ordnanceShots.size < 128000,
      'Trop de projectiles actifs.',
      429,
    );
    const direction = body.direction || [0, 0, -1];
    requireGame(isVector(direction) && Math.hypot(...direction) > 0.5, 'Visée invalide.', 400);
    if (selected === 'rocket') vehicle.arm({ rocketSide: -(vehicle.armament.rocketSide || -1) });
    if (HEAVY_BY_NAME[selected]?.proximity)
      vehicle.arm({ proximity: clampProximity(body.proximity) });
    vehicle.supplies.ammo[selected]--;
    vehicle.supplies.revision++;
    vehicle.arm({ lastHeavy: { ...vehicle.armament.lastHeavy, [lane]: this.now() } });
    room.ordnanceShots.add(player.id + ':' + body.shot);
    const record = createOrdnance({
      shot: body.shot,
      weapon: selected,
      vehicle: {
        ...vehicle.armament,
        id: vehicle.id,
        type: vehicle.type,
        magazines: vehicle.magazines,
        heavyGun: vehicle.heavyGun,
        state: vehicle.state,
        supplies: vehicle.supplies,
        copilot: occupantOf(room.world, vehicle.id, 'copilot')?.id,
      },
      shooter: player.id,
      direction,
      now: this.now(),
      wave: room.wave,
    });
    record.bonus *= room.balance.damage;
    launch(room.world, record);
    // A parked tank (nobody drives it) recoils on the server's physics.
    if (HEAVY[selected].kicksHull) room.ecsHost?.kick(vehicle.id, direction);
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
      const vehicle = typeof id === 'string' ? vehicleById(room.world, id) : undefined;
      if (!vehicle || vehicle.state.hp <= 0) continue;
      vehicle.state.hp = Math.max(0, vehicle.state.hp - amount(damage));
      if (vehicle.state.hp === 0) {
        vehicle.ready = 0;
        for (const mate of crewOf(room.world, vehicle.id)) this.kill(room, mate, mate.incarnation);
      }
    }
    const target = (id: unknown) => {
      const pilot = typeof id === 'string' ? playerById(room.world, id) : undefined;
      return pilot?.life === 'alive' && !pilot.vehicle_id ? pilot : null;
    };
    for (const [id, damage] of entries(body.players)) {
      const pilot = target(id);
      if (!pilot) continue;
      pilot.health = Math.max(0, pilot.health - amount(damage));
      if (!pilot.health) this.kill(room, pilot, pilot.incarnation);
    }
    // Only an armour-piercing shell kills outright on a direct hit.
    if (shot.weapon === 'ap' && Array.isArray(body.kills))
      for (const id of body.kills.slice(0, 512)) {
        const pilot = target(id);
        if (pilot) this.kill(room, pilot, pilot.incarnation);
      }
  },
  fire(this: CombatRules, room: Room, player: Pilot, body: Received) {
    const shots: unknown[] = Array.isArray(body.shots) ? body.shots : [body.shot],
      vehicle = vehicleOf(room, player),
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
        vehicle &&
        ['flight', 'crew'].includes(player.mode) &&
        (!body.vehicle || body.vehicle === vehicle.id) &&
        (!body.seat || body.seat === seat) &&
        typeof weapon === 'string' &&
        !isKeyOf(HEAVY, weapon) &&
        canUseWeapon(vehicle.magazines, seat ?? '', weapon) &&
        ammoCapacity(vehicle.magazines, weapon),
      'Poste armé requis.',
    );
    let allowed = false;
    for (const shot of shots) {
      const key = player.id + ':' + shot;
      if (vehicle.shots.has(key)) {
        allowed = true;
        continue;
      }
      if (vehicle.supplies.ammo[weapon] >= 1) {
        requireGame(
          vehicle.shots.size < 128000,
          'Limite de rapports de tirs atteinte ; changez d’appareil.',
          429,
        );
        vehicle.supplies.ammo[weapon]--;
        vehicle.supplies.revision++;
        vehicle.shots.add(key);
        allowed = true;
      }
    }
    return {
      allowed,
      shots,
      vehicle: vehicle.id,
      seat,
      ammo: { ...vehicle.supplies.ammo },
      revision: vehicle.supplies.revision,
    };
  },
  friendly(this: CombatRules, room: Room, player: Pilot, body: Received) {
    requireGame(typeof body.shot === 'string' && body.shot.length <= 120, 'Impact invalide.');
    const rapid = body.shot.startsWith(player.id + ':rapid:');
    if (rapid ? !this.rapidImpactAllowed(room, player, body.shot) : player.mode === 'foot') return;
    const vehicle = vehicleOf(room, player),
      key = typeof body.weapon === 'string' && body.weapon ? body.weapon : (player.seat ?? '');
    const gun =
      vehicle && canUseWeapon(vehicle.magazines, player.seat ?? '', key)
        ? gunOf(vehicle.magazines, key)
        : undefined;
    const amount =
      (rapid
        ? RAPID_DCA_DAMAGE
        : player.mode === 'turret'
          ? Math.max(0, Math.round(amountOf(body.amount) || 80))
          : PROJECTILES[gun?.projectile ?? 'mg'].damage) * room.balance.damage;
    if (body.vehicle) {
      const struckVehicle =
        typeof body.vehicle === 'string' ? vehicleById(room.world, body.vehicle) : undefined;
      requireGame(realmOf(player) === 'office' && struckVehicle, 'Appareil hors de cet espace.');
      this.once(room, JSON.stringify(['hull', struckVehicle.id, player.id, body.shot]), () => {
        struckVehicle.state.hp = Math.max(0, struckVehicle.state.hp - amount);
      });
      if (struckVehicle.state.hp <= 0) {
        struckVehicle.ready = 0;
        for (const mate of crewOf(room.world, struckVehicle.id))
          this.kill(room, mate, mate.incarnation);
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
  fixedDcaFire(this: CombatRules, room: Room, player: Pilot, body: Received) {
    const gun = stationOf(room.world, body.station);
    requireGame(
      player.life === 'alive' &&
        player.mode === 'turret' &&
        Number.isInteger(body.station) &&
        player.post.turret === body.station &&
        gun !== undefined &&
        (isFixedDca(gun?.kind) || (isFortification(gun?.kind) && (gun.hp ?? 0) > 0)) &&
        player.incarnation === body.incarnation,
      'Occupez ce poste pour tirer.',
    );
    // The heavy gun fires server shells only (fixed-shell-fire), never client rounds.
    requireGame(!['antitank', 'dcaHeavy'].includes(gun.kind), 'Le canon lourd tire des obus.');
    // A gun that fires in bursts (RapidFire) reports them in batches.
    const gunEntity = stationAt(room.world, body.station)!;
    if (has(room.world, gunEntity, RapidFire))
      return this.rapidDcaFire(room, player, gunEntity, body.shots);
    requireGame(
      typeof body.shot === 'string' && body.shot.length > 0 && body.shot.length <= 120,
      'Identifiant de tir invalide.',
      400,
    );
    const key = player.id + ':' + player.incarnation + ':' + body.shot;
    if (room.fixedDcaShots.has(key)) return;
    const ammo = gun.ammo ?? 0;
    requireGame(ammo >= 1, 'Cette arme est à court de munitions.');
    requireGame(room.fixedDcaShots.size < 128000, 'Trop de tirs enregistrés.', 429);
    Magazine.ammo.set(gunEntity, ammo - 1);
    room.fixedDcaShots.add(key);
  },
  endOrdnance(this: CombatRules, room: Room, shot: Launch, now: number) {
    if (shot.weapon !== 'missile') return;
    const vehicle = shot.vehicle === null ? undefined : vehicleById(room.world, shot.vehicle);
    if (vehicle) vehicle.arm({ nextMissileAt: now + 2000 / room.balance.fireRate });
  },
  // A shell that ricocheted: its flight restarts from the shooter's new position and velocity,
  // for the players who fly it from the record. Same trust as the impact.
  heavyBounce(this: CombatRules, room: Room, player: Pilot, body: Received) {
    requireGame(typeof body.shot === 'string' && body.shot.length <= 120, 'Rebond invalide.', 400);
    const shot = launchOf(room.world, player.id, body.shot);
    if (!shot) return;
    requireGame(
      isVector(body.p) &&
        isVector(body.v) &&
        isFiniteNumber(body.age) &&
        isFiniteNumber(body.updated) &&
        isInteger(body.bounces),
      'Rebond invalide.',
      400,
    );
    // Only the latest bounce counts if reports arrive out of order.
    if (body.bounces <= (shot.bounces ?? 0)) return;
    rebound(room.world, shot, {
      p: [...body.p],
      v: [...body.v],
      age: body.age,
      updated: body.updated,
      bounces: body.bounces,
    });
  },
  defeatEnemy(
    this: CombatRules,
    room: Room,
    index: number,
    position: number[] | null | undefined = null,
  ) {
    if (room.kills.has(index)) return false;
    const plan = this.plan(room),
      enemy = plan.roster[index];
    if (!enemy) return false;
    room.kills.add(index);
    // A room whose queue is full (src/common/server/room.ts): the soul is served at once.
    if (queueHasRoom(room.world))
      addSoul(room, 'enemy', room.wave + ':' + index, enemy.name, enemy.type);
    else this.reward(room, ENEMY_TYPES[enemy.type as keyof typeof ENEMY_TYPES].power);
    if (enemy.onDeath?.spawn) {
      const at = (this.now() - room.started) / 1000;
      const location = position || swarmFrame(plan.roster, at, groundPoses(room.world))[index]?.p;
      if (location) {
        const children = spawnOffspring(
          enemy,
          location,
          at,
          room.balance,
          plan.roster.length,
          room.wave,
          Math.max(0, MAX_OFFSPRING_ROSTER - plan.roster.length),
        );
        if (children.length) {
          plan.roster.push(...children);
          assignFlockSizes(plan.roster);
          room.rosterRevision++;
        }
      }
    }
    return true;
  },
  rapidDcaImpacts(this: CombatRules, room: Room, player: Pilot, impacts: unknown) {
    requireGame(Array.isArray(impacts) && impacts.length <= 16, 'Impacts invalides.', 400);
    for (const impact of impacts) {
      if (typeof impact?.shot !== 'string' || !this.rapidImpactAllowed(room, player, impact.shot))
        continue;
      if (Number.isInteger(impact.enemy)) this.hit(room, player, impact);
      else if (
        impact.vehicle
          ? vehicleById(room.world, impact.vehicle) !== undefined
          : !!playerById(room.world, impact.target)
      ) {
        try {
          this.friendly(room, player, impact);
        } catch (error) {
          // The target can disappear or move between realms before arrival.
          if ((error as { status?: number }).status !== 409) throw error;
        }
      }
    }
    return {};
  },
  rapidImpactAllowed(this: CombatRules, room: Room, player: Pilot, shot: string) {
    return room.rapidDcaShots.has(player.id + ':' + player.incarnation + ':' + shot);
  },
  hit(this: CombatRules, room: Room, player: Pilot, body: Received) {
    if (player.life !== 'alive' || room.phase !== 'combat' || body.wave !== room.wave) return;
    if (!isInteger(body.enemy)) return;
    const index = body.enemy,
      enemy = this.plan(room).roster[index];
    if (!enemy) return;
    if (room.kills.has(index)) return;
    const shot = body.shot,
      rapid = typeof shot === 'string' && shot.startsWith(player.id + ':rapid:');
    // Nobody carries a weapon on foot (docs/gameplay.md).
    if (rapid ? !this.rapidImpactAllowed(room, player, shot) : player.mode === 'foot') return;
    const damage = rapid
      ? RAPID_DCA_DAMAGE
      : Math.max(1, amountOf(body.amount) || PROJECTILES.mg.damage);
    const amount = damage * room.balance.damage;
    this.once(
      room,
      JSON.stringify([
        'enemy',
        room.wave,
        index,
        player.id,
        String(body.shot || 'legacy').slice(0, 120),
      ]),
      () => {
        room.enemyDamage[index] = (room.enemyDamage[index] || 0) + amount;
        if (room.enemyDamage[index] >= enemy.hp) this.defeatEnemy(room, index);
      },
      room.enemyHits,
    );
  },
};
