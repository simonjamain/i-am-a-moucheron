// What the game asks of Babylon's scene graph beyond its own methods: a node's data, its world
// pose, a walk over a model, turning a node or camera towards a point, and the screen.
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Ray } from '@babylonjs/core/Culling/ray.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Node } from '@babylonjs/core/node.js';
import type { Camera } from '@babylonjs/core/Cameras/camera.js';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { XYZ } from '../../common/types.ts';
import type { Bounds } from '../physics/oriented-collider.ts';

/** What the game keeps on a node (its parts, its state): Babylon's `metadata`, created on first use. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const nodeData = (node: Node): Record<string, any> => (node.metadata ??= {});

/** `root` and every node under it, depth first. */
export function forEachNode(root: Node, visit: (node: Node) => void): void {
  visit(root);
  for (const child of root.getChildren()) forEachNode(child, visit);
}

/** A node's rotation as a quaternion (Babylon keeps either an Euler rotation or this). */
export function orientationOf(node: TransformNode): Quaternion {
  if (!node.rotationQuaternion) {
    node.rotationQuaternion = Quaternion.FromEulerVector(node.rotation);
    node.rotation.setAll(0);
  }
  return node.rotationQuaternion;
}

/** World position of `node` (its world matrix brought up to date). */
export function worldPosition(node: TransformNode, target = new Vector3()): Vector3 {
  return target.copyFrom(node.computeWorldMatrix(true).getTranslation());
}
/** World rotation of `node` (its world matrix brought up to date). */
export function worldOrientation(node: TransformNode, target = new Quaternion()): Quaternion {
  node.computeWorldMatrix(true).decompose(undefined, target);
  return target;
}
/** `local` (in `node`'s frame) in world coordinates. */
export function toWorld(node: TransformNode, local: XYZ, target = new Vector3()): Vector3 {
  return Vector3.TransformCoordinatesFromFloatsToRef(
    local.x,
    local.y,
    local.z,
    node.computeWorldMatrix(true),
    target,
  );
}
/** `world` in `node`'s frame. */
export function toLocal(node: TransformNode, world: XYZ, target = new Vector3()): Vector3 {
  const inverse = node.computeWorldMatrix(true).clone().invert();
  return Vector3.TransformCoordinatesFromFloatsToRef(world.x, world.y, world.z, inverse, target);
}

/** World bounds of every mesh under `root` (none: an empty box at its position). */
export function worldBounds(root: TransformNode): Bounds {
  root.computeWorldMatrix(true);
  for (const mesh of root.getChildMeshes(false)) mesh.computeWorldMatrix(true);
  const { min, max } = root.getHierarchyBoundingVectors(true);
  if (!Number.isFinite(min.x)) {
    const at = worldPosition(root);
    return { min: at.clone(), max: at.clone() };
  }
  return { min, max };
}

const lookMatrix = new Matrix();
/**
 * Rotation that turns -Z towards `direction` with +Y as close to `up` as it can (a camera's
 * view; a model whose front is -Z).
 */
export function lookRotation(
  direction: XYZ,
  up: XYZ = Vector3.UpReadOnly,
  target = new Quaternion(),
): Quaternion {
  const back = new Vector3(-direction.x, -direction.y, -direction.z).normalize();
  const side = Vector3.Cross(new Vector3(up.x, up.y, up.z), back);
  if (side.lengthSquared() < 1e-12) side.set(1, 0, 0);
  side.normalize();
  const above = Vector3.Cross(back, side);
  Matrix.FromValuesToRef(
    side.x,
    side.y,
    side.z,
    0,
    above.x,
    above.y,
    above.z,
    0,
    back.x,
    back.y,
    back.z,
    0,
    0,
    0,
    0,
    1,
    lookMatrix,
  );
  return Quaternion.FromRotationMatrixToRef(lookMatrix, target);
}
/** Turns a camera (or any node whose front is -Z) towards a world point. */
export function lookAt(
  node: TransformNode | TargetCamera,
  point: XYZ,
  up: XYZ = Vector3.UpReadOnly,
): void {
  const position = node.position;
  const rotation = (node.rotationQuaternion ??= new Quaternion());
  lookRotation(
    { x: point.x - position.x, y: point.y - position.y, z: point.z - position.z },
    up,
    rotation,
  );
}

const FORWARD = new Vector3(0, 0, -1);
/** Direction `node` or camera faces (-Z), in world coordinates. */
export function forwardOf(node: TransformNode | Camera, target = new Vector3()): Vector3 {
  node.getDirectionToRef(FORWARD, target);
  return target;
}

/** Normalised device coordinates of a world point (x right and y up, -1 to 1; z: depth). */
export function projectToScreen(point: XYZ, camera: Camera, target = new Vector3()): Vector3 {
  const transform = camera.getViewMatrix().multiply(camera.getProjectionMatrix());
  return Vector3.TransformCoordinatesFromFloatsToRef(point.x, point.y, point.z, transform, target);
}

/** The ray from `camera` through normalised device coordinates (x right and y up, -1 to 1). */
export function rayFromCamera(
  x: number,
  y: number,
  camera: Camera,
  target = new Ray(Vector3.Zero(), Vector3.Forward()),
): Ray {
  const inverse = camera.getViewMatrix().multiply(camera.getProjectionMatrix()).invert();
  const near = Vector3.TransformCoordinatesFromFloatsToRef(x, y, -1, inverse, new Vector3()),
    far = Vector3.TransformCoordinatesFromFloatsToRef(x, y, 1, inverse, new Vector3());
  target.origin.copyFrom(camera.globalPosition);
  far.subtractToRef(near, target.direction);
  target.direction.normalize();
  target.length = Infinity;
  return target;
}

/** A group: a node that only holds and places others. */
export const group = (
  name: string,
  scene: Scene,
  parent: TransformNode | null = null,
): TransformNode => {
  const node = new TransformNode(name, scene);
  node.parent = parent;
  return node;
};
