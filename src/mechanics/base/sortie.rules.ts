import type { WalkerShape, WalkerWorld } from '../../engine/physics/walker-world.ts';
import { FORTIFICATIONS, isFortification } from '../../catalog/fortifications.ts';
import { FIXED_DCA, isFixedDca } from '../../catalog/fixed-flak.ts';
import { stepWalkerFall, impactDamage } from '../walking/walker-fall.rules.ts';
import { MAP, ACTOR_UNIT, REFERENCE } from '../../common/scale.ts';
// Small vehicles keep their original dimensions; furniture uses the enlarged room.
import { OFFICE_LAYOUT } from '../../world/office/office-layout.rules.ts';
import type { Primitives } from '../../engine/render/primitives.ts';
import type * as THREE from 'three/webgpu';
import type { WalkerBody } from '../walking/walker-fall.rules.ts';
import type { Three, XYZ } from '../../common/types.ts';
import { OFFICE_FRAME } from './base.rules.ts';
import type { ArenaFrame } from '../walking/arena-frame.rules.ts';

/** A manned station (fixed anti-aircraft gun, fortification, howitzer…). */
export interface Station extends XYZ {
  kind?: string;
  name?: string;
}
/** Walking / parachuting body: x and z in actor units from the base origin. */
export interface Walker extends WalkerBody {
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Radius in actor units. */
  radius: number;
  grounded?: boolean;
}
export interface WalkerImpact {
  speed: number;
  damage: number;
}
/** Mesh builders from createPrimitives (`primitives.ts`). */
export type StationGraphics = Pick<Primitives, 'box' | 'cylinder'>;
export const BULLET_SPEED = MAP.metres(REFERENCE.bullet),
  FIRE_INTERVAL = 0.06,
  GEAR_HEIGHT = 1.05 * ACTOR_UNIT;
const base = OFFICE_LAYOUT.base;
export const AA_STATIONS: Station[] = [
  {
    x: base.originX - 32 * ACTOR_UNIT,
    y: base.deckY,
    z: base.originZ + 1 * ACTOR_UNIT,
    name: 'Alpha Ouest',
  },
  {
    x: base.originX + 32 * ACTOR_UNIT,
    y: base.deckY,
    z: base.originZ + 1 * ACTOR_UNIT,
    name: 'Alpha Est',
  },
  { x: 1.7, y: 0.90005, z: -1.02, name: 'Bureau Bravo' },
  { x: 0.85, y: 0.206, z: 2.35, name: 'Carton' },
  { x: 0.1, y: 0.00005, z: -0.8, name: 'Sol central' },
  { x: 2.2, y: 0.00005, z: -2.65, name: 'Poubelle' },
];
/** Where a station's entry circle sits beside it (+X) and how near a body must stand to use it. */
interface StationReach {
  /** Distance of the entry circle from the station, reference metres. */
  entryMetres: number;
  /** Radius within which a body uses the station, reference metres. */
  accessMetres: number;
}
const DEFAULT_REACH: StationReach = { entryMetres: 3, accessMetres: 3.4 };
// The large guns sweep their barrel around them: their tables give a wider reach.
const stationReach = (kind: string | undefined): StationReach =>
  (isFixedDca(kind) && FIXED_DCA[kind].reach) ||
  (isFortification(kind) && FORTIFICATIONS[kind].reach) ||
  DEFAULT_REACH;
export function stationEntryOffset(station: Station | null | undefined): number {
  return MAP.metres(stationReach(station?.kind).entryMetres);
}
export function stationAccess(
  point: XYZ | null | undefined,
  station: Station | null | undefined,
  radius = MAP.metres(stationReach(station?.kind).accessMetres),
): boolean {
  return (
    !!point &&
    !!station &&
    Math.abs(point.y - station.y) < MAP.metres(2.5) &&
    Math.hypot(point.x - station.x, point.z - station.z) < radius
  );
}
export function stationExit(station: Station): XYZ {
  return {
    x: station.x + stationEntryOffset(station),
    y: station.y + 0.05 * ACTOR_UNIT,
    z: station.z,
  };
}
// Where a walker was left by its last step (world metres): the next step moves it from there,
// through the solids, to wherever the arena's integration put it. A jump of more than
// TELEPORT (sky passage, respawn) is a placement, not a movement.
const resolved = new WeakMap<object, XYZ>();
const TELEPORT = 0.5;
// The walker's capsule, in actor units (ACTOR_UNIT): its reference point hovers 0.05 above the
// ground, its head is 1.7 up, and it climbs steps of 0.15 (a desk's edge, a stair).
const walkerShape = (radius: number): WalkerShape => ({
  radius,
  height: 1.7 * ACTOR_UNIT,
  hover: 0.05 * ACTOR_UNIT,
  step: 0.15 * ACTOR_UNIT,
});
// World-space walking / deployed parachute, in any walking arena (`frame`: the
// office deck by default, Saint Pierre's cloud). Heights are world heights of the
// same person everywhere (ACTOR_UNIT); only the arena's planar axes come from the
// frame. Ownership stays on the client. Collisions with the room (floor, walls, props,
// steps) are Rapier's character controller (walker-world.ts); gravity, the jump and the
// parachute are walker-fall.rules.ts (src/mechanics/walking/).
export function stepWalker(
  body: Walker,
  deltaSeconds: number,
  world: WalkerWorld,
  frame: ArenaFrame = OFFICE_FRAME,
): WalkerImpact | null {
  // World z = originZ + side * arena z.
  const side = frame.mirrorZ ? -1 : 1;
  const x = frame.originX + body.x * frame.unit,
    z = frame.originZ + side * body.z * frame.unit;
  body.y ??= frame.originY;
  body.vy ??= 0;
  // Planar start: where the last step left it, unless something placed it elsewhere (a respawn,
  // the sky passage, a test). Height always starts from the body's own, which others may set.
  const last = resolved.get(body),
    swept = !!last && Math.hypot(x - last.x, z - last.z) < TELEPORT,
    from = { x: swept ? last.x : x, y: body.y, z: swept ? last.z : z };
  const shape = walkerShape(body.radius * frame.unit);
  // A body placed at floor level (spawn, teleport) is first set on the surface below it.
  if (!swept && body.grounded === true) from.y = world.settle(from, shape);
  const delta = { x: x - from.x, y: 0, z: z - from.z };
  const standing = body.grounded === true;
  if (!standing) {
    // Falling, rising or under the canopy: the game's rules give the vertical travel.
    const y0 = body.y;
    stepWalkerFall(body as Walker & { y: number }, deltaSeconds);
    delta.y = body.y - y0;
    body.y = y0;
  }
  const moved = world.move(from, delta, shape, standing);
  let impact: WalkerImpact | null = null;
  if (standing) {
    body.vy = 0;
    body.parachute = false;
    body.canopyInflation = 0;
    // Walked off an edge: free fall from here.
    body.grounded = moved.grounded;
  } else if (moved.grounded && delta.y <= 0 && body.vy <= 0) {
    const speed = Math.max(0, -body.vy);
    impact = { speed, damage: impactDamage(speed) };
    body.canopyInflation = 0;
    body.vy = 0;
    body.parachute = false;
    body.grounded = true;
  } else {
    body.grounded = false;
    // A ceiling stops the rise.
    if (delta.y > 0 && moved.y - from.y < delta.y * 0.5) body.vy = Math.min(body.vy, 0);
  }
  // What the walls took of the movement is no longer speed (world z = side * body z).
  const lostX = delta.x - (moved.x - from.x),
    lostZ = delta.z - (moved.z - from.z),
    lost = Math.hypot(lostX, lostZ);
  // Rapier's float noise is not a wall: only a real part of the movement counts.
  if (lost > 0.02 * Math.hypot(delta.x, delta.z)) {
    const nx = lostX / lost,
      nz = lostZ / lost,
      along = body.vx * nx + side * body.vz * nz;
    if (along > 0) {
      body.vx -= along * nx;
      body.vz -= side * along * nz;
    }
  }
  body.y = moved.y;
  body.x = (moved.x - frame.originX) / frame.unit;
  body.z = (frame.mirrorZ ? frame.originZ - moved.z : moved.z - frame.originZ) / frame.unit;
  resolved.set(body, { x: moved.x, y: moved.y, z: moved.z });
  return impact;
}
export function makeAntiaircraft(
  THREE: Three,
  scene: THREE.Object3D,
  graphics: StationGraphics,
  stations: readonly Station[] = AA_STATIONS,
): THREE.Group[] {
  const { box, cylinder } = graphics;
  return stations.map((station) => {
    const root = new THREE.Group();
    root.position.set(station.x, station.y, station.z);
    scene.add(root);
    cylinder(0, 0.18, 0, 1.8, 2, 0.36, '#384a3c', root);
    for (const x of [-1, 1]) box(x, 0.38, 0, 0.4, 0.4, 2.8, '#5b6b47', root);
    root.scale.setScalar(MAP.ratio);
    const yaw = new THREE.Group();
    root.add(yaw);
    yaw.position.y = 0.75;
    cylinder(0, 0, 0, 1.05, 1.15, 0.25, '#6b7b51', yaw);
    const pitch = new THREE.Group();
    yaw.add(pitch);
    pitch.position.y = 0.65;
    box(0, -0.25, 0.2, 1.1, 0.7, 1.1, '#64734c', yaw);
    const muzzles: THREE.Object3D[] = [];
    for (const x of [-0.36, 0.36]) {
      cylinder(x, 0, -1.2, 0.09, 0.09, 2.4, '#283c35', pitch).rotation.x = Math.PI / 2;
      box(x, 0, -2.4, 0.22, 0.22, 0.25, '#1a3028', pitch);
      const muzzle = new THREE.Object3D();
      muzzle.position.set(x, 0, -2.55);
      pitch.add(muzzle);
      muzzles.push(muzzle);
    }
    box(0, 0.1, 0.6, 0.8, 0.5, 0.08, '#adba91', yaw);
    box(0, -0.35, 1, 0.65, 0.12, 0.65, '#b2a572', yaw);
    for (const x of [-0.65, 0.65]) {
      box(x, 0.35, 0, 0.16, 0.9, 0.65, '#485d46', yaw);
      box(x, 0.4, -0.4, 0.45, 0.55, 0.14, '#83936b', pitch);
    }
    root.userData = { yaw, pitch, muzzles, barrel: 0 };
    return root;
  });
}

// Match visible yaw/elevation to the actual projectile direction, without roll.
export function aimGun(
  THREE: Three,
  mount: THREE.Object3D,
  worldDirection: THREE.Vector3,
  parentQuaternion: THREE.Quaternion | null = null,
): void {
  const direction = worldDirection.clone().normalize();
  if (parentQuaternion) direction.applyQuaternion(parentQuaternion.clone().invert());
  mount.rotation.set(0, Math.atan2(-direction.x, -direction.z), 0);
  mount.userData.pitch.rotation.set(Math.asin(Math.max(-1, Math.min(1, direction.y))), 0, 0);
  mount.updateWorldMatrix(true, true);
}
export function gunnerView(
  THREE: Three,
  mount: THREE.Object3D,
  direction: THREE.Vector3,
  up: THREE.Vector3,
  ventral = false,
): { eye: THREE.Vector3; muzzle: THREE.Vector3; target: THREE.Vector3 } {
  const right = direction.clone().cross(up).normalize(),
    horizontal = direction.clone().addScaledVector(up, -direction.dot(up)).normalize(),
    origin = mount.getWorldPosition(new THREE.Vector3()),
    muzzle = mount.userData.muzzle.getWorldPosition(new THREE.Vector3()),
    eye = origin
      .clone()
      .addScaledVector(horizontal, -MAP.metres(2.1))
      .addScaledVector(right, MAP.metres(0.85))
      .addScaledVector(up, MAP.metres(ventral ? -1.2 : 1.2));
  return { eye, muzzle, target: muzzle.clone().addScaledVector(direction, MAP.metres(100)) };
}
