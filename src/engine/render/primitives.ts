// Coloured shapes for the scenes that build their models from boxes, cylinders and spheres,
// with one shared material per colour; and a text label that faces the camera.
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { litMaterial, unlitMaterial, type ColorValue } from './materials.ts';
import { castShadow } from './shadows.ts';
import { facingPlane } from './geometry.ts';

export type Primitives = ReturnType<typeof createPrimitives>;

/** Shapes of `scene`, at its root unless given a parent. */
export function createPrimitives(scene: Scene) {
  const materials = new Map<ColorValue, PBRMaterial>();
  function materialOf(color: ColorValue): PBRMaterial {
    if (!materials.has(color))
      materials.set(color, litMaterial(scene, 'shape-' + color, { color, roughness: 0.75 }));
    return materials.get(color)!;
  }
  function place(
    mesh: Mesh,
    x: number,
    y: number,
    z: number,
    parent: TransformNode | null,
    shadows: 'cast' | 'cast-receive' | 'none',
  ): Mesh {
    mesh.position.set(x, y, z);
    mesh.parent = parent;
    if (shadows !== 'none') castShadow(mesh, true, shadows === 'cast-receive');
    return mesh;
  }
  function box(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    color: ColorValue,
    parent: TransformNode | null = null,
  ): Mesh {
    const mesh = CreateBox('box', { width, height, depth }, scene);
    mesh.material = materialOf(color);
    return place(mesh, x, y, z, parent, 'cast-receive');
  }
  function cylinder(
    x: number,
    y: number,
    z: number,
    topRadius: number,
    bottomRadius: number,
    height: number,
    color: ColorValue,
    parent: TransformNode | null = null,
  ): Mesh {
    const mesh = CreateCylinder(
      'cylinder',
      { diameterTop: topRadius * 2, diameterBottom: bottomRadius * 2, height, tessellation: 28 },
      scene,
    );
    mesh.material = materialOf(color);
    return place(mesh, x, y, z, parent, 'cast-receive');
  }
  function ball(
    x: number,
    y: number,
    z: number,
    radius: number,
    color: ColorValue,
    parent: TransformNode | null = null,
  ): Mesh {
    const mesh = CreateSphere('ball', { diameter: radius * 2, segments: 6 }, scene);
    mesh.material = materialOf(color);
    return place(mesh, x, y, z, parent, 'cast');
  }
  /** A line of text that always faces the camera, `scale` wide and an eighth of that high. */
  function textLabel(text: string, color = '#d5ef73', scale = 12): Mesh {
    const texture = new DynamicTexture('label', { width: 1024, height: 128 }, scene, true);
    const context = texture.getContext() as CanvasRenderingContext2D;
    context.clearRect(0, 0, 1024, 128);
    context.font = 'bold 70px sans-serif';
    context.textAlign = 'center';
    context.fillStyle = color;
    context.fillText(text, 512, 90);
    texture.hasAlpha = true;
    texture.update();
    const label = facingPlane('label', scene, 1, 1);
    label.material = unlitMaterial(scene, 'label', {
      map: texture,
      transparent: true,
      depthWrite: false,
    });
    label.billboardMode = Mesh.BILLBOARDMODE_ALL;
    label.scaling.set(scale, scale / 8, 1);
    return label;
  }
  /** A box with a material of its own (recoloured alone), without shadows; parent first. */
  function boxWithOwnMaterial(
    parent: TransformNode | null,
    width: number,
    height: number,
    depth: number,
    color: ColorValue,
    x = 0,
    y = 0,
    z = 0,
  ): Mesh {
    const mesh = CreateBox('box', { width, height, depth }, scene);
    mesh.material = litMaterial(scene, 'box', { color, roughness: 0.8 });
    return place(mesh, x, y, z, parent, 'none');
  }
  return { material: materialOf, box, cylinder, ball, textLabel, boxWithOwnMaterial };
}
