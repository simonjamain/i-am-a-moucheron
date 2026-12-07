// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import { createVehicleGuns } from '../../mechanics/machine-gun/client/vehicle-guns.system.ts';
import type { Untyped } from '../../common/types.ts';
import type { SeatRequest } from '../../mechanics/vehicle/room-vehicle.components.ts';
import type { WalkBody } from '../../mechanics/walking/walk-arena.components.ts';
import type { CombatFrame } from '../../mechanics/projectile/client/combat.frame.ts';
import type { HeavyWeapons } from '../../mechanics/heavy-gun/client/heavy-weapons.frame.ts';
import type { Boarding } from '../../mechanics/seating/client/boarding.frame.ts';
import type { EquipmentStation } from '../../mechanics/shop/shop.rules.ts';
import type { FireBullet } from '../../mechanics/machine-gun/client/gunfire.frame.ts';
import type { RoomAction, RoomApi } from '../../engine/net/room-command.ts';
import type { LocalMotion } from '../../mechanics/seating/client/boarding.frame.ts';
import type { AircraftFire } from '../../mechanics/machine-gun/aircraft-fire.rules.ts';
import type { CombatEffects } from '../../mechanics/heavy-gun/blast.rules.ts';
import type { ControlFocus } from '../../common/control-focus.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { ServiceZones } from '../../mechanics/supply-point/service-zones.view.ts';
import type { ServerClock } from '../../engine/net/server-clock.ts';
import type { SolidQuery } from '../../engine/physics/solid-query.ts';
import type { GameSound } from '../../mechanics/sound/client/game-sound.sound.ts';
import type { AirRibbons } from '../../mechanics/flight/air-ribbons.view.ts';
import type { EngineSmoke } from '../../mechanics/durability/engine-smoke.view.ts';
import type {
  FleetView,
  Received,
  SnapshotVehicle,
} from '../../mechanics/vehicle/client/fleet.view.ts';
import type { LocalPlayer } from '../../mechanics/player/local-player.components.ts';
import { ACTOR_UNIT } from '../../common/scale.ts';
import { HEAVY, gunOf } from '../../mechanics/magazine/armament.rules.ts';
import { HOWITZER } from '../../elements/defenses/antitank/client/antitank.view.ts';
import { MAP } from '../../common/scale.ts';
import { seatName } from '../../catalog/vehicles.ts';
import type { HeavyProjectile } from '../../mechanics/heavy-gun/heavy-sim.system.ts';
import * as THREE from 'three/webgpu';
import { TRACER_COLOR } from '../../mechanics/machine-gun/tracers.view.ts';
import { crewPost } from '../../mechanics/turret/client/crew-posts.rules.ts';

/** Cadence a post without a machine gun keeps its (idle) clock at. */
const GUNNER_INTERVAL = 0.09;
import { VEHICLES } from '../../catalog/vehicles.ts';
import { advanceAutomaticFire } from '../../mechanics/machine-gun/salvos.rules.ts';
import { advanceFuse } from '../../mechanics/heavy-gun/fuse.input.ts';
import { aimGun } from '../../mechanics/base/sortie.rules.ts';
import { applyGunRecoil } from '../../mechanics/heavy-gun/tank-recoil.view.ts';
import { availableShell } from '../../mechanics/magazine/armament.rules.ts';
import { formatDistance } from '../../common/units.ts';
import { gunnerView } from '../../mechanics/base/sortie.rules.ts';
import { headingOf } from '../../mechanics/delivery/airdrop.rules.ts';
import { firesBullets } from '../../catalog/fixed-flak.ts';
import { heavyDcaMuzzle } from '../../elements/defenses/heavy-flak/heavy-flak.rules.ts';
import { howitzerMuzzle } from '../../elements/defenses/antitank/howitzer.rules.ts';
import { isFixedDca } from '../../catalog/fixed-flak.ts';
import { isPassengerSeat } from '../../catalog/vehicles.ts';
import { positionHeavyFlakSight } from '../../elements/defenses/heavy-flak/client/heavy-flak.view.ts';
import { rangeReadout } from '../../mechanics/heavy-gun/fuse.input.ts';
import { serviceZoneList } from '../../mechanics/supply-point/service-zones.view.ts';
import { spreadDirection } from '../../mechanics/heavy-gun/blast.rules.ts';
import { stepHeliAim } from '../../mechanics/rotor/helicopter.rules.ts';
import { tankSight } from '../../mechanics/turret/tank-sight.rules.ts';
import { pilotOf } from '../../mechanics/player/pilot.components.ts';
import { fuseOf } from '../../mechanics/manned-gun/manned-gun.rules.ts';
import { roundsLabel } from '../../mechanics/manned-gun/client/manned-gun.hud.ts';
import { mannedGun } from '../../mechanics/manned-gun/manned-gun.rules.ts';
import { chaseCameraOf } from '../../mechanics/chase-camera/client/chase-camera.rules.ts';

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
  readonly camera: THREE.PerspectiveCamera;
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
  readonly followClear: (
    target: THREE.Vector3Like,
    wanted: THREE.Vector3Like,
    velocity: THREE.Vector3,
    deltaSeconds: number,
  ) => void;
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
  readonly localMotion: () => LocalMotion;
  readonly localPlayer: LocalPlayer;
  readonly localShots: Map<string, HeavyProjectile>;
  me: THREE.Object3D;
  readonly mouseDirection: THREE.Vector3;
  mouseFire: boolean;
  readonly notify: (message: string, seconds?: number) => void;
  paperContext: string;
  readonly releaseMouse: () => void;
  readonly remainingFuel: Boarding['remainingFuel'];
  readonly remoteFired: (
    model: unknown,
    role: string,
    shooter: string | null | undefined,
    motion: {
      rounds?: unknown;
      skids?: unknown;
      [field: string]: unknown;
    },
    deltaSeconds: number,
    interval: number,
    firing: boolean,
  ) => (number | null)[];
  readonly remoteMotion: (pilot: Untyped) => any;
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
  readonly turrets: (THREE.Object3D | null)[];
  uiWeaponFire: boolean;
  readonly useHeliMissile: () => Promise<void> | undefined;
  readonly vehicleColor: () => THREE.Color;
  readonly velocity: THREE.Vector3;
  readonly weaponDirection: () => THREE.Vector3;
  readonly wearAppearance: (
    model: THREE.Object3D | null | undefined,
    pilotId: string | null,
  ) => void;
}

export function createVehicleFrame(ctx: VehicleFrameContext) {
  // Turrets, recoil and the rounds others fire from the room's vehicles.
  const vehicleGuns = createVehicleGuns(THREE);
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
    ctx.$('parachuteToggle').textContent = ctx.selfBase()?.parachute
      ? 'Replier · Espace'
      : 'Parachute · Espace';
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
    ctx.$('fuseDistance').textContent =
      formatDistance(MAP.metres(rangeReadout(ctx.localPlayer.flakRange).metres)) +
      ' · Shift / Ctrl';
    const occupiedStation =
      ctx.localPlayer.turret >= 0 ? ctx.stations[ctx.localPlayer.turret] : null;
    ctx.$('vehicleState').textContent = occupiedStation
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
          : 'Échelle ' + MAP.numerator + '/' + MAP.denominator + ' · À pied';
    if (!visible) return;
    // Castor volant passengers: no gun, a chase view they turn with the mouse
    // (or the vertical view, V).
    if (crew && isPassengerSeat(ctx.localPlayer.seat)) {
      ctx.me.visible = true;
      ctx.$('crosshair').classList.toggle('hidden', !ctx.airView());
      if (ctx.airView()) ctx.airViewCamera(deltaSeconds);
      else {
        const orbit = new THREE.Quaternion()
          .setFromAxisAngle(new THREE.Vector3(0, 1, 0), headingOf(ctx.me.quaternion.toArray()))
          .multiply(
            new THREE.Quaternion().setFromEuler(
              new THREE.Euler(
                THREE.MathUtils.clamp(ctx.turretAim.pitch, -1.2, 0.6),
                ctx.turretAim.yaw,
                0,
                'YXZ',
              ),
            ),
          );
        const chase = chaseCameraOf(ctx.localPlayer.vehicle?.type);
        ctx.followClear(
          ctx.me.position,
          ctx.me.position
            .clone()
            .add(
              new THREE.Vector3(0, chase.height, chase.distance)
                .multiplyScalar(ACTOR_UNIT)
                .applyQuaternion(orbit),
            ),
          ctx.velocity,
          deltaSeconds,
        );
        ctx.camera.up.set(0, 1, 0);
        ctx.camera.lookAt(
          ctx.me.position
            .clone()
            .add(new THREE.Vector3(0, 0, -60).multiplyScalar(ACTOR_UNIT).applyQuaternion(orbit)),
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
        mount = ctx.me.userData.turrets[post.mount],
        up = new THREE.Vector3(0, 1, 0).applyQuaternion(ctx.me.quaternion);
      aimGun(THREE, mount, direction, mount.parent.getWorldQuaternion(new THREE.Quaternion()));
      if (post.recoil) {
        applyGunRecoil(mount.userData.barrel, ctx.gunRecoilFor(ownVehicle.id));
        mount.updateWorldMatrix(true, true);
      }
      const scoped = post.sight === 'scope';
      const view =
        post.sight === 'chin'
          ? ctx.heliGunnerView(mount, direction, up)
          : scoped
            ? tankSight(THREE, mount, direction, up, observing ? ctx.freeLook : null)
            : gunnerView(THREE, mount, direction, up, post.sight === 'belly');
      // Through a scope or the chin turret, the gun and the hull stay in view.
      if (scoped || post.sight === 'chin') ctx.me.visible = true;
      ctx.camera.position.copy(view.eye);
      ctx.camera.up.copy(up);
      if (post.sightOnBarrel) mount.userData.pitch.getWorldQuaternion(ctx.camera.quaternion);
      else ctx.camera.lookAt(view.target);
      ctx.$('crosshair').classList.remove('hidden', 'offscreen');
      const interval = gunOf(ownVehicle.type, ctx.currentAmmoKey())?.intervalSeconds ?? null;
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
        ctx.bullet(view.muzzle, spreadDirection(THREE, direction), TRACER_COLOR, true);
    }
    for (let index = 0; index < ctx.turrets.length; index++) {
      const gun = ctx.turrets[index];
      if (!gun) continue;
      const station = ctx.stations[index],
        occupant = ctx.snap?.pilots.find(
          (pilot) =>
            pilot.life === 'alive' && pilot.mode === 'turret' && pilot.state.turret === index,
        );
      const heavyDca = station.kind === 'dcaHeavy';
      const self = index === ctx.localPlayer.turret;
      gun.userData.person.visible = !!occupant && isFixedDca(station.kind) && !(self && heavyDca);
      if (occupant && gun.userData.person.visible) {
        ctx.wearAppearance(gun.userData.person, occupant.id);
        gun.userData.person.userData.animate?.(deltaSeconds, { seated: true });
      }
      const howitzer = gun.userData.howitzer;
      howitzer?.tick(deltaSeconds); // recoil keeps returning to battery after the gunner leaves
      if (!self && !occupant) {
        gun.userData.rapidCooldown = 0;
        gun.userData.rapidQueue?.clear();
        continue;
      }
      const motion = self ? null : ctx.remoteMotion(occupant);
      let direction = self
        ? ctx.turretDirection()
        : new THREE.Vector3().fromArray(motion.turretDirection || [0, 0.3, -1]).normalize();
      // Issue #113: the howitzer slews at its traverse/elevation rates and fires
      // where its barrel really points; other guns follow the aim directly.
      if (howitzer) direction = howitzer.aim(deltaSeconds, direction, gun.quaternion);
      else {
        gun.userData.yaw.userData.pitch = gun.userData.pitch;
        aimGun(THREE, gun.userData.yaw, direction, gun.quaternion);
      }
      gun.updateWorldMatrix(true, true);
      const muzzleNode = gun.userData.muzzles[gun.userData.barrel % gun.userData.muzzles.length];
      const muzzle = muzzleNode.getWorldPosition(new THREE.Vector3());
      const interval =
        (mannedGun(station.kind)?.interval ?? 0) / (ctx.snap?.balance?.fireRate ?? 1);
      if (self) {
        if (ctx.controlFocus.active) {
          if (fuseOf(station.kind) === 'time')
            ctx.localPlayer.flakRange = advanceFuse(
              ctx.localPlayer.flakRange,
              ctx.keys,
              deltaSeconds,
            );
          ctx.turretAim.pitch = ctx.clampTurretPitch(
            ctx.turretAim.pitch,
            howitzer ? HOWITZER.minPitch : -0.1,
            howitzer ? HOWITZER.maxPitch : 1.35,
          );
        }
        ctx.camera.up.set(0, 1, 0);
        if (howitzer) {
          // Gunner's view from behind the breech, looking where the crew aims.
          const aim = ctx.turretDirection(),
            back = new THREE.Vector3(aim.x, 0, aim.z).normalize();
          ctx.camera.position
            .set(station.x, station.y + MAP.metres(2.6), station.z)
            .addScaledVector(back, -MAP.metres(4.5));
          ctx.camera.lookAt(ctx.camera.position.clone().addScaledVector(aim, MAP.metres(100)));
        } else if (heavyDca) {
          positionHeavyFlakSight(THREE, ctx.camera, gun);
        } else {
          ctx.camera.position.set(station.x, station.y + MAP.metres(5), station.z);
          if (isFixedDca(station.kind))
            gun.userData.pitch.getWorldQuaternion(ctx.camera.quaternion);
          else
            ctx.camera.lookAt(
              ctx.camera.position.clone().addScaledVector(direction, MAP.metres(100)),
            );
        }
        ctx.localPlayer.shooting =
          ((ctx.controlFocus.active && ctx.mouseFire) || ctx.uiWeaponFire) &&
          (station.ammo ?? 0) >= 1;
        if (firesBullets(station.kind)) {
          ctx.fireRapidDca(
            station,
            gun,
            direction,
            deltaSeconds,
            interval,
            ctx.localPlayer.shooting,
            true,
          );
        } else if (ctx.localPlayer.shooting && performance.now() > gun.userData.shotAt) {
          gun.userData.shotAt = performance.now() + interval * 1000;
          gun.userData.barrel++;
          const incarnation = pilotOf(ctx.snap, ctx.id)?.incarnation;
          if (howitzer || heavyDca) {
            howitzer?.fire();
            const weapon = heavyDca ? 'dcaHeavy' : 'antitank';
            ctx.combatEffects.muzzle(muzzle, direction, muzzleNode);
            ctx.sound.play('flak', muzzle, { ref: 35 });
            const shot = ctx.id + ':' + weapon + ':' + ++ctx.shotSequence,
              aim = direction.clone().normalize().toArray(),
              launchAt = ctx.serverClock.now(performance.now()) ?? Date.now() + ctx.clockOffset;
            ctx.launchLocal({
              shot,
              weapon,
              vehicle: null,
              station: index,
              shooter: ctx.id,
              p: heavyDca ? heavyDcaMuzzle(station, aim) : howitzerMuzzle(station, aim),
              ...(heavyDca ? { proximity: ctx.localPlayer.mobileProximity } : {}),
              v: aim.map((component) => component * HEAVY[weapon].speed),
              age: 0,
              at: launchAt,
              updated: launchAt,
              wave: ctx.snap?.wave ?? 0,
              radiusFactor: 1,
              bonus: 1,
            });
            ctx
              .api(heavyDca ? 'heavy-dca-fire' : 'antitank-fire', {
                station: index,
                shot,
                incarnation,
                direction: aim,
                ...(heavyDca ? { proximity: ctx.localPlayer.mobileProximity } : {}),
              })
              .then((reply) => ctx.accept(reply))
              .catch((error: Error) => {
                ctx.localShots.delete(shot);
                ctx.notify(error.message, 2);
              });
          } else {
            const shot = ctx.bullet(muzzle, direction, TRACER_COLOR, true, true, muzzleNode);
            if (shot) ctx.action('fixed-dca-fire', { station: index, shot, incarnation });
          }
        }
      } else if (firesBullets(station.kind)) {
        ctx.fireRapidDca(station, gun, direction, deltaSeconds, interval, motion.fire, false);
      } else if (
        motion.fire &&
        (station.ammo ?? 0) >= 1 &&
        performance.now() > gun.userData.shotAt
      ) {
        gun.userData.shotAt = performance.now() + interval * 1000;
        gun.userData.barrel++;
        if (howitzer || heavyDca) {
          // The shell itself arrives with the recorded launch.
          howitzer?.fire();
          ctx.combatEffects.muzzle(muzzle, direction, muzzleNode);
          ctx.sound.play('flak', muzzle, { ref: 35 });
        } else ctx.bullet(muzzle, direction, TRACER_COLOR, false, true, muzzleNode);
      }
    }
  }
  /** A snapshot vehicle with the motion it is shown with: its pilot's relayed motion, or the server's state. */
  function receivedOf(vehicle: SnapshotVehicle): Received {
    const seat = vehicle.seats.find((seat) => seat.seat === 'pilot'),
      pilot = pilotOf(ctx.snap, seat?.pilot);
    return {
      vehicle,
      motion: pilot ? ctx.remoteMotion(pilot) : vehicle.state,
      piloted: !!pilot,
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
      localMotion: ctx.localMotion,
      remoteMotion: ctx.remoteMotion,
      remoteFired: ctx.remoteFired,
      bullet: ctx.bullet,
      vehicleColor: ctx.vehicleColor,
      gunRecoilFor: ctx.gunRecoilFor,
      trackTankShots: ctx.trackTankShots,
    });
    ctx.serviceZones.update(serviceZoneList(ctx.stations, ctx.snap.vehicles || []), (zone) =>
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
    panel.classList.toggle('hidden', !vehicle || VEHICLES[vehicle.type].seats.length < 2);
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
    title.textContent = 'Postes du ' + VEHICLES[vehicle.type].name;
    panel.append(title);
    const pending = snap.seatRequests.find(
      (seatRequest) => seatRequest.requester === ctx.id || seatRequest.recipient === ctx.id,
    );
    if (pending) {
      const status = document.createElement('p');
      status.textContent =
        pending.status === 'offered'
          ? 'Demande signée · attente du collègue'
          : 'Contrat de transfert à signer';
      panel.append(status);
      const cancel = document.createElement('button');
      cancel.textContent =
        pending.recipient === ctx.id ? 'Refuser l’échange' : 'Annuler la demande';
      cancel.onclick = () => ctx.action('seat-reject', { request: pending.id });
      panel.append(cancel);
      if (ctx.activeTransfer) {
        const open = document.createElement('button');
        open.textContent = 'Ouvrir le contrat';
        open.onclick = () => {
          ctx.boardingOpen = true;
          ctx.renderPaper();
        };
        panel.append(open);
      }
    } else
      for (const seat of VEHICLES[vehicle.type].seats) {
        const occupant = vehicle.seats.find((occupied) => occupied.seat === seat),
          button = document.createElement('button');
        button.textContent =
          '[' +
          ((VEHICLES[vehicle.type].seats as readonly string[]).indexOf(seat) + 1) +
          '] ' +
          seatName(seat) +
          (occupant ? ' · ' + (pilotOf(snap, occupant.pilot)?.name || 'Occupé') : ' · Libre') +
          (seat === self.seat ? ' · Vous' : '');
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
