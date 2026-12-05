import { ServerClock } from './server-clock.ts';
import { vehicleMaxHP } from '../../vehicles/fleet.ts';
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
const finiteArray = (v: unknown, n: number): boolean =>
  Array.isArray(v) && v.length === n && v.every((x) => Number.isFinite(x) && Math.abs(x) < 10000);
// `s` is untrusted JSON from a peer or the server: every field is checked here.
export function validMotion(s: any): s is MotionState {
  return (
    !!s &&
    finiteArray(s.p, 3) &&
    finiteArray(s.q, 4) &&
    Math.hypot(...s.q) > 0.5 &&
    Math.hypot(...s.q) < 1.5 &&
    finiteArray(s.v, 3) &&
    Number.isFinite(s.hp) &&
    s.hp >= 0 &&
    s.hp <= vehicleMaxHP(s.type) &&
    [0, 1].includes(s.wing) &&
    [0, 1].includes(s.engine) &&
    typeof s.fire === 'boolean' &&
    (!s.ground ||
      (['base', 'soul'].includes(s.ground.scene) &&
        typeof s.ground.epoch === 'string' &&
        s.ground.body &&
        ['x', 'z', 'vx', 'vz', 'face'].every(
          (k) => Number.isFinite(s.ground.body[k]) && Math.abs(s.ground.body[k]) < 1000000,
        ))) &&
    (!s.soul ||
      (['x', 'z', 'vx', 'vz', 'face'].every((k) => Number.isFinite(s.soul[k])) &&
        Math.abs(s.soul.x) <= 10.1 &&
        s.soul.z >= 0 &&
        s.soul.z <= 200.1 &&
        Math.abs(s.soul.vx) < 40 &&
        Math.abs(s.soul.vz) < 40))
  );
}
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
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
const quantile = (values: readonly number[], q: number): number => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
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
    let a = list[0],
      b = list[0];
    for (const s of list) {
      if (s.time <= target) a = s;
      if (s.time >= target) {
        b = s;
        break;
      }
      b = s;
    }
    if (target > b.time) {
      const latest = list.at(-1)!,
        prev = list.at(-2) || latest,
        dt = Math.min(0.15, Math.max(0, (target - latest.time) / 1000)),
        state = structuredClone(latest.state);
      state.p = addScaled(state.p, state.v, dt);
      if (latest.time > prev.time)
        state.q = slerp(prev.state.q, latest.state.q, 1 + (dt * 1000) / (latest.time - prev.time));
      if (state.ground) {
        state.ground.body.x += state.ground.body.vx * dt;
        state.ground.body.z += state.ground.body.vz * dt;
        if (Number.isFinite(state.ground.body.y))
          state.ground.body.y! += (state.ground.body.vy || 0) * dt;
      }
      if (state.soul) {
        state.soul.x = Math.max(-10, Math.min(10, state.soul.x + state.soul.vx * dt));
        state.soul.z = Math.max(0, Math.min(200, state.soul.z + state.soul.vz * dt));
      }
      return state;
    }
    const t =
        b.time === a.time ? 0 : Math.max(0, Math.min(1, (target - a.time) / (b.time - a.time))),
      s = structuredClone(a.state);
    s.p = lerp(s.p, b.state.p, t);
    s.q = slerp(a.state.q, b.state.q, t);
    s.v = lerp(s.v, b.state.v, t);
    if (
      s.ground &&
      b.state.ground &&
      s.ground.epoch === b.state.ground.epoch &&
      s.ground.scene === b.state.ground.scene &&
      s.ground.body.id === b.state.ground.body.id
    ) {
      for (const k of ['x', 'z', 'vx', 'vz', 'y', 'vy'] as const)
        if (Number.isFinite(s.ground.body[k]) && Number.isFinite(b.state.ground.body[k]))
          s.ground.body[k] = mix(s.ground.body[k]!, b.state.ground.body[k]!, t);
      const delta = Math.atan2(
        Math.sin(b.state.ground.body.face - s.ground.body.face),
        Math.cos(b.state.ground.body.face - s.ground.body.face),
      );
      s.ground.body.face += delta * t;
    }
    if (s.soul && b.state.soul) {
      for (const k of ['x', 'z', 'vx', 'vz'] as const)
        s.soul[k] = mix(s.soul[k], b.state.soul[k], t);
      const delta = Math.atan2(
        Math.sin(b.state.soul.face - s.soul.face),
        Math.cos(b.state.soul.face - s.soul.face),
      );
      s.soul.face += delta * t;
    }
    return s;
  }
}
