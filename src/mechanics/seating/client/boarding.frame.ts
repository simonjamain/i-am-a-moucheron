import type { VehicleProfile } from '../../vehicle/vehicle-profile.components.ts';
import { seatName } from '../seat-names.rules.ts';
import type { AircraftFire } from '../../machine-gun/aircraft-fire.rules.ts';
import type { Arena } from '../../walking/walk-arena.components.ts';
import type { AimedPost } from '../../turret/client/post-aim.frame.ts';
import type { EquipmentStation } from '../../shop/shop.rules.ts';
import type { RoomApi } from '../../../engine/net/room-command.ts';
import type { GameWorld } from '../../../engine/ecs/ecs.ts';
import type { WalkBody } from '../../walking/walk-arena.components.ts';
import type { OwnBodyReport } from '../../walking/walk-arena.components.ts';
import type { GunSalvos } from '../../machine-gun/salvos.rules.ts';
import { InteractionTiming, type InteractionHandle } from '../../../common/interaction-timing.ts';
import { buildsFrom } from '../../../catalog/vehicles.ts';
import type { PostHighlight } from '../post-highlight.view.ts';
import type { ObservationRealm } from '../../player/client/life.frame.ts';
import type { XYZ } from '../../../common/types.ts';
import type { WorldPoint } from '../../base/sky-passage.rules.ts';
import type { VehicleRecord } from '../../vehicle/room-vehicle.components.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { GroundDefenseUI } from '../../builder/client/build-tool.ui.ts';
import type { UpgradeUI } from '../../auto-turret/client/upgrade.ui.ts';
import type { BedUI } from '../../bed/client/bed.ui.ts';
import type { SolidQuery } from '../../../engine/physics/solid-query.ts';
import type { createOffice } from '../../../world/office/office.view.ts';
import type { PlanarPoint } from '../../base/sky-passage.rules.ts';
import type { LocalPlayer } from '../../player/local-player.components.ts';
import type { CastorBuilder } from '../../builder/client/build-tool.ui.ts';
import { crewPostOf } from '../../turret/client/crew-posts.rules.ts';
import {
  VEHICLE_PROFILES,
  VEHICLES,
  isRotorcraft,
  vehicleMaxHP,
} from '../../../catalog/vehicles.ts';
// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import { ACTOR_UNIT } from '../../../common/scale.ts';
import { FLAK } from '../../../common/scale.ts';
import { FORTIFICATIONS } from '../../../catalog/fortifications.ts';
import { GROUND_VIEW_PITCH } from '../../walking/personal-aim.rules.ts';
import { MAP } from '../../../common/scale.ts';
import { OFFICE_LAYOUT } from '../../../world/office/office-layout.rules.ts';
import { triggerMagazine } from '../../magazine/armament.rules.ts';
import { SHOP } from '../../../catalog/shop.ts';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { clamp } from '../../../engine/clamp.ts';
import {
  lookAt,
  nodeData,
  orientationOf,
  worldBounds,
  worldPosition,
} from '../../../engine/render/scene-nodes.ts';
import { TRACER_COLOR } from '../../machine-gun/tracers.view.ts';
import { WALK_WORLDS } from '../../../common/scale.ts';
import { aircraftBay } from '../../base/base.rules.ts';
import { airdropSurface } from '../../delivery/airdrop.rules.ts';
import { deckWalker, leaveDeck, spawnBaseWalker } from '../../base/base.rules.ts';
import { bedAccess } from '../../bed/bed.rules.ts';
import { OnDeck, bodyMotion, bodyView, placeWalker } from '../../walking/walk-arena.components.ts';
import { clearEye } from '../../chase-camera/camera-clearance.rules.ts';
import { exitSpot } from '../exit-spot.rules.ts';
import { followMoving } from '../../chase-camera/camera-follow.rules.ts';
import { freeSeat } from '../seat-posts.rules.ts';
import { headingOf } from '../../delivery/airdrop.rules.ts';
import { isFixedDca } from '../../../catalog/fixed-flak.ts';
import { isFortification } from '../../../catalog/fortifications.ts';
import { shoulderCamera } from '../../walking/personal-aim.rules.ts';
import { skyPassage } from '../../base/sky-passage.rules.ts';
import { stationAccess } from '../../base/sortie.rules.ts';
import { stationExit } from '../../base/sortie.rules.ts';
import { pilotOf } from '../../player/pilot.components.ts';
import { aimPilotGun, pilotAim } from '../../machine-gun/client/vehicle-guns.system.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface BoardingContext {
  readonly clientWorld: GameWorld;
  readonly selfSoul: () => WalkBody | undefined;
  readonly selfBase: () => WalkBody | undefined;
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly accept: (reply: unknown, force?: boolean) => void;
  aimedPost: AimedPost | null;
  readonly aircraftFire: AircraftFire;
  readonly api: RoomApi;
  baseArena: Arena | null;
  readonly bedUI: BedUI<RoomSnapshot>;
  boardingBusy: boolean;
  boardingOpen: boolean;
  boardingSelectionBusy: boolean;
  readonly camera: TargetCamera;
  readonly captureMouse: () => Promise<void>;
  readonly castCamera: () => (
    origin: XYZ,
    direction: XYZ,
    far: number,
  ) => number;
  readonly chooseEquipment: (index: number) => Promise<void>;
  clockOffset: number;
  damageSeen: number;
  deathPending: boolean;
  flightEntry: PlanarPoint | null;
  readonly freezeObservation: (realm: ObservationRealm) => void;
  readonly groundDefenseUI: GroundDefenseUI;
  readonly groundReport: () => OwnBodyReport | null;
  readonly groundView: {
    yaw: number;
    pitch: number;
    distance: number;
    scene: string;
    pointer: number | null;
    x: number;
    y: number;
  };
  readonly gunSalvos: GunSalvos<unknown>;
  readonly heliTurretAim: {
    yaw: number;
    pitch: number;
  };
  id: string;
  readonly localPlayer: LocalPlayer;
  me: TransformNode;
  readonly mouseDirection: Vector3;
  readonly notify: (message: string, seconds?: number) => void;
  office: ReturnType<typeof createOffice>;
  readonly omega: Vector3;
  readonly ownMissileMotion: () =>
    | {
        shot: string;
        p: number[];
        v: number[];
      }
    | undefined;
  readonly postHighlights: Map<string, PostHighlight>;
  readonly releaseMouse: () => void;
  readonly renderPaper: () => void;
  roundsFired: number;
  readonly skidReport: (now: number) => number[][] | undefined;
  snap: RoomSnapshot | null;
  readonly solidRayDistance: (ray: { origin: XYZ; direction: XYZ }, far: number) => number;
  readonly solids: () => SolidQuery | null;
  soulArena: Arena | null;
  soulBody: { x: number; z: number; vx: number; vz: number; face: number } | null;
  spectating: boolean;
  stations: EquipmentStation[];
  readonly submitDeath: () => Promise<void>;
  readonly turretAim: {
    yaw: number;
    pitch: number;
  };
  readonly turrets: (TransformNode | null)[];
  readonly upgradeUI: UpgradeUI;
  vehicleBusy: boolean;
  readonly velocity: Vector3;
}

/** The local player's motion as sent to the server (`localMotion`). */
export type LocalMotion = ReturnType<ReturnType<typeof createBoarding>['localMotion']>;

export function createBoarding(ctx: BoardingContext) {
  const interactionTiming = new InteractionTiming();
  // Read-only development diagnostics; no body positions, names or credentials.
  Object.defineProperty(globalThis, 'moucheronInteractionTimings', {
    get: () => structuredClone(interactionTiming.records),
  });
  ctx.$('vehicleInteract').onclick = () => interactVehicle();
  /** The V top view belongs to the Castor driver only. */
  function castorTopView() {
    return (
      ctx.localPlayer.castorTacticalView &&
      buildsFrom(ctx.localPlayer.vehicle?.type) === 'rear' &&
      ctx.localPlayer.seat === 'pilot' &&
      !ctx.localPlayer.respawnAt
    );
  }
  /** Castor volant vertical view (V, pilot and passengers): the camera looks straight down under
   * the helicopter, its nose at the top of the screen; the pilot flies with the keyboard only
   * (A/E turn the helicopter). */
  function airView() {
    return (
      ctx.localPlayer.airViewOn &&
      buildsFrom(ctx.localPlayer.vehicle?.type) === 'airdrop' &&
      !ctx.localPlayer.respawnAt
    );
  }
  function assignedBay() {
    return aircraftBay(pilotOf(ctx.snap, ctx.id)?.bay || 0);
  }
  async function chooseVehicle(vehicle: VehicleRecord, seat: string) {
    if (ctx.boardingBusy || ctx.boardingSelectionBusy) return;
    ctx.localPlayer.selectedEquipment = null;
    ctx.localPlayer.selectedVehicle = vehicle.id;
    ctx.localPlayer.selectedSeat = seat;
    ctx.boardingOpen = false;
    ctx.boardingSelectionBusy = true;
    const timing = beginBoardingFeedback('vehicle', seat);
    ctx.releaseMouse();
    ctx.renderPaper();
    try {
      timing.mark('request');
      const response = await ctx.api('vehicle-select', {
        id: ctx.id,
        vehicle: vehicle.id,
        seat,
        ground: ctx.groundReport(),
      });
      timing.mark('confirmed');
      ctx.accept(response);
      const confirmed = pilotOf(ctx.snap, ctx.id);
      ctx.boardingOpen =
        confirmed?.mode === 'foot' &&
        confirmed.state.boarding?.vehicle === vehicle.id &&
        confirmed.state.boarding?.seat === seat;
      ctx.renderPaper();
    } catch (error) {
      ctx.boardingOpen = false;
      ctx.notify((error as Error).message, 3);
      ctx.renderPaper();
    } finally {
      ctx.boardingSelectionBusy = false;
      ctx.renderPaper();
      finishBoardingFeedback(timing, ctx.boardingOpen ? 'ready' : 'failed');
    }
  }
  function groundCamera(
    cam: TargetCamera,
    position: XYZ,
    deltaSeconds: number,
    purg = false,
  ) {
    const name = purg ? 'purgatory' : 'base',
      changed = ctx.groundView.scene !== name;
    if (changed) {
      ctx.groundView.scene = name;
      ctx.groundView.yaw = purg ? 0 : Math.PI;
      ctx.groundView.pitch = GROUND_VIEW_PITCH;
    }
    const viewScale = (purg ? WALK_WORLDS.purgatory : WALK_WORLDS.office).sceneScale;
    const {
      target,
      eye: desired,
      forward,
      tilted,
    } = shoulderCamera(
      position,
      ctx.groundView.yaw,
      ctx.groundView.pitch,
      ctx.groundView.distance,
      viewScale,
    );
    // Pull the camera in before solid office furniture instead of looking through it, also
    // after the easing (a pulled-in camera must not glide through the obstacle).
    const cast = ctx.castCamera();
    const clear = clearEye(target, desired, cast);
    desired.set(clear.x, clear.y, clear.z);
    if (changed) cam.position.copyFrom(desired);
    else Vector3.LerpToRef(cam.position, desired, 1 - Math.exp(-14 * deltaSeconds), cam.position);
    const cleared = clearEye(target, cam.position, cast);
    cam.position.set(cleared.x, cleared.y, cleared.z);
    // Looking above the reachable orbit: the camera stays low and tilts up.
    lookAt(
      cam,
      tilted ? cam.position.add(forward.scale(ctx.groundView.distance * viewScale)) : target,
    );
  }
  function localMotion() {
    const arena = ctx.localPlayer.respawnAt
        ? ctx.soulArena
        : ctx.localPlayer.onFoot
          ? ctx.baseArena
          : null,
      self = ctx.localPlayer.respawnAt
        ? ctx.selfSoul()
        : ctx.localPlayer.onFoot
          ? ctx.selfBase()
          : undefined;
    return {
      p: ctx.me.position.asArray(),
      q: orientationOf(ctx.me).asArray(),
      v: ctx.velocity.asArray(),
      hp: Math.max(0, Math.min(vehicleMaxHP(ctx.localPlayer.vehicle?.type), ctx.localPlayer.hp)),
      type: ctx.localPlayer.vehicle?.type,
      collective:
        isRotorcraft(ctx.localPlayer.vehicle?.type) && ctx.localPlayer.seat === 'pilot'
          ? ctx.localPlayer.heliCollective
          : ctx.localPlayer.vehicle?.state.collective || 0,
      rotorPower: ctx.localPlayer.heliRotorPower,
      wing: ctx.localPlayer.wing,
      engine: ctx.localPlayer.engine,
      fire: !ctx.localPlayer.respawnAt && ctx.localPlayer.shooting,
      rounds: ctx.roundsFired,
      skids: ctx.skidReport(performance.now()),
      vehicle: ctx.localPlayer.vehicle?.id || null,
      seat: ctx.localPlayer.seat,
      soul: ctx.localPlayer.respawnAt ? ctx.soulBody : null,
      landed: ctx.localPlayer.landed,
      gas: ctx.localPlayer.gas,
      trailerAngle: ctx.localPlayer.vehicle?.state.trailerAngle || 0,
      trailerPitch: ctx.localPlayer.vehicle?.state.trailerPitch || 0,
      steer: ctx.localPlayer.vehicle?.state.steer || 0,
      omega: ctx.omega.asArray(),
      turret: ctx.localPlayer.turret,
      turretDirection: weaponDirection().asArray(),
      aimPoint: crewPostOf(ctx.localPlayer)?.sight === 'chin' ? heliAimPoint() : undefined,
      // Own guided missile, so that other players draw it where it really flies.
      missile: ctx.ownMissileMotion(),
      ground:
        self && arena
          ? {
              scene: ctx.localPlayer.respawnAt ? ('soul' as const) : ('base' as const),
              epoch: arena.epoch,
              body: bodyMotion(self),
            }
          : null,
    };
  }
  function castorBuilder(): CastorBuilder | null {
    const vehicle = ctx.localPlayer.vehicle;
    if (!vehicle || ctx.localPlayer.respawnAt) return null;
    const profile: VehicleProfile = VEHICLES[vehicle.type];
    // Castor volant: pilot and passengers drop below the helicopter.
    if (profile.builds === 'airdrop' && vehicle.state.hp > 0) {
      const x = ctx.me.position.x,
        y = ctx.me.position.y - profile.gear,
        z = ctx.me.position.z;
      return {
        air: true,
        x,
        y,
        z,
        yaw: headingOf(orientationOf(ctx.me).asArray()),
        landingY: airdropSurface(ctx.solids(), x, z, Math.max(0, y)),
        grounded: false,
        parachute: false,
      };
    }
    if (profile.builds !== 'rear' || ctx.localPlayer.seat !== 'pilot') return null;
    const rear = new Vector3(0, 0, profile.length * 0.5 * ACTOR_UNIT)
      .applyRotationQuaternionInPlace(orientationOf(ctx.me))
      .addInPlace(ctx.me.position);
    return {
      x: ctx.me.position.x,
      y: ctx.me.position.y - profile.gear,
      z: ctx.me.position.z,
      grounded: ctx.localPlayer.landed,
      parachute: false,
      rear: [rear.x, rear.z],
      direction: new Vector3(0, 0, 1)
        .applyRotationQuaternionInPlace(orientationOf(ctx.me))
        .asArray()
        .filter((_, axis) => axis !== 1),
    };
  }
  function crash() {
    if (ctx.deathPending) return;
    if (!ctx.spectating) ctx.freezeObservation('office');
    ctx.localPlayer.respawnAt = 1;
    ctx.deathPending = true;
    ctx.aircraftFire.invalidate();
    ctx.gunSalvos.clear();
    ctx.localPlayer.hp = 0;
    ctx.localPlayer.shooting = false;
    ctx.me.setEnabled(false);
    ctx.submitDeath();
  }
  /** Sky passage of the local flight: true when it was moved back over the room. */
  function flightPassage(previousY: number, point: WorldPoint) {
    const base = OFFICE_LAYOUT.base;
    const passage = skyPassage(previousY, point, ctx.flightEntry, OFFICE_LAYOUT.bounds, {
      x: base.originX,
      z: base.originZ,
    });
    ctx.flightEntry = passage.entry;
    if (passage.crossed === 'up') ctx.notify('Au-dessus des nuages · le ciel de Saint Pierre', 3);
    return passage.moved;
  }
  function clampTurretPitch(value: number, min: number, max: number) {
    const antiAir =
      isFixedDca(ctx.stations[ctx.localPlayer.turret]?.kind) ||
      !!crewPostOf(ctx.localPlayer)?.antiAir;
    return clamp(
      value,
      antiAir ? FLAK.minPitch : min,
      antiAir ? FLAK.maxPitch : max,
    );
  }
  function turretDirection(aim: { yaw: number; pitch: number } = ctx.turretAim) {
    return new Vector3(
      -Math.sin(aim.yaw) * Math.cos(aim.pitch),
      Math.sin(aim.pitch),
      -Math.cos(aim.yaw) * Math.cos(aim.pitch),
    );
  }
  function weaponDirection() {
    // A plane's pilot aims with the turret aim; a ground vehicle's or a rotorcraft's, its gun.
    const type = ctx.localPlayer.vehicle?.type,
      aim = pilotAim(type);
    if (ctx.localPlayer.seat === 'pilot' && (aim !== 'nose' || isRotorcraft(type)))
      return aimPilotGun(aim, orientationOf(ctx.me), ctx.mouseDirection);
    const direction = turretDirection(
      crewPostOf(ctx.localPlayer)?.sight === 'chin' ? ctx.heliTurretAim : ctx.turretAim,
    );
    return ctx.localPlayer.vehicle && ctx.localPlayer.seat !== 'pilot'
      ? direction.applyRotationQuaternionInPlace(orientationOf(ctx.me))
      : direction;
  }
  // Player-facing names: only real DCA posts are called DCA.
  function stationLabel(station: EquipmentStation | null | undefined) {
    if (!station) return 'Poste';
    if (isFixedDca(station.kind)) return SHOP[station.kind].name;
    if (isFortification(station.kind)) return FORTIFICATIONS[station.kind].postName;
    return station.name || 'Poste';
  }
  async function vehicleAction(path: string, extra: object = {}) {
    if (ctx.vehicleBusy || ctx.localPlayer.respawnAt) return;
    const exiting = path === 'vehicle-exit' || (path === 'turret' && ctx.localPlayer.turret >= 0);
    const backup = exiting ? optimisticExit() : null;
    ctx.vehicleBusy = true;
    try {
      const result = await ctx.api(path, {
        id: ctx.id,
        ground: ctx.groundReport(),
        damageSince: ctx.damageSeen,
        ...extra,
      });
      ctx.localPlayer.optimisticExitPending = false;
      ctx.accept(result, true);
      ctx.captureMouse();
    } catch (error) {
      if (backup) backup();
      ctx.notify((error as Error).message, 3);
    } finally {
      ctx.localPlayer.optimisticExitPending = false;
      ctx.vehicleBusy = false;
    }
  }
  /** Shows this player out at once; returns how to undo it, or nothing before a snapshot. */
  function optimisticExit() {
    const snap = ctx.snap,
      self = pilotOf(snap, ctx.id);
    if (!snap || !self) return null;
    const previous = {
      snap,
      onFoot: ctx.localPlayer.onFoot,
      myVehicle: ctx.localPlayer.vehicle,
      crewSeat: ctx.localPlayer.seat,
      turretIndex: ctx.localPlayer.turret,
      landed: ctx.localPlayer.landed,
      body: deckWalker(ctx.clientWorld, ctx.id),
    };
    const vehicle = ctx.localPlayer.vehicle;
    const pose = vehicle
      ? ctx.localPlayer.seat === 'pilot'
        ? localMotion()
        : vehicle.state
      : null;
    // Out of a vehicle that touches the ground and is (nearly) still: at its door. Out of one
    // that moves, on the ground or not: where it is, carrying its speed.
    const grounded =
      !vehicle ||
      !pose ||
      (!!(ctx.localPlayer.seat === 'pilot' ? ctx.localPlayer.landed : vehicle.state.landed) &&
        Math.hypot(...pose.v) <= MAP.metres(3));
    const exitPoint =
      vehicle && pose
        ? grounded
          ? exitSpot({ ...vehicle, state: pose }, ctx.localPlayer.seat ?? '', ctx.office.decor)
          : { x: pose.p[0], y: pose.p[1], z: pose.p[2] }
        : stationExit(ctx.stations[ctx.localPlayer.turret]);
    const walkSpawn = {
      x: (exitPoint.x - OFFICE_LAYOUT.base.originX) / ACTOR_UNIT,
      z: (OFFICE_LAYOUT.base.originZ - exitPoint.z) / ACTOR_UNIT,
      y: exitPoint.y,
      parachute: false,
      airborne: !grounded,
      vx: pose?.v[0] || 0,
      vy: pose?.v[1] || 0,
      vz: pose?.v[2] || 0,
    };
    const before = previous.body && bodyView(previous.body);
    leaveDeck(ctx.clientWorld, ctx.id);
    spawnBaseWalker(ctx.clientWorld, { ...self, walkSpawn }, Date.now() + ctx.clockOffset);
    const preview = structuredClone(snap);
    for (const pilot of preview.pilots)
      if (pilot.id === ctx.id) {
        pilot.mode = 'foot';
        pilot.vehicle_id = null;
        pilot.seat = null;
        pilot.state.turret = null;
      }
    for (const vehicle of preview.vehicles)
      vehicle.seats = vehicle.seats.filter((seat) => seat.pilot !== ctx.id);
    ctx.snap = preview;
    ctx.localPlayer.onFoot = true;
    ctx.aircraftFire.invalidate();
    ctx.localPlayer.vehicle = null;
    ctx.localPlayer.seat = null;
    ctx.localPlayer.turret = -1;
    ctx.localPlayer.landed = false;
    ctx.groundView.scene = '';
    ctx.localPlayer.optimisticExitPending = true;
    return () => {
      ctx.snap = previous.snap;
      ctx.localPlayer.onFoot = previous.onFoot;
      ctx.localPlayer.vehicle = previous.myVehicle;
      ctx.localPlayer.seat = previous.crewSeat;
      ctx.localPlayer.turret = previous.turretIndex;
      ctx.localPlayer.landed = previous.landed;
      leaveDeck(ctx.clientWorld, ctx.id);
      if (before) placeWalker(ctx.clientWorld, OnDeck, before);
      ctx.localPlayer.optimisticExitPending = false;
    };
  }
  function interactVehicle() {
    if (ctx.localPlayer.vehicle) {
      vehicleAction('vehicle-exit', { state: localMotion() });
      return;
    }
    if (ctx.localPlayer.turret >= 0) {
      vehicleAction('turret');
      return;
    }
    if (useAimedPost()) return;
    ctx.notify(
      ctx.aimedPost ? 'Ce poste est occupé.' : 'Visez le poste à occuper, puis cliquez.',
      2,
    );
  }
  // Castor volant vertical view: straight down under the helicopter, its nose
  // at the top of the screen. The eye stays at a fixed height above the landing
  // surface (wheel: zoom), so the drop preview keeps its size at any altitude.
  function airViewCamera(deltaSeconds: number) {
    const yaw = headingOf(orientationOf(ctx.me).asArray());
    const ground = airdropSurface(
      ctx.solids(),
      ctx.me.position.x,
      ctx.me.position.z,
      Math.max(
        0,
        ctx.me.position.y - (VEHICLE_PROFILES[ctx.localPlayer.vehicle?.type ?? '']?.gear ?? 0),
      ),
    );
    const eye = new Vector3(
      ctx.me.position.x,
      ground + ctx.localPlayer.airViewHeight,
      ctx.me.position.z,
    );
    followMoving(
      ctx.camera.position,
      eye,
      new Vector3(ctx.velocity.x, 0, ctx.velocity.z),
      10,
      deltaSeconds,
    );
    // The camera's up (from its last rotation) turns towards the helicopter's nose.
    const up = Vector3.Lerp(
      ctx.camera.upVector,
      new Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)),
      1 - Math.exp(-10 * deltaSeconds),
    ).normalize();
    lookAt(ctx.camera, ctx.camera.position.add(new Vector3(0, -1, 0)), up);
  }
  /** Station (fixed defence or bed) usable from where the player stands. */
  function usableStation(station: EquipmentStation, position: XYZ, body: { grounded?: boolean }) {
    if (station.kind === 'bed') return !!body.grounded && bedAccess(position, station);
    return (
      (isFixedDca(station.kind) || (isFortification(station.kind) && (station.hp ?? 0) > 0)) &&
      stationAccess(position, station)
    );
  }
  /** Aiming sphere of an installation, in world space (its bounding sphere, tightened). */
  function stationSphere(gun: TransformNode): { center: Vector3; radius: number } {
    const data = nodeData(gun);
    if (!data.aimSphere) {
      const { min, max } = worldBounds(gun);
      const center = new Vector3((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
      const radius = 0.4 * Math.hypot(max.x - min.x, max.y - min.y, max.z - min.z);
      data.aimSphere = { center, radius };
    }
    return data.aimSphere;
  }
  function postHighlight(key: string): PostHighlight | null | undefined {
    if (key.startsWith('turret:'))
      return ((container) => container && nodeData(container).highlight)(
        ctx.groundDefenseUI.turrets.containerOf(key.slice(7)),
      );
    if (!key.startsWith('station:')) return ctx.postHighlights.get(key);
    const [, index, slot] = key.split(':');
    const gun = ctx.turrets[+index];
    return gun && String(nodeData(gun).slot) === slot ? nodeData(gun).highlight : null;
  }
  /** Uses the aimed object when it is free (boarding form, station, bed); true when handled. */
  function useAimedPost() {
    const aimed = ctx.aimedPost;
    if (!aimed || !ctx.localPlayer.onFoot || ctx.localPlayer.vehicle || ctx.localPlayer.respawnAt)
      return false;
    if (aimed.turret) {
      ctx.upgradeUI.openTurret(aimed.turret, pilotOf(ctx.snap, ctx.id));
      return ctx.upgradeUI.opened;
    }
    if (aimed.station !== undefined) {
      const station = ctx.stations[aimed.station];
      if (!station) return false;
      if (station.kind === 'bed') {
        ctx.bedUI.open(station, pilotOf(ctx.snap, ctx.id));
        return true;
      }
      if (
        ctx.snap?.pilots.some(
          (pilot) => pilot.mode === 'turret' && pilot.state.turret === aimed.station,
        )
      )
        return false;
      ctx.chooseEquipment(aimed.station);
      return true;
    }
    const { vehicle } = aimed;
    const post = VEHICLE_PROFILES[vehicle.type].seating.posts.find(
      (post) => post.seats[0] === aimed.seat,
    );
    const seat = post && freeSeat(post, vehicle.seats);
    if (!seat) return false;
    chooseVehicle(vehicle, seat);
    return true;
  }
  // Issue #106: tracers no longer carry a per-vehicle colour.
  function vehicleColor() {
    return TRACER_COLOR;
  }
  function remainingFuel() {
    const vehicle = ctx.localPlayer.vehicle;
    if (!vehicle) return 300;
    const supply = vehicle.supplies;
    if (supply.servicing) return supply.fuel;
    const age = Math.max(
      0,
      (performance.now() - (ctx.snap?.receivedAt || performance.now())) / 1000,
    );
    const consumption = isRotorcraft(vehicle.type)
      ? (ctx.localPlayer.seat === 'pilot' ? ctx.localPlayer.landed : vehicle.state.landed)
        ? 0
        : 1
      : ctx.localPlayer.seat === 'pilot'
        ? ctx.localPlayer.gas
        : vehicle.state.gas || 0;
    const powered =
      ctx.localPlayer.seat === 'pilot' ? ctx.localPlayer.engine : vehicle.state.engine;
    return Math.max(0, supply.fuel - (powered ? consumption * age : 0));
  }
  function heliAimPoint() {
    const direction = weaponDirection(),
      origin = ctx.camera.position.clone();
    const reach = MAP.metres(250);
    const distance = Math.min(reach, ctx.solidRayDistance({ origin, direction }, reach));
    return origin.addInPlace(direction.scale(distance)).asArray();
  }
  function heliGunnerView(mount: TransformNode, direction: Vector3, up: Vector3) {
    mount.computeWorldMatrix(true);
    const muzzle = worldPosition(nodeData(mount).muzzle);
    const right = Vector3.Cross(direction, up).normalize();
    return {
      eye: muzzle
        .add(direction.scale(-MAP.metres(0.7)))
        .addInPlace(right.scale(-MAP.metres(0.25)))
        .addInPlace(up.scale(MAP.metres(0.15))),
      target: muzzle.add(direction.scale(MAP.metres(250))),
      muzzle,
    };
  }
  function currentAmmoKey() {
    return ctx.localPlayer.vehicle
      ? triggerMagazine(ctx.localPlayer.vehicle.type, ctx.localPlayer.seat ?? '')
      : '';
  }
  function hasAmmo() {
    return (
      !ctx.localPlayer.vehicle ||
      ctx.aircraftFire.available(
        ctx.localPlayer.vehicle.id,
        ctx.localPlayer.seat ?? '',
        ctx.localPlayer.vehicle.supplies,
        currentAmmoKey(),
      ) >= 1
    );
  }
  function beginBoardingFeedback(kind: string, seat: string) {
    const timing = interactionTiming.begin(kind);
    ctx.$('boardingPending').textContent = 'Préparation du dossier · ' + seatName(seat) + '…';
    ctx.$('boardingPending').classList.remove('hidden');
    timing.mark('feedback');
    return timing;
  }
  function finishBoardingFeedback(timing: InteractionHandle, status: string) {
    ctx.$('boardingPending').classList.add('hidden');
    timing.finish(status);
  }
  return {
    castorTopView,
    airView,
    optimisticExit,
    chooseVehicle,
    vehicleAction,
    interactVehicle,
    useAimedPost,
    beginBoardingFeedback,
    finishBoardingFeedback,
    castorBuilder,
    localMotion,
    remainingFuel,
    hasAmmo,
    currentAmmoKey,
    crash,
    flightPassage,
    heliGunnerView,
    heliAimPoint,
    turretDirection,
    clampTurretPitch,
    weaponDirection,
    airViewCamera,
    groundCamera,
    vehicleColor,
    stationLabel,
    stationSphere,
    usableStation,
    postHighlight,
    assignedBay,
  };
}

/** The functions this module gives the game. */
export type Boarding = ReturnType<typeof createBoarding>;
