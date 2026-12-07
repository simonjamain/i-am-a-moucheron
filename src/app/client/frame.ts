// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import { createFpsCounter } from '../../engine/render/fps-counter.ts';
import { RenderInterpolation } from '../../engine/net/render-interpolation.ts';
import type { PurgatoryPost } from '../../mechanics/purgatory-queue/client/purgatory.frame.ts';
import type { VehicleFrame } from '../../vehicles/client/vehicle-frame.ts';
import type { DeathSequence } from '../../mechanics/player/client/death-sequence.frame.ts';
import type { BaseWorld } from '../../mechanics/base/client/base-world.frame.ts';
import type { PilotStep } from '../../mechanics/vehicle/client/pilot.frame.ts';
import type { EnemyFrame } from '../../mechanics/swarm/client/enemy.frame.ts';
import type { HeavyWeapons } from '../../mechanics/heavy-gun/client/heavy-weapons.frame.ts';
import type { PurgatoryFrame } from '../../mechanics/purgatory-queue/client/purgatory.frame.ts';
import type { CombatFrame } from '../../mechanics/projectile/client/combat.frame.ts';
import type { Boarding } from '../../mechanics/seating/client/boarding.frame.ts';
import type { FireBullet } from '../../mechanics/machine-gun/client/gunfire.frame.ts';
import type { TopCursor } from '../../elements/vehicles/castor/castor-top-view.view.ts';
import type { PurgatoryScene } from '../../world/purgatory/client/purgatory-scene.view.ts';
import type { CombatEffects } from '../../mechanics/heavy-gun/blast.rules.ts';
import type { HoldZoom } from '../../mechanics/heavy-gun/fuse.input.ts';
import type { GunSalvos } from '../../mechanics/machine-gun/salvos.rules.ts';
import type { TracerPool } from '../../mechanics/machine-gun/tracers.view.ts';
import type { ControlFocus } from '../../common/control-focus.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { BloodEffects } from '../../mechanics/insect-hits/blood-effects.view.ts';
import type { FlyerBatch } from '../../catalog/client/flyer-batch.ts';
import type { HitEffects } from '../../mechanics/insect-hits/insect-hits.rules.ts';
import type { MidgeBatch } from '../../elements/creatures/midge/client/midge-batch.view.ts';
import type { WalkerBatch } from '../../catalog/client/walker-batch.ts';
import type { GroundDefenseUI } from '../../defenses/client/ground-defense-ui.ts';
import type { ServiceZones } from '../../mechanics/supply-point/service-zones.view.ts';
import type { SolidQuery } from '../../engine/physics/solid-query.ts';
import type { AirRibbons } from '../../mechanics/flight/air-ribbons.view.ts';
import type { CrashEffects } from '../../mechanics/durability/crash-effects.view.ts';
import type { EngineSmoke } from '../../mechanics/durability/engine-smoke.view.ts';
import type { SelectionOutline } from '../../mechanics/seating/post-highlight.view.ts';
import type { WaveForecastScene } from '../../mechanics/waves/wave-forecast.view.ts';
import type { LocalPlayer } from '../../mechanics/player/local-player.components.ts';
import { ACTOR_UNIT } from '../../common/scale.ts';
import { MAP } from '../../common/scale.ts';
import { OFFICE_LAYOUT } from '../../world/office/office-layout.rules.ts';
import { SIGNAL_COLOR } from '../../mechanics/seating/post-highlight.view.ts';
import * as THREE from 'three/webgpu';
import { VEHICLES } from '../../catalog/vehicles.ts';
import { animateRadar } from '../../catalog/client/service-stations.ts';
import { followMoving } from '../../mechanics/chase-camera/camera-follow.rules.ts';
import { formatDistance } from '../../common/units.ts';
import { formatSpeed } from '../../common/units.ts';
import { inSky } from '../../mechanics/base/sky-passage.rules.ts';
import { mouseCameraRotation } from '../../mechanics/flight/mouse-flight.rules.ts';
import { passageWhiteness } from '../../mechanics/base/sky-passage.rules.ts';
import { spreadDirection } from '../../mechanics/heavy-gun/blast.rules.ts';
import { topViewGroundPoint } from '../../elements/vehicles/castor/castor-top-view.view.ts';
import { topViewPose } from '../../elements/vehicles/castor/castor-top-view.view.ts';
import { vehicleMaxHP } from '../../catalog/vehicles.ts';
import { firesSalvos } from '../../mechanics/machine-gun/client/vehicle-guns.system.ts';
import { chaseCameraOf } from '../../mechanics/chase-camera/client/chase-camera.rules.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface FrameContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  /** Frame time not yet simulated by the fixed 1/120 s physics steps. */
  physicsBacklogSeconds: number;
  // Connection and snapshots
  aimedPurgatory: PurgatoryPost | null;
  readonly airRibbons: AirRibbons;
  readonly airView: () => boolean;
  readonly airViewCamera: Boarding['airViewCamera'];
  readonly appearancePicker: {
    readonly value:
      'aviator' | 'cowboy' | 'frontier' | 'operator' | 'signaler' | 'sky-pilot' | 'sunny' | 'toby';
    readonly active: boolean;
    select: (id: unknown) => void;
    draw(renderer: THREE.WebGPURenderer | null | undefined, deltaSeconds: number): undefined;
    stop(): void;
  };
  readonly bloodEffects: BloodEffects;
  readonly bullet: FireBullet;
  readonly camera: THREE.PerspectiveCamera;
  readonly canCapture: () => boolean;
  readonly canvas: HTMLElement;
  readonly castorTopView: () => boolean;
  readonly combatEffects: CombatEffects;
  readonly controlFocus: ControlFocus;
  readonly crashEffects: CrashEffects;
  readonly drawRadar: () => void;
  readonly enemies: EnemyFrame['enemies'];
  readonly engineSmoke: EngineSmoke;
  readonly flushRapidImpacts: CombatFrame['flushRapidImpacts'];
  readonly flyerBatch: FlyerBatch;
  readonly followClear: (
    target: THREE.Vector3Like,
    wanted: THREE.Vector3Like,
    velocity: THREE.Vector3,
    deltaSeconds: number,
  ) => void;
  readonly forecastScene: WaveForecastScene;
  frameIndex: number;
  readonly freeLook: {
    yaw: number;
    pitch: number;
  };
  readonly groundDefenseUI: GroundDefenseUI;
  readonly gunSalvos: GunSalvos<unknown>;
  readonly hitEffects: HitEffects;
  readonly holdZoom: HoldZoom;
  readonly insects: Map<number, THREE.Object3D<THREE.Object3DEventMap>>;
  joined: boolean;
  readonly keys: Record<string, boolean>;
  readonly localPlayer: LocalPlayer;
  me: THREE.Object3D;
  readonly midgeBatch: MidgeBatch;
  readonly mouseCameraQ: THREE.Quaternion;
  readonly mouseDirection: THREE.Vector3;
  msgUntil: number;
  readonly networkStatus: () => void;
  observationCamera: THREE.PerspectiveCamera | null;
  readonly observedPurgatory: PurgatoryFrame['observedPurgatory'];
  readonly physicalPurgatory: PurgatoryFrame['physicalPurgatory'];
  readonly physics: PilotStep['physics'];
  readonly postSelection: SelectionOutline;
  /** When the last frame started (performance.now(), milliseconds). */
  lastFrameAt: number;
  readonly purgCamera: THREE.PerspectiveCamera;
  readonly purgatory: PurgatoryScene;
  readonly renderDeliveries: () => void;
  readonly renderer: THREE.WebGPURenderer;
  readonly scene: THREE.Scene<THREE.Object3DEventMap>;
  readonly sentryShotVisual: CombatFrame['sentryShotVisual'];
  readonly serviceZones: ServiceZones;
  readonly setSkyView: (on: boolean) => void;
  snap: RoomSnapshot | null;
  readonly solids: () => SolidQuery | null;
  soulBody: { x: number; z: number; vx: number; vz: number; face: number } | null;
  spectating: boolean;
  readonly stepProjectiles: CombatFrame['stepProjectiles'];
  readonly topCursor: TopCursor;
  readonly tracerPool: TracerPool;
  readonly trackSelfPosition: () => void;
  readonly turrets: (THREE.Object3D | null)[];
  readonly updateAimHUD: () => void;
  readonly updateAimedPurgatory: () => void;
  readonly updateAudio: () => void;
  readonly updateBaseWorld: BaseWorld['updateBaseWorld'];
  readonly updateContextHUD: () => void;
  readonly updateCountdown: () => void;
  readonly updateDeathSequence: DeathSequence['updateDeathSequence'];
  readonly updateDebugViews: () => void;
  readonly updateFallingEnemies: EnemyFrame['updateFallingEnemies'];
  readonly updateOrdnance: HeavyWeapons['updateOrdnance'];
  readonly updateOthers: VehicleFrame['updateOthers'];
  readonly updatePlacement: () => void;
  readonly updateTankReticle: () => void;
  readonly updateVehicles: VehicleFrame['updateVehicles'];
  readonly vehicleColor: () => THREE.Color;
  readonly velocity: THREE.Vector3;
  readonly walkerBatch: WalkerBatch;
  readonly zoomScope: () => string | null;
}

export function createFrame(ctx: FrameContext) {
  const meTarget = {
    read: () => [...ctx.me.position.toArray(), ...ctx.me.quaternion.toArray()],
    write: (pose: number[]) => {
      ctx.me.position.set(pose[0], pose[1], pose[2]);
      ctx.me.quaternion.set(pose[3], pose[4], pose[5], pose[6]);
    },
  };
  const fpsCounter = createFpsCounter(THREE);
  const meView = new RenderInterpolation();
  function frame(now: number) {
    requestAnimationFrame(frame);
    ctx.frameIndex++;
    const deltaSeconds = Math.min(Math.max(0, (now - ctx.lastFrameAt) / 1000), 0.25);
    ctx.lastFrameAt = now;
    const zoomFov = ctx.holdZoom.fov(ctx.zoomScope());
    if (ctx.camera.fov !== zoomFov) {
      ctx.camera.fov = zoomFov;
      ctx.camera.updateProjectionMatrix();
    }
    ctx.groundDefenseUI.update();
    if (!ctx.localPlayer.respawnAt)
      for (const round of ctx.groundDefenseUI.turrets.takeShots())
        ctx.sentryShotVisual(round.id, round.target, undefined, true);
    ctx.forecastScene.update(
      ctx.snap,
      ctx.groundDefenseUI.active && ctx.groundDefenseUI.enabled()
        ? ctx.groundDefenseUI.candidate
        : null,
      now,
    );
    ctx.hitEffects.update(deltaSeconds, ctx.camera);
    ctx.bloodEffects.update(deltaSeconds);
    ctx.combatEffects.update(deltaSeconds, ctx.camera);
    ctx.crashEffects.update(deltaSeconds, ctx.solids());
    if (ctx.joined) {
      ctx.renderDeliveries();
      ctx.enemies(Date.now());
      ctx.updateOthers(deltaSeconds);
      ctx.engineSmoke.update(deltaSeconds);
      ctx.airRibbons.update(deltaSeconds, ctx.camera);
      ctx.updateOrdnance(deltaSeconds);
      ctx.physicsBacklogSeconds += deltaSeconds;
      // The vehicle I drive is shown between its last two physics steps (src/engine/net/render-interpolation.ts):
      // the screen's frames and the 120 Hz steps do not line up, and the raw last step stutters.
      meView.restore(meTarget);
      const smooth =
        !!ctx.localPlayer.vehicle &&
        !ctx.localPlayer.onFoot &&
        !ctx.localPlayer.respawnAt &&
        ctx.localPlayer.seat === 'pilot';
      if (!smooth) meView.reset();
      while (ctx.physicsBacklogSeconds >= 1 / 120) {
        if (smooth) meView.step(meTarget, () => ctx.physics(1 / 120));
        else ctx.physics(1 / 120);
        ctx.physicsBacklogSeconds -= 1 / 120;
      }
      if (
        smooth &&
        !ctx.localPlayer.onFoot &&
        !ctx.localPlayer.respawnAt &&
        ctx.localPlayer.vehicle
      )
        meView.show(meTarget, ctx.physicsBacklogSeconds * 120);
      if (ctx.localPlayer.turret >= 0) {
        ctx.$('crosshair').classList.remove('hidden');
        ctx.$('crosshair').classList.remove('offscreen');
      }
      if (!ctx.localPlayer.respawnAt && now > ctx.msgUntil)
        ctx.$('notice').textContent = ctx.controlFocus.active
          ? ''
          : 'Curseur libre · Cliquez dans le décor pour reprendre';
      if (ctx.localPlayer.vehicle && !ctx.localPlayer.onFoot && !ctx.localPlayer.respawnAt) {
        const assisted = true;
        if (assisted)
          mouseCameraRotation(THREE, ctx.mouseDirection, ctx.mouseCameraQ, deltaSeconds);
        else if (ctx.controlFocus.active && !ctx.keys.KeyC) {
          ctx.mouseDirection.set(0, 0, -1).applyQuaternion(ctx.me.quaternion);
          ctx.mouseCameraQ.copy(ctx.me.quaternion);
        }
        if (!ctx.keys.KeyC || !ctx.controlFocus.active) {
          ctx.freeLook.yaw *= Math.exp(-12 * deltaSeconds);
          ctx.freeLook.pitch *= Math.exp(-12 * deltaSeconds);
        }
        const baseQ = assisted ? ctx.mouseCameraQ : ctx.me.quaternion;
        const orbit = baseQ
          .clone()
          .multiply(
            new THREE.Quaternion().setFromEuler(
              new THREE.Euler(ctx.freeLook.pitch, ctx.freeLook.yaw, 0, 'YXZ'),
            ),
          );
        if (ctx.airView()) ctx.airViewCamera(deltaSeconds);
        else if (ctx.castorTopView()) {
          const pose = topViewPose(THREE, ctx.me.position, ctx.localPlayer.topViewHeight);
          followMoving(
            ctx.camera.position,
            pose.eye,
            new THREE.Vector3(ctx.velocity.x, 0, ctx.velocity.z),
            10,
            deltaSeconds,
          );
          ctx.camera.up.lerp(pose.up, 1 - Math.exp(-10 * deltaSeconds)).normalize();
          ctx.camera.lookAt(pose.target);
          ctx.camera.updateMatrixWorld();
          // The light machine gun fires at the floor point under the cursor.
          const ground = topViewGroundPoint(
            THREE,
            ctx.camera,
            ctx.topCursor,
            ctx.me.position.y - VEHICLES.castor.gear,
          );
          if (ground) {
            ground.y += MAP.metres(0.5);
            const from = ctx.me.position.clone().add(new THREE.Vector3(0, 2 * ACTOR_UNIT, 0));
            if (ground.distanceToSquared(from) > 1e-10)
              ctx.mouseDirection.copy(ground.sub(from).normalize());
          }
        } else {
          const chase = chaseCameraOf(ctx.localPlayer.vehicle?.type);
          const offset = new THREE.Vector3(0, chase.height, chase.distance)
            .multiplyScalar(ACTOR_UNIT)
            .applyQuaternion(orbit);
          ctx.followClear(
            ctx.me.position,
            ctx.me.position.clone().add(offset),
            ctx.velocity,
            deltaSeconds,
          );
          ctx.camera.up.set(0, 1, 0).applyQuaternion(orbit);
          ctx.camera.lookAt(
            ctx.me.position
              .clone()
              .add(new THREE.Vector3(0, 0, -60).multiplyScalar(ACTOR_UNIT).applyQuaternion(orbit)),
          );
        }
      }
      ctx.updateAimHUD();
      ctx.$('speed').textContent = formatSpeed(ctx.velocity.length());
      ctx.$('alt').textContent = formatDistance(ctx.me.position.y);
      ctx.$('gas').textContent = String(Math.round(ctx.localPlayer.gas * 100));
      ctx.$('health').textContent = Math.max(0, Math.round(ctx.localPlayer.hp)) + ' PV';
      ctx.$('hpbar').style.width =
        (ctx.localPlayer.hp / vehicleMaxHP(ctx.localPlayer.vehicle?.type)) * 100 + '%';
      ctx.networkStatus();
      ctx.drawRadar();
      ctx.updateCountdown();
    } else {
      ctx.$('altitudeFog').style.opacity = '0';
      ctx.serviceZones.update([]);
      ctx.engineSmoke.clear();
      ctx.airRibbons.clear();
      const lobbyBase = OFFICE_LAYOUT.base;
      ctx.camera.position.set(
        lobbyBase.originX + 0.15 + Math.sin(now * 0.00008) * 0.08,
        lobbyBase.deckY + 0.18,
        lobbyBase.originZ + 0.47,
      );
      ctx.camera.lookAt(lobbyBase.originX, lobbyBase.deckY + 0.01, lobbyBase.originZ - 0.08);
      ctx.me.userData.prop.rotation.z += deltaSeconds * 15;
    }
    ctx.stepProjectiles(deltaSeconds);
    ctx.flushRapidImpacts(now);
    if (ctx.localPlayer.respawnAt) {
      ctx.$('mouseAim').classList.add('hidden');
      ctx.$('mouseHint').classList.add('hidden');
      ctx.canvas.classList.remove('mouseFlight');
    }
    if (ctx.joined) ctx.updateBaseWorld(deltaSeconds, now);
    ctx.updateVehicles(deltaSeconds);
    ctx.updatePlacement();
    ctx.updateDebugViews();
    for (const model of ctx.turrets)
      if (model?.userData.dish) animateRadar(model, deltaSeconds, ctx.joined);
    ctx.updateFallingEnemies(deltaSeconds);
    ctx.updateContextHUD();
    ctx.midgeBatch.flush(ctx.insects, now);
    ctx.walkerBatch.flush(ctx.insects);
    ctx.flyerBatch.flush(ctx.insects, now);
    ctx.tracerPool.flush();
    // One world, one scene (src/mechanics/walking/arena-frame.rules.ts): the camera's altitude chooses whether
    // the office or Saint Pierre's sky is drawn (src/mechanics/base/sky-passage.rules.ts).
    ctx.trackSelfPosition();
    ctx.updateDeathSequence(deltaSeconds);
    const dead = !!ctx.localPlayer.respawnAt && !!ctx.soulBody && !ctx.spectating;
    if (dead) {
      ctx.physicalPurgatory(deltaSeconds, now);
      ctx.updateAimedPurgatory();
    }
    const view =
      ctx.spectating && ctx.observationCamera
        ? ctx.observationCamera
        : dead
          ? ctx.purgCamera
          : ctx.camera;
    const sky = ctx.joined && inSky(view.position.y);
    ctx.setSkyView(sky);
    // The queue's souls, Saint Pierre and the guard, seen from the sky by the living.
    if (sky && !dead) ctx.observedPurgatory(deltaSeconds);
    ctx.$('altitudeFog').style.opacity = String(
      ctx.joined && !dead ? passageWhiteness(view.position.y) : 0,
    );
    if (sky) ctx.purgatory.prerender(ctx.renderer, view);
    ctx.renderer.render(ctx.scene, view);
    if (dead) {
      ctx.postSelection.color = ctx.aimedPurgatory ? SIGNAL_COLOR : null;
      ctx.postSelection.render(ctx.scene, view);
    }
    ctx.appearancePicker.draw(ctx.renderer, deltaSeconds);
    // Outline of the aimed post, over the office frame only (src/mechanics/seating/post-highlight.view.ts).
    if (!ctx.spectating && !ctx.localPlayer.respawnAt)
      ctx.postSelection.render(ctx.scene, ctx.camera);
    fpsCounter.draw(ctx.renderer, deltaSeconds);
    ctx.updateAudio();
    ctx.gunSalvos.update(
      !ctx.spectating &&
        ctx.canCapture() &&
        !!ctx.localPlayer.vehicle &&
        firesSalvos(ctx.localPlayer.vehicle.type) &&
        !ctx.localPlayer.respawnAt
        ? ctx.localPlayer.vehicle.id + ':' + ctx.localPlayer.seat
        : null,
      now,
      (index: number) => {
        const node = ctx.me.userData.muzzles[index];
        ctx.me.updateWorldMatrix(true, true);
        ctx.bullet(
          node.getWorldPosition(new THREE.Vector3()),
          spreadDirection(THREE, new THREE.Vector3(0, 0, -1).applyQuaternion(ctx.me.quaternion)),
          ctx.vehicleColor(),
          true,
        );
      },
    );
    ctx.updateTankReticle();
  }
  return { frame };
}
