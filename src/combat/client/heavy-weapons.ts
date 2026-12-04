// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { RoomApi } from '../../engine/net/room-command.ts';
import { OnDeck, walkerOfPlayer } from '../../office/walk-arena.ts';
import type { GameWorld } from '../../engine/ecs/ecs.ts';
import type { LocalMotion } from '../../vehicles/client/boarding.ts';
import type { WaveEnemy } from '../../waves/waves.ts';
import type { ControlFocus } from '../../common/control-focus.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { GroundMotionTrack } from '../../creatures/ground-motion.ts';
import type { ServerClock } from '../../engine/net/server-clock.ts';
import type { SolidQuery } from '../../engine/physics/solid-query.ts';
import type { GameSound } from '../../sound/client/game-sound.ts';
import type { FleetView } from '../../vehicles/client/fleet-view.ts';
import type { MissileExhaust } from '../missile-exhaust.ts';
import type { LocalPlayer } from '../../player/local-player.ts';
import type { Untyped } from '../../common/types.ts';
import type { HeavyProjectile, HeavyWorld } from '../heavy-sim.ts';
import type { Launch } from '../ordnance.ts';
import type { MotionState } from '../../engine/net/network.ts';
import type { SnapshotVehicleRecord } from '../../common/room-snapshot.ts';
import type { ReloadVehicle } from './reload-hud.ts';
import { HEAVY } from '../armament.ts';
import { isKeyOf } from '../../engine/net/received.ts';
import { MAP } from '../../common/scale.ts';
import * as THREE from 'three/webgpu';
import { availableShell } from '../armament.ts';
import { baseWorld } from '../../office/base.ts';
import { createOrdnance } from '../ordnance.ts';
import { heavyInterval } from '../armament.ts';
import { heavyReadyAt } from './reload-hud.ts';
import { swarmFrame } from '../../waves/waves.ts';
import { pilotOf } from '../../player/pilot.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface HeavyWeaponsContext {
  readonly clientWorld: GameWorld;
  readonly SHELL_COLORS: {
    [key: string]: string;
  };
  readonly accept: (reply: unknown, force?: boolean) => void;
  readonly api: RoomApi;
  /** The office deck's arena, once received. */
  readonly baseArena: unknown;
  readonly canCapture: () => boolean;
  clockOffset: number;
  readonly controlFocus: ControlFocus;
  readonly currentRoster: () => WaveEnemy[];
  readonly detonateLocalMissile: (projectile: HeavyProjectile) => void;
  readonly displayedShots: () => (HeavyProjectile | Launch)[];
  readonly fleet: FleetView;
  readonly groundMotion: GroundMotionTrack;
  /** When each vehicle's gun last recoiled (performance.now ms). */
  readonly gunKicks: Map<string, number>;
  id: string;
  joined: boolean;
  readonly keys: Record<string, boolean>;
  readonly kickSeen: Set<unknown>;
  localKills: Set<number>;
  readonly localMotion: () => LocalMotion;
  readonly localPlayer: LocalPlayer;
  /** The player's own heavy projectiles in flight, by shot. */
  readonly localShots: Map<string, HeavyProjectile>;
  readonly makeBomb: () => THREE.Group<THREE.Object3DEventMap>;
  me: Untyped;
  readonly missileExhaust: MissileExhaust;
  readonly notify: (message: string, seconds?: number) => void;
  /** The model drawn for each heavy projectile in flight, by shot. */
  readonly ordnanceModels: Map<string, THREE.Object3D>;
  readonly predictedReadyAt: (vehicle: { id: string }, weapon: string) => number;
  readonly predictedReloads: Map<string, number>;
  readonly reloadKey: (vehicle: { id: string }, weapon: string) => string;
  readonly reloadNow: () => number;
  /** Where another player is now, from its motion track (or the state it reported). */
  readonly remoteMotion: (pilot: { id: string; state: object }) => MotionState;
  /** The rail of each helicopter's last rocket (-1 or 1). */
  readonly rocketSides: Map<string, number>;
  readonly scene: THREE.Scene<THREE.Object3DEventMap>;
  readonly serverClock: ServerClock;
  shotSequence: number;
  snap: RoomSnapshot | null;
  readonly solids: () => SolidQuery | null;
  readonly sound: GameSound;
  readonly updateLocalHeavy: () => void;
  readonly vel: THREE.Vector3;
  readonly weaponDirection: () => THREE.Vector3;
}

export function createHeavyWeapons(ctx: HeavyWeaponsContext) {
  function activeMissile() {
    for (const shot of ctx.localShots.values())
      if (shot.weapon === 'missile' && shot.vehicle === ctx.localPlayer.vehicle?.id) return shot;
    return ctx.snap?.ordnance?.find(
      (shot) => shot.weapon === 'missile' && shot.vehicle === ctx.localPlayer.vehicle?.id,
    );
  }
  function useHeliMissile() {
    const missile = activeMissile();
    if (!missile) return fireHeavy('missile');
    // Only its shooter detonates a missile, where it is now.
    if (ctx.localShots.get(missile.shot) === missile) ctx.detonateLocalMissile(missile);
  }
  function nextHeavyTime(vehicle: ReloadVehicle & { id: string }, weapon: string) {
    return heavyReadyAt(
      vehicle,
      weapon,
      ctx.snap?.balance?.fireRate ?? 1,
      ctx.predictedReadyAt(vehicle, weapon),
    );
  }
  function launchVehicle() {
    // The pose the shooter sees: its own aircraft, or the pilot's as displayed.
    const pilot = ctx.localPlayer.vehicle.seats?.find?.(
      (seat: { seat: string; pilot?: string | null }) => seat.seat === 'pilot',
    )?.pilot;
    const motion =
      ctx.localPlayer.seat === 'pilot'
        ? { p: ctx.me.position.toArray(), q: ctx.me.quaternion.toArray(), v: ctx.vel.toArray() }
        : pilot && pilot !== ctx.id
          ? ctx.remoteMotion(
              pilotOf(ctx.snap, pilot) || {
                id: pilot,
                state: ctx.localPlayer.vehicle.state,
              },
            )
          : ctx.localPlayer.vehicle.state;
    const side = -(ctx.rocketSides.get(ctx.localPlayer.vehicle.id) || -1);
    return {
      ...ctx.localPlayer.vehicle,
      state: {
        ...ctx.localPlayer.vehicle.state,
        p: [...motion.p],
        q: [...motion.q],
        v: [...motion.v],
      },
      rocketSide: side,
      proximity: ctx.localPlayer.mobileProximity,
    };
  }
  function launchLocal(projectile: HeavyProjectile) {
    projectile.bonus *= ctx.snap?.balance?.damage ?? 1;
    ctx.localShots.set(projectile.shot, projectile);
    return projectile;
  }
  function noteTankShot(vehicleId: string, shot: string, aim: number[], atMs: number) {
    if (ctx.kickSeen.has(shot)) return;
    ctx.kickSeen.add(shot);
    if (ctx.kickSeen.size > 400) ctx.kickSeen.delete(ctx.kickSeen.values().next().value);
    ctx.gunKicks.set(vehicleId, atMs);
    // A tank nobody drives is the server's (src/vehicles/server/ecs-host.ts): it applies the recoil itself.
    if (ctx.localPlayer.vehicle?.id === vehicleId && ctx.localPlayer.seat === 'pilot')
      ctx.fleet.kick(aim);
  }
  async function fireHeavy(weapon: string | null = null) {
    const snap = ctx.snap;
    if (
      !ctx.joined ||
      !snap ||
      ctx.localPlayer.respawnAt ||
      !ctx.localPlayer.vehicle ||
      !ctx.controlFocus.active ||
      !ctx.canCapture() ||
      (ctx.localPlayer.vehicle.type === 'helicopter' &&
        ctx.localPlayer.seat === 'pilot' &&
        ctx.keys.KeyC) ||
      (ctx.localPlayer.vehicle.type === 'tank' &&
        ctx.localPlayer.seat === 'cannon' &&
        ctx.keys.KeyC)
    )
      return;
    weapon ??=
      ctx.localPlayer.vehicle.type === 'flaktruck' && ctx.localPlayer.seat === 'cannon'
        ? 'proximity'
        : ctx.localPlayer.vehicle.type === 'tank' && ctx.localPlayer.seat === 'cannon'
          ? availableShell(ctx.localPlayer.vehicle.supplies.ammo, ctx.localPlayer.selectedShell)
          : ctx.localPlayer.seat === 'pilot'
            ? 'bomb'
            : null;
    if (
      !weapon ||
      !isKeyOf(HEAVY, weapon) ||
      (ctx.localPlayer.vehicle.supplies.ammo[weapon] || 0) < 1
    )
      return;
    if (ctx.reloadNow() < nextHeavyTime(ctx.localPlayer.vehicle, weapon)) return;
    if (weapon === 'missile' && activeMissile()) return;
    const state = ctx.localMotion(),
      shot = ctx.id + ':heavy:' + ++ctx.shotSequence,
      direction = ctx.weaponDirection().toArray(),
      occupation = pilotOf(snap, ctx.id)?.occupation,
      now = ctx.serverClock.now(performance.now()) ?? Date.now() + ctx.clockOffset;
    ctx.predictedReloads.set(
      ctx.reloadKey(ctx.localPlayer.vehicle, weapon),
      now +
        (heavyInterval(weapon, ctx.localPlayer.vehicle.type) * 1000) /
          (ctx.snap?.balance?.fireRate ?? 1),
    );
    const vehicle = launchVehicle();
    if (weapon === 'rocket') ctx.rocketSides.set(ctx.localPlayer.vehicle.id, vehicle.rocketSide);
    if (ctx.localPlayer.vehicle.type === 'tank' && ctx.localPlayer.seat === 'cannon')
      noteTankShot(ctx.localPlayer.vehicle.id, shot, direction, performance.now());
    const projectile = launchLocal(
      createOrdnance({
        shot,
        weapon,
        vehicle,
        shooter: ctx.id,
        direction,
        now,
        wave: snap.wave,
      }),
    );
    if (weapon === 'missile') projectile.occupation = occupation;
    ctx.localPlayer.vehicle.supplies.ammo[weapon] = Math.max(
      0,
      (ctx.localPlayer.vehicle.supplies.ammo[weapon] || 0) - 1,
    );
    ctx.sound.play(weapon === 'bomb' ? 'exit' : 'flak', ctx.me.position, { ref: 25 });
    try {
      ctx.accept(
        await ctx.api('heavy-fire', {
          id: ctx.id,
          vehicle: ctx.localPlayer.vehicle.id,
          occupation,
          state,
          weapon,
          proximity: ctx.localPlayer.mobileProximity,
          shot,
          direction,
        }),
      );
      ctx.localPlayer.selectedShell =
        availableShell(
          ctx.localPlayer.vehicle?.supplies?.ammo || {},
          ctx.localPlayer.selectedShell,
        ) || ctx.localPlayer.selectedShell;
    } catch (error) {
      // Refused (stock, cadence, seat): this shell never existed.
      ctx.localShots.delete(shot);
      ctx.notify((error as Error).message, 2);
    }
  }
  // What this shooter's browser sees, for its own shells.
  function heavyWorld(): HeavyWorld {
    const kills = new Set(ctx.snap?.kills || []);
    for (const localKill of ctx.localKills) kills.add(localKill);
    const roster = ctx.currentRoster(),
      cache = new Map<number, ReturnType<typeof swarmFrame>>();
    const pose = (v: SnapshotVehicleRecord) => {
      const pilot = v.seats.find((seat) => seat.seat === 'pilot')?.pilot;
      const motion =
        pilot === ctx.id && ctx.localPlayer.seat === 'pilot'
          ? { p: ctx.me.position.toArray(), q: ctx.me.quaternion.toArray() }
          : pilot
            ? ctx.remoteMotion(pilotOf(ctx.snap, pilot) || { id: pilot, state: v.state })
            : v.state;
      return { id: v.id, type: v.type, state: { p: motion.p, q: motion.q, hp: v.state.hp } };
    };
    const players: { id: string; p: number[] }[] = [];
    for (const p of ctx.snap?.pilots || []) {
      if (p.life !== 'alive' || p.vehicle_id) continue;
      if (p.mode === 'turret') {
        const station = ctx.snap?.equipment[p.state?.turret];
        if (station)
          players.push({ id: p.id, p: [station.x, station.y + MAP.metres(1), station.z] });
        continue;
      }
      const body = ctx.baseArena ? walkerOfPlayer(ctx.clientWorld, OnDeck, p.id) : undefined;
      if (!body) continue;
      const w = baseWorld(body);
      players.push({ id: p.id, p: [w.x, w.y + MAP.metres(0.9), w.z] });
    }
    return {
      // Boxes and props (their triangles once the decor world exists), in Rapier (solid-query.ts).
      solidSegment: (from, to) => ctx.solids()?.segment(from, to) ?? null,
      solidNearest: (point, radius) => ctx.solids()?.nearest(point, radius) ?? null,
      roster,
      killed: (index) => kills.has(index),
      frames: (time, projectile) => {
        if (ctx.snap?.phase !== 'combat' || projectile.wave !== ctx.snap.wave) return [];
        const at = Math.round(time / 50) * 50;
        if (!cache.has(at))
          cache.set(
            at,
            swarmFrame(roster, (at - ctx.snap.started) / 1000, ctx.groundMotion.sample(at)),
          );
        return cache.get(at)!;
      },
      vehicles: (ctx.snap?.vehicles || []).map(pose),
      players,
      equipment: ctx.snap?.equipment || [],
      guidance: (projectile) =>
        projectile.shooter === ctx.id &&
        ctx.localPlayer.vehicle?.id === projectile.vehicle &&
        ctx.localPlayer.seat === 'copilot' &&
        !ctx.localPlayer.respawnAt
          ? ctx.weaponDirection().toArray()
          : null,
      missileLost: (projectile) => {
        const v = ctx.snap?.vehicles.find((vehicle) => vehicle.id === projectile.vehicle);
        return !v || v.state.hp <= 0;
      },
    };
  }
  function updateOrdnance(deltaSeconds: number) {
    const active = new Set<string>();
    const exhaustPositions = new Map<string, THREE.Vector3>();
    ctx.updateLocalHeavy();
    for (const shot of ctx.displayedShots()) {
      active.add(shot.shot);
      let model = ctx.ordnanceModels.get(shot.shot);
      if (!model) {
        model =
          shot.weapon === 'bomb'
            ? ctx.makeBomb()
            : new THREE.Mesh(
                shot.weapon === 'ap'
                  ? new THREE.ConeGeometry(MAP.metres(0.22), MAP.metres(1.8), 8)
                  : new THREE.CylinderGeometry(
                      MAP.metres(0.16),
                      MAP.metres(0.32),
                      MAP.metres(1.2),
                      8,
                    ),
                new THREE.MeshBasicMaterial({
                  color: ctx.SHELL_COLORS[shot.weapon] || ctx.SHELL_COLORS.he,
                }),
              );
        if (shot.weapon === 'bomb') model.scale.setScalar(MAP.metres(0.8));
        model.userData.projectileSolid = false;
        ctx.scene.add(model);
        ctx.ordnanceModels.set(shot.shot, model);
        if (shot.weapon === 'rocket' || shot.weapon === 'missile')
          ctx.missileExhaust.attach(shot.shot, model, shot.weapon);
      }
      model.position.fromArray(shot.p);
      if (shot.weapon === 'rocket' || shot.weapon === 'missile')
        exhaustPositions.set(shot.shot, model.position);
      if (Math.hypot(...shot.v) > 1e-8)
        model.quaternion.setFromUnitVectors(
          shot.weapon === 'bomb' ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0),
          new THREE.Vector3().fromArray(shot.v).normalize(),
        );
    }
    ctx.missileExhaust.update(deltaSeconds, exhaustPositions);
    for (const [id, model] of ctx.ordnanceModels)
      if (!active.has(id)) {
        const hasExhaust = ctx.missileExhaust.emitters.has(id);
        ctx.missileExhaust.detach(id);
        ctx.scene.remove(model);
        model.traverse((part) => {
          if (hasExhaust && part !== model) return;
          const mesh = part as Partial<THREE.Mesh>;
          mesh.geometry?.dispose();
          (mesh.material as THREE.Material | undefined)?.dispose();
        });
        ctx.ordnanceModels.delete(id);
      }
  }
  return {
    activeMissile,
    useHeliMissile,
    nextHeavyTime,
    launchVehicle,
    launchLocal,
    noteTankShot,
    fireHeavy,
    heavyWorld,
    updateOrdnance,
  };
}
