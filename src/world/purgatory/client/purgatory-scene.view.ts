// The purgatory's decor (docs/purgatory-scene.md): an administration set on a
// cloud in a blue sky. Saint Pierre's desks, filing cabinets and plants come
// from the office pack (src/world/office/office-pack.view.ts) at human scale; the VIP lane keeps
// its ropes, and the guard is a Meshy model (src/elements/characters/vip-guard/client/vip-guard.view.ts). Signs are
// boards in the world, painted with the paper documents' colours.
// The walking rules (bounds, ropes, desks) stay in src/mechanics/purgatory-queue/purgatory-queue.rules.ts: the
// furniture stands outside the walkable rectangle or behind the counter, so the
// shared physics is unchanged.
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { Bounds } from '../../../engine/physics/oriented-collider.ts';
import { facingPlane } from '../../../engine/render/geometry.ts';
import { linearColor, litMaterial } from '../../../engine/render/materials.ts';
import { castShadow } from '../../../engine/render/shadows.ts';
import type { Prop, OfficeModel } from '../../office/office-props.rules.ts';
import { FACE } from '../../office/office-props.rules.ts';
import { addOfficeProps } from '../../office/office-pack.view.ts';
import { HUMANOID_UNITS, PERSON_HEIGHT } from '../../../common/scale.ts';
import { PURGATORY_FRAME } from '../../../mechanics/walking/arena-frame.rules.ts';
import { PURGATORY_CLOUD, purgatorySolids } from '../../../mechanics/base/sky-passage.rules.ts';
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
  SUN_DIRECTION,
} from '../purgatory-clouds.view.ts';
import type { CloudFloorSpec } from '../purgatory-clouds.view.ts';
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
  scene: Scene,
  lines: readonly string[],
  width: number,
  height: number,
): { mesh: Mesh; setLines(nextLines: readonly string[]): void } {
  const canvasHeight = Math.round((1024 * height) / width);
  const texture = new DynamicTexture(
    'purgatoire-panneau',
    { width: 1024, height: canvasHeight },
    scene,
    true,
  );
  const draw = (text: readonly string[]) => {
    const ctx = texture.getContext() as CanvasRenderingContext2D;
    const canvasWidth = 1024;
    ctx.fillStyle = cssToken('--paper', '#f7f1e1');
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    ctx.strokeStyle = cssToken('--paper-line', '#c9bfa4');
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, canvasWidth - 28, canvasHeight - 28);
    ctx.fillStyle = cssToken('--ink', '#1b1510');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const font = cssToken('--typewriter', "'Courier New', monospace");
    const size = Math.min(canvasHeight / (text.length + 0.6), 96);
    text.forEach((line, lineIndex) => {
      const fontSize = lineIndex === 0 ? size : size * 0.62;
      ctx.font = `bold ${Math.round(fontSize)}px ${font}`;
      const lineWidth = ctx.measureText(line).width;
      if (lineWidth > canvasWidth - 60)
        ctx.font = `bold ${Math.round((fontSize * (canvasWidth - 60)) / lineWidth)}px ${font}`;
      ctx.fillText(line, canvasWidth / 2, ((lineIndex + 0.5) / text.length) * canvasHeight);
    });
    texture.update();
  };
  draw(lines);
  const mesh = CreateBox('purgatoire-panneau', { width, height, depth: 0.05 }, scene);
  mesh.position.y = height / 2;
  mesh.bakeCurrentTransformIntoVertices();
  mesh.material = litMaterial(scene, 'purgatoire-panneau-bord', {
    color: PURGATORY_LOOK.board,
    roughness: 0.8,
  });
  castShadow(mesh);
  // The printed face, just in front of the board's front.
  const face = facingPlane('purgatoire-panneau-face', scene, width, height);
  face.material = litMaterial(scene, 'purgatoire-panneau-face', { map: texture, roughness: 0.9 });
  face.parent = mesh;
  face.position.set(0, height / 2, 0.0255);
  return { mesh, setLines: draw };
}
export interface PurgatorySceneOptions {
  /** A coloured box with its own material (`boxWithOwnMaterial`, primitives.ts). */
  box(
    parent: TransformNode,
    width: number,
    height: number,
    depth: number,
    color: string,
    x: number,
    y: number,
    z: number,
  ): Mesh;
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
  /** Everything of the purgatory, in world coordinates: sky dome and decor (hidden at first). */
  place: TransformNode;
  /** The decor's group: local units (arena units), placed at PURGATORY_FRAME. */
  root: TransformNode;
  /** World boxes: the counter and the cloud's walkable floor (walker, camera). */
  colliders: Bounds[];
  saint: TransformNode;
  /** The VIP lane's guard (aimed at and clicked to buy the pass). */
  guard: TransformNode;
  /** The clipboards of the two windows (aimed at and clicked to open the papers). */
  clipboards: { desk: TransformNode; vip: TransformNode };
  /** World height the queue's insects hover at (the cloud's floor). */
  hover: number;
  update(deltaSeconds: number, now: number, state: PurgatoryState): void;
  /** Shows the purgatory (its decor, lights and sky clouds) or hides it. */
  setShown(shown: boolean): void;
}

export function createPurgatoryScene(world: Scene, options: PurgatorySceneOptions): PurgatoryScene {
  const place = new TransformNode('purgatoire-lieu', world);
  const frame = PURGATORY_FRAME,
    unit = frame.unit;
  // Everything below is built in local (arena) units inside this group.
  const scene = new TransformNode('purgatoire-repere', world);
  scene.position.set(frame.originX, frame.originY, frame.originZ);
  scene.scaling.setAll(unit);
  scene.parent = place;
  const palette = PURGATORY_LOOK;
  // Sky: dome, light from the sun direction; the haze is the world's fog in its sky style
  // (src/world/client/world-fog.view.ts).
  const dome = createSkyDome(world, 140 * unit);
  dome.mesh.parent = place;
  // Babylon's hemispheric light lights π times more than three.js's did.
  const sky = new HemisphericLight('purgatoire-ciel', new Vector3(0, 1, 0), world);
  sky.diffuse = linearColor(palette.hemisphereSky);
  sky.groundColor = linearColor(palette.hemisphereGround);
  sky.intensity = 1.5 / Math.PI;
  sky.parent = scene;
  const sun = new DirectionalLight(
    'purgatoire-soleil',
    new Vector3(...SUN_DIRECTION).scale(-1).normalize(),
    world,
  );
  sun.diffuse = linearColor(palette.sun);
  sun.intensity = 1.9;
  sun.parent = scene;
  const lights = [sky, sun];
  // The ground: the cartoon cloud (flat top over the hall, puffs around), on which
  // the souls walk. Volumetric clouds float in the sky around it.
  createCloudFloor(world, CLOUD_FLOOR, PURGATORY_HALL).parent = scene;
  const clouds = createSkyClouds(world);
  // The clouds' own layer: the same placement as the decor.
  clouds.group.parent = scene;
  dome.setClouds(clouds.layer);
  // Furniture of the office pack, at human scale.
  const furniture = new TransformNode('purgatoire-mobilier', world);
  furniture.scaling.setAll(HUMANOID_SCALE);
  furniture.parent = scene;
  addOfficeProps(world, purgatoryProps(), furniture);
  // The clipboards that open the papers: at each serving window, turned toward
  // the souls, beside the middle and overhanging the desk's front edge a little.
  const clipboard = (x: number, parent: TransformNode) => {
    const board = createClipboard(world);
    board.scaling.setAll(HUMANOID_SCALE * CLIPBOARD_SCALE);
    board.position.set(x + COUNTER.clipboardX, DESK_TOP, COUNTER.clipboardZ);
    board.rotation.y = COUNTER.clipboardYaw;
    board.parent = parent;
    return board;
  };
  const deskClipboard = clipboard(0, scene);
  const saintPierre = new SaintPierre(world),
    saint = saintPierre.container;
  saint.position.set(0, 0, COUNTER.saintZ);
  saint.parent = scene;
  // VIP lane: ropes on brass posts from the physics' obstacles, the guard at the
  // gate. No plate nor ring: the lane says what it is, and the window's zone is
  // invisible (src/mechanics/purgatory-queue/purgatory-queue.rules.ts, VIP_ZONE).
  const vipDecor = new TransformNode('purgatoire-vip', world);
  vipDecor.parent = scene;
  let vipGate: Mesh | null = null;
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
  const vipClipboard = clipboard(VIP_DESK.x, vipDecor);
  // A small standing sign by the gate, on the guard's side.
  const notice = signBoard(world, ['COUPE-FILE', 'Laissez-passer auprès du vigile'], 1.3, 0.5);
  notice.mesh.position.y = 1.05;
  const stand = new TransformNode('purgatoire-pupitre', world);
  notice.mesh.parent = stand;
  options.box(stand, 0.07, 1.1, 0.07, palette.brass, 0, 0.55, -0.04);
  options.box(stand, 0.5, 0.04, 0.5, palette.brass, 0, 0.02, -0.04);
  stand.position.set(VIP_GUARD.x + 0.9, 0, VIP_GATE_Z + 1.4);
  stand.rotation.y = -0.35;
  stand.parent = vipDecor;
  const guard = GUARD_RIG.createRig(world);
  // Facing the lane's entrance (-X), beside the gate.
  guard.container.position.set(VIP_GUARD.x, 0, VIP_GUARD.z);
  guard.container.rotation.y = -Math.PI / 2;
  castShadow(guard.mesh);
  guard.container.parent = vipDecor;
  function setShown(shown: boolean) {
    place.setEnabled(shown);
    // Lights are switched one by one: Babylon only re-lists a mesh's lights when one changes.
    for (const light of lights) light.setEnabled(shown);
    clouds.setShown(shown);
  }
  setShown(false);
  return {
    place,
    root: scene,
    colliders: purgatorySolids(),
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
        speed: deltaSeconds > 0 ? Vector3.Distance(before, saint.position) / deltaSeconds : 0,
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
      vipGate?.setEnabled(!state.vip);
      guard.pose(now / 1000 / VIP_GUARD_MODEL.cycle);
      clouds.update(now / 1000);
    },
    setShown,
  };
}
