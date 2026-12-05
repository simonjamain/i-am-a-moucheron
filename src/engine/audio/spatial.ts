// Panner and listener helpers. Positions are read without any Three.js runtime:
// an Object3D is recognised by `isObject3D` and read from its world matrix.
import type { Object3D } from 'three';
import type { DistanceOptions, ListenerPose, SoundPosition, Vec3Like } from './types.ts';

export interface MutableVec3 {
  x: number;
  y: number;
  z: number;
}

/** Smoothing time constant of position changes, in seconds. */
export const POSITION_SMOOTHING = 0.02;

export const isObject3D = (value: unknown): value is Object3D =>
  !!value && (value as { isObject3D?: unknown }).isObject3D === true;

/** Stored form of a position: points are copied, followers stay references. */
export type TrackedPosition = Object3D | MutableVec3 | (() => Vec3Like);

export function trackPosition(position: SoundPosition): TrackedPosition {
  if (typeof position === 'function' || isObject3D(position)) return position;
  const point = position as Vec3Like;
  return { x: point.x, y: point.y, z: point.z };
}

/** Writes the current world position into `out`; false if it is not finite. */
export function readPosition(position: TrackedPosition, out: MutableVec3): boolean {
  let x: number, y: number, z: number;
  if (typeof position === 'function') ({ x, y, z } = position());
  else if (isObject3D(position)) {
    const elements = position.matrixWorld.elements;
    x = elements[12];
    y = elements[13];
    z = elements[14];
  } else ({ x, y, z } = position);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
  out.x = x;
  out.y = y;
  out.z = z;
  return true;
}

const unit = (x: number, y: number, z: number): MutableVec3 => {
  const length = Math.hypot(x, y, z) || 1;
  return { x: x / length, y: y / length, z: z / length };
};

/** Pose of an Object3D: Three.js objects look along their local -Z axis. */
export function poseOf(listener: Object3D | (() => ListenerPose | null)): ListenerPose | null {
  if (typeof listener === 'function') return listener();
  const elements = listener.matrixWorld.elements;
  return {
    position: { x: elements[12], y: elements[13], z: elements[14] },
    forward: unit(-elements[8], -elements[9], -elements[10]),
    up: unit(elements[4], elements[5], elements[6]),
  };
}

type LegacyListener = AudioListener & {
  setPosition?: (x: number, y: number, z: number) => void;
  setOrientation?: (fx: number, fy: number, fz: number, ux: number, uy: number, uz: number) => void;
};

function setParam(param: AudioParam, value: number, now: number, immediate: boolean) {
  if (immediate) param.setValueAtTime(value, now);
  else param.setTargetAtTime(value, now, POSITION_SMOOTHING);
}

/** Moves the context listener; falls back to setPosition where AudioParams are missing. */
export function applyListener(ctx: BaseAudioContext, pose: ListenerPose, immediate: boolean): void {
  const listener = ctx.listener as LegacyListener,
    now = ctx.currentTime,
    { position, forward, up } = pose;
  if (listener.positionX) {
    setParam(listener.positionX, position.x, now, immediate);
    setParam(listener.positionY, position.y, now, immediate);
    setParam(listener.positionZ, position.z, now, immediate);
    setParam(listener.forwardX, forward.x, now, immediate);
    setParam(listener.forwardY, forward.y, now, immediate);
    setParam(listener.forwardZ, forward.z, now, immediate);
    setParam(listener.upX, up.x, now, immediate);
    setParam(listener.upY, up.y, now, immediate);
    setParam(listener.upZ, up.z, now, immediate);
  } else {
    listener.setPosition?.(position.x, position.y, position.z);
    listener.setOrientation?.(forward.x, forward.y, forward.z, up.x, up.y, up.z);
  }
}

export function createPanner(
  ctx: BaseAudioContext,
  hrtf: boolean,
  distance: DistanceOptions,
): PannerNode {
  const panner = ctx.createPanner();
  panner.panningModel = hrtf ? 'HRTF' : 'equalpower';
  if (distance.model) panner.distanceModel = distance.model;
  if (distance.ref !== undefined) panner.refDistance = distance.ref;
  if (distance.max !== undefined) panner.maxDistance = distance.max;
  if (distance.rolloff !== undefined) panner.rolloffFactor = distance.rolloff;
  return panner;
}

type LegacyPanner = PannerNode & { setPosition?: (x: number, y: number, z: number) => void };

export function placePanner(
  panner: PannerNode,
  position: Vec3Like,
  now: number,
  immediate: boolean,
): void {
  if (panner.positionX) {
    setParam(panner.positionX, position.x, now, immediate);
    setParam(panner.positionY, position.y, now, immediate);
    setParam(panner.positionZ, position.z, now, immediate);
  } else (panner as LegacyPanner).setPosition?.(position.x, position.y, position.z);
}
