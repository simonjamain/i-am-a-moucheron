// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import { showText } from '../../engine/dom-text.ts';
import type { PaperForms } from '../../mechanics/paperwork/client/paper-forms.frame.ts';
import type { PurgatoryPost } from '../../mechanics/purgatory-queue/client/purgatory.frame.ts';
import type { WalkBody } from '../../mechanics/walking/walk-arena.components.ts';
import type { Purchase } from '../../mechanics/shop/client/purchase.frame.ts';
import type { Boarding } from '../../mechanics/seating/client/boarding.frame.ts';
import type { Arena } from '../../mechanics/walking/walk-arena.components.ts';
import type { EquipmentStation } from '../../mechanics/shop/shop.rules.ts';
import type { JoinedRoom } from '../../engine/net/game-connection.ts';
import type { RoomAction, RoomApi } from '../../engine/net/room-command.ts';
import type { TopCursor } from '../../mechanics/builder/client/top-view.view.ts';
import type { VehicleMotion } from '../../mechanics/vehicle/room-vehicle.components.ts';
import type { HoldZoom } from '../../mechanics/heavy-gun/fuse.input.ts';
import type { ControlFocus } from '../../common/control-focus.ts';
import type { GroundDefenseUI } from '../../mechanics/builder/client/build-tool.ui.ts';
import type { BuilderSpec } from '../../mechanics/builder/builder.components.ts';
import type { GameConnection } from '../../engine/net/game-connection.ts';
import type { GameSound } from '../../mechanics/sound/client/game-sound.sound.ts';
import type { FlightTuningUI } from '../../mechanics/flight/client/flight-tuning.ui.ts';
import type { FlightTuning } from '../../mechanics/flight/flight-tuning.rules.ts';
import type { WaveCouncilUI } from '../../mechanics/waves/client/wave-council.ui.ts';
import type { DebugTools } from './debug-tools.ts';
import type { ContextHUD } from './hud.ts';
import type { LocalPlayer } from '../../mechanics/player/local-player.components.ts';
import { crewPostOf } from '../../mechanics/turret/client/crew-posts.rules.ts';
import { ACTOR_UNIT } from '../../common/scale.ts';
import { FLAK } from '../../common/scale.ts';
import { MOBILE_FUSE } from '../../mechanics/turret/mobile-flak.rules.ts';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { clamp } from '../../engine/clamp.ts';
import { VEHICLES } from '../../catalog/vehicles.ts';
import { seatsOf } from '../../mechanics/seating/seat-posts.rules.ts';
import { activeLayout } from '../../world/office/office-layouts.rules.ts';
import { availableShell } from '../../mechanics/magazine/armament.rules.ts';
import { clampProximity } from '../../mechanics/turret/mobile-flak.rules.ts';
import { contextKey } from '../../mechanics/heavy-gun/fuse.input.ts';
import { equipmentExitAction } from '../../common/control-focus.ts';
import { GROUND_VIEW_DISTANCE } from '../../mechanics/walking/personal-aim.rules.ts';
import { flightClickAction } from '../../mechanics/flight/mouse-flight.rules.ts';
import { fuseRange } from '../../mechanics/heavy-gun/blast.rules.ts';
import { gameKey } from '../../common/control-focus.ts';
import { jumpWalker } from '../../mechanics/walking/walker-fall.rules.ts';
import { lookDelta } from '../../common/control-focus.ts';
import { lookScale } from '../../common/control-focus.ts';
import { LOOK_RADIANS_PER_COUNT } from '../../common/control-focus.ts';
import { moveTopCursor } from '../../mechanics/builder/client/top-view.view.ts';
import { resetTopCursor } from '../../mechanics/builder/client/top-view.view.ts';
import { rotateMouseAim } from '../../mechanics/flight/mouse-flight.rules.ts';
import { toggleParachute } from '../../mechanics/projectile/ballistics.rules.ts';
import { zoomAirView } from '../../mechanics/delivery/airdrop.rules.ts';
import { zoomTopView } from '../../mechanics/builder/client/top-view.view.ts';
import { fuseOf } from '../../mechanics/manned-gun/manned-gun.rules.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface InputContext {
  readonly openPaperForm: PaperForms['openPaperForm'];
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly accept: (reply: unknown, force?: boolean) => void;
  readonly action: RoomAction;
  aimedPurgatory: PurgatoryPost | null;
  readonly airView: () => boolean;
  /** What the local player's vehicle builds (src/mechanics/builder/client/builder.frame.ts). */
  readonly localBuilder: () => BuilderSpec | undefined;
  readonly api: RoomApi;
  readonly appearancePicker: {
    readonly value:
      'aviator' | 'cowboy' | 'frontier' | 'operator' | 'signaler' | 'sky-pilot' | 'sunny' | 'toby';
    readonly active: boolean;
    select: (id: unknown) => void;
    draw(deltaSeconds: number): void;
    stop(): void;
  };
  readonly camera: TargetCamera;
  readonly canCapture: () => boolean;
  readonly cancelPlacement: () => void;
  readonly clearControls: () => void;
  readonly canvas: HTMLElement;
  readonly captureMouse: () => Promise<void>;
  readonly rearTopView: () => boolean;
  readonly clampTurretPitch: Boarding['clampTurretPitch'];
  readonly contextHUD: ContextHUD;
  readonly controlFocus: ControlFocus;
  readonly debugTools: DebugTools;
  flightTuning: FlightTuning;
  readonly flightTuningUI: FlightTuningUI;
  readonly freeLook: {
    yaw: number;
    pitch: number;
  };
  readonly groundActive: () => boolean;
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
  readonly heavenRefuses: () => boolean;
  readonly holdZoom: HoldZoom;
  id: string;
  identityKey: string | null;
  /** The connection to the room: WebTransport, or its WebSocket fallback. */
  readonly inHeaven: () => boolean;
  joined: boolean;
  readonly jumpPurgatory: () => boolean;
  readonly keyBindings: Map<string, string>;
  readonly keys: Record<string, boolean>;
  readonly vehicleMotion: () => VehicleMotion | null;
  readonly localPlayer: LocalPlayer;
  me: TransformNode;
  readonly mouseDirection: Vector3;
  mouseFire: boolean;
  mousePrevious: [number, number] | null;
  aimMouse: [number, number] | null;
  readonly notify: (message: string, seconds?: number) => void;
  peerMotion: GameConnection | null;
  readonly placePurchased: () => Promise<void>;
  placingEquipment: boolean;
  readonly releaseMouse: () => void;
  readonly resetMouseAim: () => void;
  room: string;
  readonly selfBase: () => WalkBody | undefined;
  readonly sheetOpen: Purchase['sheetOpen'];
  soulArena: Arena | null;
  readonly sound: GameSound;
  readonly spawnPos: Vector3;
  spectating: boolean;
  stations: EquipmentStation[];
  readonly toggleBank: () => void;
  readonly toggleShop: () => void;
  readonly topCursor: TopCursor;
  readonly turretAim: {
    yaw: number;
    pitch: number;
  };
  readonly useAimedPost: () => boolean;
  readonly vehicleAction: Boarding['vehicleAction'];
  readonly velocity: Vector3;
  readonly waveCouncil: WaveCouncilUI;
  readonly zoomScope: () => string | null;
}

export function createInput(ctx: InputContext) {
  function onCanvasPointermove(event: PointerEvent) {
    if (ctx.groundView.pointer !== event.pointerId || !ctx.groundActive()) return;
    if (
      (ctx.localPlayer.turret >= 0 ||
        (ctx.localPlayer.vehicle && ctx.localPlayer.seat !== 'pilot')) &&
      !ctx.localPlayer.respawnAt
    ) {
      if (crewPostOf(ctx.localPlayer)?.observe && ctx.keys.KeyC) {
        lookDelta(
          ctx.freeLook,
          event.clientX - ctx.groundView.x,
          event.clientY - ctx.groundView.y,
          0.003,
        );
        ctx.groundView.x = event.clientX;
        ctx.groundView.y = event.clientY;
        return;
      }
      ctx.turretAim.yaw -= (event.clientX - ctx.groundView.x) * 0.003;
      ctx.turretAim.pitch = ctx.clampTurretPitch(
        ctx.turretAim.pitch - (event.clientY - ctx.groundView.y) * 0.003,
        crewPostOf(ctx.localPlayer)?.pitch.min ?? -0.1,
        crewPostOf(ctx.localPlayer)?.pitch.max ?? 1.35,
      );
      ctx.groundView.x = event.clientX;
      ctx.groundView.y = event.clientY;
      return;
    }
    ctx.groundView.yaw -= (event.clientX - ctx.groundView.x) * 0.005;
    ctx.groundView.pitch = clamp(
      ctx.groundView.pitch + (event.clientY - ctx.groundView.y) * 0.004,
      -1.52,
      1.52,
    );
    ctx.groundView.x = event.clientX;
    ctx.groundView.y = event.clientY;
  }
  function onWindowPointermove(event: PointerEvent) {
    if (ctx.groundDefenseUI.radial) {
      ctx.groundDefenseUI.moveWheel(event.movementX, event.movementY);
      return;
    }
    if (
      !ctx.canCapture() ||
      !ctx.controlFocus.active ||
      document.pointerLockElement !== ctx.canvas ||
      event.pointerType !== 'mouse'
    )
      return;
    const radiansPerCount =
        LOOK_RADIANS_PER_COUNT * ctx.flightTuning.mouseSensitivity * lookScale(ctx.camera.fov),
      dx = event.movementX,
      dy = event.movementY;
    if (ctx.airView()) return; // vertical view: keyboard only, no mouse
    if (crewPostOf(ctx.localPlayer)?.observe && ctx.keys.KeyC) {
      lookDelta(ctx.freeLook, dx, dy, radiansPerCount);
      return;
    }
    if (
      (ctx.localPlayer.turret >= 0 ||
        (ctx.localPlayer.vehicle && ctx.localPlayer.seat !== 'pilot')) &&
      !ctx.localPlayer.respawnAt
    ) {
      ctx.turretAim.yaw -= dx * radiansPerCount;
      ctx.turretAim.pitch = ctx.clampTurretPitch(
        ctx.turretAim.pitch - dy * radiansPerCount,
        crewPostOf(ctx.localPlayer)?.pitch.min ?? -0.1,
        crewPostOf(ctx.localPlayer)?.pitch.max ?? 1.35,
      );
      return;
    }
    if (ctx.localPlayer.onFoot || ctx.localPlayer.respawnAt) {
      ctx.groundView.yaw -= dx * radiansPerCount;
      ctx.groundView.pitch = clamp(ctx.groundView.pitch + dy * radiansPerCount, -1.52, 1.52);
      return;
    }
    if (ctx.rearTopView()) {
      moveTopCursor(ctx.topCursor, dx, dy, {
        width: innerWidth,
        height: innerHeight,
        sensitivity: ctx.flightTuning.mouseSensitivity,
      });
      return;
    }
    if (ctx.keys.KeyC) {
      lookDelta(ctx.freeLook, dx, dy, radiansPerCount);
      return;
    }
    {
      rotateMouseAim(
        ctx.mouseDirection,
        ctx.camera.rotationQuaternion!,
        dx,
        ctx.flightTuning.invertY ? -dy : dy,
        radiansPerCount,
      );
    }
  }
  function onCanvasMousedown(event: MouseEvent) {
    if (
      ctx.placingEquipment &&
      ctx.canCapture() &&
      ctx.controlFocus.active &&
      [0, 2].includes(event.button)
    ) {
      event.preventDefault();
      if (event.button === 0) ctx.placePurchased();
      else ctx.cancelPlacement();
      return;
    }
    if (event.button === 0 && ctx.localPlayer.respawnAt && ctx.aimedPurgatory?.use()) {
      event.preventDefault();
      return;
    }
    if (event.button === 0 && ctx.useAimedPost()) {
      event.preventDefault();
      return;
    }
    if (event.button === 1 && !ctx.inHeaven() && ctx.groundDefenseUI.openWheel()) {
      event.preventDefault();
      return;
    }
    if (ctx.groundDefenseUI.radial) return;
    if (
      event.button === 2 &&
      ctx.canCapture() &&
      !ctx.localPlayer.respawnAt &&
      (ctx.localPlayer.vehicle || ctx.localPlayer.turret >= 0)
    ) {
      event.preventDefault();
      if (!ctx.controlFocus.active) ctx.captureMouse();
      ctx.holdZoom.press(ctx.zoomScope());
      return;
    }
    const action = flightClickAction(
      { button: event.button, pointerType: 'mouse' },
      { active: ctx.canCapture(), locked: ctx.controlFocus.active },
    );
    if (action === 'capture') ctx.captureMouse();
    else if (action === 'fire' && ctx.debugTools.active) ctx.debugTools.press();
    else if (action === 'fire' && ctx.groundDefenseUI.active) ctx.groundDefenseUI.press();
    else if (
      action === 'fire' &&
      (!ctx.localPlayer.onFoot || ctx.localPlayer.turret >= 0 || !!ctx.localPlayer.vehicle) &&
      !ctx.localPlayer.respawnAt
    )
      ctx.mouseFire = true;
  }
  function onCanvasWheel(event: WheelEvent) {
    if (ctx.rearTopView() && ctx.controlFocus.active && ctx.canCapture()) {
      event.preventDefault();
      ctx.localPlayer.topViewHeight = zoomTopView(ctx.localPlayer.topViewHeight, event.deltaY);
      return;
    }
    if (ctx.airView() && ctx.controlFocus.active && ctx.canCapture()) {
      event.preventDefault();
      ctx.localPlayer.airViewHeight = zoomAirView(ctx.localPlayer.airViewHeight, event.deltaY);
      return;
    }
    if (
      (fuseOf(ctx.stations[ctx.localPlayer.turret]?.kind) === 'proximity' ||
        crewPostOf(ctx.localPlayer)?.antiAir) &&
      ctx.controlFocus.active &&
      ctx.canCapture()
    ) {
      event.preventDefault();
      ctx.localPlayer.mobileProximity = clampProximity(
        ctx.localPlayer.mobileProximity - Math.sign(event.deltaY) * MOBILE_FUSE.step,
      );
      return;
    }
    if (fuseOf(ctx.stations[ctx.localPlayer.turret]?.kind) === 'time' && ctx.controlFocus.active) {
      event.preventDefault();
      ctx.localPlayer.flakRange = fuseRange(
        ctx.localPlayer.flakRange - Math.sign(event.deltaY) * FLAK.step,
      );
      return;
    }
    if (
      !ctx.joined ||
      ctx.localPlayer.respawnAt ||
      ctx.localPlayer.onFoot ||
      !ctx.controlFocus.active
    )
      return;
    event.preventDefault();
    ctx.localPlayer.gas = clamp(ctx.localPlayer.gas - Math.sign(event.deltaY) * 0.05, 0, 1);
  }
  async function onFormSubmit(event: SubmitEvent) {
    event.preventDefault();
    ctx.$<HTMLButtonElement>('join').disabled = true;
    showText(ctx.$('error'), 'Connexion au salon…');
    try {
      const code = ctx.$<HTMLInputElement>('code').value.toUpperCase();
      let resumeKey;
      try {
        resumeKey = sessionStorage.getItem('moucheron-identity:' + code);
      } catch {}
      const reply = (await ctx.api('join', {
        name: ctx.$<HTMLInputElement>('name').value,
        code,
        resumeKey,
        appearance: ctx.appearancePicker.value,
        layout: activeLayout().id,
      })) as JoinedRoom;
      ctx.identityKey = reply.resumeKey || null;
      if (reply.resumeKey)
        try {
          sessionStorage.setItem('moucheron-identity:' + code, reply.resumeKey);
        } catch {}
      ctx.id = reply.id;
      ctx.room = reply.snapshot.code;
      ctx.spawnPos.fromArray(reply.spawn.p);
      ctx.me.position.copyFrom(ctx.spawnPos);
      ctx.velocity.fromArray(reply.spawn.v);
      localStorage.setItem('moucheron-name', ctx.$<HTMLInputElement>('name').value);
      ctx.joined = true;
      ctx.localPlayer.onFoot = true;
      ctx.appearancePicker.stop();
      ctx.resetMouseAim();
      ctx.accept(reply.snapshot);
      ctx.$('lobby').classList.add('hidden');
      ctx.$('shade').classList.add('hidden');
      ctx.$('sceneLabel').classList.add('hidden');
      ctx.$('hud').classList.remove('hidden');
      history.replaceState({}, '', '?room=' + ctx.room);
      ctx.camera.position
        .copyFrom(ctx.me.position)
        .addInPlace(new Vector3(0, 4, 12).scaleInPlace(ACTOR_UNIT));
      ctx.captureMouse();
    } catch (error) {
      showText(ctx.$('error'), (error as Error).message);
    } finally {
      ctx.$<HTMLButtonElement>('join').disabled = false;
    }
  }
  function onWindowKeydown(event: KeyboardEvent) {
    if (
      ctx.$<HTMLDialogElement>('changelogDialog').open ||
      ctx.$<HTMLDialogElement>('waveCouncil').open
    )
      return; // Escape closes the native dialog.
    if (event.code === 'Escape' && ctx.flightTuningUI.opened) {
      ctx.flightTuningUI.close(false);
      return;
    }
    if (!ctx.joined || ctx.spectating) return;
    if (event.code === 'Escape') {
      ctx.groundDefenseUI.cancel();
      ctx.debugTools.cancel();
      const form = ctx.openPaperForm();
      if (form) {
        form.close();
        return;
      }
      ctx.cancelPlacement();
      ctx.$('shop').classList.add('hidden');
      ctx.releaseMouse();
      if (ctx.sheetOpen('papers')) ctx.$('paperClose').click();
      return;
    }
    if (
      (event.target instanceof HTMLElement &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName) ||
          event.target.isContentEditable)) ||
      event.metaKey ||
      event.altKey
    )
      return;
    const interactionKey = gameKey(event);
    if (
      event.code === 'Tab' &&
      !event.repeat &&
      !ctx.waveCouncil.button.hidden &&
      ctx.canCapture()
    ) {
      event.preventDefault();
      ctx.waveCouncil.button.click();
      return;
    }
    if (interactionKey === 'KeyN' && !event.repeat) {
      event.preventDefault();
      ctx.toggleBank();
      return;
    }
    if (ctx.flightTuningUI.opened || ctx.openPaperForm()) return;
    if (interactionKey === 'KeyG') {
      if (!event.repeat && ctx.heavenRefuses()) return;
      if (ctx.groundDefenseUI.handleWheelKey(interactionKey, true, event.repeat))
        event.preventDefault();
      return;
    }
    // Build tools: the click places (src/mechanics/builder/client/build-tool.ui.ts); R orients, except from
    // the Castor volant, whose drops follow the helicopter's heading.
    if (ctx.groundDefenseUI.active && ctx.canCapture() && interactionKey === 'KeyR') {
      event.preventDefault();
      if (!event.repeat && ctx.localBuilder()?.from !== 'airdrop')
        ctx.groundDefenseUI.rotation += Math.PI / 4;
      return;
    }
    if (interactionKey === 'KeyV' && ctx.localBuilder()?.from === 'airdrop' && !event.repeat) {
      event.preventDefault();
      ctx.localPlayer.airViewOn = !ctx.localPlayer.airViewOn;
      if (!ctx.localPlayer.airViewOn) ctx.resetMouseAim();
      ctx.notify(
        ctx.localPlayer.airViewOn
          ? 'Vue de dessus · ' +
              (ctx.localPlayer.seat === 'pilot'
                ? 'pilotage au clavier, A/E : tourner'
                : 'largage sous l’appareil')
          : 'Vue de vol du Castor volant',
        2,
      );
      return;
    }
    if (interactionKey === 'KeyV' && ctx.localBuilder()?.from === 'rear' && !event.repeat) {
      event.preventDefault();
      ctx.localPlayer.castorTacticalView = !ctx.localPlayer.castorTacticalView;
      resetTopCursor(ctx.topCursor);
      ctx.notify(
        ctx.localPlayer.castorTacticalView
          ? 'Vue de dessus · la souris déplace le viseur au sol'
          : 'Vue de conduite du Castor',
        2,
      );
      return;
    }
    const exitAction = equipmentExitAction({
      key: interactionKey,
      repeat: event.repeat,
      vehicle: ctx.localPlayer.vehicle,
      turret: ctx.localPlayer.turret,
      dead: !!ctx.localPlayer.respawnAt,
      formOpen: ctx.sheetOpen('papers'),
    });
    if (exitAction) {
      event.preventDefault();
      ctx.vehicleAction(exitAction, { vehicleMotion: ctx.vehicleMotion() });
      return;
    }
    if (interactionKey === 'KeyP' && !ctx.localPlayer.respawnAt && !event.repeat) {
      event.preventDefault();
      ctx.toggleShop();
      return;
    }
    // Space on foot: open the parachute when falling, else jump (office and purgatory).
    let jumped = false;
    if (
      interactionKey === 'Space' &&
      !event.repeat &&
      ctx.localPlayer.respawnAt &&
      ctx.soulArena &&
      !ctx.sheetOpen('papers') &&
      ctx.$('flightSettingsPanel').classList.contains('hidden') &&
      (jumped = ctx.jumpPurgatory())
    ) {
      event.preventDefault();
      ctx.sound.play('dash', ctx.camera.position, { ref: 8 });
      return;
    }
    const baseBody = ctx.selfBase();
    if (
      interactionKey === 'Space' &&
      !event.repeat &&
      baseBody &&
      ctx.localPlayer.onFoot &&
      !ctx.localPlayer.vehicle &&
      ctx.localPlayer.turret < 0 &&
      !ctx.localPlayer.respawnAt &&
      !ctx.sheetOpen('papers') &&
      !ctx.sheetOpen('bedPanel') &&
      !ctx.sheetOpen('purchasePanel') &&
      ctx.$('flightSettingsPanel').classList.contains('hidden') &&
      ctx.$('bank').classList.contains('hidden') &&
      ctx.$('shop').classList.contains('hidden') &&
      (toggleParachute(baseBody) || (jumped = jumpWalker(baseBody)))
    ) {
      event.preventDefault();
      ctx.sound.play('dash', ctx.camera.position, { ref: 8 });
      if (jumped) return;
      ctx.notify(
        baseBody.parachute
          ? 'Parachute ouvert · Espace pour replier'
          : 'Chute libre · Espace pour ouvrir',
        2,
      );
      return;
    }
    if (
      /^Digit[1-7]$/.test(event.code) &&
      !event.repeat &&
      ctx.canCapture() &&
      ctx.localPlayer.vehicle &&
      !ctx.localPlayer.respawnAt
    ) {
      const seat = seatsOf(VEHICLES[ctx.localPlayer.vehicle.type].seating)[
        Number(event.code.slice(-1)) - 1
      ];
      if (seat && seat !== ctx.localPlayer.seat) {
        event.preventDefault();
        ctx.action('seat-request', { seat });
      }
      return;
    }
    if (!ctx.controlFocus.active) return;
    const code = interactionKey;
    const contextual = contextKey(
      {
        type: ctx.localPlayer.vehicle?.type,
        seat: ctx.localPlayer.seat ?? undefined,
        turret: ctx.localPlayer.turret >= 0,
      },
      code,
    );
    if (contextual) {
      event.preventDefault();
      // Held key: advanceFuse() sweeps the distance every frame until release.
      ctx.keyBindings.set(event.code, code);
      ctx.keys[code] = true;
      return;
    }
    ctx.keyBindings.set(event.code, code);
    if (
      [
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'Space',
        'KeyZ',
        'KeyW',
        'KeyS',
        'KeyQ',
        'KeyD',
        'KeyA',
        'KeyE',
        'KeyC',
        'ShiftLeft',
        'ShiftRight',
        'ControlLeft',
        'ControlRight',
      ].includes(code)
    )
      event.preventDefault();
    ctx.keys[code] = true;

    if (
      fuseOf(ctx.stations[ctx.localPlayer.turret]?.kind) === 'time' &&
      ['BracketLeft', 'BracketRight'].includes(code)
    ) {
      ctx.localPlayer.flakRange = fuseRange(
        ctx.localPlayer.flakRange + (code === 'BracketRight' ? FLAK.step : -FLAK.step),
      );
    }
    // R changes the tank gun's shell (HE ↔ AP); it never kills (former test shortcut).
    if (code === 'KeyR' && !event.repeat && crewPostOf(ctx.localPlayer)?.shells) {
      const ammo = ctx.localPlayer.vehicle?.supplies.ammo || {};
      ctx.localPlayer.selectedShell =
        availableShell(ammo, ctx.localPlayer.selectedShell === 'he' ? 'ap' : 'he') ||
        ctx.localPlayer.selectedShell;
    }
    if (code === 'Space' && !event.repeat) ctx.contextHUD.reveal();
  }
  function onWindowKeyup(event: KeyboardEvent) {
    const code = ctx.keyBindings.get(event.code) || gameKey(event);
    if (ctx.groundDefenseUI.handleWheelKey(code, false)) event.preventDefault();
    ctx.keys[code] = false;
    ctx.keyBindings.delete(event.code);
  }
  function onWindowMouseup(event: MouseEvent) {
    if (event.button === 0) ctx.mouseFire = false;
    if (event.button === 1 && ctx.groundDefenseUI.radial) ctx.groundDefenseUI.finishWheel();
    if (event.button === 2) ctx.holdZoom.reset();
  }
  // Touch drag turns the camera around a body on foot (groundView); the wheel moves it closer.
  function onCanvasPointerdown(event: PointerEvent) {
    if (!ctx.groundActive() || event.pointerType === 'mouse') return;
    ctx.groundView.pointer = event.pointerId;
    ctx.groundView.x = event.clientX;
    ctx.groundView.y = event.clientY;
    ctx.canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
  }
  function onGroundViewWheel(event: WheelEvent) {
    if (!ctx.groundActive()) return;
    event.preventDefault();
    ctx.groundView.distance = Math.min(
      Math.max(ctx.groundView.distance + Math.sign(event.deltaY) * 0.5, GROUND_VIEW_DISTANCE.min),
      GROUND_VIEW_DISTANCE.max,
    );
  }

  const canvas = ctx.canvas;
  canvas.style.touchAction = 'none';
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('pointerdown', onCanvasPointerdown);
  canvas.addEventListener('pointermove', onCanvasPointermove);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    canvas.addEventListener(type, (event) => {
      if (ctx.groundView.pointer === event.pointerId) ctx.groundView.pointer = null;
    });
  canvas.addEventListener('pointerleave', () => {
    ctx.mousePrevious = null;
    ctx.aimMouse = null;
  });
  // Free-cursor position, for aiming at posts (updateAimedPost).
  canvas.addEventListener('mousemove', (event) => {
    ctx.aimMouse = [event.clientX, event.clientY];
  });
  canvas.addEventListener('mousedown', onCanvasMousedown);
  canvas.addEventListener('wheel', onGroundViewWheel, { passive: false });
  canvas.addEventListener('wheel', onCanvasWheel, { passive: false });
  addEventListener('pointermove', onWindowPointermove);
  addEventListener('mouseup', onWindowMouseup);
  addEventListener('keydown', onWindowKeydown);
  addEventListener('keyup', onWindowKeyup);
  addEventListener('blur', () => {
    ctx.groundDefenseUI.cancel();
    ctx.releaseMouse();
    ctx.clearControls();
  });
  ctx.$('captureMouse').onclick = () =>
    ctx.controlFocus.active ? ctx.releaseMouse() : ctx.captureMouse();
  ctx.$('form').addEventListener('submit', onFormSubmit);
  // On-screen keys (touch screens): held while pressed.
  for (const button of document.querySelectorAll<HTMLElement>('[data-key]')) {
    button.onpointerdown = (event) => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      if (!ctx.canCapture()) return;
      ctx.keys[button.dataset.key!] = true;
    };
    button.onpointerup = button.onpointercancel = () => (ctx.keys[button.dataset.key!] = false);
  }
}
