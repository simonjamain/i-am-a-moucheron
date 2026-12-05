// Coloured shapes for the scenes that build their models from boxes, cylinders and spheres,
// with one shared material per colour; and a text sprite.
import type * as THREE from 'three/webgpu';
import type { Three } from '../../common/types.ts';

/** A colour accepted by `MeshStandardMaterial({ color })`. */
type Color = THREE.ColorRepresentation;
export type Primitives = ReturnType<typeof createPrimitives>;

/** Shapes added to `scene` unless given another parent. */
export function createPrimitives(THREE: Three, scene: THREE.Object3D) {
  const materials = new Map<Color, THREE.MeshStandardMaterial>();
  function materialOf(color: Color): THREE.MeshStandardMaterial {
    if (!materials.has(color))
      materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.75 }));
    return materials.get(color)!;
  }
  function box(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    color: Color,
    parent: THREE.Object3D = scene,
  ) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), materialOf(color));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function cylinder(
    x: number,
    y: number,
    z: number,
    topRadius: number,
    bottomRadius: number,
    height: number,
    color: Color,
    parent: THREE.Object3D = scene,
  ) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(topRadius, bottomRadius, height, 28),
      materialOf(color),
    );
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function ball(
    x: number,
    y: number,
    z: number,
    radius: number,
    color: Color,
    parent: THREE.Object3D = scene,
  ) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 8), materialOf(color));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function textLabel(text: string, color = '#d5ef73', scale = 12): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 128;
    const context = canvas.getContext('2d')!;
    context.font = 'bold 70px sans-serif';
    context.textAlign = 'center';
    context.fillStyle = color;
    context.fillText(text, 512, 90);
    const texture = new THREE.CanvasTexture(canvas);
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }),
    );
    sprite.scale.set(scale, scale / 8, 1);
    return sprite;
  }
  /** A box with a material of its own (recoloured alone), without shadows; parent first. */
  function boxWithOwnMaterial(
    parent: THREE.Object3D,
    width: number,
    height: number,
    depth: number,
    color: Color,
    x = 0,
    y = 0,
    z = 0,
  ) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, depth),
      new THREE.MeshStandardMaterial({ color, roughness: 0.8 }),
    );
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  return { material: materialOf, box, cylinder, ball, textLabel, boxWithOwnMaterial };
}
