// The game's drawing (docs/rendering.md): one Babylon engine on the page's canvas (WebGL 2) and
// the scenes it draws. A scene is right-handed like the game's coordinates (y up, the camera
// looks down -Z); it is lit in linear light into a half-float image, which one pass per camera
// tone-maps (ACES, exposure) and converts to sRGB.
import { Engine } from '@babylonjs/core/Engines/engine.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { Scene } from '@babylonjs/core/scene.js';
import { Color4 } from '@babylonjs/core/Maths/math.color.js';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration.js';
import { ImageProcessingPostProcess } from '@babylonjs/core/PostProcesses/imageProcessingPostProcess.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import type { Camera } from '@babylonjs/core/Cameras/camera.js';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent.js';
import { linearColor, type ColorValue } from './materials.ts';

/** Highest device pixel ratio drawn: sharper screens are drawn at this ratio and scaled up. */
export const MAX_PIXEL_RATIO = 1.6;
/** Brightness of the image before ACES (three.js's exposure 1.1, which it divided by 0.6). */
const EXPOSURE = 1.1 / 0.6;

/** The engine drawing into `canvas` at the screen's pixel ratio (capped). */
export function createEngine(canvas: HTMLCanvasElement, options: { alpha?: boolean } = {}): Engine {
  const engine = new Engine(
    canvas,
    true,
    {
      useExactSrgbConversions: true,
      premultipliedAlpha: false,
      alpha: options.alpha ?? false,
      stencil: true,
      powerPreference: 'high-performance',
    },
    false,
  );
  engine.setHardwareScalingLevel(1 / Math.min(devicePixelRatio, MAX_PIXEL_RATIO));
  return engine;
}

/** A right-handed scene of `engine`, cleared to `background`, tone-mapped by `developImage`. */
export function createScene(engine: Engine, background: ColorValue | null = null): Scene {
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  setBackground(scene, background);
  scene.skipPointerMovePicking = true;
  const imageProcessing = scene.imageProcessingConfiguration;
  imageProcessing.toneMappingEnabled = true;
  imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  imageProcessing.exposure = EXPOSURE;
  imageProcessing.applyByPostProcess = true;
  return scene;
}

/** Clears `scene` to `background` (a display colour, tone-mapped like the rest), or transparent. */
export function setBackground(scene: Scene, background: ColorValue | null): void {
  if (background === null) {
    scene.clearColor = new Color4(0, 0, 0, 0);
    return;
  }
  const color = linearColor(background);
  scene.clearColor = new Color4(color.r, color.g, color.b, 1);
}

/**
 * Draws what `camera` sees into a linear half-float image (4× multisampled), then tone-maps it
 * onto the screen. Every camera that draws a scene gets one.
 */
export function developImage(camera: Camera): ImageProcessingPostProcess {
  const pass = new ImageProcessingPostProcess(
    'image',
    1,
    camera,
    Texture.BILINEAR_SAMPLINGMODE,
    camera.getEngine(),
    false,
    Constants.TEXTURETYPE_HALF_FLOAT,
    camera.getScene().imageProcessingConfiguration,
  );
  pass.samples = 4;
  return pass;
}

/**
 * A scene drawn over another's finished image (no clearing, display colours: no tone mapping,
 * only the conversion to sRGB). Its camera gets no `developImage`.
 */
export function createOverlayScene(engine: Engine): Scene {
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  scene.autoClear = false;
  scene.autoClearDepthAndStencil = false;
  scene.skipPointerMovePicking = true;
  scene.imageProcessingConfiguration.toneMappingEnabled = false;
  scene.imageProcessingConfiguration.applyByPostProcess = false;
  return scene;
}
