import { ServerClock } from './server-clock.ts';
import { vehicleMaxHP } from '../../vehicles/fleet.ts';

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
}
export type MotionSource = 'http' | 'rtc';
interface MotionSample {
  state: MotionState;
  time: number;
  captured: boolean;
}
/** Signalling payload exchanged over HTTP to set up a peer link. */
export interface MotionSignal {
  session: string;
  description?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}
/** A received signalling message. */
export interface SignalMessage {
  sender: string;
  payload: MotionSignal;
}
/** One peer connection and its motion channel. */
export interface PeerLink {
  pc: RTCPeerConnection;
  created: number;
  channel: RTCDataChannel | null;
  seq: number;
  lastReceived: number;
  session: string;
  announced: boolean;
  outgoing: MotionSignal[];
  candidates?: RTCIceCandidateInit[];
  protocol?: string;
  rtt?: number;
}
export interface PeerMotionOptions {
  self: string;
  signal: (id: string, message: MotionSignal) => Promise<unknown>;
  onMotion: (id: string, state: MotionState, time: number, seq: number) => void;
  Peer?: typeof RTCPeerConnection;
  now?: () => number;
}
export interface PeerMotionStats {
  active: number;
  total: number;
  received: number;
  dropped: number;
  udp: number;
  error: string;
  enabled: boolean;
}
// Ephemeral motion uses a lossy unordered RTC channel; game rules stay on HTTP.
export const CHANNEL_OPTIONS = { ordered: false, maxRetransmits: 0 };
export const RTC_HZ = 20,
  MAX_MESH_PLAYERS = 12;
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
function quaternion(a: readonly number[], b: readonly number[], t: number): number[] {
  let dot = a.reduce((n, v, i) => n + v * b[i], 0),
    sign = dot < 0 ? -1 : 1;
  dot = Math.min(1, Math.abs(dot));
  let x = 1 - t,
    y = t;
  if (dot < 0.9995) {
    const angle = Math.acos(dot),
      s = Math.sin(angle);
    x = Math.sin((1 - t) * angle) / s;
    y = Math.sin(t * angle) / s;
  }
  const q = a.map((v, i) => v * x + b[i] * y * sign),
    n = Math.hypot(...q);
  return q.map((v) => v / n);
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
  source: string;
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
    this.source = 'http';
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
    if (source === 'rtc' && Number.isFinite(captured)) {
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
      (Math.hypot(...state.p.map((v, i) => v - last.state.p[i])) > this.teleportDistance ||
        !!state.soul !== !!last.state.soul ||
        state.hp <= 0 !== last.state.hp <= 0)
    )
      this.samples = [];
    this.samples.push({
      state: structuredClone(state),
      time,
      captured: source === 'rtc' && Number.isFinite(captured),
    });
    if (this.samples.length > 32) this.samples.shift();
    return true;
  }
  // Display delay: one usual interval plus the usual lateness (95th
  // percentile), slewed at 5 % of elapsed time so that it never jumps.
  displayDelay(now: number): number {
    if (this.source !== 'rtc') return 160;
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
      state.p = state.p.map((v, i) => v + state.v[i] * dt);
      if (latest.time > prev.time)
        state.q = quaternion(
          prev.state.q,
          latest.state.q,
          1 + (dt * 1000) / (latest.time - prev.time),
        );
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
    s.p = s.p.map((v, i) => mix(v, b.state.p[i], t));
    s.q = quaternion(a.state.q, b.state.q, t);
    s.v = s.v.map((v, i) => mix(v, b.state.v[i], t));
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
export class PeerMotion {
  self: string;
  signal: PeerMotionOptions['signal'];
  onMotion: PeerMotionOptions['onMotion'];
  Peer: typeof RTCPeerConnection;
  now: () => number;
  peers: Map<string, PeerLink>;
  members: Set<string>;
  retry: Map<string, number>;
  seq: number;
  received: number;
  dropped: number;
  signals: Promise<void>;
  enabled: boolean;
  lastError: string;
  lastMeasure: number;
  constructor({
    self,
    signal,
    onMotion,
    Peer = globalThis.RTCPeerConnection,
    now = () => performance.now(),
  }: PeerMotionOptions) {
    this.self = self;
    this.signal = signal;
    this.onMotion = onMotion;
    this.Peer = Peer;
    this.now = now;
    this.peers = new Map<string, PeerLink>();
    this.members = new Set<string>();
    this.retry = new Map<string, number>();
    this.seq = 0;
    this.received = 0;
    this.dropped = 0;
    this.signals = Promise.resolve();
    this.enabled = !!Peer;
    this.lastError = '';
    this.lastMeasure = -Infinity;
  }
  reconcile(ids: string[]): void {
    this.members = new Set(ids.filter((id) => id !== this.self));
    if (ids.length > MAX_MESH_PLAYERS || !this.enabled) {
      for (const peer of this.peers.keys()) this.close(peer);
      return;
    }
    for (const peer of this.peers.keys()) if (!this.members.has(peer)) this.close(peer);
    for (const id of this.retry.keys()) if (!this.members.has(id)) this.retry.delete(id);
    for (const member of this.members) {
      const p = this.peers.get(member);
      if (
        p &&
        (p.pc.connectionState === 'failed' ||
          (p.pc.connectionState === 'disconnected' && this.now() - p.lastReceived > 8000) ||
          (this.now() - p.created > 15000 && p.channel?.readyState !== 'open'))
      ) {
        this.close(member);
        this.retry.set(member, this.now() + 5000);
      }
      if (
        this.self < member &&
        !this.peers.has(member) &&
        this.now() >= (this.retry.get(member) || 0)
      )
        this.offer(member);
    }
  }
  create(
    id: string,
    session: string = globalThis.crypto?.randomUUID?.() ||
      Date.now().toString(36) + Math.random().toString(36).slice(2),
  ): PeerLink {
    const pc = new this.Peer({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] }),
      p: PeerLink = {
        pc,
        created: this.now(),
        channel: null,
        seq: -1,
        lastReceived: -Infinity,
        session,
        announced: false,
        outgoing: [],
      };
    this.peers.set(id, p);
    pc.onicecandidate = (e) => {
      if (e.candidate) {
        const message: MotionSignal = { session: p.session, candidate: e.candidate.toJSON() };
        if (p.announced) this.signal(id, message).catch(() => {});
        else p.outgoing.push(message);
      }
    };
    pc.ondatachannel = (e) => this.attach(id, p, e.channel);
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') this.retry.set(id, this.now() + 5000);
    };
    return p;
  }
  attach(id: string, p: PeerLink, channel: RTCDataChannel): void {
    if (channel.label !== 'motion-v1') {
      channel.close();
      return;
    }
    p.channel = channel;
    channel.onmessage = (e) => {
      try {
        if (typeof e.data !== 'string' || e.data.length > 2048) return;
        const m = JSON.parse(e.data);
        if (
          m.v !== 1 ||
          !Number.isSafeInteger(m.seq) ||
          m.seq < 0 ||
          m.seq <= p.seq ||
          !validMotion(m.state)
        ) {
          this.dropped++;
          return;
        }
        p.seq = m.seq;
        p.lastReceived = this.now();
        this.received++;
        this.onMotion(id, m.state, p.lastReceived, m.seq);
      } catch {
        this.dropped++;
      }
    };
  }
  async announce(id: string, p: PeerLink): Promise<void> {
    await this.signal(id, {
      session: p.session,
      description: { type: p.pc.localDescription!.type, sdp: p.pc.localDescription!.sdp },
    });
    p.announced = true;
    for (const message of p.outgoing) await this.signal(id, message);
    p.outgoing = [];
  }
  async offer(id: string): Promise<void> {
    let p: PeerLink | undefined;
    try {
      p = this.create(id);
      this.attach(id, p, p.pc.createDataChannel('motion-v1', CHANNEL_OPTIONS));
      await p.pc.setLocalDescription(await p.pc.createOffer());
      await this.announce(id, p);
    } catch (error) {
      this.lastError = (error as Error).name || 'RTC';
      if (this.peers.get(id) === p) this.close(id);
      this.retry.set(id, this.now() + 5000);
    }
  }
  receive(messages: readonly SignalMessage[]): Promise<void> {
    this.signals = this.signals
      .then(async () => {
        for (const message of messages) {
          if (
            !this.members.has(message.sender) ||
            !this.enabled ||
            this.members.size >= MAX_MESH_PLAYERS
          )
            continue;
          try {
            let p = this.peers.get(message.sender);
            const data = message.payload;
            if (data.description?.type === 'offer') {
              if (this.self < message.sender) continue;
              if (p) this.close(message.sender);
              p = this.create(message.sender, data.session);
              await p.pc.setRemoteDescription(data.description);
              await p.pc.setLocalDescription(await p.pc.createAnswer());
              await this.announce(message.sender, p);
            } else if (p?.session !== data.session) continue;
            else if (data.description?.type === 'answer') {
              if (p?.pc.signalingState === 'have-local-offer')
                await p.pc.setRemoteDescription(data.description);
            } else if (data.candidate && p) {
              if (p.pc.remoteDescription) await p.pc.addIceCandidate(data.candidate);
              else (p.candidates ??= []).push(data.candidate);
            }
            if (p?.pc.remoteDescription && p.candidates?.length) {
              for (const candidate of p.candidates) await p.pc.addIceCandidate(candidate);
              p.candidates = [];
            }
          } catch (error) {
            this.lastError = (error as Error).name || 'RTC';
            this.close(message.sender);
            this.retry.set(message.sender, this.now() + 5000);
          }
        }
      })
      .catch(() => {});
    return this.signals;
  }
  send(state: MotionState): void {
    const data = JSON.stringify({ v: 1, seq: ++this.seq, state });
    for (const peer of this.peers.values()) {
      if (peer.channel?.readyState === 'open' && peer.channel.bufferedAmount < 4096)
        try {
          peer.channel.send(data);
        } catch {}
    }
  }
  fresh(id: string): boolean {
    return this.now() - (this.peers.get(id)?.lastReceived ?? -Infinity) < 750;
  }
  async measure(): Promise<void> {
    if (this.now() - this.lastMeasure < 2000) return;
    this.lastMeasure = this.now();
    for (const peer of this.peers.values()) {
      if (peer.channel?.readyState !== 'open') continue;
      try {
        const report = await peer.pc.getStats();
        let pair: RTCIceCandidatePairStats | undefined;
        report.forEach((s) => {
          if (s.type === 'transport' && s.selectedCandidatePairId)
            pair = report.get(s.selectedCandidatePairId);
        });
        if (!pair)
          report.forEach((s) => {
            if (s.type === 'candidate-pair' && s.state === 'succeeded' && s.nominated) pair = s;
          });
        const candidate = pair && report.get(pair.localCandidateId);
        peer.protocol = candidate?.protocol || '';
        peer.rtt = pair?.currentRoundTripTime;
      } catch {}
    }
  }
  stats(): PeerMotionStats {
    let active = 0;
    for (const peer of this.peers.keys()) if (this.fresh(peer)) active++;
    return {
      active,
      total: this.members.size,
      received: this.received,
      dropped: this.dropped,
      udp: [...this.peers.values()].filter((p) => p.protocol === 'udp').length,
      error: this.lastError,
      enabled: this.enabled,
    };
  }
  close(id: string): void {
    const p = this.peers.get(id);
    if (!p) return;
    this.peers.delete(id);
    p.channel?.close();
    p.pc.close();
  }
  stop(): void {
    for (const peer of this.peers.keys()) this.close(peer);
  }
}
