// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import { showText } from '../../../engine/dom-text.ts';
import { seatName, isPassengerSeat } from '../../seating/seat-names.rules.ts';
import { createVehicleGuns } from '../../machine-gun/client/vehicle-guns.system.ts';
import type { SeatRequest } from '../room-vehicle.components.ts';
import type { WalkBody } from '../../walking/walk-arena.components.ts';
import type { CombatFrame } from '../../projectile/client/combat.frame.ts';
import type { HeavyWeapons } from '../../heavy-gun/client/heavy-weapons.frame.ts';
import type { Boarding } from '../../seating/client/boarding.frame.ts';
import type { EquipmentStation } from '../../shop/shop.rules.ts';
import type { FireBullet } from '../../machine-gun/client/gunfire.frame.ts';
import type { RoomAction, RoomApi } from '../../../engine/net/room-command.ts';
import type { PilotMotion } from '../../player/pilot-motion.rules.ts';
import type { PilotState } from '../../player/pilot.components.ts';
import type { VehicleMotion } from '../room-vehicle.components.ts';
import type { AircraftFire } from '../../machine-gun/aircraft-fire.rules.ts';
import type { CombatEffects } from '../../heavy-gun/client/combat-effects.view.ts';
import type { ControlFocus } from '../../../common/control-focus.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { ServiceZones } from '../../supply-point/service-zones.view.ts';
import type { ServerClock } from '../../../engine/net/server-clock.ts';
import type { SolidQuery } from '../../../engine/physics/solid-query.ts';
import type { GameSound } from '../../sound/client/game-sound.sound.ts';
import type { AirRibbons } from '../../flight/air-ribbons.view.ts';
import type { EngineSmoke } from '../../durability/engine-smoke.view.ts';
import type { FleetView, Received, SnapshotVehicle } from './fleet.view.ts';
import type { LocalPlayer } from '../../player/local-player.components.ts';
import { ACTOR_UNIT } from '../../../common/scale.ts';
import { gunOf } from '../../magazine/armament.rules.ts';
import { MAP } from '../../../common/scale.ts';
import type { HeavyProjectile } from '../../heavy-gun/heavy-sim.system.ts';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { ColorValue } from '../../../engine/render/materials.ts';
import { clamp } from '../../../engine/clamp.ts';
import {
  lookAt,
  nodeData,
  orientationOf,
  worldOrientation,
} from '../../../engine/render/scene-nodes.ts';
import type { XYZ } from '../../../common/types.ts';
import { createMannedGunFrame } from '../../manned-gun/client/manned-gun.frame.ts';
import { TRACER_COLOR } from '../../machine-gun/tracers.view.ts';
import { crewPost } from '../../turret/client/crew-posts.rules.ts';

/** Cadence a post without a machine gun keeps its (idle) clock at. */
const GUNNER_INTERVAL = 0.09;
import { VEHICLES, VEHICLE_PROFILES, vehicleMagazines } from '../../../catalog/vehicles.ts';
import { seatsOf } from '../../seating/seat-posts.rules.ts';
import { advanceAutomaticFire } from '../../machine-gun/salvos.rules.ts';
import { aimGun } from '../../../engine/render/gun-mount.ts';
import { applyGunRecoil } from '../../heavy-gun/tank-recoil.view.ts';
import { availableShell } from '../../magazine/armament.rules.ts';
import { formatDistance } from '../../../common/units.ts';
import { gunnerView, tankSight } from '../../turret/client/gun-sights.view.ts';
import { headingOf } from '../../delivery/airdrop.rules.ts';
import { rangeReadout } from '../../heavy-gun/fuse.input.ts';
import { serviceZoneList } from '../../supply-point/service-zones.view.ts';
import { spreadDirection } from '../../heavy-gun/blast.rules.ts';
import { stepHeliAim } from '../../rotor/helicopter.rules.ts';
import { pilotOf } from '../../player/pilot.components.ts';
import { fuseOf } from '../../manned-gun/manned-gun.rules.ts';
import { roundsLabel } from '../../manned-gun/client/manned-gun.hud.ts';
import { mannedGun } from '../../manned-gun/manned-gun.rules.ts';
import { chaseCameraOf } from '../../chase-camera/client/chase-camera.rules.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface VehicleFrameContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly accept: (reply: unknown, force?: boolean) => void;
  readonly action: RoomAction;
  activeTransfer: SeatRequest | null;
  // Purchases and placement
  readonly airRibbons: AirRibbons;
  readonly airView: () => boolean;
  readonly airViewCamera: Boarding['airViewCamera'];
  readonly api: RoomApi;
  readonly aircraftFire: AircraftFire;
  boardingOpen: boolean;
  readonly bullet: FireBullet;
  readonly camera: TargetCamera;
  readonly canCapture: () => boolean;
  readonly clampTurretPitch: Boarding['clampTurretPitch'];
  clockOffset: number;
  readonly combatEffects: CombatEffects;
  readonly controlFocus: ControlFocus;
  crewRenderKey: string;
  readonly currentAmmoKey: () => string;
  readonly engineSmoke: EngineSmoke;
  readonly fireHeavy: HeavyWeapons['fireHeavy'];
  readonly fireRapidDca: CombatFrame['fireRapidDca'];
  readonly fleet: FleetView;
  readonly followClear: (target: XYZ, wanted: XYZ, velocity: Vector3, deltaSeconds: number) => void;
  readonly freeLook: {
    yaw: number;
    pitch: number;
  };
  readonly gunRecoilFor: CombatFrame['gunRecoilFor'];
  readonly hasAmmo: () => boolean;
  readonly heliGunnerView: Boarding['heliGunnerView'];
  readonly heliTurretAim: {
    yaw: number;
    pitch: number;
  };
  id: string;
  joined: boolean;
  readonly keys: Record<string, boolean>;
  readonly launchLocal: HeavyWeapons['launchLocal'];
  readonly pilotMotion: () => PilotMotion;
  readonly localPlayer: LocalPlayer;
  readonly localShots: Map<string, HeavyProjectile>;
  me: TransformNode;
  readonly mouseDirection: Vector3;
  mouseFire: boolean;
  readonly notify: (message: string, seconds?: number) => void;
  paperContext: string;
  readonly releaseMouse: () => void;
  readonly remainingFuel: Boarding['remainingFuel'];
  readonly remoteFired: (
    model: unknown,
    role: string,
    shooter: string | null | undefined,
    motion: { rounds?: unknown; skids?: unknown },
    deltaSeconds: number,
    interval: number,
    firing: boolean,
  ) => (number | null)[];
  readonly remoteMotion: (pilot: { id: string; state: PilotState }) => PilotState;
  readonly relayedVehicleMotion: (vehicleId: string, pilotId: string) => VehicleMotion | null;
  readonly renderPaper: () => void;
  readonly selfBase: () => WalkBody | undefined;
  readonly serverClock: ServerClock;
  readonly serviceZones: ServiceZones;
  shotSequence: number;
  snap: RoomSnapshot | null;
  readonly solids: () => SolidQuery | null;
  readonly sound: GameSound;
  readonly stationLabel: Boarding['stationLabel'];
  stations: EquipmentStation[];
  readonly trackTankShots: () => void;
  readonly turretAim: {
    yaw: number;
    pitch: number;
  };
  readonly turretDirection: Boarding['turretDirection'];
  readonly turrets: (TransformNode | null)[];
  uiWeaponFire: boolean;
  readonly useHeliMissile: () => Promise<void> | undefined;
  readonly vehicleColor: () => ColorValue;
  readonly velocity: Vector3;
  readonly weaponDirection: () => Vector3;
  readonly wearAppearance: (
    model: TransformNode | null | undefined,
    pilotId: string | null,
  ) => void;
}

export function createVehicleFrame(ctx: VehicleFrameContext) {
  const { updateStations } = createMannedGunFrame(ctx);
  // Turrets, recoil and the rounds others fire from the room's vehicles.
  const vehicleGuns = createVehicleGuns();
  function updateVehicles(deltaSeconds: number) {
    const ownVehicle = ctx.localPlayer.vehicle;
    const visible = ctx.joined && !ctx.localPlayer.respawnAt,
      crew = !!ownVehicle && ctx.localPlayer.seat !== 'pilot';
    ctx.$('sortieControls').classList.toggle('hidden', !visible);
    ctx
      .$('parachuteToggle')
      .classList.toggle(
        'hidden',
        !visible ||
          !!ctx.localPlayer.vehicle ||
          ctx.localPlayer.turret >= 0 ||
          ctx.selfBase()?.grounded !== false,
      );
    showText(
      ctx.$('parachuteToggle'),
      ctx.selfBase()?.parachute ? 'Replier · Espace' : 'Parachute · Espace',
    );
    ctx.$('vehicleInteract').classList.toggle('hidden', ctx.localPlayer.turret < 0);
    ctx
      .$('turretFire')
      .classList.toggle(
        'hidden',
        ctx.localPlayer.turret < 0 && (!crew || isPassengerSeat(ctx.localPlayer.seat)),
      );
    // Only the DCA has a time fuse; the heavy gun has none.
    ctx
      .$('flakControls')
      .classList.toggle(
        'hidden',
        ctx.localPlayer.turret < 0 || fuseOf(ctx.stations[ctx.localPlayer.turret]?.kind) !== 'time',
      );
    showText(
      ctx.$('fuseDistance'),
      formatDistance(MAP.metres(rangeReadout(ctx.localPlayer.flakRange).metres)) +
        ' · Shift / Ctrl',
    );
    const occupiedStation =
      ctx.localPlayer.turret >= 0 ? ctx.stations[ctx.localPlayer.turret] : null;
    showText(
      ctx.$('vehicleState'),
      occupiedStation
        ? ctx.stationLabel(occupiedStation) +
            ' · ' +
            Math.round(occupiedStation.hp ?? ctx.localPlayer.hp) +
            ' PV · ' +
            roundsLabel(occupiedStation.kind) +
            ' ' +
            Math.floor(occupiedStation.ammo ?? 0) +
            '/' +
            (mannedGun(occupiedStation.kind)?.ammo ?? 0)
        : ctx.localPlayer.vehicle
          ? VEHICLES[ctx.localPlayer.vehicle.type].name +
            ' · ' +
            seatName(ctx.localPlayer.seat) +
            ' · ' +
            Math.round(ctx.localPlayer.hp) +
            ' PV · Carburant ' +
            Math.ceil(ctx.remainingFuel()) +
            ' s · Munitions ' +
            (ctx.localPlayer.vehicle.supplies?.ammo[ctx.currentAmmoKey()] !== undefined
              ? ctx.aircraftFire.available(
                  ctx.localPlayer.vehicle.id,
                  ctx.localPlayer.seat ?? '',
                  ctx.localPlayer.vehicle.supplies,
                  ctx.currentAmmoKey(),
                )
              : '—') +
            (ctx.localPlayer.vehicle.supplies?.ammo.bomb !== undefined
              ? ' · Bombes ' + Math.floor(ctx.localPlayer.vehicle.supplies.ammo.bomb) + ' · Espace'
              : '') +
            (ctx.localPlayer.vehicle.supplies?.ammo.he !== undefined
              ? ' · HE ' +
                Math.floor(ctx.localPlayer.vehicle.supplies.ammo.he) +
                ' / AP ' +
                Math.floor(ctx.localPlayer.vehicle.supplies.ammo.ap) +
                ' · Actif ' +
                (availableShell(
                  ctx.localPlayer.vehicle.supplies.ammo,
                  ctx.localPlayer.selectedShell,
                ) || 'vide') +
                ' · Clic : canon · Espace : coaxiale'
              : '') +
            (ctx.localPlayer.vehicle.supplies?.servicing ? ' · Ravitaillement' : '')
          : ctx.selfBase()?.parachute
            ? 'Descente sous voile'
            : 'Échelle ' + MAP.numerator + '/' + MAP.denominator + ' · À pied',
    );
    if (!visible) return;
    // Castor volant passengers: no gun, a chase view they turn with the mouse
    // (or the vertical view, V).
    if (crew && isPassengerSeat(ctx.localPlayer.seat)) {
      ctx.me.setEnabled(true);
      ctx.$('crosshair').classList.toggle('hidden', !ctx.airView());
      if (ctx.airView()) ctx.airViewCamera(deltaSeconds);
      else {
        const orbit = Quaternion.RotationAxis(
          Vector3.UpReadOnly,
          headingOf(orientationOf(ctx.me).asArray()),
        ).multiply(
          Quaternion.RotationYawPitchRoll(
            ctx.turretAim.yaw,
            clamp(ctx.turretAim.pitch, -1.2, 0.6),
            0,
          ),
        );
        const chase = chaseCameraOf(ctx.localPlayer.vehicle?.type);
        ctx.followClear(
          ctx.me.position,
          ctx.me.position.add(
            new Vector3(0, chase.height, chase.distance)
              .scaleInPlace(ACTOR_UNIT)
              .applyRotationQuaternionInPlace(orbit),
          ),
          ctx.velocity,
          deltaSeconds,
        );
        lookAt(
          ctx.camera,
          ctx.me.position.add(
            new Vector3(0, 0, -60).scaleInPlace(ACTOR_UNIT).applyRotationQuaternionInPlace(orbit),
          ),
        );
      }
    } else if (crew) {
      // The seat's post (src/mechanics/turret/client/crew-posts.rules.ts) decides the gun, the sight and the fire.
      const post = crewPost(ownVehicle.type, ctx.localPlayer.seat ?? '');
      if (post.missile) {
        // Space: the guided missile (a second press detonates it); the click keeps the MG.
        const pressed = !!ctx.keys.Space && ctx.controlFocus.active && ctx.canCapture();
        if (pressed && !ctx.localPlayer.missilePressed) ctx.useHeliMissile();
        ctx.localPlayer.missilePressed = pressed;
      } else ctx.localPlayer.missilePressed = false;
      const observing = !!post.observe && !!ctx.keys.KeyC && ctx.controlFocus.active;
      if (post.heavyGun && (ctx.mouseFire || ctx.uiWeaponFire) && !observing && ctx.canCapture())
        ctx.fireHeavy();
      if (ctx.controlFocus.active && !observing)
        ctx.turretAim.pitch = ctx.clampTurretPitch(
          ctx.turretAim.pitch,
          post.pitch.min,
          post.pitch.max,
        );
      if (post.sight === 'chin') {
        if (ctx.controlFocus.active && ctx.canCapture())
          stepHeliAim(ctx.heliTurretAim, ctx.turretAim, deltaSeconds);
        else Object.assign(ctx.turretAim, ctx.heliTurretAim);
      }
      const direction = ctx.weaponDirection(),
        mount: TransformNode = nodeData(ctx.me).turrets[post.mount],
        up = new Vector3(0, 1, 0).applyRotationQuaternionInPlace(orientationOf(ctx.me));
      aimGun(mount, direction, worldOrientation(mount.parent as TransformNode));
      if (post.recoil) applyGunRecoil(nodeData(mount).barrel, ctx.gunRecoilFor(ownVehicle.id));
      mount.computeWorldMatrix(true);
      const scoped = post.sight === 'scope';
      const view =
        post.sight === 'chin'
          ? ctx.heliGunnerView(mount, direction, up)
          : scoped
            ? tankSight(mount, direction, up, observing ? ctx.freeLook : null)
            : gunnerView(mount, direction, up, post.sight === 'belly');
      // Through a scope or the chin turret, the gun and the hull stay in view.
      if (scoped || post.sight === 'chin') ctx.me.setEnabled(true);
      ctx.camera.position.copyFrom(view.eye);
      if (post.sightOnBarrel)
        worldOrientation(
          nodeData(mount).pitch,
          (ctx.camera.rotationQuaternion ??= new Quaternion()),
        );
      else lookAt(ctx.camera, view.target, up);
      ctx.$('crosshair').classList.remove('hidden', 'offscreen');
      const interval =
        gunOf(vehicleMagazines(ownVehicle.type), ctx.currentAmmoKey())?.intervalSeconds ?? null;
      ctx.localPlayer.shooting =
        interval !== null &&
        !observing &&
        // With a heavy gun, Space is the coaxial MG (secondary); everyone else fires with the click.
        ((ctx.controlFocus.active && (scoped ? ctx.keys.Space : ctx.mouseFire)) ||
          (!scoped && ctx.uiWeaponFire)) &&
        ctx.canCapture() &&
        ctx.hasAmmo();
      const burst = advanceAutomaticFire(
        ctx.localPlayer.cooldown,
        deltaSeconds,
        (interval ?? GUNNER_INTERVAL) * (1 / (ctx.snap?.balance?.fireRate ?? 1)),
        ctx.localPlayer.shooting,
      );
      ctx.localPlayer.cooldown = burst.cooldown;
      for (let shot = 0; shot < burst.shots; shot++)
        ctx.bullet(view.muzzle, spreadDirection(direction), TRACER_COLOR, true);
    }
    updateStations(deltaSeconds);
  }
  /**
   * A snapshot vehicle with the motion it is shown with: its pilot's relayed motion, or the
   * server's state when none arrived lately.
   */
  function receivedOf(vehicle: SnapshotVehicle): Received {
    const seat = vehicle.seats.find((seat) => seat.seat === 'pilot'),
      pilot = pilotOf(ctx.snap, seat?.pilot),
      relayed = pilot ? ctx.relayedVehicleMotion(vehicle.id, pilot.id) : null;
    return {
      vehicle,
      motion: relayed ?? vehicle.state,
      pilotMotion: pilot ? ctx.remoteMotion(pilot) : null,
      piloted: !!relayed,
      pilot,
    };
  }
  function updateOthers(deltaSeconds: number) {
    if (!ctx.snap) return;
    const drivenId =
      ctx.localPlayer.seat === 'pilot' ? (ctx.localPlayer.vehicle?.id ?? null) : null;
    ctx.fleet.update(ctx.snap.vehicles || [], receivedOf, deltaSeconds, {
      drivenId,
      snapshotAgeSeconds: Math.min(
        0.25,
        Math.max(0, (performance.now() - (ctx.snap.receivedAt || 0)) / 1000),
      ),
      airView: ctx.airView(),
      aboardId: ctx.localPlayer.vehicle?.id ?? null,
      local: {
        hp: ctx.localPlayer.hp,
        velocity: ctx.velocity,
        landed: !!ctx.localPlayer.landed,
        steer: ctx.localPlayer.vehicle?.state.steer ?? 0,
      },
      solids: ctx.solids(),
      pilots: ctx.snap.pilots,
      engineSmoke: ctx.engineSmoke,
      airRibbons: ctx.airRibbons,
    });
    // Turrets, recoil and the rounds the other players fire (src/mechanics/machine-gun/client/vehicle-guns.system.ts).
    vehicleGuns(ctx.fleet.world, deltaSeconds, {
      now: performance.now(),
      localId: ctx.id,
      drivenId,
      fireRate: ctx.snap?.balance?.fireRate ?? 1,
      pilots: ctx.snap.pilots,
      mouseDirection: ctx.mouseDirection,
      localMotion: ctx.pilotMotion,
      remoteMotion: ctx.remoteMotion,
      remoteFired: ctx.remoteFired,
      bullet: ctx.bullet,
      vehicleColor: ctx.vehicleColor,
      gunRecoilFor: ctx.gunRecoilFor,
      trackTankShots: ctx.trackTankShots,
    });
    const zones = serviceZoneList(
      ctx.stations,
      ctx.snap.vehicles || [],
      (type) => VEHICLE_PROFILES[type]?.supplyPoint,
    );
    ctx.serviceZones.update(zones, (zone) =>
      zone.vehicle !== undefined ? ctx.fleet.modelOf(zone.vehicle)?.position : null,
    );
  }
  function renderCrew() {
    const snap = ctx.snap,
      self = pilotOf(snap, ctx.id),
      panel = ctx.$('crewPanel');
    if (!panel) return;
    const vehicle = snap?.vehicles.find((vehicle) => vehicle.id === self?.vehicle_id);
    const previous = ctx.activeTransfer?.id;
    ctx.activeTransfer =
      snap?.seatRequests.find(
        (seatRequest) =>
          (seatRequest.requester === ctx.id && seatRequest.status === 'signing') ||
          (seatRequest.recipient === ctx.id && seatRequest.status === 'offered'),
      ) || null;
    if (ctx.activeTransfer && ctx.activeTransfer.id !== previous) {
      ctx.boardingOpen = true;
      ctx.releaseMouse();
      ctx.paperContext = '';
    }
    panel.classList.toggle(
      'hidden',
      !vehicle || seatsOf(VEHICLES[vehicle.type].seating).length < 2,
    );
    const renderKey = JSON.stringify([
      self?.vehicle_id,
      self?.seat,
      vehicle?.seats,
      snap?.seatRequests,
    ]);
    if (renderKey === ctx.crewRenderKey) return;
    ctx.crewRenderKey = renderKey;
    panel.replaceChildren();
    if (!snap || !self || !vehicle) return;
    const title = document.createElement('strong');
    showText(title, 'Postes du ' + VEHICLES[vehicle.type].name);
    panel.append(title);
    const pending = snap.seatRequests.find(
      (seatRequest) => seatRequest.requester === ctx.id || seatRequest.recipient === ctx.id,
    );
    if (pending) {
      const status = document.createElement('p');
      showText(
        status,
        pending.status === 'offered'
          ? 'Demande signée · attente du collègue'
          : 'Contrat de transfert à signer',
      );
      panel.append(status);
      const cancel = document.createElement('button');
      showText(cancel, pending.recipient === ctx.id ? 'Refuser l’échange' : 'Annuler la demande');
      cancel.onclick = () => ctx.action('seat-reject', { request: pending.id });
      panel.append(cancel);
      if (ctx.activeTransfer) {
        const open = document.createElement('button');
        showText(open, 'Ouvrir le contrat');
        open.onclick = () => {
          ctx.boardingOpen = true;
          ctx.renderPaper();
        };
        panel.append(open);
      }
    } else
      for (const seat of seatsOf(VEHICLES[vehicle.type].seating)) {
        const occupant = vehicle.seats.find((occupied) => occupied.seat === seat),
          button = document.createElement('button');
        showText(
          button,
          '[' +
            (seatsOf(VEHICLES[vehicle.type].seating).indexOf(seat) + 1) +
            '] ' +
            seatName(seat) +
            (occupant ? ' · ' + (pilotOf(snap, occupant.pilot)?.name || 'Occupé') : ' · Libre') +
            (seat === self.seat ? ' · Vous' : ''),
        );
        button.disabled = seat === self.seat;
        button.classList.toggle('currentSeat', seat === self.seat);
        button.onclick = () => ctx.action('seat-request', { seat });
        panel.append(button);
      }
  }
  return { updateVehicles, updateOthers, renderCrew };
}

/** The functions this module gives the game. */
export type VehicleFrame = ReturnType<typeof createVehicleFrame>;
