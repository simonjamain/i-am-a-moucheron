import { splitBarricade } from '../ground-defense.ts';
import { createBrickWall } from '../brick-wall.ts';
import { createSentryModel } from './sentry-model.ts';
import { createGatlingModel } from './gatling-model.ts';
import { isTurret, type TurretKind } from '../ground-sentry.ts';

const TURRET_MODELS: Readonly<
  Record<TurretKind, typeof createSentryModel | typeof createGatlingModel>
> = { sentry: createSentryModel, gatling: createGatlingModel };
import type { WallStructure } from '../brick-rules.ts';
import type * as THREE from 'three/webgpu';
import type { Three, Vec2 } from '../../common/types.ts';

type WallEnds = Pick<WallStructure, 'a' | 'b' | 'hp'>;

/** A placed structure or a placement preview; the fields read depend on `kind`
 * (sugar/sentry/gatling: position, angle, radius; walls and sticky: a, b, hp). */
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

// One model factory for both placed structures and placement previews.
export function createGroundModel(THREE: Three, structure: GroundModelStructure): THREE.Group {
  const group = new THREE.Group();
  if (structure.kind === 'sugar') {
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
    for (let i = 0; i < 6; i++) {
      const grain = new THREE.Mesh(
        new THREE.BoxGeometry(0.002, 0.002, 0.002),
        new THREE.MeshBasicMaterial({ color: '#faf9ed' }),
      );
      grain.position.set(-0.015 + (i % 3) * 0.009, 0.003, 0.02 + Math.floor(i / 3) * 0.006);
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
  } else if (isTurret(structure.kind)) {
    const [x, z] = structure.position;
    group.position.set(x, 0, z);
    group.rotation.y = structure.angle || 0;
    const sentry = TURRET_MODELS[structure.kind](THREE);
    group.userData.sentry = sentry;
    group.add(sentry.group);
  } else if (structure.kind === 'barricade') {
    for (const segment of structure.wholeWall
      ? [structure]
      : splitBarricade(structure.a, structure.b, structure.id || 'preview'))
      group.add(
        // splitBarricade returns plain number[] endpoints; brick walls read [x, z].
        createBrickWall(THREE, { ...segment, hp: structure.hp } as WallEnds),
      );
  } else {
    const dx = structure.b[0] - structure.a[0];
    const dz = structure.b[1] - structure.a[1];
    const length = Math.hypot(dx, dz);
    const x = (structure.a[0] + structure.b[0]) / 2;
    const z = (structure.a[1] + structure.b[1]) / 2;
    const intact = structure.kind !== 'barricade' || structure.hp > 0;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(
        length,
        structure.kind === 'sticky' ? 0.001 : 0.02,
        structure.kind === 'sticky' ? 0.03 : 0.008,
      ),
      new THREE.MeshBasicMaterial({
        color: structure.kind === 'sticky' ? '#dcd3a8' : intact ? '#ab8354' : '#574637',
        transparent: structure.kind === 'sticky',
        opacity: structure.kind === 'sticky' ? 0.6 : 1,
      }),
    );
    mesh.position.set(x, structure.kind === 'sticky' ? 0.001 : 0.01, z);
    mesh.rotation.y = -Math.atan2(dz, dx);
    mesh.visible = intact;
    group.add(mesh);
    if (structure.kind === 'sticky') {
      const sheen = new THREE.Mesh(
        new THREE.BoxGeometry(length, 0.0002, 0.003),
        new THREE.MeshBasicMaterial({ color: '#f8efcf' }),
      );
      sheen.position.set(0, 0.0006, 0.01);
      mesh.add(sheen);
    }
  }
  return group;
}
