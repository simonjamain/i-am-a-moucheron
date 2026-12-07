import { ServerClock } from './server-clock.ts';
import { vehicleMaxHP } from '../../catalog/vehicles.ts';
import { addScaled, distance, dot, lerp, normalize, scale } from '../vector.ts';
import type { Vector } from '../vector.ts';

/** Scene body relayed with a walking player's motion (scene units). */
export interface GroundBody {
  x: number;
  z: number;
  vx: number;
  vz: number;
  face: number;
  y?: number | null;
  vy?: number;
  id?: unknown;
}
/** Purgatory soul position relayed with motion. */
export interface SoulBody {
  x: number;
  z: number;
  vx: number;
  vz: number;
  face: number;
}
/** One relayed motion state (vehicle pose plus optional ground body or soul). */
export interface MotionState {
  p: number[];
  q: number[];
  v: number[];
  hp: number;
  /** The vehicle's type; none on foot. */
  type?: string;
  wing: number;
  engine: number;
  fire: boolean;
  ground?: { scene: 'base' | 'soul'; epoch: string; body: GroundBody } | null;
  soul?: SoulBody | null;
  /** The guided missile its copilot steers, so that the others see it where it flies. */
  missile?: { shot: unknown; p: number[]; v: number[] };
}
/** Where a motion sample comes from: the server's 20 Hz relay, or a room snapshot. */
export type MotionSource = 'relay' | 'snapshot';
interface MotionSample {
  state: MotionState;
  time: number;
  captured: boolean;
}
/** Parsed JSON object whose fields are not checked yet. */
type UncheckedFields = { readonly [field: string]: unknown };
const isFields = (value: unknown): value is UncheckedFields =>
  value !== null && typeof value === 'object';
const finite = (value: unknown, limit = Infinity): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < limit;
const finiteArray = (value: unknown, length: number): value is number[] =>
  Array.isArray(value) &&
  value.length === length &&
  value.every((coordinate) => finite(coordinate, 10000));
const finiteFields = <Field extends string>(
  value: unknown,
  fields: readonly Field[],
  limit = Infinity,
): value is Record<Field, number> =>
  isFields(value) && fields.every((field) => finite(value[field], limit));
const BODY_FIELDS = ['x', 'z', 'vx', 'vz', 'face'] as const;
// `state` is untrusted JSON from a peer or the server: every field is checked here.
export function validMotion(state: unknown): state is MotionState {
  if (!isFields(state)) return false;
  const { p, q, v, hp, type, wing, engine, fire, ground, soul } = state;
  return (
    finiteArray(p, 3) &&
    finiteArray(q, 4) &&
    Math.hypot(...q) > 0.5 &&
    Math.hypot(...q) < 1.5 &&
    finiteArray(v, 3) &&
    finite(hp) &&
    hp >= 0 &&
    hp <= vehicleMaxHP(typeof type === 'string' ? type : undefined) &&
    (wing === 0 || wing === 1) &&
    (engine === 0 || engine === 1) &&
    typeof fire === 'boolean' &&
    (!ground ||
      (isFields(ground) &&
        (ground.scene === 'base' || ground.scene === 'soul') &&
        typeof ground.epoch === 'string' &&
        finiteFields(ground.body, BODY_FIELDS, 1000000))) &&
    (!soul ||
      (finiteFields(soul, BODY_FIELDS) &&
        Math.abs(soul.x) <= 10.1 &&
        soul.z >= 0 &&
        soul.z <= 200.1 &&
        Math.abs(soul.vx) < 40 &&
        Math.abs(soul.vz) < 40))
  );
}
const mix = (from: number, to: number, fraction: number): number => from + (to - from) * fraction;
/** Spherical interpolation between two orientations, along the shorter arc. */
function slerp(from: Vector, to: Vector, fraction: number): number[] {
  const alignment = dot(from, to),
    sign = alignment < 0 ? -1 : 1,
    cosine = Math.min(1, Math.abs(alignment));
  let fromWeight = 1 - fraction,
    toWeight = fraction;
  if (cosine < 0.9995) {
    const angle = Math.acos(cosine),
      sine = Math.sin(angle);
    fromWeight = Math.sin((1 - fraction) * angle) / sine;
    toWeight = Math.sin(fraction * angle) / sine;
  }
  return normalize(addScaled(scale(from, fromWeight), to, toWeight * sign));
}
// Remote motion is drawn a little in the past, between two real samples.
// With `captured` (sender clock at capture), samples are placed at their
// capture times mapped to the local clock: the transit variation no longer
// distorts their spacing. The mapping keeps the fastest transit seen (see
// ServerClock). The display delay then adapts to the sample interval and to
// the measured lateness, so that drawing rarely runs past the latest sample.
export const MOTION_DELAY_MIN_MS = 60;
export const MOTION_DELAY_MAX_MS = 350;
const quantile = (values: readonly number[], fraction: number): number => {
  if (!values.length) return 0;
  const sorted = [...values].sort((first, second) => first - second);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))];
};
export class MotionTrack {
  teleportDistance: number;
  samples: MotionSample[];
  source: MotionSource;
  seq: number;
  lastReceived: number;
  clock: ServerClock;
  lateness: number[];
  intervals: number[];
  delay: number | null;
  delayAt: number | null;
  constructor({ teleportDistance = 35 }: { teleportDistance?: number } = {}) {
    this.teleportDistance = teleportDistance;
    this.samples = [];
    this.source = 'snapshot';
    this.seq = -1;
    this.lastReceived = -Infinity;
    this.clock = new ServerClock({ window: 10000 });
    this.lateness = [];
    this.intervals = [];
    this.delay = null;
    this.delayAt = null;
  }
  push(
    state: MotionState,
    time: number,
    seq: number,
    source: MotionSource,
    captured?: number,
  ): boolean {
    if (!validMotion(state) || !Number.isFinite(time) || !Number.isFinite(seq)) return false;
    if (source === this.source && seq <= this.seq) return false;
    if (source !== this.source) {
      this.samples = [];
      this.source = source;
    }
    this.seq = seq;
    this.lastReceived = time;
    if (source === 'relay' && Number.isFinite(captured)) {
      // Sender clock -> local clock, with the fastest transit of the window.
      this.clock.observe(captured!, time);
      const mapped = captured! - ((this.clock.now(time) as number) - time);
      const previous = this.samples.at(-1);
      if (previous?.captured) {
        const interval = mapped - previous.time;
        if (interval > 0 && interval < 1000) this.intervals.push(interval);
      }
      this.lateness.push(Math.max(0, time - mapped));
      if (this.lateness.length > 60) this.lateness.shift();
      if (this.intervals.length > 60) this.intervals.shift();
      time = mapped;
    }
    const last = this.samples.at(-1);
    if (last && time <= last.time) time = last.time + 0.01;
    if (
      last &&
      (distance(state.p, last.state.p) > this.teleportDistance ||
        !!state.soul !== !!last.state.soul ||
        state.hp <= 0 !== last.state.hp <= 0)
    )
      this.samples = [];
    this.samples.push({
      state: structuredClone(state),
      time,
      captured: source === 'relay' && Number.isFinite(captured),
    });
    if (this.samples.length > 32) this.samples.shift();
    return true;
  }
  // Display delay: one usual interval plus the usual lateness (95th
  // percentile), slewed at 5 % of elapsed time so that it never jumps.
  displayDelay(now: number): number {
    if (this.source !== 'relay') return 160;
    if (!this.samples.at(-1)?.captured || this.lateness.length < 5) return 100;
    const target = Math.max(
      MOTION_DELAY_MIN_MS,
      Math.min(
        MOTION_DELAY_MAX_MS,
        quantile(this.intervals, 0.5) + quantile(this.lateness, 0.95) + 15,
      ),
    );
    if (this.delay === null) this.delay = target;
    else {
      const step = Math.max(0, now - (this.delayAt ?? now)) * 0.05;
      this.delay += Math.max(-step, Math.min(step, target - this.delay));
    }
    this.delayAt = now;
    return this.delay;
  }
  sample(now: number): MotionState | null {
    const list = this.samples;
    if (!list.length) return null;
    const target = now - this.displayDelay(now);
    let before = list[0],
      after = list[0];
    for (const candidate of list) {
      if (candidate.time <= target) before = candidate;
      if (candidate.time >= target) {
        after = candidate;
        break;
      }
      after = candidate;
    }
    if (target > after.time) {
      const latest = list.at(-1)!,
        previous = list.at(-2) || latest,
        aheadSeconds = Math.min(0.15, Math.max(0, (target - latest.time) / 1000)),
        state = structuredClone(latest.state);
      state.p = addScaled(state.p, state.v, aheadSeconds);
      if (latest.time > previous.time)
        state.q = slerp(
          previous.state.q,
          latest.state.q,
          1 + (aheadSeconds * 1000) / (latest.time - previous.time),
        );
      if (state.ground) {
        state.ground.body.x += state.ground.body.vx * aheadSeconds;
        state.ground.body.z += state.ground.body.vz * aheadSeconds;
        if (Number.isFinite(state.ground.body.y))
          state.ground.body.y! += (state.ground.body.vy || 0) * aheadSeconds;
      }
      if (state.soul) {
        state.soul.x = Math.max(-10, Math.min(10, state.soul.x + state.soul.vx * aheadSeconds));
        state.soul.z = Math.max(0, Math.min(200, state.soul.z + state.soul.vz * aheadSeconds));
      }
      return state;
    }
    const fraction =
        after.time === before.time
          ? 0
          : Math.max(0, Math.min(1, (target - before.time) / (after.time - before.time))),
      blended = structuredClone(before.state);
    blended.p = lerp(blended.p, after.state.p, fraction);
    blended.q = slerp(before.state.q, after.state.q, fraction);
    blended.v = lerp(blended.v, after.state.v, fraction);
    if (
      blended.ground &&
      after.state.ground &&
      blended.ground.epoch === after.state.ground.epoch &&
      blended.ground.scene === after.state.ground.scene &&
      blended.ground.body.id === after.state.ground.body.id
    ) {
      for (const field of ['x', 'z', 'vx', 'vz', 'y', 'vy'] as const)
        if (
          Number.isFinite(blended.ground.body[field]) &&
          Number.isFinite(after.state.ground.body[field])
        )
          blended.ground.body[field] = mix(
            blended.ground.body[field]!,
            after.state.ground.body[field]!,
            fraction,
          );
      const delta = Math.atan2(
        Math.sin(after.state.ground.body.face - blended.ground.body.face),
        Math.cos(after.state.ground.body.face - blended.ground.body.face),
      );
      blended.ground.body.face += delta * fraction;
    }
    if (blended.soul && after.state.soul) {
      for (const field of ['x', 'z', 'vx', 'vz'] as const)
        blended.soul[field] = mix(blended.soul[field], after.state.soul[field], fraction);
      const delta = Math.atan2(
        Math.sin(after.state.soul.face - blended.soul.face),
        Math.cos(after.state.soul.face - blended.soul.face),
      );
      blended.soul.face += delta * fraction;
    }
    return blended;
  }
}
