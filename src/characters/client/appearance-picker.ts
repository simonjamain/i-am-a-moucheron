import { APPEARANCES, appearanceId, nextAppearance } from '../character-appearances.ts';
import {
  createCharacter,
  loadCharacter,
  characterLoaded,
  CHARACTER_HEIGHT,
} from './character-model.ts';
import type * as THREE from 'three/webgpu';
import {
  fullscreenMaterial,
  fullscreenScene,
  targetUv,
  tsl,
  withoutToneMapping,
} from '../../engine/render/gpu-passes.ts';
import type { AppearanceId } from '../character-appearances.ts';
import type { Three } from '../../common/types.ts';

/** The home screen elements the selector drives. */
export interface AppearancePickerOptions {
  root: HTMLElement;
  label: HTMLElement;
  prev: HTMLElement;
  next: HTMLElement;
  shade?: HTMLElement | null;
  initial?: unknown;
  onChange?: (id: AppearanceId) => void;
}
type Character = ReturnType<typeof createCharacter>;

// Home screen character selector: a small turntable of the chosen appearance
// between the name/room fields and the join button, with previous/next arrows
// (and ←/→ while the selector has focus). Models load on demand (the chosen one
// here, other players' ones in game).
//
// Drawing: after each game frame, draw() renders the turntable with the game
// renderer straight into the game canvas, scissored to the selector's screen
// rectangle; the page leaves that rectangle see-through (the panel colour is a
// box-shadow around it, and the side shade gets a matching mask hole). No second
// WebGL context and no pixel read-back: in Chrome either one left the game
// several times slower for the rest of the session.
// What the page paints over the game image around the selector, redrawn behind
// the model so the selector has no frame of its own: the side shade (#shade,
// linear-gradient(90deg, #0b211fee, transparent 85%)) then the panel colour
// (.appearance box-shadow, #102b29eb). Both are "over" blends of constant colours
// on sRGB values, like WebGL blending on the canvas: result = C + k * game.
export const PANEL_TINT = Object.freeze({ color: [0x10, 0x2b, 0x29], alpha: 0xeb / 255 });
export const SIDE_SHADE = Object.freeze({
  color: [0x0b, 0x21, 0x1f],
  alpha: 0xee / 255,
  end: 0.85,
});
const rgb = (colour: readonly number[]) => colour.map((channel) => channel / 255);
const BAND = { top: 22, bottom: 4 }; // px taken by the title row, and the margin below
export function createAppearancePicker(
  THREE: Three,
  { root, label, prev, next, shade, initial, onChange }: AppearancePickerOptions,
) {
  let value = appearanceId(initial),
    shown: AppearanceId | null = null,
    character: Character | null = null,
    active = true,
    hole = '',
    yaw = -0.35;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#f6f1dc', '#20332f', 2.2));
  const key = new THREE.DirectionalLight('#fff4dc', 2.4);
  key.position.set(1.5, 3, 4);
  scene.add(key);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 20);
  // Panel colour and side shade over the game image (display colours, premultiplied): the
  // output goes through the renderer's own sRGB encoding, so the values are decoded first.
  const { uniform, vec4, float, screenCoordinate, sRGBTransferEOTF } = tsl(THREE);
  const panel = uniform(new THREE.Vector4(...rgb(PANEL_TINT.color), PANEL_TINT.alpha)),
    shade_ = uniform(new THREE.Vector4(...rgb(SIDE_SHADE.color), SIDE_SHADE.alpha)),
    viewWidth = uniform(1);
  const shadeAlpha = shade_.a.mul(
    float(1)
      .sub(screenCoordinate.x.div(viewWidth.mul(SIDE_SHADE.end)))
      .clamp(0, 1),
  );
  const premultipliedColour = panel.rgb
    .mul(panel.a)
    .add(float(1).sub(panel.a).mul(shadeAlpha).mul(shade_.rgb));
  const transmittance = float(1).sub(panel.a).mul(float(1).sub(shadeAlpha));
  const tintMaterial = fullscreenMaterial(
    THREE,
    vec4(sRGBTransferEOTF(premultipliedColour), float(1).sub(transmittance)),
  );
  tintMaterial.blending = THREE.CustomBlending;
  tintMaterial.blendSrc = THREE.OneFactor;
  tintMaterial.blendDst = THREE.OneMinusSrcAlphaFactor;
  tintMaterial.premultipliedAlpha = true;
  const { scene: tint, camera: flat } = fullscreenScene(THREE, tintMaterial);
  // The turntable is drawn off screen, then composited with its own tone mapping: the frame
  // under it is already tone-mapped, and the renderer's tone mapping would run over all of it.
  const { texture, toneMapping } = tsl(THREE);
  const exposure = uniform(1);
  const figure = texture(new THREE.Texture());
  const sample = figure.sample(targetUv(THREE));
  const figureMaterial = fullscreenMaterial(
    THREE,
    vec4(
      toneMapping(
        THREE.ACESFilmicToneMapping,
        exposure,
        sample.rgb.div(sample.a.max(0.0001)),
      ).rgb.mul(sample.a),
      sample.a,
    ),
  );
  figureMaterial.blending = THREE.CustomBlending;
  figureMaterial.blendSrc = THREE.OneFactor;
  figureMaterial.blendDst = THREE.OneMinusSrcAlphaFactor;
  figureMaterial.premultipliedAlpha = true;
  const { scene: figureScene } = fullscreenScene(THREE, figureMaterial);
  let figureTarget: THREE.RenderTarget | null = null;
  const clearColor = new THREE.Color();
  const nameOf = (id: AppearanceId) => APPEARANCES.find((appearance) => appearance.id === id)!.name;
  function show() {
    if (shown === value || !characterLoaded(value)) return;
    if (character) scene.remove(character.container);
    character = createCharacter(THREE, value);
    scene.add(character.container);
    shown = value;
  }
  function select(id: unknown) {
    const chosen = (value = appearanceId(id));
    label.textContent = nameOf(value);
    root.dataset.appearance = value;
    root.setAttribute('aria-busy', String(!characterLoaded(value)));
    loadCharacter(value)
      .then(() => {
        if (value === chosen) root.setAttribute('aria-busy', 'false');
      })
      .catch(() => {
        if (value === chosen) label.textContent = nameOf(value) + ' (indisponible)';
      });
    onChange?.(value);
  }
  const step = (offset: number) => select(nextAppearance(value, offset));
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  root.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    step(event.key === 'ArrowLeft' ? -1 : 1);
  });
  select(value);
  return {
    get value() {
      return value;
    },
    get active() {
      return active;
    },
    select,
    // Called once per game frame, after the frame is rendered, on the home screen.
    draw(renderer: THREE.WebGPURenderer | null | undefined, deltaSeconds: number) {
      if (!active) return;
      // Software fallback renderer: an opaque selector, the name identifies the choice.
      if (!renderer || !(renderer as { isWebGPURenderer?: boolean }).isWebGPURenderer)
        return void root.classList.add('appearance-flat');
      show();
      const box = root.getBoundingClientRect(),
        view = renderer.domElement.getBoundingClientRect();
      // Rounded outward: no unpainted sliver between the drawing and the panel.
      const x = Math.floor(box.left - view.left),
        y = Math.floor(view.bottom - box.bottom),
        width = Math.ceil(box.right - view.left) - x,
        height = Math.ceil(view.bottom - box.top) - y;
      if (width < 1 || height < 1) return;
      // The shade's hole is exactly the drawn rectangle (CSS px from the top-left).
      const rect = [x + view.left, view.bottom - y - height, width, height].map(
        (size) => size + 'px',
      );
      if (rect.join() !== hole) {
        hole = rect.join();
        shade?.style.setProperty('--hole-x', rect[0]);
        shade?.style.setProperty('--hole-y', rect[1]);
        shade?.style.setProperty('--hole-w', rect[2]);
        shade?.style.setProperty('--hole-h', rect[3]);
        shade?.classList.add('appearance-hole');
      }
      // Fit the 1.7 m character between the title row (top) and the name (bottom).
      const band = Math.max(40, height - BAND.top - BAND.bottom),
        visible = (CHARACTER_HEIGHT * 1.08 * height) / band,
        centre = CHARACTER_HEIGHT / 2 + ((BAND.top - BAND.bottom) / 2) * (visible / height);
      camera.aspect = width / height;
      camera.position.set(0, centre + 0.1, visible / (2 * Math.tan(THREE.MathUtils.degToRad(13))));
      camera.lookAt(0, centre, 0);
      camera.updateProjectionMatrix();
      if (character) {
        yaw += Math.min(0.1, deltaSeconds || 0) * 0.45;
        character.container.rotation.y = Math.sin(yaw) * 0.6;
        character.update(deltaSeconds, {});
      }
      const viewport = renderer.getViewport(new THREE.Vector4()),
        target = renderer.getRenderTarget();
      // The turntable, off screen, in the size it will have on screen.
      const ratio = renderer.getPixelRatio(),
        pixels = [Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio))];
      if (!figureTarget || figureTarget.width !== pixels[0] || figureTarget.height !== pixels[1]) {
        figureTarget?.dispose();
        figureTarget = new THREE.RenderTarget(pixels[0], pixels[1], { samples: 4 });
        figure.value = figureTarget.texture;
      }
      const clearAlpha = renderer.getClearAlpha();
      renderer.getClearColor(clearColor);
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(figureTarget);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setClearColor(clearColor, clearAlpha);
      renderer.setRenderTarget(null);
      // WebGPU viewport and scissor rectangles count from the upper left corner.
      const top = view.height - y - height;
      renderer.setViewport(x, top, width, height);
      renderer.setScissor(x, top, width, height);
      renderer.setScissorTest(true);
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      viewWidth.value = renderer.domElement.width;
      // Shade and panel colour over this frame's game image.
      exposure.value = renderer.toneMappingExposure;
      withoutToneMapping(THREE, renderer, () => {
        renderer.render(tint, flat);
        renderer.render(figureScene, flat);
      });
      renderer.autoClear = autoClear;
      renderer.setScissorTest(false);
      renderer.setViewport(viewport);
      renderer.setRenderTarget(target);
    },
    // Joined: stop drawing. Shared geometry, materials and textures stay alive.
    stop() {
      active = false;
      shade?.classList.remove('appearance-hole');
      if (character) scene.remove(character.container);
      character = null;
    },
  };
}
