// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import { isKeyOf } from '../../../engine/net/received.ts';
import type { PurgatoryFrame } from '../../purgatory-queue/client/purgatory.frame.ts';
import type { EmitBullet } from '../../machine-gun/client/gunfire.frame.ts';
import type { RoomAction, RoomApi } from '../../../engine/net/room-command.ts';
import { deckWalker } from '../../base/base.rules.ts';
import type { GameWorld } from '../../../engine/ecs/ecs.ts';
import type { EquipmentStation } from '../../shop/shop.rules.ts';
import type { WaveEnemy } from '../../waves/waves.rules.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { BloodEffects } from '../../insect-hits/blood-effects.view.ts';
import type { HitEffects } from '../../insect-hits/hit-effects.view.ts';
import type { GroundDefenseUI } from '../../builder/client/build-tool.ui.ts';
import type { ServerClock } from '../../../engine/net/server-clock.ts';
import type { GameSound } from '../../sound/client/game-sound.sound.ts';
import type { FleetView } from '../../vehicle/client/fleet.view.ts';
import type { CombatEffects } from '../../heavy-gun/client/combat-effects.view.ts';
import type { Launch } from '../../heavy-gun/ordnance.components.ts';
import type { Pilot } from '../../player/pilot.components.ts';
import type { PilotMotion } from '../../player/pilot-motion.rules.ts';
import type { RoomCommandError } from '../../../engine/net/room-command.ts';
import type { SolidTarget } from '../../insect-hits/insect-hits.rules.ts';
import type {
  HeavyImpactPoint,
  HeavyProjectile,
  HeavyReport,
  HeavyWorld,
} from '../../heavy-gun/heavy-sim.system.ts';
import { HEAVY } from '../../magazine/armament.rules.ts';
import { INSECT_SCALE } from '../../../common/scale.ts';
import { crowdOf } from '../../../catalog/species.ts';
import { MAP } from '../../../common/scale.ts';
import { RAPID_DCA_DAMAGE } from '../../../catalog/fixed-flak.ts';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { nodeData, worldPosition } from '../../../engine/render/scene-nodes.ts';
import { stepBallisticVelocity } from '../ballistics.rules.ts';
import { TRACER_COLOR } from '../../machine-gun/tracers.view.ts';
import { advanceAutomaticFire } from '../../machine-gun/salvos.rules.ts';
import { baseWorld } from '../../base/base.rules.ts';
import { heavyImpact } from '../../heavy-gun/heavy-sim.system.ts';
import { insectScale } from '../../insect-hits/insect-status.view.ts';
import { integrateOrdnance } from '../../heavy-gun/ordnance.components.ts';
import { recoilAmount } from '../../heavy-gun/tank-recoil.view.ts';
import { solidTarget } from '../../insect-hits/insect-hits.rules.ts';
import { spreadDirection } from '../../heavy-gun/blast.rules.ts';
import { stepHeavy } from '../../heavy-gun/heavy-sim.system.ts';
import { pilotOf } from '../../player/pilot.components.ts';
import { normalize } from '../../../engine/vector.ts';

// Ricochets off moving surfaces are reported for the other players for this long.
const SKID_REPORT_MS = 600;

/** What a defence's rapid fire report gets back: the rounds the server accepted, its ammunition. */
interface RapidFireReply {
  accepted: string[];
  ammo: number;
  at: number;
}
/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface CombatFrameContext {
  readonly clientWorld: GameWorld;
  readonly action: RoomAction;
  readonly api: RoomApi;
  /** The office deck's arena, once received. */
  readonly baseArena: unknown;
  readonly basePeople: Map<string, TransformNode>;
  readonly bloodEffects: BloodEffects;
  readonly camera: TargetCamera;
  clockOffset: number;
  readonly combatEffects: CombatEffects;
  readonly currentRoster: () => WaveEnemy[];
  readonly effectSeen: Set<unknown>;
  readonly emitBullet: EmitBullet;
  readonly fallEnemy: (enemy: number) => void;
  readonly fleet: FleetView;
  frameTargets: CombatTarget[] | null;
  readonly groundDefenseUI: GroundDefenseUI;
  /** When each vehicle's gun last recoiled (performance.now ms). */
  readonly gunKicks: Map<string, number>;
  readonly heavyWorld: () => HeavyWorld;
  readonly hitEffects: HitEffects;
  id: string;
  readonly kickSeen: Set<unknown>;
  localEnemyDamage: Map<number, number>;
  localKills: Set<number>;
  /** The player's own heavy projectiles in flight, by shot. */
  readonly localShots: Map<string, HeavyProjectile>;
  nextRapidImpactReport: number;
  readonly noteTankShot: (vehicleId: string, shot: string, aim: number[], atMs: number) => void;
  readonly notify: (message: string, seconds?: number) => void;
  readonly predictedReloads: Map<string, number>;
  readonly reloadNow: () => number;
  readonly remoteMotion: (pilot: Pilot) => PilotMotion;
  readonly reportSkyHits: PurgatoryFrame['reportSkyHits'];
  readonly serverClock: ServerClock;
  readonly skyBlastHits: PurgatoryFrame['skyBlastHits'];
  snap: RoomSnapshot | null;
  readonly sound: GameSound;
  stations: EquipmentStation[];
  readonly stepProjectileSlice: (deltaSeconds: number) => void;
  readonly turrets: (TransformNode | null)[];
}
/** A vehicle or a player rounds and shells can hit. */
export type CombatTarget = SolidTarget<{ vehicle?: string; target?: string }>;

export function createCombatFrame(ctx: CombatFrameContext) {
  /** Rapid DCA impacts waiting to be reported, in order. */
  const rapidImpacts: object[] = [];
  // Ricochets off moving surfaces (tank, beetle), reported for the other players for a short while.
  const recentSkids: { at: number; entry: number[] }[] = [];
  // Other players' shells: flown here from their recorded launch, for display.
  const remoteFlights = new Map<string, Launch>();
  function ownMissileMotion() {
    for (const shot of ctx.localShots.values())
      if (shot.weapon === 'missile') return { shot: shot.shot, p: [...shot.p], v: [...shot.v] };
    return undefined;
  }
  function fireRapidDca(
    station: EquipmentStation,
    gun: TransformNode,
    direction: Vector3,
    deltaSeconds: number,
    interval: number,
    firing: boolean,
    owned: boolean,
  ) {
    const snap = ctx.snap;
    if (!snap) return;
    const state = nodeData(gun);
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
    for (
      let shotIndex = 0;
      shotIndex < Math.min(ammo, burst.shots, 8 - (queue?.size || 0));
      shotIndex++
    ) {
      const muzzle = state.muzzles[state.barrel++ % state.muzzles.length];
      const authorization = owned ? { accepted: null, impact: null } : null;
      const shot = ctx.emitBullet(
        worldPosition(muzzle),
        spreadDirection(direction),
        TRACER_COLOR,
        owned,
        false,
        {
          velocity: new Vector3(),
          weapon: 'dcaRapid',
          projectile: 'rapidDca',
          baseDamage: RAPID_DCA_DAMAGE,
          authorization,
          rapid: true,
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
    function resolveRounds(accepted: readonly string[]) {
      for (const [shot, authorization] of shots) {
        authorization.accepted = ctx.snap?.base?.epoch === epoch && accepted.includes(shot);
        if (authorization.accepted) authorization.impact?.();
      }
    }
    ctx
      .api('fixed-dca-fire', { station: station.slot, shots: [...shots.keys()], incarnation })
      .then((reply) => {
        const { accepted, ammo, at } = reply as RapidFireReply;
        if (!(state.rapidReserve?.at > at)) state.rapidReserve = { ammo, at };
        resolveRounds(accepted);
      })
      .catch((error: RoomCommandError) => {
        resolveRounds([]);
        ctx.notify(error.message, 2);
      })
      .finally(() => (state.pendingRounds -= shots.size));
  }
  function damageEnemy(
    enemy: number,
    amount: number,
    shot: string,
    point: Vector3,
    report: (path: string, body: object) => unknown = ctx.action,
  ) {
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
      if (!crowdOf(profile.type).swarm) ctx.notify(profile.name + ' intercepté', 0.7);
    } else ctx.sound.play('ricochet', point, { ref: 10 });
  }
  function remoteShotCount(
    model: TransformNode,
    role: string,
    deltaSeconds: number,
    interval: number,
    firing: boolean,
  ) {
    nodeData(model).remoteCooldowns ??= new Map();
    const result = advanceAutomaticFire(
      nodeData(model).remoteCooldowns.get(role) || 0,
      deltaSeconds,
      interval,
      firing,
    );
    nodeData(model).remoteCooldowns.set(role, result.cooldown);
    return result.shots;
  }
  function skidReport(now: number) {
    while (recentSkids.length && now - recentSkids[0].at > SKID_REPORT_MS) recentSkids.shift();
    return recentSkids.length ? recentSkids.slice(-8).map((skid) => skid.entry) : undefined;
  }
  // Tracer, muzzle flash and recoil of one automatic-turret round, from its real muzzle.
  function sentryShotVisual(
    sentry: string,
    target: readonly number[] | undefined,
    fallback: readonly number[] | undefined,
    silent: boolean,
  ) {
    const shot = ctx.groundDefenseUI.turrets.shot(sentry, target);
    const origin = shot?.position ?? (fallback && Vector3.FromArray(fallback));
    const aim = target ?? fallback;
    const direction =
      shot?.direction ?? (aim && origin && Vector3.FromArray(aim).subtract(origin).normalize());
    if (origin && direction && direction.lengthSquared() > 0) {
      ctx.emitBullet(origin, direction, TRACER_COLOR, false, false, null, null, silent);
      ctx.combatEffects.muzzle(origin, direction);
    }
  }
  // Where each player on foot or at a turret stands, for blasts (src/mechanics/heavy-gun/client/explosion.view.ts).
  function blastPilotPositions() {
    const out = [];
    for (const pilot of ctx.snap?.pilots || []) {
      if (pilot.life !== 'alive' || pilot.vehicle_id) continue;
      if (pilot.mode === 'turret') {
        const station = ctx.stations[pilot.post.turret ?? -1];
        out.push({
          id: pilot.id,
          position: new Vector3(station.x, station.y + MAP.metres(1), station.z),
        });
        continue;
      }
      const body = ctx.baseArena ? deckWalker(ctx.clientWorld, pilot.id) : undefined;
      if (!body) continue;
      const { x, y, z } = baseWorld(body);
      out.push({ id: pilot.id, position: new Vector3(x, y + MAP.metres(0.9), z) });
    }
    return out;
  }
  function queueRapidImpact(_path: string, impact: object) {
    rapidImpacts.push(impact);
  }
  function flushRapidImpacts(now: number) {
    if (!rapidImpacts.length || now < ctx.nextRapidImpactReport) return;
    ctx.nextRapidImpactReport = now + 50;
    const impacts = rapidImpacts.splice(0, 16);
    ctx.api('fixed-dca-impacts', { impacts }).catch((error: RoomCommandError) => {
      if (error.status === 429 && rapidImpacts.length < 64) rapidImpacts.unshift(...impacts);
      else ctx.notify(error.message, 2);
    });
  }
  function solidTargets() {
    if (ctx.frameTargets) return ctx.frameTargets;
    ctx.frameTargets = [];
    for (const vehicle of ctx.snap?.vehicles || []) {
      const model = ctx.fleet.modelOf(vehicle.id);
      const target = model?.isEnabled() && solidTarget(model, { vehicle: vehicle.id });
      if (target) ctx.frameTargets.push(target);
    }
    for (const pilot of ctx.snap?.pilots || []) {
      if (pilot.id === ctx.id || pilot.life !== 'alive' || pilot.vehicle_id) continue;
      const model =
        pilot.mode === 'turret'
          ? ctx.turrets[pilot.post.turret ?? -1] &&
            nodeData(ctx.turrets[pilot.post.turret ?? -1]!).person
          : ctx.basePeople.get(pilot.id);
      const target = model?.isEnabled() && solidTarget(model, { target: pilot.id });
      if (target) ctx.frameTargets.push(target);
    }
    return ctx.frameTargets;
  }
  function stepProjectiles(deltaSeconds: number) {
    ctx.frameTargets = null;
    const slices = Math.max(1, Math.ceil(deltaSeconds * 120));
    for (let sliceIndex = 0; sliceIndex < slices; sliceIndex++)
      ctx.stepProjectileSlice(deltaSeconds / slices);
    ctx.frameTargets = null;
  }
  function trackTankShots() {
    const snap = ctx.snap;
    if (!snap) return;
    const now = ctx.serverClock.now(performance.now()) ?? Date.now() + ctx.clockOffset;
    for (const record of snap.ordnance) {
      if (ctx.kickSeen.has(record.shot)) continue;
      const owner = snap.vehicles.find((vehicle) => vehicle.id === record.vehicle);
      if (!owner || !isKeyOf(HEAVY, record.weapon) || !HEAVY[record.weapon].kicksHull) continue;
      const age = now - record.at;
      if (age > 600) ctx.kickSeen.add(record.shot);
      else {
        ctx.noteTankShot(
          owner.id,
          record.shot,
          normalize(record.v),
          performance.now() - Math.max(0, age),
        );
      }
    }
  }
  function gunRecoilFor(vehicleId: string) {
    const at = ctx.gunKicks.get(vehicleId);
    return at === undefined ? 0 : recoilAmount((performance.now() - at) / 1000);
  }
  // Local effects of an own impact, at once; the server confirms for others.
  function showHeavyImpact(report: HeavyReport) {
    ctx.effectSeen.add(report.shot);
    const point = Vector3.FromArray(report.p);
    if (report.kind === 'piercing') ctx.hitEffects.burst(point);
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
  function flushPierces(projectile: HeavyProjectile) {
    const enemies = projectile.fresh;
    if (!enemies?.length) return;
    projectile.fresh = [];
    const report: HeavyReport & { partial: boolean } = {
      shot: projectile.shot,
      weapon: 'ap',
      partial: true,
      kind: 'piercing',
      p: enemies[enemies.length - 1][2],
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
  function flushBounces(projectile: HeavyProjectile) {
    const skids = projectile.skids;
    if (!skids?.length) return;
    projectile.skids = [];
    for (const skid of skids) {
      ctx.hitEffects.burst(Vector3.FromArray(skid.at), {
        key: projectile.shot + ':' + skid.bounces,
      });
      ctx.sound.play('ricochet', Vector3.FromArray(skid.at), { ref: 20 });
    }
    const { p, v, age, updated, bounces } = skids[skids.length - 1];
    ctx.action('heavy-bounce', { shot: projectile.shot, p, v, age, updated, bounces });
  }
  function finishHeavy(
    projectile: HeavyProjectile,
    impact: HeavyImpactPoint | null,
    world: HeavyWorld,
  ) {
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
        ctx.skyBlastHits(new Vector3(...report.p), Math.max(report.radius || 0, MAP.metres(4))),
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
  function detonateLocalMissile(projectile: HeavyProjectile) {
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
    const shots: (HeavyProjectile | Launch)[] = [...ctx.localShots.values()],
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
      let flight = remoteFlights.get(record.shot);
      // A ricochet reported by the shooter (heavy-bounce) replaces the flight from the new launch.
      if (!flight || (record.bounces ?? 0) !== (flight.bounces ?? 0))
        remoteFlights.set(record.shot, (flight = structuredClone(record)));
      const owner = pilotOf(ctx.snap, record.shooter);
      const relayed = owner && ctx.remoteMotion(owner)?.missile;
      if (record.weapon === 'missile' && relayed?.shot === record.shot) {
        flight.p = [...relayed.p];
        flight.v = [...relayed.v];
        flight.updated = now;
      } else
        while (flight.updated < now) {
          const stepSeconds = Math.min(1 / 60, (now - flight.updated) / 1000);
          integrateOrdnance(flight, stepSeconds);
          flight.updated += stepSeconds * 1000;
        }
      shots.push(flight);
    }
    for (const shot of remoteFlights.keys()) if (!listed.has(shot)) remoteFlights.delete(shot);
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
    rapidImpacts,
    recentSkids,
    stepBallisticVelocity,
  };
}

/** The functions this module gives the game. */
export type CombatFrame = ReturnType<typeof createCombatFrame>;
