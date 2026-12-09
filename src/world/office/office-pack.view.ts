// Renderer of the office pack props (models placed by a layout): one instanced
// mesh per model, all sharing the pack's single atlas material. Geometry comes
// from the embedded module (scripts/import-office-pack.py); licence of the models:
// src/world/office/client/office-pack-LICENSE.md.
import { MultiMaterial } from '@babylonjs/core/Materials/multiMaterial.js';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { SubMesh } from '@babylonjs/core/Meshes/subMesh.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { Prop, OfficeModel } from './office-props.rules.ts';
import { LAMP_LOOK } from './office-lights.view.ts';
import {
  texturedMeshyParts,
  type MeshyPartResource,
  type MeshyTexturedData,
} from '../../engine/render/meshy-texture.ts';
import { instancedCopy, meshFromArrays } from '../../engine/render/geometry.ts';
import { linearColor } from '../../engine/render/materials.ts';
import { castShadow } from '../../engine/render/shadows.ts';
import { MODEL_DATA } from './office-pack.data.ts';

const DATA = MODEL_DATA as unknown as MeshyTexturedData;

/**
 * Lit parts of a model: triangles whose atlas UVs fall in the rectangle
 * [u0, v0, u1, v1] glow in `color` (the globe of the ceiling fan, its lamp).
 */
export const GLOWING: Partial<Record<OfficeModel, { uv: readonly number[]; color: string }>> = {
  Ceiling_Fan: { uv: [0.6, 0.87, 0.77, 1], color: LAMP_LOOK.fan.color },
};
/** Emissive strength of lit parts, over their atlas colour. */
export const GLOW_INTENSITY = 1.6;
const glowing = new WeakMap<Mesh, Mesh>();
/**
 * The part's template, or for a glowing model a hidden copy with its lit triangles last, drawn
 * with a second, glowing material.
 */
function glowTemplate(model: OfficeModel, resource: MeshyPartResource): Mesh {
  const spec = GLOWING[model];
  const { template, material } = resource;
  if (!spec) return template;
  const cached = glowing.get(template);
  if (cached) return cached;
  const scene = template.getScene();
  const positions = template.getVerticesData(VertexBuffer.PositionKind)!,
    uvs = template.getVerticesData(VertexBuffer.UVKind)!,
    normals = template.getVerticesData(VertexBuffer.NormalKind)!,
    indices = template.getIndices()!;
  const [u0, v0, u1, v1] = spec.uv;
  const plain: number[] = [],
    lit: number[] = [];
  for (let triangleStart = 0; triangleStart < indices.length; triangleStart += 3) {
    let averageU = 0,
      averageV = 0;
    for (let corner = 0; corner < 3; corner++) {
      averageU += uvs[indices[triangleStart + corner] * 2] / 3;
      averageV += uvs[indices[triangleStart + corner] * 2 + 1] / 3;
    }
    (averageU >= u0 && averageU <= u1 && averageV >= v0 && averageV <= v1 ? lit : plain).push(
      indices[triangleStart],
      indices[triangleStart + 1],
      indices[triangleStart + 2],
    );
  }
  const split = meshFromArrays('office-glow-template-' + model, scene, {
    positions,
    uvs,
    normals,
    indices: [...plain, ...lit],
  });
  const glow = material.clone('office-glow-' + model) as PBRMaterial;
  glow.emissiveColor = linearColor(spec.color).scale(GLOW_INTENSITY);
  glow.emissiveTexture = material.albedoTexture;
  const materials = new MultiMaterial('office-' + model, scene);
  materials.subMaterials.push(material, glow);
  split.material = materials;
  split.subMeshes = [];
  const vertexCount = positions.length / 3;
  new SubMesh(0, 0, vertexCount, 0, plain.length, split);
  new SubMesh(1, 0, vertexCount, plain.length, lit.length, split);
  split.setEnabled(false);
  glowing.set(template, split);
  return split;
}

/** Adds the props under `parent` (one mesh per model, a thin instance per prop); returns the meshes. */
export function addOfficeProps(
  scene: Scene,
  props: readonly Prop[],
  parent: TransformNode,
): Mesh[] {
  const parts = new Map(
    texturedMeshyParts(scene, DATA).map((resolved) => [resolved.part.part as string, resolved]),
  );
  const byModel = new Map<string, Prop[]>();
  for (const prop of props) {
    let list = byModel.get(prop.model);
    if (!list) byModel.set(prop.model, (list = []));
    list.push(prop);
  }
  const meshes: Mesh[] = [];
  const matrix = new Matrix(),
    rotation = new Quaternion(),
    up = new Vector3(0, 1, 0),
    one = new Vector3(1, 1, 1),
    position = new Vector3();
  for (const [model, list] of byModel) {
    const part = parts.get(model);
    if (!part) throw new Error('office pack model missing: ' + model);
    const mesh = instancedCopy(
      glowTemplate(model as OfficeModel, part),
      'office-prop-' + model,
      parent,
    );
    const matrices = new Float32Array(list.length * 16);
    list.forEach((prop, propIndex) => {
      Quaternion.RotationAxisToRef(up, prop.yaw, rotation);
      Matrix.ComposeToRef(one, rotation, position.set(prop.x, prop.y, prop.z), matrix);
      matrix.copyToArray(matrices, propIndex * 16);
    });
    mesh.thinInstanceSetBuffer('matrix', matrices, 16);
    mesh.thinInstanceRefreshBoundingInfo();
    castShadow(mesh);
    meshes.push(mesh);
  }
  return meshes;
}
