import type { AircraftFire } from '../../combat/aircraft-fire.ts';
import type { Arena } from '../../office/walk-arena.ts';
import type { AimedPost } from './post-aim.ts';
import type { EquipmentStation } from '../../economy/equipment.ts';
import type { RoomApi } from '../../engine/net/room-command.ts';
import type { GameWorld } from '../../engine/ecs/ecs.ts';
import type { WalkBody } from '../../office/walk-arena.ts';
import type { OwnBodyReport } from '../../office/walk-arena.ts';
import type { GunSalvos } from '../../combat/salvos.ts';
import type { InteractionHandle, InteractionTiming } from '../../common/interaction-timing.ts';
import type { PostHighlight } from '../post-highlight.ts';
import type { ObservationRealm } from '../../player/client/life.ts';
import type { XYZ } from '../../common/types.ts';
import type { WorldPoint } from '../../office/sky-passage.ts';
import type { ServiceStationKind } from '../../economy/client/station-model.ts';
import type { VehicleRecord } from '../room-vehicle.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { GroundDefenseUI } from '../../defenses/client/ground-defense-ui.ts';
import type { UpgradeUI } from '../../defenses/client/upgrade-ui.ts';
import type { BedUI } from '../../economy/client/bed-ui.ts';
import type { SolidQuery } from '../../engine/physics/solid-query.ts';
import type { createOffice } from '../../office/office.ts';
import type { PlanarPoint } from '../../office/sky-passage.ts';
import type { LocalPlayer } from '../../player/local-player.ts';
import type { CastorBuilder } from '../../defenses/client/ground-defense-ui.ts';
import { crewPostOf } from '../../combat/client/crew-posts.ts';
import { vehicleMaxHP } from '../fleet.ts';
// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import { ACTOR_UNIT } from '../../common/scale.ts';
import { FLAK } from '../../common/scale.ts';
import { FORTIFICATIONS } from '../../defenses/ground-fortifications.ts';
import { GROUND_VIEW_PITCH } from '../../player/personal-aim.ts';
import { MAP } from '../../common/scale.ts';
import { OFFICE_LAYOUT } from '../../office/layout.ts';
import { SEAT_NAMES } from '../fleet.ts';
import { SEAT_POSTS } from '../seat-posts.ts';
import { SHOP } from '../../economy/equipment.ts';
import * as THREE from 'three/webgpu';
import { TRACER_COLOR } from '../../combat/tracers.ts';
import { VEHICLES } from '../fleet.ts';
import { WALK_WORLDS } from '../../common/scale.ts';
import { aircraftBay } from '../../office/base.ts';
import { airdropSurface } from '../../economy/airdrop.ts';
import { deckWalker, leaveDeck, spawnBaseWalker } from '../../office/base.ts';
import { bedAccess } from '../../economy/beds.ts';
import { OnDeck, bodyMotion, bodyView, placeWalker } from '../../office/walk-arena.ts';
import { clearEye } from '../../player/camera-clearance.ts';
import { exitSpot } from '../../player/exit-spot.ts';
import { followMoving } from '../../player/camera-follow.ts';
import { freeSeat } from '../seat-posts.ts';
import { headingOf } from '../../economy/airdrop.ts';
import { hullGunDirection } from '../hull-gun.ts';
import { isFixedDca } from '../../defenses/fixed-dca.ts';
import { isFortification } from '../../defenses/ground-fortifications.ts';
import { isRotorcraft } from '../fleet.ts';
import { makeBed } from '../../economy/client/bed-model.ts';
import { makeServiceStation } from '../../economy/client/station-model.ts';
import { shoulderCamera } from '../../player/personal-aim.ts';
import { skyPassage } from '../../office/sky-passage.ts';
import { stationAccess } from '../../office/sortie.ts';
import { stationExit } from '../../office/sortie.ts';
import { pilotOf } from '../../player/pilot.ts';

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
  readonly camera: THREE.PerspectiveCamera;
  readonly captureMouse: () => Promise<void>;
  readonly castCamera: () => (
    origin: THREE.Vector3Like,
    direction: THREE.Vector3Like,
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
  readonly interactionTiming: InteractionTiming;
  readonly localPlayer: LocalPlayer;
  me: THREE.Object3D;
  readonly mouseDirection: THREE.Vector3;
  readonly notify: (message: string, seconds?: number) => void;
  office: ReturnType<typeof createOffice>;
  readonly omega: THREE.Vector3;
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
  readonly scene: THREE.Scene<THREE.Object3DEventMap>;
  readonly skidReport: (now: number) => number[][] | undefined;
  snap: RoomSnapshot | null;
  readonly solidRayDistance: (ray: THREE.Ray, far: number) => number;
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
  readonly turrets: (THREE.Object3D | null)[];
  readonly upgradeUI: UpgradeUI;
  vehicleBusy: boolean;
  readonly velocity: THREE.Vector3;
}

/** The local player's motion as sent to the server (`localMotion`). */
export type LocalMotion = ReturnType<ReturnType<typeof createBoarding>['localMotion']>;

export function createBoarding(ctx: BoardingContext) {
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
    cam: THREE.PerspectiveCamera,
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
      THREE,
      position,
      ctx.groundView.yaw,
      ctx.groundView.pitch,
      ctx.groundView.distance,
      viewScale,
    );
    // Pull the camera in before solid office furniture instead of looking through it, also
    // after the easing (a pulled-in camera must not glide through the obstacle).
    const cast = ctx.castCamera();
    desired.copy(clearEye(target, desired, cast));
    if (changed) cam.position.copy(desired);
    else cam.position.lerp(desired, 1 - Math.exp(-14 * deltaSeconds));
    cam.position.copy(clearEye(target, cam.position, cast));
    cam.up.set(0, 1, 0);
    // Looking above the reachable orbit: the camera stays low and tilts up.
    if (tilted)
      cam.lookAt(
        cam.position.clone().addScaledVector(forward, ctx.groundView.distance * viewScale),
      );
    else cam.lookAt(target);
    cam.updateMatrixWorld();
    cam.aspect = innerWidth / innerHeight;
    cam.updateProjectionMatrix();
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
      p: ctx.me.position.toArray(),
      q: ctx.me.quaternion.toArray(),
      v: ctx.velocity.toArray(),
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
      omega: ctx.omega.toArray(),
      turret: ctx.localPlayer.turret,
      turretDirection: weaponDirection().toArray(),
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
    // Castor volant: pilot and passengers drop below the helicopter.
    if (
      ctx.localPlayer.vehicle?.type === 'flyingcastor' &&
      !ctx.localPlayer.respawnAt &&
      ctx.localPlayer.vehicle.state.hp > 0
    ) {
      const x = ctx.me.position.x,
        y = ctx.me.position.y - VEHICLES.flyingcastor.gear,
        z = ctx.me.position.z;
      return {
        air: true,
        x,
        y,
        z,
        yaw: headingOf(ctx.me.quaternion.toArray()),
        landingY: airdropSurface(ctx.solids(), x, z, Math.max(0, y)),
        grounded: false,
        parachute: false,
      };
    }
    if (
      ctx.localPlayer.vehicle?.type !== 'castor' ||
      ctx.localPlayer.seat !== 'pilot' ||
      ctx.localPlayer.respawnAt
    )
      return null;
    const rear = new THREE.Vector3(0, 0, VEHICLES.castor.length * 0.5 * ACTOR_UNIT)
      .applyQuaternion(ctx.me.quaternion)
      .add(ctx.me.position);
    return {
      x: ctx.me.position.x,
      y: ctx.me.position.y - VEHICLES.castor.gear,
      z: ctx.me.position.z,
      grounded: ctx.localPlayer.landed,
      parachute: false,
      rear: [rear.x, rear.z],
      direction: new THREE.Vector3(0, 0, 1)
        .applyQuaternion(ctx.me.quaternion)
        .toArray()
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
    ctx.me.visible = false;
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
    return THREE.MathUtils.clamp(
      value,
      antiAir ? FLAK.minPitch : min,
      antiAir ? FLAK.maxPitch : max,
    );
  }
  function turretDirection(aim: { yaw: number; pitch: number } = ctx.turretAim) {
    return new THREE.Vector3(
      -Math.sin(aim.yaw) * Math.cos(aim.pitch),
      Math.sin(aim.pitch),
      -Math.cos(aim.yaw) * Math.cos(aim.pitch),
    );
  }
  function weaponDirection() {
    if (ctx.localPlayer.vehicle?.type === 'castor' && ctx.localPlayer.seat === 'pilot')
      return ctx.mouseDirection.clone();
    if (ctx.localPlayer.vehicle?.type === 'tank' && ctx.localPlayer.seat === 'pilot')
      return hullGunDirection(THREE, ctx.me.quaternion, ctx.mouseDirection);
    if (isRotorcraft(ctx.localPlayer.vehicle?.type) && ctx.localPlayer.seat === 'pilot')
      return new THREE.Vector3(0, 0, -1).applyQuaternion(ctx.me.quaternion);
    const direction = turretDirection(
      crewPostOf(ctx.localPlayer)?.sight === 'chin' ? ctx.heliTurretAim : ctx.turretAim,
    );
    return ctx.localPlayer.vehicle && ctx.localPlayer.seat !== 'pilot'
      ? direction.applyQuaternion(ctx.me.quaternion)
      : direction;
  }
  // Player-facing names: only real DCA posts are called DCA.
  function stationLabel(station: EquipmentStation | null | undefined) {
    if (!station) return 'Poste';
    return isFixedDca(station.kind)
      ? SHOP[station.kind as keyof typeof SHOP].name
      : station.kind === 'antitank'
        ? 'Canon lourd anti-matériel'
        : station.name ||
          FORTIFICATIONS[station.kind as keyof typeof FORTIFICATIONS]?.name ||
          'Poste';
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
    const yaw = headingOf(ctx.me.quaternion.toArray());
    const ground = airdropSurface(
      ctx.solids(),
      ctx.me.position.x,
      ctx.me.position.z,
      Math.max(0, ctx.me.position.y - VEHICLES.flyingcastor.gear),
    );
    const eye = new THREE.Vector3(
      ctx.me.position.x,
      ground + ctx.localPlayer.airViewHeight,
      ctx.me.position.z,
    );
    followMoving(
      ctx.camera.position,
      eye,
      new THREE.Vector3(ctx.velocity.x, 0, ctx.velocity.z),
      10,
      deltaSeconds,
    );
    ctx.camera.up
      .lerp(new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), 1 - Math.exp(-10 * deltaSeconds))
      .normalize();
    ctx.camera.lookAt(ctx.camera.position.clone().add(new THREE.Vector3(0, -1, 0)));
    ctx.camera.updateMatrixWorld();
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
  function stationSphere(gun: THREE.Object3D): THREE.Sphere {
    if (!gun.userData.aimSphere) {
      const box = new THREE.Box3();
      gun.updateMatrixWorld(true);
      gun.traverseVisible((part) => {
        if ((part as THREE.Mesh).isMesh) box.expandByObject(part);
      });
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      sphere.radius *= 0.8;
      gun.userData.aimSphere = sphere;
    }
    return gun.userData.aimSphere;
  }
  function postHighlight(key: string): PostHighlight | null | undefined {
    if (key.startsWith('turret:'))
      return ctx.groundDefenseUI.sentries.get(key.slice(7))?.container.userData.highlight;
    if (!key.startsWith('station:')) return ctx.postHighlights.get(key);
    const [, index, slot] = key.split(':');
    const gun = ctx.turrets[+index];
    return gun && String(gun.userData.slot) === slot ? gun.userData.highlight : null;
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
    const post = SEAT_POSTS[vehicle.type].find((post) => post.seats[0] === aimed.seat);
    const seat = post && freeSeat(post, vehicle.seats);
    if (!seat) return false;
    chooseVehicle(vehicle, seat);
    return true;
  }
  // Issue #106: tracers no longer carry a per-vehicle colour.
  function vehicleColor() {
    return new THREE.Color(TRACER_COLOR);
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
  function installationModel(station: Pick<EquipmentStation, 'kind' | 'x' | 'y' | 'z'>) {
    const model =
      station.kind === 'bed'
        ? makeBed(THREE)
        : makeServiceStation(THREE, station.kind as ServiceStationKind);
    model.position.set(station.x, station.y, station.z);
    model.scale.setScalar(MAP.ratio);
    ctx.scene.add(model);
    return model;
  }
  function heliAimPoint() {
    const direction = weaponDirection(),
      origin = ctx.camera.position.clone(),
      ray = new THREE.Ray(origin, direction);
    const reach = MAP.metres(250);
    const distance = Math.min(reach, ctx.solidRayDistance(ray, reach));
    return origin.addScaledVector(direction, distance).toArray();
  }
  function heliGunnerView(mount: THREE.Object3D, direction: THREE.Vector3, up: THREE.Vector3) {
    mount.updateWorldMatrix(true, true);
    const muzzle: THREE.Vector3 = mount.userData.muzzle.getWorldPosition(new THREE.Vector3());
    const right = direction.clone().cross(up).normalize();
    return {
      eye: muzzle
        .clone()
        .addScaledVector(direction, -MAP.metres(0.7))
        .addScaledVector(right, -MAP.metres(0.25))
        .addScaledVector(up, MAP.metres(0.15)),
      target: muzzle.clone().addScaledVector(direction, MAP.metres(250)),
      muzzle,
    };
  }
  function currentAmmoKey() {
    if (ctx.localPlayer.vehicle?.type === 'helicopter')
      return ctx.localPlayer.seat === 'pilot' ? 'rocket' : 'copilot';
    if (ctx.localPlayer.vehicle?.type === 'flaktruck') return 'proximity';
    return ctx.localPlayer.vehicle?.type === 'tank' && ctx.localPlayer.seat === 'cannon'
      ? 'coax'
      : (ctx.localPlayer.seat ?? '');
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
    const timing = ctx.interactionTiming.begin(kind);
    ctx.$('boardingPending').textContent =
      'Préparation du dossier · ' + (SEAT_NAMES[seat as keyof typeof SEAT_NAMES] || seat) + '…';
    ctx.$('boardingPending').classList.remove('hidden');
    timing.mark('feedback');
    return timing;
  }
  function finishBoardingFeedback(timing: InteractionHandle, status: string) {
    ctx.$('boardingPending').classList.add('hidden');
    timing.finish(status);
  }
  return {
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
    installationModel,
    assignedBay,
  };
}

/** The functions this module gives the game. */
export type Boarding = ReturnType<typeof createBoarding>;
