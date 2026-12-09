// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { Boarding } from '../../seating/client/boarding.frame.ts';
import type { ObservationRealm } from '../../player/client/life.frame.ts';
import type { Arena } from '../../walking/walk-arena.components.ts';
import { InPurgatory, walkersOf } from '../../walking/walk-arena.components.ts';
import type { GameWorld } from '../../../engine/ecs/ecs.ts';
import type { VehicleMotion } from '../../vehicle/room-vehicle.components.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { XYZ } from '../../../common/types.ts';
import type { GroundDefenseUI } from '../../builder/client/build-tool.ui.ts';
import type { AirRibbons } from '../../flight/air-ribbons.view.ts';
import type { FleetView } from '../../vehicle/client/fleet.view.ts';
import type { GameSound } from './game-sound.sound.ts';
import type { LocalPlayer } from '../../player/local-player.components.ts';
import { ACTOR_UNIT } from '../../../common/scale.ts';
import { MAP } from '../../../common/scale.ts';
import { PURGATORY_FRAME } from '../../walking/arena-frame.rules.ts';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { orientationOf } from '../../../engine/render/scene-nodes.ts';
import { VEHICLES, VEHICLE_PROFILES, isRotorcraft } from '../../../catalog/vehicles.ts';
import { diveIntensity } from '../../heavy-gun/blast.rules.ts';
import { swarmAudioGroups } from './swarm.sound.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface AudioFrameContext {
  readonly clientWorld: GameWorld;
  activeSwarmAudioKeys: Set<string>;
  // Paper, signature and transfers
  readonly airRibbons: AirRibbons;
  readonly camera: TargetCamera;
  clockOffset: number;
  readonly fleet: FleetView;
  readonly groundDefenseUI: GroundDefenseUI;
  readonly insects: Map<number, TransformNode>;
  joined: boolean;
  lastCountdownTick: number | null;
  lastSwarmAudioAt: number;
  readonly vehicleMotion: () => VehicleMotion | null;
  readonly localPlayer: LocalPlayer;
  me: TransformNode;
  observationRealm: ObservationRealm;
  readonly purgCamera: TargetCamera;
  readonly purgWorld: (
    point: {
      x: number;
      z: number;
    },
    up?: number,
  ) => XYZ;
  readonly remainingFuel: Boarding['remainingFuel'];
  snap: RoomSnapshot | null;
  soulArena: Arena | null;
  soulBody: { x: number; z: number; vx: number; vz: number; face: number } | null;
  readonly sound: GameSound;
  spectating: boolean;
}

export function createAudioFrame(ctx: AudioFrameContext) {
  function updateAudio() {
    if (!ctx.joined) return;
    const purg = ctx.spectating ? ctx.observationRealm !== 'office' : !!ctx.localPlayer.respawnAt,
      activeCamera = purg ? ctx.purgCamera : ctx.camera,
      sceneName = purg ? 'purgatory' : 'flight',
      changed = ctx.sound.scene !== sceneName;
    ctx.sound.distanceScale = purg ? PURGATORY_FRAME.unit : ACTOR_UNIT;
    ctx.sound.setScene(sceneName);
    const view = activeCamera.rotationQuaternion!;
    ctx.sound.listener(
      activeCamera.position,
      new Vector3(0, 0, -1).applyRotationQuaternionInPlace(view),
      new Vector3(0, 1, 0).applyRotationQuaternionInPlace(view),
    );
    if (changed) {
      const position = purg
        ? ctx.purgWorld({ x: ctx.soulBody?.x || 0, z: ctx.soulBody?.z || 4 }, 1.3)
        : ctx.me.position;
      ctx.sound.play('spawn', position, { ref: purg ? 8 : 16, level: 0.65 });
    }
    const keep = new Set<string>();
    if (!purg) {
      keep.add('office-ambience');
      ctx.sound.loop('office-ambience', 'ambience', { x: -2, y: 1.2, z: 1.1 }, { ref: 500 });
      const seconds =
        ctx.snap?.phase === 'prep' && ctx.snap.next_wave_at > 0
          ? Math.ceil((ctx.snap.next_wave_at - Date.now() - ctx.clockOffset) / 1000)
          : null;
      if (seconds !== null && seconds !== ctx.lastCountdownTick && seconds > 0 && seconds <= 3)
        ctx.sound.play('tick', ctx.camera.position, { ref: 8 });
      ctx.lastCountdownTick = seconds;
      if (
        ctx.localPlayer.vehicle &&
        ctx.localPlayer.vehicle.state.hp > 0 &&
        (ctx.localPlayer.seat === 'pilot'
          ? ctx.localPlayer.engine
          : ctx.localPlayer.vehicle.state.engine) &&
        ctx.remainingFuel() > 0
      ) {
        keep.add('engine-self');
        ctx.sound.loop('engine-self', 'engine', ctx.me.position, {
          rate:
            0.65 +
            (ctx.localPlayer.seat === 'pilot'
              ? ctx.localPlayer.gas
              : ctx.localPlayer.vehicle.state.gas || 0) *
              1.2,
          level:
            0.65 *
            (isRotorcraft(ctx.localPlayer.vehicle.type)
              ? (ctx.localPlayer.vehicle.state.rotorPower ?? 1)
              : 1),
          ref: 14,
          priority: 2,
        });
      }
      // Every crewed plane gets a logical engine loop; the voice manager keeps
      // the loudest ones real and the others virtual.
      const planes = [...ctx.fleet.models()].filter(
        ([key, model]) =>
          model.isEnabled() &&
          key !== ctx.localPlayer.vehicle?.id &&
          (ctx.snap?.vehicles.find((vehicle) => vehicle.id === key)?.seats.length ?? 0) > 0,
      );
      for (const [id, plane] of planes) {
        const vehicle = ctx.snap?.vehicles.find((vehicle) => vehicle.id === id);
        const fuel = vehicle?.supplies?.fuel;
        if (vehicle?.state.engine === 0 || (fuel !== undefined && fuel <= 0)) continue;
        const key = 'engine-' + id;
        keep.add(key);
        ctx.sound.loop(key, 'engine', plane.position, {
          rate:
            0.8 +
            Math.min(
              1.2,
              Vector3.FromArray(vehicle?.state.v || [0, 0, 0]).length() / MAP.metres(50),
            ),
          ref: 10,
        });
      }
      for (const vehicle of ctx.snap?.vehicles || []) {
        const model = ctx.fleet.modelOf(vehicle.id);
        if (!model?.isEnabled()) continue;
        const state =
            (ctx.localPlayer.vehicle?.id === vehicle.id &&
              ctx.localPlayer.seat === 'pilot' &&
              ctx.vehicleMotion()) ||
            vehicle.state,
          forward = new Vector3(0, 0, -1).applyRotationQuaternionInPlace(orientationOf(model)),
          speed = Vector3.FromArray(state.v).length() / MAP.ratio,
          intensity = diveIntensity(speed, forward.y, VEHICLES[vehicle.type].maxSpeed);
        if (VEHICLE_PROFILES[vehicle.type]?.diveSiren && vehicle.seats.length && intensity > 0.01) {
          const key = 'dive-' + vehicle.id;
          keep.add(key);
          ctx.sound.loop(key, 'dive', model.position, {
            rate: 0.7 + intensity * 0.8,
            level: intensity,
            ref: 22,
          });
        }
      }
      // Air rubbing along stalling wings: silent in normal flight, hissing as the stall nears.
      for (const vehicle of ctx.snap?.vehicles || []) {
        const flow = ctx.airRibbons.levels.get(vehicle.id),
          model = ctx.fleet.modelOf(vehicle.id);
        if (!flow || flow.level < 0.03 || !model?.isEnabled() || !vehicle.seats.length) continue;
        const own = ctx.localPlayer.vehicle?.id === vehicle.id;
        const key = 'airflow-' + vehicle.id;
        keep.add(key);
        ctx.sound.loop(key, 'airflow', own ? ctx.me.position : model.position, {
          rate: 0.8 + 0.5 * flow.level,
          level: flow.level ** 1.4,
          ref: own ? 14 : 10,
          ...(own ? { priority: 2 } : {}),
        });
      }
      // Stable audio regions for dense swarms: refresh positions/gain at 10 Hz.
      // Existing HRTF panners smooth motion between audio refreshes.
      const audioTime = performance.now();
      if (changed || audioTime - ctx.lastSwarmAudioAt >= 100) {
        ctx.lastSwarmAudioAt = audioTime;
        const sources = swarmAudioGroups(ctx.insects, activeCamera.position, {
          cellSize: MAP.metres(40),
          maxDistance: MAP.metres(1500),
          maxSources: 5,
          preferred: ctx.activeSwarmAudioKeys,
        });
        ctx.activeSwarmAudioKeys = new Set(sources.map((source) => source.key));
        for (const source of sources)
          ctx.sound.loop(source.key, 'insect', source.position, {
            ref: 20,
            level: source.level,
            rate: source.rate,
          });
      }
      for (const gun of ctx.groundDefenseUI.turrets.sounds(activeCamera.position)) {
        keep.add(gun.key);
        ctx.sound.loop(gun.key, gun.sound, gun.position, {
          rate: gun.rate,
          level: gun.level,
          ref: 10,
        });
      }
      for (const key of ctx.activeSwarmAudioKeys) keep.add(key);
    } else {
      ctx.activeSwarmAudioKeys.clear();
      ctx.lastSwarmAudioAt = -Infinity;
      const souls = ctx.soulArena ? walkersOf(ctx.clientWorld, InPurgatory) : [];
      for (const soul of souls.filter((body) => body.kind === 'enemy' && !body.gone)) {
        const key = 'soul-bug-' + soul.id;
        keep.add(key);
        ctx.sound.loop(key, 'insect', ctx.purgWorld(soul, 0.9), { ref: 5, level: 0.6, rate: 0.8 });
      }
    }
    ctx.sound.keep(keep);
  }
  return { updateAudio };
}
