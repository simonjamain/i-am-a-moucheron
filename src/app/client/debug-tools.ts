// Debug mode (« Debug : ON ») test tools, client side:
//  - two extra shop columns (P): « Mannequins » and « Ennemis réels », one card
//    per species, plus « Retirer les mannequins »;
//  - placement mode: aim, click (or E) to place one enemy, Échap to stop;
//  - the last damage taken by each dummy, in large print above it;
//  - every enemy's hit volume (wireframe), always on;
//  - turret (sphere + floor circle) and sugar (floor circle) ranges;
//  - every collision volume of the room (walls, furniture, fans, built
//    structures): wireframe edges over faintly tinted boxes.
// The server stays authoritative (labCommand 'place' / 'clear-dummies').
import { showText } from '../../engine/dom-text.ts';
import type { Camera } from '@babylonjs/core/Cameras/camera.js';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { LinesMesh } from '@babylonjs/core/Meshes/linesMesh.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { isTurret } from '../../catalog/turrets.ts';
import { DEBUG_ENEMY_TYPES } from '../../mechanics/waves/debug-enemies.rules.ts';
import type { DebugEnemyKind } from '../../mechanics/waves/waves.rules.ts';
import type { EnemyType, XYZ } from '../../common/types.ts';
import { ENEMY_POWER } from '../../mechanics/waves/waves.rules.ts';
import type { Collider } from '../../engine/physics/oriented-collider.ts';
import { facingPlane, groundRing } from '../../engine/render/geometry.ts';
import { displayColor, unlitMaterial, type ColorValue } from '../../engine/render/materials.ts';
import { forwardOf, group, nodeData } from '../../engine/render/scene-nodes.ts';

/** Hit volume data as insect-hits tests it: ellipsoid or sphere proxy. */
interface HitVolume {
  hitEllipsoid?: number[];
  hitCentre?: number[];
  sphereRadius?: number;
}
interface Structure {
  kind: string;
  id?: string;
  position?: readonly number[];
  y?: number;
  radius?: number;
}
interface Profile {
  type: EnemyType;
  name: string;
  ground?: boolean;
  dummy?: unknown;
}
export interface DebugToolsOptions {
  scene: Scene;
  document: Document;
  /** Places one enemy; resolves to false when refused. */
  command: (body: Record<string, unknown>) => Promise<boolean>;
  notify: (text: string, seconds?: number) => void;
  /** Aimed surface point (top faces only), or null. */
  aimSurface: () => XYZ | null;
  camera: Camera;
  closeShop: () => void;
  names: Readonly<Record<EnemyType, string>>;
  grounded: Readonly<Record<EnemyType, boolean>>;
  symbols: Readonly<Record<string, string>>;
  sentryRange: number;
}
/** Colour of the room's collision volumes in debug mode (cyan, unlike hit volumes). */
export const COLLIDER_COLOR = 0x46d2ff;
/** Colour of the props' triangle colliders in debug mode (office-collision.physics.ts). */
export const MESH_COLLIDER_COLOR = 0xffd23f;
/** Hover distance of a placed flyer in front of the camera, in metres. */
export const FLYER_HOVER_DISTANCE = 0.1;
/** Window of the cumulated damage shown under a dummy's last hit. */
export const DAMAGE_WINDOW_S = 3;
export const COLUMN_TITLES: Readonly<Record<DebugEnemyKind, string>> = Object.freeze({
  dummy: 'Mannequins',
  live: 'Ennemis réels',
});

// Last hit and recent total of one dummy, from its cumulated damage.
export class DamageMeter {
  last = 0;
  total = 0;
  hits: { at: number; amount: number }[] = [];
  seen = 0;
  // `damage` only grows (server and local predictions take the maximum).
  update(damage: number, now: number): boolean {
    let changed = false;
    if (damage > this.seen + 1e-9) {
      const amount = damage - this.seen;
      this.seen = damage;
      this.last = amount;
      this.hits.push({ at: now, amount });
      changed = true;
    }
    const before = this.hits.length;
    this.hits = this.hits.filter((hit) => now - hit.at <= DAMAGE_WINDOW_S);
    if (this.hits.length !== before) changed = true;
    this.total = this.hits.reduce((sum, hit) => sum + hit.amount, 0);
    return changed;
  }
}
export const formatDamage = (value: number): string =>
  String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

interface Label {
  plane: Mesh;
  texture: DynamicTexture;
  meter: DamageMeter;
  text: string;
}

/** Label height on screen, as a share of the view's height at distance 1 (constant size). */
const LABEL_HEIGHT = 0.08;

// Debug drawings are never met by projectiles nor picked.
function inertMesh<Drawn extends Mesh>(mesh: Drawn): Drawn {
  nodeData(mesh).projectileSolid = false;
  mesh.isPickable = false;
  return mesh;
}

/** Unindexed segments (6 floats each) as one lines mesh of one colour, over the scene. */
function segmentLines(
  name: string,
  scene: Scene,
  segments: number[],
  color: ColorValue,
  alpha: number,
): LinesMesh {
  const lines = inertMesh(new LinesMesh(name, scene, null, null, false, false, true));
  const data = new VertexData();
  data.positions = segments;
  data.indices = Array.from({ length: segments.length / 3 }, (_, vertex) => vertex);
  data.applyToMesh(lines);
  lines.color = displayColor(color);
  lines.alpha = alpha;
  lines.alwaysSelectAsActiveMesh = true;
  // Lines do not take the logarithmic depth: a later group draws them over the scene.
  lines.renderingGroupId = 1;
  return lines;
}

export class DebugTools {
  options: DebugToolsOptions;
  kind: DebugEnemyKind | null = null;
  type: EnemyType | null = null;
  busy = false;
  target: Vector3 | null = null;
  marker: TransformNode;
  status: HTMLDivElement;
  ranges: TransformNode;
  rangeKey = '';
  colliders: TransformNode;
  colliderKey = '';
  labels = new Map<number, Label>();
  labelWave = -1;
  constructor(options: DebugToolsOptions) {
    const { scene, document } = options;
    this.options = options;
    // Placement marker: a floor ring and a vertical tick at the aimed point, over everything.
    this.marker = group('debug-marker', scene);
    const markerMaterial = unlitMaterial(scene, 'debug-marker', {
      color: 0xd5ef73,
      transparent: true,
      depthTest: false,
    });
    const ring = inertMesh(groundRing('debug-marker-ring', scene, 0.008, 0.011, 24));
    const tick = inertMesh(
      CreateCylinder(
        'debug-marker-tick',
        { diameter: 0.0016, height: 0.03, tessellation: 6 },
        scene,
      ),
    );
    tick.position.y = 0.015;
    for (const mesh of [ring, tick]) {
      mesh.material = markerMaterial;
      mesh.parent = this.marker;
    }
    this.marker.setEnabled(false);
    this.status = document.createElement('div');
    this.status.className = 'debugPlacement hidden';
    document.body.append(this.status);
    this.ranges = group('debug-ranges', scene);
    this.colliders = group('debug-colliders', scene);
  }
  get active(): boolean {
    return !!this.kind;
  }

  // Shop columns (debug only): one card per species and kind.
  shopSections(): HTMLElement[] {
    const { document, names, symbols } = this.options;
    return (['dummy', 'live'] as const).map((kind) => {
      const section = document.createElement('section'),
        heading = document.createElement('h3');
      section.className = 'debugColumn';
      section.dataset.debug = kind;
      showText(heading, COLUMN_TITLES[kind]);
      section.append(heading);
      for (const type of DEBUG_ENEMY_TYPES) {
        const card = document.createElement('button'),
          picture = document.createElement('div'),
          title = document.createElement('h4');
        card.type = 'button';
        card.className = 'shopCard debugCard';
        card.dataset.debug = kind;
        card.dataset.enemy = type;
        picture.className = 'shopPicture';
        showText(picture, symbols[type] || '?');
        showText(title, names[type]);
        const power = document.createElement('small');
        power.className = 'debugPower';
        showText(
          power,
          'puissance ' + String(Math.round(ENEMY_POWER[type] * 100) / 100).replace('.', ','),
        );
        card.append(picture, title, power);
        card.onclick = () => this.begin(kind, type);
        section.append(card);
      }
      if (kind === 'dummy') {
        const clear = document.createElement('button');
        clear.type = 'button';
        clear.className = 'shopCard debugCard debugClear';
        showText(clear, 'Retirer les mannequins');
        clear.onclick = () => void this.clearDummies();
        section.append(clear);
      }
      return section;
    });
  }
  begin(kind: DebugEnemyKind, type: EnemyType): void {
    this.kind = kind;
    this.type = type;
    this.options.closeShop();
    this.render();
  }
  cancel(): void {
    this.kind = this.type = null;
    this.target = null;
    this.marker.setEnabled(false);
    this.status.classList.add('hidden');
  }
  async clearDummies(): Promise<void> {
    if (await this.options.command({ action: 'clear-dummies' }))
      this.options.notify('Mannequins retirés', 2);
  }
  // Point where the chosen species would be placed: on the aimed surface for
  // walkers; in the air for flyers, in front of the camera (short of a surface).
  aim(): Vector3 | null {
    const { options } = this;
    if (!this.type) return null;
    const surface = options.aimSurface();
    if (options.grounded[this.type]) return surface && new Vector3(surface.x, surface.y, surface.z);
    const origin = options.camera.globalPosition.clone(),
      direction = forwardOf(options.camera);
    const distance = surface
      ? Math.min(
          FLYER_HOVER_DISTANCE,
          Vector3.Distance(origin, new Vector3(surface.x, surface.y, surface.z)) * 0.8,
        )
      : FLYER_HOVER_DISTANCE;
    return origin.addInPlace(direction.scaleInPlace(distance));
  }
  render(): void {
    if (!this.kind || !this.type) return;
    this.target = this.aim();
    this.marker.setEnabled(!!this.target);
    if (this.target) this.marker.position.copyFrom(this.target);
    const name = this.options.names[this.type];
    showText(
      this.status,
      (this.kind === 'dummy' ? 'Mannequin' : 'Ennemi réel') +
        ' · ' +
        name +
        (this.target
          ? ' · Clic : poser'
          : this.options.grounded[this.type]
            ? ' · Visez le sol ou un meuble'
            : ' · Visez un point de la pièce') +
        ' · Échap : quitter',
    );
    this.status.classList.remove('hidden');
  }
  async press(): Promise<void> {
    if (!this.kind || !this.type || this.busy) return;
    this.render();
    const target = this.target;
    if (!target) return;
    const camera = this.options.camera.globalPosition;
    this.busy = true;
    try {
      await this.options.command({
        action: 'place',
        kind: this.kind,
        type: this.type,
        p: [target.x, target.y, target.z],
        // A dummy faces the player who placed it.
        dir: [camera.x - target.x, camera.z - target.z],
      });
    } finally {
      this.busy = false;
    }
  }

  // Collision volumes: boxes (one batch of edges and one of faces) and the
  // triangle colliders of the props (world triangles, 9 floats each; edges only,
  // in another colour).
  showColliders(
    boxes: readonly Collider[],
    enabled: boolean,
    meshes: readonly Float32Array[] = [],
  ): void {
    let key = '';
    if (enabled) {
      let sum = 0;
      for (const box of boxes)
        sum +=
          box.min.x +
          3 * box.min.y +
          7 * box.min.z +
          11 * box.max.x +
          13 * box.max.y +
          17 * box.max.z;
      for (const mesh of meshes)
        sum += mesh.length + (mesh[0] ?? 0) + 3 * (mesh[mesh.length - 1] ?? 0);
      key = boxes.length + '/' + meshes.length + ':' + sum.toFixed(5);
    }
    if (key === this.colliderKey) return;
    this.colliderKey = key;
    for (const child of this.colliders.getChildMeshes(true)) child.dispose(false, true);
    if (!enabled) return;
    const scene = this.options.scene;
    if (meshes.length) {
      const segments: number[] = [];
      for (const mesh of meshes) {
        for (let triangleStart = 0; triangleStart < mesh.length; triangleStart += 9)
          for (const [fromVertex, toVertex] of [
            [0, 3],
            [3, 6],
            [6, 0],
          ])
            segments.push(
              mesh[triangleStart + fromVertex],
              mesh[triangleStart + fromVertex + 1],
              mesh[triangleStart + fromVertex + 2],
              mesh[triangleStart + toVertex],
              mesh[triangleStart + toVertex + 1],
              mesh[triangleStart + toVertex + 2],
            );
      }
      segmentLines('debug-mesh-colliders', scene, segments, MESH_COLLIDER_COLOR, 0.55).parent =
        this.colliders;
    }
    if (!boxes.length) return;
    const faces = inertMesh(CreateBox('debug-collider-faces', { size: 1 }, scene));
    faces.material = unlitMaterial(scene, 'debug-collider-faces', {
      color: COLLIDER_COLOR,
      opacity: 0.12,
      depthWrite: false,
    });
    faces.parent = this.colliders;
    const matrices = new Float32Array(boxes.length * 16),
      matrix = new Matrix(),
      corners: number[] = [];
    boxes.forEach((box, boxIndex) => {
      Matrix.ScalingToRef(
        Math.max(box.max.x - box.min.x, 1e-4),
        Math.max(box.max.y - box.min.y, 1e-4),
        Math.max(box.max.z - box.min.z, 1e-4),
        matrix,
      );
      matrix.setTranslationFromFloats(
        (box.min.x + box.max.x) / 2,
        (box.min.y + box.max.y) / 2,
        (box.min.z + box.max.z) / 2,
      );
      matrix.copyToArray(matrices, boxIndex * 16);
      const x = [box.min.x, box.max.x],
        y = [box.min.y, box.max.y],
        z = [box.min.z, box.max.z];
      for (const first of [0, 1])
        for (const second of [0, 1]) {
          corners.push(x[0], y[first], z[second], x[1], y[first], z[second]);
          corners.push(x[first], y[0], z[second], x[first], y[1], z[second]);
          corners.push(x[first], y[second], z[0], x[first], y[second], z[1]);
        }
    });
    faces.thinInstanceSetBuffer('matrix', matrices, 16);
    faces.alwaysSelectAsActiveMesh = true;
    segmentLines('debug-collider-edges', scene, corners, COLLIDER_COLOR, 0.9).parent =
      this.colliders;
  }

  // Turret range (sphere + circle at its base) and sugar attraction (circle).
  showRanges(structures: readonly Structure[] | undefined, enabled: boolean): void {
    const list = enabled
      ? (structures || []).filter((structure) =>
          ['sentry', 'gatling', 'sugar'].includes(structure.kind),
        )
      : [];
    const key = JSON.stringify(
      list.map((structure) => [
        structure.kind,
        structure.id,
        structure.position,
        structure.y,
        structure.radius,
      ]),
    );
    if (key === this.rangeKey) return;
    this.rangeKey = key;
    for (const child of this.ranges.getChildMeshes(true)) child.dispose(false, true);
    const scene = this.options.scene;
    for (const structure of list) {
      if (!structure.position) continue;
      const sentry = isTurret(structure.kind),
        radius = sentry ? this.options.sentryRange : structure.radius || 0,
        color = sentry ? 0xff8a3d : 0xe9d487,
        y = structure.y || 0;
      if (!(radius > 0)) continue;
      const ring = inertMesh(groundRing('debug-range', scene, radius * 0.985, radius, 96));
      ring.material = unlitMaterial(scene, 'debug-range', {
        color,
        opacity: 0.85,
        depthWrite: false,
      });
      ring.position.set(structure.position[0], y + 0.0015, structure.position[1]);
      ring.parent = this.ranges;
      if (sentry) {
        // Same centre as pickTarget (auto-turret.rules.ts): 2.5 cm above the turret's support.
        const bubble = inertMesh(
          CreateSphere('debug-range-bubble', { diameter: radius * 2, segments: 24 }, scene),
        );
        bubble.material = unlitMaterial(scene, 'debug-range-bubble', {
          color,
          opacity: 0.07,
          depthWrite: false,
          doubleSided: true,
        });
        bubble.position.set(structure.position[0], y + 0.025, structure.position[1]);
        bubble.parent = this.ranges;
      }
    }
  }

  // Large « −38 » above each dummy, with the total of the last 3 seconds.
  showDummyDamage(
    models: ReadonlyMap<number, TransformNode>,
    roster: readonly Profile[],
    damageOf: (index: number) => number,
    wave: number,
    now: number,
  ): void {
    if (wave !== this.labelWave) {
      for (const label of this.labels.values()) this.disposeLabel(label);
      this.labels.clear();
      this.labelWave = wave;
    }
    const seen = new Set<number>(),
      eye = this.options.camera.globalPosition,
      forward = forwardOf(this.options.camera);
    for (const [index, model] of models) {
      const profile = roster[index];
      if (!profile?.dummy) continue;
      seen.add(index);
      let label = this.labels.get(index);
      if (!label) label = this.createLabel(index);
      label.meter.update(damageOf(index), now);
      const text = label.meter.hits.length
        ? '−' + formatDamage(label.meter.last) + '|3 s : ' + formatDamage(label.meter.total)
        : label.meter.seen > 0
          ? '−' + formatDamage(label.meter.last) + '|'
          : profile.name + '|';
      if (text !== label.text) this.drawLabel(label, text);
      const volume = (model.metadata ?? {}) as HitVolume,
        top =
          (volume.hitEllipsoid
            ? volume.hitEllipsoid[1] + (volume.hitCentre?.[1] || 0)
            : volume.sphereRadius || 1) * Math.abs(model.scaling.y);
      const position = label.plane.position;
      position.copyFrom(model.position).y += top * 1.6 + 0.004;
      // Same size on screen at any distance: scaled by its depth in the view.
      const depth = Math.max(position.subtract(eye).dot(forward), 1e-3);
      label.plane.scaling.set(LABEL_HEIGHT * 2 * depth, LABEL_HEIGHT * depth, 1);
    }
    for (const [index, label] of this.labels)
      if (!seen.has(index)) {
        this.disposeLabel(label);
        this.labels.delete(index);
      }
  }
  createLabel(index: number): Label {
    const scene = this.options.scene;
    const texture = new DynamicTexture('damage-label', { width: 256, height: 128 }, scene, true);
    texture.hasAlpha = true;
    const plane = inertMesh(facingPlane('damage-label', scene, 1, 1));
    plane.material = unlitMaterial(scene, 'damage-label', {
      map: texture,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    plane.billboardMode = Mesh.BILLBOARDMODE_ALL;
    plane.alwaysSelectAsActiveMesh = true;
    const label = { plane, texture, meter: new DamageMeter(), text: '' };
    this.labels.set(index, label);
    return label;
  }
  drawLabel(label: Label, text: string): void {
    label.text = text;
    const [main, sub] = text.split('|');
    const drawing = label.texture.getContext() as CanvasRenderingContext2D;
    drawing.clearRect(0, 0, 256, 128);
    drawing.textAlign = 'center';
    drawing.lineJoin = 'round';
    // Largest size (64 px) that fits the label's width.
    const fit = (weight: number, size: number, text: string): void => {
      drawing.font = `${weight} ${size}px system-ui, sans-serif`;
      const width = drawing.measureText(text).width;
      if (width > 236)
        drawing.font = `${weight} ${Math.floor((size * 236) / width)}px system-ui, sans-serif`;
    };
    fit(800, 64, main);
    drawing.lineWidth = 8;
    drawing.strokeStyle = '#1a1a1a';
    drawing.fillStyle = main.startsWith('−') ? '#ffd23d' : '#f2f2e6';
    drawing.strokeText(main, 128, 68);
    drawing.fillText(main, 128, 68);
    if (sub) {
      fit(700, 30, sub);
      drawing.lineWidth = 6;
      drawing.fillStyle = '#f2f2e6';
      drawing.strokeText(sub, 128, 112);
      drawing.fillText(sub, 128, 112);
    }
    label.texture.update();
  }
  disposeLabel(label: Label): void {
    label.plane.dispose(false, true);
    label.texture.dispose();
  }
}
