// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import { MissileExhaust } from '../missile-exhaust.view.ts';
import type { RoomApi } from '../../../engine/net/room-command.ts';
import { OnDeck, walkerOfPlayer } from '../../walking/walk-arena.components.ts';
import type { GameWorld } from '../../../engine/ecs/ecs.ts';
import type { LocalMotion } from '../../seating/client/boarding.frame.ts';
import type { WaveEnemy } from '../../waves/waves.rules.ts';
import type { ControlFocus } from '../../../common/control-focus.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { GroundMotionTrack } from '../../ground-walk/ground-motion.rules.ts';
import type { ServerClock } from '../../../engine/net/server-clock.ts';
import type { SolidQuery } from '../../../engine/physics/solid-query.ts';
import type { GameSound } from '../../sound/client/game-sound.sound.ts';
import type { FleetView } from '../../vehicle/client/fleet.view.ts';
import type { LocalPlayer } from '../../player/local-player.components.ts';
import type { HeavyProjectile, HeavyWorld } from '../heavy-sim.system.ts';
import type { Launch, OrdnanceVehicle } from '../ordnance.components.ts';
import { HeavyGun } from '../heavy-gun.components.ts';
import type { MotionState } from '../../../engine/net/network.ts';
import type { VehicleRecord } from '../../vehicle/room-vehicle.components.ts';
import type { ReloadVehicle } from '../../magazine/client/reload.hud.ts';
import { HEAVY } from '../../magazine/armament.rules.ts';
import { isKeyOf } from '../../../engine/net/received.ts';
import { FLAK, MAP } from '../../../common/scale.ts';
import { fuseRange } from '../blast.rules.ts';
import { heavyLane } from '../../magazine/client/reload.hud.ts';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { unlitMaterial } from '../../../engine/render/materials.ts';
import { nodeData, orientationOf } from '../../../engine/render/scene-nodes.ts';
import { availableShell, triggerMagazine } from '../../magazine/armament.rules.ts';
import { crewPostOf } from '../../turret/client/crew-posts.rules.ts';
import { VEHICLE_PROFILES, isRotorcraft, vehicleMagazines } from '../../../catalog/vehicles.ts';
import { baseWorld } from '../../base/base.rules.ts';
import { createOrdnance } from '../ordnance.components.ts';
import { heavyInterval } from '../../magazine/armament.rules.ts';
import { heavyReadyAt } from '../../magazine/client/reload.hud.ts';
import { swarmFrame } from '../../waves/waves.rules.ts';
import { pilotOf } from '../../player/pilot.components.ts';
import { PROJECTILES } from '../../projectile/projectiles.rules.ts';

// Neutral shell colours by weapon, identical for every player (issue #106).
const SHELL_COLORS = Object.fromEntries(
  Object.entries(PROJECTILES).flatMap(([name, projectile]) =>
    projectile.color ? [[name, projectile.color]] : [],
  ),
);

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface HeavyWeaponsContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly clientWorld: GameWorld;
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
  id: string;
  joined: boolean;
  readonly keys: Record<string, boolean>;
  localKills: Set<number>;
  readonly localMotion: () => LocalMotion;
  readonly localPlayer: LocalPlayer;
  readonly makeBomb: () => TransformNode;
  me: TransformNode;
  readonly notify: (message: string, seconds?: number) => void;
  /** Where another player is now, from its motion track (or the state it reported). */
  readonly remoteMotion: (pilot: { id: string; state: object }) => MotionState;
  readonly scene: Scene;
  readonly serverClock: ServerClock;
  shotSequence: number;
  snap: RoomSnapshot | null;
  readonly solids: () => SolidQuery | null;
  readonly sound: GameSound;
  readonly updateLocalHeavy: () => void;
  readonly velocity: Vector3;
  readonly weaponDirection: () => Vector3;
}

export function createHeavyWeapons(ctx: HeavyWeaponsContext) {
  /** The player's own heavy projectiles in flight, by shot. */
  const localShots = new Map<string, HeavyProjectile>();
  // Reloads predicted here from this player's own shots, before the server confirms them.
  const predictedReloads = new Map<string, number>();
  const reloadKey = (vehicle: { id: string }, weapon: string) =>
    vehicle.id + ':' + heavyLane(weapon);
  const reloadNow = () => ctx.serverClock.now(performance.now()) ?? Date.now() + ctx.clockOffset;
  const predictedReadyAt = (vehicle: { id: string }, weapon: string) =>
    predictedReloads.get(reloadKey(vehicle, weapon)) || 0;
  // Main-gun recoil: seen on every client from the shell's launch record, felt by the machine
  // that simulates the hull (its driver, or the room host when nobody drives).
  /** When each vehicle's gun last recoiled (performance.now ms). */
  const gunKicks = new Map<string, number>(),
    kickSeen = new Set<unknown>();
  // The flak's fuse distance, on the page's buttons.
  ctx.$('fuseMinus').onclick = () =>
    (ctx.localPlayer.flakRange = fuseRange(ctx.localPlayer.flakRange - FLAK.step));
  ctx.$('fusePlus').onclick = () =>
    (ctx.localPlayer.flakRange = fuseRange(ctx.localPlayer.flakRange + FLAK.step));
  const missileExhaust = new MissileExhaust(ctx.scene);
  // Heavy weapons are simulated by their shooter (src/mechanics/heavy-gun/heavy-sim.system.ts): the shell
  // leaves the displayed muzzle at once, flies and collides in this browser, and
  // its impact (damage included, friends too) is reported to the server, which
  // only debits ammunition and cadence and informs the other players.
  const rocketSides = new Map<string, number>();
  const ordnanceModels = new Map<string, TransformNode>();
  // One hidden shell per weapon, copied for each flying shell (geometry and material shared).
  const shellTemplates = new Map<string, Mesh>();
  function shellModel(weapon: string): TransformNode {
    let template = shellTemplates.get(weapon);
    if (!template) {
      template = CreateCylinder(
        'shell-' + weapon,
        weapon === 'ap'
          ? { diameterTop: 0, diameterBottom: MAP.metres(0.44), height: MAP.metres(1.8) }
          : {
              diameterTop: MAP.metres(0.32),
              diameterBottom: MAP.metres(0.64),
              height: MAP.metres(1.2),
            },
        ctx.scene,
      );
      template.material = unlitMaterial(ctx.scene, 'shell-' + weapon, {
        color: SHELL_COLORS[weapon] || SHELL_COLORS.he,
      });
      template.setEnabled(false);
      shellTemplates.set(weapon, template);
    }
    const shell = template.clone('shell', null, true, false);
    shell.setEnabled(true);
    return shell;
  }
  function activeMissile() {
    for (const shot of localShots.values())
      if (shot.weapon === 'missile' && shot.vehicle === ctx.localPlayer.vehicle?.id) return shot;
    return ctx.snap?.ordnance?.find(
      (shot) => shot.weapon === 'missile' && shot.vehicle === ctx.localPlayer.vehicle?.id,
    );
  }
  function useHeliMissile() {
    const missile = activeMissile();
    if (!missile) return fireHeavy('missile');
    // Only its shooter detonates a missile, where it is now.
    if (localShots.get(missile.shot) === missile) ctx.detonateLocalMissile(missile);
  }
  function nextHeavyTime(vehicle: ReloadVehicle & { id: string; type: string }, weapon: string) {
    return heavyReadyAt(
      vehicle,
      vehicleMagazines(vehicle.type),
      weapon,
      ctx.snap?.balance?.fireRate ?? 1,
      predictedReadyAt(vehicle, weapon),
    );
  }
  function launchVehicle(aircraft: VehicleRecord): OrdnanceVehicle & { rocketSide: number } {
    // The pose the shooter sees: its own aircraft, or the pilot's as displayed.
    const pilot = aircraft.seats?.find?.(
      (seat: { seat: string; pilot?: string | null }) => seat.seat === 'pilot',
    )?.pilot;
    const motion =
      ctx.localPlayer.seat === 'pilot'
        ? {
            p: ctx.me.position.asArray(),
            q: orientationOf(ctx.me).asArray(),
            v: ctx.velocity.asArray(),
          }
        : pilot && pilot !== ctx.id
          ? ctx.remoteMotion(
              pilotOf(ctx.snap, pilot) || {
                id: pilot,
                state: aircraft.state,
              },
            )
          : aircraft.state;
    const side = -(rocketSides.get(aircraft.id) || -1),
      entity = ctx.fleet.entity(aircraft.id);
    return {
      ...aircraft,
      magazines: vehicleMagazines(aircraft.type),
      heavyGun: entity === undefined ? undefined : HeavyGun.get(entity),
      state: {
        ...aircraft.state,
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
    localShots.set(projectile.shot, projectile);
    return projectile;
  }
  function noteTankShot(vehicleId: string, shot: string, aim: number[], atMs: number) {
    if (kickSeen.has(shot)) return;
    kickSeen.add(shot);
    if (kickSeen.size > 400) kickSeen.delete(kickSeen.values().next().value);
    gunKicks.set(vehicleId, atMs);
    // A tank nobody drives is the server's (src/mechanics/vehicle/server/parked-vehicles.system.ts): it applies the recoil itself.
    if (ctx.localPlayer.vehicle?.id === vehicleId && ctx.localPlayer.seat === 'pilot')
      ctx.fleet.kick(aim);
  }
  async function fireHeavy(weapon: string | null = null) {
    const snap = ctx.snap;
    const aircraft = ctx.localPlayer.vehicle,
      seat = ctx.localPlayer.seat ?? '',
      post = crewPostOf(ctx.localPlayer);
    if (
      !ctx.joined ||
      !snap ||
      ctx.localPlayer.respawnAt ||
      !aircraft ||
      !ctx.controlFocus.active ||
      !ctx.canCapture() ||
      // C holds the scope's observation, or the rotorcraft pilot's free look.
      (ctx.keys.KeyC && (post?.observe || (seat === 'pilot' && isRotorcraft(aircraft.type))))
    )
      return;
    // Unnamed, the weapon is the heavy gun's shell, or the pilot's bombs.
    weapon ??= post?.shells
      ? availableShell(aircraft.supplies.ammo, ctx.localPlayer.selectedShell)
      : post?.heavyGun
        ? triggerMagazine(vehicleMagazines(aircraft.type), seat) || null
        : seat === 'pilot'
          ? 'bomb'
          : null;
    if (!weapon || !isKeyOf(HEAVY, weapon) || (aircraft.supplies.ammo[weapon] || 0) < 1) return;
    if (reloadNow() < nextHeavyTime(aircraft, weapon)) return;
    if (weapon === 'missile' && activeMissile()) return;
    const state = ctx.localMotion(),
      shot = ctx.id + ':heavy:' + ++ctx.shotSequence,
      direction = ctx.weaponDirection().asArray(),
      occupation = pilotOf(snap, ctx.id)?.occupation,
      now = ctx.serverClock.now(performance.now()) ?? Date.now() + ctx.clockOffset;
    predictedReloads.set(
      reloadKey(aircraft, weapon),
      now +
        (heavyInterval(weapon, vehicleMagazines(aircraft.type)) * 1000) /
          (ctx.snap?.balance?.fireRate ?? 1),
    );
    const vehicle = launchVehicle(aircraft);
    if (weapon === 'rocket') rocketSides.set(aircraft.id, vehicle.rocketSide);
    if (post?.shells) noteTankShot(aircraft.id, shot, direction, performance.now());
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
    aircraft.supplies.ammo[weapon] = Math.max(0, (aircraft.supplies.ammo[weapon] || 0) - 1);
    ctx.sound.play(weapon === 'bomb' ? 'exit' : 'flak', ctx.me.position, { ref: 25 });
    try {
      ctx.accept(
        await ctx.api('heavy-fire', {
          id: ctx.id,
          vehicle: aircraft.id,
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
      localShots.delete(shot);
      ctx.notify((error as Error).message, 2);
    }
  }
  // What this shooter's browser sees, for its own shells.
  function heavyWorld(): HeavyWorld {
    const kills = new Set(ctx.snap?.kills || []);
    for (const localKill of ctx.localKills) kills.add(localKill);
    const roster = ctx.currentRoster(),
      cache = new Map<number, ReturnType<typeof swarmFrame>>();
    const pose = (vehicle: VehicleRecord) => {
      const pilot = vehicle.seats.find((seat) => seat.seat === 'pilot')?.pilot;
      const motion =
        pilot === ctx.id && ctx.localPlayer.seat === 'pilot'
          ? { p: ctx.me.position.asArray(), q: orientationOf(ctx.me).asArray() }
          : pilot
            ? ctx.remoteMotion(pilotOf(ctx.snap, pilot) || { id: pilot, state: vehicle.state })
            : vehicle.state;
      return {
        id: vehicle.id,
        type: vehicle.type,
        span: VEHICLE_PROFILES[vehicle.type].span,
        state: { p: motion.p, q: motion.q, hp: vehicle.state.hp },
      };
    };
    const players: { id: string; p: number[] }[] = [];
    for (const pilot of ctx.snap?.pilots || []) {
      if (pilot.life !== 'alive' || pilot.vehicle_id) continue;
      if (pilot.mode === 'turret') {
        const station = ctx.snap?.equipment[pilot.state?.turret];
        if (station)
          players.push({ id: pilot.id, p: [station.x, station.y + MAP.metres(1), station.z] });
        continue;
      }
      const body = ctx.baseArena ? walkerOfPlayer(ctx.clientWorld, OnDeck, pilot.id) : undefined;
      if (!body) continue;
      const position = baseWorld(body);
      players.push({ id: pilot.id, p: [position.x, position.y + MAP.metres(0.9), position.z] });
    }
    return {
      // Boxes and props (their triangles once the decor world exists), in Havok (solid-query.ts).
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
          ? ctx.weaponDirection().asArray()
          : null,
      missileLost: (projectile) => {
        const launcher = ctx.snap?.vehicles.find((vehicle) => vehicle.id === projectile.vehicle);
        return !launcher || launcher.state.hp <= 0;
      },
    };
  }
  function updateOrdnance(deltaSeconds: number) {
    const active = new Set<string>();
    const exhaustPositions = new Map<string, Vector3>();
    ctx.updateLocalHeavy();
    for (const shot of ctx.displayedShots()) {
      active.add(shot.shot);
      let model = ordnanceModels.get(shot.shot);
      if (!model) {
        model = shot.weapon === 'bomb' ? ctx.makeBomb() : shellModel(shot.weapon);
        if (shot.weapon === 'bomb') model.scaling.setAll(MAP.metres(0.8));
        nodeData(model).projectileSolid = false;
        ordnanceModels.set(shot.shot, model);
        if (shot.weapon === 'rocket' || shot.weapon === 'missile')
          missileExhaust.attach(shot.shot, model, shot.weapon);
      }
      Vector3.FromArrayToRef(shot.p, 0, model.position);
      if (shot.weapon === 'rocket' || shot.weapon === 'missile')
        exhaustPositions.set(shot.shot, model.position);
      if (Math.hypot(...shot.v) > 1e-8)
        Quaternion.FromUnitVectorsToRef(
          shot.weapon === 'bomb' ? new Vector3(0, 0, -1) : Vector3.UpReadOnly,
          Vector3.FromArray(shot.v).normalize(),
          orientationOf(model),
        );
    }
    missileExhaust.update(deltaSeconds, exhaustPositions);
    for (const [id, model] of ordnanceModels)
      if (!active.has(id)) {
        missileExhaust.detach(id);
        // Shared geometry and materials stay with their templates.
        model.dispose(false, false);
        ordnanceModels.delete(id);
      }
  }
  return {
    localShots,
    predictedReloads,
    reloadNow,
    predictedReadyAt,
    gunKicks,
    kickSeen,
    activeMissile,
    useHeliMissile,
    nextHeavyTime,
    launchLocal,
    noteTankShot,
    fireHeavy,
    heavyWorld,
    updateOrdnance,
  };
}

/** The functions this module gives the game. */
export type HeavyWeapons = ReturnType<typeof createHeavyWeapons>;
