import {
  WALL_SEGMENT,
  HALF_BRICK,
  wallVisualRuns,
} from '../../elements/defenses/barricade/barricade.rules.ts';
import { createGroundModel } from '../../catalog/client/ground-models.ts';
import { ModelPreview } from '../../engine/render/model-preview.ts';
import {
  groundPlacement,
  airdropPlacement,
} from '../../mechanics/builder/ground-placement.rules.ts';
import { deliveryHeightAt } from '../../mechanics/delivery/delivery.components.ts';
import { GROUND_BUILDS, groundBuild } from '../../catalog/ground-builds.ts';
import { tracedLength, tracedPrice } from '../../mechanics/buildable/buildable.rules.ts';
import type { TracedOffer } from '../../mechanics/buildable/buildable.components.ts';
import { BRICK_PITCH } from '../../elements/defenses/barricade/client/barricade.view.ts';
import { isTurret } from '../../catalog/turrets.ts';
import { isFortification } from '../../catalog/fortifications.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../common/types.ts';
import type {
  GroundDefenseSnapshot,
  GroundDrop,
  GroundStructure,
} from '../../mechanics/buildable/ground-defense.rules.ts';
import type { GroundPoint } from '../../mechanics/ground-walk/ground-navigation.rules.ts';
import type { PlacementPreview } from '../../mechanics/builder/ground-placement.rules.ts';
import type { GroundModelStructure } from '../../catalog/client/ground-models.ts';
import type { WallStructure } from '../../elements/defenses/barricade/barricade.rules.ts';
import type { Delivery } from '../../mechanics/delivery/delivery.components.ts';
import { TurretRigs, type TurretRig } from '../../mechanics/auto-turret/client/turret-rig.view.ts';
import { addScaled } from '../../engine/vector.ts';

/** The DOM calls made here; tests pass a small fake document. */
interface UIDocument {
  createElement<K extends keyof HTMLElementTagNameMap>(tag: K): HTMLElementTagNameMap[K];
  body: { append(...nodes: Node[]): void };
}
/** The Castor truck on the ground: walls and sticky trails are laid from its rear. */
interface GroundCastor {
  air?: undefined;
  grounded: boolean;
  parachute?: boolean;
  /** Rear point [x, z] where trails are laid. */
  rear: [number, number];
  direction: number[];
  x: number;
  y: number;
  z: number;
}
/** The Castor volant: what it builds is dropped below it. */
interface AirCastor {
  air: true;
  grounded: false;
  parachute?: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  landingY: number;
}
/** The Castor (ground truck or Castor volant) the player builds from. */
export type CastorBuilder = GroundCastor | AirCastor;
interface FootState {
  grounded?: boolean;
  parachute?: unknown;
  x: number;
  y: number;
  z: number;
}
interface AimPoint {
  x: number;
  y: number;
  z: number;
}
/** The room snapshot fields read here. */
interface UISnapshot {
  code?: string;
  base?: { epoch?: string } | null;
  groundDefense: GroundDefenseSnapshot;
  dollars: number;
}
/** A preview or airdrop build command, as read for its pose. */
interface PreviewCommand {
  action?: string;
  kind?: string;
  id?: string;
  a?: number[];
  b?: number[] | null;
  angle?: number;
}
interface CommandShape {
  a: readonly number[];
  b?: readonly number[] | null;
  angle?: number;
}
interface FortificationPose {
  kind: string;
  x: number;
  y: number;
  z: number;
  angle: number;
}
/** A falling drop as `deliveryHeightAt` reads it (`fromY` stands for `y`, `item` unused). */
type FallingDrop = GroundDrop & Delivery;
/** The traversed object fields `dispose` reads. */
interface DisposablePart {
  userData?: { meshyShared?: unknown; sharedMaterial?: unknown };
  isInstancedMesh?: boolean;
  dispose?: () => void;
  geometry?: { userData?: { shared?: unknown }; dispose(): void };
  material?: { userData?: { sharedMaterial?: unknown }; dispose(): void };
}
interface GroundDefenseUIOptions {
  THREE: Three;
  scene: THREE.Object3D;
  document: UIDocument;
  command: (order: Record<string, unknown>) => Promise<unknown>;
  snapshot: () => UISnapshot | null | undefined;
  available: () => boolean;
  notify: (message: string, seconds: number) => void;
  releaseMouse: () => void;
  captureMouse: () => void;
  foot: () => FootState | null | undefined;
  aim?: () => AimPoint | null | undefined;
  builder?: () => CastorBuilder | null | undefined;
  fortificationModel?: (pose: FortificationPose) => THREE.Group | null | undefined;
  enabled: () => boolean;
  serverNow?: () => number;
}

// One LEGO brick of the wall model (brick-wall.js), and the trail section bounds.
export { BRICK_PITCH };
export const TRAIL_MIN = 0.01;
export const TRAIL_MAX = 0.25;
export const trailBricks = (length: number): number =>
  Math.floor(Math.max(0, length) / BRICK_PITCH);

/** A traced construction's rate as the status line shows it: « 0,25 $ / 48 mm ». */
function sectionRate(traced: TracedOffer): string {
  const price = String(traced.sectionPrice).replace('.', ',');
  const length =
    traced.section < 0.1
      ? Math.round(traced.section * 1000) + ' mm'
      : Math.round(traced.section * 100) + ' cm';
  return price + ' $ / ' + length;
}

export class GroundDefenseUI {
  serverNow: () => number;
  drops: Map<string, THREE.Object3D>;
  dropModels: THREE.Group;
  foot: () => FootState | null | undefined;
  fortificationModel: GroundDefenseUIOptions['fortificationModel'];
  builder: () => CastorBuilder | null | undefined;
  trailAnchor: number[] | null;
  trailSequence: number;
  aim: GroundDefenseUIOptions['aim'];
  enabled: () => boolean;
  captureMouse: () => void;
  rotation: number;
  active: boolean;
  busy: boolean;
  THREE: Three;
  scene: THREE.Object3D;
  command: GroundDefenseUIOptions['command'];
  snapshot: GroundDefenseUIOptions['snapshot'];
  available: () => boolean;
  notify: GroundDefenseUIOptions['notify'];
  releaseMouse: () => void;
  mode: string;
  key: string;
  models: THREE.Group;
  /** The automatic turrets standing in the room, animated. */
  turrets: TurretRigs;
  tools: [string, string][];
  wheel: HTMLElement;
  dot: HTMLElement;
  status: HTMLButtonElement;
  previewModel: ModelPreview;
  preview: THREE.Group;
  dropLine: THREE.Line<THREE.BufferGeometry, THREE.LineDashedMaterial>;
  radial?: boolean;
  wheelSource?: string | null;
  dx?: number;
  dy?: number;
  sector?: number;
  anchor?: GroundPoint | null;
  candidate?: PlacementPreview | null;
  roomKey?: string;
  constructor({
    THREE,
    scene,
    document,
    command,
    snapshot,
    available,
    notify,
    releaseMouse,
    captureMouse,
    foot,
    aim,
    builder = () => null,
    fortificationModel,
    enabled,
    serverNow = () => Date.now(),
  }: GroundDefenseUIOptions) {
    this.serverNow = serverNow;
    this.drops = new Map(); // falling Castor volant constructions, by drop id
    this.dropModels = new THREE.Group();
    scene.add(this.dropModels);
    this.foot = foot;
    this.fortificationModel = fortificationModel;
    this.builder = builder;
    this.trailAnchor = null;
    this.trailSequence = 0;
    this.aim = aim;
    this.enabled = enabled;
    this.captureMouse = captureMouse;
    this.rotation = 0;
    this.active = false;
    this.busy = false;
    this.THREE = THREE;
    this.scene = scene;
    this.command = command;
    this.snapshot = snapshot;
    this.available = available;
    this.notify = notify;
    this.releaseMouse = releaseMouse;
    this.mode = 'barricade';
    this.key = '';
    this.models = new THREE.Group();
    this.turrets = new TurretRigs(THREE);
    scene.add(this.models);
    // Issue #135: no HUD "Défense" button or tool panel; the G / middle-click
    // wheel is the tool selector (and the only entry into building mode).
    this.tools = [
      ...Object.entries(GROUND_BUILDS).map(([kind, build]): [string, string] => [kind, build.name]),
      ['repair', 'Réparer'],
      ['remove', 'Enlever'],
    ];
    this.wheel = document.createElement('div');
    this.wheel.style.cssText =
      'display:none;position:fixed;z-index:40;left:50%;top:50%;transform:translate(-50%,-50%);width:340px;height:340px;border-radius:50%;border:2px solid #cbdca3;pointer-events:none;color:white;text-align:center';
    this.tools.forEach(([, label], toolIndex) => {
      const angle = (toolIndex * 2 * Math.PI) / this.tools.length;
      const item = document.createElement('strong');
      item.textContent = label;
      item.style.cssText =
        'position:absolute;transform:translate(-50%,-50%);font-size:12px;left:' +
        (50 + 32 * Math.sin(angle)) +
        '%;top:' +
        (50 - 32 * Math.cos(angle)) +
        '%';
      this.wheel.append(item);
    });
    this.dot = document.createElement('span');
    this.dot.style.cssText =
      'position:absolute;width:8px;height:8px;border-radius:50%;background:white;transform:translate(-50%,-50%)';
    this.wheel.append(this.dot);
    document.body.append(this.wheel);
    this.status = document.createElement('button');
    this.status.style.cssText =
      'position:fixed;bottom:65px;left:50%;transform:translateX(-50%);z-index:18;padding:10px;display:none';
    this.status.onclick = () => this.press();
    document.body.append(this.status);
    this.previewModel = new ModelPreview(THREE, scene);
    this.preview = this.previewModel.root;
    this.preview.visible = false;
    // Castor volant: vertical guide from the helicopter to the landing point.
    this.dropLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, -1, 0)]),
      new THREE.LineDashedMaterial({
        color: 0xd5ef73,
        dashSize: 0.01,
        gapSize: 0.008,
        transparent: true,
        opacity: 0.8,
      }),
    );
    this.dropLine.computeLineDistances();
    this.dropLine.visible = false;
    scene.add(this.preview, this.dropLine);
  }
  openWheel(source = 'mouse'): boolean {
    if (this.radial || !this.available() || !this.enabled() || this.busy) return false;
    this.cancel();
    this.radial = true;
    this.wheelSource = source;
    this.dx = this.dy = 0;
    this.wheel.style.display = 'block';
    this.moveWheel(0, 0);
    return true;
  }
  moveWheel(dx: number, dy: number): void {
    this.dx! += dx;
    this.dy! += dy;
    const length = Math.hypot(this.dx!, this.dy!);
    if (length > 108) {
      this.dx! *= 108 / length;
      this.dy! *= 108 / length;
    }
    const toolCount = this.tools.length;
    this.sector =
      length < 18
        ? -1
        : (Math.round((Math.atan2(this.dx!, -this.dy!) * toolCount) / (2 * Math.PI)) + toolCount) %
          toolCount;
    this.dot.style.left = 120 + this.dx! + 'px';
    this.dot.style.top = 120 + this.dy! + 'px';
    const sectors = this.tools.map(
      (tool, toolIndex) =>
        (toolIndex === this.sector ? '#53754d' : '#19352fee') +
        ' ' +
        (toolIndex * 360) / toolCount +
        'deg ' +
        (((toolIndex + 1) * 360) / toolCount - 1) +
        'deg, #90a78a ' +
        (((toolIndex + 1) * 360) / toolCount - 1) +
        'deg ' +
        ((toolIndex + 1) * 360) / toolCount +
        'deg',
    );
    this.wheel.style.background =
      'conic-gradient(from ' + -180 / toolCount + 'deg,' + sectors.join(',') + ')';
  }
  finishWheel(source = 'mouse'): boolean {
    if (!this.radial || this.wheelSource !== source) return false;
    const index = this.sector!;
    this.radial = false;
    this.wheelSource = null;
    this.wheel.style.display = 'none';
    if (index >= 0 && this.available() && this.enabled()) this.selectTool(this.tools[index][0]);
    return true;
  }
  handleWheelKey(code: string, pressed: boolean, repeat = false): boolean | undefined {
    if (code !== 'KeyG') return false;
    if (pressed) {
      if (repeat) return this.radial && this.wheelSource === 'keyboard';
      return this.openWheel('keyboard');
    }
    if (!this.radial || this.wheelSource !== 'keyboard') return false;
    return this.finishWheel('keyboard');
  }
  // Enter building mode with one tool (Castor defenses: from its driving seat).
  selectTool(kind: string): boolean {
    if (kind === 'barricade' && this.builder()?.air) {
      this.notify('Le Castor volant ne largue pas de mur LEGO.', 3);
      return false;
    }
    if (groundBuild(kind)?.castor && !this.builder()) {
      this.notify('Construisez cette défense depuis un Castor.', 3);
      return false;
    }
    this.anchor = null;
    this.trailAnchor = null;
    this.mode = kind;
    this.active = true;
    this.captureMouse();
    return true;
  }
  cancel(): void {
    this.trailAnchor = null;
    this.radial = false;
    this.wheelSource = null;
    this.wheel.style.display = 'none';
    this.active = false;
    this.anchor = null;
    this.preview.visible = false;
    this.dropLine.visible = false;
    this.status.style.display = 'none';
  }
  press(): void {
    if (!this.enabled() || this.busy) return;
    const castor = this.builder();
    if (castor?.air) {
      this.confirm();
      return;
    }
    if (castor && groundBuild(this.mode)?.traced) {
      if (this.trailAnchor) this.finishTrail(castor);
      else this.trailAnchor = castor.rear;
      return;
    }
    this.update();
    if (!this.anchor && this.active && this.candidate?.center && groundBuild(this.mode)?.traced)
      this.anchor = this.candidate.center;
    else this.confirm();
  }
  async confirm(): Promise<void> {
    if (!this.active || this.busy || !this.enabled()) return;
    this.update();
    const candidate = this.candidate;
    if (!this.active || !candidate || candidate.error || candidate.startOnly) return;
    this.anchor = null;
    this.busy = true;
    try {
      const { id, ...body } = candidate.command!;
      await this.command({ ...body, ...(id ? { target: id } : {}) });
    } finally {
      this.busy = false;
    }
  }
  // Stopping keeps the section already laid behind the truck, billed pro rata.
  async finishTrail(castor: GroundCastor): Promise<void> {
    const from = this.trailAnchor!;
    this.trailAnchor = null;
    this.previewModel.clear();
    const raw = Math.hypot(castor.rear[0] - from[0], castor.rear[1] - from[1]);
    const traced = groundBuild(this.mode)!.traced!;
    const distance = tracedLength(traced, raw);
    if (
      distance < (traced.minimum?.length ?? TRAIL_MIN) ||
      distance > TRAIL_MAX ||
      this.busy ||
      !this.enabled()
    )
      return;
    this.busy = true;
    try {
      await this.command({
        action: 'build',
        kind: this.mode,
        a: from,
        b: from.map(
          (coordinate, axis) => coordinate + ((castor.rear[axis] - coordinate) * distance) / raw,
        ),
        request: this.trailRequest(),
      });
    } finally {
      this.busy = false;
    }
  }
  trailRequest(): string {
    return (
      'castor:' +
      (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + ':' + ++this.trailSequence)
    );
  }
  async advanceTrail(): Promise<void> {
    const castor = this.builder();
    if (
      !castor ||
      !castor.grounded ||
      castor.y >= 0.025 ||
      !this.enabled() ||
      !this.trailAnchor ||
      this.busy
    )
      return;
    const from = this.trailAnchor;
    const distance = Math.hypot(castor.rear[0] - from[0], castor.rear[1] - from[1]);
    // Commit 48 mm LEGO / 20 cm tape sections (billed pro rata); the bricks in between are shown
    // one by one by the trail preview.
    const step = groundBuild(this.mode)!.traced!.section;
    if (distance + 1e-9 < step) return;
    if (distance > TRAIL_MAX) {
      this.trailAnchor = null;
      this.notify('Trajet de construction interrompu : trop éloigné.', 3);
      return;
    }
    const to = from.map(
      (coordinate, axis) =>
        coordinate + ((castor.rear[axis] - coordinate) * Math.min(step, distance)) / distance,
    );
    this.busy = true;
    try {
      const request = this.trailRequest();
      const accepted = await this.command({
        action: 'build',
        kind: this.mode,
        a: from,
        b: to,
        request,
      });
      if (accepted === false) this.trailAnchor = null;
      else this.trailAnchor = to;
    } finally {
      this.busy = false;
    }
  }
  update(): void {
    const snap = this.snapshot();
    if (!this.available() || (this.radial && !this.enabled())) this.cancel();
    const key = [snap?.code, snap?.base?.epoch, snap?.groundDefense?.revision].join(':');
    if (key !== this.key) {
      if (this.roomKey !== [snap?.code, snap?.base?.epoch].join(':')) {
        this.cancel();
        this.turrets.clear();
      }
      this.roomKey = [snap?.code, snap?.base?.epoch].join(':');
      this.key = key;
      this.rebuild(snap?.groundDefense?.structures || []);
    }
    this.turrets.update(
      (snap?.groundDefense?.structures || []).filter((structure) => isTurret(structure.kind)),
    );
    this.renderDrops(snap);
    this.preview.visible = false;
    this.dropLine.visible = false;
    this.status.style.display = this.active && this.enabled() ? 'block' : 'none';
    if (!this.active || !this.enabled()) {
      this.anchor = null;
      return;
    }
    const castor = this.builder();
    if (this.trailAnchor && castor && !castor.air) {
      this.candidate = null;
      this.status.disabled = false;
      const laid = this.showTrail(castor);
      const traced = groundBuild(this.mode)!.traced!;
      this.status.textContent =
        'Castor · ' +
        traced.trailName +
        ' en continu · ' +
        laid.toFixed(2).replace('.', ',') +
        ' $ en cours · ' +
        sectionRate(traced) +
        ' au prorata · Cliquez pour arrêter';
      this.advanceTrail();
      return;
    }
    const builder = this.builder();
    if (builder?.air) {
      this.updateAirdrop(builder, snap!);
      return;
    }
    if (builder?.grounded && builder.y < 0.025 && this.mode === 'barricade' && !this.trailAnchor) {
      const start = builder.rear;
      const heading = builder.direction || [0, 1];
      const end = addScaled(start, heading, WALL_SEGMENT);
      this.candidate = { center: start, startOnly: true };
      this.status.disabled = this.busy;
      this.status.textContent =
        'Castor · Clic pour commencer · ' +
        sectionRate(groundBuild('barricade')!.traced!) +
        ' · Échap : quitter';
      this.previewModel.show(
        'castor-wall-start',
        () =>
          createGroundModel(this.THREE, {
            kind: 'barricade',
            hp: 100,
            a: [-WALL_SEGMENT / 2, 0],
            b: [WALL_SEGMENT / 2, 0],
          } as GroundModelStructure),
        {
          x: (start[0] + end[0]) / 2,
          y: 0,
          z: (start[1] + end[1]) / 2,
          angle: -Math.atan2(heading[1], heading[0]),
        },
        true,
      );
      return;
    }
    const candidate = (this.candidate = groundPlacement({
      anchor: this.anchor,
      foot: this.foot(),
      aim: this.aim?.(),
      mode: this.mode,
      rotation: this.rotation,
      defense: snap!.groundDefense,
      dollars: snap!.dollars,
      castor: !!this.builder(),
    }));
    this.status.textContent =
      candidate.error ||
      (this.busy
        ? 'Envoi…'
        : `${this.anchor ? 'Clic pour terminer' : groundBuild(this.mode)?.traced ? 'Clic pour commencer' : 'Clic'} · ${this.mode === 'repair' ? 'Réparer' : this.mode === 'remove' ? 'Enlever' : 'Poser'} · ${candidate.price} $ · Échap : quitter`);
    this.status.disabled = !!candidate.error || this.busy;
    if (!candidate.center) return;
    const command = candidate.command as PreviewCommand | undefined;
    const target = (command?.id &&
      snap!.groundDefense.structures.find((structure) => structure.id === command.id)) as
      GroundStructure | undefined;
    const kind = target?.kind || this.mode;
    if (['repair', 'remove'].includes(kind)) return;
    const shape = target || command;
    const shapeStart = shape?.a || candidate.center!;
    const shapeEnd =
      shape?.b || (groundBuild(kind)?.traced ? [shapeStart[0] + 0.024, shapeStart[1]] : null);
    const position =
      target?.position ||
      (shapeEnd
        ? [(shapeStart[0] + shapeEnd[0]) / 2, (shapeStart[1] + shapeEnd[1]) / 2]
        : candidate.center!);
    const length = shapeEnd
      ? Math.hypot(shapeEnd[0] - shapeStart[0], shapeEnd[1] - shapeStart[1])
      : 0;
    const angle = shapeEnd
      ? -Math.atan2(shapeEnd[1] - shapeStart[1], shapeEnd[0] - shapeStart[0])
      : shape?.angle || 0;
    const previewKey = kind + ':' + length.toFixed(4);
    this.previewModel.show(
      previewKey,
      () => this.modelOf(kind, length, target?.radius),
      { x: position[0], y: 0, z: position[1], angle },
      !candidate.error,
    );
    if (candidate.startOnly) {
      this.status.textContent = 'Clic : fixer le début · Échap : quitter';
      this.status.disabled = this.busy;
    }
  }

  // A construction centred on the origin, for previews and falling drops.
  modelOf(kind: string, length = 0, radius = 0.15): THREE.Group | null | undefined {
    if (isFortification(kind))
      return this.fortificationModel?.({ kind, x: 0, y: 0.00005, z: 0, angle: 0 });
    return createGroundModel(this.THREE, {
      kind,
      position: [0, 0],
      angle: 0,
      hp: 100,
      radius: radius || 0.15,
      a: [-length / 2, 0],
      b: [length / 2, 0],
    });
  }
  // Pose (centre, length, angle) of a build command, as previews draw it.
  static shapeOf(command: CommandShape): {
    position: readonly number[];
    length: number;
    angle: number;
  } {
    const { a: start, b: end } = command;
    if (!end) return { position: start, length: 0, angle: command.angle || 0 };
    return {
      position: [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2],
      length: Math.hypot(end[0] - start[0], end[1] - start[1]),
      angle: -Math.atan2(end[1] - start[1], end[0] - start[0]),
    };
  }
  // Castor volant: see-through preview where the construction will land,
  // straight below the helicopter and turned like it, with a vertical guide.
  updateAirdrop(builder: CastorBuilder, snap: UISnapshot): void {
    const candidate = (this.candidate = airdropPlacement({
      builder,
      mode: this.mode,
      defense: snap.groundDefense,
      dollars: snap.dollars,
    }));
    const verb =
      this.mode === 'repair' ? 'Réparer' : this.mode === 'remove' ? 'Enlever' : 'Larguer';
    this.status.textContent =
      candidate.error ||
      (this.busy ? 'Envoi…' : `Clic · ${verb} · ${candidate.price} $ · Échap : quitter`);
    this.status.disabled = !!candidate.error || this.busy;
    if (!Number.isFinite(candidate.landingY)) return;
    const line = this.dropLine;
    line.position.set(builder.x, builder.y, builder.z);
    line.scale.set(1, Math.max(1e-4, builder.y - candidate.landingY!), 1);
    line.visible = builder.y > candidate.landingY!;
    const command = candidate.command as PreviewCommand | undefined;
    if (command?.action !== 'build') return;
    const shape = GroundDefenseUI.shapeOf(command as CommandShape);
    this.previewModel.show(
      'air:' + command.kind + ':' + shape.length.toFixed(4),
      () => this.modelOf(command.kind!, shape.length),
      { x: shape.position[0], y: candidate.landingY!, z: shape.position[1], angle: shape.angle },
      !candidate.error,
    );
  }
  // Constructions dropped by a Castor volant, falling until the server builds them.
  renderDrops(snap: UISnapshot | null | undefined): void {
    const active = new Set<string>();
    const now = this.serverNow();
    for (const drop of (snap?.groundDefense?.drops || []) as FallingDrop[]) {
      active.add(drop.id);
      let model: THREE.Object3D | null | undefined = this.drops.get(drop.id);
      if (!model) {
        const shape = GroundDefenseUI.shapeOf(drop.command as CommandShape);
        model = this.modelOf(drop.kind, shape.length);
        if (!model) continue;
        model.userData.shape = shape;
        this.dropModels.add(model);
        this.drops.set(drop.id, model);
      }
      const { position, angle } = model.userData.shape;
      model.position.set(position[0], deliveryHeightAt(drop, now), position[1]);
      model.rotation.y = angle;
    }
    for (const [key, model] of this.drops)
      if (!active.has(key)) {
        this.dropModels.remove(model);
        GroundDefenseUI.dispose(model);
        this.drops.delete(key);
      }
  }

  // Live section between the last committed point and the truck's rear. The
  // brick count only grows by whole bricks, so bricks appear one at a time and
  // the instanced preview is rebuilt only when a brick is added.
  showTrail(castor: GroundCastor): number {
    const anchor = this.trailAnchor!,
      rear = castor.rear;
    const length = Math.min(TRAIL_MAX, Math.hypot(rear[0] - anchor[0], rear[1] - anchor[1]));
    const bricks =
      this.mode === 'barricade' ? Math.floor((length + 1e-9) / HALF_BRICK) : trailBricks(length);
    if (!bricks) {
      this.preview.visible = false;
      return 0;
    }
    const shown = bricks * (this.mode === 'barricade' ? HALF_BRICK : BRICK_PITCH);
    const angle = Math.atan2(rear[1] - anchor[1], rear[0] - anchor[0]);
    const end = [anchor[0] + Math.cos(angle) * shown, anchor[1] + Math.sin(angle) * shown];
    this.previewModel.show(
      'trail:' + this.mode + ':' + bricks,
      () =>
        createGroundModel(this.THREE, {
          kind: this.mode,
          position: [0, 0],
          angle: 0,
          hp: 100,
          a: [-shown / 2, 0],
          b: [shown / 2, 0],
        } as unknown as GroundModelStructure),
      { x: (anchor[0] + end[0]) / 2, y: 0, z: (anchor[1] + end[1]) / 2, angle: -angle },
      true,
    );
    return tracedPrice(groundBuild(this.mode)!.traced!, length);
  }

  static dispose(model: THREE.Object3D): void {
    model.traverse((part: DisposablePart) => {
      // Meshy T-01 / howitzer geometry and atlases are shared by every copy.
      if (part.userData?.meshyShared) return;
      if (part.isInstancedMesh) part.dispose!();
      if (!part.geometry?.userData?.shared) part.geometry?.dispose();
      if (!part.userData?.sharedMaterial && !part.material?.userData?.sharedMaterial)
        part.material?.dispose();
    });
  }
  rebuild(structures: GroundStructure[]): void {
    // Keep articulated sentries alive across shot/ammo revisions. Rebuilding
    // dozens of meshes and resetting their pivots every 500 ms is expensive.
    const keep = this.turrets.retain(structures.filter((structure) => isTurret(structure.kind)));
    for (const child of [...this.models.children]) {
      if (keep.has(child)) continue;
      this.models.remove(child);
      GroundDefenseUI.dispose(child);
    }
    const THREE = this.THREE;
    for (const structure of [
      ...structures.filter((structure) => structure.kind !== 'barricade'),
      ...wallVisualRuns(structures as (GroundStructure & WallStructure)[]),
    ]) {
      // Occupied fortifications are already rendered with their articulated gun and operator.
      if (isFortification(structure.kind)) continue;
      if (isTurret(structure.kind) && this.turrets.has(structure.id)) continue;
      const group = createGroundModel(THREE, structure as unknown as GroundModelStructure);
      group.position.y += structure.y || 0; // dropped on furniture by a Castor volant
      if (group.userData.sentry)
        this.turrets.adopt(structure.id, structure.kind, group, group.userData.sentry as TurretRig);
      this.models.add(group);
    }
  }
  drawRadar(
    ctx: CanvasRenderingContext2D,
    defense: { structures?: readonly GroundStructure[] } | null | undefined,
  ): void {
    for (const structure of defense?.structures || []) {
      if (structure.kind === 'antitank') {
        ctx.fillStyle = '#9eb9a0';
        ctx.fillRect(
          108 + structure.position![0] / 0.04,
          108 + (structure.position![1] / 0.04) * 0.88,
          7,
          7,
        );
      } else if (isTurret(structure.kind)) {
        ctx.fillStyle = structure.ammo! > 0 ? '#a0c89b' : '#6e6660';
        ctx.fillRect(
          108 + structure.position![0] / 0.04,
          108 + (structure.position![1] / 0.04) * 0.88,
          5,
          5,
        );
      } else if (structure.kind === 'sugar') {
        ctx.strokeStyle = '#e9d487bb';
        ctx.beginPath();
        ctx.ellipse(
          110 + structure.position![0] / 0.04,
          110 + (structure.position![1] / 0.04) * 0.88,
          structure.radius! / 0.04,
          (structure.radius! / 0.04) * 0.88,
          0,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
      } else {
        ctx.strokeStyle = structure.kind === 'sticky' ? '#dccda8' : '#bca17a';
        ctx.lineWidth = structure.kind === 'sticky' ? 2 : 3;
        ctx.beginPath();
        ctx.moveTo(110 + structure.a![0] / 0.04, 110 + (structure.a![1] / 0.04) * 0.88);
        ctx.lineTo(110 + structure.b![0] / 0.04, 110 + (structure.b![1] / 0.04) * 0.88);
        ctx.stroke();
        ctx.lineWidth = 1;
      }
    }
  }
}
