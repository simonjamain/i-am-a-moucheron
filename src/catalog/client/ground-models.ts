import { tracePieces } from '../../mechanics/buildable/buildable.rules.ts';
import { BARRICADE } from '../../elements/defenses/barricade/barricade.recipe.ts';
import { createBrickWall } from '../../elements/defenses/barricade/client/barricade.view.ts';
import { createSentryModel } from '../../elements/defenses/sentry/client/sentry.view.ts';
import { createGatlingModel } from '../../elements/defenses/gatling/client/gatling.view.ts';
import type { TurretKind } from '../turrets.ts';

const TURRET_MODELS: Readonly<
  Record<TurretKind, typeof createSentryModel | typeof createGatlingModel>
> = { sentry: createSentryModel, gatling: createGatlingModel };
import {
  wallVisualRuns,
  type WallStructure,
} from '../../elements/defenses/barricade/barricade.rules.ts';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { unlitMaterial } from '../../engine/render/materials.ts';
import { groundRing } from '../../engine/render/geometry.ts';
import { nodeData } from '../../engine/render/scene-nodes.ts';
import type { Vec2 } from '../../common/types.ts';

type WallEnds = Pick<WallStructure, 'a' | 'b' | 'hp'>;

/** A placed structure or a placement preview; the fields read depend on its model
 * (sugar, turrets: position, angle, radius; walls and sticky: a, b, hp). */
export interface GroundModelStructure {
  kind: string;
  position: readonly number[];
  angle?: number;
  radius: number;
  a: Vec2;
  b: Vec2;
  hp: number;
  id?: string | number;
  wholeWall?: boolean;
}

/** One flat-coloured material per scene, colour and opacity, shared by every model. */
const materials = new WeakMap<Scene, Map<string, PBRMaterial>>();
function flatMaterial(scene: Scene, color: string, opacity = 1): PBRMaterial {
  if (!materials.has(scene)) materials.set(scene, new Map());
  const byColor = materials.get(scene)!;
  const key = color + '/' + opacity;
  if (!byColor.has(key))
    byColor.set(key, unlitMaterial(scene, 'ground-' + key, { color, opacity, doubleSided: true }));
  return byColor.get(key)!;
}

function flatBox(
  scene: Scene,
  parent: TransformNode,
  size: readonly [number, number, number],
  position: readonly [number, number, number],
  color: string,
  opacity = 1,
) {
  const mesh = CreateBox('ground-box', { width: size[0], height: size[1], depth: size[2] }, scene);
  mesh.material = flatMaterial(scene, color, opacity);
  mesh.parent = parent;
  mesh.position.set(...position);
  return mesh;
}

type ModelMaker = (scene: Scene, structure: GroundModelStructure, group: TransformNode) => void;

const turretModel: ModelMaker = (scene, structure, group) => {
  const [x, z] = structure.position;
  group.position.set(x, 0, z);
  group.rotation.y = structure.angle || 0;
  const sentry = TURRET_MODELS[structure.kind as TurretKind](scene);
  nodeData(group).sentry = sentry;
  sentry.group.parent = group;
};

/** The model of each kind of construction (the fortifications have their own, with a gunner). */
const GROUND_MODELS: Readonly<Record<string, ModelMaker>> = {
  sugar: (scene, structure, group) => {
    const [x, z] = structure.position;
    group.position.set(x, 0, z);
    group.rotation.y = structure.angle || 0;
    flatBox(scene, group, [0.042, 0.002, 0.03], [0, 0.002, 0], '#f5ece2');
    // Two printed stripes and a lifted paper lip mark the torn opening.
    for (const offset of [-0.008, -0.004, 0.014]) {
      const fold = flatBox(
        scene,
        group,
        [0.04, 0.001, 0.003],
        [0, 0.0035, offset],
        offset > 0 ? '#c8ae88' : '#548ba1',
      );
      if (offset > 0) fold.rotation.x = -0.55;
    }
    for (let grainIndex = 0; grainIndex < 6; grainIndex++)
      flatBox(
        scene,
        group,
        [0.002, 0.002, 0.002],
        [-0.015 + (grainIndex % 3) * 0.009, 0.003, 0.02 + Math.floor(grainIndex / 3) * 0.006],
        '#faf9ed',
      );
    const ring = groundRing('sugar-range', scene, structure.radius - 0.002, structure.radius, 56);
    ring.material = flatMaterial(scene, '#e9d487', 0.55);
    ring.parent = group;
    ring.position.y = 0.002;
  },
  sentry: turretModel,
  gatling: turretModel,
  barricade: (scene, structure, group) => {
    for (const segment of structure.wholeWall
      ? [structure]
      : tracePieces(BARRICADE.build.traced, structure.a, structure.b, structure.id || 'preview'))
      // tracePieces returns plain number[] endpoints; brick walls read [x, z].
      createBrickWall(scene, { ...segment, hp: structure.hp } as WallEnds).parent = group;
  },
  sticky: (scene, structure, group) => {
    const dx = structure.b[0] - structure.a[0];
    const dz = structure.b[1] - structure.a[1];
    const length = Math.hypot(dx, dz);
    const tape = flatBox(
      scene,
      group,
      [length, 0.001, 0.03],
      [(structure.a[0] + structure.b[0]) / 2, 0.001, (structure.a[1] + structure.b[1]) / 2],
      '#dcd3a8',
      0.6,
    );
    tape.rotation.y = -Math.atan2(dz, dx);
    flatBox(scene, tape, [length, 0.0002, 0.003], [0, 0.0006, 0.01], '#f8efcf');
  },
};

// One model factory for both placed structures and placement previews.
export function createGroundModel(scene: Scene, structure: GroundModelStructure): TransformNode {
  const group = new TransformNode('structure-' + structure.kind, scene);
  GROUND_MODELS[structure.kind]?.(scene, structure, group);
  return group;
}

/** What is drawn for the standing structures: wall pieces in a line are drawn as one run. */
export function drawnStructures<S extends { kind: string }>(structures: readonly S[]): S[] {
  return [
    ...structures.filter((structure) => structure.kind !== 'barricade'),
    ...(wallVisualRuns(structures as unknown as (S & WallStructure)[]) as unknown as S[]),
  ];
}
