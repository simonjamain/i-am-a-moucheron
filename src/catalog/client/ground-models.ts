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
import type * as THREE from 'three/webgpu';
import type { Three, Vec2 } from '../../common/types.ts';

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

type ModelMaker = (THREE: Three, structure: GroundModelStructure, group: THREE.Group) => void;

const turretModel: ModelMaker = (THREE, structure, group) => {
  const [x, z] = structure.position;
  group.position.set(x, 0, z);
  group.rotation.y = structure.angle || 0;
  const sentry = TURRET_MODELS[structure.kind as TurretKind](THREE);
  group.userData.sentry = sentry;
  group.add(sentry.group);
};

/** The model of each kind of construction (the fortifications have their own, with a gunner). */
const GROUND_MODELS: Readonly<Record<string, ModelMaker>> = {
  sugar: (THREE, structure, group) => {
    const [x, z] = structure.position;
    const paper = new THREE.Mesh(
      new THREE.BoxGeometry(0.042, 0.002, 0.03),
      new THREE.MeshBasicMaterial({ color: '#f5ece2' }),
    );
    paper.position.set(0, 0.002, 0);
    group.position.set(x, 0, z);
    group.rotation.y = structure.angle || 0;
    group.add(paper);
    // Two printed stripes and a lifted paper lip mark the torn opening.
    for (const offset of [-0.008, -0.004, 0.014]) {
      const fold = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.001, 0.003),
        new THREE.MeshBasicMaterial({ color: offset > 0 ? '#c8ae88' : '#548ba1' }),
      );
      fold.position.set(0, 0.0035, offset);
      if (offset > 0) fold.rotation.x = -0.55;
      group.add(fold);
    }
    for (let index = 0; index < 6; index++) {
      const grain = new THREE.Mesh(
        new THREE.BoxGeometry(0.002, 0.002, 0.002),
        new THREE.MeshBasicMaterial({ color: '#faf9ed' }),
      );
      grain.position.set(-0.015 + (index % 3) * 0.009, 0.003, 0.02 + Math.floor(index / 3) * 0.006);
      group.add(grain);
    }
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(structure.radius - 0.002, structure.radius, 56),
      new THREE.MeshBasicMaterial({
        color: '#e9d487',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.55,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.002, 0);
    group.add(ring);
  },
  sentry: turretModel,
  gatling: turretModel,
  barricade: (THREE, structure, group) => {
    for (const segment of structure.wholeWall
      ? [structure]
      : tracePieces(BARRICADE.build.traced, structure.a, structure.b, structure.id || 'preview'))
      group.add(
        // tracePieces returns plain number[] endpoints; brick walls read [x, z].
        createBrickWall(THREE, { ...segment, hp: structure.hp } as WallEnds),
      );
  },
  sticky: (THREE, structure, group) => {
    const dx = structure.b[0] - structure.a[0];
    const dz = structure.b[1] - structure.a[1];
    const length = Math.hypot(dx, dz);
    const x = (structure.a[0] + structure.b[0]) / 2;
    const z = (structure.a[1] + structure.b[1]) / 2;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(length, 0.001, 0.03),
      new THREE.MeshBasicMaterial({ color: '#dcd3a8', transparent: true, opacity: 0.6 }),
    );
    mesh.position.set(x, 0.001, z);
    mesh.rotation.y = -Math.atan2(dz, dx);
    group.add(mesh);
    const sheen = new THREE.Mesh(
      new THREE.BoxGeometry(length, 0.0002, 0.003),
      new THREE.MeshBasicMaterial({ color: '#f8efcf' }),
    );
    sheen.position.set(0, 0.0006, 0.01);
    mesh.add(sheen);
  },
};

// One model factory for both placed structures and placement previews.
export function createGroundModel(THREE: Three, structure: GroundModelStructure): THREE.Group {
  const group = new THREE.Group();
  GROUND_MODELS[structure.kind]?.(THREE, structure, group);
  return group;
}

/** What is drawn for the standing structures: wall pieces in a line are drawn as one run. */
export function drawnStructures<S extends { kind: string }>(structures: readonly S[]): S[] {
  return [
    ...structures.filter((structure) => structure.kind !== 'barricade'),
    ...(wallVisualRuns(structures as unknown as (S & WallStructure)[]) as unknown as S[]),
  ];
}
