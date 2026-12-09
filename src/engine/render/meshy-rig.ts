import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Quaternion } from '@babylonjs/core/Maths/math.vector.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { meshyMesh, texturedMeshyParts } from './meshy-texture.ts';
import type { MeshyPartData, MeshyTexturedData } from './meshy-texture.ts';

/** A pivot of `data.rig`, placed in its parent's frame ('body' is the root). */
export interface MeshyRigNode {
  name: string;
  parent: string;
  position: readonly number[];
  quaternion: readonly number[];
}
export interface MeshyRigAnchor {
  name: string;
  node: string;
  at: readonly number[];
}
export interface MeshyRigData extends MeshyTexturedData {
  rig: readonly MeshyRigNode[];
  anchors: readonly MeshyRigAnchor[];
  parts: readonly (MeshyPartData & { part: string })[];
}
export interface MeshyRig {
  root: TransformNode;
  nodes: Record<string, TransformNode>;
  anchors: Record<string, TransformNode[]>;
}

// Articulated Meshy vehicles (scripts/import-meshy-vehicle.py): every node of
// `data.rig` is a pivot node placed in its parent's frame, with its rest
// rotation (guns are stored aligned on -Z, as aimGun expects). Geometry,
// material and atlas are shared by all instances; pivots belong to each one.
export function buildMeshyRig(scene: Scene, data: MeshyRigData, prefix: string): MeshyRig {
  const root = new TransformNode(prefix, scene);
  const nodes: Record<string, TransformNode> = { body: root };
  for (const node of data.rig) {
    const pivot = new TransformNode(`${prefix}-${node.name}-pivot`, scene);
    pivot.position.fromArray(node.position as number[]);
    pivot.rotationQuaternion = Quaternion.FromArray(node.quaternion as number[]);
    nodes[node.name] = pivot;
  }
  for (const node of data.rig) nodes[node.name].parent = nodes[node.parent];
  for (const resource of texturedMeshyParts(scene, data))
    meshyMesh(resource, `meshy-${prefix}-${resource.part.part}`, nodes[resource.part.part]);
  const anchors: Record<string, TransformNode[]> = {};
  for (const anchor of data.anchors) {
    const point = new TransformNode(`${prefix}-${anchor.name}`, scene);
    point.position.fromArray(anchor.at as number[]);
    point.parent = nodes[anchor.node];
    (anchors[anchor.name] ??= []).push(point);
  }
  return { root, nodes, anchors };
}

/** What aimGun turns on a gunner's mount: its elevation node and muzzles. */
export interface GunMountParts {
  pitch: TransformNode;
  muzzle: TransformNode;
  coaxMuzzle: TransformNode;
}

// Gunner mount for aimGun: yaw node with its elevation node and muzzle.
export function gunMount<M extends TransformNode>(
  mount: M,
  pitch: TransformNode,
  muzzle: TransformNode,
  coaxMuzzle: TransformNode = muzzle,
): M {
  mount.metadata = { ...mount.metadata, pitch, muzzle, coaxMuzzle } satisfies GunMountParts;
  return mount;
}
