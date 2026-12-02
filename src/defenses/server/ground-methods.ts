// @ts-nocheck -- typed loosely (parameters `any`); remaining tsc errors to fix, see docs/tasks/refactoring.md.
// Methods of Game for this domain; `this` is the Game (attached to its prototype).
import { FIXED_DCA } from '../fixed-dca.ts';
import { GATLING } from '../ground-sentry.ts';
import { HEAVY } from '../../combat/armament.ts';
import { SENTRY } from '../ground-sentry.ts';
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
import { isTurret } from '../ground-sentry.ts';
import { money } from '../../common/balance.ts';
import { swarmFrame } from '../../waves/waves.ts';
import { GATLING_SOURCE, MAX_ORDNANCE, SENTRY_SOURCE, requireGame } from '../../app/server/game.js';

export const groundMethods = {
  advanceGround(this: any, r: any, now: any) {
    // Ground insects always walk the shared flow field, with or without defenses,
    // with local crowd avoidance around the preparation forecast.
    if (r.phase !== 'combat') return;
    const elapsed = (now - r.started) / 1000;
    if (r.groundWave !== r.wave) {
      r.groundAgents = {};
      r.groundWave = r.wave;
      r.groundAt = r.groundEnabled ? 0 : elapsed;
      r.groundNavigation = null;
      r.groundNavRevision = -1;
    }
    r.groundEnabled = true;
    if (r.groundNavRevision !== r.groundDefense.navigationRevision) {
      r.groundNavigation = groundFlow(r.groundDefense);
      r.groundBaitFlows = new Map();
      r.groundNavRevision = r.groundDefense.navigationRevision;
    }
    const previous = Math.min(elapsed, r.groundAt);
    r.groundAt = elapsed;
    const baitFlow = (bait: any) => {
      if (!r.groundBaitFlows.has(bait.id)) {
        let path = null;
        try {
          path = groundFlow(r.groundDefense, feedingPoint(bait));
        } catch {
          // An obstructed sachet cannot be reached: creatures resume their bin goal.
        }
        r.groundBaitFlows.set(bait.id, path);
      }
      return r.groundBaitFlows.get(bait.id);
    };
    const world = {
      structures: floorStructures(r.groundDefense.structures),
      goalFlow: r.groundNavigation,
      baitFlow,
      damageWall: (id: any, amount: any) => damageBarricade(r.groundDefense, id, amount),
    };
    const roster = this.plan(r).roster;
    advanceGroundCrowd(r.groundAgents, roster, r.kills, previous, elapsed, world);
  },
  advanceSentries(this: any, r: any, now: any) {
    if (
      r.phase !== 'combat' ||
      !r.groundDefense.structures.some((s: any) => isTurret(s.kind) && s.hp > 0 && s.ammo >= 1)
    )
      return;
    const gatling = r.groundDefense.structures.some((s: any) => s.kind === 'gatling');
    if (now - r.sentryClock < (gatling ? GATLING.intervalMs / 2 : SENTRY.intervalMs)) return;
    r.sentryClock = now;
    const plan = this.plan(r);
    const frames = swarmFrame(plan.roster, (now - r.started) / 1000, r.groundAgents);
    const targets = frames.map((frame: any, index: any) =>
      frame && !r.kills.has(index) && (r.enemyDamage[index] || 0) < plan.roster[index].hp
        ? { id: index, p: frame.p, dead: false }
        : null,
    );
    // A Gatling may owe several rounds per server tick (dueShots in ground-sentry.ts):
    // one effect per turret and tick carries the count, the client spreads them over time.
    const bursts = new Map();
    const fired = fireGroundSentries(
      r.groundDefense.structures,
      targets,
      now,
      (target: any, sentry: any, damage: any) => {
        const id = target.id;
        this.creditEnemy(
          r,
          sentry.kind === 'gatling' ? GATLING_SOURCE : SENTRY_SOURCE,
          id,
          plan.roster[id],
          damage * r.balance.damage,
        );
        r.enemyDamage[id] = (r.enemyDamage[id] || 0) + damage * r.balance.damage;
        if (r.enemyDamage[id] >= plan.roster[id].hp) {
          this.defeatEnemy(r, id, target.p);
          target.dead = true;
        }
        const burst = bursts.get(sentry.id);
        if (burst) {
          burst.shots++;
          burst.target = target.p;
          return;
        }
        const effect = {
          id: ++r.effectSeq,
          kind: 'sentry-shot',
          sentry: sentry.id,
          p: [sentry.position[0], (sentry.y || 0) + 0.03, sentry.position[1]],
          target: target.p,
          at: now,
        };
        if (sentry.kind === 'gatling') {
          effect.turret = 'gatling';
          effect.shots = 1;
          bursts.set(sentry.id, effect);
        }
        r.effects.push(effect);
      },
    );
    if (fired) r.groundDefense.revision++;
  },
  groundDefenseCommand(this: any, r: any, p: any, b: any) {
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
    requireGame(b?.epoch === r.base.epoch, 'La partie a changé ; recommencez la pose.');
    // Nothing is built on Saint Pierre's cloud, nor dropped from his sky (docs/purgatory-sky.md).
    requireGame(
      !inSky(airborne ? (vehicle.state.p?.[1] ?? 0) : (this.playerPosition(r, p)?.[1] ?? 0)),
      'On ne construit rien dans le ciel de Saint Pierre.',
    );
    const token = b.request;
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
      if (b.action === 'build') {
        this.airdrop(r, vehicle, b.kind);
        this.rememberGroundOrder(r, key);
        return;
      }
    } else if (castor) {
      requireGame(
        vehicle.state.landed && Math.abs(vehicle.state.p[1] - VEHICLES.castor.gear) < 0.025,
        'Le Castor doit rouler sur le sol du bureau.',
      );
      w = { x: vehicle.state.p[0], z: vehicle.state.p[2] };
      if (b.action === 'build' && Array.isArray(b.b) && b.b.length === 2)
        requireGame(
          b.b.every(Number.isFinite) && Math.hypot(b.b[0] - w.x, b.b[1] - w.z) <= 0.27,
          'Le Castor doit rester près de la construction.',
        );
    } else {
      const body = this.base(r, p, b.ground);
      requireGame(
        body && body.grounded && !body.parachute && body.y < 0.025,
        'Rejoignez le sol du bureau pour construire.',
      );
      w = baseWorld(body);
    }
    let transaction;
    try {
      transaction = groundCommand(
        r.groundDefense,
        { ...b, id: b.target },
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
      this.stats.purchase(r, b.action === 'upgrade' ? b.variant : b.kind, transaction.price);
    if (b.action === 'build' && isFortification(b.kind))
      this.registerFortification(r, transaction.ids[0]);
    if (b.action === 'remove') {
      const station = r.equipment.find((s: any) => isFortification(s.kind) && s.id === b.target);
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
  rapidDcaFire(this: any, r: any, p: any, gun: any, shots: any) {
    requireGame(
      Array.isArray(shots) &&
        shots.length > 0 &&
        shots.length <= 8 &&
        new Set(shots).size === shots.length &&
        shots.every(
          (shot: any) =>
            typeof shot === 'string' && shot.startsWith(p.id + ':rapid:') && shot.length <= 120,
        ),
      'Rapport de tirs invalide.',
      400,
    );
    const now = this.now();
    // Retain launch IDs beyond round flight and reliable retries. This ledger
    // cannot exhaust the permanent budget of the slower emplacements.
    for (const [key, launchedAt] of r.rapidDcaShots) {
      if (now - launchedAt < 60000) break;
      r.rapidDcaShots.delete(key);
    }
    const interval = (FIXED_DCA.dcaRapid.interval * 1000) / (r.balance.fireRate || 1);
    // Accumulate a short burst of credit so packet timing does not set the rate.
    let credit = Math.min(8, (gun.rapidCredit ?? 8) + (now - (gun.lastShotAt ?? now)) / interval);
    const accepted = [];
    for (const shot of shots) {
      const key = p.id + ':' + p.incarnation + ':' + shot;
      if (r.rapidDcaShots.has(key)) accepted.push(shot);
      else if (credit >= 1 && gun.ammo >= 1 && r.rapidDcaShots.size < 128000) {
        credit--;
        gun.ammo--;
        r.rapidDcaShots.set(key, now);
        accepted.push(shot);
      }
    }
    gun.rapidCredit = credit;
    gun.lastShotAt = now;
    return { accepted, ammo: gun.ammo, at: now };
  },
  // Issue #113: the anti-materiel howitzer fires a server-simulated shell, like
  // the tank cannon, from its real muzzle along the barrel direction.
  fixedShellFire(this: any, r: any, p: any, b: any, weapon: any) {
    const gun = r.equipment[b.station];
    requireGame(
      p.life === 'alive' &&
        p.mode === 'turret' &&
        Number.isInteger(b.station) &&
        p.state.turret === b.station &&
        gun?.kind === weapon &&
        (weapon !== 'antitank' || gun.hp > 0) &&
        p.incarnation === b.incarnation,
      'Occupez ce canon lourd pour tirer.',
    );
    requireGame(
      typeof b.shot === 'string' && b.shot.length > 0 && b.shot.length <= 120,
      'Identifiant de tir invalide.',
      400,
    );
    const key = p.id + ':' + p.incarnation + ':' + b.shot;
    if (r.ordnanceShots.has(key)) return;
    const direction = b.direction;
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
      r.ordnance.length < MAX_ORDNANCE && r.ordnanceShots.size < 128000,
      'Trop de projectiles actifs.',
      429,
    );
    const n = Math.hypot(...direction),
      dir = direction.map((v: any) => v / n);
    gun.ammo -= 1;
    gun.lastShotAt = this.now();
    r.ordnanceShots.add(key);
    r.ordnance.push({
      shot: b.shot,
      weapon,
      vehicle: null,
      station: b.station,
      shooter: p.id,
      p: weapon === 'antitank' ? howitzerMuzzle(gun, dir) : heavyDcaMuzzle(gun, dir),
      ...(weapon === 'dcaHeavy' ? { proximity: clampProximity(b.proximity) } : {}),
      v: dir.map((v: any) => v * profile.speed),
      age: 0,
      at: this.now(),
      updated: this.now(),
      wave: r.wave,
      radiusFactor: 1,
      bonus: r.balance.damage,
    });
  },
};
