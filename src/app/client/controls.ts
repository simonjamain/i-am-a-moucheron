// The player's grip on the game: mouse capture, keys held, mouse aim and free look, and when
// the mouse or the walking controls may take over (no sheet, dialog or panel open).
import * as THREE from 'three/webgpu';
import { ControlFocus } from '../../common/control-focus.ts';
import { crewPostOf } from '../../mechanics/turret/client/crew-posts.rules.ts';
import type { GunSalvos } from '../../mechanics/machine-gun/salvos.rules.ts';
import type { HoldZoom } from '../../mechanics/heavy-gun/fuse.input.ts';
import type { LocalPlayer } from '../../mechanics/player/local-player.components.ts';

/** What the controls read from the game (src/app/client/client.ts passes `game`). */
export interface ControlsContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly canvas: HTMLElement;
  readonly joined: boolean;
  readonly spectating: boolean;
  readonly me: THREE.Object3D;
  readonly localPlayer: LocalPlayer;
  readonly keys: Record<string, boolean>;
  readonly keyBindings: Map<string, string>;
  readonly freeLook: { yaw: number; pitch: number };
  readonly turretAim: { yaw: number; pitch: number };
  readonly heliTurretAim: { yaw: number; pitch: number };
  readonly mouseDirection: THREE.Vector3;
  readonly mouseCameraQ: THREE.Quaternion;
  mousePrevious: unknown;
  mouseFire: boolean;
  uiWeaponFire: boolean;
  readonly gunSalvos: GunSalvos<unknown>;
  readonly holdZoom: HoldZoom;
  readonly sheetOpen: (id: string) => boolean;
  readonly notify: (message: string, seconds?: number) => void;
}

export function createControls(ctx: ControlsContext) {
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
    ctx.mouseDirection.set(0, 0, -1).applyQuaternion(ctx.me.quaternion);
    ctx.mouseCameraQ.copy(ctx.me.quaternion);
    ctx.mousePrevious = null;
  }
  /** Lets go of every key, trigger and aim offset (focus lost, sheet opened). */
  function clearControls() {
    if (crewPostOf(ctx.localPlayer)?.sight === 'chin')
      Object.assign(ctx.turretAim, ctx.heliTurretAim);
    ctx.gunSalvos.clear();
    ctx.freeLook.yaw = 0;
    ctx.freeLook.pitch = 0;
    ctx.holdZoom.reset();
    ctx.uiWeaponFire = false;
    ctx.mouseFire = false;
    ctx.localPlayer.shooting = false;
    ctx.mousePrevious = null;
    for (const key of Object.keys(ctx.keys)) ctx.keys[key] = false;
    ctx.keyBindings.clear();
  }
  function updateControlHUD() {
    ctx.$('captureMouse').classList.remove('hidden');
    ctx.$('captureMouse').textContent =
      document.pointerLockElement === ctx.canvas
        ? 'Libérer la souris · Échap'
        : 'Capturer la souris';
    ctx.$('flightKeys').textContent =
      'Souris : direction · Clic : tir · Espace : bombes · C : regard libre · Maj/Ctrl : gaz · Échap : curseur';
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
  return {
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
