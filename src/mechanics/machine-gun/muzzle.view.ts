import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { XYZ } from '../../common/types.ts';
import { nodeData, worldPosition } from '../../engine/render/scene-nodes.ts';

// Return the world-space tip of the next visible pilot barrel.
// Child nodes move with the gun mesh, hull transform and miniature scale.
export function nextPilotMuzzle(model: TransformNode | null | undefined): Vector3 | null {
  const data = model && nodeData(model);
  const muzzles: TransformNode[] | undefined = data?.pilotMuzzles;
  if (!data || !muzzles?.length) return null;
  const index: number = data.nextPilotMuzzleIndex ?? 0;
  data.nextPilotMuzzleIndex = (index + 1) % muzzles.length;
  return worldPosition(muzzles[index]);
}

// Find the actual barrel node for an emitted shot, before applying dispersion.
export function nearestWeaponMuzzle(
  model: TransformNode | null | undefined,
  position: XYZ,
): TransformNode | null {
  if (!model) return null;
  const data = nodeData(model);
  const candidates: TransformNode[] = [...(data.pilotMuzzles || []), ...(data.muzzles || [])];
  for (const turret of (data.turrets || []) as TransformNode[]) {
    const turretData = nodeData(turret);
    candidates.push(
      ...(turretData.muzzles || [turretData.muzzle, turretData.coaxMuzzle]).filter(Boolean),
    );
  }
  const target = new Vector3(position.x, position.y, position.z);
  let nearest: TransformNode | null = null,
    distance = Infinity;
  for (const node of new Set(candidates)) {
    const distanceSquared = Vector3.DistanceSquared(worldPosition(node), target);
    if (distanceSquared < distance) {
      nearest = node;
      distance = distanceSquared;
    }
  }
  return nearest;
}
