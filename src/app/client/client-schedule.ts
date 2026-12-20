// The client's frame: its systems, in the order of PHASES (src/engine/ecs/ecs.ts), on the
// client's ECS world. They read the game through `FrameContext` (src/app/client/client.ts passes
// `game`). See docs/ecs.md.
import { showText } from '../../engine/dom-text.ts';
import type { FleetView } from '../../mechanics/vehicle/client/fleet.view.ts';
import { Schedule, type GameWorld, type System } from '../../engine/ecs/ecs.ts';
import { createFpsCounter } from '../../engine/render/fps-counter.ts';
import { drawFrame } from '../../engine/render/renderer.ts';
import { RenderInterpolation } from '../../engine/net/render-interpolation.ts';
import type { PurgatoryPost } from '../../mechanics/purgatory-queue/client/purgatory.frame.ts';
import type { VehicleFrame } from '../../mechanics/vehicle/client/vehicle.frame.ts';
import type { DeathSequence } from '../../mechanics/player/client/death-sequence.frame.ts';
import type { BaseWorld } from '../../mechanics/base/client/base-world.frame.ts';
import type { PilotStep } from '../../mechanics/vehicle/client/pilot.frame.ts';
import type { EnemyFrame } from '../../mechanics/swarm/client/enemy.frame.ts';
import type { HeavyWeapons } from '../../mechanics/heavy-gun/client/heavy-weapons.frame.ts';
import type { PurgatoryFrame } from '../../mechanics/purgatory-queue/client/purgatory.frame.ts';
import type { CombatFrame } from '../../mechanics/projectile/client/combat.frame.ts';
import type { Boarding } from '../../mechanics/seating/client/boarding.frame.ts';
import type { FireBullet } from '../../mechanics/machine-gun/client/gunfire.frame.ts';
import type { TopCursor } from '../../mechanics/builder/client/top-view.view.ts';
import type { PurgatoryScene } from '../../world/purgatory/client/purgatory-scene.view.ts';
import type { CombatEffects } from '../../mechanics/heavy-gun/client/combat-effects.view.ts';
import type { HoldZoom } from '../../mechanics/heavy-gun/fuse.input.ts';
import type { GunSalvos } from '../../mechanics/machine-gun/salvos.rules.ts';
import type { TracerPool } from '../../mechanics/machine-gun/tracers.view.ts';
import type { ControlFocus } from '../../common/control-focus.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { BloodEffects } from '../../mechanics/insect-hits/blood-effects.view.ts';
import type { FlyerBatch } from '../../catalog/client/flyer-batch.ts';
import type { HitEffects } from '../../mechanics/insect-hits/hit-effects.view.ts';
import type { MidgeBatch } from '../../elements/creatures/midge/client/midge-batch.view.ts';
import type { WalkerBatch } from '../../catalog/client/walker-batch.ts';
import type { GroundDefenseUI } from '../../mechanics/builder/client/build-tool.ui.ts';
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
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Engine } from '@babylonjs/core/Engines/engine.js';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { ColorValue } from '../../engine/render/materials.ts';
import {
  eulerRotation,
  lookAt,
  nodeData,
  orientationOf,
  worldPosition,
} from '../../engine/render/scene-nodes.ts';
import type { XYZ } from '../../common/types.ts';
import { VEHICLE_PROFILES } from '../../catalog/vehicles.ts';
import { animateRadar } from '../../catalog/client/service-stations.ts';
import { followMoving } from '../../mechanics/chase-camera/camera-follow.rules.ts';
import { formatDistance } from '../../common/units.ts';
import { formatSpeed } from '../../common/units.ts';
import { inSky } from '../../mechanics/base/sky-passage.rules.ts';
import { mouseCameraRotation } from '../../mechanics/flight/mouse-flight.rules.ts';
import { passageWhiteness } from '../../mechanics/base/sky-passage.rules.ts';
import { spreadDirection } from '../../mechanics/heavy-gun/blast.rules.ts';
import { topViewGroundPoint } from '../../mechanics/builder/client/top-view.view.ts';
import { topViewPose } from '../../mechanics/builder/client/top-view.view.ts';
import { vehicleMaxHP } from '../../catalog/vehicles.ts';
import { firesSalvos } from '../../mechanics/machine-gun/client/vehicle-guns.system.ts';
import { chaseCameraOf } from '../../mechanics/chase-camera/client/chase-camera.rules.ts';

/** What the client's systems read from the game. */
export interface FrameContext {
  /** The client's ECS world, which the schedule runs on. */
  readonly clientWorld: GameWorld;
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
    draw(deltaSeconds: number): void;
    stop(): void;
  };
  readonly bloodEffects: BloodEffects;
  readonly bullet: FireBullet;
  readonly camera: TargetCamera;
  readonly canCapture: () => boolean;
  readonly canvas: HTMLElement;
  readonly rearTopView: () => boolean;
  readonly combatEffects: CombatEffects;
  readonly controlFocus: ControlFocus;
  readonly crashEffects: CrashEffects;
  readonly drawRadar: () => void;
  readonly enemies: EnemyFrame['enemies'];
  readonly engineSmoke: EngineSmoke;
  readonly fleet: FleetView;
  readonly flushRapidImpacts: CombatFrame['flushRapidImpacts'];
  readonly flyerBatch: FlyerBatch;
  readonly followClear: (target: XYZ, wanted: XYZ, velocity: Vector3, deltaSeconds: number) => void;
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
  readonly insects: Map<number, TransformNode>;
  joined: boolean;
  readonly keys: Record<string, boolean>;
  readonly localPlayer: LocalPlayer;
  me: TransformNode;
  readonly midgeBatch: MidgeBatch;
  readonly mouseCameraQ: Quaternion;
  readonly mouseDirection: Vector3;
  msgUntil: number;
  readonly networkStatus: () => void;
  observationCamera: TargetCamera | null;
  readonly observedPurgatory: PurgatoryFrame['observedPurgatory'];
  readonly physicalPurgatory: PurgatoryFrame['physicalPurgatory'];
  readonly physics: PilotStep['physics'];
  readonly postSelection: SelectionOutline;
  /** When the last frame started (performance.now(), milliseconds). */
  lastFrameAt: number;
  readonly purgCamera: TargetCamera;
  readonly purgatory: PurgatoryScene;
  readonly renderDeliveries: () => void;
  readonly engine: Engine;
  readonly scene: Scene;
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
  readonly turrets: (TransformNode | null)[];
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
  readonly vehicleColor: () => ColorValue;
  readonly velocity: Vector3;
  readonly walkerBatch: WalkerBatch;
  readonly zoomScope: () => string | null;
}

/** What the client's systems receive besides the world and the frame time. */
export interface ClientTick {
  readonly game: FrameContext;
  /** When this frame started (performance.now(), milliseconds). */
  readonly now: number;
}
type ClientSystem = System<ClientTick>;

/** Fixed physics step of the vehicle this client drives (seconds). */
const PHYSICS_STEP_SECONDS = 1 / 120;

/** The player is a soul in the purgatory queue, seen from its own camera. */
const isDeadSoul = (game: FrameContext): boolean =>
  !!game.localPlayer.respawnAt && !!game.soulBody && !game.spectating;

/** The player drives or rides a vehicle and is alive. */
const isAboard = (game: FrameContext): boolean =>
  !!game.localPlayer.vehicle && !game.localPlayer.onFoot && !game.localPlayer.respawnAt;

// ------------------------------------------------------------------- input
const zoomLens: ClientSystem = (_world, _deltaSeconds, { game }) => {
  game.camera.fov = (game.holdZoom.fov(game.zoomScope()) * Math.PI) / 180;
};

const groundDefenseTool: ClientSystem = (_world, _deltaSeconds, { game }) => {
  game.groundDefenseUI.update();
  if (!game.localPlayer.respawnAt)
    for (const round of game.groundDefenseUI.turrets.takeShots())
      game.sentryShotVisual(round.id, round.target, undefined, true);
};

// The mouse turns the chase camera; the free look (C) springs back when released.
const mouseCamera: ClientSystem = (_world, deltaSeconds, { game }) => {
  if (!game.joined || !isAboard(game)) return;
  mouseCameraRotation(game.mouseDirection, game.mouseCameraQ, deltaSeconds);
  if (!game.keys.KeyC || !game.controlFocus.active) {
    game.freeLook.yaw *= Math.exp(-12 * deltaSeconds);
    game.freeLook.pitch *= Math.exp(-12 * deltaSeconds);
  }
};

// ------------------------------------------------------------------- simulate
// The salvo guns (helicopter, flak truck) fire the rounds queued by the trigger.
const salvoFire: ClientSystem = (_world, _deltaSeconds, { game, now }) => {
  const vehicle = game.localPlayer.vehicle;
  game.gunSalvos.update(
    !game.spectating &&
      game.canCapture() &&
      !!vehicle &&
      firesSalvos(game.fleet.entity(vehicle.id)) &&
      !game.localPlayer.respawnAt
      ? vehicle.id + ':' + game.localPlayer.seat
      : null,
    now,
    (index: number) => {
      game.bullet(
        worldPosition(nodeData(game.me).muzzles[index]),
        spreadDirection(
          new Vector3(0, 0, -1).applyRotationQuaternionInPlace(orientationOf(game.me)),
        ),
        game.vehicleColor(),
        true,
      );
    },
  );
};

// What the room's snapshots and the other players move: deliveries, insects, vehicles, shells.
const roomMotion: ClientSystem = (_world, deltaSeconds, { game }) => {
  if (!game.joined) return;
  game.renderDeliveries();
  game.enemies(Date.now());
  game.updateOthers(deltaSeconds);
  game.updateOrdnance(deltaSeconds);
};

const projectiles: ClientSystem = (_world, deltaSeconds, { game, now }) => {
  game.stepProjectiles(deltaSeconds);
  game.flushRapidImpacts(now);
};

const walkers: ClientSystem = (_world, deltaSeconds, { game, now }) => {
  if (game.joined) game.updateBaseWorld(deltaSeconds, now);
  game.updateFallingEnemies(deltaSeconds);
  game.updateDeathSequence(deltaSeconds);
};

// ------------------------------------------------------------------- physics
/**
 * The vehicle this client pilots, in fixed steps. It is shown between its last two steps
 * (src/engine/net/render-interpolation.ts): the screen's frames and the 120 Hz steps do not
 * line up, and the raw last step stutters.
 */
function createOwnVehiclePhysics(): ClientSystem {
  const shown = new RenderInterpolation();
  return (_world, deltaSeconds, { game }) => {
    if (!game.joined) return;
    const target = {
      read: () => [...game.me.position.asArray(), ...orientationOf(game.me).asArray()],
      write: (pose: number[]) => {
        game.me.position.set(pose[0], pose[1], pose[2]);
        orientationOf(game.me).set(pose[3], pose[4], pose[5], pose[6]);
      },
    };
    game.physicsBacklogSeconds += deltaSeconds;
    shown.restore(target);
    const smooth = isAboard(game) && game.localPlayer.seat === 'pilot';
    if (!smooth) shown.reset();
    while (game.physicsBacklogSeconds >= PHYSICS_STEP_SECONDS) {
      if (smooth) shown.step(target, () => game.physics(PHYSICS_STEP_SECONDS));
      else game.physics(PHYSICS_STEP_SECONDS);
      game.physicsBacklogSeconds -= PHYSICS_STEP_SECONDS;
    }
    if (smooth) shown.show(target, game.physicsBacklogSeconds / PHYSICS_STEP_SECONDS);
  };
}

const soulPhysics: ClientSystem = (_world, deltaSeconds, { game, now }) => {
  if (isDeadSoul(game)) game.physicalPurgatory(deltaSeconds, now);
};

// ------------------------------------------------------------------- sync
const selfPosition: ClientSystem = (_world, _deltaSeconds, { game }) => game.trackSelfPosition();

/** The pilot's camera: chase, vertical (Castor volant) or top (Castor) view; the lobby's outside a room. */
const pilotCamera: ClientSystem = (_world, deltaSeconds, { game, now }) => {
  if (!game.joined) {
    const lobbyBase = OFFICE_LAYOUT.base;
    game.camera.position.set(
      lobbyBase.originX + 0.15 + Math.sin(now * 0.00008) * 0.08,
      lobbyBase.deckY + 0.18,
      lobbyBase.originZ + 0.47,
    );
    lookAt(game.camera, {
      x: lobbyBase.originX,
      y: lobbyBase.deckY + 0.01,
      z: lobbyBase.originZ - 0.08,
    });
    for (const prop of nodeData(game.me).props as TransformNode[])
      eulerRotation(prop).z += deltaSeconds * 15;
    return;
  }
  const vehicle = game.localPlayer.vehicle;
  if (!vehicle || !isAboard(game)) return;
  const orbit = game.mouseCameraQ.multiply(
    Quaternion.RotationYawPitchRoll(game.freeLook.yaw, game.freeLook.pitch, 0),
  );
  if (game.airView()) return game.airViewCamera(deltaSeconds);
  if (game.rearTopView()) {
    const pose = topViewPose(game.me.position, game.localPlayer.topViewHeight);
    followMoving(
      game.camera.position,
      pose.eye,
      new Vector3(game.velocity.x, 0, game.velocity.z),
      10,
      deltaSeconds,
    );
    // The camera's up (from its last rotation) turns towards the view's.
    const up = Vector3.Lerp(
      game.camera.upVector,
      pose.up,
      1 - Math.exp(-10 * deltaSeconds),
    ).normalize();
    lookAt(game.camera, pose.target, up);
    // The light machine gun fires at the floor point under the cursor.
    const ground = topViewGroundPoint(
      game.camera,
      game.topCursor,
      game.me.position.y - VEHICLE_PROFILES[vehicle.type].gear,
    );
    if (ground) {
      ground.y += MAP.metres(0.5);
      const from = game.me.position.add(new Vector3(0, 2 * ACTOR_UNIT, 0));
      if (Vector3.DistanceSquared(ground, from) > 1e-10)
        game.mouseDirection.copyFrom(ground.subtract(from).normalize());
    }
    return;
  }
  const chase = chaseCameraOf(vehicle.type);
  const offset = new Vector3(0, chase.height, chase.distance)
    .scaleInPlace(ACTOR_UNIT)
    .applyRotationQuaternionInPlace(orbit);
  game.followClear(game.me.position, game.me.position.add(offset), game.velocity, deltaSeconds);
  lookAt(
    game.camera,
    game.me.position.add(
      new Vector3(0, 0, -60).scaleInPlace(ACTOR_UNIT).applyRotationQuaternionInPlace(orbit),
    ),
    new Vector3(0, 1, 0).applyRotationQuaternionInPlace(orbit),
  );
};

/** The crew's and the posts' panels and views (src/mechanics/vehicle/client/vehicle.frame.ts). */
const crewViews: ClientSystem = (_world, deltaSeconds, { game }) =>
  game.updateVehicles(deltaSeconds);

/** What the player aims at: a placement spot, a post of the purgatory. */
const aimed: ClientSystem = (_world, _deltaSeconds, { game }) => {
  game.updatePlacement();
  if (isDeadSoul(game)) game.updateAimedPurgatory();
};

// ------------------------------------------------------------------- render
const effects: ClientSystem = (_world, deltaSeconds, { game, now }) => {
  game.forecastScene.update(
    game.snap,
    game.groundDefenseUI.active && game.groundDefenseUI.enabled()
      ? game.groundDefenseUI.candidate
      : null,
    now,
  );
  game.hitEffects.update(deltaSeconds);
  game.bloodEffects.update(deltaSeconds);
  game.combatEffects.update(deltaSeconds);
  game.crashEffects.update(deltaSeconds, game.solids());
  if (game.joined) {
    game.engineSmoke.update(deltaSeconds);
    game.airRibbons.update(deltaSeconds, game.camera);
  } else {
    game.serviceZones.update([]);
    game.engineSmoke.clear();
    game.airRibbons.clear();
  }
  for (const model of game.turrets)
    if (model?.metadata?.dish) animateRadar(model, deltaSeconds, game.joined);
  game.updateDebugViews();
};

const hud: ClientSystem = (_world, _deltaSeconds, { game, now }) => {
  if (game.joined) {
    if (game.localPlayer.turret >= 0) {
      game.$('crosshair').classList.remove('hidden');
      game.$('crosshair').classList.remove('offscreen');
    }
    if (!game.localPlayer.respawnAt && now > game.msgUntil)
      showText(
        game.$('notice'),
        game.controlFocus.active ? '' : 'Curseur libre · Cliquez dans le décor pour reprendre',
      );
    game.updateAimHUD();
    showText(game.$('speed'), formatSpeed(game.velocity.length()));
    showText(game.$('alt'), formatDistance(game.me.position.y));
    showText(game.$('gas'), String(Math.round(game.localPlayer.gas * 100)));
    showText(game.$('health'), Math.max(0, Math.round(game.localPlayer.hp)) + ' PV');
    game.$('hpbar').style.width =
      (game.localPlayer.hp / vehicleMaxHP(game.localPlayer.vehicle?.type)) * 100 + '%';
    game.networkStatus();
    game.drawRadar();
    game.updateCountdown();
  }
  if (game.localPlayer.respawnAt) {
    game.$('mouseAim').classList.add('hidden');
    game.$('mouseHint').classList.add('hidden');
    game.canvas.classList.remove('mouseFlight');
  }
  game.updateContextHUD();
  game.updateTankReticle();
};

const instanceBatches: ClientSystem = (_world, _deltaSeconds, { game, now }) => {
  game.midgeBatch.flush(game.insects, now);
  game.walkerBatch.flush(game.insects);
  game.flyerBatch.flush(game.insects, now);
  game.tracerPool.flush();
};

/**
 * One world, one scene (src/mechanics/walking/arena-frame.rules.ts): the camera's altitude
 * chooses whether the office or Saint Pierre's sky is drawn (src/mechanics/base/sky-passage.rules.ts).
 */
function createDraw(): ClientSystem {
  return (_world, deltaSeconds, { game }) => {
    const dead = isDeadSoul(game);
    const view =
      game.spectating && game.observationCamera
        ? game.observationCamera
        : dead
          ? game.purgCamera
          : game.camera;
    const sky = game.joined && inSky(view.position.y);
    game.setSkyView(sky);
    // The queue's souls, Saint Pierre and the guard, seen from the sky by the living.
    if (sky && !dead) game.observedPurgatory(deltaSeconds);
    game.$('altitudeFog').style.opacity = String(
      game.joined && !dead ? passageWhiteness(view.position.y) : 0,
    );
    // Outline of the aimed post (src/mechanics/seating/post-highlight.view.ts): a soul's
    // purgatory post, or the living player's post in the office.
    if (dead) game.postSelection.color = game.aimedPurgatory ? SIGNAL_COLOR : null;
    else if (game.spectating || game.localPlayer.respawnAt) game.postSelection.color = null;
    game.postSelection.update(game.engine.getRenderHeight());
    game.scene.activeCamera = view;
    game.scene.render();
    game.appearancePicker.draw(deltaSeconds);
  };
}

const audio: ClientSystem = (_world, _deltaSeconds, { game }) => game.updateAudio();

/** The order of a client frame: one place to read it, like ROOM_SCHEDULE on the server. */
export function createClientSchedule(): Schedule<ClientTick> {
  return new Schedule<ClientTick>()
    .add('input', zoomLens)
    .add('input', groundDefenseTool)
    .add('input', mouseCamera)
    .add('simulate', salvoFire)
    .add('simulate', roomMotion)
    .add('simulate', projectiles)
    .add('simulate', walkers)
    .add('physics', createOwnVehiclePhysics())
    .add('physics', soulPhysics)
    .add('sync', selfPosition)
    .add('sync', pilotCamera)
    .add('sync', crewViews)
    .add('sync', aimed)
    .add('render', effects)
    .add('render', hud)
    .add('render', instanceBatches)
    .add('render', createDraw())
    .add('render', audio);
}

/** The browser's frame loop: each animation frame runs the client schedule once. */
export function createFrame(game: FrameContext) {
  const schedule = createClientSchedule();
  // Frames per second and the main thread's share of a 60 Hz frame, over the image.
  const fpsCounter = createFpsCounter(game.engine);
  function frame(now: number) {
    const started = performance.now();
    requestAnimationFrame(frame);
    game.frameIndex++;
    const deltaSeconds = Math.min(Math.max(0, (now - game.lastFrameAt) / 1000), 0.25);
    game.lastFrameAt = now;
    drawFrame(game.engine, () => {
      schedule.run(game.clientWorld, deltaSeconds, { game, now });
      fpsCounter.draw(deltaSeconds, (performance.now() - started) / 1000);
    });
  }
  return { frame };
}
