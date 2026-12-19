// Pointer ownership is explicit: UI/escape releases it; only a new user gesture
// (canvas click, joining, closing a panel) may request it again. Desktop-first:
// mouse and keyboard only, no touch mode and no gamepad.

/** The canvas and document subsets used (tests pass plain objects). */
export interface FocusCanvas {
  requestPointerLock?: () => unknown;
  focus?: (options?: FocusOptions) => void;
}
export interface FocusDocument {
  pointerLockElement: unknown;
  addEventListener(type: 'pointerlockchange', listener: () => void): void;
  exitPointerLock(): void;
}
export interface ControlFocusOptions {
  canvas: FocusCanvas;
  document: FocusDocument;
  onChange?: (active: boolean) => void;
  onError?: (error: unknown) => void;
  allowed?: () => boolean;
}
export class ControlFocus {
  canvas: FocusCanvas;
  document: FocusDocument;
  onChange: (active: boolean) => void;
  onError: (error: unknown) => void;
  active: boolean;
  allowed: () => boolean;
  wanted: boolean;
  pending: boolean;
  constructor({
    canvas,
    document,
    onChange = () => {},
    onError = () => {},
    allowed = () => true,
  }: ControlFocusOptions) {
    this.canvas = canvas;
    this.document = document;
    this.onChange = onChange;
    this.onError = onError;
    this.active = false;
    this.allowed = allowed;
    this.wanted = false;
    this.pending = false;
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === canvas;
      if (locked && (!this.wanted || !this.allowed())) {
        this.release();
        return;
      }
      this.active = locked;
      if (!locked) this.wanted = false;
      if (this.active) canvas.focus?.({ preventScroll: true });
      onChange(this.active);
    });
  }
  async capture(): Promise<void> {
    if (this.active || this.pending || !this.allowed()) return;
    this.wanted = true;
    this.pending = true;
    try {
      if (!this.canvas.requestPointerLock) throw Error('Pointer Lock unavailable');
      await this.canvas.requestPointerLock();
    } catch (error) {
      this.active = false;
      this.wanted = false;
      this.onChange(false);
      this.onError(error);
    } finally {
      this.pending = false;
    }
  }
  release(): void {
    this.wanted = false;
    this.active = false;
    this.onChange(false);
    if (this.document.pointerLockElement === this.canvas) this.document.exitPointerLock();
  }
}
export function gameKey(event: { key?: string; code: string }): string {
  const key = event.key?.toLowerCase();
  return key && /^[a-z]$/.test(key) ? 'Key' + key.toUpperCase() : event.code;
}
/** Pressed keys by `KeyboardEvent.code` (see gameKey). */
export type KeyMap = Partial<Record<string, boolean>>;
export interface FlightInput {
  pitch: number;
  roll: number;
  yaw: number;
  throttle: number;
}
export function flightInput(keys: KeyMap, active = true): FlightInput {
  if (!active) return { pitch: 0, roll: 0, yaw: 0, throttle: 0 };
  const axis = (positive: boolean, negative: boolean): number =>
    Number(positive) - Number(negative);
  return {
    pitch: axis(!!(keys.ArrowDown || keys.KeyS), !!(keys.ArrowUp || keys.KeyZ || keys.KeyW)),
    roll: axis(!!(keys.ArrowLeft || keys.KeyQ), !!(keys.ArrowRight || keys.KeyD)),
    yaw: axis(!!keys.KeyE, !!keys.KeyA),
    throttle: axis(
      !!(keys.ShiftLeft || keys.ShiftRight),
      !!(keys.ControlLeft || keys.ControlRight),
    ),
  };
}
// Manual keyboard input overrides the mouse instructor on its axis.
// On release the mouse takes over that axis again.
type Steering = Pick<FlightInput, 'pitch' | 'roll' | 'yaw'>;
export function airplaneSteering(assisted: Steering, manual: Steering): Steering {
  return {
    pitch: manual.pitch !== 0 ? manual.pitch : assisted.pitch,
    roll: manual.roll !== 0 ? manual.roll : assisted.roll,
    yaw: manual.yaw !== 0 ? manual.yaw : assisted.yaw,
  };
}
/** Angle one mouse count turns any mouse look (on foot, gunner, free look, flight aim) at the
 * base field of view and sensitivity 1: about 2,500 counts per full turn, 8 cm at 800 DPI. */
export const LOOK_RADIANS_PER_COUNT = 0.0025;
// A mouse count turns the view by a fixed angle, so a zoomed (narrower) view
// would show it as a bigger jump on screen. Scale the angle by the field of
// view so one count moves the same number of pixels zoomed or not.
export const BASE_FOV_DEGREES = 62;
/** `fovRadians`: the camera's vertical field of view, in radians as the renderer keeps it. */
export function lookScale(fovRadians: number, baseDegrees = BASE_FOV_DEGREES): number {
  if (!(fovRadians > 0) || !(baseDegrees > 0)) return 1;
  return Math.min(1, Math.tan(fovRadians / 2) / Math.tan((baseDegrees * Math.PI) / 360));
}
/** `radiansPerCount`: LOOK_RADIANS_PER_COUNT times the player's sensitivity and lookScale. */
export function lookDelta(
  look: { yaw: number; pitch: number },
  dx: number,
  dy: number,
  radiansPerCount: number,
): void {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
  look.yaw -= Math.max(-250, Math.min(250, dx)) * radiansPerCount;
  look.pitch = Math.max(-1.2, Math.min(1.2, look.pitch - dy * radiansPerCount));
}

export function equipmentExitAction({
  key,
  repeat,
  vehicle,
  turret = -1,
  dead = false,
  formOpen = false,
}: {
  key: string;
  repeat?: boolean;
  vehicle?: unknown;
  turret?: number;
  dead?: boolean;
  formOpen?: boolean;
}): 'vehicle-exit' | 'turret' | null {
  if (key !== 'KeyF' || repeat || dead || formOpen) return null;
  return vehicle ? 'vehicle-exit' : turret >= 0 ? 'turret' : null;
}
