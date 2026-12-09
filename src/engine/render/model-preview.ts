// Own only the preview's materials. Geometry is shared and counted by Babylon: disposing a
// model releases only the buffers no other mesh uses, so cached Meshy parts stay alive.
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Material } from '@babylonjs/core/Materials/material.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import type { Color3 } from '@babylonjs/core/Maths/math.color.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { setColor } from './materials.ts';
import { forEachNode, nodeData } from './scene-nodes.ts';
import { stopCasting } from './shadows.ts';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';

export interface PreviewPose {
  x: number;
  y: number;
  z: number;
  angle?: number;
}

const INVALID = '#ed665b';

export class ModelPreview {
  root: TransformNode;
  /** Each preview material with the colour it had before the preview tinted it. */
  materials: { material: Material; color: Color3 | null }[];
  key?: string | null;
  constructor(scene: Scene) {
    this.root = new TransformNode('preview', scene);
    this.root.setEnabled(false);
    this.materials = [];
  }
  clear(): void {
    for (const child of this.root.getChildren()) child.dispose(false, false);
    for (const { material } of this.materials) material.dispose(false, false);
    this.materials = [];
    this.key = null;
  }
  show(
    key: string,
    factory: () => TransformNode | null | undefined,
    pose: PreviewPose,
    valid: boolean,
  ): void {
    if (key !== this.key) {
      this.clear();
      const model = factory();
      if (!model) {
        this.root.setEnabled(false);
        return;
      }
      const copies = new Map<Material, Material>();
      const originals = new Set<Material>();
      forEachNode(model, (node) => {
        if (!(node instanceof AbstractMesh) || !node.material) return;
        const original = node.material;
        let copy = copies.get(original);
        if (!copy) {
          copy = original.clone(`${original.name}-preview`)!;
          copy.alpha = 0.45;
          copy.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
          copy.disableDepthWrite = true;
          const color = copy instanceof PBRMaterial ? copy.albedoColor.clone() : null;
          this.materials.push({ material: copy, color });
          copies.set(original, copy);
          originals.add(original);
        }
        node.material = copy;
        nodeData(node).projectileSolid = false;
      });
      // A material the model made for itself is no longer used by any mesh.
      for (const original of originals)
        if (original.getBindedMeshes().length === 0) original.dispose(false, false);
      stopCasting(model);
      model.parent = this.root;
      this.key = key;
    }
    this.root.position.set(pose.x, pose.y, pose.z);
    this.root.rotation.y = pose.angle || 0;
    for (const { material, color } of this.materials) {
      if (!(material instanceof PBRMaterial) || !color) continue;
      if (valid) material.albedoColor.copyFrom(color);
      else setColor(material, INVALID);
    }
    this.root.setEnabled(true);
  }
}
