import { BRICK_PITCH, HALF_BRICK, WALL_ROWS, wallLength } from '../barricade.rules.ts';
export { BRICK_PITCH } from '../barricade.rules.ts';
import { BRICK_POSITIONS, BRICK_INDICES, BRICK_SOURCE } from './barricade.data.ts';
import type { WallStructure } from '../barricade.rules.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../../common/types.ts';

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

// Normalize one brick to a unit box resting on y = 0, studs up.
// Built once per Three build and shared by every wall: it is never disposed (`userData.shared`).
const brickCache = new WeakMap<object, THREE.BufferGeometry>();
export function brickGeometry(THREE: Three): THREE.BufferGeometry {
  let cached = brickCache.get(THREE);
  if (!cached) brickCache.set(THREE, (cached = buildBrickGeometry(THREE)));
  return cached;
}

function buildBrickGeometry(THREE: Three): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(BRICK_POSITIONS, 3));
  geometry.setIndex(BRICK_INDICES);
  if (BRICK_SOURCE?.up !== 'y') geometry.rotateX(-Math.PI / 2);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  geometry.translate(-center.x, -box.min.y, -center.z);
  geometry.scale(1 / size.x, 1 / size.y, 1 / size.z);
  geometry.computeVertexNormals();
  geometry.userData.shared = true;
  return geometry;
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
const brickMaterials = new WeakMap<object, THREE.MeshLambertMaterial>();
function brickMaterial(THREE: Three): THREE.MeshLambertMaterial {
  let materials = brickMaterials.get(THREE);
  if (!materials) {
    materials = new THREE.MeshLambertMaterial();
    materials.userData.sharedMaterial = true;
    brickMaterials.set(THREE, materials);
  }
  return materials;
}

export function createBrickWall(
  THREE: Three,
  structure: Pick<WallStructure, 'a' | 'b' | 'hp'>,
): THREE.InstancedMesh {
  const length = Math.hypot(structure.b[0] - structure.a[0], structure.b[1] - structure.a[1]);
  const bricks = brickLayout(length);
  const mesh = new THREE.InstancedMesh(brickGeometry(THREE), brickMaterial(THREE), bricks.length);
  const transform = new THREE.Object3D();
  const palette = ['#cc4938', '#e5b63e', '#417dab', '#609254'];
  bricks.forEach((brick, brickIndex) => {
    transform.position.set(brick.x, brick.y, 0);
    transform.scale.set(brick.width, BRICK_HEIGHT, BRICK_DEPTH);
    transform.updateMatrix();
    mesh.setMatrixAt(brickIndex, transform.matrix);
    mesh.setColorAt(brickIndex, new THREE.Color(palette[brick.color]));
  });
  mesh.position.set(
    (structure.a[0] + structure.b[0]) / 2,
    0,
    (structure.a[1] + structure.b[1]) / 2,
  );
  mesh.rotation.y = -Math.atan2(structure.b[1] - structure.a[1], structure.b[0] - structure.a[0]);
  mesh.visible = structure.hp > 0;
  mesh.computeBoundingSphere();
  return mesh;
}
