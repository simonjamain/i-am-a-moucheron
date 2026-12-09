import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector.js';
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import { Camera } from '@babylonjs/core/Cameras/camera.js';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import type { Engine } from '@babylonjs/core/Engines/engine.js';
import { createOverlayScene } from './renderer.ts';
import { facingPlane } from './geometry.ts';
import { unlitMaterial } from './materials.ts';

// Frame counter, top right, drawn in the canvas (not in the HTML): a text texture on a plane,
// drawn over the game's image by a scene of its own, with an orthographic camera in CSS pixels. It shows the frames
// per second and the share of a 60 Hz frame (1/60 s) the main thread spent computing one
// frame. Both are measured over half a second, and the texture is redrawn only at that pace.

/** Length of the measuring window, in seconds. */
export const FPS_WINDOW = 0.5;
/** The frame budget the load is a share of: one 60 Hz frame. */
const FRAME_BUDGET_SECONDS = 1 / 60;
const WIDTH = 128;
const HEIGHT = 22;
const MARGIN = 8;
const INK = '#ece8dc';
const SHADE = 'rgba(11, 33, 31, 0.55)';

/** Sliding measure: call `tick` once a frame; the values change at the end of each window. */
export class FpsMeter {
  private frames = 0;
  private elapsed = 0;
  private busy = 0;
  /** Frames per second. */
  value = 0;
  /** Main-thread time per frame, in percent of a 60 Hz frame. */
  load = 0;

  /**
   * @param busySeconds time the main thread spent on this frame.
   * @returns true when `value` and `load` have just been updated.
   */
  tick(deltaSeconds: number, busySeconds = 0): boolean {
    if (!(deltaSeconds > 0)) return false;
    this.frames++;
    this.elapsed += deltaSeconds;
    this.busy += busySeconds;
    if (this.elapsed < FPS_WINDOW) return false;
    this.value = Math.round(this.frames / this.elapsed);
    this.load = Math.round((100 * this.busy) / this.frames / FRAME_BUDGET_SECONDS);
    this.frames = 0;
    this.elapsed = 0;
    this.busy = 0;
    return true;
  }
}

export interface FpsCounter {
  /**
   * Once a frame, after the game's image: `busySeconds` is the time the main thread spent
   * computing that frame.
   */
  draw(deltaSeconds: number, busySeconds: number): void;
}

/** The counter over `engine`'s images (a small scene of its own, drawn last). */
export function createFpsCounter(engine: Engine): FpsCounter {
  const meter = new FpsMeter();
  const scene = createOverlayScene(engine);
  const texture = new DynamicTexture('fps', { width: WIDTH, height: HEIGHT }, scene, false);
  texture.hasAlpha = true;
  const plane = facingPlane('fps', scene, WIDTH, HEIGHT);
  plane.material = unlitMaterial(scene, 'fps', {
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  // Logarithmic depth needs a perspective camera; this flat overlay has none.
  plane.material.useLogarithmicDepth = false;
  const camera = new TargetCamera('fps', new Vector3(0, 0, 1), scene);
  camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
  camera.rotationQuaternion = Quaternion.Identity();
  camera.minZ = 0;
  camera.maxZ = 2;
  let scale = 0;

  const paint = (pixelRatio: number): void => {
    if (scale !== pixelRatio) {
      scale = pixelRatio;
      texture.scaleTo(Math.ceil(WIDTH * pixelRatio), Math.ceil(HEIGHT * pixelRatio));
    }
    const ctx = texture.getContext() as CanvasRenderingContext2D;
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = SHADE;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = INK;
    ctx.font = "600 14px 'Barlow Condensed', Impact, sans-serif";
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${meter.value} FPS · CPU ${meter.load} %`, WIDTH - 6, HEIGHT / 2 + 1);
    texture.update();
  };

  return {
    draw(deltaSeconds, busySeconds) {
      const pixelRatio = 1 / engine.getHardwareScalingLevel();
      if (meter.tick(deltaSeconds, busySeconds) || scale !== pixelRatio) paint(pixelRatio);
      // Camera in CSS pixels, origin at the bottom left.
      const width = engine.getRenderWidth() / pixelRatio,
        height = engine.getRenderHeight() / pixelRatio;
      camera.orthoLeft = 0;
      camera.orthoRight = width;
      camera.orthoTop = height;
      camera.orthoBottom = 0;
      plane.position.set(width - MARGIN - WIDTH / 2, height - MARGIN - HEIGHT / 2, 0);
      scene.render();
    },
  };
}
