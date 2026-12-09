import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { MODEL_TO_REFERENCE, planeSpec } from './plane.physics.ts';
import { eulerRotation, nodeData } from '../../engine/render/scene-nodes.ts';

// The main wheels of the aircraft (rig-biplane-wheels.mjs, rig-aircraft-wheels.mjs): parts
// of the model pivoting on their hubs, lifted by the spring compression of the aircraft's
// physics (plane.physics.ts) and spun by the ground speed.

/** Registers the wheel nodes of a model (`wheelL`, `wheelR`) for `poseWheels`. */
export function rigWheels(
  model: TransformNode,
  nodes: Record<string, TransformNode>,
  type: string,
): void {
  const wheels = [nodes.wheelL, nodes.wheelR];
  for (const wheel of wheels) nodeData(wheel).restY = wheel.position.y;
  const parts = nodeData(model);
  parts.wheels = wheels;
  // The hubs are fixed: no steering (the Castor's wheel animation turns what is not flagged).
  parts.fixedWheels = true;
  parts.wheelRadius = planeSpec(type).wheelRadius;
  parts.gearSag = planeSpec(type).sag;
}
/** Lifts the wheels by the springs' compression (reference metres) and turns them. */
export function poseWheels(model: TransformNode, compression: readonly number[], spin = 0): void {
  const wheels = model.metadata?.wheels as TransformNode[] | undefined;
  if (!wheels) return;
  wheels.forEach((wheel, wheelIndex) => {
    // Only the wheels registered by `rigWheels`: the Castor's six wheels (metadata.wheels too)
    // have no rest height, and `undefined + x` made them vanish (NaN position).
    const restY = wheel.metadata?.restY;
    if (typeof restY !== 'number') return;
    wheel.position.y = restY + (compression[wheelIndex] ?? 0) / MODEL_TO_REFERENCE;
    eulerRotation(wheel).x += spin;
  });
}
/** What an aircraft that nobody simulates here shows: parked springs sag, flying ones extend. */
export function parkedCompression(model: TransformNode, landed: boolean): number[] {
  const sag = (model.metadata?.gearSag as number | undefined) ?? 0;
  return landed ? [sag, sag] : [0, 0];
}
