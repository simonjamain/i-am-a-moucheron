import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import {
  boundsOf,
  orientedCollider,
  type Collider,
} from '../../engine/physics/oriented-collider.ts';
import { MODEL_DATA as REFUEL } from '../../elements/equipment/refuel/client/refuel.data.ts';
import { MODEL_DATA as RADAR } from '../../elements/equipment/radar/client/radar.data.ts';
import { meshyMesh, texturedMeshyParts } from '../../engine/render/meshy-texture.ts';
import {
  eulerRotation,
  group,
  localBounds,
  nodeData,
  worldOrientation,
  worldPosition,
} from '../../engine/render/scene-nodes.ts';
import { headingOf } from '../../engine/orientation.ts';

export type ServiceStationKind = 'radar' | 'refuel';

export function makeServiceStation(scene: Scene, kind: ServiceStationKind): TransformNode {
  const model = group(kind, scene);
  for (const resource of texturedMeshyParts(scene, kind === 'radar' ? RADAR : REFUEL)) {
    const { part } = resource;
    const pivot = group(`${kind}-${part.part}`, scene, model);
    pivot.position.fromArray(part.pivot as number[]);
    if (kind === 'refuel') {
      pivot.position.scaleInPlace(3);
      pivot.scaling.setAll(3);
    }
    meshyMesh(resource, `meshy-${kind}-${part.part}`, pivot);
    if (part.part === 'antenna') nodeData(model).dish = pivot;
  }
  return model;
}
export function animateRadar(model: TransformNode, deltaSeconds: number, active = true): void {
  const dish = model.metadata?.dish as TransformNode | undefined;
  if (active && dish) {
    const rotation = eulerRotation(dish);
    rotation.y = (rotation.y + deltaSeconds) % (2 * Math.PI);
  }
}

/**
 * The collider of a placed installation: its meshes' box in its own frame (scaled), turned by
 * its heading and set at its place, the height measured from its base.
 */
export function makeInstallationCollider(model: TransformNode): Collider {
  const bounds = localBounds(model);
  const position = worldPosition(model);
  bounds.min.y += position.y;
  bounds.max.y += position.y;
  const angle = headingOf(worldOrientation(model));
  const cosine = Math.cos(angle),
    sine = Math.sin(angle);
  // World box of the turned rectangle, for the broad phase.
  const xs: number[] = [],
    zs: number[] = [];
  for (const x of [bounds.min.x, bounds.max.x])
    for (const z of [bounds.min.z, bounds.max.z]) {
      xs.push(position.x + cosine * x + sine * z);
      zs.push(position.z - sine * x + cosine * z);
    }
  const broad = boundsOf(
    Math.min(...xs),
    bounds.min.y,
    Math.min(...zs),
    Math.max(...xs),
    bounds.max.y,
    Math.max(...zs),
  );
  return orientedCollider(broad, { x: position.x, z: position.z, cosine, sine, bounds });
}
