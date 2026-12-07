// Castor top-down view (key V): the camera hangs straight above the truck,
// north (the -Z axis, up on the radar) at the top of the screen whatever the
// truck's heading, so the driver sees the whole building reach around it. The mouse moves a cursor on the floor instead of
// orbiting the camera: placement previews and the light machine gun both aim
// at that floor point.
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../common/types.ts';

/** Floor cursor in normalised screen coordinates (-1..1). */
export interface TopCursor {
  x: number;
  y: number;
}
export interface TopViewPose {
  eye: THREE.Vector3;
  up: THREE.Vector3;
  target: THREE.Vector3;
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
export function topViewPose(
  THREE: Three,
  position: THREE.Vector3,
  height: number = TOP_VIEW_HEIGHT,
): TopViewPose {
  return {
    eye: position
      .clone()
      .add(
        new THREE.Vector3(
          0,
          Math.max(
            TOP_VIEW_MIN_HEIGHT,
            Math.min(TOP_VIEW_MAX_HEIGHT, Number.isFinite(height) ? height : TOP_VIEW_HEIGHT),
          ),
          0,
        ),
      ),
    up: new THREE.Vector3(...NORTH),
    target: position.clone(),
  };
}

// Ray from the camera through the cursor, for placement and for the floor point.
export function topViewRay(
  THREE: Three,
  camera: THREE.Camera,
  cursor: TopCursor,
): { origin: THREE.Vector3; direction: THREE.Vector3 } {
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(cursor.x, cursor.y), camera);
  return { origin: ray.ray.origin.clone(), direction: ray.ray.direction.clone() };
}

// Intersection of that ray with the horizontal plane y = groundY.
export function topViewGroundPoint(
  THREE: Three,
  camera: THREE.Camera,
  cursor: TopCursor,
  groundY: number,
): THREE.Vector3 | null {
  const { origin, direction } = topViewRay(THREE, camera, cursor);
  if (direction.y > -1e-6) return null;
  const distance = (groundY - origin.y) / direction.y;
  return distance > 0 ? origin.addScaledVector(direction, distance) : null;
}
