// Which meshes cast shadows, and the shadow maps of the lights that throw them. A mesh casts once
// marked (`castShadow`); every shadow map draws the marked meshes that are shown.
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import type { IShadowLight } from '@babylonjs/core/Lights/shadowLight.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture.js';
import type { Scene } from '@babylonjs/core/scene.js';

const casters = new WeakSet<AbstractMesh>();

/** Marks `mesh` (and, with `receive`, makes it show the shadows it is under). */
export function castShadow(mesh: AbstractMesh, cast = true, receive = cast): void {
  if (cast) casters.add(mesh);
  else casters.delete(mesh);
  mesh.receiveShadows = receive;
}
export const castsShadow = (mesh: AbstractMesh): boolean => casters.has(mesh);

/** A copy of `source` made by `clone`, casting and receiving as the source does. */
export function cloneWithShadows<Node extends TransformNode>(
  source: Node,
  clone: (source: Node) => Node,
): Node {
  const copy = clone(source);
  const sources = [source, ...source.getChildMeshes(false)],
    copies = [copy, ...copy.getChildMeshes(false)];
  sources.forEach((original, index) => {
    const mesh = copies[index] as AbstractMesh | undefined;
    if (mesh && 'receiveShadows' in original && 'receiveShadows' in mesh)
      castShadow(
        mesh,
        castsShadow(original as AbstractMesh),
        (original as AbstractMesh).receiveShadows,
      );
  });
  return copy;
}

/** Stops every mesh under `root` (and itself) from casting. */
export function stopCasting(root: TransformNode): void {
  for (const mesh of root.getChildMeshes(false)) casters.delete(mesh);
  casters.delete(root as AbstractMesh);
}

export interface ShadowMapOptions {
  size: number;
  /** Depth offset against self-shadowing (light depth units). */
  bias?: number;
  /** Offset along the surface's normal against self-shadowing. */
  normalBias?: number;
  /** Softened edges: 'pcf' blurs over a few texels, 'hard' keeps one texel. */
  filter?: 'pcf' | 'hard';
  /** A picture drawn once, of these meshes only (else the marked meshes, at every frame). */
  drawnOnce?: ReadonlySet<AbstractMesh>;
}

/**
 * Keeps `picture`'s list of meshes equal to the scene's marked meshes, and touches it only when
 * they change. Babylon's own `renderListPredicate` empties and refills the list at every frame,
 * and a list that grows from empty marks every material of the scene as changed: each of them
 * then worked out its shader's variant again, at every frame.
 */
function followCasters(scene: Scene, picture: RenderTargetTexture): void {
  const drawn: AbstractMesh[] = [];
  picture.renderList = drawn;
  const follow = scene.onBeforeRenderObservable.add(() => {
    const meshes = scene.meshes;
    let count = 0,
      same = true;
    for (let meshIndex = 0; meshIndex < meshes.length && same; meshIndex++)
      if (casters.has(meshes[meshIndex])) same = drawn[count++] === meshes[meshIndex];
    if (same && count === drawn.length) return;
    // Emptied without a call Babylon watches; the first `push` tells it the list changed.
    drawn.length = 0;
    for (let meshIndex = 0; meshIndex < meshes.length; meshIndex++)
      if (casters.has(meshes[meshIndex])) drawn.push(meshes[meshIndex]);
  });
  picture.onDisposeObservable.add(() => scene.onBeforeRenderObservable.remove(follow));
}

/** The shadow map of `light`, drawing the marked meshes. */
export function shadowMap(light: IShadowLight, options: ShadowMapOptions): ShadowGenerator {
  const generator = new ShadowGenerator(options.size, light);
  const picture = generator.getShadowMap()!;
  const drawnOnce = options.drawnOnce;
  if (drawnOnce) {
    picture.renderListPredicate = (mesh) => drawnOnce.has(mesh);
    picture.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  } else followCasters(light.getScene(), picture);
  generator.bias = options.bias ?? 0.00005;
  generator.normalBias = options.normalBias ?? 0;
  if (options.filter !== 'hard') {
    generator.usePercentageCloserFiltering = true;
    generator.filteringQuality = ShadowGenerator.QUALITY_LOW;
  }
  return generator;
}
