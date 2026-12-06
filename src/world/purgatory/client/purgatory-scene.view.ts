// The purgatory's decor (docs/purgatory-scene.md): an administration set on a
// cloud in a blue sky. Saint Pierre's desks, filing cabinets and plants come
// from the office pack (src/world/office/office-pack.view.ts) at human scale; the VIP lane keeps
// its ropes, and the guard is a Meshy model (src/elements/characters/vip-guard/client/vip-guard.view.ts). Signs are
// boards in the world, painted with the paper documents' colours.
// The walking rules (bounds, ropes, desks) stay in src/mechanics/purgatory-queue/purgatory-queue.rules.ts: the
// furniture stands outside the walkable rectangle or behind the counter, so the
// shared physics is unchanged.
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../common/types.ts';
import type { Prop, OfficeModel } from '../../office/office-props.rules.ts';
import { FACE } from '../../office/office-props.rules.ts';
import { addOfficeProps } from '../../office/office-pack.view.ts';
import { HUMANOID_UNITS, MAP, PERSON_HEIGHT } from '../../../common/scale.ts';
import { PURGATORY_FRAME } from '../../../mechanics/walking/arena-frame.rules.ts';
import {
  PURGATORY_CLOUD,
  SKY_FLOOR,
  purgatorySolids,
} from '../../../mechanics/base/sky-passage.rules.ts';
import {
  CLIPBOARD_AT,
  VIP_DESK,
  VIP_GATE_Z,
  VIP_GUARD,
  VIP_LANE,
} from '../../../mechanics/purgatory-queue/purgatory-queue.rules.ts';
import {
  createCloudFloor,
  createSkyClouds,
  createSkyDome,
  createSkyFog,
  SKY_LOOK,
  SUN_DIRECTION,
} from '../purgatory-clouds.view.ts';
import type { CloudFloorSpec, SkyClouds, SkyDome } from '../purgatory-clouds.view.ts';
import {
  VIP_GUARD as GUARD_RIG,
  VIP_GUARD_MODEL,
} from '../../../elements/characters/vip-guard/client/vip-guard.view.ts';
import { SaintPierre } from '../../../elements/characters/saint-pierre/client/saint-pierre.view.ts';
import { createClipboard } from './clipboard.view.ts';

/**
 * Local units per metre: the decor is built in the purgatory arena's units (a
 * 1.8 m person is 2.46 units tall), then placed in the world (office metres) by
 * its root group, at PURGATORY_FRAME (src/mechanics/walking/arena-frame.rules.ts).
 */
const HUMANOID_SCALE = HUMANOID_UNITS / PERSON_HEIGHT;
/** The clipboards lie a little larger than the model's real size, to be seen and clicked. */
export const CLIPBOARD_SCALE = 1.1;
/** The flat part of the cloud: the walkable rectangle of src/mechanics/purgatory-queue/purgatory-queue.rules.ts
 * (x ±10, z from 0) and the back office behind the counter. */
export const PURGATORY_HALL: CloudFloorSpec = Object.freeze({
  minX: -10,
  maxX: 10,
  minZ: -8,
  maxZ: 90,
});
/** The cloud: wider than the hall, so its edge is never reached. */
export const CLOUD_FLOOR: CloudFloorSpec = Object.freeze({
  minX: PURGATORY_CLOUD.minX,
  maxX: PURGATORY_CLOUD.maxX,
  minZ: PURGATORY_CLOUD.minZ,
  maxZ: PURGATORY_CLOUD.maxZ,
});
/** Saint Pierre's counter: three desks for the queue, one for the VIP lane. */
export const COUNTER = Object.freeze({
  z: -1.25,
  desks: [-2.06, 0, 2.06],
  vipDesk: VIP_DESK.x,
  saintZ: -2.7,
  /** Clipboard at each window: offset from the desk's middle, overhanging its front edge. */
  clipboardX: CLIPBOARD_AT.dx,
  clipboardZ: CLIPBOARD_AT.z,
  clipboardYaw: -0.18,
});
/** Colours chosen for this map (art direction: each map picks its own). */
export const PURGATORY_LOOK = Object.freeze({
  rope: '#9e2433',
  brass: '#d8b25a',
  board: '#6b5136',
  hemisphereSky: '#dcecff',
  hemisphereGround: '#f4efe2',
  sun: '#fff4dc',
});

/** One office pack prop, given in scene units (feet at y, yaw by facing). */
function put(model: OfficeModel, x: number, z: number, yaw: number, y = 0): Prop {
  return { model, x: x / HUMANOID_SCALE, y: y / HUMANOID_SCALE, z: z / HUMANOID_SCALE, yaw };
}
const DESK_TOP = 0.74 * HUMANOID_SCALE;
/**
 * Every office pack prop of the purgatory (scene units before the group's
 * metre scale). Pure, tested: nothing stands in the walkable hall except the
 * counter behind its edge.
 */
export function purgatoryProps(): Prop[] {
  const props: Prop[] = [];
  const { north, south, east, west } = FACE;
  // The counter: desks face Saint Pierre (their front, +X, toward -Z).
  const desks = [...COUNTER.desks, COUNTER.vipDesk];
  desks.forEach((x, deskIndex) => {
    props.push(put('Desk', x, COUNTER.z, north));
    // Saint Pierre's own desk stays bare: only the clipboard lies on it.
    if (x === 0) return;
    const z = COUNTER.z;
    // His side (-Z): screen and keyboard; the visitors' side (+Z): the papers.
    props.push(
      put(deskIndex % 2 ? 'CRT_Monitor_Off' : 'CRT_Monitor', x + 0.35, z - 0.2, north, DESK_TOP),
    );
    props.push(put('Keyboard', x + 0.35, z - 0.5, north, DESK_TOP));
    props.push(
      put(deskIndex === 3 ? 'Banker_Lamp' : 'Desk_Lamp', x - 0.75, z - 0.25, north, DESK_TOP),
    );
    props.push(
      put(deskIndex % 2 ? 'Paper_Stack_Tall' : 'Paper_Tray', x - 0.5, z + 0.28, north, DESK_TOP),
    );
    props.push(put('Stapler', x + 0.1, z + 0.32, north + 0.3, DESK_TOP));
    props.push(put(deskIndex === 2 ? 'Pen_Cup' : 'Mug', x + 0.8, z + 0.1, north, DESK_TOP));
  });
  // Behind Saint Pierre: office equipment only, kept sober.
  props.push(put('Whiteboard', 0, -5.4, south));
  for (const x of [-6.2, -5.2]) props.push(put('Filing_Cabinet', x, -4.6, south));
  props.push(put('Photocopier', 4.8, -4.4, south));
  props.push(put('Filing_Cabinet', 8.2, -4.6, south));
  // Along the queue, just beyond the walkable rectangle: only what tells of a
  // waiting room (sofas, low tables, water fountains, visitor chairs). They
  // also show where the invisible wall stands. Left side faces +X, right -X.
  const left = PURGATORY_HALL.minX - 1.5,
    right = PURGATORY_HALL.maxX + 1.5;
  const lounge = (x: number, z: number, facing: number, side: number) => {
    props.push(put('Sofa_Grey', x - side * 0.6, z, facing));
    props.push(put('Coffee_Table', x + side * 0.9, z, facing));
    props.push(
      put('Paper_Stack_Small', x + side * 0.9, z - 0.2, facing + 0.5, 0.434 * HUMANOID_SCALE),
    );
  };
  lounge(left, 20, east, 1);
  // The right one by the souls' entrance (SOUL_ENTRANCE), on the VIP side.
  lounge(right, 14, west, -1);
  props.push(put('Water_Cooler', left, 15, east));
  props.push(put('Water_Cooler', right, 40, west));
  for (const z of [32, 33.2, 34.4]) props.push(put('Visitor_Chair_Grey', right, z, west));
  for (const z of [46, 47.2, 48.4]) props.push(put('Visitor_Chair_Grey', left, z, east));
  return props;
}

// ------------------------------------------------------------------ signs
function cssToken(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}
/** A board with lines of typed text, front toward +Z, centred at its base. */
function signBoard(
  THREE: Three,
  lines: readonly string[],
  width: number,
  height: number,
): { mesh: THREE.Mesh; setLines(nextLines: readonly string[]): void } {
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  const texture = canvas ? new THREE.CanvasTexture(canvas) : new THREE.Texture();
  texture.colorSpace = THREE.SRGBColorSpace;
  const draw = (text: readonly string[]) => {
    if (!canvas) return;
    canvas.width = 1024;
    canvas.height = Math.round((1024 * height) / width);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = cssToken('--paper', '#f7f1e1');
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = cssToken('--paper-line', '#c9bfa4');
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);
    ctx.fillStyle = cssToken('--ink', '#1b1510');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const font = cssToken('--typewriter', "'Courier New', monospace");
    const size = Math.min(canvas.height / (text.length + 0.6), 96);
    text.forEach((line, lineIndex) => {
      const fontSize = lineIndex === 0 ? size : size * 0.62;
      ctx.font = `bold ${Math.round(fontSize)}px ${font}`;
      let lineWidth = ctx.measureText(line).width;
      if (lineWidth > canvas.width - 60)
        ctx.font = `bold ${Math.round((fontSize * (canvas.width - 60)) / lineWidth)}px ${font}`;
      lineWidth = 0;
      ctx.fillText(
        line,
        canvas.width / 2,
        ((lineIndex + 0.5) / text.length) * canvas.height + lineWidth,
      );
    });
    texture.needsUpdate = true;
  };
  draw(lines);
  const face = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 });
  const edge = new THREE.MeshStandardMaterial({ color: PURGATORY_LOOK.board, roughness: 0.8 });
  const geometry = new THREE.BoxGeometry(width, height, 0.05);
  geometry.translate(0, height / 2, 0);
  // Box faces: +X, -X, +Y, -Y, +Z (front), -Z.
  const mesh = new THREE.Mesh(geometry, [edge, edge, edge, edge, face, edge]);
  mesh.name = 'purgatoire-panneau';
  mesh.castShadow = true;
  return { mesh, setLines: draw };
}
export interface PurgatorySceneOptions {
  /** A coloured box with its own material (`boxWithOwnMaterial`, primitives.ts). */
  box(
    parent: THREE.Object3D,
    width: number,
    height: number,
    depth: number,
    color: string,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh;
  /** False for the software renderer: no shader clouds. */
  shaders: boolean;
}
export interface PurgatoryState {
  /** x Saint Pierre walks to (the window he serves). */
  saintX: number;
  /** The local soul holds the VIP pass (the gate opens for it). */
  vip: boolean;
  /** Where the soul or insect Saint Pierre serves stands (he looks at it). */
  servedAt?: { x: number; z: number } | null;
  /** He is stamping an insect's papers. */
  stamping?: boolean;
  /**
   * Killed (docs/purgatory-sky.md): Saint Pierre or the guard then walks the queue
   * as a soul, at this arena point, instead of standing at his post.
   */
  saintSoul?: { x: number; z: number; face?: number } | null;
  guardSoul?: { x: number; z: number; face?: number } | null;
}
export interface PurgatoryScene {
  /** A scene holding `place` alone (tests, review pages); the game moves `place` into its world. */
  scene: THREE.Scene;
  /** Everything of the purgatory, in world coordinates: sky dome and decor. */
  place: THREE.Group;
  /** The sky's look, for the world scene while the camera is in the sky. */
  /** The sky's look; `fogNode` (WebGPU) also melts what lies under the sky floor. */
  look: { background: THREE.Color; fog: THREE.Fog; fogNode: THREE.Node | null };
  /** The decor's group: local units (arena units), placed at PURGATORY_FRAME. */
  root: THREE.Group;
  /** World boxes: the counter and the cloud's walkable floor (walker, camera). */
  colliders: THREE.Box3[];
  saint: THREE.Object3D;
  /** The VIP lane's guard (aimed at and clicked to buy the pass). */
  guard: THREE.Object3D;
  /** The clipboards of the two windows (aimed at and clicked to open the papers). */
  clipboards: { desk: THREE.Object3D; vip: THREE.Object3D };
  /** World height the queue's insects hover at (the cloud's floor). */
  hover: number;
  update(deltaSeconds: number, now: number, state: PurgatoryState): void;
  /** Draw the sky clouds' layer for this camera (before rendering the scene). */
  prerender(renderer: THREE.WebGPURenderer, camera: THREE.Camera): void;
}

export function createPurgatoryScene(THREE: Three, options: PurgatorySceneOptions): PurgatoryScene {
  const world = new THREE.Scene();
  world.name = 'purgatoire';
  const place = new THREE.Group();
  place.name = 'purgatoire-lieu';
  world.add(place);
  const frame = PURGATORY_FRAME,
    unit = frame.unit;
  // Everything below is built in local (arena) units inside this group.
  const scene = new THREE.Group();
  scene.name = 'purgatoire-repere';
  scene.position.set(frame.originX, frame.originY, frame.originZ);
  scene.scale.setScalar(unit);
  place.add(scene);
  const palette = PURGATORY_LOOK;
  // Sky: dome, light from the sun direction, haze far away (world distances).
  // Without shaders (software renderer) the sky is a plain colour.
  const dome: SkyDome | null = options.shaders ? createSkyDome(THREE, 140 * unit) : null;
  if (dome) place.add(dome.mesh);
  // The sky's haze: far enough to see Saint Pierre's cloud from the sky floor (150 m
  // below it) and aircraft around, near enough to melt what lies far away.
  const look = {
    background: new THREE.Color(SKY_LOOK.horizon),
    fog: new THREE.Fog(SKY_LOOK.fog, MAP.metres(400), MAP.metres(2500)),
    fogNode: options.shaders
      ? (createSkyFog(
          THREE,
          MAP.metres(400),
          MAP.metres(2500),
          SKY_FLOOR,
          MAP.metres(30),
        ) as THREE.Node)
      : null,
  };
  world.background = look.background;
  world.fog = look.fog;
  world.fogNode = look.fogNode;
  scene.add(new THREE.HemisphereLight(palette.hemisphereSky, palette.hemisphereGround, 1.5));
  const sun = new THREE.DirectionalLight(palette.sun, 1.9);
  sun.position.set(
    ...(SUN_DIRECTION.map((component) => component * 30) as [number, number, number]),
  );
  scene.add(sun, sun.target);
  // The ground: the cartoon cloud (flat top over the hall, puffs around), on which
  // the souls walk. With shaders, volumetric clouds float in the sky around it.
  scene.add(createCloudFloor(THREE, CLOUD_FLOOR, PURGATORY_HALL));
  let sky: SkyClouds | null = null;
  if (options.shaders) {
    sky = createSkyClouds(THREE);
    // The clouds' own layer scene: the same placement as the decor.
    sky.group.position.set(frame.originX, frame.originY, frame.originZ);
    sky.group.scale.setScalar(unit);
  }
  // Furniture of the office pack, at human scale.
  const furniture = new THREE.Group();
  furniture.name = 'purgatoire-mobilier';
  furniture.scale.setScalar(HUMANOID_SCALE);
  addOfficeProps(THREE, purgatoryProps(), furniture);
  scene.add(furniture);
  // The clipboards that open the papers: at each serving window, turned toward
  // the souls, beside the middle and overhanging the desk's front edge a little.
  const clipboard = (x: number) => {
    const board = createClipboard(THREE);
    board.scale.setScalar(HUMANOID_SCALE * CLIPBOARD_SCALE);
    board.position.set(x + COUNTER.clipboardX, DESK_TOP, COUNTER.clipboardZ);
    board.rotation.y = COUNTER.clipboardYaw;
    return board;
  };
  const deskClipboard = clipboard(0);
  scene.add(deskClipboard);
  const saintPierre = new SaintPierre(THREE),
    saint = saintPierre.container;
  saint.position.set(0, 0, COUNTER.saintZ);
  scene.add(saint);
  // VIP lane: ropes on brass posts from the physics' obstacles, the guard at the
  // gate. No plate nor ring: the lane says what it is, and the window's zone is
  // invisible (src/mechanics/purgatory-queue/purgatory-queue.rules.ts, VIP_ZONE).
  const vipDecor = new THREE.Group();
  vipDecor.name = 'purgatoire-vip';
  scene.add(vipDecor);
  let vipGate: THREE.Mesh | null = null;
  for (const lanePoint of VIP_LANE) {
    const lengthwise = lanePoint.depth > lanePoint.width,
      length = lengthwise ? lanePoint.depth : lanePoint.width;
    const rope = options.box(
      vipDecor,
      lengthwise ? 0.06 : length,
      0.06,
      lengthwise ? length : 0.06,
      lanePoint.vip ? palette.brass : palette.rope,
      lanePoint.x,
      0.82,
      lanePoint.z,
    );
    if (lanePoint.vip) vipGate = rope;
    for (
      let along = -length / 2;
      along <= length / 2 + 0.01;
      along += length / Math.ceil(length / 2.4)
    )
      options.box(
        vipDecor,
        0.12,
        0.9,
        0.12,
        palette.brass,
        lanePoint.x + (lengthwise ? 0 : along),
        0.45,
        lanePoint.z + (lengthwise ? along : 0),
      );
  }
  const vipClipboard = clipboard(VIP_DESK.x);
  vipDecor.add(vipClipboard);
  // A small standing sign by the gate, on the guard's side.
  const notice = signBoard(THREE, ['COUPE-FILE', 'Laissez-passer auprès du vigile'], 1.3, 0.5);
  notice.mesh.position.y = 1.05;
  const stand = new THREE.Group();
  stand.name = 'purgatoire-pupitre';
  stand.add(notice.mesh);
  options.box(stand, 0.07, 1.1, 0.07, palette.brass, 0, 0.55, -0.04);
  options.box(stand, 0.5, 0.04, 0.5, palette.brass, 0, 0.02, -0.04);
  stand.position.set(VIP_GUARD.x + 0.9, 0, VIP_GATE_Z + 1.4);
  stand.rotation.y = -0.35;
  vipDecor.add(stand);
  const guard = GUARD_RIG.createRig(THREE);
  // Facing the lane's entrance (-X), beside the gate.
  guard.container.position.set(VIP_GUARD.x, 0, VIP_GUARD.z);
  guard.container.rotation.y = -Math.PI / 2;
  guard.mesh.castShadow = true;
  vipDecor.add(guard.container);
  scene.updateMatrixWorld(true);
  return {
    scene: world,
    place,
    look,
    root: scene,
    colliders: purgatorySolids().map(
      (bounds) =>
        new THREE.Box3(
          new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.min.z),
          new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.max.z),
        ),
    ),
    saint,
    guard: guard.container,
    clipboards: { desk: deskClipboard, vip: vipClipboard },
    hover: frame.originY,
    update(deltaSeconds, now, state) {
      const before = saint.position.clone();
      const ease = 1 - Math.exp(-12 * deltaSeconds);
      if (state.saintSoul) {
        // Killed: his soul walks the queue like the others (it waits to be killed again).
        saint.position.x += (state.saintSoul.x - saint.position.x) * ease;
        saint.position.z += (state.saintSoul.z - saint.position.z) * ease;
        saint.rotation.y = state.saintSoul.face ?? Math.PI;
      } else {
        saint.position.x += (state.saintX - saint.position.x) * (1 - Math.exp(-3 * deltaSeconds));
        saint.position.z = COUNTER.saintZ;
        saint.rotation.y = 0;
      }
      const at = state.saintSoul ? null : state.servedAt;
      saintPierre.update(deltaSeconds, now / 1000, {
        speed: deltaSeconds > 0 ? before.distanceTo(saint.position) / deltaSeconds : 0,
        // Model facing +Z: a yaw toward the served soul, from where he stands.
        look: at ? Math.atan2(at.x - saint.position.x, at.z - saint.position.z) : 0,
        stamping: !!state.stamping && !state.saintSoul,
      });
      if (state.guardSoul) {
        guard.container.position.set(state.guardSoul.x, 0, state.guardSoul.z);
        guard.container.rotation.y = state.guardSoul.face ?? Math.PI;
      } else {
        guard.container.position.set(VIP_GUARD.x, 0, VIP_GUARD.z);
        guard.container.rotation.y = -Math.PI / 2;
      }
      // The rope gate swings aside for this soul once its pass is paid.
      if (vipGate) vipGate.visible = !state.vip;
      guard.pose(now / 1000 / VIP_GUARD_MODEL.cycle);
      sky?.update(now / 1000);
    },
    prerender(renderer, camera) {
      // Follow the camera now (a matrix updated in onBeforeRender lags one frame).
      camera.updateMatrixWorld();
      const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
      if (dome) {
        dome.mesh.position.copy(eye);
        dome.mesh.updateMatrixWorld();
      }
      if (!sky || !dome) return;
      const layer = sky.render(renderer, camera);
      dome.setClouds(layer.texture, layer.width, layer.height);
    },
  };
}
