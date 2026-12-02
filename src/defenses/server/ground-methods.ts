// Methods of Game for this domain; `this` is the Game (attached to its prototype).
import { FIXED_DCA } from '../fixed-dca.ts';
import { HEAVY } from '../../combat/armament.ts';
import { VEHICLES } from '../../vehicles/fleet.ts';
import { advanceGroundCrowd } from '../../creatures/ground-crowd.ts';
import { baseWorld } from '../../office/base.ts';
import { clampProximity } from '../../vehicles/mobile-flak.ts';
import { damageBarricade } from '../ground-defense-state.ts';
import { feedingPoint } from '../ground-defense-state.ts';
import { fireGroundSentries } from '../ground-sentry.ts';
import { floorStructures } from '../ground-defense-state.ts';
import { groundCommand } from '../ground-defense-state.ts';
import { groundFlow } from '../ground-defense-state.ts';
import { heavyDcaMuzzle } from '../fixed-dca.ts';
import { howitzerMuzzle } from '../howitzer-geometry.ts';
import { inSky } from '../../office/sky-passage.ts';
import { isFortification } from '../ground-fortifications.ts';
import { isTurret, turretSource, turretSpec } from '../ground-sentry.ts';
import { money } from '../../common/balance.ts';
import { swarmFrame } from '../../waves/waves.ts';
import { MAX_ORDNANCE, requireGame } from '../../app/server/game.js';

export const groundMethods = {
  advanceGround(this: any, room: any, now: any) {
    // Ground insects always walk the shared flow field, with or without defenses,
    // with local crowd avoidance around the preparation forecast.
    if (room.phase !== 'combat') return;
    const elapsed = (now - room.started) / 1000;
    if (room.groundWave !== room.wave) {
      room.groundAgents = {};
      room.groundWave = room.wave;
      room.groundAt = room.groundEnabled ? 0 : elapsed;
      room.groundNavigation = null;
      room.groundNavRevision = -1;
    }
    room.groundEnabled = true;
    if (room.groundNavRevision !== room.groundDefense.navigationRevision) {
      room.groundNavigation = groundFlow(room.groundDefense);
      room.groundBaitFlows = new Map();
      room.groundNavRevision = room.groundDefense.navigationRevision;
    }
    const previous = Math.min(elapsed, room.groundAt);
    room.groundAt = elapsed;
    const baitFlow = (bait: any) => {
      if (!room.groundBaitFlows.has(bait.id)) {
        let path = null;
        try {
          path = groundFlow(room.groundDefense, feedingPoint(bait));
        } catch {
          // An obstructed sachet cannot be reached: creatures resume their bin goal.
        }
        room.groundBaitFlows.set(bait.id, path);
      }
      return room.groundBaitFlows.get(bait.id);
    };
    const world = {
      structures: floorStructures(room.groundDefense.structures),
      goalFlow: room.groundNavigation,
      baitFlow,
      damageWall: (id: any, amount: any) => damageBarricade(room.groundDefense, id, amount),
    };
    const roster = this.plan(room).roster;
    advanceGroundCrowd(room.groundAgents, roster, room.kills, previous, elapsed, world);
  },
  advanceSentries(this: any, room: any, now: any) {
    if (
      room.phase !== 'combat' ||
      !room.groundDefense.structures.some(
        (structure: any) => isTurret(structure.kind) && structure.hp > 0 && structure.ammo >= 1,
      )
    )
      return;
    // Ticks at half the fastest live cadence, so that an exact cadence never falls behind.
    const fastest = Math.min(
      ...room.groundDefense.structures
        .filter((structure: any) => isTurret(structure.kind))
        .map((structure: any) => {
          const spec = turretSpec(structure.kind);
          return spec.exactCadence ? spec.intervalMs / 2 : spec.intervalMs;
        }),
    );
    if (now - room.sentryClock < fastest) return;
    room.sentryClock = now;
    const plan = this.plan(room);
    const frames = swarmFrame(plan.roster, (now - room.started) / 1000, room.groundAgents);
    const targets = frames.map((frame: any, index: any) =>
      frame && !room.kills.has(index) && (room.enemyDamage[index] || 0) < plan.roster[index].hp
        ? { id: index, p: frame.p, dead: false }
        : null,
    );
    // A Gatling may owe several rounds per server tick (dueShots in ground-sentry.ts):
    // one effect per turret and tick carries the count, the client spreads them over time.
    const bursts = new Map();
    const fired = fireGroundSentries(
      room.groundDefense.structures,
      targets,
      now,
      (target: any, sentry: any, damage: any) => {
        const id = target.id;
        this.creditEnemy(
          room,
          turretSource(sentry.kind),
          id,
          plan.roster[id],
          damage * room.balance.damage,
        );
        room.enemyDamage[id] = (room.enemyDamage[id] || 0) + damage * room.balance.damage;
        if (room.enemyDamage[id] >= plan.roster[id].hp) {
          this.defeatEnemy(room, id, target.p);
          target.dead = true;
        }
        const burst = bursts.get(sentry.id);
        if (burst) {
          burst.shots++;
          burst.target = target.p;
          return;
        }
        const effect: Record<string, any> = {
          id: ++room.effectSeq,
          kind: 'sentry-shot',
          sentry: sentry.id,
          p: [sentry.position[0], (sentry.y || 0) + 0.03, sentry.position[1]],
          target: target.p,
          at: now,
        };
        if (turretSpec(sentry.kind).exactCadence) {
          effect.turret = sentry.kind;
          effect.shots = 1;
          bursts.set(sentry.id, effect);
        }
        room.effects.push(effect);
      },
    );
    if (fired) room.groundDefense.revision++;
  },
  groundDefenseCommand(this: any, r: any, p: any, request: any) {
    // The pilot may place a defense while driving, but the server uses only
    // its accepted vehicle position (never coordinates supplied by the client).
    const vehicle = r.vehicles.get(p.vehicle_id);
    const castor =
      p.life === 'alive' &&
      p.mode === 'flight' &&
      p.seat === 'pilot' &&
      vehicle?.type === 'castor' &&
      vehicle.seats.get('pilot') === p.id &&
      vehicle.state.hp > 0;
    // Castor volant: its pilot and its three passengers drop constructions.
    const airborne =
      p.life === 'alive' &&
      vehicle?.type === 'flyingcastor' &&
      vehicle.seats.get(p.seat) === p.id &&
      vehicle.state.hp > 0;
    requireGame(
      (p.life === 'alive' && p.mode === 'foot') || castor || airborne,
      'Construction réservée aux joueurs à pied et aux équipages des Castor.',
    );
    requireGame(request?.epoch === r.base.epoch, 'La partie a changé ; recommencez la pose.');
    // Nothing is built on Saint Pierre's cloud, nor dropped from his sky (docs/purgatory-sky.md).
    requireGame(
      !inSky(airborne ? (vehicle.state.p?.[1] ?? 0) : (this.playerPosition(r, p)?.[1] ?? 0)),
      'On ne construit rien dans le ciel de Saint Pierre.',
    );
    const token = request.request;
    if (token !== undefined)
      requireGame(
        typeof token === 'string' && /^[a-zA-Z0-9:_-]{8,120}$/.test(token),
        'Identifiant de construction invalide.',
      );
    const key = token && p.id + ':' + token;
    if (key && r.groundDefenseOrders.has(key)) return;
    let w;
    if (airborne) {
      requireGame(
        vehicle.state.p?.length === 3 &&
          vehicle.state.p.every(Number.isFinite) &&
          vehicle.state.q?.length === 4 &&
          vehicle.state.q.every(Number.isFinite),
        'Position du Castor volant inconnue.',
      );
      w = { x: vehicle.state.p[0], z: vehicle.state.p[2] };
      if (request.action === 'build') {
        this.airdrop(r, vehicle, request.kind);
        this.rememberGroundOrder(r, key);
        return;
      }
    } else if (castor) {
      requireGame(
        vehicle.state.landed && Math.abs(vehicle.state.p[1] - VEHICLES.castor.gear) < 0.025,
        'Le Castor doit rouler sur le sol du bureau.',
      );
      w = { x: vehicle.state.p[0], z: vehicle.state.p[2] };
      if (request.action === 'build' && Array.isArray(request.b) && request.b.length === 2)
        requireGame(
          request.b.every(Number.isFinite) &&
            Math.hypot(request.b[0] - w.x, request.b[1] - w.z) <= 0.27,
          'Le Castor doit rester près de la construction.',
        );
    } else {
      const body = this.base(r, p, request.ground);
      requireGame(
        body && body.grounded && !body.parachute && body.y < 0.025,
        'Rejoignez le sol du bureau pour construire.',
      );
      w = baseWorld(body);
    }
    let transaction: any;
    try {
      transaction = groundCommand(
        r.groundDefense,
        { ...request, id: request.target },
        [w.x, w.z],
        r.dollars,
        this.now(),
        { castor: castor || airborne },
      );
    } catch (error: any) {
      requireGame(false, error.message, 400);
    }
    r.dollars = money(r.dollars - transaction.price);
    if (!r.lab.enabled)
      this.stats.purchase(
        r,
        request.action === 'upgrade' ? request.variant : request.kind,
        transaction.price,
      );
    if (request.action === 'build' && isFortification(request.kind))
      this.registerFortification(r, transaction.ids[0]);
    if (request.action === 'remove') {
      const station = r.equipment.find(
        (s: any) => isFortification(s.kind) && s.id === request.target,
      );
      if (station) {
        for (const occupant of r.pilots.values())
          if (
            occupant.life === 'alive' &&
            occupant.mode === 'turret' &&
            occupant.state.turret === station.slot
          )
            this.equipment(r, occupant, 'turret', {});
        r.equipment[station.slot] = {
          kind: 'retired',
          slot: station.slot,
          x: station.x,
          y: station.y,
          z: station.z,
        };
      }
    }
    this.rememberGroundOrder(r, key);
  },
  rapidDcaFire(this: any, room: any, player: any, gun: any, shots: any) {
    requireGame(
      Array.isArray(shots) &&
        shots.length > 0 &&
        shots.length <= 8 &&
        new Set(shots).size === shots.length &&
        shots.every(
          (shot: any) =>
            typeof shot === 'string' &&
            shot.startsWith(player.id + ':rapid:') &&
            shot.length <= 120,
        ),
      'Rapport de tirs invalide.',
      400,
    );
    const now = this.now();
    // Retain launch IDs beyond round flight and reliable retries. This ledger
    // cannot exhaust the permanent budget of the slower emplacements.
    for (const [key, launchedAt] of room.rapidDcaShots) {
      if (now - launchedAt < 60000) break;
      room.rapidDcaShots.delete(key);
    }
    const interval = (FIXED_DCA.dcaRapid.interval * 1000) / (room.balance.fireRate || 1);
    // Accumulate a short burst of credit so packet timing does not set the rate.
    let credit = Math.min(8, (gun.rapidCredit ?? 8) + (now - (gun.lastShotAt ?? now)) / interval);
    const accepted = [];
    for (const shot of shots) {
      const key = player.id + ':' + player.incarnation + ':' + shot;
      if (room.rapidDcaShots.has(key)) accepted.push(shot);
      else if (credit >= 1 && gun.ammo >= 1 && room.rapidDcaShots.size < 128000) {
        credit--;
        gun.ammo--;
        room.rapidDcaShots.set(key, now);
        accepted.push(shot);
      }
    }
    gun.rapidCredit = credit;
    gun.lastShotAt = now;
    return { accepted, ammo: gun.ammo, at: now };
  },
  // Issue #113: the anti-materiel howitzer fires a server-simulated shell, like
  // the tank cannon, from its real muzzle along the barrel direction.
  fixedShellFire(this: any, room: any, player: any, body: any, weapon: any) {
    const gun = room.equipment[body.station];
    requireGame(
      player.life === 'alive' &&
        player.mode === 'turret' &&
        Number.isInteger(body.station) &&
        player.state.turret === body.station &&
        gun?.kind === weapon &&
        (weapon !== 'antitank' || gun.hp > 0) &&
        player.incarnation === body.incarnation,
      'Occupez ce canon lourd pour tirer.',
    );
    requireGame(
      typeof body.shot === 'string' && body.shot.length > 0 && body.shot.length <= 120,
      'Identifiant de tir invalide.',
      400,
    );
    const key = player.id + ':' + player.incarnation + ':' + body.shot;
    if (room.ordnanceShots.has(key)) return;
    const direction = body.direction;
    requireGame(
      Array.isArray(direction) &&
        direction.length === 3 &&
        direction.every(Number.isFinite) &&
        Math.hypot(...direction) > 0.5,
      'Visée invalide.',
      400,
    );
    requireGame(gun.ammo >= 1, 'Ce canon est à court d’obus.');
    const profile = HEAVY[weapon as keyof typeof HEAVY];
    requireGame(
      room.ordnance.length < MAX_ORDNANCE && room.ordnanceShots.size < 128000,
      'Trop de projectiles actifs.',
      429,
    );
    const n = Math.hypot(...direction),
      dir = direction.map((v: any) => v / n);
    gun.ammo -= 1;
    gun.lastShotAt = this.now();
    room.ordnanceShots.add(key);
    room.ordnance.push({
      shot: body.shot,
      weapon,
      vehicle: null,
      station: body.station,
      shooter: player.id,
      p: weapon === 'antitank' ? howitzerMuzzle(gun, dir) : heavyDcaMuzzle(gun, dir),
      ...(weapon === 'dcaHeavy' ? { proximity: clampProximity(body.proximity) } : {}),
      v: dir.map((v: any) => v * profile.speed),
      age: 0,
      at: this.now(),
      updated: this.now(),
      wave: room.wave,
      radiusFactor: 1,
      bonus: room.balance.damage,
    });
  },
};
