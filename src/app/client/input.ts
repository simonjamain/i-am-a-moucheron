// @ts-nocheck -- typed loosely (parameters `any`); remaining tsc errors to fix, see docs/tasks/refactoring.md.
// Moved out of client.js with its state passed as a context (docs/code-structure.md).
import { ACTOR_UNIT } from '../../common/scale.ts';
import { FLAK } from '../../common/scale.ts';
import { HELI } from '../../vehicles/helicopter.ts';
import { MOBILE_FUSE } from '../../vehicles/mobile-flak.ts';
import { PeerMotion } from '../../engine/net/network.ts';
import * as T from 'three/webgpu';
import { TANK_GUN_MAX_PITCH } from '../../combat/armament.ts';
import { VEHICLES } from '../../vehicles/fleet.ts';
import { activeLayout } from '../../office/layouts.ts';
import { availableShell } from '../../combat/armament.ts';
import { clampProximity } from '../../vehicles/mobile-flak.ts';
import { contextKey } from '../../combat/equipment-controls.ts';
import { equipmentExitAction } from '../../common/control-focus.ts';
import { flightClickAction } from '../../vehicles/mouse-flight.ts';
import { fuseRange } from '../../combat/combat.ts';
import { gameKey } from '../../common/control-focus.ts';
import { jumpWalker } from '../../engine/physics/field-physics.ts';
import { lookDelta } from '../../common/control-focus.ts';
import { lookScale } from '../../common/control-focus.ts';
import { moveTopCursor } from '../../vehicles/castor-top-view.ts';
import { resetTopCursor } from '../../vehicles/castor-top-view.ts';
import { rotateMouseAim } from '../../vehicles/mouse-flight.ts';
import { toggleParachute } from '../../combat/ballistics.ts';
import { zoomAirView } from '../../economy/airdrop.ts';
import { zoomTopView } from '../../vehicles/castor-top-view.ts';

/** What these functions read from the game: $, accept, action, airView, api, appearancePicker, bankUI, bedUI, camera, canCapture, cancelPlacement, canvas, captureMouse, castorTopView, clampTurretPitch, contextHUD, controlFocus, debugTools, flightTuningUI, freeLook, groundActive, groundDefenseUI, groundView, heavenRefuses, holdZoom, inHeaven, jumpPurgatory, keyBindings, keys, localMotion, localPlayer, mouseDirection, notify, placePurchased, purchaseUI, releaseMouse, resetMouseAim, selfBase, sheetOpen, sound, spawnPos, tankCannonSeat, toggleBank, toggleShop, topCursor, track, turretAim, upgradeUI, useAimedPost, vehicleAction, vel, vipUI, waveCouncil, zoomScope. */
export function createInput(ctx: any) {
  function onCanvasPointermove(e: any) {
    if (ctx.groundView.pointer !== e.pointerId || !ctx.groundActive()) return;
    if (
      (ctx.localPlayer.turret >= 0 ||
        (ctx.localPlayer.vehicle && ctx.localPlayer.seat !== 'pilot')) &&
      !ctx.localPlayer.respawnAt
    ) {
      if (
        ctx.localPlayer.vehicle?.type === 'tank' &&
        ctx.localPlayer.seat === 'cannon' &&
        ctx.keys.KeyC
      ) {
        lookDelta(ctx.freeLook, e.clientX - ctx.groundView.x, e.clientY - ctx.groundView.y);
        ctx.groundView.x = e.clientX;
        ctx.groundView.y = e.clientY;
        return;
      }
      ctx.turretAim.yaw -= (e.clientX - ctx.groundView.x) * 0.003;
      ctx.turretAim.pitch = ctx.clampTurretPitch(
        ctx.turretAim.pitch - (e.clientY - ctx.groundView.y) * 0.003,
        ctx.localPlayer.seat === 'ventral'
          ? -1.5
          : ctx.localPlayer.vehicle?.type === 'helicopter'
            ? HELI.minPitch
            : ctx.localPlayer.vehicle?.type === 'tank'
              ? -0.65
              : -0.1,
        ctx.localPlayer.seat === 'ventral'
          ? -0.05
          : ctx.localPlayer.vehicle?.type === 'helicopter'
            ? HELI.maxPitch
            : ctx.tankCannonSeat()
              ? TANK_GUN_MAX_PITCH
              : 1.35,
      );
      ctx.groundView.x = e.clientX;
      ctx.groundView.y = e.clientY;
      return;
    }
    ctx.groundView.yaw -= (e.clientX - ctx.groundView.x) * 0.005;
    ctx.groundView.pitch = T.MathUtils.clamp(
      ctx.groundView.pitch + (e.clientY - ctx.groundView.y) * 0.004,
      -1.52,
      1.52,
    );
    ctx.groundView.x = e.clientX;
    ctx.groundView.y = e.clientY;
  }
  function onWindowPointermove(event: any) {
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
    const scale = lookScale(ctx.camera.fov),
      dx = event.movementX,
      dy = event.movementY;
    if (ctx.airView()) return; // vertical view: keyboard only, no mouse
    if (
      ctx.localPlayer.vehicle?.type === 'tank' &&
      ctx.localPlayer.seat === 'cannon' &&
      ctx.keys.KeyC
    ) {
      lookDelta(ctx.freeLook, dx, dy, scale);
      return;
    }
    if (
      (ctx.localPlayer.turret >= 0 ||
        (ctx.localPlayer.vehicle && ctx.localPlayer.seat !== 'pilot')) &&
      !ctx.localPlayer.respawnAt
    ) {
      ctx.turretAim.yaw -= dx * 0.003 * scale;
      ctx.turretAim.pitch = ctx.clampTurretPitch(
        ctx.turretAim.pitch - dy * 0.003 * scale,
        ctx.localPlayer.seat === 'ventral'
          ? -1.5
          : ctx.localPlayer.vehicle?.type === 'helicopter'
            ? HELI.minPitch
            : ctx.localPlayer.vehicle?.type === 'tank'
              ? -0.65
              : -0.1,
        ctx.localPlayer.seat === 'ventral'
          ? -0.05
          : ctx.localPlayer.vehicle?.type === 'helicopter'
            ? HELI.maxPitch
            : ctx.tankCannonSeat()
              ? TANK_GUN_MAX_PITCH
              : 1.35,
      );
      return;
    }
    if (ctx.localPlayer.onFoot || ctx.localPlayer.respawnAt) {
      ctx.groundView.yaw -= dx * 0.005 * scale;
      ctx.groundView.pitch = T.MathUtils.clamp(
        ctx.groundView.pitch + dy * 0.004 * scale,
        -1.52,
        1.52,
      );
      return;
    }
    if (ctx.castorTopView()) {
      moveTopCursor(ctx.topCursor, dx, dy, {
        width: innerWidth,
        height: innerHeight,
        sensitivity: ctx.flightTuning.mouseSensitivity,
      });
      return;
    }
    if (ctx.keys.KeyC) {
      lookDelta(ctx.freeLook, dx, dy, scale);
      return;
    }
    {
      rotateMouseAim(
        T,
        ctx.mouseDirection,
        ctx.camera.quaternion,
        dx,
        ctx.flightTuning.invertY ? -dy : dy,
        0.0026 * ctx.flightTuning.mouseSensitivity * scale,
      );
    }
  }
  function onCanvasMousedown(event: any) {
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
  function onCanvasWheel(e: any) {
    if (ctx.castorTopView() && ctx.controlFocus.active && ctx.canCapture()) {
      e.preventDefault();
      ctx.localPlayer.topViewHeight = zoomTopView(ctx.localPlayer.topViewHeight, e.deltaY);
      return;
    }
    if (ctx.airView() && ctx.controlFocus.active && ctx.canCapture()) {
      e.preventDefault();
      ctx.localPlayer.airViewHeight = zoomAirView(ctx.localPlayer.airViewHeight, e.deltaY);
      return;
    }
    if (
      (ctx.stations[ctx.localPlayer.turret]?.kind === 'dcaHeavy' ||
        (ctx.localPlayer.vehicle?.type === 'flaktruck' && ctx.localPlayer.seat === 'cannon')) &&
      ctx.controlFocus.active &&
      ctx.canCapture()
    ) {
      e.preventDefault();
      ctx.localPlayer.mobileProximity = clampProximity(
        ctx.localPlayer.mobileProximity - Math.sign(e.deltaY) * MOBILE_FUSE.step,
      );
      return;
    }
    if (ctx.stations[ctx.localPlayer.turret]?.kind === 'dca' && ctx.controlFocus.active) {
      e.preventDefault();
      ctx.localPlayer.flakRange = fuseRange(
        ctx.localPlayer.flakRange - Math.sign(e.deltaY) * FLAK.step,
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
    e.preventDefault();
    ctx.localPlayer.gas = T.MathUtils.clamp(ctx.localPlayer.gas - Math.sign(e.deltaY) * 0.05, 0, 1);
  }
  async function onFormSubmit(e: any) {
    e.preventDefault();
    ctx.$('join').disabled = true;
    ctx.$('error').textContent = 'Connexion au salon…';
    try {
      const code = ctx.$('code').value.toUpperCase();
      let resumeKey;
      try {
        resumeKey = sessionStorage.getItem('moucheron-identity:' + code);
      } catch {}
      const r = await ctx.api('join', {
        name: ctx.$('name').value,
        code,
        resumeKey,
        appearance: ctx.appearancePicker.value,
        layout: activeLayout().id,
      });
      ctx.identityKey = r.resumeKey || null;
      if (r.resumeKey)
        try {
          sessionStorage.setItem('moucheron-identity:' + code, r.resumeKey);
        } catch {}
      ctx.id = r.id;
      if (!(globalThis as any).MOUCHERON_UDP)
        ctx.peerMotion = new PeerMotion({
          self: ctx.id,
          signal: (to: any, message: any) => ctx.api('signal', { id: ctx.id, to, message }),
          onMotion: (peer: any, state: any, time: any, seq: any, captured: any) =>
            ctx.track(peer).push(state, time, seq, 'rtc', captured),
        });
      ctx.room = r.snapshot.code;
      ctx.spawnPos.fromArray(r.state.p);
      ctx.me.position.copy(ctx.spawnPos);
      ctx.vel.fromArray(r.state.v);
      localStorage.setItem('moucheron-name', ctx.$('name').value);
      ctx.joined = true;
      ctx.localPlayer.onFoot = true;
      ctx.appearancePicker.stop();
      ctx.resetMouseAim();
      ctx.accept(r.snapshot);
      ctx.$('lobby').classList.add('hidden');
      ctx.$('shade').classList.add('hidden');
      ctx.$('sceneLabel').classList.add('hidden');
      ctx.$('hud').classList.remove('hidden');
      history.replaceState({}, '', '?room=' + ctx.room);
      ctx.camera.position
        .copy(ctx.me.position)
        .add(new T.Vector3(0, 4, 12).multiplyScalar(ACTOR_UNIT));
      ctx.captureMouse();
    } catch (err: any) {
      ctx.$('error').textContent = err.message;
    } finally {
      ctx.$('join').disabled = false;
    }
  }
  function onWindowKeydown(event: any) {
    if (ctx.$('changelogDialog').open || ctx.$('waveCouncil').open) return; // Escape closes the native dialog.
    if (event.code === 'Escape' && ctx.flightTuningUI.opened) {
      ctx.flightTuningUI.close(false);
      return;
    }
    if (!ctx.joined || ctx.spectating) return;
    if (event.code === 'Escape') {
      ctx.groundDefenseUI.cancel();
      ctx.debugTools.cancel();
      if (ctx.purchaseUI.opened) {
        ctx.purchaseUI.close();
        return;
      }
      if (ctx.vipUI.opened) {
        ctx.vipUI.close();
        return;
      }
      if (ctx.upgradeUI.opened) {
        ctx.upgradeUI.close();
        return;
      }
      if (ctx.bedUI.opened) {
        ctx.bedUI.close();
        return;
      }
      if (ctx.bankUI.opened) {
        ctx.bankUI.close();
        return;
      }
      ctx.cancelPlacement();
      ctx.$('shop').classList.add('hidden');
      ctx.releaseMouse();
      if (ctx.sheetOpen('papers')) ctx.$('paperClose').click();
      return;
    }
    if (
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName) ||
      event.target.isContentEditable ||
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
    if (
      ctx.flightTuningUI.opened ||
      ctx.bankUI.opened ||
      ctx.bedUI.opened ||
      ctx.purchaseUI.opened ||
      ctx.vipUI.opened ||
      ctx.upgradeUI.opened
    )
      return;
    if (interactionKey === 'KeyG') {
      if (!event.repeat && ctx.heavenRefuses()) return;
      if (ctx.groundDefenseUI.handleWheelKey(interactionKey, true, event.repeat))
        event.preventDefault();
      return;
    }
    // Build tools: the click places (src/defenses/client/ground-defense-ui.ts); R orients, except from
    // the Castor volant, whose drops follow the helicopter's heading.
    if (ctx.groundDefenseUI.active && ctx.canCapture() && interactionKey === 'KeyR') {
      event.preventDefault();
      if (!event.repeat && ctx.localPlayer.vehicle?.type !== 'flyingcastor')
        ctx.groundDefenseUI.rotation += Math.PI / 4;
      return;
    }
    if (
      interactionKey === 'KeyV' &&
      ctx.localPlayer.vehicle?.type === 'flyingcastor' &&
      !event.repeat
    ) {
      event.preventDefault();
      ctx.localPlayer.airViewOn = !ctx.localPlayer.airViewOn;
      if (!ctx.localPlayer.airViewOn) ctx.resetMouseAim();
      ctx.notify(
        ctx.localPlayer.airViewOn
          ? 'Vue verticale · ' +
              (ctx.localPlayer.seat === 'pilot'
                ? 'pilotage au clavier, A/E : tourner'
                : 'largage sous l’appareil')
          : 'Vue de vol du Castor volant',
        2,
      );
      return;
    }
    if (interactionKey === 'KeyV' && ctx.localPlayer.vehicle?.type === 'castor' && !event.repeat) {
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
      ctx.vehicleAction(exitAction, { state: ctx.localMotion() });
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
    if (
      interactionKey === 'Space' &&
      !event.repeat &&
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
      (toggleParachute(ctx.selfBase()) || (jumped = jumpWalker(ctx.selfBase())))
    ) {
      event.preventDefault();
      ctx.sound.play('dash', ctx.camera.position, { ref: 8 });
      if (jumped) return;
      ctx.notify(
        ctx.selfBase().parachute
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
      const seat =
        VEHICLES[ctx.localPlayer.vehicle.type as keyof typeof VEHICLES].seats[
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
        seat: ctx.localPlayer.seat,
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
      ctx.stations[ctx.localPlayer.turret]?.kind === 'dca' &&
      ['BracketLeft', 'BracketRight'].includes(code)
    ) {
      ctx.localPlayer.flakRange = fuseRange(
        ctx.localPlayer.flakRange + (code === 'BracketRight' ? FLAK.step : -FLAK.step),
      );
    }
    // R changes the tank gun's shell (HE ↔ AP); it never kills (former test shortcut).
    if (code === 'KeyR' && !event.repeat && ctx.tankCannonSeat()) {
      const ammo = ctx.localPlayer.vehicle.supplies?.ammo || {};
      ctx.localPlayer.selectedShell =
        availableShell(ammo, ctx.localPlayer.selectedShell === 'he' ? 'ap' : 'he') ||
        ctx.localPlayer.selectedShell;
    }
    if (code === 'Space' && !event.repeat) ctx.contextHUD.reveal();
  }
  return {
    onCanvasPointermove,
    onWindowPointermove,
    onCanvasMousedown,
    onCanvasWheel,
    onFormSubmit,
    onWindowKeydown,
  };
}
