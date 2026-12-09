import { BRICK_PITCH, HALF_BRICK, WALL_ROWS, wallLength } from '../barricade.rules.ts';
export { BRICK_PITCH } from '../barricade.rules.ts';
import { BRICK_POSITIONS, BRICK_INDICES } from './barricade.data.ts';
import type { WallStructure } from '../barricade.rules.ts';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { instancedCopy, meshFromArrays } from '../../../../engine/render/geometry.ts';
import { linearColor, litMaterial } from '../../../../engine/render/materials.ts';

/** One brick of a wall run: centre x, row base y, width (office metres), palette index. */
export interface BrickPlacement {
  x: number;
  y: number;
  width: number;
  color: number;
}

// Office metres. A row is one brick body tall; the 2×4 brick is half as deep as
// it is long (issue #99, approved reference). Studs rise above the body.
export const BRICK_ROW = 0.006;
export const BRICK_DEPTH = BRICK_PITCH / 2;
// Share of the normalized model height taken by the body, below the studs.
const BODY_SHARE = 0.787;
export const BRICK_HEIGHT = BRICK_ROW / BODY_SHARE;

// One brick normalized to a unit box resting on y = 0, studs up (the source is modelled
// studs along +Y): a hidden template per scene, whose geometry every wall shares.
const brickTemplates = new WeakMap<Scene, Mesh>();
function brickTemplate(scene: Scene): Mesh {
  let template = brickTemplates.get(scene);
  if (template) return template;
  const positions = Float32Array.from(BRICK_POSITIONS);
  const low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity];
  for (let index = 0; index < positions.length; index++) {
    low[index % 3] = Math.min(low[index % 3], positions[index]);
    high[index % 3] = Math.max(high[index % 3], positions[index]);
  }
  for (let index = 0; index < positions.length; index += 3) {
    positions[index] = (positions[index] - (low[0] + high[0]) / 2) / (high[0] - low[0]);
    positions[index + 1] = (positions[index + 1] - low[1]) / (high[1] - low[1]);
    positions[index + 2] = (positions[index + 2] - (low[2] + high[2]) / 2) / (high[2] - low[2]);
  }
  template = meshFromArrays('brick-template', scene, { positions, indices: BRICK_INDICES });
  template.material = litMaterial(scene, 'brick', {});
  template.setEnabled(false);
  brickTemplates.set(scene, template);
  return template;
}

// Integer columns fill the chosen length; half bricks stagger alternate rows.
export function brickLayout(length: number): BrickPlacement[] {
  const span = wallLength(length);
  const bricks: BrickPlacement[] = [];
  for (let row = 0; row < WALL_ROWS; row++) {
    for (let x = 0, brickIndex = 0; x < span - 1e-9; brickIndex++) {
      const width = Math.min(BRICK_PITCH, span - x);
      bricks.push({
        x: x + width / 2 - length / 2 + row * HALF_BRICK,
        y: row * BRICK_ROW,
        width: width - 0.0002,
        color: (brickIndex + row * 2) % 4,
      });
      x += width;
    }
  }
  return bricks;
}
const PALETTE = ['#cc4938', '#e5b63e', '#417dab', '#609254'].map(linearColor);

/** A wall run of bricks between its two ends: one mesh, a thin instance per brick. */
export function createBrickWall(
  scene: Scene,
  structure: Pick<WallStructure, 'a' | 'b' | 'hp'>,
): Mesh {
  const length = Math.hypot(structure.b[0] - structure.a[0], structure.b[1] - structure.a[1]);
  const bricks = brickLayout(length);
  const mesh = instancedCopy(brickTemplate(scene), 'brick-wall');
  const matrices = new Float32Array(bricks.length * 16),
    colors = new Float32Array(bricks.length * 4);
  const matrix = new Matrix(),
    scaling = new Vector3(),
    position = new Vector3();
  bricks.forEach((brick, brickIndex) => {
    Matrix.ComposeToRef(
      scaling.set(brick.width, BRICK_HEIGHT, BRICK_DEPTH),
      Quaternion.Identity(),
      position.set(brick.x, brick.y, 0),
      matrix,
    );
    matrix.copyToArray(matrices, brickIndex * 16);
    const color = PALETTE[brick.color];
    colors.set([color.r, color.g, color.b, 1], brickIndex * 4);
  });
  mesh.thinInstanceSetBuffer('matrix', matrices, 16);
  mesh.thinInstanceSetBuffer('color', colors, 4);
  mesh.thinInstanceRefreshBoundingInfo();
  mesh.position.set(
    (structure.a[0] + structure.b[0]) / 2,
    0,
    (structure.a[1] + structure.b[1]) / 2,
  );
  mesh.rotation.y = -Math.atan2(structure.b[1] - structure.a[1], structure.b[0] - structure.a[0]);
  mesh.setEnabled(structure.hp > 0);
  return mesh;
}
