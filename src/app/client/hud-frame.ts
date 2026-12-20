// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import { showText } from '../../engine/dom-text.ts';
import { isPassengerSeat } from '../../mechanics/seating/seat-names.rules.ts';
import { ReloadHUD } from '../../mechanics/magazine/client/reload.hud.ts';
import type { WalkBody } from '../../mechanics/walking/walk-arena.components.ts';
import type { Boarding } from '../../mechanics/seating/client/boarding.frame.ts';
import type { HeavyWeapons } from '../../mechanics/heavy-gun/client/heavy-weapons.frame.ts';
import type { EquipmentStation } from '../../mechanics/shop/shop.rules.ts';
import type { TopCursor } from '../../mechanics/builder/client/top-view.view.ts';
import type { OfficeCollider } from '../../world/office/office.view.ts';
import type { BuilderPose } from '../../mechanics/builder/client/build-tool.ui.ts';
import type { AircraftFire } from '../../mechanics/machine-gun/aircraft-fire.rules.ts';
import type { ControlFocus } from '../../common/control-focus.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { GroundDefenseUI } from '../../mechanics/builder/client/build-tool.ui.ts';
import type { FleetView } from '../../mechanics/vehicle/client/fleet.view.ts';
import { ContextHUD } from './hud.ts';
import type { LocalPlayer } from '../../mechanics/player/local-player.components.ts';
import { MAP } from '../../common/scale.ts';
import { OFFICE_LAYOUT } from '../../world/office/office-layout.rules.ts';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { clamp } from '../../engine/clamp.ts';
import {
  nodeData,
  orientationOf,
  projectToScreen,
  worldPosition,
} from '../../engine/render/scene-nodes.ts';
import { ammoCapacity } from '../../mechanics/magazine/logistics.rules.ts';
import { availableShell } from '../../mechanics/magazine/armament.rules.ts';
import { ballisticMarks } from '../../elements/vehicles/tank/tank-reticle.rules.ts';
import { baseWorld } from '../../mechanics/base/base.rules.ts';
import { controlHints } from './live-hud.ts';
import { cursorAmmoText } from './live-hud.ts';
import { cursorStats } from './live-hud.ts';
import { equipmentHUD } from './hud.ts';
import { formatDistance } from '../../common/units.ts';
import { formatSpeed } from '../../common/units.ts';
import { inRadarCoverage } from '../../mechanics/magazine/logistics.rules.ts';
import { missileStatus } from '../../mechanics/magazine/reserve-feedback.rules.ts';
import { reloadProgress } from '../../mechanics/magazine/client/reload.hud.ts';
import { reserveAlerts } from '../../mechanics/magazine/reserve-feedback.rules.ts';
import { seatReloads } from '../../mechanics/magazine/client/reload.hud.ts';
import { vehicleMagazines, vehicleMaxHP } from '../../catalog/vehicles.ts';
import { mannedGun } from '../../mechanics/manned-gun/manned-gun.rules.ts';
import { aimPilotGun, pilotAim } from '../../mechanics/machine-gun/client/vehicle-guns.system.ts';
import { crewPostOf } from '../../mechanics/turret/client/crew-posts.rules.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface HudFrameContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly activeMissile: HeavyWeapons['activeMissile'];
  readonly airView: () => boolean;
  readonly aircraftFire: AircraftFire;
  readonly basePeople: Map<string, TransformNode>;
  readonly camera: TargetCamera;
  readonly canCapture: () => boolean;
  readonly canvas: HTMLElement;
  readonly builderPose: () => BuilderPose | null;
  readonly rearTopView: () => boolean;
  clockOffset: number;
  msgUntil: number;
  readonly colliders: OfficeCollider[];
  readonly controlFocus: ControlFocus;
  readonly currentAmmoKey: () => string;
  readonly fleet: FleetView;
  readonly groundDefenseUI: GroundDefenseUI;
  readonly groundView: {
    yaw: number;
    pitch: number;
    distance: number;
    scene: string;
    pointer: number | null;
    x: number;
    y: number;
  };
  readonly inHeaven: () => boolean;
  readonly insects: Map<number, TransformNode>;
  joined: boolean;
  readonly keys: Record<string, boolean>;
  readonly localPlayer: LocalPlayer;
  me: TransformNode;
  readonly mouseDirection: Vector3;
  readonly nextHeavyTime: HeavyWeapons['nextHeavyTime'];
  placingEquipment: boolean;
  readonly predictedReadyAt: (vehicle: { id: string }, weapon: string) => number;
  readonly reloadNow: () => number;
  readonly remainingFuel: Boarding['remainingFuel'];
  reticleKey: string;
  readonly selfBase: () => WalkBody | undefined;
  snap: RoomSnapshot | null;
  spectating: boolean;
  stations: EquipmentStation[];
  readonly topCursor: TopCursor;
  readonly turretAim: {
    yaw: number;
    pitch: number;
  };
  readonly turrets: (TransformNode | null)[];
  readonly velocity: Vector3;
  walkingSight: boolean;
  // Messages and HUD
  readonly weaponDirection: () => Vector3;
}

// Gauge bars are plain boxes: native <progress> ignores a 4 px height in most browsers.
function setBar(element: HTMLElement, value: number, max: number) {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  (element.firstElementChild as HTMLElement).style.width = ratio * 100 + '%';
}
function setGaugeLabel(element: HTMLElement, label: string, value: string) {
  const strong = document.createElement('strong');
  showText(strong, value);
  element.replaceChildren(label, strong);
}
export function createHudFrame(ctx: HudFrameContext) {
  const contextHUD = new ContextHUD(ctx.$('contextHUD'));
  const radar = ctx.$<HTMLCanvasElement>('radar').getContext('2d')!;
  /** A short message in the middle of the screen, for `seconds`. */
  function notify(message: string, seconds = 2) {
    showText(ctx.$('notice'), message);
    ctx.msgUntil = performance.now() + seconds * 1000;
  }
  const reloadHUD = new ReloadHUD(ctx.$('reloadArcs'));
  function updateAimHUD() {
    const enabled =
      ctx.joined &&
      !ctx.spectating &&
      !ctx.localPlayer.respawnAt &&
      !ctx.localPlayer.onFoot &&
      ctx.localPlayer.turret < 0 &&
      ctx.controlFocus.active &&
      !isPassengerSeat(ctx.localPlayer.seat);
    const aim = ctx.$('mouseAim'),
      gun = ctx.$('crosshair');
    // On foot the single sight is the main one (the dot), as in every vehicle.
    const walking =
      ctx.joined &&
      !ctx.spectating &&
      !ctx.localPlayer.respawnAt &&
      ctx.localPlayer.onFoot &&
      !ctx.localPlayer.vehicle &&
      ctx.localPlayer.turret < 0;
    if (walking !== ctx.walkingSight) {
      ctx.walkingSight = walking;
      if (!walking) gun.classList.remove('hidden');
    }
    if (walking) {
      aim.classList.remove('hidden', 'offscreen');
      aim.style.left = '50%';
      aim.style.top = '50%';
      gun.classList.add('hidden');
      ctx.$('mouseHint').classList.add('hidden');
      return;
    }
    // Vertical view: no mouse steering; the gun sight marks the drop point.
    aim.classList.toggle('hidden', !enabled || ctx.airView());
    ctx.$('mouseHint').classList.toggle('hidden', !enabled);
    ctx.canvas.classList.toggle('mouseFlight', document.pointerLockElement === ctx.canvas);
    if (!enabled) {
      gun.style.left = '50%';
      gun.style.top = '50%';
      return;
    }
    function place(element: HTMLElement, direction: Vector3) {
      if (ctx.airView()) {
        element.classList.remove('offscreen');
        element.style.left = '50%';
        element.style.top = '50%';
        return;
      }
      if (ctx.rearTopView()) {
        element.classList.remove('offscreen');
        element.style.left = (ctx.topCursor.x * 0.5 + 0.5) * innerWidth + 'px';
        element.style.top = (-0.5 * ctx.topCursor.y + 0.5) * innerHeight + 'px';
        return;
      }
      const world = ctx.me.position.add(direction.scale(100));
      const front = Vector3.TransformCoordinates(world, ctx.camera.getViewMatrix()).z < 0;
      const point = projectToScreen(world, ctx.camera);
      element.classList.toggle(
        'offscreen',
        !front || Math.abs(point.x) > 1 || Math.abs(point.y) > 1,
      );
      element.style.left = clamp((point.x * 0.5 + 0.5) * innerWidth, 18, innerWidth - 18) + 'px';
      element.style.top = clamp((-0.5 * point.y + 0.5) * innerHeight, 80, innerHeight - 18) + 'px';
    }
    place(aim, ctx.mouseDirection);
    place(
      gun,
      aimPilotGun(
        pilotAim(
          ctx.localPlayer.vehicle ? ctx.fleet.entity(ctx.localPlayer.vehicle.id) : undefined,
        ),
        orientationOf(ctx.me),
        ctx.mouseDirection,
      ),
    );
  }
  function drawRadar() {
    radar.clearRect(0, 0, 220, 220);
    radar.fillStyle = '#54766640';
    for (const box of ctx.colliders)
      if (box.max.y > 0.01 && box.max.y < OFFICE_LAYOUT.bounds.ceiling * 0.9)
        radar.fillRect(
          110 + box.min.x / 0.04,
          110 + (box.min.z / 0.04) * 0.88,
          (box.max.x - box.min.x) / 0.04,
          ((box.max.z - box.min.z) / 0.04) * 0.88,
        );
    ctx.groundDefenseUI.drawRadar(radar, ctx.snap?.groundDefense);
    radar.strokeStyle = '#77988740';
    radar.lineWidth = 1;
    for (let offset = 22; offset < 220; offset += 44) {
      radar.beginPath();
      radar.moveTo(offset, 0);
      radar.lineTo(offset, 220);
      radar.moveTo(0, offset);
      radar.lineTo(220, offset);
      radar.stroke();
    }
    function dot(point: { x: number; z: number }, colour: string, radius: number) {
      radar.fillStyle = colour;
      radar.beginPath();
      radar.arc(110 + point.x / 0.04, 110 + (point.z / 0.04) * 0.88, radius, 0, Math.PI * 2);
      radar.fill();
    }
    for (const station of ctx.stations.filter((station) => station.kind === 'radar')) {
      const x = 110 + station.x / 0.04,
        z = 110 + (station.z / 0.04) * 0.88;
      radar.strokeStyle = '#a1d7bd65';
      radar.beginPath();
      radar.ellipse(x, z, 2 / 0.04, (2 / 0.04) * 0.88, 0, 0, Math.PI * 2);
      radar.stroke();
      const angle = performance.now() * 0.0006;
      radar.beginPath();
      radar.moveTo(x, z);
      radar.lineTo(x + Math.cos(angle) * 50, z + Math.sin(angle) * 44);
      radar.stroke();
    }
    dot({ x: OFFICE_LAYOUT.bin.x, z: OFFICE_LAYOUT.bin.z }, '#eee5ae', 5);
    for (const insect of ctx.insects.values())
      if (inRadarCoverage(insect.position, ctx.stations)) dot(insect.position, '#efaa74', 3);
    for (const basePerson of ctx.basePeople.values())
      if (basePerson.isEnabled()) dot(basePerson.position, '#8abbb2', 2);
    for (const [, other] of ctx.fleet.models()) dot(other.position, '#8abbb2', 3);
    for (const station of ctx.stations) dot(station, '#f5da91', 2);
    const baseBody = ctx.selfBase();
    const playerPosition =
      ctx.stations[ctx.localPlayer.turret] ??
      (ctx.localPlayer.onFoot && baseBody ? baseWorld(baseBody) : ctx.me.position);
    dot(playerPosition, '#d5ef73', 4);
    const heading =
      ctx.localPlayer.turret >= 0
        ? ctx.turretAim.yaw
        : ctx.localPlayer.onFoot
          ? ctx.groundView.yaw
          : orientationOf(ctx.me).toEulerAngles().y;
    const px = 110 + playerPosition.x / 0.04,
      pz = 110 + (playerPosition.z / 0.04) * 0.88;
    radar.strokeStyle = '#d5ef73';
    radar.beginPath();
    radar.moveTo(px, pz);
    radar.lineTo(px - Math.sin(heading) * 10, pz - Math.cos(heading) * 10);
    radar.stroke();
    radar.font = '10px sans-serif';
    radar.fillStyle = '#9fb9a5';
    radar.fillText('RADAR / BUREAU 01', 9, 15);
  }
  function updateContextHUD() {
    const modal = !ctx.canCapture();
    const model =
      ctx.joined && !modal
        ? equipmentHUD({
            vehicle: ctx.localPlayer.vehicle,
            seat: ctx.localPlayer.seat ?? '',
            turret: ctx.localPlayer.turret >= 0,
            station: ctx.stations[ctx.localPlayer.turret]?.kind || 'dca',
            stationAmmo: ctx.stations[ctx.localPlayer.turret]?.ammo ?? 0,
            dead: !!ctx.localPlayer.respawnAt,
            hp:
              ctx.localPlayer.seat === 'pilot'
                ? ctx.localPlayer.hp
                : (ctx.localPlayer.vehicle?.state.hp ?? ctx.localPlayer.hp),
            speed: ctx.velocity.length(),
            altitude: Math.max(0, ctx.me.position.y),
            gas: ctx.localPlayer.gas,
            fuel: ctx.remainingFuel(),
            ammo: ctx.localPlayer.vehicle
              ? ctx.aircraftFire.available(
                  ctx.localPlayer.vehicle.id,
                  ctx.localPlayer.seat ?? '',
                  ctx.localPlayer.vehicle.supplies,
                  ctx.currentAmmoKey(),
                )
              : 0,
            shell: ctx.localPlayer.selectedShell,
            range: ctx.localPlayer.flakRange,
            proximity: ctx.localPlayer.mobileProximity,
            rounds: (magazine: string) =>
              ctx.localPlayer.vehicle
                ? ctx.aircraftFire.available(
                    ctx.localPlayer.vehicle.id,
                    ctx.localPlayer.seat ?? '',
                    ctx.localPlayer.vehicle.supplies,
                    magazine,
                  )
                : 0,
            heavyReady: (weapon: string) =>
              !ctx.localPlayer.vehicle ||
              ctx.reloadNow() >= ctx.nextHeavyTime(ctx.localPlayer.vehicle, weapon),
            ready:
              ctx.localPlayer.turret < 0 ||
              performance.now() >= (ctx.turrets[ctx.localPlayer.turret]?.metadata?.shotAt ?? 0),
            stall: !ctx.$('stallWarning').classList.contains('hidden'),
          })
        : null;
    contextHUD.update(model);
    const reloading = ctx.localPlayer.vehicle;
    let arcs =
      !modal && !ctx.localPlayer.respawnAt && reloading
        ? seatReloads({
            vehicle: reloading,
            magazines: vehicleMagazines(reloading.type),
            seat: ctx.localPlayer.seat ?? '',
            now: ctx.reloadNow(),
            fireRate: ctx.snap?.balance?.fireRate ?? 1,
            automaticCooldown: ctx.localPlayer.cooldown,
            predicted: (weapon) => ctx.predictedReadyAt(reloading, weapon),
            missileInFlight: !!ctx.activeMissile(),
          })
        : [];
    if (!modal && !ctx.localPlayer.respawnAt && ctx.localPlayer.turret >= 0) {
      const station = ctx.stations[ctx.localPlayer.turret],
        gun = ctx.turrets[ctx.localPlayer.turret];
      const duration =
        ((mannedGun(station?.kind)?.interval ?? 0.09) * 1000) / (ctx.snap?.balance?.fireRate ?? 1);
      arcs = [
        {
          weapon: station?.kind || 'dca',
          progress: reloadProgress(performance.now(), gun?.metadata?.shotAt || 0, duration),
        },
      ];
    }
    reloadHUD.update(arcs);
    const stats =
      !modal && !ctx.localPlayer.respawnAt
        ? cursorStats({
            vehicle: ctx.localPlayer.vehicle,
            seat: ctx.localPlayer.seat ?? '',
            hp:
              ctx.localPlayer.seat === 'pilot'
                ? Math.min(
                    ctx.localPlayer.hp,
                    ctx.localPlayer.vehicle?.state.hp ?? ctx.localPlayer.hp,
                  )
                : (ctx.localPlayer.vehicle?.state.hp ?? ctx.localPlayer.hp),
            speed: Math.hypot(
              ...(ctx.localPlayer.seat === 'pilot'
                ? ctx.velocity.asArray()
                : ctx.localPlayer.vehicle?.state.v || [0, 0, 0]),
            ),
            ammo: ctx.localPlayer.vehicle
              ? ctx.aircraftFire.available(
                  ctx.localPlayer.vehicle.id,
                  ctx.localPlayer.seat ?? '',
                  ctx.localPlayer.vehicle.supplies,
                  ctx.currentAmmoKey(),
                )
              : 0,
          })
        : null;
    const alerts =
      ctx.localPlayer.vehicle && !ctx.localPlayer.respawnAt
        ? reserveAlerts({
            ...ctx.localPlayer.vehicle,
            maxHp: vehicleMaxHP(ctx.localPlayer.vehicle.type),
            magazines: vehicleMagazines(ctx.localPlayer.vehicle.type),
            state: {
              ...ctx.localPlayer.vehicle.state,
              hp: stats?.hp ?? ctx.localPlayer.vehicle.state.hp,
            },
            supplies: { ...ctx.localPlayer.vehicle.supplies, fuel: ctx.remainingFuel() },
          })
        : [];
    if (ctx.localPlayer.turret >= 0 && !ctx.localPlayer.respawnAt)
      alerts.push(
        ...reserveAlerts({
          maxHp: vehicleMaxHP(undefined),
          magazines: {},
          state: { hp: ctx.localPlayer.hp },
          supplies: { ammo: { cannon: ctx.stations[ctx.localPlayer.turret]?.ammo ?? 0 } },
        }),
      );
    if (crewPostOf(ctx.localPlayer)?.missile) {
      const status = missileStatus(
        ctx.localPlayer.vehicle && {
          ...ctx.localPlayer.vehicle,
          magazines: vehicleMagazines(ctx.localPlayer.vehicle.type),
        },
        ctx.snap?.ordnance || [],
        Date.now() + ctx.clockOffset,
      );
      if (status) alerts.push(status);
    }
    ctx.$('reserveAlerts').replaceChildren(
      ...alerts.map((text) => {
        const line = document.createElement('div');
        showText(line, text);
        return line;
      }),
    );
    ctx.$('cursorStats').classList.toggle('hidden', !stats);
    const vehicle = ctx.localPlayer.vehicle;
    if (stats && vehicle) {
      showText(ctx.$('cursorSpeed'), formatSpeed(stats.speed));
      showText(ctx.$('cursorHealth'), Math.ceil(stats.hp) + ' PV');
      showText(
        ctx.$('cursorAmmo'),
        cursorAmmoText({
          vehicle,
          seat: ctx.localPlayer.seat,
          ammoKey: ctx.currentAmmoKey(),
          ammo: stats.ammo,
          proximity: ctx.localPlayer.mobileProximity,
          guiding: !!ctx.activeMissile(),
        }),
      );
      setBar(ctx.$('cursorHPbar'), stats.hp, vehicleMaxHP(vehicle.type));
      setBar(
        ctx.$('cursorAmmoBar'),
        stats.ammo,
        Math.max(
          1,
          ammoCapacity(vehicleMagazines(vehicle.type), ctx.currentAmmoKey(), ctx.snap?.balance),
        ),
      );
      ctx
        .$('cursorAmmoBar')
        .classList.toggle(
          'hidden',
          ammoCapacity(vehicleMagazines(vehicle.type), ctx.currentAmmoKey(), ctx.snap?.balance) <=
            0,
        );
      const fuelPercent = Math.max(
        0,
        Math.min(100, (ctx.remainingFuel() / (300 * (ctx.snap?.balance.fuel ?? 1))) * 100),
      );
      const power = Math.max(
        0,
        Math.min(
          100,
          (ctx.localPlayer.seat === 'pilot' ? ctx.localPlayer.gas : vehicle.state.gas || 0) * 100,
        ),
      );
      setBar(ctx.$('cursorFuel'), fuelPercent, 100);
      setGaugeLabel(ctx.$('cursorFuelLabel'), 'Carburant ', Math.round(fuelPercent) + ' %');
      setBar(ctx.$('cursorGas'), power, 100);
      setGaugeLabel(ctx.$('cursorGasLabel'), 'Gaz ', Math.round(power) + ' %');
      ctx.$('cursorStats').style.left =
        'calc(' + (ctx.$('crosshair').style.left || '50%') + ' + 30px)';
      ctx.$('cursorStats').style.top =
        'calc(' + (ctx.$('crosshair').style.top || '50%') + ' + 22px)';
    }
    ctx.$('commandHelp').classList.toggle('hidden', !ctx.joined);
    // No bank nor workshop in Saint Pierre's sky (docs/purgatory-sky.md).
    for (const button of ['shopOpen', 'bankOpen']) ctx.$(button).hidden = ctx.inHeaven();
    const builder = ctx.builderPose(),
      castorBuilding = !!builder;
    showText(
      ctx.$('commandHelp'),
      controlHints({
        vehicle: ctx.localPlayer.vehicle,
        seat: ctx.localPlayer.seat,
        station:
          ctx.localPlayer.turret >= 0 ? ctx.stations[ctx.localPlayer.turret]?.kind || 'dca' : null,
        dead: !!ctx.localPlayer.respawnAt,
        heaven: ctx.inHeaven(),
        airborne: ctx.selfBase()?.grounded === false,
        placing: ctx.placingEquipment,
        observing: ctx.spectating,
        build: ctx.groundDefenseUI.available(),
        wheel: !!ctx.groundDefenseUI.radial,
        building: ctx.groundDefenseUI.active
          ? {
              mode: ctx.groundDefenseUI.mode,
              castor: castorBuilding,
              air: !!builder?.air,
              anchored: !!(castorBuilding
                ? ctx.groundDefenseUI.trailAnchor
                : ctx.groundDefenseUI.anchor),
            }
          : null,
      }),
    );
    const range = model?.readout;
    ctx.$('aimRange').classList.toggle('hidden', !range);
    if (range) {
      showText(ctx.$('aimDistance'), formatDistance(MAP.metres(range.metres)));
      ctx.$<HTMLProgressElement>('aimGauge').value = range.fraction;
      ctx.$('aimRange').style.left = `calc(${ctx.$('crosshair').style.left || '50%'} + 25px)`;
      ctx.$('aimRange').style.top = `calc(${ctx.$('crosshair').style.top || '50%'} + 18px)`;
    }
  }
  function updateTankReticle() {
    const shown =
      ctx.joined &&
      !ctx.spectating &&
      !!crewPostOf(ctx.localPlayer)?.shells &&
      !ctx.keys.KeyC &&
      !ctx.localPlayer.respawnAt &&
      ctx.canCapture();
    const root = ctx.$('tankReticle');
    root.classList.toggle('hidden', !shown);
    if (!shown) return;
    const tank = ctx.localPlayer.vehicle!;
    const direction = ctx.weaponDirection(),
      weapon =
        availableShell(tank.supplies.ammo, ctx.localPlayer.selectedShell) ||
        ctx.localPlayer.selectedShell;
    const carrier = tank.state.v,
      key = JSON.stringify([
        weapon,
        direction.asArray().map((component) => Math.round(component * 100)),
        carrier.map((component) => Math.round(component * 1000)),
        ctx.camera.fov,
        innerWidth,
        innerHeight,
      ]);
    if (ctx.reticleKey === key) return;
    ctx.reticleKey = key;
    root.replaceChildren();
    const origin = worldPosition(nodeData(nodeData(ctx.me).turrets[0]).muzzle);
    let previousLabelY = -Infinity;
    for (const mark of ballisticMarks(weapon, direction.asArray(), carrier)) {
      const projected = projectToScreen(origin.add(Vector3.FromArray(mark.point)), ctx.camera);
      if (Math.abs(projected.y) > 0.9 || Math.abs(projected.x) > 0.9 || projected.z > 1) continue;
      const pixelY = ((50 - projected.y * 50) * innerHeight) / 100;
      if (Math.abs(pixelY - innerHeight / 2) < 12 || Math.abs(pixelY - previousLabelY) < 14)
        continue;
      previousLabelY = pixelY;
      const tick = document.createElement('span');
      showText(tick, '— ' + formatDistance(mark.metres));
      tick.style.left = 'calc(' + (50 + projected.x * 50) + '% + 12px)';
      tick.style.top = 50 - projected.y * 50 + '%';
      root.append(tick);
    }
  }
  return { notify, contextHUD, updateContextHUD, updateAimHUD, drawRadar, updateTankReticle };
}
