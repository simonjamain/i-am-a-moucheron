// Hover outline of an aimable post (docs/ui-guidelines.md, « Monter dans un engin »), drawn
// in screen space by Babylon's selection outline layer: the post's parts are drawn alone into a
// mask, and a line goes around the mask's silhouette over the frame. The whole part stands out
// from its vehicle, even across the vehicle's own surfaces. A shared hull (cockpit, turret
// glazing) is cut to the triangles within a sphere around the post. An installation (fixed
// defence, bed) is outlined whole. Signal blue marks a free post. A skinned model (the
// purgatory's guard) is outlined as it is animated.
import { SelectionOutlineLayer } from '@babylonjs/core/Layers/selectionOutlineLayer.js';
import '@babylonjs/core/Layers/effectLayerSceneComponent.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { meshFromArrays } from '../../engine/render/geometry.ts';
import { unlitMaterial } from '../../engine/render/materials.ts';
import { untonedColor } from '../../engine/render/renderer.ts';
import { forEachNode, nodeData, toLocal, toWorld } from '../../engine/render/scene-nodes.ts';
import type { SeatPost } from './seat-posts.rules.ts';

/** Interaction signal, shared with the CSS token --signal (docs/art-direction.md). */
export const SIGNAL_COLOR = '#2ec4d6';
/** Outline of a post already taken. */
export const TAKEN_COLOR = '#ece8dc';
/** Line width in pixels at 900 px of screen height. */
export const SELECTION_WIDTH = 3;

/** Meshes currently outlined, whatever their post. */
const shown = new Set<AbstractMesh>();

/**
 * The triangles of `source` within `radius` (model units of `model`) of the post at `local`:
 * a mesh of its own under `source`, drawn only into the outline's mask.
 */
function clippedPart(
  source: Mesh,
  model: TransformNode,
  local: readonly number[],
  radius: number,
): Mesh | null {
  const positions = source.getVerticesData(VertexBuffer.PositionKind),
    indices = source.getIndices();
  if (!positions || !indices) return null;
  const centre = toLocal(source, toWorld(model, { x: local[0], y: local[1], z: local[2] }));
  // The radius is in model units; the mesh's own scale may differ.
  model.computeWorldMatrix(true);
  const scale = model.absoluteScaling.x / source.absoluteScaling.x,
    limit = (radius * scale) ** 2;
  const inside = (vertex: number) =>
    Vector3.DistanceSquared(Vector3.FromArray(positions, vertex * 3), centre) <= limit;
  const kept: number[] = [];
  for (let corner = 0; corner < indices.length; corner += 3)
    if (inside(indices[corner]) || inside(indices[corner + 1]) || inside(indices[corner + 2]))
      kept.push(indices[corner], indices[corner + 1], indices[corner + 2]);
  if (!kept.length) return null;
  const mask = meshFromArrays('post-outline', source.getScene(), {
    positions,
    indices: kept,
  });
  // Drawn into the outline's mask only: nothing reaches the frame.
  const material = unlitMaterial(source.getScene(), 'post-outline', { doubleSided: true });
  material.disableColorWrite = true;
  material.disableDepthWrite = true;
  mask.material = material;
  mask.parent = source;
  mask.setEnabled(false);
  mask.isPickable = false;
  nodeData(mask).projectileSolid = false;
  nodeData(mask).postOutline = true;
  return mask;
}

/** The meshes that outline one post of one vehicle model (or installation). */
export class PostHighlight {
  readonly post: SeatPost;
  /** Meshes outlined; the cut hulls are this highlight's own. */
  private readonly parts: AbstractMesh[] = [];
  private readonly masks: Mesh[] = [];

  constructor(model: TransformNode, post: SeatPost) {
    this.post = post;
    // No mesh names: every visible part of the model (an installation), except the
    // crew figure it may carry.
    const person = nodeData(model).person as TransformNode | undefined;
    const sources: AbstractMesh[] = [];
    if (post.outline.meshes.length)
      for (const name of post.outline.meshes) {
        const source = model.getChildMeshes(false, (node) => node.name === name)[0];
        if (source) sources.push(source);
      }
    else
      forEachNode(model, (node) => {
        if (!(node instanceof AbstractMesh) || !node.isEnabled() || nodeData(node).postOutline)
          return;
        if (person && (node === person || node.isDescendantOf(person))) return;
        sources.push(node);
      });
    const clipRadius = post.outline.clipRadius || 0;
    for (const source of sources) {
      const mask =
        clipRadius > 0 && source instanceof Mesh && !source.skeleton
          ? clippedPart(source, model, post.local, clipRadius)
          : null;
      if (mask) this.masks.push(mask);
      this.parts.push(mask ?? source);
    }
  }

  /** Puts the post in the outline. */
  show(): void {
    for (const mask of this.masks) mask.setEnabled(true);
    for (const part of this.parts) shown.add(part);
  }

  hide(): void {
    for (const mask of this.masks) mask.setEnabled(false);
    for (const part of this.parts) shown.delete(part);
  }

  dispose(): void {
    this.hide();
    for (const mask of this.masks) mask.dispose(false, true);
    this.masks.length = 0;
    this.parts.length = 0;
  }
}

/** The outline of the shown posts' meshes in one scene. */
export class SelectionOutline {
  /** Line colour, or null when nothing is selected. */
  color: string | null = null;
  private readonly layer: SelectionOutlineLayer;
  private outlined = '';

  constructor(scene: Scene) {
    this.layer = new SelectionOutlineLayer('post-outline', scene, { mainTextureRatio: 1 });
    // The line goes around the whole part, across the surfaces in front of it.
    this.layer.useDepthOcclusion = false;
    this.layer.isEnabled = false;
  }

  /** Brings the outline up to date before the scene is drawn into a frame `height` px tall. */
  update(height: number): void {
    const meshes = this.color ? [...shown].filter((mesh) => !mesh.isDisposed()) : [];
    this.layer.isEnabled = meshes.length > 0;
    if (!meshes.length) return;
    // Display colours: the line is drawn before the tone mapping.
    this.layer.outlineColor = untonedColor(this.color!);
    this.layer.outlineThickness = SELECTION_WIDTH * (height / 900);
    const key = meshes.map((mesh) => mesh.uniqueId).join(',');
    if (key === this.outlined) return;
    this.outlined = key;
    this.layer.clearSelection();
    this.layer.addSelection(meshes);
  }

  dispose(): void {
    this.layer.dispose();
  }
}
