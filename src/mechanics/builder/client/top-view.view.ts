// Castor top-down view (key V): the camera hangs straight above the truck,
// north (the -Z axis, up on the radar) at the top of the screen whatever the
// truck's heading, so the driver sees the whole building reach around it. The mouse moves a cursor on the floor instead of
// orbiting the camera: placement previews and the light machine gun both aim
// at that floor point.
import type { Camera } from '@babylonjs/core/Cameras/camera.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { rayFromCamera } from '../../../engine/render/scene-nodes.ts';

/** Floor cursor in normalised screen coordinates (-1..1). */
export interface TopCursor {
  x: number;
  y: number;
}
export interface TopViewPose {
  eye: Vector3;
  up: Vector3;
  target: Vector3;
}
export const TOP_VIEW_HEIGHT = 0.4; // metres above the truck: covers the 24 cm building reach
export const TOP_VIEW_MIN_HEIGHT = 0.15;
export const TOP_VIEW_MAX_HEIGHT = 0.8;
export function zoomTopView(height: number, delta: number): number {
  return Math.max(
    TOP_VIEW_MIN_HEIGHT,
    Math.min(TOP_VIEW_MAX_HEIGHT, height * Math.exp(Math.sign(delta) * 0.12)),
  );
}
export const TOP_VIEW_CURSOR_LIMIT = 0.95; // normalised screen coordinates
const DEFAULT_CURSOR = Object.freeze({ x: 0, y: 0.3 });

export function resetTopCursor(cursor: Partial<TopCursor>): TopCursor {
  cursor.x = DEFAULT_CURSOR.x;
  cursor.y = DEFAULT_CURSOR.y;
  return cursor as TopCursor;
}

// Pointer-lock deltas (pixels) move the cursor in normalised screen space.
export function moveTopCursor(
  cursor: TopCursor,
  dx: number,
  dy: number,
  { width, height, sensitivity = 1 }: { width: number; height: number; sensitivity?: number },
): TopCursor {
  const clamp = (value: number) =>
    Math.max(-TOP_VIEW_CURSOR_LIMIT, Math.min(TOP_VIEW_CURSOR_LIMIT, value));
  cursor.x = clamp(cursor.x + ((2 * dx) / Math.max(1, width)) * sensitivity);
  cursor.y = clamp(cursor.y - ((2 * dy) / Math.max(1, height)) * sensitivity);
  return cursor;
}

// Eye straight above the truck; screen "up" is fixed north, east is on the right.
export const NORTH = Object.freeze([0, 0, -1] as const);
export function topViewPose(position: Vector3, height: number = TOP_VIEW_HEIGHT): TopViewPose {
  return {
    eye: position.add(
      new Vector3(
        0,
        Math.max(
          TOP_VIEW_MIN_HEIGHT,
          Math.min(TOP_VIEW_MAX_HEIGHT, Number.isFinite(height) ? height : TOP_VIEW_HEIGHT),
        ),
        0,
      ),
    ),
    up: new Vector3(...NORTH),
    target: position.clone(),
  };
}

// Ray from the camera through the cursor, for placement and for the floor point.
export function topViewRay(
  camera: Camera,
  cursor: TopCursor,
): { origin: Vector3; direction: Vector3 } {
  const { origin, direction } = rayFromCamera(cursor.x, cursor.y, camera);
  return { origin, direction };
}

// Intersection of that ray with the horizontal plane y = groundY.
export function topViewGroundPoint(
  camera: Camera,
  cursor: TopCursor,
  groundY: number,
): Vector3 | null {
  const { origin, direction } = topViewRay(camera, cursor);
  if (direction.y > -1e-6) return null;
  const distance = (groundY - origin.y) / direction.y;
  return distance > 0 ? origin.add(direction.scale(distance)) : null;
}
