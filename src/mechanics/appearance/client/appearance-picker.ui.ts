import { showText } from '../../../engine/dom-text.ts';
import { APPEARANCES, appearanceId, nextAppearance } from '../appearance.rules.ts';
import {
  createCharacter,
  loadCharacter,
  characterLoaded,
  CHARACTER_HEIGHT,
} from './character.view.ts';
import type { Engine } from '@babylonjs/core/Engines/engine.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { Viewport } from '@babylonjs/core/Maths/math.viewport.js';
import { Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector.js';
import type { AppearanceId } from '../appearance.rules.ts';
import { facingPlane } from '../../../engine/render/geometry.ts';
import { linearColor } from '../../../engine/render/materials.ts';
import { createOverlayScene } from '../../../engine/render/renderer.ts';
import { glslMaterial } from '../../../engine/render/shader-materials.ts';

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
// Drawing: after each game frame, draw() renders the turntable's own scene straight into
// the game canvas, in the selector's screen rectangle (its camera's viewport); the page
// leaves that rectangle see-through (the panel colour is a box-shadow around it, and the
// side shade gets a matching mask hole). No second WebGL context and no pixel read-back:
// in Chrome either one left the game several times slower for the rest of the session.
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
  engine: Engine,
  { root, label, prev, next, shade, initial, onChange }: AppearancePickerOptions,
) {
  let value = appearanceId(initial),
    shown: AppearanceId | null = null,
    character: Character | null = null,
    active = true,
    hole = '',
    yaw = -0.35;
  // The figure's materials tone-map their own colours: the frame under it is finished.
  const scene = createOverlayScene(engine, { toneMapped: true });
  const sky = new HemisphericLight('appearance-sky', new Vector3(0, 1, 0), scene);
  sky.diffuse = linearColor('#f6f1dc');
  sky.groundColor = linearColor('#20332f');
  sky.intensity = 2.2 / Math.PI;
  const key = new DirectionalLight('appearance-key', new Vector3(-1.5, -3, -4), scene);
  key.diffuse = linearColor('#fff4dc');
  key.intensity = 2.4;
  const camera = new TargetCamera('appearance-camera', Vector3.Zero(), scene);
  camera.fov = (26 * Math.PI) / 180;
  camera.minZ = 0.1;
  camera.maxZ = 20;
  // Panel colour and side shade over the game image: "over" blends of display colours,
  // premultiplied, drawn first across the whole rectangle.
  const tint = facingPlane('appearance-tint', scene, 2, 2);
  const tintMaterial = glslMaterial(scene, 'appearance-tint', {
    vertex: `precision highp float;
attribute vec3 position;
void main(void) {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`,
    fragment: `precision highp float;
uniform vec4 panel;
uniform vec4 shade;
uniform float viewWidth;
void main(void) {
  float shadeAlpha = shade.a * clamp(1.0 - gl_FragCoord.x / (viewWidth * ${SIDE_SHADE.end.toFixed(2)}), 0.0, 1.0);
  vec3 colour = panel.rgb * panel.a + (1.0 - panel.a) * shadeAlpha * shade.rgb;
  float transmittance = (1.0 - panel.a) * (1.0 - shadeAlpha);
  gl_FragColor = vec4(colour, 1.0 - transmittance);
}`,
    attributes: ['position'],
    uniforms: ['panel', 'shade', 'viewWidth'],
    transparent: true,
    depthWrite: false,
    depthTest: false,
    doubleSided: true,
  });
  tintMaterial.alphaMode = Constants.ALPHA_PREMULTIPLIED;
  tintMaterial.setVector4('panel', new Vector4(...rgb(PANEL_TINT.color), PANEL_TINT.alpha));
  tintMaterial.setVector4('shade', new Vector4(...rgb(SIDE_SHADE.color), SIDE_SHADE.alpha));
  tint.material = tintMaterial;
  tint.alwaysSelectAsActiveMesh = true;
  // Under the figure, whatever their distances.
  tint.renderingGroupId = 0;
  const nameOf = (id: AppearanceId) => APPEARANCES.find((appearance) => appearance.id === id)!.name;
  function show() {
    if (shown === value || !characterLoaded(value)) return;
    character?.dispose();
    character = createCharacter(scene, value);
    for (const mesh of character.container.getChildMeshes(false)) mesh.renderingGroupId = 1;
    shown = value;
  }
  function select(id: unknown) {
    const chosen = (value = appearanceId(id));
    showText(label, nameOf(value));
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
    draw(deltaSeconds: number) {
      if (!active) return;
      show();
      const canvas = engine.getRenderingCanvas()!;
      const box = root.getBoundingClientRect(),
        view = canvas.getBoundingClientRect();
      // Rounded outward: no unpainted sliver between the drawing and the panel.
      const x = Math.floor(box.left - view.left),
        y = Math.floor(view.bottom - box.bottom),
        width = Math.ceil(box.right - view.left) - x,
        height = Math.ceil(view.bottom - box.top) - y;
      if (width < 1 || height < 1 || view.width < 1 || view.height < 1) return;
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
      // The viewport counts from the lower left corner, in fractions of the canvas.
      camera.viewport = new Viewport(
        x / view.width,
        y / view.height,
        width / view.width,
        height / view.height,
      );
      camera.position.set(0, centre + 0.1, visible / (2 * Math.tan(camera.fov / 2)));
      camera.setTarget(new Vector3(0, centre, 0));
      tintMaterial.setFloat('viewWidth', engine.getRenderWidth());
      if (character) {
        yaw += Math.min(0.1, deltaSeconds || 0) * 0.45;
        character.container.rotation.y = Math.sin(yaw) * 0.6;
        character.update(deltaSeconds, {});
      }
      scene.activeCamera = camera;
      scene.render();
    },
    // Joined: stop drawing. Shared geometry, materials and textures stay alive.
    stop() {
      active = false;
      shade?.classList.remove('appearance-hole');
      character?.dispose();
      character = null;
    },
  };
}
