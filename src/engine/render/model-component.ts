// The 3D model an entity of the client's world shows (a vehicle, an insect, a soul): one
// component for all, the other components choose the systems that move it (docs/ecs.md).
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Refs } from '../ecs/ecs.ts';

export const Model = new Refs<TransformNode>();
