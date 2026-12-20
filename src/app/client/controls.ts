// The player's grip on the game: mouse capture, keys held, mouse aim and free look, and when
// the mouse or the walking controls may take over (no sheet, dialog or panel open).
import { showText } from '../../engine/dom-text.ts';
import type { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { orientationOf } from '../../engine/render/scene-nodes.ts';
import { ControlFocus } from '../../common/control-focus.ts';
import { crewPostOf } from '../../mechanics/turret/client/crew-posts.rules.ts';
import type { GunSalvos } from '../../mechanics/machine-gun/salvos.rules.ts';
import { HoldZoom } from '../../mechanics/heavy-gun/fuse.input.ts';
import type { LocalPlayer } from '../../mechanics/player/local-player.components.ts';
import { pilotOf } from '../../mechanics/player/pilot.components.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import { mountChangelog } from './changelog.ts';

/** What the controls read from the game (src/app/client/client.ts passes `game`). */
export interface ControlsContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly canvas: HTMLElement;
  readonly joined: boolean;
  readonly id: string;
  readonly snap: RoomSnapshot | null;
  readonly spectating: boolean;
  readonly me: TransformNode;
  readonly localPlayer: LocalPlayer;
  readonly keys: Record<string, boolean>;
  readonly keyBindings: Map<string, string>;
  readonly freeLook: { yaw: number; pitch: number };
  readonly turretAim: { yaw: number; pitch: number };
  readonly heliTurretAim: { yaw: number; pitch: number };
  readonly mouseDirection: Vector3;
  readonly mouseCameraQ: Quaternion;
  mousePrevious: unknown;
  mouseFire: boolean;
  uiWeaponFire: boolean;
  readonly gunSalvos: GunSalvos<unknown>;
  readonly sheetOpen: (id: string) => boolean;
  readonly notify: (message: string, seconds?: number) => void;
}

export function createControls(ctx: ControlsContext) {
  // The zoom held on a weapon, kept while the player stays at the same post (zoomScope).
  const holdZoom = new HoldZoom();
  /** Where the held zoom applies: this vehicle, seat, turret and occupation; null when none. */
  function zoomScope() {
    const player = ctx.localPlayer;
    return ctx.joined &&
      !player.respawnAt &&
      (player.vehicle || player.turret >= 0) &&
      controlFocus.active
      ? JSON.stringify([
          player.vehicle?.id,
          player.seat,
          player.turret,
          pilotOf(ctx.snap, ctx.id)?.occupation,
        ])
      : null;
  }
  /** No sheet, dialog or panel stands between the player and the game. */
  function nothingOpen(): boolean {
    return (
      !ctx.sheetOpen('papers') &&
      !ctx.$<HTMLDialogElement>('changelogDialog').open &&
      !ctx.$<HTMLDialogElement>('waveCouncil').open &&
      !ctx.sheetOpen('bedPanel') &&
      !ctx.sheetOpen('purchasePanel') &&
      ctx.$('flightSettingsPanel').classList.contains('hidden') &&
      ctx.$('bank').classList.contains('hidden') &&
      ctx.$('shop').classList.contains('hidden')
    );
  }
  /** The mouse may be captured: in a room, playing, nothing open. */
  function canCapture(): boolean {
    return ctx.joined && !ctx.spectating && nothingOpen();
  }
  /** The walking (or post, or soul) controls are live. */
  function groundActive(): boolean {
    const player = ctx.localPlayer;
    return (
      ctx.joined &&
      !ctx.spectating &&
      ((player.onFoot && !player.vehicle) || player.turret >= 0 || !!player.respawnAt) &&
      nothingOpen() &&
      controlFocus.active
    );
  }
  function resetMouseAim() {
    ctx.mouseDirection.set(0, 0, -1).applyRotationQuaternionInPlace(orientationOf(ctx.me));
    ctx.mouseCameraQ.copyFrom(orientationOf(ctx.me));
    ctx.mousePrevious = null;
  }
  /** Lets go of every key, trigger and aim offset (focus lost, sheet opened). */
  function clearControls() {
    if (crewPostOf(ctx.localPlayer)?.sight === 'chin')
      Object.assign(ctx.turretAim, ctx.heliTurretAim);
    ctx.gunSalvos.clear();
    ctx.freeLook.yaw = 0;
    ctx.freeLook.pitch = 0;
    holdZoom.reset();
    ctx.uiWeaponFire = false;
    ctx.mouseFire = false;
    ctx.localPlayer.shooting = false;
    ctx.mousePrevious = null;
    for (const key of Object.keys(ctx.keys)) ctx.keys[key] = false;
    ctx.keyBindings.clear();
  }
  function updateControlHUD() {
    ctx.$('captureMouse').classList.remove('hidden');
    showText(
      ctx.$('captureMouse'),
      document.pointerLockElement === ctx.canvas
        ? 'Libérer la souris · Échap'
        : 'Capturer la souris',
    );
    showText(
      ctx.$('flightKeys'),
      'Souris : direction · Clic : tir · Espace : bombes · C : regard libre · Maj/Ctrl : gaz · Échap : curseur',
    );
  }
  ctx.canvas.tabIndex = 0;
  const controlFocus = new ControlFocus({
    canvas: ctx.canvas,
    document,
    allowed: () => canCapture(),
    onChange: () => {
      clearControls();
      updateControlHUD();
    },
    onError: () =>
      ctx.notify(
        'Cliquez dans le décor pour capturer la souris. Si votre navigateur refuse, vérifiez ses autorisations.',
        4,
      ),
  });
  function releaseMouse() {
    controlFocus.release();
  }
  async function captureMouse() {
    if (canCapture()) await controlFocus.capture();
  }
  // The on-screen trigger of touch screens.
  const trigger = ctx.$('turretFire');
  trigger.onpointerdown = (event) => {
    event.preventDefault();
    trigger.setPointerCapture(event.pointerId);
    ctx.uiWeaponFire = true;
  };
  trigger.onpointerup = trigger.onpointercancel = () => (ctx.uiWeaponFire = false);
  // The news dialog lets go of the mouse and the keys while it is open.
  mountChangelog({
    dialog: ctx.$('changelogDialog'),
    trigger: ctx.$('changelogOpen'),
    close: ctx.$('changelogClose'),
    list: ctx.$('changelogEntries'),
    document,
    onOpen: () => {
      releaseMouse();
      clearControls();
    },
  });
  updateControlHUD();
  return {
    holdZoom,
    zoomScope,
    controlFocus,
    canCapture,
    groundActive,
    resetMouseAim,
    clearControls,
    updateControlHUD,
    releaseMouse,
    captureMouse,
  };
}
