import type * as THREE from 'three/webgpu';
import type { Three } from '../../common/types.ts';
import { withoutToneMapping } from './gpu-passes.ts';

// Frame counter, top right, drawn in the canvas (not in the HTML): a text texture on a plane,
// rendered over the game's image with an orthographic camera in CSS pixels. It shows the frames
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
  draw(renderer: THREE.WebGPURenderer, deltaSeconds: number, busySeconds: number): void;
}

export function createFpsCounter(THREE: Three): FpsCounter {
  const meter = new FpsMeter();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, HEIGHT), material);
  const scene = new THREE.Scene();
  scene.add(plane);
  const camera = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  let scale = 0;

  const paint = (pixelRatio: number): void => {
    if (!ctx) return;
    if (scale !== pixelRatio) {
      scale = pixelRatio;
      canvas.width = Math.ceil(WIDTH * pixelRatio);
      canvas.height = Math.ceil(HEIGHT * pixelRatio);
    }
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = SHADE;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = INK;
    ctx.font = "600 14px 'Barlow Condensed', Impact, sans-serif";
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${meter.value} FPS · CPU ${meter.load} %`, WIDTH - 6, HEIGHT / 2 + 1);
    texture.needsUpdate = true;
  };

  return {
    draw(renderer, deltaSeconds, busySeconds) {
      const pixelRatio = renderer.getPixelRatio();
      if (meter.tick(deltaSeconds, busySeconds) || scale !== pixelRatio) paint(pixelRatio);
      const size = renderer.getSize(new THREE.Vector2());
      camera.left = 0;
      camera.right = size.x;
      camera.top = size.y;
      camera.bottom = 0;
      camera.updateProjectionMatrix();
      plane.position.set(size.x - MARGIN - WIDTH / 2, size.y - MARGIN - HEIGHT / 2, 0);
      const target = renderer.getRenderTarget();
      const autoClear = renderer.autoClear;
      renderer.setRenderTarget(null);
      renderer.autoClear = false;
      // Display colours over a frame that is already tone-mapped.
      withoutToneMapping(THREE, renderer, () => renderer.render(scene, camera));
      renderer.autoClear = autoClear;
      renderer.setRenderTarget(target);
    },
  };
}
