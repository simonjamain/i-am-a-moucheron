// The game's drawing (docs/rendering.md): one Babylon engine on the page's canvas (WebGL 2) and
// the scenes it draws. A scene is right-handed like the game's coordinates (y up, the camera
// looks down -Z); it is lit in linear light into a half-float image, which one pass per camera
// tone-maps (ACES, exposure) and converts to sRGB.
import { Engine } from '@babylonjs/core/Engines/engine.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { Scene } from '@babylonjs/core/scene.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration.js';
import { ImageProcessingPostProcess } from '@babylonjs/core/PostProcesses/imageProcessingPostProcess.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import type { Camera } from '@babylonjs/core/Cameras/camera.js';
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent.js';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore.js';
import '@babylonjs/core/Shaders/ShadersInclude/logDepthVertex.js';
import { linearColor, litMaterial, type ColorValue } from './materials.ts';

/** Highest device pixel ratio drawn: sharper screens are drawn at this ratio and scaled up. */
export const MAX_PIXEL_RATIO = 1.6;
/** Brightness of the image before ACES (three.js's exposure 1.1, which it divided by 0.6). */
const EXPOSURE = 1.1 / 0.6;

// Babylon's fitted ACES (imageProcessingFunctions.fx), on a linear colour after exposure.
const ACES_INPUT = [
  [0.59719, 0.35458, 0.04823],
  [0.076, 0.90834, 0.01566],
  [0.0284, 0.13383, 0.83777],
];
const ACES_OUTPUT = [
  [1.60475, -0.53108, -0.07367],
  [-0.10208, 1.10813, -0.00605],
  [-0.00327, -0.07276, 1.07602],
];
const transform = (matrix: number[][], vector: number[]): number[] =>
  matrix.map((row) => row[0] * vector[0] + row[1] * vector[1] + row[2] * vector[2]);
function toneMapped(linear: number[]): number[] {
  const fitted = transform(ACES_INPUT, linear).map(
    (value) =>
      (value * (value + 0.0245786) - 0.000090537) /
      (value * (0.983729 * value + 0.432951) + 0.238081),
  );
  return transform(ACES_OUTPUT, fitted).map((value) => Math.min(1, Math.max(0, value)));
}

/**
 * The linear colour that comes out of the tone mapping as `color` (a display colour): for what
 * three.js drew with `toneMapped: false`, glowing streaks among them. Solved by fixed-point
 * iteration; channels past what ACES reaches come out as bright as it allows.
 */
export function untonedColor(color: ColorValue): Color3 {
  const target = linearColor(color).asArray();
  let guess = target.map((value) => value / EXPOSURE);
  for (let iteration = 0; iteration < 40; iteration++) {
    const reached = toneMapped(guess.map((value) => value * EXPOSURE));
    guess = guess.map((value, channel) =>
      Math.min(
        64,
        Math.max(0, value * (reached[channel] > 1e-6 ? target[channel] / reached[channel] : 2)),
      ),
    );
  }
  return Color3.FromArray(guess);
}

/**
 * One frame of `engine`: whatever `draw` renders with it. Babylon counts an engine's frames
 * between `beginFrame` and `endFrame`, and reuses from one frame to the next what a frame takes
 * (the uniform buffer of each shadow pass, the materials' caches). A scene rendered outside a
 * counted frame takes new ones at every render and never gives them back: every `scene.render()`
 * of the game goes through here.
 */
export function drawFrame(engine: Engine, draw: () => void): void {
  engine.beginFrame();
  try {
    draw();
  } finally {
    engine.endFrame();
  }
}

/**
 * The engine drawing into `canvas` at the screen's pixel ratio (capped). `preserveDrawingBuffer`:
 * the canvas keeps its picture after a frame, to be read back.
 */
export function createEngine(
  canvas: HTMLCanvasElement,
  options: { alpha?: boolean; preserveDrawingBuffer?: boolean } = {},
): Engine {
  const engine = new Engine(
    canvas,
    true,
    {
      useExactSrgbConversions: true,
      premultipliedAlpha: false,
      alpha: options.alpha ?? false,
      preserveDrawingBuffer: options.preserveDrawingBuffer ?? false,
      stencil: true,
      powerPreference: 'high-performance',
    },
    false,
  );
  engine.setHardwareScalingLevel(1 / Math.min(devicePixelRatio, MAX_PIXEL_RATIO));
  return engine;
}

// Logarithmic depth is written by the fragment only (as three.js did). Babylon also writes it
// into the vertex's clip depth, which bends the near clipping: a large triangle that passes
// behind the eye (floor, walls) loses everything closer than about two metres.
ShaderStore.IncludesShadersStore.logDepthVertex =
  '#ifdef LOGARITHMICDEPTH\nvFragmentDepth=1.0+gl_Position.w;\n#endif\n';

/** A right-handed scene of `engine`, cleared to `background`, tone-mapped by `developImage`. */
export function createScene(engine: Engine, background: ColorValue | null = null): Scene {
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  setBackground(scene, background);
  scene.skipPointerMovePicking = true;
  // The game reads the mouse itself (mousedown on the canvas). Babylon cancels pointerdown by
  // default, which stops the browser from sending mousedown: once Escape had freed the cursor, a
  // click on the scene no longer captured the mouse again.
  scene.preventDefaultOnPointerDown = false;
  scene.preventDefaultOnPointerUp = false;
  // A mesh given no material is drawn lit and white, without Babylon's StandardMaterial.
  scene.defaultMaterial = litMaterial(scene, 'default');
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
 * only the conversion to sRGB). Its camera gets no `developImage`. `toneMapped`: its lit
 * materials tone-map their own colours, as `developImage` would (a figure drawn over the game).
 */
export function createOverlayScene(engine: Engine, { toneMapped = false } = {}): Scene {
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  scene.autoClear = false;
  scene.autoClearDepthAndStencil = false;
  scene.skipPointerMovePicking = true;
  // The game reads the mouse itself (mousedown on the canvas). Babylon cancels pointerdown by
  // default, which stops the browser from sending mousedown: once Escape had freed the cursor, a
  // click on the scene no longer captured the mouse again.
  scene.preventDefaultOnPointerDown = false;
  scene.preventDefaultOnPointerUp = false;
  // A mesh given no material is drawn lit and white, without Babylon's StandardMaterial.
  scene.defaultMaterial = litMaterial(scene, 'default');
  const imageProcessing = scene.imageProcessingConfiguration;
  imageProcessing.toneMappingEnabled = toneMapped;
  imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  imageProcessing.exposure = toneMapped ? EXPOSURE : 1;
  imageProcessing.applyByPostProcess = false;
  return scene;
}

/** Vertical field of view of the game's views (degrees). */
export const VIEW_FOV_DEGREES = 62;
/**
 * A camera the game draws its scene through (the player's, the soul's, the observer's): 62°
 * vertical field of view, from 0.05 mm to 40 office metres (logarithmic depth), oriented by its
 * quaternion, with its own `developImage`.
 */
export function createViewCamera(scene: Scene, name: string): TargetCamera {
  const camera = new TargetCamera(name, Vector3.Zero(), scene, false);
  camera.fov = (VIEW_FOV_DEGREES * Math.PI) / 180;
  camera.minZ = 0.00005;
  camera.maxZ = 40;
  camera.rotationQuaternion = new Quaternion();
  // The rotation alone says where the camera looks and which way is up (`lookAt` takes the up).
  camera.updateUpVectorFromRotation = true;
  developImage(camera);
  return camera;
}
