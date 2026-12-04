// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import { deckWalker } from '../../office/base.ts';
import type { GameWorld } from '../../engine/ecs/ecs.ts';
import type { SkyHit } from '../sky-targets.ts';
import type { EquipmentStation } from '../../economy/equipment.ts';
import type { WaveEnemy } from '../../waves/waves.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { BloodEffects } from '../../creatures/blood-effects.ts';
import type { HitEffects } from '../../creatures/insect-hits.ts';
import type { GroundDefenseUI } from '../../defenses/client/ground-defense-ui.ts';
import type { ServerClock } from '../../engine/net/server-clock.ts';
import type { GameSound } from '../../sound/client/game-sound.ts';
import type { FleetView } from '../../vehicles/client/fleet-view.ts';
import type { CombatEffects } from '../combat.ts';
import type { Untyped } from '../../common/types.ts';
import { HEAVY } from '../armament.ts';
import { INSECT_SCALE } from '../../common/scale.ts';
import { MAP } from '../../common/scale.ts';
import { RAPID_DCA_DAMAGE } from '../../defenses/fixed-dca.ts';
import * as THREE from 'three/webgpu';
import { TRACER_COLOR } from '../tracers.ts';
import { advanceAutomaticFire } from '../salvos.ts';
import { baseWorld } from '../../office/base.ts';
import { heavyImpact } from '../heavy-sim.ts';
import { insectScale } from '../../creatures/insect-status.ts';
import { integrateOrdnance } from '../ordnance.ts';
import { recoilAmount } from '../../vehicles/tank-recoil.ts';
import { solidTarget } from '../../creatures/insect-hits.ts';
import { spreadDirection } from '../combat.ts';
import { stepHeavy } from '../heavy-sim.ts';
import { pilotOf } from '../../player/pilot.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface CombatFrameContext {
  readonly clientWorld: GameWorld;
  readonly SKID_REPORT_MS: number;
  readonly action: (path: any, extra?: any) => Promise<boolean>;
  readonly api: (path: any, body: any) => Promise<any>;
  baseArena: Untyped;
  readonly basePeople: Map<any, any>;
  readonly bloodEffects: BloodEffects;
  readonly camera: THREE.PerspectiveCamera;
  clockOffset: number;
  readonly combatEffects: CombatEffects;
  readonly currentRoster: () => WaveEnemy[];
  readonly effectSeen: Set<string>;
  readonly emitBullet: (
    pos: any,
    dir: any,
    color: any,
    owned: any,
    aa: any,
    launch?: any,
    muzzleNode?: any,
    silent?: any,
    tag?: any,
  ) => any;
  readonly fallEnemy: (enemy: any) => void;
  readonly fleet: FleetView;
  frameTargets: Untyped[] | null;
  /** Model of the vehicle this player flies or drives. */
  readonly groundDefenseUI: GroundDefenseUI;
  readonly gunKicks: Map<any, any>;
  readonly heavyWorld: () => {
    solidSegment: (
      from: any,
      to: any,
    ) => {
      t: number;
      normal: [number, number, number];
    } | null;
    solidNearest: (point: any, radius: any) => number | null;
    roster: WaveEnemy[];
    killed: (index: any) => boolean;
    frames: (time: any, projectile: any) => any;
    vehicles: {
      id: any;
      type: any;
      state: {
        p: any;
        q: any;
        hp: any;
      };
    }[];
    players: {
      id: string;
      p: number[];
    }[];
    equipment: EquipmentStation[];
    guidance: (projectile: any) => THREE.Vector3Tuple | null;
    missileLost: (projectile: any) => boolean;
  };
  readonly hitEffects: HitEffects;
  id: string;
  readonly kickSeen: Set<unknown>;
  localEnemyDamage: Map<number, number>;
  localKills: Set<number>;
  readonly localShots: Map<any, any>;
  nextRapidImpactReport: number;
  // Arenas
  readonly noteTankShot: (vehicleId: any, shot: any, aim: any, atMs: any) => void;
  readonly notify: (message: string, seconds?: number) => void;
  readonly predictedReloads: Map<any, any>;
  readonly rapidImpacts: any[];
  readonly recentSkids: {
    at: number;
    entry: number[];
  }[];
  readonly reloadNow: () => number;
  readonly remoteFlights: Map<any, any>;
  readonly remoteMotion: (pilot: Untyped) => any;
  readonly reportSkyHits: (shot: any, targets: any) => void;
  readonly serverClock: ServerClock;
  readonly skyBlastHits: (point: any, radius: any) => SkyHit[];
  snap: RoomSnapshot | null;
  readonly sound: GameSound;
  stations: Untyped[];
  readonly stepProjectileSlice: (deltaSeconds: number) => void;
  readonly turrets: any[];
}

export function createCombatFrame(ctx: CombatFrameContext) {
  function ownMissileMotion() {
    for (const shot of ctx.localShots.values())
      if (shot.weapon === 'missile') return { shot: shot.shot, p: [...shot.p], v: [...shot.v] };
    return undefined;
  }
  function fireRapidDca(
    station: any,
    gun: any,
    direction: any,
    deltaSeconds: any,
    interval: any,
    firing: any,
    owned: any,
  ) {
    const snap = ctx.snap;
    if (!snap) return;
    const state = gun.userData;
    const queue = owned ? (state.rapidQueue ??= new Map()) : null;
    const ammo = Math.max(
      0,
      Math.floor(
        (state.rapidReserve?.at >= snap.now ? state.rapidReserve.ammo : station.ammo) ?? 0,
      ) -
        (state.pendingRounds || 0) -
        (queue?.size || 0),
    );
    const burst = advanceAutomaticFire(
      state.rapidCooldown,
      deltaSeconds,
      interval,
      firing && ammo > 0,
    );
    state.rapidCooldown = burst.cooldown;
    state.shotAt = performance.now() + burst.cooldown * 1000;
    for (let i = 0; i < Math.min(ammo, burst.shots, 8 - (queue?.size || 0)); i++) {
      const muzzle = state.muzzles[state.barrel++ % state.muzzles.length];
      const authorization = owned ? { accepted: null, impact: null } : null;
      const shot = ctx.emitBullet(
        muzzle.getWorldPosition(new THREE.Vector3()),
        spreadDirection(THREE, direction),
        TRACER_COLOR,
        owned,
        false,
        {
          velocity: new THREE.Vector3(),
          weapon: 'dcaRapid',
          projectile: 'rapidDca',
          baseDamage: RAPID_DCA_DAMAGE,
          authorization,
        },
        muzzle,
      );
      if (queue && shot) queue.set(shot, authorization);
    }
    const now = performance.now();
    if (!queue?.size || (firing && queue.size < 8 && now < (state.nextRapidReport ?? 0))) return;
    state.nextRapidReport = now + 50;
    const shots = queue;
    state.rapidQueue = new Map();
    state.pendingRounds = (state.pendingRounds || 0) + shots.size;
    const incarnation = pilotOf(ctx.snap, ctx.id)?.incarnation;
    const epoch = snap.base.epoch;
    function resolveRounds(accepted: any) {
      for (const [shot, authorization] of shots) {
        authorization.accepted = ctx.snap?.base?.epoch === epoch && accepted.includes(shot);
        if (authorization.accepted) authorization.impact?.();
      }
    }
    ctx
      .api('fixed-dca-fire', { station: station.slot, shots: [...shots.keys()], incarnation })
      .then(({ accepted, ammo, at }: any) => {
        if (!(state.rapidReserve?.at > at)) state.rapidReserve = { ammo, at };
        resolveRounds(accepted);
      })
      .catch((error: any) => {
        resolveRounds([]);
        ctx.notify(error.message, 2);
      })
      .finally(() => (state.pendingRounds -= shots.size));
  }
  function damageEnemy(enemy: any, amount: any, shot: any, point: any, report: any = ctx.action) {
    if (ctx.localKills.has(enemy)) return;
    const profile = ctx.currentRoster()[enemy];
    const snap = ctx.snap;
    if (!profile || !snap) return;
    const damage =
      (ctx.localEnemyDamage.get(enemy) || 0) +
      Math.max(1, Math.min(800, amount)) * (snap.balance.damage ?? 1);
    ctx.localEnemyDamage.set(enemy, damage);
    ctx.bloodEffects.burst(point, { size: insectScale(profile.type, INSECT_SCALE, profile.size) });
    report('hit', { wave: snap.wave, enemy, amount, shot });
    if (damage >= profile.hp) {
      ctx.localKills.add(enemy);
      ctx.fallEnemy(enemy);
      ctx.sound.play('confirm', point, { ref: 10, cooldown: 0.06, key: 'kill' });
      if (profile.type !== 'midge') ctx.notify(profile.name + ' intercepté', 0.7);
    } else ctx.sound.play('ricochet', point, { ref: 10 });
  }
  function remoteShotCount(model: any, role: any, deltaSeconds: any, interval: any, firing: any) {
    model.userData.remoteCooldowns ??= new Map();
    const result = advanceAutomaticFire(
      model.userData.remoteCooldowns.get(role) || 0,
      deltaSeconds,
      interval,
      firing,
    );
    model.userData.remoteCooldowns.set(role, result.cooldown);
    return result.shots;
  }
  function skidReport(now: any) {
    while (ctx.recentSkids.length && now - ctx.recentSkids[0].at > ctx.SKID_REPORT_MS)
      ctx.recentSkids.shift();
    return ctx.recentSkids.length ? ctx.recentSkids.slice(-8).map((k: any) => k.entry) : undefined;
  }
  // Tracer, muzzle flash and recoil of one automatic-turret round, from its real muzzle.
  function sentryShotVisual(sentry: any, target: any, fallback: any, silent: any) {
    const shot = ctx.groundDefenseUI.sentryShot(sentry, target);
    if (!shot && !fallback) return;
    const origin = shot?.position || new THREE.Vector3().fromArray(fallback);
    const direction =
      shot?.direction ||
      new THREE.Vector3()
        .fromArray(target || fallback)
        .sub(origin)
        .normalize();
    if (direction.lengthSq() > 0) {
      ctx.emitBullet(origin, direction, TRACER_COLOR, false, false, null, null, silent);
      ctx.combatEffects.muzzle(origin, direction);
    }
  }
  // Where each player on foot or at a turret stands, for blasts (src/combat/client/explosion.ts).
  function blastPilotPositions() {
    const out = [];
    for (const p of ctx.snap?.pilots || []) {
      if (p.life !== 'alive' || p.vehicle_id) continue;
      const body = ctx.baseArena ? deckWalker(ctx.clientWorld, p.id) : undefined,
        pos =
          p.mode === 'turret'
            ? new THREE.Vector3(
                ctx.stations[p.state.turret].x,
                ctx.stations[p.state.turret].y + MAP.metres(1),
                ctx.stations[p.state.turret].z,
              )
            : body
              ? new THREE.Vector3(...Object.values(baseWorld(body))).add(
                  new THREE.Vector3(0, MAP.metres(0.9), 0),
                )
              : null;
      if (pos) out.push({ id: p.id, position: pos });
    }
    return out;
  }
  function queueRapidImpact(_path: any, impact: any) {
    ctx.rapidImpacts.push(impact);
  }
  function flushRapidImpacts(now: any) {
    if (!ctx.rapidImpacts.length || now < ctx.nextRapidImpactReport) return;
    ctx.nextRapidImpactReport = now + 50;
    const impacts = ctx.rapidImpacts.splice(0, 16);
    ctx.api('fixed-dca-impacts', { impacts }).catch((error: any) => {
      if (error.status === 429 && ctx.rapidImpacts.length < 64)
        ctx.rapidImpacts.unshift(...impacts);
      else ctx.notify(error.message, 2);
    });
  }
  function solidTargets() {
    if (ctx.frameTargets) return ctx.frameTargets;
    ctx.frameTargets = [];
    for (const v of ctx.snap?.vehicles || []) {
      const model = ctx.fleet.modelOf(v.id);
      const target = model?.visible && solidTarget(THREE, model, { vehicle: v.id });
      if (target) ctx.frameTargets.push(target);
    }
    for (const p of ctx.snap?.pilots || []) {
      if (p.id === ctx.id || p.life !== 'alive' || p.vehicle_id) continue;
      const model =
        p.mode === 'turret'
          ? ctx.turrets[p.state.turret]?.userData.person
          : ctx.basePeople.get(p.id);
      const target = model?.visible && solidTarget(THREE, model, { target: p.id });
      if (target) ctx.frameTargets.push(target);
    }
    return ctx.frameTargets;
  }
  function stepProjectiles(deltaSeconds: any) {
    ctx.frameTargets = null;
    const n = Math.max(1, Math.ceil(deltaSeconds * 120));
    for (let i = 0; i < n; i++) ctx.stepProjectileSlice(deltaSeconds / n);
    ctx.frameTargets = null;
  }
  function trackTankShots() {
    const snap = ctx.snap;
    if (!snap) return;
    const now = ctx.serverClock.now(performance.now()) ?? Date.now() + ctx.clockOffset;
    for (const record of snap.ordnance) {
      if (ctx.kickSeen.has(record.shot)) continue;
      const owner = snap.vehicles.find((vehicle: any) => vehicle.id === record.vehicle);
      if (
        owner?.type !== 'tank' ||
        !HEAVY[record.weapon as keyof typeof HEAVY] ||
        record.weapon === 'bomb'
      )
        continue;
      const age = now - record.at;
      if (age > 600) ctx.kickSeen.add(record.shot);
      else {
        const n = Math.hypot(...record.v) || 1;
        ctx.noteTankShot(
          record.vehicle,
          record.shot,
          record.v.map((x: any) => x / n),
          performance.now() - Math.max(0, age),
        );
      }
    }
  }
  function gunRecoilFor(vehicleId: any) {
    const at = ctx.gunKicks.get(vehicleId);
    return at === undefined ? 0 : recoilAmount((performance.now() - at) / 1000);
  }
  // Local effects of an own impact, at once; the server confirms for others.
  function showHeavyImpact(report: any) {
    ctx.effectSeen.add(report.shot);
    const point = new THREE.Vector3().fromArray(report.p);
    if (report.kind === 'piercing') ctx.hitEffects.burst(point, ctx.camera);
    else {
      ctx.combatEffects.blast(point, report.radius);
      ctx.sound.play('crash', point, { ref: 20 });
    }
    const roster = ctx.currentRoster();
    for (const [index, amount] of report.enemies) {
      if (ctx.localKills.has(index) || !roster[index]) continue;
      const damage = (ctx.localEnemyDamage.get(index) || 0) + amount;
      ctx.localEnemyDamage.set(index, damage);
      if (damage >= roster[index].hp) {
        ctx.localKills.add(index);
        ctx.fallEnemy(index);
      }
    }
  }
  // Armour-piercing shell: each enemy crossed is hit and reported at once, the
  // shell flies on (it keeps 80 % of its damage per enemy, see stepHeavy).
  function flushPierces(projectile: any) {
    const enemies = projectile.fresh;
    if (!enemies?.length) return;
    projectile.fresh = [];
    const report = {
      shot: projectile.shot,
      weapon: 'ap',
      partial: true,
      kind: 'piercing',
      p: enemies.at(-1)[2],
      radius: 0,
      enemies,
      vehicles: [],
      players: [],
      kills: [],
    };
    showHeavyImpact(report);
    ctx.action('heavy-impact', report);
  }
  // A shell that ricocheted: effect here, and the new flight for the server and the other players.
  function flushBounces(projectile: any) {
    const skids = projectile.skids;
    if (!skids?.length) return;
    projectile.skids = [];
    for (const skid of skids) {
      ctx.hitEffects.burst(new THREE.Vector3().fromArray(skid.at), ctx.camera, {
        key: projectile.shot + ':' + skid.bounces,
      });
      ctx.sound.play('ricochet', new THREE.Vector3().fromArray(skid.at), { ref: 20 });
    }
    const { p, v, age, updated, bounces } = skids.at(-1);
    ctx.action('heavy-bounce', { shot: projectile.shot, p, v, age, updated, bounces });
  }
  function finishHeavy(projectile: any, impact: any, world: any) {
    if (projectile.weapon === 'missile') {
      ctx.predictedReloads.set(
        projectile.vehicle + ':missile',
        ctx.reloadNow() + 2000 / (ctx.snap?.balance?.fireRate ?? 1),
      );
    }
    ctx.localShots.delete(projectile.shot);
    if (!impact) {
      ctx.action('heavy-impact', { shot: projectile.shot, fizzle: true });
      return;
    }
    const report = heavyImpact(projectile, impact.hit, impact.frames, impact.point, world);
    if (report.kind !== 'piercing')
      ctx.reportSkyHits(
        projectile.shot,
        ctx.skyBlastHits(
          new THREE.Vector3(...report.p),
          Math.max(report.radius || 0, MAP.metres(4)),
        ),
      );
    showHeavyImpact(report);
    ctx.action('heavy-impact', report);
  }
  function updateLocalHeavy() {
    if (!ctx.localShots.size || !ctx.snap) return;
    const now = ctx.serverClock.now(performance.now()) ?? Date.now() + ctx.clockOffset,
      world = ctx.heavyWorld();
    for (const projectile of [...ctx.localShots.values()]) {
      const impact = stepHeavy(projectile, now, world);
      flushPierces(projectile);
      flushBounces(projectile);
      if (impact || projectile.done) finishHeavy(projectile, impact, world);
    }
  }
  function detonateLocalMissile(projectile: any) {
    const now = ctx.serverClock.now(performance.now()) ?? Date.now() + ctx.clockOffset,
      world = ctx.heavyWorld();
    const impact = stepHeavy(projectile, now, world);
    if (impact || projectile.done) return finishHeavy(projectile, impact, world);
    finishHeavy(
      projectile,
      { hit: {}, point: projectile.p, frames: world.frames(now, projectile) },
      world,
    );
  }
  function displayedShots() {
    const shots = [...ctx.localShots.values()],
      now = ctx.serverClock.now(performance.now()) ?? Date.now() + ctx.clockOffset,
      listed = new Set();
    for (const record of ctx.snap?.ordnance || []) {
      listed.add(record.shot);
      if (
        record.shooter === ctx.id ||
        ctx.localShots.has(record.shot) ||
        ctx.effectSeen.has(record.shot)
      )
        continue;
      let flight = ctx.remoteFlights.get(record.shot);
      // A ricochet reported by the shooter (heavy-bounce) replaces the flight from the new launch.
      if (!flight || (record.bounces ?? 0) !== (flight.bounces ?? 0))
        ctx.remoteFlights.set(record.shot, (flight = structuredClone(record)));
      const owner = pilotOf(ctx.snap, record.shooter);
      const relayed = owner && ctx.remoteMotion(owner)?.missile;
      if (record.weapon === 'missile' && relayed?.shot === record.shot) {
        flight.p = [...relayed.p];
        flight.v = [...relayed.v];
        flight.updated = now;
      } else
        while (flight.updated < now) {
          const dt = Math.min(1 / 60, (now - flight.updated) / 1000);
          integrateOrdnance(flight, dt);
          flight.updated += dt * 1000;
        }
      shots.push(flight);
    }
    for (const shot of ctx.remoteFlights.keys())
      if (!listed.has(shot)) ctx.remoteFlights.delete(shot);
    return shots;
  }
  return {
    fireRapidDca,
    displayedShots,
    finishHeavy,
    trackTankShots,
    showHeavyImpact,
    flushPierces,
    flushBounces,
    damageEnemy,
    solidTargets,
    sentryShotVisual,
    updateLocalHeavy,
    detonateLocalMissile,
    flushRapidImpacts,
    queueRapidImpact,
    stepProjectiles,
    skidReport,
    gunRecoilFor,
    remoteShotCount,
    ownMissileMotion,
    blastPilotPositions,
  };
}
